"""Your library: each person's own brand kit, media and styles, kept across projects, so their look is made once and
used again and again (the shared library in library/ is everyone's; this one is theirs).

  workspace/profiles/<owner>/library/brand.json         name, tagline, colours (roles), fonts, voice, logo files
  workspace/profiles/<owner>/library/media/<file>       their photos, footage, music, sounds and logos
  workspace/profiles/<owner>/library/media.json         {file: {kind, tags, note, added, from}}
  workspace/profiles/<owner>/library/styles/<id>/       style.json (what it is, its measures and picks), card.md (what a
                                                        worker follows), and for a reference video: sheet.jpg, Motion.md
  workspace/profiles/<owner>/library/shares.json        {"to": {"<account>": ["*"] or [style ids]}}

A style comes from a reference (a video link, through yt-dlp and tools/analyse_ref.py: its pace, cuts, camera, text
and colours; or a website, through tools/site_import.py: its colours and fonts) or from one of their own finished
projects (its scheme, fonts, look, captions, pieces, length and format). A project picks one style and/or the brand
kit (project.json "mylib"), and each chat turn gets them in its job (job_section): the brand kit and the style's card,
and their media listed with paths to copy from.

Shared styles stay in the owner's folder; the person they are shared with can pick them, and only read them.
"""
from __future__ import annotations

import json
import re
import secrets
import shutil
import threading
import time
from pathlib import Path
from types import SimpleNamespace

ROOT = Path(__file__).resolve().parent.parent
PROFILES = ROOT / "workspace/profiles"
MEDIA_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._ -]{0,90}\.(png|jpe?g|webp|gif|avif|svg|glb|gltf|hdr|mp3|wav|ogg|m4a|flac|"
                      r"mp4|webm|mov|m4v|mkv|cube|woff2?|ttf|otf)$", re.I)
KINDS = {"image": ("png", "jpg", "jpeg", "webp", "gif", "avif", "svg"), "video": ("mp4", "webm", "mov", "m4v", "mkv"),
         "audio": ("mp3", "wav", "ogg", "m4a", "flac"), "3d": ("glb", "gltf", "hdr"), "look": ("cube",),
         "font": ("woff", "woff2", "ttf", "otf")}
MAX_MEDIA = 80 * 1024 * 1024
MAX_VIDEO = 4 * 1024 ** 3
STYLE_ID = re.compile(r"^[a-z0-9][a-z0-9-]{0,47}$")
HEX = re.compile(r"^#[0-9a-fA-F]{6}$")
COLOUR_ROLES = ("bg", "surface", "ink", "muted", "accent", "on-accent")
STYLE_KINDS = ("any", "motion", "site", "film", "video", "print")   # motion: films and video edits
_lock = threading.RLock()
JOBS: dict[str, dict] = {}            # owner -> {state, what, log, error, result}
_JOB_LOCK = threading.Lock()          # one reference job at a time on this machine (each runs ffmpeg or a browser)


# ---------------------------------------------------------------- where things are

def safe(user: str) -> str:
    return re.sub(r"[^a-z0-9._-]", "_", (user or "").lower())


def folder(owner: str) -> Path:
    return PROFILES / safe(owner) / "library"


def kind_of(name: str) -> str:
    ext = name.rsplit(".", 1)[-1].lower()
    return next((k for k, exts in KINDS.items() if ext in exts), "file")


def _read(f: Path, default):
    try:
        return json.loads(f.read_text(encoding="utf-8")) if f.exists() else default
    except (OSError, ValueError):
        return default


def _write(f: Path, data):
    f.parent.mkdir(parents=True, exist_ok=True)
    tmp = f.with_suffix(f.suffix + ".tmp")
    tmp.write_text(json.dumps(data, indent=1, ensure_ascii=False), encoding="utf-8")
    tmp.replace(f)


def _slug(name: str) -> str:
    s = re.sub(r"[^a-z0-9]+", "-", (name or "").lower()).strip("-")[:40] or "style"
    return s


# ---------------------------------------------------------------- the brand kit

EMPTY_BRAND = {"name": "", "tagline": "", "colours": {}, "fonts": {"display": "", "body": ""}, "voice": "", "logos": [],
               "from": ""}


def brand(owner: str) -> dict:
    return EMPTY_BRAND | _read(folder(owner) / "brand.json", {})


def set_brand(owner: str, d: dict) -> dict:
    """Their brand kit, validated: colours are #rrggbb by role, logos are files in their media."""
    with _lock:
        b = brand(owner)
        for k, n in (("name", 80), ("tagline", 160), ("voice", 1500)):
            if k in d:
                b[k] = str(d[k] or "").strip()[:n]
        if "colours" in d:
            b["colours"] = {r: str(v) for r, v in (d["colours"] or {}).items() if r in COLOUR_ROLES and HEX.match(str(v))}
        if "fonts" in d:
            f = d["fonts"] or {}
            b["fonts"] = {k: re.sub(r"[^A-Za-z0-9 ,'-]", "", str(f.get(k) or ""))[:60] for k in ("display", "body")}
        if "logos" in d:
            have = media(owner)
            b["logos"] = [x for x in dict.fromkeys(d["logos"] or []) if x in have][:6]
        _write(folder(owner) / "brand.json", b)
        return b


def logo_size(f: Path):
    """(width, height) of a logo: an SVG's width/height or viewBox, or a picture's pixels. None if unknown."""
    try:
        if f.suffix.lower() == ".svg":
            head = f.read_text(encoding="utf-8", errors="replace")[:4000]
            tag = re.search(r"<svg\b[^>]*>", head, re.S)
            t = tag.group(0) if tag else ""
            vb = re.search(r'viewBox\s*=\s*["\']\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)', t)
            w = re.search(r'\bwidth\s*=\s*["\']([\d.]+)(px)?["\']', t)
            h = re.search(r'\bheight\s*=\s*["\']([\d.]+)(px)?["\']', t)
            if w and h:
                return float(w.group(1)), float(h.group(1))
            if vb:
                return float(vb.group(1)), float(vb.group(2))
            return None
        from PIL import Image
        with Image.open(f) as im:
            return im.size
    except Exception:  # noqa: BLE001 - an unreadable logo just has no size in the job
        return None


def logo_colours(f: Path) -> list[tuple[str, float]]:
    """A logo's own colours, most used first: [(#rrggbb, share)], from its opaque pixels or an SVG's fills."""
    from collections import Counter
    try:
        if f.suffix.lower() == ".svg":
            t = f.read_text(encoding="utf-8", errors="replace")
            found = re.findall(r'(?:fill|stroke|stop-color)\s*[:=]\s*["\']?\s*(#[0-9a-fA-F]{6}|#[0-9a-fA-F]{3})\b', t)
            full = ["#" + "".join(ch * 2 for ch in c[1:]) if len(c) == 4 else c for c in found]
            if not found and not re.search(r'fill\s*[:=]\s*["\']?\s*none', t):
                full = ["#000000"]                       # no fill given: SVG draws black
            n = Counter(c.lower() for c in full)
        else:
            from PIL import Image
            with Image.open(f) as im:
                im = im.convert("RGBA")
                im.thumbnail((96, 96))
                n = Counter()
                for r, g, b, a in im.getdata():
                    if a > 160:
                        n[f"#{r // 16 * 17:02x}{g // 16 * 17:02x}{b // 16 * 17:02x}"] += 1
        total = sum(n.values()) or 1
        return [(c, k / total) for c, k in n.most_common(6)]
    except Exception:  # noqa: BLE001
        return []


def logo_tone(f: Path) -> str:
    """ "light" (white or pale lettering, made for a dark ground), "dark", or "" (mixed or unknown)."""
    cols = logo_colours(f)
    if not cols:
        return ""
    lum = sum(_lum(c) * w for c, w in cols) / (sum(w for _, w in cols) or 1)
    return "light" if lum > 0.6 else "dark" if lum < 0.25 else ""


def logo_shape(f: Path) -> str:
    """" (wide wordmark, 320x96: 3.3 to 1; at 40 px high it is 133 px wide)" for the job."""
    sz = logo_size(f)
    if not sz or not sz[0] or not sz[1]:
        return ""
    w, h = sz
    r = w / h
    kind = "wide wordmark" if r >= 2 else "tall mark" if r <= 0.6 else "square-ish mark"
    return f" ({kind}, {w:g}x{h:g}: {r:.1f} to 1; at 40 px high it is {round(40 * r)} px wide)"


def has_brand(b: dict) -> bool:
    return bool(b.get("name") or b.get("colours") or b.get("logos") or (b.get("fonts") or {}).get("display"))


# ---------------------------------------------------------------- media

def media(owner: str) -> dict:
    """{file: {kind, size, tags, note, added, from}} for the files that are really there."""
    idx = _read(folder(owner) / "media.json", {})
    d = folder(owner) / "media"
    out = {}
    for f in sorted(d.iterdir()) if d.exists() else []:
        if f.is_file() and MEDIA_RE.match(f.name):
            m = idx.get(f.name) or {}
            out[f.name] = {"kind": kind_of(f.name), "size": f.stat().st_size, "tags": m.get("tags") or [],
                           "note": m.get("note") or "", "added": m.get("added") or "", "from": m.get("from") or ""}
    return out


def media_path(owner: str, name: str) -> Path:
    if not MEDIA_RE.match(name or ""):
        raise ValueError("that file name isn't allowed")
    return folder(owner) / "media" / name


def _tags(tags) -> list[str]:
    if isinstance(tags, str):
        tags = re.split(r"[,;]", tags)
    return [t for t in dict.fromkeys(re.sub(r"[^a-z0-9 -]", "", str(t).lower()).strip()[:30] for t in tags or []) if t][:20]


def add_media(owner: str, name: str, stream, n: int, tags=None, note: str = "", source: str = "upload") -> dict:
    """An upload into their library (streamed to disk). Returns its entry."""
    f = media_path(owner, name)
    if n > (MAX_VIDEO if kind_of(name) == "video" else MAX_MEDIA):
        raise ValueError("too big (images and sounds up to 80 MB, video up to 4 GB)")
    f.parent.mkdir(parents=True, exist_ok=True)
    tmp = f.with_name(f.name + ".part")
    left = n
    with open(tmp, "wb") as out:
        while left > 0:
            chunk = stream.read(min(1 << 20, left))
            if not chunk:
                break
            out.write(chunk)
            left -= len(chunk)
    if left:
        tmp.unlink(missing_ok=True)
        raise ValueError("upload cut short")
    tmp.replace(f)
    m = set_media(owner, name, {"tags": tags or _guess_tags(name), "note": note, "from": source})
    if "logo" in m["tags"] and m["kind"] == "image" and not brand(owner).get("logos"):
        set_brand(owner, {"logos": [name]})          # their first logo: in the kit at once (they can change it)
    return m


def _guess_tags(name: str) -> list[str]:
    stem = re.sub(r"\.[^.]+$", "", name).lower()
    words = [w for w in re.split(r"[^a-z]+", stem) if len(w) > 2 and w not in ("img", "dsc", "copy", "final", "the")]
    return _tags(words[:5] + (["logo"] if "logo" in stem else []))


def set_media(owner: str, name: str, d: dict) -> dict:
    with _lock:
        if not media_path(owner, name).exists():
            raise ValueError("no such file in your library")
        idx = _read(folder(owner) / "media.json", {})
        m = idx.get(name) or {"added": time.strftime("%Y-%m-%d %H:%M")}
        if "tags" in d:
            m["tags"] = _tags(d["tags"])
        if "note" in d:
            m["note"] = str(d.get("note") or "")[:300]
        if d.get("from"):
            m["from"] = str(d["from"])[:300]
        idx[name] = m
        _write(folder(owner) / "media.json", idx)
        return media(owner)[name]


def drop_media(owner: str, name: str):
    with _lock:
        media_path(owner, name).unlink(missing_ok=True)
        idx = _read(folder(owner) / "media.json", {})
        idx.pop(name, None)
        _write(folder(owner) / "media.json", idx)
        b = brand(owner)
        if name in b.get("logos", []):
            set_brand(owner, {"logos": [x for x in b["logos"] if x != name]})


def save_from_project(owner: str, pid: str, name: str, tags=None) -> dict:
    """Keep one of a project's uploads in their library too."""
    import projects as pj
    src = pj.work_dir(pid) / "assets" / name
    if not src.is_file():
        raise ValueError("no such upload in that project")
    f = media_path(owner, name)
    f.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy2(src, f)
    return set_media(owner, name, {"tags": tags or _guess_tags(name), "from": f"project {pid}"})


# ---------------------------------------------------------------- styles

def _style_dir(owner: str, sid: str) -> Path:
    if not STYLE_ID.match(sid or ""):
        raise ValueError("no such style")
    return folder(owner) / "styles" / sid


def _kind_fix(s: dict) -> dict:
    """Styles made before "motion" were all "any": a video's style is for films and videos, a site's for sites,
    unless they chose "any" themselves."""
    if s.get("kind") == "any" and not s.get("kind_set"):
        s["kind"] = {"video": "motion", "site": "site"}.get((s.get("source") or {}).get("type"), "any")
    return s


def style(owner: str, sid: str) -> dict:
    d = _style_dir(owner, sid)
    s = _read(d / "style.json", None)
    if not s:
        raise ValueError("no such style")
    _kind_fix(s)
    s["card"] = (d / "card.md").read_text(encoding="utf-8") if (d / "card.md").exists() else ""
    s["files"] = sorted(f.name for f in d.iterdir() if f.is_file() and f.name not in ("style.json", "card.md"))
    return s


def styles(owner: str) -> list[dict]:
    d = folder(owner) / "styles"
    out = []
    for f in sorted(d.glob("*/style.json")) if d.exists() else []:
        try:
            out.append(style(owner, f.parent.name))
        except ValueError:
            continue
    return sorted(out, key=lambda s: s.get("created") or "", reverse=True)


def _new_style(owner: str, name: str, kind: str, source: dict, measures: dict, picks: dict, card: str) -> dict:
    with _lock:
        base = _slug(name)
        sid = base
        while (folder(owner) / "styles" / sid).exists():
            sid = f"{base}-{secrets.token_hex(2)}"
        d = _style_dir(owner, sid)
        d.mkdir(parents=True)
        s = {"id": sid, "name": (name or sid)[:60], "kind": kind if kind in STYLE_KINDS else "any", "source": source,
             "measures": measures, "picks": picks, "notes": "", "default": False, "created": time.strftime("%Y-%m-%d %H:%M")}
        _write(d / "style.json", s)
        (d / "card.md").write_text(card, encoding="utf-8")
        return style(owner, sid)


def set_style(owner: str, sid: str, d: dict) -> dict:
    """Rename, note, change what it is for, or make it the default (one default per kind)."""
    with _lock:
        sd = _style_dir(owner, sid)
        s = _read(sd / "style.json", None)
        if not s:
            raise ValueError("no such style")
        _kind_fix(s)
        if "name" in d:
            s["name"] = str(d["name"] or "").strip()[:60] or s["name"]
        if "notes" in d:
            s["notes"] = str(d["notes"] or "")[:1500]
        if "kind" in d and d["kind"] in STYLE_KINDS:
            s["kind"] = d["kind"]
            s["kind_set"] = True                               # their choice: never moved
        if "card" in d:
            (sd / "card.md").write_text(str(d["card"] or "")[:12000], encoding="utf-8")
        if "default" in d:
            s["default"] = bool(d["default"])
            if s["default"]:                   # the only default for its kind
                for o in styles(owner):
                    if o["id"] != sid and o.get("default") and o.get("kind") == s["kind"]:
                        od = _read(_style_dir(owner, o["id"]) / "style.json", {})
                        od["default"] = False
                        _write(_style_dir(owner, o["id"]) / "style.json", od)
        _write(sd / "style.json", s)
        return style(owner, sid)


def drop_style(owner: str, sid: str):
    with _lock:
        shutil.rmtree(_style_dir(owner, sid), ignore_errors=True)
        sh = shares(owner)
        for who, ids in list(sh["to"].items()):
            sh["to"][who] = [x for x in ids if x != sid]
        _write(folder(owner) / "shares.json", sh)


def style_from_project(owner: str, pid: str, name: str = "") -> dict:
    """A finished project's look, kept: its picks (scheme, fonts, look, captions, pieces, format, length, sound,
    music) and, for a film, a copy of its film.html to start the next one from."""
    import projects as pj
    p = pj.load(pid)
    if p.get("owner", "").lower() != owner.lower():
        raise PermissionError("not your project")
    kind = p.get("kind") or "site"
    keys = {"site": ("scheme", "fonts", "starter", "template", "features"),
            "film": ("scheme", "grade", "sound", "format", "length", "pieces", "base"),
            "video": ("captions", "formats", "grade", "music", "tidy", "scheme"),
            "print": ("print_template",)}[kind]
    picks = {k: p.get(k) for k in keys if p.get(k)}
    lines = [f"# {name or p.get('name')}: a style from their own {kind}, “{p.get('name')}”", ""]
    if kind == "print":
        import printwork
        cfg = printwork.get_config((pj.work_dir(pid) / "design.html").read_text(encoding="utf-8"))
        picks["colours"] = {k: v for k, v in (cfg.get("colours") or {}).items()} if isinstance(cfg.get("colours"), dict) else {}
        picks["fonts"] = cfg.get("fonts") or ""
    extra = {}
    if kind == "film" and (pj.work_dir(pid) / "film.html").exists():
        extra["film.html"] = pj.work_dir(pid) / "film.html"
    if kind == "video":
        import video_edit as ve
        e = ve.Project(pj.work_dir(pid)).edit()
        for k in ("captions", "titles", "music", "grade"):
            if e.get(k):
                picks.setdefault("edit", {})[k] = e[k]
    labels = {"scheme": "Colour scheme", "fonts": "Font pair", "starter": "Page shape (starter)", "template": "Their template",
              "features": "Features", "grade": "Colour look", "sound": "Sound effects", "format": "Format",
              "length": "Length (s)", "pieces": "Motion pieces", "base": "Started from the example", "captions": "Caption style",
              "formats": "Formats", "music": "Music", "tidy": "How tightly the speech was tidied",
              "print_template": "Print template", "colours": "Colours", "edit": "Edit settings"}
    for k, v in picks.items():
        lines.append(f"- {labels.get(k, k)}: {json.dumps(v, ensure_ascii=False) if isinstance(v, (dict, list)) else v}")
    if extra.get("film.html"):
        lines += ["", "Its film is kept as `film.html` beside this card: open it to see the pacing, type and moves, and "
                  "make the new film with the same rhythm, look and kind of moves (new words, new subject)."]
    lines += ["", "Use these picks for the new piece unless the person asks otherwise: keep the look, change the content."]
    s = _new_style(owner, name or f"{p.get('name')} style", kind, {"project": pid, "name": p.get("name")}, {}, picks,
                   "\n".join(lines) + "\n")
    for fname, src in extra.items():
        shutil.copy2(src, _style_dir(owner, s["id"]) / fname)
    return style(owner, s["id"])


def _palette_words(palette) -> str:
    return " ".join(f"`{c}` {s * 100:.0f}%" for c, s in palette[:6])


def video_card(name: str, url: str, a: dict, motion_md: str) -> str:
    """What a worker follows to make something in the style of a reference video (no copying its content)."""
    p = a["pace"]
    m = a.get("music")
    keys = [s["look"]["key"] for s in a["shots"]]
    key = max(set(keys), key=keys.count) if keys else "mid"
    texts = a.get("text") or []
    sizes = sorted(round(t.get("h", 0) * 100, 1) for t in texts if t.get("h"))
    moves = {}
    for s in a["shots"]:
        for mv in (s.get("camera") or {}).get("moves") or []:
            moves[mv["move"]] = moves.get(mv["move"], 0) + 1
    lines = [f"# {name}: a style taken from a reference video", "",
             f"From {url} ({a['duration']:.0f} s, {a['w']}x{a['h']}). Make new work that FEELS like it: the same pace, "
             "moves, type and colour. Never copy its footage, words, logos or music.", "",
             "## The rules of this style", "",
             f"- Pace: a new shot or scene every {p['average']:.1f} s on average ({p['shortest']:.1f} to {p['longest']:.1f} s), "
             f"about {p['cuts_per_minute']:g} changes a minute."]
    if p.get("transitions"):
        lines.append("- Changes: " + ", ".join(f"{v} {k.replace('_', ' ')}" for k, v in p["transitions"].items())
                     + ". Use the same kinds, in about the same share.")
    if moves:
        lines.append("- Camera: " + ", ".join(f"{k.replace('_', ' ')} ×{v}" for k, v in sorted(moves.items(), key=lambda x: -x[1]))
                     + ". Move layers the same way in a film; in a video edit, prefer cuts on movement.")
    if m:
        lines.append(f"- Music: about {round(m['bpm']):g} BPM; {m['cuts_on_beat']} of {m['cuts']} changes land on the beat"
                     + (", with drops at " + ", ".join(f"{d['at']:.0f} s" for d in m["drops"][:4]) if m.get("drops") else "")
                     + ". Pick a bed near that tempo and keep the cuts on the beat.")
    else:
        lines.append("- Music: no steady beat in the reference: cut on the words or the picture, not a grid.")
    with_text = sum(1 for s in a["shots"] if s.get("text"))
    if texts and with_text:
        share = with_text * 100 // max(1, len(a["shots"]))
        lines.append(f"- Text on screen: in {share}% of the shots"
                     + (f", {sizes[len(sizes) // 2]:g}% of the frame's height for the middle size" if sizes else "")
                     + ". Keep words few and large, timed like the reference.")
    else:
        lines.append("- Text on screen: almost none: let the pictures carry it.")
    lines.append(f"- Colour: mostly {key}-key; palette {_palette_words(a['palette'])}. Use these as the scheme's colours "
                 "(background, ink, accent) and grade towards them.")
    lines += ["", "## The reference, shot by shot (measured, not seen: a guide, not a script)", "",
              motion_md.split("\n## Rebuilding", 1)[0].split("\n", 2)[-1].strip()]
    return "\n".join(lines) + "\n"


def style_targets(s: dict) -> list[str]:
    """Numbers a worker can check its film or edit against: the reference's shot length and kinds of change."""
    m = s.get("measures") or {}
    p = m.get("pace") or {}
    out = []
    if p.get("average"):
        lo, hi = round(p["average"] * 0.8, 1), round(p["average"] * 1.2, 1)
        out.append(f"Average shot or scene length {p['average']:.1f} s (between {lo:g} and {hi:g} s): for a film of N "
                   f"seconds that is about N / {p['average']:.1f} scenes. Count them before you render. A film's "
                   f"check prints `pace:` when it is off: then split the longest scenes and check again until it is quiet "
                   f"(saying you didn't isn't enough).")
    tr = {k: v for k, v in (p.get("transitions") or {}).items() if v}
    if tr:
        total = sum(tr.values())
        out.append("Kinds of change, in about this share: " + ", ".join(
            f"{k.replace('_', ' ')} {v * 100 // total}%" for k, v in sorted(tr.items(), key=lambda x: -x[1]))
                   + ". Don't swap them for soft dissolves.")
    mu = m.get("music")
    if mu and mu.get("bpm"):
        out.append(f"Music near {round(mu['bpm']):g} BPM, cuts on the beat.")
    return out


def site_card(name: str, url: str, b: dict) -> str:
    return "\n".join([
        f"# {name}: a style taken from a website", "",
        f"From {url}. Make new work in its visual language: its colours and type. Never copy its words, pictures or logo.", "",
        "- Text colours: " + " ".join(f"`{c}`" for c in b.get("text") or []),
        "- Backgrounds: " + " ".join(f"`{c}`" for c in b.get("backgrounds") or []),
        "- Buttons and accents: " + " ".join(f"`{c}`" for c in b.get("buttons") or b.get("accents") or []),
        "- Fonts it names: " + ", ".join(dict.fromkeys(font_family(f) for f in b.get("fonts") or [])) + " (their files aren't ours: pick a free pair that looks alike)",
        "", "Make a scheme from these (background, ink, accent, muted) and keep that contrast."]) + "\n"


def start_reference(owner: str, url: str, name: str = "", source: str = "") -> dict:
    """A style from a link, in the background: a video (anything yt-dlp knows) is downloaded, measured with
    analyse_ref.py and written up as a card; a web page gives its colours and fonts (site_import.py). -> the job."""
    url = str(url or "").strip()
    if not re.match(r"^https?://\S+$", url):
        raise ValueError("paste a link that starts with http:// or https://")
    cur = JOBS.get(owner.lower())
    if cur and cur.get("state") == "working":
        return cur
    st = JOBS[owner.lower()] = {"state": "working", "what": "reference", "url": url, "log": [], "error": "", "started": time.time()}
    log = lambda m: st["log"].append(str(m)[:300])

    def go():
        tmp = folder(owner) / "work" / secrets.token_hex(4)
        try:
            if not _JOB_LOCK.acquire(blocking=False):
                log("waiting for another library job on this computer to finish")
                _JOB_LOCK.acquire()
            try:
                tmp.mkdir(parents=True, exist_ok=True)
                as_site = source == "site" or (source != "video" and not _looks_like_video(url))
                if as_site:
                    st["result"] = _site_reference(owner, url, name, tmp, log)
                else:
                    st["result"] = _video_reference(owner, url, name, tmp, log)
            finally:
                _JOB_LOCK.release()
                shutil.rmtree(tmp, ignore_errors=True)
            st.update(state="done", ended=time.time())
        except BaseException as e:  # noqa: BLE001 - shown on the page (SystemExit carries the tool's message)
            st.update(state="failed", error=(str(e).strip().splitlines() or [type(e).__name__])[-1][:400], ended=time.time())
    threading.Thread(target=go, daemon=True, name=f"mylib-{safe(owner)}").start()
    return st


VIDEO_HOSTS = re.compile(r"(youtube\.com|youtu\.be|vimeo\.com|tiktok\.com|instagram\.com|twitter\.com|x\.com|facebook\.com|"
                         r"twitch\.tv|dailymotion\.com|commons\.wikimedia\.org/wiki/File:|archive\.org/details|"
                         r"\.(mp4|webm|mov|m4v|mkv)(\?|$))", re.I)


def _looks_like_video(url: str) -> bool:
    return bool(VIDEO_HOSTS.search(url))


def _video_reference(owner: str, url: str, name: str, tmp: Path, log) -> dict:
    import analyse_ref
    import video_edit as ve
    log("downloading the reference (yt-dlp)")
    f = ve.import_link(SimpleNamespace(assets=tmp), url, log=log)
    info = ve.probe(f)
    clip = f
    if (info.get("duration") or 0) > 180:            # the first three minutes say how it's made; keep the work small
        clip = tmp / "first3min.mp4"
        log(f"it runs {info['duration']:.0f} s: measuring the first three minutes")
        ve.run(["ffmpeg", "-y", "-v", "error", "-i", str(f), "-t", "180", "-c", "copy", str(clip)])
    log("measuring its shots, camera, text, beat and colours (analyse_ref)")
    a = analyse_ref.analyse(clip)
    for sh in a["shots"]:                 # a move of over 150% of the frame is a mismeasure, not a move: leave it out
        mv = [m for m in (sh.get("camera") or {}).get("moves") or [] if m.get("amount", 0) <= 150]
        sh["camera"] = {**(sh.get("camera") or {}), "moves": mv or [{"move": "static"}]}
    md = analyse_ref.motion_md(a)
    nm = (name or Path(f).stem.rsplit("-", 1)[0].replace("_", " "))[:60]
    measures = {"duration": a["duration"], "size": [a["w"], a["h"]], "pace": a["pace"], "palette": a["palette"],
                "music": {k: a["music"][k] for k in ("bpm", "cuts_on_beat", "cuts")} if a.get("music") else None,
                "text_lines": len(a.get("text") or [])}
    s = _new_style(owner, nm, "motion", {"url": url, "type": "video"}, measures, {}, video_card(nm, url, a, md))
    d = _style_dir(owner, s["id"])
    (d / "Motion.md").write_text(md, encoding="utf-8")
    try:
        analyse_ref.contact_sheet(clip, a, d / "sheet.jpg")
    except Exception as e:  # noqa: BLE001 - a missing sheet doesn't spoil the style
        log(f"(no contact sheet: {e})")
    log(f"saved the style “{nm}”: {a['pace']['shots']} shots, {a['pace']['average']:.1f} s each on average")
    return {"style": s["id"]}


def _site_reference(owner: str, url: str, name: str, tmp: Path, log) -> dict:
    import asyncio
    import site_import
    log("reading the site's colours and fonts")
    r = None
    for attempt, pages in ((0, 2), (1, 1)):
        try:
            r = asyncio.run(site_import.run(url, tmp / f"try{attempt}", pages=pages, max_files=12, max_mb=15, log=log))
            if (r.get("brand") or {}).get("text") or (r.get("brand") or {}).get("backgrounds"):
                break
        except Exception as e:  # noqa: BLE001 - a page that navigates away while it's read, a timeout: try once more
            log(f"  the site didn't hold still ({str(e).splitlines()[0][:120]}): " + ("trying again" if not attempt else "giving up"))
            r = None
    if not r or not ((r.get("brand") or {}).get("text") or (r.get("brand") or {}).get("backgrounds")):
        raise ValueError("couldn't read that site's colours (it kept moving or loading while it was read): try again, "
                         "or try another page of it")
    b = r.get("brand") or {}
    host = re.sub(r"^https?://(www\.)?", "", url).split("/")[0]
    nm = (name or host)[:60]
    s = _new_style(owner, nm, "site", {"url": url, "type": "site"}, {"brand": b}, {}, site_card(nm, url, b))
    log(f"saved the style “{nm}”")
    return {"style": s["id"]}


def brand_from_site(owner: str, url: str) -> dict:
    """Their own site's colours, fonts and logo into the brand kit, in the background."""
    url = str(url or "").strip()
    if not re.match(r"^(https?://)?[A-Za-z0-9.-]+\.[A-Za-z]{2,}(:\d+)?(/\S*)?$", url):
        raise ValueError("give the site's address, like halden.coffee")
    cur = JOBS.get(owner.lower())
    if cur and cur.get("state") == "working":
        return cur
    st = JOBS[owner.lower()] = {"state": "working", "what": "brand", "url": url, "log": [], "error": "", "started": time.time()}
    log = lambda m: st["log"].append(str(m)[:300])

    def go():
        import asyncio
        import site_import
        tmp = folder(owner) / "work" / secrets.token_hex(4)
        try:
            if not _JOB_LOCK.acquire(blocking=False):
                log("waiting for another library job on this computer to finish")
                _JOB_LOCK.acquire()
            try:
                tmp.mkdir(parents=True, exist_ok=True)
                r = asyncio.run(site_import.run(url, tmp, pages=3, max_files=40, max_mb=30, log=log))
                st["result"] = _fill_brand(owner, url, r, tmp, log)
            finally:
                _JOB_LOCK.release()
            st.update(state="done", ended=time.time())
        except BaseException as e:  # noqa: BLE001
            st.update(state="failed", error=(str(e).strip().splitlines() or [type(e).__name__])[-1][:400], ended=time.time())
        finally:
            shutil.rmtree(tmp, ignore_errors=True)
    threading.Thread(target=go, daemon=True, name=f"mylib-brand-{safe(owner)}").start()
    return st


# ---------------------------------------------------------------- reading a brand from a site

def _rgb(h: str):
    h = h.lstrip("#")
    return tuple(int(h[i:i + 2], 16) / 255 for i in (0, 2, 4))


def _lum(h: str) -> float:
    c = [x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in _rgb(h)]
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]


def contrast(a: str, b: str) -> float:
    la, lb = sorted((_lum(a), _lum(b)), reverse=True)
    return (la + 0.05) / (lb + 0.05)


def _sat(h: str) -> float:
    r, g, b = _rgb(h)
    return max(r, g, b) - min(r, g, b)


def _hexes(xs) -> list[str]:
    return [x for x in xs or [] if HEX.match(str(x))]


def brand_colours(b: dict) -> dict:
    """Roles from a site's colours (site_import's brand.json, most used first): text is the ink; the background is the
    most used one the ink reads on (not a header bar the ink can't be read on); muted is a grey text colour, never a
    brand colour; the accent is the buttons' colour, or a strong colour the page uses for text."""
    text, bgs, btn = _hexes(b.get("text")), _hexes(b.get("backgrounds")), _hexes(b.get("buttons") or b.get("accents"))
    out = {}
    if text:
        out["ink"] = text[0]
    if bgs:
        ink = out.get("ink")
        out["bg"] = next((c for c in bgs if ink and contrast(c, ink) >= 4.5), bgs[0])
        surf = [c for c in bgs if c != out["bg"] and contrast(c, out["bg"]) < 1.6 and (not ink or contrast(c, ink) >= 4.5)]
        if surf:
            out["surface"] = surf[0]
    grey = [c for c in text[1:] if _sat(c) < 0.12 and c != out.get("ink")
            and (not out.get("bg") or contrast(c, out["bg"]) >= 3)
            and (not out.get("ink") or contrast(c, out["ink"]) >= 1.4)]          # quieter than the ink, not a twin of it
    if grey:
        out["muted"] = grey[0]
    strong = [c for c in btn if _sat(c) >= 0.2] or [c for c in text + bgs if _sat(c) >= 0.35]
    if strong:
        out["accent"] = strong[0]
        out["on-accent"] = max(("#ffffff", "#111111"), key=lambda c: contrast(c, strong[0]))
    return out


WEIGHTS = re.compile(r"[-_ ]?(regular|roman|book|light|thin|hairline|extralight|ultralight|medium|semibold|demibold|"
                     r"bold|extrabold|ultrabold|heavy|black|italic|oblique|variable|var|vf|web|webfont)$", re.I)


GENERIC_FONTS = {"system ui", "system-ui", "ui sans serif", "ui-sans-serif", "ui serif", "ui-serif", "ui monospace",
                 "sans serif", "sans-serif", "serif", "monospace", "cursive", "fantasy", "inherit", "initial",
                 "apple system", "-apple-system", "blinkmacsystemfont", "emoji", "apple color emoji", "segoe ui emoji"}


def font_family(face: str) -> str:
    """"SourceSansProRegular" -> "Source Sans Pro", "Flux-Regular" -> "Flux", "Inter var" -> "Inter"."""
    f = str(face or "").strip().strip("'\"")
    for _ in range(3):
        g = WEIGHTS.sub("", f).strip(" -_")
        if g == f or not g:
            break
        f = g
    if " " not in f and re.search(r"[a-z][A-Z]", f):
        f = re.sub(r"(?<=[a-z])(?=[A-Z])", " ", f)
    return f.replace("_", " ").replace("-", " ").strip()[:60]


def _site_name(title: str, host: str) -> str:
    parts = [p.strip() for p in re.split(r"\s+[|·•—–-]\s+|:\s+", title or "") if p.strip()]
    if not parts:
        return ""
    token = host.split(".")[0].lower()
    name = next((p for p in parts if token and token in p.lower().replace(" ", "")), parts[-1] if len(parts) > 1 else parts[0])
    name = re.sub(r"^(welcome to|welcome|home|homepage|the official (site|website|home) of)\b[\s:,-]*", "", name, flags=re.I)
    name = re.sub(r"\.(com|org|net|io|co|dev|app|coffee|shop|store|uk|co\.uk)$", "", name, flags=re.I)
    if name.lower() == token:
        name = name[:1].upper() + name[1:]
    return name.strip()[:80]


def own_logos(r: dict, host: str) -> list[dict]:
    """The site's own logo(s) from site_import's pictures: marked own (it links home or tops the header, and isn't in a
    sponsor, partner or footer strip), the one naming the site first. Never a sponsor's."""
    token = host.split(".")[0].lower()
    logos = [p for p in r.get("pictures") or [] if p.get("role") == "logo" and p.get("own")]
    return sorted(logos, key=lambda p: (token not in (p.get("alt", "") + p.get("url", "") + p.get("file", "")).lower(),
                                        p.get("url") == "(inline svg)"))[:2]


def _fill_brand(owner: str, url: str, r: dict, tmp: Path, log) -> dict:
    b = r.get("brand") or {}
    host = re.sub(r"^https?://(www\.)?", "", url).split("/")[0].lower()
    logos = []
    (folder(owner) / "media").mkdir(parents=True, exist_ok=True)
    for pic in own_logos(r, host):
        src = tmp / pic["file"]
        if src.is_file():
            nm = "logo-" + re.sub(r"[^A-Za-z0-9._-]", "-", src.name)[-60:].lstrip("-")
            shutil.copy2(src, media_path(owner, nm))
            set_media(owner, nm, {"tags": ["logo", "brand"], "from": url})
            logos.append(nm)
    if not logos:
        log("no logo of the site's own found (sponsors' and partners' logos are skipped): upload yours under Media")
    cols = brand_colours(b)
    if logos and "accent" not in cols:               # no strong colour on the page: the logo's own (raspberry red)
        strong = [c for c, w in logo_colours(media_path(owner, logos[0])) if _sat(c) >= 0.3 and w >= 0.05]
        if strong:
            cols["accent"] = strong[0]
            cols["on-accent"] = max(("#ffffff", "#111111"), key=lambda c: contrast(c, strong[0]))
    for lg in logos:
        if logo_tone(media_path(owner, lg)) == "light" and _lum(cols.get("bg") or "#ffffff") > 0.4:
            set_media(owner, lg, {"note": "pale lettering, made for a dark header: use it on a dark band"})
            log(f"{lg} has pale lettering made for a dark header: it won't show on your light background "
                "(upload a dark version, or use it on a dark band)")
    fams = list(dict.fromkeys(f for f in (font_family(x) for x in b.get("fonts") or [])
                              if f and f.lower() not in GENERIC_FONTS))
    cur = brand(owner)
    name = _site_name(r.get("title", ""), host)
    set_brand(owner, {"colours": cur.get("colours") or cols,
                      "fonts": cur.get("fonts") if (cur.get("fonts") or {}).get("display")
                      else {"display": fams[0] if fams else "", "body": fams[1] if len(fams) > 1 else (fams[0] if fams else "")},
                      "logos": (cur.get("logos") or []) + logos,
                      "name": cur.get("name") or name,
                      "tagline": cur.get("tagline") or (r.get("description") or "")[:160]})
    bb = brand(owner)
    bb["from"] = url
    _write(folder(owner) / "brand.json", bb)
    log(f"brand kit filled: {len(cols)} colours, fonts {', '.join(fams[:2]) or 'none named'}, {len(logos)} logo(s)")
    return {"colours": cols, "logos": logos, "fonts": fams, "name": name}


def job(owner: str) -> dict:
    return JOBS.get(owner.lower()) or {"state": "none"}


# ---------------------------------------------------------------- sharing

def shares(owner: str) -> dict:
    s = _read(folder(owner) / "shares.json", {})
    return {"to": {k.lower(): list(v) for k, v in (s.get("to") or {}).items()}}


def share(owner: str, to: str, what="*", on: bool = True) -> dict:
    """Share a style (its id), or the whole library ("*": the brand kit, media and every style), with another account."""
    to = (to or "").strip().lower()
    if not re.match(r"^[a-z0-9._-]{1,40}$", to) or to == owner.lower():
        raise ValueError("share with another account's name")
    if what != "*":
        _style_dir(owner, what)                        # raises for an unknown style
    with _lock:
        sh = shares(owner)
        cur = set(sh["to"].get(to, []))
        cur = (cur | {what}) if on else (cur - {what})
        if cur:
            sh["to"][to] = sorted(cur)
        else:
            sh["to"].pop(to, None)
        _write(folder(owner) / "shares.json", sh)
        return sh


def shared_with(user: str) -> list[dict]:
    """What other people have shared with this account: [{owner, all, styles: [...], brand}]."""
    out = []
    me = (user or "").lower()
    for f in PROFILES.glob("*/library/shares.json"):
        owner = f.parent.parent.name
        if owner == safe(me):
            continue
        ids = shares(owner)["to"].get(me) or []
        if not ids:
            continue
        everything = "*" in ids
        st = [s for s in styles(owner) if everything or s["id"] in ids]
        out.append({"owner": owner, "all": everything, "styles": st,
                    "brand": brand(owner) if everything else None})
    return out


def can_use(user: str, ref: str) -> tuple[str, str]:
    """A style reference "<owner>/<id>" -> (owner, id), if this user may use it (their own, or shared with them)."""
    m = re.fullmatch(r"([a-z0-9._-]{1,40})/([a-z0-9][a-z0-9-]{0,47})", ref or "")
    if not m:
        raise ValueError("no such style")
    owner, sid = m.groups()
    _style_dir(owner, sid)
    if owner == safe(user):
        return owner, sid
    ids = shares(owner)["to"].get((user or "").lower()) or []
    if "*" in ids or sid in ids:
        return owner, sid
    raise PermissionError("that style isn't shared with you")


# ---------------------------------------------------------------- everything, for the page

def state(owner: str) -> dict:
    return {"brand": brand(owner), "media": media(owner), "styles": styles(owner), "shares": shares(owner),
            "shared_with_me": shared_with(owner), "job": job(owner), "owner": safe(owner)}


def picker(owner: str, kind: str) -> dict:
    """What a new-project page offers: their styles (and those shared with them) that suit this kind, the default
    for it, and whether they have a brand kit."""
    def fits(s):
        return s.get("kind") in ("any", kind) or (s.get("kind") == "motion" and kind in ("film", "video"))
    own = [{"ref": f"{safe(owner)}/{s['id']}", "name": s["name"], "kind": s["kind"], "default": s.get("default"),
            "from": (s.get("source") or {}).get("url") or (s.get("source") or {}).get("name") or ""} for s in styles(owner) if fits(s)]
    shared = [{"ref": f"{x['owner']}/{s['id']}", "name": s["name"], "kind": s["kind"], "by": x["owner"], "default": False,
               "from": (s.get("source") or {}).get("url") or ""} for x in shared_with(owner) for s in x["styles"] if fits(s)]
    default = next((s["ref"] for s in own if s["default"]), "")
    b = brand(owner)
    return {"styles": own + shared, "default": default, "brand": has_brand(b), "brand_name": b.get("name") or "",
            "media": len(media(owner))}


# ---------------------------------------------------------------- what a chat turn is told

def clean_pick(user: str, d) -> dict:
    """Validate a project's "mylib" pick: {style: "<owner>/<id>" or "", brand: bool, media: bool}."""
    d = d if isinstance(d, dict) else {}
    out = {"style": "", "brand": bool(d.get("brand")), "media": bool(d.get("media", True))}
    if d.get("style"):
        o, sid = can_use(user, str(d["style"]))
        out["style"] = f"{o}/{sid}"
    return out


def job_section(p: dict, assets_dir: Path | None = None) -> str:
    """The "From their library" part of a chat turn's job: their brand kit, the style's card and their media.
    Brand logos are copied into the project's assets so the worker can use them as assets/<file> at once."""
    pick = p.get("mylib") or {}
    owner = p.get("owner") or ""
    if not (pick.get("brand") or pick.get("style") or pick.get("media")):
        return ""
    parts = ["From their own library (made by them, to keep their look across projects; it wins over the shared "
             "library's defaults, but never over what their new message asks):"]
    if pick.get("brand"):
        b = brand(owner)
        if has_brand(b):
            logos = []
            for lg in b.get("logos") or []:
                src = media_path(owner, lg)
                if assets_dir and src.exists():
                    dst = assets_dir / ("brand-" + lg if not lg.startswith("brand-") else lg)
                    if not dst.exists():
                        dst.parent.mkdir(parents=True, exist_ok=True)
                        shutil.copy2(src, dst)
                    tone = logo_tone(src)
                    bg = (b.get("colours") or {}).get("bg")
                    note = ""
                    if tone == "light" and (not bg or _lum(bg) > 0.4):
                        note = " (pale lettering, made for a dark ground: put it on a dark band or the accent, never on the light background)"
                    elif tone == "dark" and bg and _lum(bg) < 0.15:
                        note = " (dark lettering: on the dark background it needs a light band or chip behind it)"
                    logos.append(f"assets/{dst.name}" + logo_shape(src) + note)
            line = ["", "Their brand kit (use it on everything):"]
            if b.get("name"):
                line.append(f"- Name: {b['name']}" + (f"; tagline: “{b['tagline']}”" if b.get("tagline") else ""))
            if b.get("colours"):
                line.append("- Colours by role: " + ", ".join(f"{k} {v}" for k, v in b["colours"].items())
                            + " (set them as the scheme's roles; keep text contrast at 4.5:1)")
            f = b.get("fonts") or {}
            if f.get("display") or f.get("body"):
                line.append(f"- Fonts: display “{f.get('display')}”, body “{f.get('body')}” (load them, or the nearest free pair)")
            if logos:
                line.append("- Logo files (already in the project): " + "; ".join(logos)
                            + ". Use the logo FILE (an <img>), not the name typed as text: in a site's header and footer, "
                            "a film's or video's end card, a print piece's front. Keep its shape: set only its height "
                            "(width: auto), never a square box for a wide logo. A wordmark already says the name: don't "
                            "type the name again beside it.")
            if b.get("voice"):
                line.append(f"- How they write and speak: {b['voice']}")
            parts += line
    if pick.get("style"):
        try:
            o, sid = can_use(owner, pick["style"])         # unshared since it was picked: treated as gone
            s = style(o, sid)
            d = _style_dir(o, sid)
            parts += ["", f"The style they picked, “{s['name']}” (follow it; its folder is `{d.as_posix()}`: "
                      + ("its film.html and " if (d / "film.html").exists() else "")
                      + ("its sheet.jpg (a frame per shot of the reference) and " if (d / "sheet.jpg").exists() else "")
                      + "the card below):", s["card"].strip()[:7000]]
            if s.get("notes"):
                parts.append(f"Their notes on it: {s['notes']}")
            parts.append("If the brand kit is on too, its colours, fonts and logo win over the style's: take the style's "
                         "pace, kinds of change, moves, layout and type sizes, not its palette.")
            must = style_targets(s)
            if must:
                parts += ["", "Targets from this style (measured; hit them unless their message says otherwise, and say in "
                          "your reply how close you came):"] + [f"- {m}" for m in must]
        except (ValueError, OSError, PermissionError):
            parts += ["", "(The style they picked has been removed or unshared: go by the brief.)"]
    if pick.get("media"):
        m = media(owner)
        if m:
            lst = [f"- `{(folder(owner) / 'media' / k).as_posix()}` ({v['kind']}"
                   + (f"; {', '.join(v['tags'])}" if v["tags"] else "") + (f"; {v['note']}" if v["note"] else "") + ")"
                   for k, v in list(m.items())[:60]]
            parts += ["", "Their own media (prefer these to stock when one fits; copy a file into the project's "
                      "`assets/` before using it, then use it as `assets/<file>`):"] + lst
    return "\n".join(parts)
