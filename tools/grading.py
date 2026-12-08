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
import re
import secrets
import threading
import time
from pathlib import Path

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
    return {"looks": builtin_looks(), "mine": mine, "files": files,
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


def _lut(cube: Path, strength: float):
    lut = g.read_cube(cube)
    s = max(0.0, min(1.0, float(strength)))
    return lut if s >= 1 else g.identity(lut.shape[0]) + s * (lut - g.identity(lut.shape[0]))


def _graded(user, fid, look, strength, img):
    """The picture in the look; at a strength under 1, that far from the original toward the full look."""
    cube, mask = _look(user, look)
    full = g.apply(g.read_cube(cube), img)
    if mask is not None:
        full = g.apply_mask(full, g.load(mask)[..., 0])
    s = max(0.0, min(1.0, float(strength)))
    return full if s >= 1 else img + (full - img) * s


def preview(user: str, fid: str, look: str, strength: float = 1.0, size: str = "l") -> Path:
    """A graded still of one file in one look (cached): size "s" for the look grid, "l" for the before/after view."""
    size = "s" if size == "s" else "l"
    _file(user, fid)
    s = round(max(0.0, min(1.0, float(strength))), 2)
    d = area(user) / "previews"
    d.mkdir(parents=True, exist_ok=True)
    out = d / f"{fid}__{look.replace(':', '-')}__{s}__{size}.jpg"
    if not out.exists():
        _look(user, look)
        img = g.load(area(user) / "thumbs" / (f"{fid}_s.jpg" if size == "s" else f"{fid}.jpg"))
        g.save(_graded(user, fid, look, s, img), out)
    return out


def apply(user: str, fid: str, look: str, strength: float = 1.0) -> dict:
    """The full-size result: a picture at once, a video as a background job. {"out": name, "state": "done"|"working"}"""
    f, meta = _file(user, fid)
    cube, mask = _look(user, look)
    s = round(max(0.0, min(1.0, float(strength))), 2)
    d = area(user) / "out"
    d.mkdir(parents=True, exist_ok=True)
    base = Path(meta["name"]).stem[:60].replace(" ", "-")
    ext = "jpg" if meta["kind"] == "picture" and meta["ext"] in ("jpg", "jpeg") else ("png" if meta["kind"] == "picture" else "mp4")
    out = d / f"{fid}__{base}__{look.split(':')[1][:20]}__{int(s * 100)}.{ext}"
    if meta["kind"] == "picture":
        if not out.exists():
            g.save(_graded(user, fid, look, s, g.load(f)), out)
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
            use = cube
            if s < 1:                     # a weaker grade is its own LUT
                tmp_cube = out.with_suffix(".cube")
                g.write_cube(_lut(cube, s), tmp_cube, "strength")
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
                                        if g.local_edit(rest[0], total[0]) else ""))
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
