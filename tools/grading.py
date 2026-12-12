"""The app's Grade tab: a person's pictures and videos, the looks they can put on them, and the graded results.

No model is involved: tools/grade.py does the work (a picture grades in well under a second; a video runs ffmpeg in
the background). Everything one person has lives in workspace/grading/<name>/:

  files/<id>.<ext>      what they uploaded (pictures and videos)
  thumbs/<id>.jpg       a still of each (a video's frame at 1 s), up to 1400 px: the before/after view
  thumbs/<id>_s.jpg     ... and a small one (360 px): the look grid
  looks/<id>.cube       looks they made (from a before/after pair, or copied from a reference picture),
  looks/<id>_mask.png   ... with a brightness map when fit found a vignette or graduated filter
  out/<file>__<look>__<strength>.<ext>   graded results
  index.json            names and dates of files and looks, video jobs

A look is "builtin:<id>" (library/grades/<id>.cube) or "mine:<id>".
"""
from __future__ import annotations

import json
import os
import queue
import re
import secrets
import threading
import time
from pathlib import Path

import numpy as np

import grade as g

ROOT = Path(__file__).resolve().parent.parent
GRADES = ROOT / "library/grades"
AREA = ROOT / "workspace/grading"
PICTURE = ("jpg", "jpeg", "png", "webp", "tif", "tiff", "bmp")
VIDEO = ("mp4", "mov", "webm", "mkv", "m4v")
NAME_RE = re.compile(r"^[\w .()&+,'-]{1,100}\.(" + "|".join(PICTURE + VIDEO) + r")$", re.I)
ID_RE = re.compile(r"^[a-f0-9]{12}$")
MAX_FILE = 500 * 1024 * 1024
SIZES = {"l": 1400, "s": 360}   # the sides of the stills the previews are made from
_lock = threading.RLock()
_jobs: dict[str, dict] = {}       # out file name -> {"state", "error", "started"} for videos being graded


# ---------------------------------------------------------------- the built-in looks
def builtin_looks() -> list[dict]:
    """The 12 looks in library/grades, with the words from GRADES.md."""
    text = (GRADES / "GRADES.md").read_text(encoding="utf-8")
    out = []
    for m in re.finditer(r"^## ([a-z0-9-]+)\n\n(.+?)\n\n\*\*Use for:\*\* (.+?)\s*\n", text, re.M | re.S):
        lid = m.group(1)
        if (GRADES / f"{lid}.cube").exists():
            out.append({"id": "builtin:" + lid, "name": lid.replace("-", " ").capitalize(), "about": m.group(2).strip(),
                        "use": m.group(3).strip().rstrip("."), "preview": f"/grades/{lid}.jpg"})
    return out


# ---------------------------------------------------------------- one person's area
def area(user: str) -> Path:
    return AREA / re.sub(r"[^a-z0-9._-]", "_", user.lower())


def _index(user: str) -> dict:
    f = area(user) / "index.json"
    try:
        return json.loads(f.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {"files": {}, "looks": {}}


def _save(user: str, idx: dict):
    f = area(user) / "index.json"
    f.parent.mkdir(parents=True, exist_ok=True)
    tmp = f.with_suffix(".tmp")
    tmp.write_text(json.dumps(idx, indent=1), encoding="utf-8")
    tmp.replace(f)


def kind_of(name: str) -> str:
    return "video" if name.rsplit(".", 1)[-1].lower() in VIDEO else "picture"


def state(user: str) -> dict:
    idx = _index(user)
    d = area(user)
    files = [{"id": fid, **f, "url": f"/api/grade/raw/files/{fid}.{f['ext']}", "thumb": f"/api/grade/raw/thumbs/{fid}_s.jpg",
              "still": f"/api/grade/raw/thumbs/{fid}.jpg"}
             for fid, f in sorted(idx["files"].items(), key=lambda kv: kv[1]["added"], reverse=True)
             if (d / "files" / f"{fid}.{f['ext']}").exists()]
    mine = [{"id": "mine:" + lid, **lk, "cube": f"/api/grade/raw/looks/{lid}.cube"}
            for lid, lk in sorted(idx["looks"].items(), key=lambda kv: kv[1]["added"], reverse=True)
            if (d / "looks" / f"{lid}.cube").exists()]
    jobs = {k: v for k, v in _jobs.items() if k.startswith(str(d))}
    return {"looks": builtin_looks(), "mine": mine, "files": files, "sliders": [{"id": k, "min": v[0], "max": v[1], "name": v[2], "what": v[3]} for k, v in ADJUST.items()],
            "jobs": [{"out": Path(k).name, **v} for k, v in jobs.items()]}


def add_file(user: str, name: str, stream, n: int) -> dict:
    """Save an upload (a raw body of n bytes) and make its still."""
    if not NAME_RE.match(name):
        raise ValueError("pictures (jpg png webp tif) and videos (mp4 mov webm mkv) only")
    if not 0 < n <= MAX_FILE:
        raise ValueError(f"files up to {MAX_FILE // 1024 // 1024} MB")
    d = area(user)
    fid, ext = secrets.token_hex(6), name.rsplit(".", 1)[-1].lower()
    f = d / "files" / f"{fid}.{ext}"
    f.parent.mkdir(parents=True, exist_ok=True)
    tmp = f.with_name(f.name + ".part")
    left = n
    with open(tmp, "wb") as out:
        while left:
            chunk = stream.read(min(left, 1 << 20))
            if not chunk:
                break
            out.write(chunk)
            left -= len(chunk)
    if left:
        tmp.unlink(missing_ok=True)
        raise ValueError("upload cut short")
    tmp.replace(f)
    try:
        still = _still(f, kind_of(name))
    except Exception as e:  # noqa: BLE001 - not a picture or video we can read
        f.unlink(missing_ok=True)
        raise ValueError(f"couldn't read that file as a {kind_of(name)}: is it a damaged or unusual file?") from e
    (d / "thumbs").mkdir(exist_ok=True)
    g.save(g.resize(still, _fit(still, SIZES["l"])), d / "thumbs" / f"{fid}.jpg")
    g.save(g.resize(still, _fit(still, SIZES["s"])), d / "thumbs" / f"{fid}_s.jpg")
    with _lock:
        idx = _index(user)
        idx["files"][fid] = {"name": name, "ext": ext, "kind": kind_of(name), "size": n,
                             "w": int(still.shape[1]), "h": int(still.shape[0]), "added": time.strftime("%Y-%m-%d %H:%M:%S")}
        _save(user, idx)
    return idx["files"][fid] | {"id": fid}


def _fit(img, side):
    h, w = img.shape[:2]
    k = min(1.0, side / max(h, w))
    return max(1, round(w * k)), max(1, round(h * k))


def _still(f: Path, kind: str):
    if kind != "video":
        return g.load(f, 2400)
    try:
        return g._frame(f)            # 1 s in: past a fade from black
    except Exception:  # noqa: BLE001 - a clip shorter than that
        return g._frame(f, 0)


def remove_file(user: str, fid: str):
    _check(fid)
    d = area(user)
    with _lock:
        idx = _index(user)
        f = idx["files"].pop(fid, None)
        _save(user, idx)
    if f:
        (d / "files" / f"{fid}.{f['ext']}").unlink(missing_ok=True)
        for t in (f"{fid}.jpg", f"{fid}_s.jpg"):
            (d / "thumbs" / t).unlink(missing_ok=True)
        for o in (d / "previews").glob(f"{fid}__*") if (d / "previews").exists() else []:
            o.unlink(missing_ok=True)
        for o in (d / "out").glob(f"{fid}__*") if (d / "out").exists() else []:
            o.unlink(missing_ok=True)


def _check(xid: str):
    if not ID_RE.match(xid or ""):
        raise ValueError("no such item")


def _file(user: str, fid: str) -> tuple[Path, dict]:
    _check(fid)
    f = _index(user)["files"].get(fid)
    if not f:
        raise ValueError("no such file")
    return area(user) / "files" / f"{fid}.{f['ext']}", f


def _look(user: str, look: str) -> tuple[Path, Path | None]:
    """A look id -> its .cube and its brightness map (or None)."""
    src, _, lid = (look or "").partition(":")
    if src == "builtin" and re.fullmatch(r"[a-z0-9-]{1,40}", lid) and (GRADES / f"{lid}.cube").exists():
        return GRADES / f"{lid}.cube", None
    if src == "mine":
        _check(lid)
        cube = area(user) / "looks" / f"{lid}.cube"
        if cube.exists():
            mask = cube.with_name(f"{lid}_mask.png")
            return cube, mask if mask.exists() else None
    raise ValueError("no such look")


# ---------------------------------------------------------------- adjustments (on top of a look): the maths is in grade.py
ADJUST, clean_adjust, adjust_rgb = g.ADJUST, g.clean_adjust, g.adjust_rgb


def adjust_key(a: dict) -> str:
    """A short name for a set of adjustments (for cache and file names); "" for none."""
    a = clean_adjust(a)
    if not a:
        return ""
    import hashlib
    return hashlib.sha1(json.dumps(a, sort_keys=True).encode()).hexdigest()[:8]


def baked(user: str, look: str, strength: float = 1.0, adj: dict | None = None):
    """The whole grade as one LUT (look at its strength, then the adjustments) and the look's brightness map (or None).
    look may be "" or "none": the adjustments alone."""
    if look in ("", "none", None):
        lut, mask = g.identity(), None
    else:
        cube, mask = _look(user, look)
        lut = g.read_cube(cube)
        s = max(0.0, min(1.0, float(strength)))
        if s < 1:
            lut = g.identity(lut.shape[0]) + s * (lut - g.identity(lut.shape[0]))
    return adjust_rgb(lut, adj or {}), mask


def _graded(user, fid, look, strength, img, adj=None):
    lut, mask = baked(user, look, strength, adj)
    out = g.apply(lut, img)
    return g.apply_mask(out, g.load(mask)[..., 0]) if mask is not None else out


def preview(user: str, fid: str, look: str, strength: float = 1.0, size: str = "l", adj: dict | None = None) -> Path:
    """A graded still of one file (cached): size "s" for the look grid, "l" for the before/after view."""
    size = "s" if size == "s" else "l"
    _file(user, fid)
    s = round(max(0.0, min(1.0, float(strength))), 2)
    d = area(user) / "previews"
    d.mkdir(parents=True, exist_ok=True)
    key = adjust_key(adj)
    out = d / f"{fid}__{(look or 'none').replace(':', '-')}__{s}__{size}{'__' + key if key else ''}.jpg"
    if not out.exists():
        img = g.load(area(user) / "thumbs" / (f"{fid}_s.jpg" if size == "s" else f"{fid}.jpg"))
        g.save(_graded(user, fid, look, s, img, adj), out)
    return out


def cube_file(user: str, look: str, strength: float = 1.0, adj: dict | None = None) -> Path:
    """The whole grade (look, strength, adjustments) as a .cube to download, for any editor."""
    lut, _ = baked(user, look, strength, adj)
    d = area(user) / "previews"
    d.mkdir(parents=True, exist_ok=True)
    s = round(max(0.0, min(1.0, float(strength))), 2)
    name = (look or "none").split(":")[-1][:20] + (f"-{int(s * 100)}" if s < 1 else "") + (f"-{adjust_key(adj)}" if adjust_key(adj) else "")
    out = d / f"cube__{name}.cube"
    if not out.exists():
        g.write_cube(lut, out, name)
    return out


def apply(user: str, fid: str, look: str, strength: float = 1.0, adj: dict | None = None) -> dict:
    """The full-size result: a picture at once, a video as a background job. {"out": name, "state": "done"|"working"}"""
    f, meta = _file(user, fid)
    lut, mask = baked(user, look, strength, adj)          # (also checks the look exists)
    s = round(max(0.0, min(1.0, float(strength))), 2)
    d = area(user) / "out"
    d.mkdir(parents=True, exist_ok=True)
    base = Path(meta["name"]).stem[:60].replace(" ", "-")
    ext = "jpg" if meta["kind"] == "picture" and meta["ext"] in ("jpg", "jpeg") else ("png" if meta["kind"] == "picture" else "mp4")
    key = adjust_key(adj)
    lname = (look or "none").split(":")[-1][:20]
    out = d / f"{fid}__{base}__{lname}__{int(s * 100)}{'__' + key if key else ''}.{ext}"
    if meta["kind"] == "picture":
        if not out.exists():
            g.save(_graded(user, fid, look, s, g.load(f), adj), out)
        return {"out": out.name, "state": "done", "url": f"/api/grade/raw/out/{out.name}"}
    key = str(out)
    with _lock:
        if out.exists() and key not in _jobs:
            return {"out": out.name, "state": "done", "url": f"/api/grade/raw/out/{out.name}"}
        if key in _jobs and _jobs[key]["state"] == "working":
            return {"out": out.name, **_jobs[key]}
        _jobs[key] = {"state": "working", "started": time.time(), "file": fid, "look": look}

    def run():
        tmp_cube = None
        try:
            tmp_cube = out.with_suffix(".cube")        # the whole grade, baked: look, strength, adjustments
            g.write_cube(lut, tmp_cube, "grade")
            use = tmp_cube
            part = out.with_name(out.stem + ".part.mp4")
            g.video(use, f, part, mask=str(mask) if mask else None)
            part.replace(out)
            _jobs[key] |= {"state": "done", "url": f"/api/grade/raw/out/{out.name}"}
        except Exception as e:  # noqa: BLE001
            _jobs[key] |= {"state": "failed", "error": str(e)[:300]}
        finally:
            if tmp_cube:
                tmp_cube.unlink(missing_ok=True)
    threading.Thread(target=run, daemon=True).start()
    return {"out": out.name, **_jobs[key]}


def job(user: str, out_name: str) -> dict:
    key = str(area(user) / "out" / out_name)
    j = _jobs.get(key)
    if j:
        return {"out": out_name, **j}
    if (area(user) / "out" / out_name).exists():
        return {"out": out_name, "state": "done", "url": f"/api/grade/raw/out/{out_name}"}
    raise ValueError("no such job")


def _new_look(user: str, lut, name: str, how: str, mask=None) -> dict:
    lid = secrets.token_hex(6)
    d = area(user) / "looks"
    d.mkdir(parents=True, exist_ok=True)
    g.write_cube(lut, d / f"{lid}.cube", name[:40] or "my look")
    if mask is not None:
        g.save_mask(mask, d / f"{lid}_mask.png")
    words = g.describe(lut)["words"]
    with _lock:
        idx = _index(user)
        idx["looks"][lid] = {"name": (name or "My look").strip()[:60], "how": how, "about": words, "mask": mask is not None,
                             "added": time.strftime("%Y-%m-%d %H:%M:%S")}
        _save(user, idx)
    return idx["looks"][lid] | {"id": "mine:" + lid}


def save_preset(user: str, look: str, strength: float, adj: dict, name: str) -> dict:
    """Their own preset: the look at its strength with their adjustments, baked into one look of theirs."""
    adj = clean_adjust(adj)
    if (look in ("", "none", None)) and not adj:
        raise ValueError("nothing to save yet: pick a look or make an adjustment first")
    lut, mask = baked(user, look, strength, adj)
    base = "" if look in ("", "none", None) else next((l["name"] for l in builtin_looks() if l["id"] == look), "")
    if look and look.startswith("mine:"):
        base = _index(user)["looks"].get(look[5:], {}).get("name", "")
    how = "your preset" + (f": {base}" if base else "") + (" + adjustments" if adj else "")
    out = _new_look(user, lut, name or "My preset", how, g.load(mask)[..., 0] if mask is not None else None)
    with _lock:
        idx = _index(user)
        idx["looks"][out["id"][5:]]["recipe"] = {"look": look or "none", "strength": strength, "adjust": adj}
        _save(user, idx)
    return out


# ---------------------------------------------------------------- asking Jev for a change, in words
# Their message ("make the darks darker and the colours more vibrant") becomes a job for the harness's worker, with the
# adjust skill (skills/adjust.md) in its prompt: it renders, measures and looks before it answers with slider values.
# One job at a time; they wait while another task (a site's build turn) has the model.
ASK_TIMEOUT = 20 * 60
_asks: dict[str, dict] = {}          # ask id -> {"user", "state", "reply", "adjust", "look", ...}
_ask_q: "queue.Queue[str]" = queue.Queue()
_ask_worker = None


def ask(user: str, fid: str, look: str, strength: float, adj: dict | None, text: str, history: list | None = None) -> dict:
    """Queue their request for the worker. Returns {"id", "state"}; poll ask_status."""
    global _ask_worker
    text = str(text or "").strip()[:1500]
    if not text:
        raise ValueError("say what to change")
    _file(user, fid)
    if look not in ("", "none", None):
        _look(user, look)
    aid = secrets.token_hex(6)
    with _lock:
        _asks[aid] = {"user": user, "file": fid, "look": look or "none", "strength": max(0.0, min(1.0, float(strength))),
                      "adjust_before": clean_adjust(adj), "text": text, "state": "queued", "queued": time.time(),
                      "history": [{"role": str(m.get("role")), "text": str(m.get("text"))[:400]}
                                  for m in (history or [])[-8:] if isinstance(m, dict)]}
        if _ask_worker is None or not _ask_worker.is_alive():
            _ask_worker = threading.Thread(target=_ask_loop, daemon=True)
            _ask_worker.start()
    _ask_q.put(aid)
    return ask_status(user, aid)


def ask_status(user: str, aid: str) -> dict:
    a = _asks.get(aid)
    if not a or a["user"] != user:
        raise ValueError("no such request")
    ahead = sum(1 for k in list(_ask_q.queue) if k != aid and _asks.get(k, {}).get("queued", 0) < a["queued"])
    out = {"id": aid, "state": a["state"], "ahead": ahead if a["state"] == "queued" else 0}
    for k in ("reply", "adjust", "look", "error", "steps", "started"):
        if k in a:
            out[k] = a[k]
    if a.get("started"):
        out["since"] = round(time.time() - a["started"])
    return out


def _ask_loop():
    while True:
        aid = _ask_q.get()
        a = _asks.get(aid)
        if not a or a["state"] != "queued":
            continue
        try:
            _ask_run(aid, a)
        except Exception as e:  # noqa: BLE001 - one broken request must not stop the queue
            a.update(state="failed", error=f"that didn't work: {type(e).__name__}: {str(e)[:200]}")


def _ask_run(aid: str, a: dict):
    import ask_harness as ah
    import job_skills
    import projects as pj
    user, fid = a["user"], a["file"]
    folder = area(user) / "asks" / aid
    folder.mkdir(parents=True, exist_ok=True)
    meta = _index(user)["files"][fid]
    still = folder / "still.jpg"
    import shutil
    shutil.copyfile(area(user) / "thumbs" / f"{fid}.jpg", still)
    a["state"] = "waiting for the model"
    worker = os.environ.get("JEVD_WORKER", "strata")
    while ah._processing(worker):            # another task (a site's build) has the model
        time.sleep(15)
    look = a["look"]
    if look == "none":
        look_text = "none (only the sliders)"
        flags = ""
    else:
        cube, mask = _look(user, look)
        info = next((l for l in builtin_looks() if l["id"] == look), None) or _index(user)["looks"].get(look[5:], {})
        look_text = f"{info.get('name', look)} ({info.get('about', '')})"
        flags = f"--look {cube.as_posix()} --strength {a['strength']}" + (f" --mask {mask.as_posix()}" if mask else "")
    hist = "\n".join(f"{'Them' if m['role'] == 'user' else 'You'}: {m['text']}" for m in a["history"]) or "(none)"
    job = f"""Job: change a picture's colour grade the way a person asks in words, in the Grade tab of an app. Follow your
skill below, step by step. No one is at the terminal: don't ask questions, decide.

The picture: `{still.as_posix()}` ({'a frame from their video ' if meta['kind'] == 'video' else 'their picture '}{meta['name']}).
The look on it: {look_text}.
For grade.py adjust, use these flags as they are: {flags or '(none: leave out --look)'}
Sliders already set (absolute values; the rest are 0): {json.dumps(a['adjust_before'])}
Ready-made looks, if they name one: {', '.join(l['id'] for l in builtin_looks())}

Earlier messages about this picture (oldest first):
{hist}

Their message: {a['text']}

Work in `{folder.as_posix()}` (write before.jpg and after.jpg there). Write your answer to
`{(folder / 'result.json').as_posix()}` as the skill says, then stop."""
    job += job_skills.block(["adjust"])
    log = folder / "turn.log"
    w = ah.WORKERS[worker]
    cmd = [str(ah.JEVH), "-c", job, "--project", str(ROOT), "--tier", w["tier"], "--as", ah.DEFAULT_PERSONA]
    if w["model"]:
        cmd += ["--model", w["model"]]
    a.update(state="working", started=time.time())
    import subprocess
    with open(log, "w", encoding="utf-8") as f:
        p = subprocess.Popen(cmd, stdin=subprocess.DEVNULL, stdout=f, stderr=subprocess.STDOUT, cwd=ROOT,
                             env=ah._worker_env() | {"JEVH_NO_LEARN": "1"}, **ah.NEW_SESSION)
        a["proc"] = p
        deadline = time.time() + ASK_TIMEOUT
        while p.poll() is None and time.time() < deadline:
            time.sleep(3)
            try:
                a["steps"] = pj.progress_of(log.read_text(encoding="utf-8", errors="replace"), 3)
            except OSError:
                pass
        if p.poll() is None:
            ah._kill_tree(p.pid)
    a.pop("proc", None)
    res = folder / "result.json"
    try:
        out = json.loads(res.read_text(encoding="utf-8-sig"))
    except (OSError, ValueError):
        a.update(state="failed", error="Jev didn't write an answer" + (" in time" if time.time() >= deadline else "") +
                 f" (its log: workspace/grading/.../asks/{aid}/turn.log). Try saying it another way.")
        return
    new_look = out.get("look") if isinstance(out.get("look"), str) else None
    if new_look:
        try:
            _look(user, new_look)
        except ValueError:
            new_look = None
    a.update(state="done", adjust=clean_adjust(out.get("adjust")), reply=str(out.get("reply") or "Done.")[:600],
             look=new_look or a["look"])


def cancel_ask(user: str, aid: str):
    import ask_harness as ah
    a = _asks.get(aid)
    if not a or a["user"] != user:
        raise ValueError("no such request")
    if a.get("proc"):
        ah._kill_tree(a["proc"].pid)
    if a["state"] in ("queued", "waiting for the model", "working"):
        a.update(state="failed", error="Stopped.")


def learn(user: str, before: str, after: str, name: str = "") -> dict:
    """A look from a before/after pair: the same picture as shot and as someone graded it."""
    fb, mb = _file(user, before)
    fa, ma = _file(user, after)
    if "picture" not in (mb["kind"],) or ma["kind"] != "picture":
        raise ValueError("a before/after pair is two pictures")
    b = g.load(fb, 1600)
    pairs = [(b, g._same(b, g.load(fa, 1600)))]
    lut, coef, total, rest = g.fit_grade(pairs)
    mask = None
    if coef is not None:
        k = 1920 / max(b.shape[:2])
        mask = g.mask_from(coef, round(b.shape[0] * k), round(b.shape[1] * k))
    look = _new_look(user, lut, name or f"From {Path(ma['name']).stem}", "learned from a before/after pair", mask)
    look["fit"] = (f"The edit changed the picture by {total[0]:.1f} (colour difference); the look reproduces it to "
                   f"{rest[0]:.1f}." + (" Part of the edit looks local (a mask or a brush): a look can't carry that part."
                                        if g.local_edit(rest[0], total[0]) else "")
                   + (f" Note: {g.LAST_NOTE}." if g.LAST_NOTE else ""))
    return look


def copy_look(user: str, reference: str, target: str, name: str = "", strength: float = 1.0) -> dict:
    """A look taken from a graded reference picture, fitted to one of their own pictures or videos."""
    fr, mr = _file(user, reference)
    ft, mt = _file(user, target)
    if mr["kind"] != "picture":
        raise ValueError("the reference is a picture")
    lut = g.match(g.load(fr, 1200), _still(ft, mt["kind"]) if mt["kind"] == "video" else g.load(ft, 1200),
                  strength=max(0.1, min(1.0, float(strength))))
    return _new_look(user, lut, name or f"Like {Path(mr['name']).stem}", "copied from a reference picture")


def remove_look(user: str, look: str):
    src, _, lid = look.partition(":")
    if src != "mine":
        raise ValueError("only your own looks can be deleted")
    _check(lid)
    with _lock:
        idx = _index(user)
        idx["looks"].pop(lid, None)
        _save(user, idx)
    for f in (area(user) / "looks").glob(f"{lid}*"):
        f.unlink(missing_ok=True)


def raw(user: str, rel: str) -> Path | None:
    """A file of theirs to send: /api/grade/raw/<files|thumbs|looks|out|previews>/<name>."""
    folder, _, name = rel.partition("/")
    if folder not in ("files", "thumbs", "looks", "out", "previews") or not re.fullmatch(r"[\w.+-]{1,200}", name) or ".." in name:
        return None
    f = area(user) / folder / name
    return f if f.is_file() else None
