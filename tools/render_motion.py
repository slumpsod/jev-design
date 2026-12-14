"""Render, check or look at a film (library/motion: an HTML page that draws any moment it is asked for).

    python tools/render_motion.py FILM --check              # contact sheet + warnings (timing, safe area, overlap ...)
    python tools/render_motion.py FILM --stills 0.5,2,4.2   # those moments as PNGs, to look at closely
    python tools/render_motion.py FILM --out film.mp4       # the video (H.264, yuv420p); --scale 0.5 for a quick draft
    python tools/render_motion.py FILM --stills 4.2 --blur 17   # a moment with its motion blur, to look at

--out has motion blur by default (--blur auto): after a first pass, the frames that move are shot again across a
180-degree shutter and averaged, and any that still show separate copies get more samples, never across a hard cut
(tools/motion_blur.py). --blur off for none, --shutter 0.25 for less, --most for the most samples a frame may get.
It costs extra passes over the moving frames, a few shots each. The film's music (film.music) and sound cues are
mixed in afterwards (tools/sound.py), the music ducked under the effects.

FILM is a film.html (or the folder holding one). The library is served at / for it, so a film imports
"/motion/core/motion.js", "/motion/pieces/<id>/piece.js" and "/demo-kit/kit.js"; its own folder is /film/.
Outputs go next to the film in out/ unless --dir says otherwise. Needs ffmpeg on PATH for --out.
--out renders with --workers browsers side by side (default 8) and encodes with NVENC on --gpu (default 0, the RTX
4080; the 3090 runs the main model), or libx264 when NVENC is missing. Fonts, CDN files and photos are cached in
workspace/cache/motion-net/ so the browsers don't each download them.
"""
import argparse
import asyncio
import base64
import concurrent.futures
import functools
import http.server
import io
import json
import math
import os
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
LIB = ROOT / "library"


class _Handler(http.server.SimpleHTTPRequestHandler):
    film_dir = None

    def translate_path(self, p):
        p = p.split("?", 1)[0].split("#", 1)[0]
        if p.startswith("/film/"):
            return str(self.film_dir / p[len("/film/"):])
        return super().translate_path(p)

    def log_message(self, *a):
        pass

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()


def serve(film_dir):
    h = type("H", (_Handler,), {"film_dir": film_dir})
    # a deep listen queue: 8 browsers loading a film's modules at once overflowed the default of 5 on Windows
    # (ERR_CONNECTION_REFUSED on some piece.js, found by a live worker 2026-12-06)
    srv_cls = type("S", (http.server.ThreadingHTTPServer,), {"request_queue_size": 256, "daemon_threads": True})
    srv = srv_cls(("127.0.0.1", 0), functools.partial(h, directory=str(LIB)))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv


# Measured in the page at each sample time: the text on screen (whole lines of copy, not split letters), its box,
# whether it is settled (fully opaque, not moving), and a signature of everything that can move.
PROBE = r"""(() => {
  const st = document.querySelector('.film-stage'), S = st.getBoundingClientRect(), k = S.width / __motion.w;
  const out = { texts: [], sig: '', media: 0 };
  // the part of a box that isn't cut away by an ancestor's overflow or clip-path inset (masks, wipes)
  const clipped = (b, el) => { let [x0, y0, x1, y1] = [b.left, b.top, b.right, b.bottom];
    for (let e = el; e && e !== st; e = e.parentElement) {
      const c = getComputedStyle(e), r = e.getBoundingClientRect();
      if (c.overflow !== 'visible' || c.overflowX !== 'visible' || c.overflowY !== 'visible') {
        x0 = Math.max(x0, r.left); y0 = Math.max(y0, r.top); x1 = Math.min(x1, r.right); y1 = Math.min(y1, r.bottom); }
      const m = c.clipPath.match(/^inset\(([^)]*)\)/);
      if (m) { const v = m[1].split(/\s+/).map(parseFloat), [t, ri, bo, l] = [v[0], v[1] ?? v[0], v[2] ?? v[0], v[3] ?? v[1] ?? v[0]];
        x0 = Math.max(x0, r.left + r.width * l / 100); x1 = Math.min(x1, r.right - r.width * ri / 100);
        y0 = Math.max(y0, r.top + r.height * t / 100); y1 = Math.min(y1, r.bottom - r.height * bo / 100); }
    }
    return x1 - x0 > 1 && y1 - y0 > 1 ? { left: x0, top: y0, right: x1, bottom: y1, width: x1 - x0, height: y1 - y0, full: (x1 - x0) * (y1 - y0) >= b.width * b.height * 0.97 } : null; };
  const eff = el => { let o = 1; for (let e = el; e && e !== st.parentElement; e = e.parentElement) {
    const c = getComputedStyle(e); if (c.display === 'none' || c.visibility === 'hidden') return 0; o *= +c.opacity; } return o; };
  // a text block: an element with its own text, or a split one (aria-label); never a piece inside a split
  // data-check-ignore="all" leaves an element out (a marquee, interface chrome); "timing" skips only the reading-time check
  const blocks = [...st.querySelectorAll('*')].filter(e => !e.closest('[aria-label] *, svg *, [data-check-ignore="all"]') &&
    (e.hasAttribute('aria-label') || [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())));
  const blockSet = new Set(blocks);
  blocks.forEach((e, i) => {
    const words = (e.getAttribute('aria-label') || e.textContent).trim().split(/\s+/).filter(Boolean).length;
    // the ink: visible glyph boxes of its text, ignoring parts faded out
    const r = document.createRange(); let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9, vis = 0, all = 0; const peek = [];
    const walker = document.createTreeWalker(e, NodeFilter.SHOW_TEXT);
    for (let n; (n = walker.nextNode());) {
      if (!n.textContent.trim()) continue;
      const o = eff(n.parentElement); all++;
      if (o < 0.5) continue;
      r.selectNodeContents(n);
      // the glyph core (the middle of the line box), so a tight line mask doesn't count as cutting the text
      const bs = [...r.getClientRects()].filter(b => b.width >= 1).map(b => clipped({ left: b.left, right: b.right, width: b.width,
        top: b.top + b.height * .22, bottom: b.top + b.height * .78, height: b.height * .56 }, n.parentElement));
      if (!bs.length || bs.some(b => !b || !b.full)) {              // a node counts only when none of it is cut away
        // ...but if a sliver of it shows (its whole line box, not just the core), that's text peeking past a mask
        for (const b0 of r.getClientRects()) { const c = b0.width >= 1 && clipped(b0, n.parentElement);
          if (c && c.height >= 2) peek.push([Math.round((c.left - S.left) / k), Math.round((c.top - S.top) / k), Math.round(c.width / k), Math.round(c.height / k)]); }
        continue;
      }
      vis++;
      for (const b of bs) { x0 = Math.min(x0, b.left); y0 = Math.min(y0, b.top); x1 = Math.max(x1, b.right); y1 = Math.max(y1, b.bottom); }
    }
    if (!e.__fid) e.__fid = 'b' + (window.__fidN = (window.__fidN || 0) + 1);   // never reused: a block seen later can't take an earlier one's id
    let up = e.parentElement; while (up && up !== st && !blockSet.has(up)) up = up.parentElement;
    if (up && up !== st && !up.__fid) up.__fid = 'b' + (window.__fidN = (window.__fidN || 0) + 1);
    const fs = parseFloat(getComputedStyle(e).fontSize) * k;
    const shown = vis > 0 && vis >= all * 0.9 && x1 > S.left && x0 < S.right && y1 > S.top && y0 < S.bottom;
    const name = (e.id ? '#' + e.id : e.tagName.toLowerCase() + (e.className && typeof e.className === 'string' ? '.' + e.className.split(' ')[0] : ''));
    out.texts.push({ id: e.__fid, host: up && up !== st ? up.__fid : null, name, text: (e.getAttribute('aria-label') || e.textContent).trim().slice(0, 60), words, shown, ink: vis > 0, notime: !!e.closest('[data-check-ignore="timing"]'), peek: peek.length ? JSON.stringify(peek) : '',
      box: shown ? [(x0 - S.left) / k, (y0 - S.top) / k, (x1 - S.left) / k, (y1 - S.top) / k] : null,
      fsize: fs / k * (1080 / __motion.h) });
  });
  for (const e of st.querySelectorAll('img,video,canvas,svg,[data-check-ignore="all"]')) if (eff(e) > 0.3 && e.getBoundingClientRect().width > 4) out.media++;
  // solid objects words must not run over (a phone, a browser window): pieces mark them data-check-solid="the phone"
  out.solids = [...st.querySelectorAll('[data-check-solid]')].filter(e => eff(e) > 0.5).map(e => {
    const b = e.getBoundingClientRect(); return { name: e.getAttribute('data-check-solid'), el: e,
      box: [(b.left - S.left) / k, (b.top - S.top) / k, (b.right - S.left) / k, (b.bottom - S.top) / k] }; });
  if (out.solids.length) {
    const byId = new Map(); for (const e of st.querySelectorAll('*')) if (e.__fid != null) byId.set(e.__fid, e);
    // inside the device, or a label meant to sit on it (a callout marks itself data-check-on-solid)
    for (const x of out.texts) { const el = byId.get(x.id);
      x.inSolid = !!(el && (el.closest('[data-check-on-solid]') || out.solids.some(o => o.el.contains(el)))); }
  }
  out.solids = out.solids.map(({ name, box }) => ({ name, box }));
  // words a piece draws itself (on a canvas, in dots): it names them in data-reads, for the opening check
  out.reads = [...st.querySelectorAll('[data-reads]')].filter(e => eff(e) > 0.5 && e.getBoundingClientRect().width > 4)
    .map(e => e.getAttribute('data-reads')).join(' ').trim();
  out.sig = [...st.querySelectorAll('[style]')].map(e => e.getAttribute('style')).join('|').length + ':' +
    [...st.querySelectorAll('[style]')].map(e => e.getAttribute('style')).join('|').split('').reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 0)
    + ':' + [...st.querySelectorAll('[aria-label],.film-count')].map(e => e.textContent).join('|');
  return out;
})()"""


# Fonts, CDN libraries and photos are fetched once and kept on disk, so the browsers rendering side by side don't
# each download them (and a font that arrives late can't put a fallback into some frames).
NET_CACHE = ROOT / "workspace/cache/motion-net"
_CACHED = re.compile(r"^https://(api\.fontshare\.com|cdn\.fontshare\.com|fonts\.googleapis\.com|fonts\.gstatic\.com|"
                     r"cdn\.jsdelivr\.net|picsum\.photos|fastly\.picsum\.photos)/")


async def _cached_route(route):
    import hashlib
    url = route.request.url
    key = hashlib.sha1(url.encode()).hexdigest()
    body, meta = NET_CACHE / key, NET_CACHE / (key + ".json")
    if body.exists() and meta.exists():
        m = json.loads(meta.read_text())
        return await route.fulfill(status=m["status"], headers=m["headers"], body=body.read_bytes())
    try:
        r = await route.fetch()
    except Exception:
        return await route.continue_()
    data = await r.body()
    if r.status == 200:
        NET_CACHE.mkdir(parents=True, exist_ok=True)
        keep = {k: v for k, v in r.headers.items() if k.lower() in ("content-type", "access-control-allow-origin")}
        keep.setdefault("access-control-allow-origin", "*")
        # atomic: the other browsers may be reading the same entry right now
        tag = f".{os.getpid()}.{id(route)}.tmp"
        try:
            (NET_CACHE / (key + tag)).write_bytes(data)
            os.replace(NET_CACHE / (key + tag), body)
            (NET_CACHE / (key + ".json" + tag)).write_text(json.dumps({"status": 200, "headers": keep, "url": url}))
            os.replace(NET_CACHE / (key + ".json" + tag), meta)
        except OSError:
            pass                      # another browser got there first: theirs is the same file
    await route.fulfill(response=r, body=data)


async def open_film(pw, film, scale=1.0, extra_args=()):
    b = await pw.chromium.launch(args=["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist", *extra_args])
    errors = []
    pg = await b.new_page(viewport={"width": 640, "height": 360})
    await pg.route(_CACHED, _cached_route)
    pg.on("pageerror", lambda e: errors.append(f"page error: {e}"))
    pg.on("console", lambda m: m.type == "error" and errors.append(f"console: {m.text[:200]}"))
    # ERR_ABORTED is the browser cancelling a request itself (a duplicate, a stream it no longer needs), not a
    # missing file: the 3D pieces' models and lights see it now and then while everything still loads
    pg.on("requestfailed", lambda r: "ERR_ABORTED" in str(r.failure) or errors.append(f"failed request: {r.url[:120]} ({r.failure})"))
    await pg.goto(film["url"] + "?render")
    try:
        await pg.wait_for_function("window.__motionReady === true", timeout=60000)
    except Exception:
        raise SystemExit("the film never called film.ready() (60 s):\n  " + "\n  ".join(errors or ["no errors logged"]))
    m = await pg.evaluate("({w: __motion.w, h: __motion.h, fps: __motion.fps, duration: __motion.duration, lastMove: __motion.lastMove ?? 0})")
    await pg.set_viewport_size({"width": round(m["w"] * scale), "height": round(m["h"] * scale)})
    if scale != 1:
        await pg.evaluate(f"document.querySelector('.film-stage').style.transform='scale({scale})'")
    return b, pg, m, errors


async def seek(pg, t):
    await pg.evaluate(f"__motion.seek({t:.4f})")


async def shoot(pg, path=None, quality=None):
    st = await pg.query_selector(".film-stage")
    box = await st.bounding_box()
    kw = {"clip": box, "type": "jpeg" if quality else "png"}
    if quality:
        kw["quality"] = quality
    if path:
        kw["path"] = str(path)
    return await pg.screenshot(**kw)


def stamp(t):
    return f"{t:05.2f}s".replace(".", "_")


GPU = 0   # the encoder's GPU: the RTX 4080 (index 0 in nvidia-smi); the 3090 (1) runs the main model


def nvenc_ok(gpu):
    """Can ffmpeg encode H.264 on this NVIDIA GPU (NVENC)? Checked once per run with a tiny test encode."""
    try:
        r = subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-f", "lavfi", "-i", "color=black:s=256x256:d=0.2",
                            "-c:v", "h264_nvenc", "-gpu", str(gpu), "-f", "null", "-"], capture_output=True, timeout=30)
        return r.returncode == 0
    except Exception:
        return False


async def _shoot_frames(pw, film, scale, frames, fps, buf, ready, quality=94):
    """One browser renders its share of the frames (JPEG 94: quick to capture and for ffmpeg to read) into buf."""
    b, pg, m, errors = await open_film(pw, film, scale)
    cdp = await pg.context.new_cdp_session(pg)
    box = await (await pg.query_selector(".film-stage")).bounding_box()
    clip = {**box, "scale": 1}
    for i in frames:
        await seek(pg, i / fps)
        r = await cdp.send("Page.captureScreenshot", {"format": "jpeg", "quality": quality, "optimizeForSpeed": True, "clip": clip,
                                                       "captureBeyondViewport": False})
        buf[i] = r["data"]
        ready.set()
    gpu = await _gpu_name(pg)
    await b.close()
    return errors, gpu


async def _gpu_name(pg):
    return await pg.evaluate("""() => { const c = document.createElement('canvas').getContext('webgl');
        const e = c && c.getExtension('WEBGL_debug_renderer_info'); return e ? c.getParameter(e.UNMASKED_RENDERER_WEBGL) : ''; }""")


async def _shoot_samples(pw, film, scale, jobs, first, samples, ready):
    """One browser's share of a blur pass: each frame's new moments across the shutter, shot in time order, frame by
    frame (a 3D stage steps forward from its start, and going back would make it build again), into samples[i] as
    {moment: JPEG}. A moment that is the frame's own reuses its shot from the first pass."""
    b, pg, m, errors = await open_film(pw, film, scale)
    cdp = await pg.context.new_cdp_session(pg)
    box = await (await pg.query_selector(".film-stage")).bounding_box()
    clip = {**box, "scale": 1}
    for i, t, times in jobs:
        got = samples.setdefault(i, {})
        for s in times:
            if abs(s - t) < 1e-9:
                got[s] = base64.b64decode(first[i])
                continue
            await pg.evaluate(f"__motion.seek({s:.6f})")
            r = await cdp.send("Page.captureScreenshot", {"format": "jpeg", "quality": 95, "optimizeForSpeed": True, "clip": clip,
                                                           "captureBeyondViewport": False})
            got[s] = base64.b64decode(r["data"])
        ready.set()
    gpu = await _gpu_name(pg)
    await b.close()
    return errors, gpu


def _settle(mb, shots, check):
    """A frame's samples (moment -> JPEG) averaged, as a JPEG, and whether it is smooth (always, without the check)."""
    from PIL import Image
    imgs = [mb.decode(shots[s]) for s in sorted(shots)]
    avg, ok = mb.settled(imgs) if check else (mb.average(imgs, mb.weights(len(imgs))), True)
    out = io.BytesIO()
    Image.fromarray(avg).save(out, "JPEG", quality=97)
    return out.getvalue(), ok


def _say(msg, done=False):
    """Progress: rewritten in place on a terminal; on its own line when the output goes to a log or a pipe (a render
    run in the background, or by the app's worker), so the log shows it is moving."""
    if sys.stdout.isatty():
        print("\r" + msg, end="\n" if done else "", flush=True)
    else:
        print(msg.strip(), flush=True)


class _Progress:
    """What the stall watchdog watches: frames handed on, plus whatever count() adds (frames and blur samples shot)."""
    def __init__(self):
        self.n = 0
        self.extra = lambda: 0

    def value(self):
        return self.n + self.extra()


async def _in_order(n, buf, jobs, ready, write, label, prog=None):
    """Hand frames 0..n-1 to write() in order as the workers fill buf, failing fast if a worker fails."""
    for i in range(n):
        while i not in buf:
            if any(j.done() and j.exception() for j in jobs):
                raise next(j.exception() for j in jobs if j.done() and j.exception())
            ready.clear()
            try:
                await asyncio.wait_for(ready.wait(), 5)
            except asyncio.TimeoutError:
                pass
        await write(i, buf.pop(i))
        if prog:
            prog.n += 1
        if i % 60 == 0:
            _say(f"  {label} {i}/{n}")


STALL = 300          # s with no new frame or blur sample before a render counts as stuck and is stopped
LOCK_WAIT = 3600     # s to wait for another render on this computer to finish before giving up
LOCK_FILE = Path(tempfile.gettempdir()) / "pantheon-render.lock"


RESERVE_MIB = int(os.environ.get("JEVD_RENDER_RESERVE_MB", "8000"))


def _free_mib():
    """Memory free for new programs, in MiB (None if unknown). On Windows the commit charge left, which is what runs
    out when several renders' browsers start at once; elsewhere MemAvailable."""
    try:
        if sys.platform == "win32":
            import ctypes
            class MS(ctypes.Structure):
                _fields_ = [("len", ctypes.c_ulong), ("load", ctypes.c_ulong), ("total", ctypes.c_ulonglong),
                            ("avail", ctypes.c_ulonglong), ("page_total", ctypes.c_ulonglong),
                            ("page_avail", ctypes.c_ulonglong), ("virt_total", ctypes.c_ulonglong),
                            ("virt_avail", ctypes.c_ulonglong), ("ext", ctypes.c_ulonglong)]
            s = MS()
            s.len = ctypes.sizeof(MS)
            if not ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(s)):
                return None
            return min(s.avail, s.page_avail) // 2 ** 20
        with open("/proc/meminfo") as f:
            for line in f:
                if line.startswith("MemAvailable:"):
                    return int(line.split()[1]) // 1024
    except Exception:
        return None
    return None


def _try_lock(fh):
    try:
        if sys.platform == "win32":
            import msvcrt
            fh.seek(0)
            msvcrt.locking(fh.fileno(), msvcrt.LK_NBLCK, 1)
        else:
            import fcntl
            fcntl.flock(fh.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
        return True
    except OSError:
        return False


async def _one_at_a_time(wait=LOCK_WAIT):
    """One render on this computer at a time: two at once (8 browsers each, plus the blur passes) can run a machine
    out of memory, and then both hang or fail. A second render waits here for the first. The OS holds the lock, so a
    render that crashes or is killed lets go of it. Returns the open lock file; close it to let go."""
    fh = open(LOCK_FILE, "a+")
    t0, said = time.time(), None
    while not _try_lock(fh):
        if time.time() - t0 > wait:
            fh.close()
            raise SystemExit(f"another film is still rendering on this computer after {wait // 60:.0f} min of waiting; "
                             "try again when it has finished")
        if said is None or time.time() - said >= 60:
            _say(f"  waiting for another render on this computer to finish ({time.time() - t0:.0f} s so far)", done=True)
            said = time.time()
        await asyncio.sleep(2)
    return fh


async def render(film, out, scale, *args, stall=STALL, lock=True, **kw):
    """Render the film to `out` safely: one render at a time on this computer, into `<name>.partial.mp4` that
    replaces `out` only when the whole render (picture and sound) has succeeded, so a failed or stopped render never
    destroys the last good video. A render that shoots no new frame for `stall` seconds is stopped with a message
    instead of hanging. The rest as _render."""
    out = Path(out)
    part = out.with_name(out.stem + ".partial" + out.suffix)
    fh = await _one_at_a_time() if lock else None
    args = list(args)
    try:
        for tries in range(3):
            try:
                await _render_once(film, out, part, scale, args, kw, stall)
                return
            except Exception as e:  # noqa: BLE001 - only running out of memory is retried
                workers = (args[1] if len(args) > 1 else kw.get("workers")) or max(1, min(8, (os.cpu_count() or 4) // 3))
                if not _out_of_memory(e) or workers <= 1 or tries == 2:
                    raise
                fewer = max(1, workers // 2)
                _say(f"  ran out of memory with {workers} browsers ({type(e).__name__}): trying again with {fewer}", done=True)
                if len(args) > 1:
                    args[1] = fewer
                else:
                    kw["workers"] = fewer
                import gc
                gc.collect()
    finally:
        for p in (part, part.with_name(part.stem + ".silent" + part.suffix)):
            try:
                p.unlink()
            except OSError:
                pass
        if fh:
            fh.close()


def _out_of_memory(e):
    """True for a render that failed for want of memory: Python's MemoryError, or a browser that crashed (Chromium
    crashes its tab when the machine runs short), anywhere in the chain of causes."""
    while e is not None:
        if isinstance(e, MemoryError) or re.search(r"out of memory|target crashed|page crashed|ENOMEM|cannot allocate",
                                                    str(e), re.I):
            return True
        e = e.__cause__ or e.__context__
    return False


async def _render_once(film, out, part, scale, args, kw, stall):
    prog = _Progress()
    me = asyncio.ensure_future(_render(film, part, scale, *args, prog=prog, shown=out, **kw))
    stuck = None
    try:
        seen, since = prog.value(), time.time()
        while not me.done():
            await asyncio.wait({me}, timeout=min(5.0, stall / 4))
            now = prog.value()
            if now != seen:
                seen, since = now, time.time()
            elif not me.done() and time.time() - since > stall:
                stuck = now
                me.cancel()
                try:
                    await me
                except BaseException:
                    pass
                break
        if stuck is not None:
            raise SystemExit(f"render stopped: no new frame for {stall:.0f} s (stuck after {stuck} frames and samples); "
                             f"{'the last good ' + out.name + ' is untouched' if out.exists() else 'nothing was written'}. "
                             "Usually the computer is short of memory: try again with --workers 2, or --blur off")
        me.result()
        part.replace(out)
    except BaseException:
        if not me.done():
            me.cancel()
        raise


def poster_time(m):
    """The film's thumbnail moment: film.poster if the film set one, else the middle of the end hold (the settled
    lockup or end card), else just before the end."""
    dur, last = m["duration"], m.get("lastMove") or 0
    if m.get("poster") is not None:
        return max(0.0, min(dur - 0.05, float(m["poster"])))
    return last + (dur - last) / 2 if dur - last >= 0.5 else max(0.0, dur - 0.1)


def write_poster(video, path, m):
    """A still of the settled frame beside the video (film.jpg): the thumbnail where the film is shown or shared."""
    t = poster_time(m)
    try:
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-ss", f"{t:.3f}", "-i", str(video), "-frames:v", "1",
                        "-q:v", "3", str(path)], check=True, timeout=60)
        return f"{Path(path).name} at {t:.1f} s"
    except Exception:  # noqa: BLE001 - a missing poster must never fail a render
        return ""


async def _render(film, out, scale, fps_over=None, workers=None, gpu=GPU, encoder="auto", grade=None, sound=True,
                  blur="auto", shutter=None, most=17, music_on=True, prog=None, shown=None):
    """Several browsers render frames side by side (each takes every Nth frame), and the frames go into ffmpeg in
    order while the rest are still rendering; ffmpeg encodes with NVENC on the 4080 when it can. grade: a .cube
    look (or the film's own, Film.create({ grade })) applied to every frame by ffmpeg as it encodes.

    Motion blur (blur "auto", the default): a second pass shoots the frames that move again at moments across the
    shutter and averages them (tools/motion_blur.py). shutter: the fraction of a frame it is open (default the
    film's own, else 0.5); blur "off" or shutter 0 for none; a number for that many samples on every moving frame
    instead of choosing per frame; most: the most samples a frame gets in "auto"."""
    if not shutil.which("ffmpeg"):
        raise SystemExit("ffmpeg is not on PATH")
    from playwright.async_api import async_playwright
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    import motion_blur as mb
    if not workers:
        workers = max(1, min(8, (os.cpu_count() or 4) // 3))
        free = _free_mib()
        # keep 8 GB for everything else (a model server on this computer, other jobs starting at the same moment):
        # round 9's five renders at once, each sure of a 1.5 GB margin, took a 66 GB model server down with them
        if free is not None and free < RESERVE_MIB + workers * 1000:   # each browser takes up to about 1 GB
            fit = max(1, (free - RESERVE_MIB) // 1000)
            if fit < workers:
                _say(f"  {free} MB free: rendering with {fit} browsers instead of {workers}", done=True)
                workers = fit
    use_nvenc = encoder == "nvenc" or (encoder == "auto" and nvenc_ok(gpu))
    t0 = time.time()
    async with async_playwright() as pw:
        b, pg, m, _ = await open_film(pw, film, scale)          # for the length, the size, the cuts
        film_grade = await pg.evaluate("window.__motion.grade || null")
        cues = await pg.evaluate("window.__motion.sounds || []") if sound else []
        music = await pg.evaluate("window.__motion.music || null") if sound and music_on else None
        film_shutter = await pg.evaluate("window.__motion.shutter ?? null")
        cuts = await pg.evaluate("window.__motion.cuts || []")
        await b.close()
        cube = find_grade(grade or film_grade, film["path"])
        fps = fps_over or m["fps"]
        n = int(round(m["duration"] * fps))
        w, h = round(m["w"] * scale) // 2 * 2, round(m["h"] * scale) // 2 * 2
        if shutter is None:
            shutter = 0.5 if film_shutter is None else float(film_shutter or 0)
        blurring = blur != "off" and shutter > 0
        enc = (["-c:v", "h264_nvenc", "-gpu", str(gpu), "-preset", "p6", "-tune", "hq", "-rc", "vbr", "-cq", "19", "-b:v", "0"]
               if use_nvenc else ["-c:v", "libx264", "-preset", "medium", "-crf", "18"])
        vf = f"scale={w}:{h}" + (f",lut3d=file='{cube.name}':interp=tetrahedral" if cube else "")
        def ffmpeg(inp):
            return subprocess.Popen(["ffmpeg", "-y", "-loglevel", "error", *inp, "-vf", vf, *enc, "-pix_fmt", "yuv420p",
                                     "-movflags", "+faststart", str(Path(out).resolve())], stdin=subprocess.PIPE,
                                    cwd=str(cube.parent) if cube else None)
        buf, ready = {}, asyncio.Event()
        samples, final = {}, {}
        if prog:
            prog.extra = lambda: len(buf) + len(final) + sum(len(v) for v in samples.values())
        async def staggered(k, frames, quality):  # browsers start 0.25 s apart, so their page loads don't all land at once
            await asyncio.sleep(k * 0.25)
            return await _shoot_frames(pw, film, scale, frames, fps, buf, ready, quality)
        blur_note = ""
        if not blurring:
            ff = ffmpeg(["-f", "image2pipe", "-c:v", "mjpeg", "-framerate", str(fps), "-i", "-"])
            jobs = [asyncio.create_task(staggered(k, range(k, n, workers), 94)) for k in range(workers)]
            async def write(i, data):
                await asyncio.to_thread(ff.stdin.write, base64.b64decode(data))
            try:
                await _in_order(n, buf, jobs, ready, write, f"frame ({workers} browsers)", prog)
                results = [await j for j in jobs]
            finally:
                ff.stdin.close()
                code = await asyncio.to_thread(ff.wait)
                for j in jobs:
                    j.cancel()
        else:
            # pass 1: every frame at its own moment, kept (JPEG) to measure motion and to reuse
            jobs = [asyncio.create_task(staggered(k, range(k, n, workers), 95)) for k in range(workers)]
            first = {}
            async def keep(i, data):
                first[i] = data
            await _in_order(n, buf, jobs, ready, keep, f"pass 1 ({workers} browsers)", prog)
            results = [await j for j in jobs]
            smalls = await asyncio.to_thread(lambda: [mb.grey_small(base64.b64decode(first[i])) for i in range(n)])
            cut_at = mb.cut_frames(cuts, fps, n)
            counts = mb.plan(smalls, shutter, most if blur == "auto" else 10 ** 6, cut_at)
            if blur != "auto":
                counts = [int(blur) if c > 1 else 1 for c in counts]
            pending = {i: mb.sample_times(i / fps, fps, m["duration"], cuts, shutter, c) for i, c in enumerate(counts) if c > 1}
            pending = {i: ts for i, ts in pending.items() if len(ts) > 1}
            blurred_frames, shots_taken, refined, unsettled = len(pending), 0, set(), 0
            # pass 2 on: the moving frames shot across the shutter and averaged; each pass checks every frame it shot
            # and gives the ones that are not smooth yet a moment between every two, until they are or reach `most`
            k = 2
            pool = concurrent.futures.ThreadPoolExecutor(max_workers=os.cpu_count() or 4)
            loop = asyncio.get_running_loop()
            while pending:
                order = [(i, i / fps, pending[i]) for i in sorted(pending)]
                shots_taken += sum(len(ts) for _, _, ts in order)
                share = [order[j::workers] for j in range(workers)]
                ready2 = asyncio.Event()
                async def staggered2(j, part):
                    await asyncio.sleep(j * 0.25)
                    return await _shoot_samples(pw, film, scale, part, first, samples, ready2)
                _say(f"  pass {k}, motion blur: {len(order)} frames, {sum(len(ts) for _, _, ts in order)} shots"
                     f" ({workers} browsers)")
                jobs2 = [asyncio.create_task(staggered2(j, part)) for j, part in enumerate(share) if part]
                results += await asyncio.gather(*jobs2)
                check = blur == "auto"
                done = await asyncio.gather(*[loop.run_in_executor(pool, _settle, mb, samples[i], check) for i in sorted(pending)])
                nxt = {}
                for i, (jpg, ok) in zip(sorted(pending), done):
                    more = None if ok else mb.next_count(len(samples[i]), most)
                    if more:
                        nxt[i] = mb.refine(sorted(samples[i]))
                        refined.add(i)
                    else:
                        final[i] = jpg
                        unsettled += not ok
                        del samples[i]
                pending, k = nxt, k + 1
            pool.shutdown()
            # the picture: every frame in order, blurred where it moves, pass 1's shot where it is still
            ff = ffmpeg(["-f", "image2pipe", "-c:v", "mjpeg", "-framerate", str(fps), "-i", "-"])
            try:
                for i in range(n):
                    data = final.pop(i) if i in final else base64.b64decode(first.pop(i))
                    await asyncio.to_thread(ff.stdin.write, data)
                    if prog:
                        prog.n += 1
            finally:
                ff.stdin.close()
                code = await asyncio.to_thread(ff.wait)
            blur_note = (f", motion blur at a {shutter:g} shutter on {blurred_frames} of {n} frames"
                         f" ({shots_taken / max(1, blurred_frames):.1f} shots each on average, {len(refined)} refined,"
                         f" {len(cut_at)} cuts kept clean"
                         + (f", {unsettled} still not smooth at {most} samples: raise --most" if unsettled else "") + ")")
        if code:
            raise SystemExit(f"ffmpeg failed ({code})")
    if cues or music:                              # sound effects and music: the picture is copied, the sound mixed on
        sys.path.insert(0, str(Path(__file__).resolve().parent))
        import sound as snd
        silent = Path(out).with_name(Path(out).stem + ".silent.mp4")
        Path(out).replace(silent)
        try:
            snd.mix(silent, cues, out, music=music, film_dir=Path(film["path"]).parent)
        except BaseException:
            silent.replace(out)
            raise
        silent.unlink()
    poster = write_poster(out, Path(shown or out).with_suffix(".jpg"), m)
    errors = sorted({e for res in results for e in res[0]})
    _say(f"{shown or out}: {n} frames, {m['duration']} s at {fps} fps, {w}x{h}, rendered in {time.time() - t0:.0f} s on {workers} "
          f"browsers ({results[0][1] or 'unknown GPU'}), encoded with {'NVENC on GPU ' + str(gpu) if use_nvenc else 'libx264 on the CPU'}"
          + (f", graded with {cube.stem}" if cube else "") + blur_note + (f", {len(cues)} sound cues mixed in" if cues else "")
          + (f", music {music['track']}" if music else "") + (f"; poster {poster}" if poster else ""), done=True)
    for e in errors[:8]:
        print("  " + e)


def find_grade(name, film_path):
    """A grade by name: a .cube path (relative to the film), or a look in library/grades/ ("teal-orange")."""
    if not name:
        return None
    for p in (Path(name), Path(film_path).parent / name, LIB / "grades" / name, LIB / "grades" / f"{name}.cube"):
        if p.suffix == ".cube" and p.is_file():
            return p.resolve()
    looks = sorted(x.stem for x in (LIB / "grades").glob("*.cube"))
    raise SystemExit(f'no grade "{name}": give a .cube path or one of library/grades/: {", ".join(looks)}')


async def stills(film, times, out_dir, blur=0, shutter=None):
    """Those moments as PNGs. blur: that many samples across the shutter, averaged (to look at the motion blur)."""
    import numpy as np
    from PIL import Image
    from playwright.async_api import async_playwright
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    import motion_blur as mb
    async with async_playwright() as pw:
        b, pg, m, errors = await open_film(pw, film)
        cuts = await pg.evaluate("window.__motion.cuts || []")
        if shutter is None:
            fs = await pg.evaluate("window.__motion.shutter ?? null")
            shutter = 0.5 if fs is None else float(fs or 0)
        paths = []
        for t in times:
            t = min(t, m["duration"])
            p = out_dir / f"still_{stamp(t)}{'_blur' if blur > 1 else ''}.png"
            if blur > 1 and shutter > 0:
                shots = []
                for s in mb.sample_times(t, m["fps"], m["duration"], cuts, shutter, blur):
                    await pg.evaluate(f"__motion.seek({s:.6f})")
                    shots.append(np.asarray(Image.open(io.BytesIO(await shoot(pg))).convert("RGB")))
                Image.fromarray(mb.average(shots, mb.weights(len(shots)))).save(p)
            else:
                await seek(pg, t)
                await shoot(pg, p)
            paths.append(str(p))
        await b.close()
        print("stills: " + " ".join(paths))
        for e in errors[:8]:
            print("  " + e)


def sheet(frames, out, cols=4, w=480):
    from PIL import Image, ImageDraw
    ims = [(t, Image.open(p).convert("RGB")) for t, p in frames]
    h = round(ims[0][1].height * w / ims[0][1].width)
    rows = math.ceil(len(ims) / cols)
    S = Image.new("RGB", (cols * (w + 8) + 8, rows * (h + 30) + 8), (24, 24, 24))
    d = ImageDraw.Draw(S)
    for i, (t, im) in enumerate(ims):
        x, y = 8 + (i % cols) * (w + 8), 8 + (i // cols) * (h + 30)
        S.paste(im.resize((w, h)), (x, y + 22))
        d.text((x, y + 4), f"{t:.1f} s", fill=(230, 230, 230))
    S.save(out)


def read_time(words):
    """Seconds a line of `words` words needs on screen, fully shown and still, to be read once (about 3 words a second,
    plus a moment to find it)."""
    return 0.6 + words * 0.3


def music_notes(music, duration, cuts, sounds, fps):
    """What --check says about a film's music: which cuts and hits are off the beat (more than 1.5 frames from a beat
    or a half beat), how hard the beat sync had to stretch the film, and a track that ends before the film."""
    if not music:
        return [], None
    spb = 60 / music["bpm"]
    b0 = music["first_downbeat"]

    def off(t):
        half = spb / 2
        return (t - b0) - round((t - b0) / half) * half
    notes = []
    tol = 1.5 / fps
    late = [(t, "cut") for t in cuts if abs(off(t)) > tol]
    late += [(s["at"], s["sound"]) for s in sounds if not s.get("free") and abs(off(s["at"])) > tol]
    for t, what in sorted(late)[:12]:
        notes.append(f"beat: {what} at {t:.2f} s is {off(t) * fps:+.1f} frames off the beat (move it, or make it "
                     f"free if it shouldn't follow the music)")
    if len(late) > 12:
        notes.append(f"beat: {len(late) - 12} more moments off the beat")
    sync = music.get("sync") or {}
    if sync.get("unpinned"):
        notes.append("beat: a moment pinned to the beat (the drop, or a film.beat time) could not be kept there")
    for k in ("fastest", "slowest"):
        v = sync.get(k)
        if v and abs(v - 1) > 0.10:
            notes.append(f"beat: the sync plays a stretch {abs(v - 1) * 100:.0f}% {'slower' if v > 1 else 'faster'}: "
                         f"look at it for moves that drag or rush")
    length = music.get("length")
    if length:
        ends = music["at"] + length - music["from"]
        if ends < duration - 0.5:
            notes.append(f"music: the track ends at {ends:.1f} s, {duration - ends:.1f} s before the film does")
    drop = f", drop at {music['drop']:.2f} s" if music.get("drop") is not None else ""
    moved = len(sync.get("moved", []))
    summary = (f"music: {music['track']} at {music['bpm']:g} BPM{drop}; "
               + (f"the sync moved {moved} moments onto the beat ({sync.get('slowest', 1):.2f}x to {sync.get('fastest', 1):.2f}x speed)"
                  if sync else "no beat sync"))
    return notes, summary


LOOK_EVERY = 3          # samples (of 0.1 s) between the small pictures the still check compares
STILL_HOLD = 1.5        # the last seconds are the end hold: a still lockup there is fine
LOOK_W, CELL = 256, 32  # pictures 256 px wide, compared in 32 px cells, so a slow zoom or pan isn't "new"


def look(jpeg):
    """A film frame as the still check sees it: edge density and brightness in coarse cells."""
    import numpy as np
    from PIL import Image
    im = Image.open(io.BytesIO(jpeg)).convert("L")
    im = im.resize((LOOK_W, max(CELL, round(im.height * LOOK_W / im.width))))
    f = np.asarray(im, np.float32) / 255
    e = (np.maximum(np.abs(np.diff(f, axis=1))[:-1, :], np.abs(np.diff(f, axis=0))[:, :-1]) > 0.08).astype(np.float32)
    h, w = (e.shape[0] // CELL) * CELL, (e.shape[1] // CELL) * CELL
    grid = lambda a: a[:h, :w].reshape(h // CELL, CELL, w // CELL, CELL).mean(axis=(1, 3))
    return grid(e), grid(f[:-1, :-1])


HOOK_MOVE, HOOK_READ = 0.6, 2.5


HOOK_AREA = 0.004        # a change over this share of the picture counts as movement (a mark springing in is small)
HOOK_SIZE = 32           # px at 1080p: words smaller than this (a tiny kicker on an empty frame) aren't a hook


def first_change(looks):
    """When the picture first changes visibly from frame 0 (None if it never does). Measured on the fine edge and
    brightness grids, so a small move (a mark springing in, a rule drawing) counts."""
    if not looks:
        return None
    e0, l0 = looks[0][1]
    for t, (e, lum), _ in looks[1:]:
        if float(((abs(e - e0) > 0.06) | (abs(lum - l0) > 0.08)).mean()) > HOOK_AREA:
            return t
    return None


def readable(s):
    """Something in this sample a viewer can read as a hook: words at a readable size, or words a piece draws."""
    return bool(s.get("reads")) or any(x["words"] and x["shown"] and x.get("fsize", HOOK_SIZE) >= HOOK_SIZE for x in s["texts"])


SCENE_LUM, SCENE_SHARE, SCENE_GAP = 0.10, 0.45, 0.8
FLAT_EDGES, FLAT_LUM = 0.01, 0.04


def _flat(lk) -> bool:
    """A flash, a blank or a near-empty card: hardly any edges and one brightness. A transition, not a scene."""
    e, l = lk
    return float(e.mean()) < FLAT_EDGES and float(l.std()) < FLAT_LUM


def scene_changes(looks):
    """When the picture turns into a new scene: most of the frame's cells change brightness (or edges) between the
    last real picture and the next one. Flashes and blanks between them are skipped (pour-over, cream flash, latte is
    one change, not two), and a dissolve spread over several pictures counts once (SCENE_GAP). Text arriving, a slow
    zoom or a pan change few cells and don't count. Tuned on library round 2's films F1, F1b and F1c."""
    import numpy as np
    out, prev = [], None
    for t, lk, _ in looks:
        if _flat(lk):
            continue
        if prev is not None and prev[0].shape == lk[0].shape:
            (e0, l0), (e1, l1) = prev, lk
            changed = (np.abs(l1 - l0) > SCENE_LUM) | (np.abs(e1 - e0) > 0.15)
            if changed.mean() >= SCENE_SHARE and (not out or t - out[-1] > SCENE_GAP):
                out.append(t)
        prev = lk
    return out


def style_pace(film_path):
    """The scene length the project's Your library style asks for (its reference's measured average), or None."""
    try:
        p = json.loads((Path(film_path).parent.parent / "project.json").read_text(encoding="utf-8"))
        ref = (p.get("mylib") or {}).get("style")
        if not ref:
            return None
        import mylibrary
        o, sid = mylibrary.can_use(p.get("owner", ""), ref)
        st = mylibrary.style(o, sid)
        avg = ((st.get("measures") or {}).get("pace") or {}).get("average")
        return (float(avg), st["name"]) if avg else None
    except Exception:  # noqa: BLE001 - no project, no style, or one since removed: nothing to compare with
        return None


def hook_notes(looks, samples, dur):
    """The first seconds decide whether anyone keeps watching: something should move almost at once, and in a film
    longer than a sting there should be something to read within about 2.5 s."""
    out = []
    moved = first_change(looks)
    words0 = any(readable(s) for t, s in samples if t <= HOOK_MOVE)
    if not words0 and (moved is None or moved > HOOK_MOVE):
        out.append(f"hook: nothing moves or reads for the first {moved if moved is not None else dur:.1f} s. The first "
                   "2 seconds decide whether anyone keeps watching: open on motion (the first line already arriving, "
                   "the picture already pushing in), not an empty or still frame")
    if dur > 8:
        first = next((t for t, s in samples if readable(s)), None)
        if first is None or first > HOOK_READ:
            out.append(f"hook: nothing to read until {first if first is not None else dur:.1f} s. Put the hook line "
                       f"(the question, the claim, the name) on screen within {HOOK_READ} s, unless the opening "
                       "picture says it on its own")
    return out


def platform_notes(samples, W, H, step):
    """A vertical film is watched in Reels, TikTok or Shorts, which draw the name, caption and buttons over it: words
    meant to be read belong between about 13% and 80% of the height, and clear of the right edge's buttons in the
    lower half."""
    top, bottom, right = H * 0.13, H * 0.80, W - 140 * W / 1080
    out, seen, held = [], set(), {}
    for t, s in samples:
        for x in s["texts"]:
            bx = x["box"]
            if not (x["shown"] and x["words"]) or x["id"] in seen:
                continue
            where = ("above 13% of the height" if bx[1] < top - 1 else "below 80% of the height" if bx[3] > bottom + 1
                     else "under the right-hand buttons" if bx[2] > right + 1 and bx[3] > H * 0.55 and bx[1] < H * 0.85
                     else "")
            held[x["id"]] = held.get(x["id"], 0) + step if where else 0
            if where and held[x["id"]] >= 0.5:         # there long enough to be read, not passing through
                seen.add(x["id"])
                out.append(f'platform: "{x["text"]}" at {t - 0.5:.1f} s sits {where}, where Reels, TikTok and Shorts draw '
                           f"their own name, caption and buttons (keep words between y {top:.0f} and {bottom:.0f}, and "
                           f"left of x {right:.0f} between 55% and 85% of the height). A logo or texture that needn't be read is fine there")
    return out


def still_stretches(looks, dur):
    """(from, to) for each stretch where nothing new appears. New is other words on screen (a word swapped, a line
    typed), or more than a tenth of the picture's cells changing (in edges or brightness) against the stretch's first
    frame: a new picture, a screen, a scene."""
    out, since = [], 0.0
    anchor, said = (looks[0][1], looks[0][2]) if looks else (None, None)
    for t, l, w in [x for x in looks[1:]] + [(dur, None, None)]:
        new = l is None or w != said or float(((abs(l[0] - anchor[0]) > 0.06) | (abs(l[1] - anchor[1]) > 0.08)).mean()) > 0.1
        if new:
            stop = min(t, dur - STILL_HOLD)
            if stop > since:
                out.append((since, stop))
            since, anchor, said = t, l, w
    return out


def still_allowance(dur, w, h, words):
    """Seconds a screen may stay unchanged: a moment to take it in plus the time to read its words; shorter for a
    sting or a vertical social clip, where attention is shortest."""
    return (0.8 if dur <= 8 else 1.5 if h > w else 3.0) + read_time(words or 0)


async def check(film, out_dir, step=0.1, every=None):
    from playwright.async_api import async_playwright
    async with async_playwright() as pw:
        b, pg, m, errors = await open_film(pw, film)
        dur, W, H = m["duration"], m["w"], m["h"]
        mus = await pg.evaluate("({music: __motion.music ?? null, cuts: __motion.beatCuts ?? __motion.cuts ?? [], sounds: __motion.sounds ?? [], "
                                "warnings: __motion.warnings ?? []})")
        n = int(dur / step) + 1
        samples, looks = [], []
        for i in range(n):
            t = round(i * step, 3)
            await seek(pg, t)
            samples.append((t, await pg.evaluate(PROBE)))
            if i % LOOK_EVERY == 0:                     # a small picture for the "nothing new on screen" check
                said = "|".join(x["text"] for x in samples[-1][1]["texts"] if x["shown"])
                looks.append((t, look(await shoot(pg, quality=70)), said))
        every = every or max(0.5, round(dur / 16 * 2) / 2)
        frames = []
        t = 0.0
        while t <= dur + 1e-6:
            await seek(pg, t)
            p = out_dir / f"frame_{stamp(t)}.png"
            await shoot(pg, p)
            frames.append((t, p))
            t = round(t + every, 3)
        pics = await pg.evaluate(r"""() => { const ids = [], see = u => { for (const m of (u || "").matchAll(/picsum\.photos\/id\/(\d+)/g)) ids.push({ id: m[1], where: "film" }); };
          for (const i of document.querySelectorAll("img")) see(i.currentSrc || i.src);
          for (const e of document.querySelectorAll("body *")) see(getComputedStyle(e).backgroundImage);
          return ids; }""")
        await b.close()
    sheet(frames, out_dir / "sheet.png")
    warn = []
    # the length asked for: a film job's project.json (beside the film/ folder) says it
    try:
        asked = float(json.loads((Path(film["path"]).parent.parent / "project.json").read_text(encoding="utf-8")).get("length") or 0)
    except Exception:  # noqa: BLE001 - a film outside a project has no asked length
        asked = 0
    if asked and not asked * 0.85 <= dur <= asked * 1.15:
        warn.append(f"length: the film runs {dur:.1f} s but {asked:.0f} s was asked for: "
                    + ("cut a scene or shorten holds and gaps" if dur > asked else "add a beat or give scenes longer")
                    + f" to land within {asked * 0.85:.0f}-{asked * 1.15:.0f} s")
    target = style_pace(film["path"])
    if target and dur > 4:
        avg, name = target
        cuts = scene_changes(looks)
        have = dur / (len(cuts) + 1)
        if not avg * 0.8 <= have <= avg * 1.2:
            want = max(1, round(dur / avg))
            warn.append(f"pace: {len(cuts) + 1} scenes in {dur:.1f} s ({have:.1f} s each), but the style “{name}” runs "
                        f"{avg:.1f} s a scene: aim for about {want} scenes"
                        + (". Fix it before you finish, don't just report it: split the longest scenes (a new picture, "
                           "layout or camera angle counts; new text alone or a flash doesn't) and check again until this "
                           "line is gone" if have > avg else ". Hold scenes longer, or merge some, and check again")
                        + (f". Changes found at {', '.join(f'{c:.1f}' for c in cuts)} s" if cuts else ""))
    if pics:
        try:
            from check_project import picture_subjects
            line = picture_subjects(pics)
        except Exception:  # noqa: BLE001
            line = ""
        if line:
            warn.append("pictures: " + line.split(": ", 1)[1].replace(" (film)", "").replace(
                "this business's own world", "what this film is about").replace(
                "photos() with the business's own tags, strict", "pick again by the business's own tags"))
    # 1. on screen long enough to read: the longest stretch each block stays fully shown and in the same place
    runs = {}
    for t, s in samples:
        for x in s["texts"]:
            r = runs.setdefault(x["id"], {"x": x, "best": 0, "cur": 0, "last": None, "seen": False})
            # readable: fully shown and moving slower than about 40 px a second (a slow drift is fine)
            still = x["shown"] and r["last"] is not None and max(abs(a - b) for a, b in zip(x["box"], r["last"])) < 40 * step
            r["cur"] = r["cur"] + step if still else 0
            r["best"] = max(r["best"], r["cur"])
            r["seen"] |= x["shown"]
            r["last"] = x["box"] if x["shown"] else None
    for r in runs.values():
        x = r["x"]
        if not r["seen"] or x["words"] == 0 or x.get("notime"):
            continue
        need = read_time(x["words"])
        if r["best"] + step < need and dur - 0.2 > r["best"]:
            warn.append(f'timing: "{x["text"]}" ({x["words"]} words) is fully on screen and readable (not moving fast) for {r["best"]:.1f} s; '
                        f'reading it needs about {need:.1f} s')
    # 2. safe area, 3. size, 4. text on text: judged when a block is settled (still for 0.3 s)
    sx, sy = W * 0.05, H * 0.05
    flagged = set()
    for i, (t, s) in enumerate(samples):
        prev = samples[i - 3][1]["texts"] if i >= 3 else []
        pbox = {x["id"]: x["box"] for x in prev}
        settled = [x for x in s["texts"] if x["shown"] and pbox.get(x["id"]) and
                   max(abs(a - b) for a, b in zip(x["box"], pbox[x["id"]])) < 40 * step * 3]
        for x in settled:
            bx = x["box"]
            if ("safe", x["id"]) not in flagged and (bx[0] < sx - 1 or bx[1] < sy - 1 or bx[2] > W - sx + 1 or bx[3] > H - sy + 1):
                flagged.add(("safe", x["id"]))
                cut = bx[0] < 0 or bx[1] < 0 or bx[2] > W or bx[3] > H
                warn.append(f'safe area: "{x["text"]}" at {t:.1f} s {"runs off the frame" if cut else "is inside the 5% edge margin"} '
                            f'(box {[round(v) for v in bx]} in {W}x{H})')
            if ("size", x["id"]) not in flagged and x["fsize"] < 32:
                flagged.add(("size", x["id"]))
                warn.append(f'size: "{x["text"]}" is {x["fsize"]:.0f}px at 1080p: under 32px is hard to read in a video, above all on a phone')
        for a in range(len(settled)):
            for c in range(a + 1, len(settled)):
                A, B = settled[a]["box"], settled[c]["box"]
                ix = max(0, min(A[2], B[2]) - max(A[0], B[0])) * max(0, min(A[3], B[3]) - max(A[1], B[1]))
                small = min((A[2] - A[0]) * (A[3] - A[1]), (B[2] - B[0]) * (B[3] - B[1])) or 1
                key = ("over", settled[a]["id"], settled[c]["id"])
                nested = settled[a].get("host") == settled[c]["id"] or settled[c].get("host") == settled[a]["id"]
                if ix / small > 0.2 and key not in flagged and not nested:      # a key cap inside its label is one line
                    flagged.add(key)
                    warn.append(f'overlap: "{settled[a]["text"]}" and "{settled[c]["text"]}" sit on each other at {t:.1f} s')
        for x in settled:                     # words running over a phone or a browser they aren't on
            if x.get("inSolid"):
                continue
            A = x["box"]
            for o in s.get("solids", []):
                B = o["box"]
                ix = max(0, min(A[2], B[2]) - max(A[0], B[0])) * max(0, min(A[3], B[3]) - max(A[1], B[1]))
                key = ("solid", x["id"], o["name"])
                # judged against one line of the block, so a two-line caption whose second line is half under the
                # phone counts (the block as a whole hides it: 16 of 91 px)
                # the box is the glyph core (the middle 56% of a 1.25 em line), and fsize is already in film pixels
                line = min(A[3] - A[1], x.get("fsize", 40) * 0.7)
                wide = min(A[2], B[2]) - max(A[0], B[0])          # how much of the words' width is over it
                tall = min(A[3], B[3]) - max(A[1], B[1])
                if wide > 40 and tall / (line or 1) > 0.25 and key not in flagged:
                    flagged.add(key)
                    warn.append(f'overlap: "{x["text"]}" runs over {o["name"]} at {t:.1f} s: move the words clear of it '
                                "(above, below or beside), or make the device smaller (device-mockup size)")
    # 5. nothing new on screen for longer than it takes to read what's there (the end hold excepted), 6. empty screen
    words = {t: sum(x["words"] for x in s["texts"] if x["shown"]) for t, s in samples}
    for a_, b_ in still_stretches(looks, dur):
        w_ = max([n_ for t, n_ in words.items() if a_ <= t <= b_] or [0])
        allow = still_allowance(dur, W, H, w_)
        if b_ - a_ > allow:
            warn.append(f"still: nothing new on screen from {a_:.1f} s to {b_:.1f} s ({b_ - a_:.1f} s; the {w_} words there "
                        f"need about {allow:.1f} s). To a viewer a screen that has stopped changing, like a phone that "
                        "shows nothing new or a line already read, looks stuck. Show the next step, bring in a picture "
                        "or the next line, or cut sooner. A slow drift, zoom or wobble doesn't count as new")
    # 7. text peeking past its mask: a sliver of it shows, unchanged, for a second or more (a reveal that starts too
    # close to its mask, or an exit that doesn't go far enough)
    for bid in {x["id"] for _, s in samples for x in s["texts"]}:
        run, start = 0, None
        prev = None
        for t, s in samples:
            x = next((y for y in s["texts"] if y["id"] == bid), None)
            p = x["peek"] if x and not x["shown"] else ""
            if p and p == prev:
                run += 1
                start = start if start is not None else t - step
            else:
                if run * step >= 1.0:
                    break
                run, start = 0, None
            prev = p
        if run * step >= 1.0:
            warn.append(f'peeking: part of "{x["text"] if x else bid}" shows past its mask from {start:.1f} s for {run * step:.1f} s '
                        f'(sliver at {json.loads(prev)[0] if prev else "?"}): push it further out of sight, or hide it until it starts')
    empty = [t for t, s in samples if 0.4 < t < dur - 0.4 and not any(x["ink"] for x in s["texts"]) and not s["media"]]
    runs_e, cur = [], []
    for t in empty:                       # blank stretches: a short gap between scenes is fine, a long one reads as broken
        if cur and t - cur[-1] > step * 1.5:
            runs_e.append(cur); cur = []
        cur.append(t)
    if cur:
        runs_e.append(cur)
    for r_ in runs_e:
        if len(r_) * step > 1.0:
            warn.append(f"empty: from {r_[0]:.1f} s to {r_[-1]:.1f} s ({len(r_) * step:.1f} s) there is no text to read and no "
                        "picture or video: to a viewer the film looks stopped or broken there. A still drawing (a phone, a "
                        "box, a shape) that doesn't change counts as empty. Fill it (words, a picture, a change) or cut it "
                        "short; look at a still there (--stills) before deciding it's fine")
    warn += hook_notes(looks, samples, dur)
    if H > W:
        warn += platform_notes(samples, W, H, step)
    notes, music_line = music_notes(mus["music"], dur, mus["cuts"], mus["sounds"], m["fps"])
    warn += notes
    # what the pieces and helpers said (film.warn): a cut "on a snare" with none near, a cover the colour of the page
    seen = set()
    for x in mus.get("warnings") or []:
        line = "piece: " + (f"{x['at']:.2f} s: " if x.get("at") is not None else "") + x["text"]
        if line not in seen:
            seen.add(line)
            warn.append(line)
    hold = dur - m["lastMove"]          # the timeline's last move (background drifts that don't grow the film excepted)
    if hold < 0.8:
        warn.append(f"ending: the last move ends {hold:.1f} s before the end: hold the final frame for about 1 s")
    print(f"{dur} s, {W}x{H} at {m['fps']} fps: {len(errors)} errors, {len(warn)} things to look at; "
          f"contact sheet {out_dir / 'sheet.png'} (a frame every {every} s; frames in {out_dir})")
    if music_line:
        print("   " + music_line)
    for e in errors[:8]:
        print("   error: " + e)
    for w_ in warn[:20]:
        print("   " + w_)
    if warn:
        print("   Each warning above is a fault until a still at that moment (--stills T) shows it isn't.")
    (out_dir / "check.json").write_text(json.dumps({"duration": dur, "errors": errors, "warnings": warn, "music": music_line}, indent=1))


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("film")
    ap.add_argument("--check", action="store_true")
    ap.add_argument("--stills", help="comma-separated times in seconds")
    ap.add_argument("--out", help="render the video to this .mp4")
    ap.add_argument("--scale", type=float, default=1.0, help="render size factor (0.5 = a quick half-size draft)")
    ap.add_argument("--fps", type=int)
    ap.add_argument("--workers", type=int, help="browsers rendering frames side by side (default: a third of the CPU threads, at most 8)")
    ap.add_argument("--gpu", type=int, default=GPU, help="NVIDIA GPU index for the encoder (default 0, the 4080)")
    ap.add_argument("--encoder", choices=["auto", "nvenc", "x264"], default="auto")
    ap.add_argument("--grade", help="a colour grade for --out: a .cube file or a look in library/grades/ (overrides the film's own)")
    ap.add_argument("--no-sound", action="store_true", help="leave out the film's sound cues and music (a silent video)")
    ap.add_argument("--no-music", action="store_true", help="leave out the film's music, keep the sound effects (the beat sync still applies)")
    ap.add_argument("--blur", default="auto", help="motion blur for --out: auto (samples chosen per frame from how fast "
                    "things move), off, or a number of samples for every moving frame; for --stills a number")
    ap.add_argument("--shutter", type=float, help="how long the shutter is open, as a fraction of a frame (default the "
                    "film's own, else 0.5: a film camera's 180 degrees); 0 for no blur")
    ap.add_argument("--most", type=int, default=17, help="the most samples a frame gets with --blur auto (default 17)")
    ap.add_argument("--every", type=float, help="contact sheet spacing in seconds")
    ap.add_argument("--dir", help="where stills and check frames go (default: out/ beside the film)")
    a = ap.parse_args(argv)
    for stream in (sys.stdout, sys.stderr):          # a film's text (▶, ·, ü) must not crash a Windows console
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(errors="replace")
    f = Path(a.film).resolve()
    if f.is_dir():
        f = f / "film.html"
    if not f.exists():
        raise SystemExit(f"no film at {f}")
    out_dir = Path(a.dir).resolve() if a.dir else f.parent / "out"
    out_dir.mkdir(parents=True, exist_ok=True)
    srv = serve(f.parent)
    try:
        lib_rel = f.relative_to(LIB).as_posix() if f.is_relative_to(LIB) else None
        url = f"http://127.0.0.1:{srv.server_port}/" + (lib_rel or "film/" + f.name)
        film = {"url": url, "path": f}
        if not (a.check or a.stills or a.out):
            a.check = True
        if a.stills:
            sb = int(a.blur) if a.blur.isdigit() else 0
            asyncio.run(stills(film, [float(x) for x in re.split(r"[,\s]+", a.stills.strip()) if x], out_dir, sb, a.shutter))
        if a.check:
            for old in out_dir.glob("frame_*.png"):
                old.unlink()
            asyncio.run(check(film, out_dir, every=a.every))
        if a.out:
            if a.blur not in ("auto", "off") and not a.blur.isdigit():
                raise SystemExit("--blur is auto, off or a number of samples")
            asyncio.run(render(film, Path(a.out).resolve(), a.scale, a.fps, a.workers, a.gpu, a.encoder, a.grade,
                               sound=not a.no_sound, music_on=not a.no_music, blur=a.blur, shutter=a.shutter, most=a.most))
    finally:
        srv.shutdown()


if __name__ == "__main__":
    for _s in (sys.stdout, sys.stderr):     # a page's or film's words (an accent, a curly quote) must never crash the
        try:                                # report on a Windows console: print UTF-8, replacing what can't show
            _s.reconfigure(encoding="utf-8", errors="replace")
        except (AttributeError, ValueError):
            pass
    sys.exit(main())
