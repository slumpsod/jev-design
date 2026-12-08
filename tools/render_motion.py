"""Render, check or look at a film (library/motion: an HTML page that draws any moment it is asked for).

    python tools/render_motion.py FILM --check              # contact sheet + warnings (timing, safe area, overlap ...)
    python tools/render_motion.py FILM --stills 0.5,2,4.2   # those moments as PNGs, to look at closely
    python tools/render_motion.py FILM --out film.mp4       # the video (H.264, yuv420p); --scale 0.5 for a quick draft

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
import functools
import http.server
import json
import math
import os
import re
import shutil
import subprocess
import sys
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
    const fs = parseFloat(getComputedStyle(e).fontSize) * k;
    const shown = vis > 0 && vis >= all * 0.9 && x1 > S.left && x0 < S.right && y1 > S.top && y0 < S.bottom;
    const name = (e.id ? '#' + e.id : e.tagName.toLowerCase() + (e.className && typeof e.className === 'string' ? '.' + e.className.split(' ')[0] : ''));
    out.texts.push({ id: e.__fid, name, text: (e.getAttribute('aria-label') || e.textContent).trim().slice(0, 60), words, shown, ink: vis > 0, notime: !!e.closest('[data-check-ignore="timing"]'), peek: peek.length ? JSON.stringify(peek) : '',
      box: shown ? [(x0 - S.left) / k, (y0 - S.top) / k, (x1 - S.left) / k, (y1 - S.top) / k] : null,
      fsize: fs / k * (1080 / __motion.h) });
  });
  for (const e of st.querySelectorAll('img,video,canvas,svg,[data-check-ignore="all"]')) if (eff(e) > 0.3 && e.getBoundingClientRect().width > 4) out.media++;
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


async def open_film(pw, film, scale=1.0):
    b = await pw.chromium.launch(args=["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"])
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


async def _shoot_frames(pw, film, scale, frames, fps, buf, ready):
    """One browser renders its share of the frames (JPEG 94: quick to capture and for ffmpeg to read) into buf."""
    b, pg, m, errors = await open_film(pw, film, scale)
    cdp = await pg.context.new_cdp_session(pg)
    box = await (await pg.query_selector(".film-stage")).bounding_box()
    clip = {**box, "scale": 1}
    for i in frames:
        await seek(pg, i / fps)
        r = await cdp.send("Page.captureScreenshot", {"format": "jpeg", "quality": 94, "optimizeForSpeed": True, "clip": clip,
                                                       "captureBeyondViewport": False})
        buf[i] = r["data"]
        ready.set()
    gpu = await pg.evaluate("""() => { const c = document.createElement('canvas').getContext('webgl');
        const e = c && c.getExtension('WEBGL_debug_renderer_info'); return e ? c.getParameter(e.UNMASKED_RENDERER_WEBGL) : ''; }""")
    await b.close()
    return errors, gpu


async def render(film, out, scale, fps_over=None, workers=None, gpu=GPU, encoder="auto", grade=None, sound=True):
    """Several browsers render frames side by side (each takes every Nth frame), and the frames go into ffmpeg in
    order while the rest are still rendering; ffmpeg encodes with NVENC on the 4080 when it can. grade: a .cube
    look (or the film's own, Film.create({ grade })) applied to every frame by ffmpeg as it encodes."""
    if not shutil.which("ffmpeg"):
        raise SystemExit("ffmpeg is not on PATH")
    from playwright.async_api import async_playwright
    workers = workers or max(1, min(8, (os.cpu_count() or 4) // 3))
    use_nvenc = encoder == "nvenc" or (encoder == "auto" and nvenc_ok(gpu))
    t0 = time.time()
    async with async_playwright() as pw:
        b, pg, m, _ = await open_film(pw, film, scale)          # for the length and size
        film_grade = await pg.evaluate("window.__motion.grade || null")
        cues = await pg.evaluate("window.__motion.sounds || []") if sound else []
        await b.close()
        cube = find_grade(grade or film_grade, film["path"])
        fps = fps_over or m["fps"]
        n = int(round(m["duration"] * fps))
        w, h = round(m["w"] * scale) // 2 * 2, round(m["h"] * scale) // 2 * 2
        enc = (["-c:v", "h264_nvenc", "-gpu", str(gpu), "-preset", "p6", "-tune", "hq", "-rc", "vbr", "-cq", "19", "-b:v", "0"]
               if use_nvenc else ["-c:v", "libx264", "-preset", "medium", "-crf", "18"])
        vf = f"scale={w}:{h}" + (f",lut3d=file='{cube.name}':interp=tetrahedral" if cube else "")
        ff = subprocess.Popen(["ffmpeg", "-y", "-loglevel", "error", "-f", "image2pipe", "-c:v", "mjpeg", "-framerate", str(fps),
                               "-i", "-", "-vf", vf, *enc, "-pix_fmt", "yuv420p", "-movflags", "+faststart",
                               str(Path(out).resolve())], stdin=subprocess.PIPE, cwd=str(cube.parent) if cube else None)
        buf, ready = {}, asyncio.Event()
        async def staggered(k):           # browsers start 0.25 s apart, so their page loads don't all land at once
            await asyncio.sleep(k * 0.25)
            return await _shoot_frames(pw, film, scale, range(k, n, workers), fps, buf, ready)
        jobs = [asyncio.create_task(staggered(k)) for k in range(workers)]
        try:
            for i in range(n):                                    # feed ffmpeg in order as frames arrive
                while i not in buf:
                    if any(j.done() and j.exception() for j in jobs):
                        raise next(j.exception() for j in jobs if j.done() and j.exception())
                    ready.clear()
                    try:
                        await asyncio.wait_for(ready.wait(), 5)
                    except asyncio.TimeoutError:
                        pass
                await asyncio.to_thread(ff.stdin.write, base64.b64decode(buf.pop(i)))
                if i % (fps * 2) == 0:
                    print(f"\r  frame {i}/{n} ({workers} browsers)", end="", flush=True)
            results = [await j for j in jobs]
        finally:
            ff.stdin.close()
            code = await asyncio.to_thread(ff.wait)
            for j in jobs:
                j.cancel()
        if code:
            raise SystemExit(f"ffmpeg failed ({code})")
    if cues:                                      # sound effects: the picture is copied, the cues mixed on (tools/sound.py)
        sys.path.insert(0, str(Path(__file__).resolve().parent))
        import sound as snd
        silent = Path(out).with_name(Path(out).stem + ".silent.mp4")
        Path(out).replace(silent)
        try:
            snd.mix(silent, cues, out)
        except BaseException:
            silent.replace(out)
            raise
        silent.unlink()
    errors = sorted({e for res in results for e in res[0]})
    print(f"\r{out}: {n} frames, {m['duration']} s at {fps} fps, {w}x{h}, rendered in {time.time() - t0:.0f} s on {workers} "
          f"browsers ({results[0][1] or 'unknown GPU'}), encoded with {'NVENC on GPU ' + str(gpu) if use_nvenc else 'libx264 on the CPU'}"
          + (f", graded with {cube.stem}" if cube else "") + (f", {len(cues)} sound cues mixed in" if cues else ""))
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


async def stills(film, times, out_dir):
    from playwright.async_api import async_playwright
    async with async_playwright() as pw:
        b, pg, m, errors = await open_film(pw, film)
        paths = []
        for t in times:
            await seek(pg, min(t, m["duration"]))
            p = out_dir / f"still_{stamp(t)}.png"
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


async def check(film, out_dir, step=0.1, every=None):
    from playwright.async_api import async_playwright
    async with async_playwright() as pw:
        b, pg, m, errors = await open_film(pw, film)
        dur, W, H = m["duration"], m["w"], m["h"]
        n = int(dur / step) + 1
        samples = []
        for i in range(n):
            t = round(i * step, 3)
            await seek(pg, t)
            samples.append((t, await pg.evaluate(PROBE)))
        every = every or max(0.5, round(dur / 16 * 2) / 2)
        frames = []
        t = 0.0
        while t <= dur + 1e-6:
            await seek(pg, t)
            p = out_dir / f"frame_{stamp(t)}.png"
            await shoot(pg, p)
            frames.append((t, p))
            t = round(t + every, 3)
        await b.close()
    sheet(frames, out_dir / "sheet.png")
    warn = []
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
                if ix / small > 0.2 and key not in flagged:
                    flagged.add(key)
                    warn.append(f'overlap: "{settled[a]["text"]}" and "{settled[c]["text"]}" sit on each other at {t:.1f} s')
    # 5. nothing moving for a long stretch (the end hold excepted), 6. empty screen
    still_from = 0.0
    for i in range(1, len(samples)):
        t = samples[i][0]
        if samples[i][1]["sig"] != samples[i - 1][1]["sig"] or i == len(samples) - 1:
            stop = samples[i - 1][0] if i < len(samples) - 1 else dur - 1.5      # the last 1.5 s are the end hold
            gap = stop - still_from
            if gap > 3.0:
                warn.append(f"pacing: nothing moves from {still_from:.1f} s to {stop:.1f} s ({gap:.1f} s): "
                            "a long freeze reads as stuck; give the hold a slow drift or cut sooner")
            still_from = t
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
            warn.append(f"empty: the frame is blank (no text or pictures) for {len(r_) * step:.1f} s, from {r_[0]:.1f} s")
    hold = dur - m["lastMove"]          # the timeline's last move (background drifts that don't grow the film excepted)
    if hold < 0.8:
        warn.append(f"ending: the last move ends {hold:.1f} s before the end: hold the final frame for about 1 s")
    print(f"{dur} s, {W}x{H} at {m['fps']} fps: {len(errors)} errors, {len(warn)} things to look at; "
          f"contact sheet {out_dir / 'sheet.png'} (a frame every {every} s; frames in {out_dir})")
    for e in errors[:8]:
        print("   error: " + e)
    for w_ in warn[:20]:
        print("   " + w_)
    (out_dir / "check.json").write_text(json.dumps({"duration": dur, "errors": errors, "warnings": warn}, indent=1))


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
    ap.add_argument("--no-sound", action="store_true", help="leave out the film's sound cues (a silent video)")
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
            asyncio.run(stills(film, [float(x) for x in re.split(r"[,\s]+", a.stills.strip()) if x], out_dir))
        if a.check:
            for old in out_dir.glob("frame_*.png"):
                old.unlink()
            asyncio.run(check(film, out_dir, every=a.every))
        if a.out:
            asyncio.run(render(film, Path(a.out).resolve(), a.scale, a.fps, a.workers, a.gpu, a.encoder, a.grade,
                               sound=not a.no_sound))
    finally:
        srv.shutdown()


if __name__ == "__main__":
    sys.exit(main())
