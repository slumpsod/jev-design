"""Projects for the app (library/app/): a website someone is building with the harness, one folder each.

  workspace/projects/<pid>/project.json   name, owner, brief, picks (features, starter/template, scheme), comments, chat
  workspace/projects/<pid>/site/          the website itself (index.html ...), served at /p/<pid>/
  workspace/projects/<pid>/site/assets/   the person's uploads (images, 3D, audio)
  workspace/projects/<pid>/logs/          one harness log per chat turn

The pid is random and unguessable: the preview link works without signing in (to show a client), but only the owner
can change anything (gallery_server.py checks). Chat turns run one at a time on the harness's main model through
tools/ask_harness.py; each turn is a fresh `paragon -c` that gets the project state and the recent chat in its prompt.
"""
import json
import os
import queue
import re
import secrets
import subprocess
import threading
import time
from pathlib import Path

import ask_harness as ah
import local
import printwork

ROOT = Path(__file__).resolve().parent.parent
PROJECTS = ROOT / "workspace/projects"
PROFILES = ROOT / "workspace/profiles"
LIB = ROOT / "library"
PID_RE = re.compile(r"^[a-f0-9]{16}$")
ASSET_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._ -]{0,90}\.(png|jpe?g|webp|gif|avif|svg|glb|gltf|bin|hdr|mp3|wav|ogg|m4a|flac|mp4|webm|mov|m4v|mkv|cube)$", re.I)
KINDS = {"image": ("png", "jpg", "jpeg", "webp", "gif", "avif", "svg"), "3d": ("glb", "gltf", "bin", "hdr"),
         "audio": ("mp3", "wav", "ogg", "m4a", "flac"), "video": ("mp4", "webm", "mov", "m4v", "mkv"), "look": ("cube",)}
MAX_ASSET = 80 * 1024 * 1024
MAX_VIDEO_ASSET = 4 * 1024 ** 3        # a video project's own footage (streamed to disk, never held in memory)
TURN_TIMEOUT = 3600
_lock = threading.RLock()

PLACEHOLDER = """<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>{name}</title><style>body{{margin:0;min-height:100vh;display:grid;place-items:center;font:16px/1.5 system-ui,sans-serif;
background:#f4f2ec;color:#444;text-align:center}}h1{{font-size:28px;color:#111;margin:0 0 8px}}</style></head>
<body><div><h1>{name}</h1><p>Nothing built yet. Tell the chat what you want, and the site appears here as it's built.</p></div></body></html>"""

FILM_PLACEHOLDER = """<!doctype html><html lang="en"><head><meta charset="utf-8"><title>{name}</title><style>body{{margin:0;min-height:100vh;
display:grid;place-items:center;font:16px/1.5 system-ui,sans-serif;background:#111;color:#bbb;text-align:center}}h1{{font-size:28px;
color:#fff;margin:0 0 8px}}</style></head><body><div><h1>{name}</h1><p>No film yet. Tell the chat what it's for, and Jev makes it
here, then renders the video.</p></div></body></html>"""


def kind_of(name):
    ext = name.rsplit(".", 1)[-1].lower()
    return next((k for k, exts in KINDS.items() if ext in exts), "file")


def path(pid):
    if not PID_RE.match(pid or ""):
        raise ValueError("no such project")
    return PROJECTS / pid


def load(pid):
    with _lock:
        f = path(pid) / "project.json"
        if not f.exists():
            raise ValueError("no such project")
        return json.loads(f.read_text(encoding="utf-8"))


def save(p):
    with _lock:
        p["updated"] = time.strftime("%Y-%m-%d %H:%M:%S")
        f = path(p["id"]) / "project.json"
        tmp = f.with_suffix(".tmp")
        tmp.write_text(json.dumps(p, indent=1), encoding="utf-8")
        tmp.replace(f)


def create(owner, name, brief="", kind="site", template="", fields=None):
    """A new project: a website (site/, the default), a film (film/: film.html, assets/, out/film.mp4), a print
    piece (print/: design.html from a print template with `fields` in its CONFIG, assets/, out/print.pdf ...) or a
    video edit of their own footage (video/: edit.json, assets/, transcripts/, out/video-16x9.mp4 ...)."""
    pid = secrets.token_hex(8)
    d = path(pid)
    if kind == "video":
        import video_edit
        video_edit.Project(d / "video").new()
        (d / "logs").mkdir()
        name = str(name or "").strip()[:80] or "Untitled video"
        p = {"id": pid, "owner": owner, "kind": "video", "name": name, "brief": str(brief or "")[:4000],
             "created": time.strftime("%Y-%m-%d %H:%M"), "features": [], "comments": [], "chat": [],
             "captions": "karaoke", "formats": ["16:9", "9:16"], "grade": "", "music": "", "scheme": "", "tidy": "normal"}
        save(p)
        apply_video_picks(p)
        return p
    if kind == "print":
        t = printwork.template(template)          # (raises for an unknown template before anything is made)
        d.mkdir(parents=True)
        (d / "logs").mkdir()
        printwork.new_design(d / "print", t["id"], fields or {})
        name = str(name or "").strip()[:80] or (fields or {}).get("company") or (fields or {}).get("name") or t["name"]
        p = {"id": pid, "owner": owner, "kind": "print", "name": str(name)[:80], "brief": str(brief or "")[:4000],
             "created": time.strftime("%Y-%m-%d %H:%M"), "template": "", "print_template": t["id"], "features": [], "comments": [], "chat": []}
        save(p)
        printwork.start_render(pid, d / "print")
        return p
    film = kind == "film"
    (d / ("film/assets" if film else "site/assets")).mkdir(parents=True)
    (d / "logs").mkdir()
    name = str(name or "").strip()[:80] or ("Untitled film" if film else "Untitled site")
    page = FILM_PLACEHOLDER if film else PLACEHOLDER
    (d / ("film/film.html" if film else "site/index.html")).write_text(page.format(name=name.replace("<", "&lt;")), encoding="utf-8")
    p = {"id": pid, "owner": owner, "kind": "film" if film else "site", "name": name, "brief": str(brief or "")[:4000],
         "created": time.strftime("%Y-%m-%d %H:%M"), "features": [], "starter": "", "template": "", "scheme": "", "fonts": "",
         "comments": [], "chat": []}
    if film:
        p |= {"pieces": [], "base": "", "grade": "", "sound": "soft", "format": "16:9", "length": 20}
    save(p)
    publish(pid)
    return p


def is_film(pid):
    return (path(pid) / "film").is_dir()


def is_print(pid):
    return (path(pid) / "print").is_dir()


def is_video(pid):
    return (path(pid) / "video").is_dir()


def work_dir(pid):
    """Where the worker writes: film/ for a film, print/ for a print piece, video/ for a video edit, site/ for a site."""
    return path(pid) / ("film" if is_film(pid) else "print" if is_print(pid) else "video" if is_video(pid) else "site")


def mine(owner):
    out = []
    for f in PROJECTS.glob("*/project.json"):
        try:
            p = json.loads(f.read_text(encoding="utf-8"))
        except ValueError:
            continue
        if p.get("owner", "").lower() == owner.lower():
            out.append({k: p.get(k) for k in ("id", "name", "updated", "created")} | {"kind": p.get("kind") or "site",
                       "features": len(p.get("features") or []) + len(p.get("pieces") or [])})
    return sorted(out, key=lambda x: x.get("updated") or "", reverse=True)


def assets(pid):
    d = work_dir(pid) / "assets"
    base = (f"/p/{pid}/film/assets" if is_film(pid) else f"/p/{pid}/print/assets" if is_print(pid)
            else f"/p/{pid}/video/assets" if is_video(pid) else f"/p/{pid}/assets")
    return [{"name": f.name, "kind": kind_of(f.name), "size": f.stat().st_size, "url": f"{base}/{f.name}"}
            for f in sorted(d.iterdir()) if f.is_file() and ASSET_RE.match(f.name)] if d.exists() else []


def version(pid, folder="shown"):
    """Newest change to the shown (finished) site, or with folder="site" to the work in progress. A film: its rendered
    video (out/film.mp4), or with folder="site" its film.html."""
    if is_film(pid):
        f = path(pid) / "film" / ("out/film.mp4" if folder == "shown" else "film.html")
        return f.stat().st_mtime if f.exists() else 0
    if is_video(pid):         # a video edit: its newest export, or with folder="site" its edit.json
        d = path(pid) / "video"
        if folder != "shown":
            f = d / "edit.json"
            return f.stat().st_mtime if f.exists() else 0
        return max((f.stat().st_mtime for f in (d / "out").glob("video-*.mp4")), default=0)
    if is_print(pid):         # a print piece: its rendered PDF, or with folder="site" its design.html
        f = path(pid) / "print" / ("out/print.pdf" if folder == "shown" else "design.html")
        return f.stat().st_mtime if f.exists() else 0
    d = path(pid) / folder
    return max((f.stat().st_mtime for f in d.rglob("*") if f.is_file() and "assets" not in f.parts), default=0)


def publish(pid):
    """A turn ended: its site becomes the one the canvas and the shared link show (shown/, without assets/, which
    are always served from site/assets/ so uploads appear at once). The half-built states in between are only seen
    by peeking at /p/<pid>/_live/."""
    import shutil
    d = path(pid)
    if is_film(pid) or is_print(pid) or is_video(pid):     # a film's or video's finished state is its rendered video, a print piece's its PDF
        return
    tmp = d / "shown.new"
    shutil.rmtree(tmp, ignore_errors=True)
    shutil.copytree(d / "site", tmp, ignore=lambda folder, names: ["assets"] if Path(folder) == d / "site" else [])
    shutil.rmtree(d / "shown", ignore_errors=True)
    tmp.rename(d / "shown")


FEATURE_IDS = None


def feature_ids():
    global FEATURE_IDS
    if FEATURE_IDS is None:
        FEATURE_IDS = {f.stem for f in (LIB / "features").glob("*.yaml")}
    return FEATURE_IDS


FILM_FORMATS = {"16:9": "1920x1080 (the default: leave w and h out of Film.create)",
                "9:16": "vertical 1080x1920: Film.create({ w: 1080, h: 1920, ... })",
                "1:1": "square 1080x1080: Film.create({ w: 1080, h: 1080, ... })"}
SOUNDS = ("none", "soft", "medium", "hard")


def motion_catalog():
    return json.loads((LIB / "app/motion.json").read_text(encoding="utf-8"))


def update(p, d):
    """The person's picks from the library page / canvas (validated)."""
    if p.get("kind") == "video":
        import video_edit as ve
        if "captions" in d:
            p["captions"] = d["captions"] if d["captions"] in VIDEO_CAPTIONS else "karaoke"
        if "formats" in d:
            p["formats"] = [x for x in dict.fromkeys(d["formats"] or []) if x in ve.FORMATS][:4] or ["16:9"]
        if "grade" in d:
            p["grade"] = d["grade"] if (LIB / "grades" / f"{d['grade']}.cube").exists() else ""
        if "music" in d:
            p["music"] = d["music"] if (LIB / "music" / str(d["music"]) / "track.ogg").exists() else ""
        if "tidy" in d:
            p["tidy"] = d["tidy"] if d["tidy"] in VIDEO_TIDY else "normal"
        if "scheme" in d:
            p["scheme"] = re.sub(r"[^a-z0-9:-]", "", str(d["scheme"] or "").lower())[:60]
        apply_video_picks(p)
    if p.get("kind") == "film":
        cat = motion_catalog()
        if "pieces" in d:
            ok = {x["id"] for x in cat["pieces"]}
            p["pieces"] = [x for x in dict.fromkeys(d["pieces"] or []) if x in ok][:30]
        if "base" in d:
            p["base"] = d["base"] if d["base"] in {x["id"] for x in cat["films"]} else ""
        if "grade" in d:
            p["grade"] = d["grade"] if d["grade"] in {x["id"] for x in cat["looks"]} else ""
        if "sound" in d:
            p["sound"] = d["sound"] if d["sound"] in SOUNDS else "soft"
        if "format" in d:
            p["format"] = d["format"] if d["format"] in FILM_FORMATS else "16:9"
        if "length" in d:
            try:
                p["length"] = max(3, min(180, int(d["length"])))
            except (TypeError, ValueError):
                pass
    if "mylib" in d:                    # Your library: a style of theirs (or shared with them), the brand kit, their media
        import mylibrary
        p["mylib"] = mylibrary.clean_pick(p["owner"], d["mylib"])
    if "name" in d:
        p["name"] = str(d["name"] or "").strip()[:80] or p["name"]
    if "brief" in d:
        p["brief"] = str(d["brief"] or "")[:4000]
    if "features" in d:
        p["features"] = [f for f in dict.fromkeys(d["features"] or []) if f in feature_ids()][:60]
    for k, n in (("starter", 48), ("template", 48), ("scheme", 60), ("fonts", 20)):
        if k in d:
            p[k] = re.sub(r"[^a-z0-9:-]", "", str(d[k] or "").lower())[:n]
    return p


def add_comment(p, d):
    c = {"id": "c" + str(1 + max([int(x["id"][1:]) for x in p["comments"]] or [0])), "text": str(d.get("text") or "")[:1000],
         "selector": str(d.get("selector") or "")[:400], "quote": str(d.get("quote") or "")[:200],
         "x": float(d.get("x") or 0), "y": float(d.get("y") or 0), "page": str(d.get("page") or "")[:120],
         "status": "open", "at": time.strftime("%Y-%m-%d %H:%M")}
    if not c["text"].strip():
        raise ValueError("write the comment first")
    p["comments"].append(c)
    return c


# ---------------------------------------------------------------- video edits (video/: edit.json, tools/video_edit.py)
VIDEO_CAPTIONS = ("karaoke", "pop", "highlight", "clean", "editorial", "none")
# how hard the edit tidies speech: fillers and stutters out, and pauses longer than this many seconds
VIDEO_TIDY = {"off": None, "gentle": 1.0, "normal": 0.6, "tight": 0.35}
VIDEO_JOBS: dict[str, dict] = {}     # pid -> {state: working|done|failed, what, log, error, started}
_VIDEO_LOCK = threading.Lock()       # one video job at a time (they use the GPU and every core)


def video_project(pid):
    import video_edit
    return video_edit.Project(path(pid) / "video")


def apply_video_picks(p):
    """The picks on the page go straight into edit.json, so a render without the chat uses them too."""
    vp = video_project(p["id"])
    if not vp.edit_file.exists():
        return
    e = json.loads(vp.edit_file.read_text(encoding="utf-8"))
    cap = e.get("captions") or {}
    cap["style"] = p.get("captions") or "karaoke"
    e["captions"] = cap
    e["formats"] = p.get("formats") or ["16:9", "9:16"]
    e["grade"] = {"look": p["grade"], "strength": (e.get("grade") or {}).get("strength", 0.8)} if p.get("grade") else None
    e["music"] = {**(e.get("music") or {}), "track": p["music"]} if p.get("music") else None
    tidy = p.get("tidy") or "normal"
    e["silence"] = VIDEO_TIDY.get(tidy)
    e["fillers"] = e["repeats"] = tidy != "off"
    if p.get("scheme"):
        e["scheme"] = p["scheme"]
    vp.edit_file.write_text(json.dumps(e, indent=1), encoding="utf-8")


def add_clip(pid, name):
    """A new video upload joins the end of the edit (the person can reorder in the chat)."""
    vp = video_project(pid)
    vp.add_clip(vp.assets / name)


def can_transcribe():
    import video_setup
    return bool(video_setup.whisper_cli() and video_setup.model_path().exists())


def video_job(pid):
    return VIDEO_JOBS.get(pid) or {"state": "none"}


def start_video_job(pid, what, url="", name="", formats=None, draft=False):
    """Import a link, transcribe a clip or render, in the background, one at a time on this machine.
    what: "import" (url) | "transcribe" (name) | "render" (formats, draft)."""
    import video_edit as ve
    cur = VIDEO_JOBS.get(pid)
    if cur and cur.get("state") == "working":
        return cur
    if what == "import" and not re.match(r"^https?://\S+$", str(url or "").strip()):
        raise ValueError("paste a link that starts with http:// or https://")
    st = VIDEO_JOBS[pid] = {"state": "working", "what": what, "log": [], "error": "", "started": time.time()}
    log = lambda m: st["log"].append(str(m)[:300])

    def go():
        vp = video_project(pid)
        try:
            if not _VIDEO_LOCK.acquire(blocking=False):
                log("waiting for another video job to finish")
                _VIDEO_LOCK.acquire()
            try:
                if what == "import":
                    f = ve.import_link(vp, url.strip(), log=log)
                    add_clip(pid, f.name)
                    if ve.kind(f) == "video" and ve.probe(f)["audio"] and can_transcribe():
                        ve.transcribe(vp, f, log=log)
                    st["file"] = f.name
                elif what == "transcribe":
                    f = vp.src(name)
                    if ve.probe(f)["audio"]:
                        ve.transcribe(vp, f, log=log)
                    else:
                        log(f"{f.name} has no sound: nothing to transcribe")
                elif what == "render":
                    st["result"] = ve.render(vp, formats or None, draft, log=log)
            finally:
                _VIDEO_LOCK.release()
            st.update(state="done", ended=time.time())
        except BaseException as e:  # noqa: BLE001 - shown on the canvas (SystemExit carries the tool's message)
            st.update(state="failed", error=(str(e).strip().splitlines() or [type(e).__name__])[-1][:400], ended=time.time())
    threading.Thread(target=go, daemon=True, name=f"video-{what}-{pid}").start()
    return st


def video_state(pid):
    """What the video canvas shows: the edit, each clip's words (cut ones marked), the exports, the job."""
    import video_edit as ve
    vp = video_project(pid)
    e = vp.edit()
    clips, notes = [], []
    kept_by = {}
    try:
        pl = ve.plan(vp, e, notes)
        length = pl["length"]
        for c in e["clips"]:
            if c.get("src") and c.get("_kept") is not None:
                kept_by[c["src"]] = c["_kept"]
    except SystemExit as x:
        length, notes = 0, notes + [str(x)]
    for i, c in enumerate(e["clips"]):
        if "src" not in c:
            clips.append({"i": i, "multicam": True})
            continue
        try:
            src = vp.src(c["src"])
        except SystemExit as x:
            clips.append({"i": i, "src": c["src"], "missing": str(x)})
            continue
        words = vp.words(src)
        kept = kept_by.get(c["src"])
        if words is not None and kept is not None:
            words = [{"id": w["id"], "t": w["text"], "s": w["start"], "p": w.get("p", 1),
                      "cut": not any(a <= (w["start"] + w["end"]) / 2 < b for a, b in kept)} for w in words]
        elif words is not None:
            words = [{"id": w["id"], "t": w["text"], "s": w["start"], "p": w.get("p", 1), "cut": False} for w in words]
        clips.append({"i": i, "src": c["src"], "cut": c.get("cut") or [], "words": words, "info": ve.describe(src)})
    outs = [{"format": f.stem.replace("video-", "").replace("x", ":"), "url": f"/p/{pid}/video/out/{f.name}",
             "poster": f"/p/{pid}/video/out/{f.stem}.jpg", "at": f.stat().st_mtime, "size": f.stat().st_size}
            for f in sorted((vp.out).glob("video-*.mp4"))]
    return {"edit": {k: v for k, v in e.items() if not k.startswith("_")}, "clips": clips, "length": length,
            "notes": notes, "outputs": outs, "job": video_job(pid),
            "tools": {"whisper": bool(ve.video_setup.whisper_cli()), "ytdlp": ve.video_setup.ytdlp_ok()}}


def set_video_cuts(pid, clip, cut):
    """The transcript pane: the word ranges cut from clip `clip` (["w12-w18", "w40"])."""
    vp = video_project(pid)
    e = json.loads(vp.edit_file.read_text(encoding="utf-8"))
    if not 0 <= int(clip) < len(e.get("clips") or []):
        raise ValueError("no such clip")
    cut = [str(x) for x in cut or [] if re.fullmatch(r"w\d+(-w\d+)?", str(x))][:2000]
    e["clips"][int(clip)]["cut"] = cut
    vp.edit_file.write_text(json.dumps(e, indent=1), encoding="utf-8")


VIDEO_JOB_TEXT = """Job: you are editing a video of the person's own footage with them, in a chat. They see the exported videos
when your turn ends, so finish what the message asks and leave fresh exports.

The video project is `{dir}` (absolute path; your working directory is somewhere else, so use full paths; the
library is `{root}/library`). The edit is `{dir}/edit.json`: you change the video by changing that file, then
running `{python} {root}/tools/video_edit.py {dir} check`, looking at the contact sheets, and rendering with
`{python} {root}/tools/video_edit.py {dir} render`. Their footage, photos, music and logos are in `{dir}/assets/`,
the transcripts (word ids to cut by) in `{dir}/transcripts/`. Write only inside `{dir}`. Never write FFmpeg
commands for the edit yourself, never start a server, and never call /api/.

The video: **{name}**. What it is for, in their words (names, claims and words come from here and from their
footage: never invent a name, a number or a quote):
{brief}

What they picked on the Video page:
{picks}

Their files:
{assets}

The edit now (edit.json):
{edit}

The conversation so far (oldest first):
{history}

Their new message:
{message}

Do what the message asks, following your skill below: read the transcript (`words --cut`), make the edit in
edit.json, `check`, look at the sheets, fix, then `render` (the turn is cut off after an hour). Stop when the
exports are rendered and the message is done: they will ask for more.

End with a short reply to them: two or three plain sentences on the edit (its length, what was cut, what was added)
and anything you need from them."""


def video_picks_text(p):
    import video_edit as ve
    lines = [f"- Formats: {', '.join(p.get('formats') or ['16:9'])}",
             f"- Captions: {p.get('captions') or 'karaoke'}",
             f"- Tidy the speech: {p.get('tidy') or 'normal'} (fillers and stutters out, pauses over "
             f"{VIDEO_TIDY.get(p.get('tidy') or 'normal')} s cut)" if (p.get('tidy') or 'normal') != "off" else "- Tidy the speech: off (keep every word and pause)",
             f"- Colour look: {p['grade']}" if p.get("grade") else "- Colour look: none",
             f"- Music: library track {p['music']}" if p.get("music") else "- Music: none picked",
             f"- Colours for titles: scheme {p['scheme']}" if p.get("scheme") else "- Colours for titles: choose a scheme that fits"]
    return "\n".join(lines) + "\n(These are already in edit.json; change them only if the message asks.)"


# ---------------------------------------------------------------- chat turns (one at a time, on the main model)
JOB = """Job: you are building a website with a person, in a chat. Their preview shows the site as it is at the end of each
turn (they see your result when you stop, not the half-built states), so finish what the message asks and
leave the site working.

The project is `{dir}` (absolute path; your working directory is somewhere else, so use full paths; the library is
`{root}/library`). The site is `{dir}/site/` (start page `index.html`); their uploads
are in `{dir}/site/assets/` (use them as `assets/<file>`). Write only inside `{dir}/site/`.

Everything you need to use their picks is in "How to use the picks" below: the scheme's colours, the starter's plan
and, for each feature, how to mount it and every knob. (The harness's "Skills you can use" were learned on other jobs
and give other paths and checkers: this job's instructions win, so don't open them.) Text in the defaults, like words or captions, is the
demo's: write the site's own. Build from that; don't read the features' code or demos (open
one only if its mount fails and the card doesn't say why), and don't read the server or tools code. The library's
other pieces (photos(), fonts(), marks(), CDN in `/demo-kit/kit.js`; the starters' greybox pages) are described in
`{root}/docs/building-a-site.md` if you need them. The site is served at /p/{pid}/ (the work in progress at http://127.0.0.1:{port}/p/{pid}/_live/ :
the server is already running, never start another), so load library code by absolute path: `/demo-kit/kit.js`, `/demo-kit/kit.css`, `/features/<id>/feature.js` (+ its
`feature.css`), `/starters/base.css`; never copy a feature's code into the site, and never call /api/ from it. No knob panel: keep knob values in
one CONFIG object at the top of the site's script.

The site: **{name}**. What it is for, in their words (the site's business, place, offer and mood come from here: never
invent a different business, name or place; where it doesn't say, write plausible placeholder text that fits it):
{brief}

What they picked in the library:
{picks}

How to use the picks:
{notes}

Their uploads:
{assets}

Open comments they pinned on the site (each says which element; deal with them if this message asks, or if they
are small and clearly right):
{comments}

The conversation so far (oldest first):
{history}

Their new message:
{message}

Do what the message asks, following your skill below (if it is the first build, that is the whole site within your
first few steps; the turn is cut off after an hour). Stop when the message is done: they will ask for more.

End with a short reply to them: two or three plain sentences on what you did and anything you need from them. If
you dealt with comments, add a last line `RESOLVED: c1, c3` with their ids."""

# The checker named in the website skill, for an app project (its old JOB text, kept word for word).
CHECK = ("`{python} {root}/tools/check_project.py {pid}` (its `layout:` warnings: a heading taking a cell in a card grid, text "
         "running into text or half over a picture, sideways scrolling, something the pointer leaves changed: its "
         "after-pointer screenshot shows it at rest)")


def piece_cards(ids):
    """Their picked pieces' cards from library/motion/PIECES.md (what it is, use/avoid, returns, import and knobs)."""
    text = (LIB / "motion/PIECES.md").read_text(encoding="utf-8")
    cards = {m.group(1): m.group(0).strip() for m in re.finditer(r"^## ([a-z0-9-]+)\n.*?(?=^## |\Z)", text, re.M | re.S)}
    return "\n\n".join(cards[i] for i in ids if i in cards)


def sting_suggestion(p):
    """A starting look for a sting that isn't the examples' mark-beside-name lockup: logo-sting's reveal picked by the
    brief's mood, its layout varied by project (every Haiku sting in rounds 3-6 had the same lockup)."""
    import zlib
    brief = (p.get("brief") or "").lower()
    reveal = ("decode" if re.search(r"\b(tech|data|software|ai|cloud|security|audio|code|digital|network|signal)", brief)
              else "letters" if re.search(r"\b(calm|quiet|premium|elegant|luxury|craft|studio|architect|precise|minimal)", brief)
              else "split" if re.search(r"\b(bold|launch|sport|energy|loud|festival|event|music|game)", brief)
              else ["letters", "split", "decode"][zlib.crc32((p.get("name") or brief).encode()) % 3])
    layout = ["stacked", "name"][zlib.crc32((p.get("name") or "") .encode() + b"L") % 2]
    return (f"Start this one from `logo-sting` with `layout: \"{layout}\"` and `reveal: \"{reveal}\"` (its card in "
            "PIECES.md lists the others), not the mark-beside-the-name lockup every example and earlier sting used")


def film_picks_text(p):
    cat = motion_catalog()
    lines = [f"- Format: {p.get('format') or '16:9'}: {FILM_FORMATS.get(p.get('format') or '16:9')}",
             f"- Length: about {p.get('length') or 20} seconds"]
    base = next((f for f in cat["films"] if f["id"] == p.get("base")), None)
    if not base:                        # none picked: the nearest by shape, so a sting or a reel isn't invented from nothing
        fmt, length = p.get("format") or "16:9", float(p.get("length") or 20)
        brief = p.get("brief") or ""
        sting = ("sting-signal" if re.search(r"\b(tech|data|software|ai|app|cloud|security|audio|radio|code|dev|digital|network)", brief, re.I)
                 else "sting-particles" if re.search(r"\b(launch|bold|energy|sport|event|festival|music|game|product)", brief, re.I)
                 else "sting-wordmark")
        near = (sting if length <= 8 else "social-vertical" if fmt == "9:16" else
                "app-explainer" if re.search(r"\b(app|how (it|to)|explain|steps?|order|book|sign up)\b", p.get("brief") or "", re.I) else None)
        base = next((f for f in cat["films"] if f["id"] == near), None)
    lines.append(f"- Start from the example film `{{root}}/library/motion/{base['page'][len('motion/'):]}` ({base['about']}): copy its "
                 "shape and pacing, not its words" + (
                     ". Open and read all three sting examples before you write a line: "
                     "`{root}/library/motion/films/sting-wordmark/film.html` (a mark springs in through a round "
                     "reveal), `{root}/library/motion/films/sting-signal/film.html` (a panel closes to a dot, the name "
                     "decodes out of random letters) and `{root}/library/motion/films/sting-particles/film.html` "
                     "(a cloud of light gathers into the letter, then the name). Take the opening move that suits this "
                     "brand, or combine two, and give it this brand's own mark, scheme, type and layout: a sting that "
                     "is one example with a new name is not finished. " + sting_suggestion(p)
                     if base["id"].startswith("sting-") else "") if base else
                 "- No example picked: start from the one nearest the brief's mood in `{root}/library/motion/films/`")
    lines.append(f"- Colours: `Film.create({{ scheme: \"{p['scheme']}\" }})`" if p.get("scheme") else "- Colours: choose a scheme that fits")
    look = next((g for g in cat["looks"] if g["id"] == p.get("grade")), None)
    lines.append(f"- Colour look: `grade: \"{look['id']}\"` in Film.create ({look['what']})" if look else "- Colour look: none")
    snd = p.get("sound") or "soft"
    lines.append("- Sound effects: none (a silent film)" if snd == "none" else
                 f"- Sound effects: yes, {snd} intensity throughout (follow the sound skill; a few well-placed ones)")
    pieces = p.get("pieces") or []
    lines.append("- Pieces they picked (use each, in an order that fits): " + ", ".join(f"`{x}`" for x in pieces) if pieces
                 else "- Pieces: none picked: choose from library/motion/PIECES.md")
    return "\n".join(lines).replace("{root}", ROOT.as_posix())


FILM_JOB = """Job: you are making a film (motion graphics, rendered to an MP4) with a person, in a chat. They see the rendered
video when your turn ends (and can scrub film.html live), so finish what the message asks and leave a rendered film.

The film's folder is `{dir}` (absolute path; your working directory is somewhere else, so use full paths; the
library is `{root}/library`). Write the film as `{dir}/film.html` and render it to `{dir}/out/film.mp4`. Their uploads
are in `{dir}/assets/`: use them in the film as `assets/<file>` (a relative path, so the film plays both in the
renderer and in their browser; never `/film/assets/` or a disk path). Write only inside `{dir}`. The app's server is
already running: never start another, and never call /api/.

The film: **{name}**. What it is for, in their words (the film's business, subject, words and mood come from here:
never invent a different business, name, numbers or quotes; where it doesn't say, keep the words short and plain):
{brief}

What they picked on the Motion page:
{picks}

The cards for the pieces they picked (from library/motion/PIECES.md; the rest are there too):
{cards}

Their uploads:
{assets}

The conversation so far (oldest first):
{history}

Their new message:
{message}

Do what the message asks, following your skill below: shot list, the whole film in one go within your first few
steps, `--check` and look at the contact sheet, fix, then render `out/film.mp4` (the turn is cut off after an hour).
Stop when the film is rendered and the message is done: they will ask for more.

End with a short reply to them: two or three plain sentences on the film (its length and scenes) and anything you
need from them."""


PRINT_JOB = """Job: you are making a print piece ({what}) with a person, in a chat. They see the rendered proofs and can
download the print files when your turn ends, so finish what the message asks and leave it rendered.

The design's folder is `{dir}` (absolute path; your working directory is somewhere else, so use full paths; the
library is `{root}/library`). The design is `{dir}/design.html`, made from the print template `{template}`
(`{root}/library/print/templates/{template}/`). Its words, colours, fonts and format are in the CONFIG block at the
top of its script: change those first; change its CSS and markup for anything CONFIG can't do. Their uploads are in
`{dir}/assets/`: use them as `assets/<file>` (a relative path). Write only inside `{dir}`. The app's server is
already running: never start another, and never call /api/.

The piece: **{name}**. What it is for, in their words (the business, names, numbers and words come from here and
from CONFIG: never invent a different business, name, phone number, address or quote):
{brief}

Its CONFIG now:
{config}

Their uploads:
{assets}

The conversation so far (oldest first):
{history}

Their new message:
{message}

Do what the message asks, following your skill below: edit design.html, render with
`{python} {root}/tools/render_print.py {dir}`, fix every problem it prints, look_at the proofs in `{dir}/out/`, fix
what looks wrong, render again. Stop when it is rendered with no problems and the message is done.

End with a short reply to them: two or three plain sentences on what changed, any problem you could not fix, and
anything you need from them (a logo file, a missing phone number)."""


def picks_text(p):
    lines = []
    if p.get("template"):
        lines.append(f"- Their own template `{p['template']}`: workspace/profiles/{p['owner'].lower()}/templates/{p['template']}.json "
                     "(sections from starters, in order; see docs/building-a-site.md)")
    if p.get("starter"):
        lines.append(f"- Starter (the page's rough shape): library/starters/{p['starter']}/ (index.html + starter.yaml)")
    if p.get("scheme"):
        s = p["scheme"]
        lines.append(f"- Colour scheme `{s}`" + (f": workspace/profiles/{p['owner'].lower()}/schemes/{s[5:]}.json"
                                                 if s.startswith("mine:") else " from library/schemes.yaml")
                     + (f", fonts `{p['fonts']}`" if p.get("fonts") else ""))
    for f in p.get("features") or []:
        lines.append(f"- Feature `{f}` (its card is below)")
    return "\n".join(lines) or "- nothing yet: choose what fits the message"


def _yaml(f):
    import yaml
    try:
        return yaml.safe_load(f.read_text(encoding="utf-8")) or {}
    except (OSError, ValueError, yaml.YAMLError):
        return {}


def usage_card(fid, cap=4500):
    """What a worker needs to USE a feature, so it need not read the whole feature.js (a turn on a local model spent
    40 of its 77 steps reading library code before writing a line): the module's header comment (what it does, what
    markup it takes), its `defaults` (every knob, commented), the mount signature, whether it has a stylesheet, and
    the yaml's needs and fallbacks."""
    y = _yaml(LIB / "features" / f"{fid}.yaml")
    js = LIB / "features" / fid / "feature.js"
    out = [f"### `{fid}`: {y.get('name', fid)}"]
    if js.exists():
        src = js.read_text(encoding="utf-8", errors="replace")
        head = []
        for line in src.splitlines():
            if line.startswith("//"):
                head.append(line)
            elif line.strip() and not line.startswith("import"):
                break
        out.append("\n".join(head[1:]))                 # line 0 is just the file path
        m = re.search(r"^export const defaults = \{.*?^\};", src, re.M | re.S)
        if m:
            out.append(m.group(0))
        m = re.search(r"^export (?:async )?function mount\([^)]*\)", src, re.M)
        call = re.sub(r"^export (?:async )?function ", "", m.group(0)) if m else "mount(el, knobs)"   # (outside the f-string: Python 3.11)
        out.append(f"Use: `const api = await (await import(\"/features/{fid}/feature.js\")).{call}`"
                   + (f" and link `/features/{fid}/feature.css`" if (js.parent / "feature.css").exists() else " (no stylesheet)"))
    else:
        out.append(str(y.get("what", "")).strip())
        knobs = "; ".join(f"{k.get('name')}={k.get('default')}" for k in y.get("knobs") or [] if isinstance(k, dict))
        out.append(f"No module: lift the effect from library/features/{fid}/demo.html. Knobs: {knobs}")
    needs = [n.get("lib", "") if isinstance(n, dict) else str(n) for n in y.get("needs") or []]
    needs = [n for n in needs if n and n.lower() != "none"]
    if needs:
        out.append("Needs: " + ", ".join(needs))
    fb = y.get("fallbacks")
    if fb:
        fb = "; ".join(f"{k}: {v}" for k, v in fb.items()) if isinstance(fb, dict) else str(fb)
        out.append("Fallbacks and gotchas: " + " ".join(fb.split())[:900])
    card = "\n".join(s for s in out if s)
    return card if len(card) <= cap else card[:cap] + "\n... (cut: the rest is in feature.js)"


def scheme_text(p):
    s = p.get("scheme") or ""
    if s.startswith("mine:"):
        y = {}
        f = PROFILES / re.sub(r"[^a-z0-9._-]", "_", p["owner"].lower()) / "schemes" / f"{s[5:]}.json"
        try:
            y = json.loads(f.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            pass
    else:
        y = next((x for x in _yaml(LIB / "schemes.yaml").get("schemes") or [] if x.get("id") == s), {})
    roles = y.get("roles") or {}
    if not roles:
        return ""
    return (f"Scheme `{s}` ({y.get('mood', '')}): " + ", ".join(f"--{k}: {v}" for k, v in roles.items())
            + (". Accent is not for body text." if y.get("accent_as_text") is False else "") + " Set these as CSS variables on :root and use only the roles.")


# ---------------------------------------------------------------- an existing site's pictures and words (site_import.py)
IMPORTS: dict[str, dict] = {}       # pid -> {state: working|done|failed, url, log: [...], counts, error}
_IMPORT_LOCK = threading.Lock()     # one import at a time (each runs a browser)
_SITE_ADDR = re.compile(r"^(https?://)?[A-Za-z0-9.-]+\.[A-Za-z]{2,}(:\d+)?(/\S*)?$|^https?://(127\.0\.0\.1|localhost)(:\d+)?(/\S*)?$")


def imported(pid):
    """The last import's manifest (url, pages, pictures, brand, counts), or None."""
    f = path(pid) / "imported" / "manifest.json"
    try:
        return json.loads(f.read_text(encoding="utf-8")) if f.exists() else None
    except ValueError:
        return None


def start_import(pid, url, pages=6, again=False):
    """Fetch an existing site's pictures and words into the project, in the background. -> the import's state."""
    url = str(url or "").strip()
    if not _SITE_ADDR.match(url):
        raise ValueError("give the site's address, like halden.coffee or https://halden.coffee/")
    last = IMPORTS.get(pid, {})
    if last.get("state") == "working":
        return last
    if not again and last.get("state") == "done" and last.get("url") == url and time.time() - last.get("ended", 0) < 120:
        return last                       # asked again straight after it finished (a page polling with POST): not a new import
    st = IMPORTS[pid] = {"state": "working", "url": url, "log": [], "counts": {}, "error": ""}

    def go():
        import asyncio
        import site_import
        with _IMPORT_LOCK:
            try:
                r = asyncio.run(site_import.run(url, work_dir(pid), max(1, min(12, int(pages or 6))),
                                                log=lambda m: st["log"].append(str(m)[:200])))
                st.update(state="done", counts=r["counts"], pictures=len(r["pictures"]), pages=len(r["pages"]), ended=time.time())
            except Exception as e:  # noqa: BLE001 - shown on the canvas
                st.update(state="failed", error=str(e).splitlines()[0][:300] if str(e) else type(e).__name__)
    threading.Thread(target=go, daemon=True, name=f"import-{pid}").start()
    return st


def asset_lines(pid):
    """The uploads for the job, each picture from their old site saying what it was there."""
    man = {x["file"]: x for x in (imported(pid) or {}).get("pictures", [])}
    out = []
    for a in assets(pid):
        line = f"- assets/{a['name']} ({a['kind']}, {a['size'] // 1024} KB)"
        m = man.get(f"assets/{a['name']}")
        if m:
            line += f", from their old site: {m['role']}" + (f" {m['w']}x{m['h']}" if m.get("w") else "") + (f", alt “{m['alt'][:60]}”" if m.get("alt") else "")
        out.append(line)
    return "\n".join(out) or "- none"


def imported_note(pid):
    """What the job says about an imported site: where its words and brand are, and how to use them."""
    m = imported(pid)
    if not m:
        return ""
    d = (path(pid) / "imported").as_posix()
    return (f"Their existing site ({m['url']}) was imported for this revamp: its pictures are the assets/old-* files in the uploads "
            f"(logos marked logo), its words and contact details are in `{d}/content.md` and its colours and fonts in "
            f"`{d}/brand.json`. Read content.md before writing any copy: keep their facts, names, prices, opening hours and contact "
            "details, and their logo; use their photos where they fit. Restyle everything else unless they ask to keep the look "
            "(then start from brand.json's colours). Their font files were not copied (licensed to the old site): pick a similar pair.")


def build_notes(p):
    """The picks, ready to use: the scheme's colours, the starter's plan and a usage card per feature."""
    parts = []
    sc = scheme_text(p)
    if sc:
        parts.append(sc)
    if p.get("starter"):
        f = LIB / "starters" / p["starter"] / "starter.yaml"
        if f.exists():
            parts.append(f"Starter plan (library/starters/{p['starter']}/starter.yaml; its greybox page is index.html beside it):\n"
                         + f.read_text(encoding="utf-8", errors="replace").strip())
    parts.append('The kit (`import { fonts, photos, marks, CDN, asset, MODELS, HDRI } from "/demo-kit/kit.js"`): '
                 f'`fonts("{p.get("fonts") or "studio"}")` loads the font pair and sets --font-display and --font-body; '
                 "`await photos({ n, tags, orientation, w, h, strict: true })` gives placeholder photos as `[{src, subject, match, ...}]` "
                 "(use their uploads instead where they fit). They are ~1000 stock photos: ask by what is in the picture (tags "
                 "like sea, boat, pastry, coffee, desk) and check `subject` (match 0 = off-subject). Generic subjects are "
                 "fine; strict leaves out photos of a particular place (skylines, streets, signs) unless their subject is "
                 "what you asked for. Use no photo only instead of a wrong place or thing; a hero or gallery the plan gives a "
                 "picture still gets the nearest generic one;`CDN.gsap`, `CDN.three`, `CDN.lenis` are pinned library URLs for `import()`; three.js addons "
                 "need the importmap shown in kit.js.")
    parts += [usage_card(f) for f in p.get("features") or []]
    note = imported_note(p["id"]) if p.get("id") else ""
    return "\n\n".join(([note] if note else []) + parts)


def split_chat(p):
    """(earlier messages, the new ones): the new ones are the person's messages since the last reply."""
    chat = p.get("chat") or []
    i = len(chat)
    while i and chat[i - 1]["role"] == "user":
        i -= 1
    return chat[:i], chat[i:]


def history_text(p, keep=10):
    out = []
    for m in split_chat(p)[0][-keep:]:
        who = "Them" if m["role"] == "user" else "You"
        out.append(f"{who}: {m['text'][:1500]}")
    return "\n".join(out) or "(this is the first message)"


def answer_of(log_text):
    """The worker's final answer: the box paragon -c prints at the end, titled with the persona. Boxes titled "output" or
    "code" are a step's error or code, never the answer: a turn cut off before answering has none, so this is ""."""
    box = [b for t, b in re.findall(r"┌─+ (.+?) ─[^\n]*\n((?:│[^\n]*\n)+)└", log_text) if t not in ("output", "code")]
    if not box:
        return ""
    text = "\n".join(l.strip("│ ").rstrip() for l in box[-1].splitlines()).strip()
    if re.match(r'(Traceback|File "<cell>"|\w+Error: )', text):      # a step's error that ended the run, not a reply
        return ""
    # the box wraps at the terminal width: join those lines back, keeping paragraphs, list items and RESOLVED
    return re.sub(r"(?<=\S)\n(?!\n|\s*[-*•]\s|\s*\d+[.)]\s|RESOLVED:)(?=\S)", " ", text)


def site_stamps(pid):
    """Each site (or film) file's modified time, to tell afterwards what a turn changed (assets/ uploads left out)."""
    site = work_dir(pid)
    return {str(f.relative_to(site)).replace("\\", "/"): f.stat().st_mtime
            for f in site.rglob("*") if f.is_file() and f.relative_to(site).parts[0] != "assets"} if site.exists() else {}


def cut_off_note(log_text, before, after, minutes):
    """What to tell them when a turn ran out of time before answering: what it changed and what it was last doing,
    taken from the log (no model call: the model is the thing that ran out of time)."""
    changed = sorted(k for k, t in after.items() if before.get(k) != t)
    looked = []          # the question of each look_at (the quoted text with a space: paths have none); the log cuts it
    for line in re.findall(r"look_at\(([^\n]*)", log_text):
        q = next((s for s in re.finditer(r"([\"'])(.*?)(\1|$)", line) if " " in s.group(2)), None)
        if q:
            looked.append(q.group(2).strip() + ("" if q.group(3) else "…"))
    steps = re.findall(r"\[[a-z_]+ step (\d+)\]", log_text)
    out = [f"I ran out of time ({minutes} min, {steps[-1] if steps else 0} steps) before writing a reply."]
    out.append("Changed: " + ", ".join(changed) + "." if changed else "No site files changed.")
    if looked:
        out.append(f"Last thing I was checking: “{looked[-1][:160]}”")
    out.append("What it saved is in the preview. Say 'carry on' to continue.")
    return "\n\n".join(out)


def progress_of(log_text, n=4):
    """The last few things the worker did, for the canvas: its steps (first line of the code it ran, unless that's
    boilerplate) and hand-offs to other personas (e.g. comfyui_manager making a picture)."""
    out = []
    for m in re.finditer(r"\[[a-z_]+ step (\d+)\] ([^\n]{0,140})|↳ [a-z_]+ → ([a-z_]+): ([^\n]{0,110})", log_text):
        if m.group(1):
            t = m.group(2).strip()
            if re.match(r"(base|root|p|d|ROOT)\s*=|import |from \S+ import", t):
                t = "running code"
            out.append(f"step {m.group(1)}: {t}")
        elif not out or not out[-1].startswith("asked " + m.group(3)):
            out.append(f"asked {m.group(3)}: {m.group(4).strip()}")
    return out[-n:]


class Runner:
    """One chat turn at a time, in order. Status for the canvas: what is running, what waits, the latest steps."""

    def __init__(self, worker="strata"):
        self.worker = worker
        self.q = queue.Queue()
        self.current = None          # {"pid", "log", "proc", "started", "state"}
        self.waiting = []            # pids queued
        threading.Thread(target=self._loop, daemon=True).start()

    def submit(self, pid):
        with _lock:
            if pid in self.waiting or (self.current and self.current["pid"] == pid):
                return False          # its next turn will see the new message anyway
            self.waiting.append(pid)
        self.q.put(pid)
        return True

    def status(self, pid):
        cur = self.current
        if cur and cur["pid"] == pid:
            log = cur["log"].read_text(encoding="utf-8", errors="replace") if cur["log"].exists() else ""
            return {"busy": True, "state": cur["state"], "since": round(time.time() - cur["started"]), "steps": progress_of(log)}
        if pid in self.waiting:
            ahead = self.waiting.index(pid) + (1 if self.current else 0)
            return {"busy": True, "state": "starting" if not ahead else
                    f"waiting: {ahead} turn{'s' if ahead > 1 else ''} ahead of yours (one at a time)", "steps": []}
        return {"busy": False}

    def stop(self, pid):
        cur = self.current
        if cur and cur["pid"] == pid and cur.get("proc"):
            ah._kill_tree(cur["proc"].pid)
            cur["state"] = "stopping"
            return True
        return False

    def _loop(self):
        while True:
            pid = self.q.get()
            with _lock:
                if pid in self.waiting:
                    self.waiting.remove(pid)
            try:
                self._turn(pid)
            except Exception as e:  # noqa: BLE001 - one broken turn must not stop the queue
                try:
                    p = load(pid)
                    p["chat"].append({"role": "system", "text": f"That turn failed: {e}", "at": time.strftime("%H:%M")})
                    save(p)
                except Exception:  # noqa: BLE001
                    pass
            self.current = None
            try:                      # a message sent while that turn ran gets its own turn now
                if split_chat(load(pid))[1]:
                    self.submit(pid)
            except Exception:  # noqa: BLE001
                pass

    def _turn(self, pid):
        log = path(pid) / "logs" / f"turn-{time.strftime('%Y%m%d-%H%M%S')}.log"
        self.current = {"pid": pid, "log": log, "proc": None, "started": time.time(), "state": "waiting for the model"}
        while ah._processing(self.worker):           # another task (or program) has the model: wait
            time.sleep(15)
        p = load(pid)
        msg = "\n\n".join(m["text"] for m in split_chat(p)[1]) or "(no new message: carry on with what was asked)"
        open_c = [c for c in p["comments"] if c["status"] == "open"]
        film = p.get("kind") == "film"
        if p.get("kind") == "video":
            vp = video_project(pid)
            ed = vp.edit_file.read_text(encoding="utf-8") if vp.edit_file.exists() else "{}"
            job = VIDEO_JOB_TEXT.format(dir=vp.dir.as_posix(), root=ROOT.as_posix(), python=local.python(),
                                        name=p.get("name") or "Untitled video",
                                        brief=(p.get("brief") or "").strip() or "(they didn't say: ask in your reply, and edit from their message meanwhile)",
                                        picks=video_picks_text(p), assets=asset_lines(pid), edit=ed[:6000],
                                        history=history_text(p), message=msg)
            job += ah.skill_text(job, ["video-edit"] + ([] if not p.get("music") else ["sound"]))
        elif p.get("kind") == "print":
            d = work_dir(pid)
            cfg = printwork.get_config((d / "design.html").read_text(encoding="utf-8"))
            fmt = printwork.formats().get(cfg.get("format"), cfg.get("format") or "")
            job = PRINT_JOB.format(dir=d.as_posix(), root=ROOT.as_posix(), python=local.python(), what=fmt or "print",
                                   template=p.get("print_template") or "?", name=p.get("name") or "Untitled",
                                   brief=(p.get("brief") or "").strip() or "(they didn't say beyond CONFIG: ask in your reply if you need more)",
                                   config="\n".join(f"- {k}: {json.dumps(v, ensure_ascii=False)}" for k, v in cfg.items()),
                                   assets=asset_lines(pid), history=history_text(p), message=msg)
            job += ah.skill_text(job, ["print"])
        elif film:
            job = FILM_JOB.format(dir=work_dir(pid).as_posix(), root=ROOT.as_posix(), name=p.get("name") or "Untitled film",
                                  brief=(p.get("brief") or "").strip() or "(they didn't say: ask in your reply, and make it from their message meanwhile)",
                                  picks=film_picks_text(p) + (" " + imported_note(pid) if imported(pid) else ""), cards=piece_cards(p.get("pieces") or []) or "(none picked)",
                                  assets=asset_lines(pid),
                                  history=history_text(p), message=msg)
            job += ah.skill_text(job, ["film"] + ([] if p.get("sound") == "none" else ["sound"]))
        else:
            job = JOB.format(dir=str(path(pid)), root=str(ROOT), port=os.environ.get("JEVD_CHECK_PORT", "8770"), pid=pid, picks=picks_text(p),
                             name=p.get("name") or "Untitled site",
                             brief=(p.get("brief") or "").strip() or "(they didn't say: ask in your reply, and build from their message meanwhile)",
                             assets=asset_lines(pid),
                             comments="\n".join(f"- {c['id']}: on `{c['selector']}`"
                                                + (f" (text there: “{c['quote']}”)" if c["quote"] else "") + f": {c['text']}" for c in open_c) or "- none",
                             history=history_text(p), message=msg, notes=build_notes(p))
            job += ah.skill_text(job, ["website"], check=CHECK.format(pid=pid, python=local.python(), root=ROOT.as_posix()))
        if p.get("mylib"):                  # Your library (tools/mylibrary.py): before their message, so the message still wins
            import mylibrary
            try:
                sec = mylibrary.job_section(p, work_dir(pid) / "assets")
            except Exception as e:  # noqa: BLE001 - a broken library must not stop the turn
                sec = f"(Their library couldn't be read: {e})"
            if sec:
                job = job.replace("\n\nTheir new message:", "\n\n" + sec + "\n\nTheir new message:", 1)
        self.current["state"] = "building"
        w = ah.WORKERS[self.worker]
        name = ah._model_name(self.worker)
        me = f"\nYou are the model `{name}`, served on {w['slots']}." if name else ""
        cmd = [str(ah.JEVH), "-c", job + me, "--project", str(ROOT), "--tier", w["tier"], "--as", ah.DEFAULT_PERSONA]
        if w["model"]:
            cmd += ["--model", w["model"]]
        env = ah._worker_env() | {"JEVH_NO_LEARN": "1"}
        before = site_stamps(pid)
        with open(log, "w", encoding="utf-8") as f:
            proc = subprocess.Popen(cmd, stdin=subprocess.DEVNULL, stdout=f, stderr=subprocess.STDOUT, cwd=ROOT, env=env, **ah.NEW_SESSION)
            self.current["proc"] = proc
            try:
                code = proc.wait(timeout=TURN_TIMEOUT)
            except subprocess.TimeoutExpired:
                ah._kill_tree(proc.pid)
                code = 124
        log_text = log.read_text(encoding="utf-8", errors="replace")
        text = answer_of(log_text)
        stopped = self.current.get("state") == "stopping"
        resolved = []
        m = re.search(r"^RESOLVED:\s*(.+)$", text, re.M)
        if m:
            resolved = re.findall(r"c\d+", m.group(1))
            text = text[:m.start()].rstrip()
        p = load(pid)
        for c in p["comments"]:
            if c["id"] in resolved and c["status"] == "open":
                c["status"] = "done"
        if stopped:
            text = "Stopped. " + (text or "Whatever was saved before stopping is in the preview.")
        elif code == 124:
            text = text or cut_off_note(log_text, before, site_stamps(pid), TURN_TIMEOUT // 60)
        elif not text:
            text = (f"I stopped without writing a reply (exit {code}). Whatever I saved is in the preview: say 'carry on' "
                    f"to continue. If it keeps happening, the log is logs/{log.name} in this project's folder.")
        publish(pid)
        if is_print(pid) and version(pid, "site") > version(pid):      # the worker left design.html newer than its PDF
            printwork.start_render(pid, work_dir(pid))
        p["chat"].append({"role": "assistant", "text": text, "at": time.strftime("%H:%M"), "resolved": resolved})
        save(p)
