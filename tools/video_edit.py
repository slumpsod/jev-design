"""Edit a person's own footage: cut by their words, take out fillers and pauses, add captions, b-roll, photos, titles,
music, sound and a colour grade, and export 16:9 and 9:16. The edit is data (edit.json); this tool compiles it.

    python tools/video_edit.py DIR import <file or link>   # a clip into DIR/assets/ (a link: yt-dlp, any site it knows)
    python tools/video_edit.py DIR transcribe [CLIP]       # whisper.cpp on GPU 0: DIR/transcripts/<clip>.words.json
    python tools/video_edit.py DIR words [CLIP] [--cut]    # the transcript with word ids (w12) to cut by; --cut shows the edit
    python tools/video_edit.py DIR check                   # check edit.json, write out/edit.txt and a contact sheet
    python tools/video_edit.py DIR render [--draft] [--format 9:16]   # out/video-16x9.mp4, out/video-9x16.mp4
    python tools/video_edit.py DIR stills 2.5,8 [--format 9:16]       # moments of the finished edit as PNGs
    python tools/video_edit.py DIR photos "coffee shop"     # stock photos for an insert (ids for "stock:<id>")

DIR is a video project's folder (with edit.json; `new` makes one). docs/editing-video.md describes edit.json; the
short version:

    {"clips": [{"src": "assets/talk.mp4", "cut": ["w12-w18"], "remove": "40.2-41.0"}],
     "fillers": true, "silence": 0.6, "jumpcut_zoom": 1.08,
     "captions": {"style": "karaoke", "energy": "conversational", "emphasis": ["w33"], "fix": {"w5": "Remotion's"}},
     "broll": [{"src": "assets/shop.mp4", "at": "w40", "dur": 3}],
     "photos": [{"src": "stock:431", "at": 12.5, "dur": 2.5}],
     "titles": [{"piece": "lower-third", "at": "w3", "knobs": {"name": "Ana Ruiz", "role": "Founder"}}],
     "music": {"track": "calm-84"}, "sounds": [{"sound": "whoosh-fast-soft", "at": 3.2}],
     "grade": {"look": "clean-commercial", "strength": 0.8}, "scheme": "ember-stage",
     "formats": ["16:9", "9:16"], "crop": {"9:16": "smart"}}

How it renders: FFmpeg cuts each kept piece out of the source (frame-exact, PCM sound, 30 ms fades at the joins)
and joins them; the graphics layer (captions, titles, photos: library/video/overlay.js on the motion core) is drawn
by browsers on a see-through stage, only where a frame changes; FFmpeg then crops for each format (a steady crop that
follows the face for 9:16), lays in b-roll, grades the footage, lays the graphics on top and encodes with NVENC on
GPU 0; tools/sound.py adds music (ducked under the voice) and sound effects. Pieces are cached in DIR/work/, so a
change to the captions or music re-renders without re-cutting.
"""
from __future__ import annotations

import argparse
import asyncio
import base64
import concurrent.futures
import hashlib
import json
import math
import os
import re
import shutil
import subprocess
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import video_cut as vc  # noqa: E402
import video_setup  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
LIB = ROOT / "library"
GPU = 0                         # NVENC and whisper on the RTX 4080 (index 0); the 3090 runs the main model
FORMATS = {"16:9": (1920, 1080), "9:16": (1080, 1920), "1:1": (1080, 1080), "4:5": (1080, 1350)}
VIDEO_EXT = (".mp4", ".mov", ".m4v", ".mkv", ".webm")
AUDIO_EXT = (".mp3", ".wav", ".m4a", ".ogg", ".flac")
IMAGE_EXT = (".jpg", ".jpeg", ".png", ".webp")
LOUDNESS = -14.0                # speech level (LUFS), the level the platforms play at; music sits under it, ducked
DEFAULT_EDIT = {"clips": [], "fillers": True, "repeats": True, "silence": 0.7, "jumpcut_zoom": 1.0, "captions": {"style": "karaoke"},
                "broll": [], "photos": [], "titles": [], "music": None, "sounds": [], "grade": None, "scheme": "",
                "formats": ["16:9", "9:16"], "crop": {}}


def say(msg):
    print(msg, flush=True)


# ---------------------------------------------------------------- memory: this machine also runs a big local model
# A render's browsers and FFmpeg jobs add up; a machine that runs out of commit memory can take a model server down
# with it (one did on 2026-12-13). So: few workers by default, and every heavy step waits for room first.
MIN_FREE_GB = float(os.environ.get("JEVD_VIDEO_MIN_FREE_GB", 15))
WORKERS = max(1, min(3, int(os.environ.get("JEVD_VIDEO_WORKERS", 2))))


def free_commit_gb() -> float | None:
    """Commit memory still free (Windows: what more the page file and RAM can back), else available RAM; None if unknown."""
    try:
        if os.name == "nt":
            import ctypes

            class MS(ctypes.Structure):
                _fields_ = [("dwLength", ctypes.c_ulong), ("dwMemoryLoad", ctypes.c_ulong), ("ullTotalPhys", ctypes.c_ulonglong),
                            ("ullAvailPhys", ctypes.c_ulonglong), ("ullTotalPageFile", ctypes.c_ulonglong),
                            ("ullAvailPageFile", ctypes.c_ulonglong), ("ullTotalVirtual", ctypes.c_ulonglong),
                            ("ullAvailVirtual", ctypes.c_ulonglong), ("ullAvailExtendedVirtual", ctypes.c_ulonglong)]
            m = MS()
            m.dwLength = ctypes.sizeof(MS)
            ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(m))
            return m.ullAvailPageFile / 1024 ** 3
        with open("/proc/meminfo") as fh:
            info = {l.split(":")[0]: int(l.split()[1]) for l in fh}
        return info.get("MemAvailable", 0) / 1024 ** 2
    except Exception:  # noqa: BLE001 - macOS and the rest: no check
        return None


def room(what: str, need: float = MIN_FREE_GB, wait: float = 300, log=None) -> int:
    """Wait (up to `wait` s) until `need` GB of commit memory is free before a heavy step. Returns the workers to use:
    the usual number with room, 1 when it never came (go smaller rather than fail; the step itself is modest)."""
    log = log or say
    t0, told = time.time(), False
    while True:
        free = free_commit_gb()
        if free is None or free >= need:
            return WORKERS
        if not told:
            log(f"  {what}: {free:.1f} GB of memory free, waiting for {need:.0f} GB (another program is using it)")
            told = True
        if time.time() - t0 > wait:
            log(f"  {what}: still only {free:.1f} GB free: going on with one worker")
            return 1
        time.sleep(10)


def tag(fmt: str) -> str:
    return fmt.replace(":", "x")


# ---------------------------------------------------------------- media facts

def run(args, **kw):
    r = subprocess.run(args, capture_output=True, text=True, encoding="utf-8", errors="replace", **kw)
    if r.returncode:
        raise SystemExit(f"{Path(args[0]).name} failed ({r.returncode}): " + (r.stderr or r.stdout).strip()[-1500:])
    return r


_PROBES: dict = {}


def probe(path: Path) -> dict:
    """{duration, w, h (as displayed: rotation applied), fps, audio, video}"""
    path = Path(path)
    key = (str(path), path.stat().st_mtime, path.stat().st_size)
    if key in _PROBES:
        return _PROBES[key]
    r = run(["ffprobe", "-v", "error", "-print_format", "json", "-show_format", "-show_streams", str(path)])
    j = json.loads(r.stdout)
    v = next((s for s in j["streams"] if s["codec_type"] == "video" and s.get("disposition", {}).get("attached_pic") != 1), None)
    a = next((s for s in j["streams"] if s["codec_type"] == "audio"), None)
    out = {"duration": float(j["format"].get("duration") or 0), "audio": a is not None, "video": v is not None}
    if v:
        w, h = int(v["width"]), int(v["height"])
        rot = 0
        for sd in v.get("side_data_list", []) or []:
            if "rotation" in sd:
                rot = int(float(sd["rotation"]))
        rot = int(v.get("tags", {}).get("rotate", rot) or rot)
        if abs(rot) % 180 == 90:
            w, h = h, w
        num, den = (v.get("avg_frame_rate") or v.get("r_frame_rate") or "30/1").split("/")
        fps = float(num) / float(den) if float(den) else 30.0
        out |= {"w": w, "h": h, "fps": round(fps, 3) if 1 < fps < 241 else 30.0}
    _PROBES[key] = out
    return out


def kind(path) -> str:
    ext = Path(path).suffix.lower()
    return "video" if ext in VIDEO_EXT else "audio" if ext in AUDIO_EXT else "image" if ext in IMAGE_EXT else "file"


# ---------------------------------------------------------------- the project

class Project:
    def __init__(self, d):
        d = Path(d).resolve()
        if d.name == "edit.json":
            d = d.parent
        self.dir = d
        self.assets, self.tr, self.work, self.out = d / "assets", d / "transcripts", d / "work", d / "out"

    @property
    def edit_file(self):
        return self.dir / "edit.json"

    def edit(self) -> dict:
        if not self.edit_file.exists():
            raise SystemExit(f"no edit.json in {self.dir} (python tools/video_edit.py {self.dir} new)")
        try:
            e = json.loads(self.edit_file.read_text(encoding="utf-8"))
        except ValueError as x:
            raise SystemExit(f"edit.json is not valid JSON: {x}")
        return DEFAULT_EDIT | e

    def new(self):
        for d in (self.assets, self.tr, self.work, self.out):
            d.mkdir(parents=True, exist_ok=True)
        if not self.edit_file.exists():
            self.edit_file.write_text(json.dumps(DEFAULT_EDIT, indent=1), encoding="utf-8")

    def src(self, rel: str) -> Path:
        """A file the edit names: assets/<name> (or a bare name in assets/). Never outside the project."""
        rel = str(rel or "").replace("\\", "/")
        if not rel:
            raise SystemExit("a clip or file with no src")
        p = (self.dir / rel).resolve() if "/" in rel else (self.assets / rel).resolve()
        if self.dir not in p.parents:
            raise SystemExit(f"{rel}: files must be inside the project (assets/...)")
        if not p.exists():
            have = ", ".join(sorted(f.name for f in self.assets.glob("*") if f.is_file())) or "none"
            raise SystemExit(f"{rel} does not exist (uploads: {have})")
        return p

    def words_file(self, src: Path) -> Path:
        return self.tr / (src.stem + ".words.json")

    def words(self, src: Path) -> list[dict] | None:
        f = self.words_file(src)
        if not f.exists():
            return None
        return json.loads(f.read_text(encoding="utf-8"))["words"]


# ---------------------------------------------------------------- import (upload or link)

def import_media(p: Project, what: str) -> Path:
    p.new()
    if re.match(r"^https?://", what):
        return import_link(p, what)
    src = Path(what).expanduser().resolve()
    if not src.is_file():
        raise SystemExit(f"no file {what}")
    name = re.sub(r"[^A-Za-z0-9._ -]+", "-", src.name).lstrip("-. ") or "clip" + src.suffix
    dest = p.assets / name
    if dest.resolve() != src:
        shutil.copy2(src, dest)
    say(f"imported {dest.name}: {describe(dest)}")
    return dest


def import_link(p: Project, url: str, log=say) -> Path:
    """Any link yt-dlp knows (thousands of sites, or a direct file) -> assets/, as an MP4 of at most 1080p. Only the
    video the link points at (no playlists), at most 2 GB. Their footage, their right to use it: say so in the app."""
    try:
        import yt_dlp
    except ImportError:
        raise SystemExit("yt-dlp is missing: python -m pip install -r requirements.txt")
    p.assets.mkdir(parents=True, exist_ok=True)
    before = {f.name for f in p.assets.iterdir()}
    done = {}

    def hook(d):
        if d.get("status") == "downloading" and d.get("total_bytes"):
            pct = int(d["downloaded_bytes"] * 100 / d["total_bytes"])
            if pct >= done.get("pct", -20) + 20:
                done["pct"] = pct
                log(f"  downloading {pct}%")
        if d.get("status") == "finished":
            done["file"] = d.get("filename")
    opts = {"outtmpl": str(p.assets / "%(title).50B-%(id)s.%(ext)s"), "restrictfilenames": True, "noplaylist": True,
            "format": "bv*[height<=1080][ext=mp4]+ba[ext=m4a]/bv*[height<=1080]+ba/b[height<=1080]/b",
            "merge_output_format": "mp4", "max_filesize": 2 * 1024 ** 3, "quiet": True, "no_warnings": True,
            "progress_hooks": [hook], "noprogress": True, "windowsfilenames": True}
    with yt_dlp.YoutubeDL(opts) as y:
        info = y.extract_info(url, download=True)
        path = Path(y.prepare_filename(info))
    if path.suffix.lower() not in VIDEO_EXT + AUDIO_EXT:
        mp4 = path.with_suffix(".mp4")
        if mp4.exists():
            path = mp4
    if not path.exists():
        new = [f for f in p.assets.iterdir() if f.name not in before and f.suffix.lower() in VIDEO_EXT + AUDIO_EXT]
        if not new:
            raise SystemExit(f"yt-dlp finished but left no video for {url}")
        path = max(new, key=lambda f: f.stat().st_mtime)
    clean = re.sub(r"[^A-Za-z0-9._ -]+", "-", path.name).lstrip("-. ")[:90]
    if clean != path.name:
        path = path.rename(path.with_name(clean))
    (p.assets / (path.name + ".source.json")).write_text(json.dumps({"url": url, "title": info.get("title"),
        "uploader": info.get("uploader"), "license": info.get("license"), "at": time.strftime("%Y-%m-%d %H:%M")}, indent=1),
        encoding="utf-8")
    log(f"imported {path.name} from {url}: {describe(path)}")
    return path


def describe(f: Path) -> str:
    if kind(f) not in ("video", "audio"):
        return kind(f)
    m = probe(f)
    return (f"{m['duration']:.1f} s" + (f", {m['w']}x{m['h']} at {m['fps']:g} fps" if m.get("video") else "")
            + ("" if m["audio"] else ", no sound"))


# ---------------------------------------------------------------- transcribe

def tail_silence(wav: Path, duration: float) -> float | None:
    """Where the last real sound stops (whisper makes words up after it), from ffmpeg's silencedetect."""
    r = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", str(wav), "-af", "silencedetect=noise=-35dB:d=0.6",
                        "-f", "null", "-"], capture_output=True, text=True, encoding="utf-8", errors="replace")
    starts = [float(x) for x in re.findall(r"silence_start: ([\d.]+)", r.stderr)]
    ends = [float(x) for x in re.findall(r"silence_end: ([\d.]+)", r.stderr)]
    if starts and (len(ends) < len(starts)) and starts[-1] < duration - 0.3:
        return starts[-1]
    return None


def quiet(p: Project, src: Path) -> list[tuple[float, float]]:
    """The source's quiet stretches (0.25 s or longer), measured on its sound, cached in transcripts/."""
    f = p.tr / f"{src.stem}.quiet.json"
    key = _file_key(src)
    if f.exists():
        d = json.loads(f.read_text())
        if d.get("key") == key:
            return [tuple(x) for x in d["quiet"]]
    m = probe(src)
    if not m["audio"]:
        return []
    hop = 0.02
    q = vc.quiet_stretches(audio_levels(src, 0.0, m["duration"], hop), hop)
    p.tr.mkdir(parents=True, exist_ok=True)
    f.write_text(json.dumps({"key": key, "quiet": q}))
    return q


# Whisper writes tidy speech: it leaves out "um" and "uh" and stutters. A first prompt written the way people talk
# makes it keep them (tried 2026-12-13 on a NASA interview: none without it, "Um", "Uh", "how, how" with it), and
# filler and stutter cuts need them in the transcript.
VERBATIM = "Umm, so, uh, I was like, hmm, you know, um, thinking. Uh, yeah."


def transcribe(p: Project, src: Path, model: str | None = None, language: str = "auto", verbatim: bool = True, log=say) -> dict:
    cli = video_setup.whisper_cli()
    if not cli:
        raise SystemExit("whisper.cpp is not installed: python tools/video_setup.py --install")
    model = model or video_setup.model_name()
    mfile = video_setup.model_path(model)
    if not mfile.exists():
        raise SystemExit(f"the whisper model {model} is not downloaded: python tools/video_setup.py --install --model {model}")
    m = probe(src)
    if not m["audio"]:
        raise SystemExit(f"{src.name} has no sound to transcribe")
    room("transcribing", log=log)
    p.tr.mkdir(parents=True, exist_ok=True)
    wav = p.work / f"{src.stem}.16k.wav"
    wav.parent.mkdir(parents=True, exist_ok=True)
    run(["ffmpeg", "-y", "-v", "error", "-i", str(src), "-vn", "-ac", "1", "-ar", "16000", "-c:a", "pcm_s16le", str(wav)])
    base = p.work / f"{src.stem}.whisper"
    jf = p.work / f"{src.stem}.whisper.json"
    args = [str(cli), "-m", str(mfile), "-f", str(wav), "-ojf", "-of", str(base), "-l", language,
            "-t", str(max(2, min(8, (os.cpu_count() or 4) // 2)))]
    if verbatim and language in ("auto", "en"):
        args += ["--prompt", VERBATIM]
    t0 = time.time()
    log(f"transcribing {src.name} ({m['duration']:.0f} s) with whisper.cpp {model} on GPU {os.environ.get('JEVD_WHISPER_GPU', 0)}")
    r = subprocess.run(args, capture_output=True, text=True, encoding="utf-8", errors="replace", env=video_setup.gpu_env(),
                       cwd=str(cli.parent))
    if r.returncode or not jf.exists():
        raise SystemExit("whisper.cpp failed: " + (r.stderr or r.stdout)[-1500:])
    data = json.loads(jf.read_text(encoding="utf-8", errors="replace"))
    words = vc.words_from_whisper(data)
    words, notes = vc.clean_words(words, m["duration"], tail_silence(wav, m["duration"]))
    words = vc.trim_to_sound(words, quiet(p, src))         # whisper stretches words over the pause after them
    gpu_used = bool(re.search(r"using (CUDA|Metal|Vulkan)\w* backend|ggml_cuda_init: found", r.stderr))
    out = {"src": f"assets/{src.name}", "model": model, "language": data.get("result", {}).get("language", language),
           "duration": m["duration"], "seconds": round(time.time() - t0, 1), "gpu": gpu_used, "notes": notes, "words": words}
    p.words_file(src).write_text(json.dumps(out, indent=1, ensure_ascii=False), encoding="utf-8")
    (p.tr / (src.stem + ".txt")).write_text(words_text(words), encoding="utf-8")
    unsure = [w for w in words if w["p"] < 0.4]
    log(f"  {len(words)} words in {out['seconds']} s ({'GPU' if gpu_used else 'CPU'}), language {out['language']}"
        + (f"; {len(unsure)} unsure (marked ? in the transcript)" if unsure else ""))
    for n in notes:
        log("  " + n)
    jf.unlink(missing_ok=True)
    return out


def words_text(words, kept=None, width=100) -> str:
    """The transcript to read and cut by: lines broken at pauses, each word with its id, unsure words with ?, pauses
    over 0.5 s shown, and with kept (the edit's pieces) the cut words struck through as [-word-]."""
    lines, cur, last_end = [], [], None
    for w in words:
        gap = w["start"] - last_end if last_end is not None else 0
        if cur and (gap >= 0.5 or sum(len(x) + 1 for x in cur) > width or vc.SENTENCE_END.search(words_prev(cur))):
            lines.append(" ".join(cur))
            cur = []
        if not cur:
            cur.append(f"{w['start']:7.2f}s")
        if gap >= 0.5:
            cur.append(f"[pause {gap:.1f}s]")
        token = f"{w['text']}{'?' if w.get('p', 1) < 0.4 else ''}({w['id']})"
        if kept is not None:
            mid = (w["start"] + w["end"]) / 2
            if not any(a <= mid < b for a, b in kept):
                token = f"[-{token}-]"
        cur.append(token)
        last_end = w["end"]
    if cur:
        lines.append(" ".join(cur))
    return "\n".join(lines) + "\n"


def words_prev(cur):
    return cur[-1].rsplit("(", 1)[0].rstrip("?").rstrip("-]") if cur else ""


# ---------------------------------------------------------------- the plan: edit.json -> pieces of source

def parse_at(at, word_times: dict[str, float], what: str) -> float:
    """A time in the edit: seconds, "1:02.5", or a word id ("w40", "talk:w40") = when that word starts in the edit."""
    if isinstance(at, (int, float)):
        return float(at)
    s = str(at).strip()
    if s in word_times:
        return word_times[s]
    m = re.fullmatch(r"(\d+):(\d+(?:\.\d+)?)", s)
    if m:
        return int(m.group(1)) * 60 + float(m.group(2))
    try:
        return float(s)
    except ValueError:
        if re.fullmatch(r"(\S+:)?w\d+", s):
            raise SystemExit(f"{what}: word {s} is not in the edit (cut, or no such word)")
        raise SystemExit(f"{what}: can't read the time {at!r} (seconds, 1:02.5 or a word id like w40)")


def plan(p: Project, e: dict | None = None, notes: list | None = None) -> dict:
    """The edit compiled: pieces [{v, a, s, e, vs, zoom, out}], words in edit time, length, canvas, fps."""
    e = e or p.edit()
    notes = notes if notes is not None else []
    if not e["clips"]:
        raise SystemExit("edit.json has no clips: add {\"src\": \"assets/<your clip>\"} to clips")
    pieces, words_out, pos = [], [], 0.0
    first = None
    for ci, c in enumerate(e["clips"]):
        if "multicam" in c:
            new, wds, length = plan_multicam(p, e, c, ci, pos, notes)
            pieces += new
            words_out += wds
            pos += length
            first = first or probe(p.src(c["multicam"][0]["src"]))
            continue
        src = p.src(c.get("src"))
        k = kind(src)
        if k == "image":
            dur = float(c.get("dur", 3))
            pieces.append({"v": str(src), "a": None, "s": 0.0, "e": dur, "still": True, "zoom": 1.0, "out": pos, "clip": ci})
            pos += dur
            continue
        if k != "video":
            raise SystemExit(f"clips[{ci}]: {src.name} is not a video (music goes in \"music\", photos in \"photos\")")
        m = probe(src)
        first = first or m
        start = float(c.get("in", 0) or 0)
        end = float(c["out"]) if c.get("out") not in (None, "") else m["duration"]
        end = min(end, m["duration"])
        if end - start < 0.2:
            raise SystemExit(f"clips[{ci}]: in {start} and out {end} leave nothing")
        words = p.words(src) or []
        if not words and (c.get("cut") or e.get("fillers")) and m["audio"]:
            notes.append(f"clips[{ci}] {src.name} has no transcript yet: fillers and word cuts need one "
                         f"(python tools/video_edit.py {p.dir} transcribe {src.name})")
        fix = (e.get("captions") or {}).get("fix") or {}
        sil = c.get("silence", e.get("silence"))
        try:
            kept = vc.compile_cuts(words, start, end, remove=c.get("remove"), remove_words=c.get("cut"),
                                   fillers=c.get("fillers", e.get("fillers")) if words else False,
                                   repeats=c.get("repeats", e.get("repeats", True)) if words else False,
                                   silence=sil if m["audio"] else None, keep=c.get("keep"),
                                   quiet=quiet(p, src) if sil and m["audio"] else None)
        except ValueError as x:
            raise SystemExit(f"clips[{ci}] ({src.name}): {x}")
        if not kept:
            raise SystemExit(f"clips[{ci}] ({src.name}): the cuts leave nothing")
        zoom = float(c.get("jumpcut_zoom", e.get("jumpcut_zoom") or 1.0) or 1.0)
        prefix = "" if ci == 0 else f"{src.stem}:"
        for i, (a, b) in enumerate(kept):
            # a jump cut (two pieces of one take) alternates between the wide and a punch-in, so it reads as a new angle
            z = zoom if (zoom > 1.001 and i % 2 == 1) else 1.0
            pieces.append({"v": str(src), "a": str(src) if m["audio"] else None, "s": a, "e": b, "zoom": z, "out": pos, "clip": ci})
            pos += b - a
        for w in vc.remap_words(words, kept, base=pos - sum(b - a for a, b in kept)):
            w = dict(w)
            w["ref"] = prefix + w["id"]
            if w["ref"] in fix or w["id"] in fix and ci == 0:
                w["text"] = fix.get(w["ref"], fix.get(w["id"]))
            words_out.append(w)
        c["_kept"] = kept
    m0 = first or {"w": 1920, "h": 1080, "fps": 30}
    fps = float(e.get("fps") or (30 if m0.get("fps", 30) > 31 else round(m0.get("fps", 30), 3)))
    canvas = (int(m0["w"]) // 2 * 2, int(m0["h"]) // 2 * 2)
    # pieces must start on frames: round every boundary to the frame grid of the edit
    for pc in pieces:
        pc["out"] = round(round(pc["out"] * fps) / fps, 6)
    length = round(round(pos * fps) / fps, 6)
    return {"pieces": pieces, "words": words_out, "length": length, "fps": fps, "canvas": canvas, "notes": notes,
            "word_times": {w["ref"]: w["start"] for w in words_out} | {w["id"]: w["start"] for w in words_out if ":" not in w["ref"]}}


def audio_levels(path: Path, start: float, end: float, hop: float = 0.25, offset: float = 0.0) -> list[float]:
    """Loudness (dB) of a file's sound in windows of `hop` seconds over [start, end] (edit-side times; offset maps
    them to this file)."""
    import numpy as np
    s = start + offset
    pad = max(0.0, -s)
    r = subprocess.run(["ffmpeg", "-v", "error", "-ss", f"{max(0.0, s):.3f}", "-t", f"{end - start - pad:.3f}", "-i", str(path),
                        "-vn", "-ac", "1", "-ar", "8000", "-f", "f32le", "-"], capture_output=True)
    x = np.frombuffer(r.stdout, dtype=np.float32)
    x = np.concatenate([np.zeros(int(pad * 8000), np.float32), x])
    k = int(hop * 8000)
    n = int(math.ceil((end - start) / hop))
    x = np.pad(x, (0, max(0, n * k - len(x))))[: n * k].reshape(n, k)
    return list(20 * np.log10(np.sqrt((x ** 2).mean(axis=1)) + 1e-6))


def plan_multicam(p: Project, e: dict, c: dict, ci: int, pos: float, notes: list):
    """A podcast or interview filmed on several cameras: cut to whoever is talking. c = {"multicam": [{"src", "wide"?}, ...],
    "audio": index of the angle (or {"src"}) whose sound is used (default 0), "sync": true (line the cameras up by
    their sound), "min_shot": 2.0, "in", "out", cuts as for a clip (on the audio source's words)}."""
    angles = [p.src(a["src"]) for a in c["multicam"]]
    if len(angles) < 2:
        raise SystemExit(f"clips[{ci}]: multicam needs two or more angles")
    wide = next((i for i, a in enumerate(c["multicam"]) if a.get("wide")), None)
    au = c.get("audio", 0)
    asrc = p.src(au["src"]) if isinstance(au, dict) else angles[int(au)]
    offsets = sync_angles(p, asrc, angles) if c.get("sync", True) else [0.0] * len(angles)
    am = probe(asrc)
    start = float(c.get("in", 0) or 0)
    end = min([am["duration"]] + [probe(v)["duration"] - offsets[i] for i, v in enumerate(angles)])
    end = min(end, float(c["out"])) if c.get("out") not in (None, "") else end
    words = p.words(asrc) or []
    sil = c.get("silence", e.get("silence"))
    kept = vc.compile_cuts(words, start, end, remove=c.get("remove"), remove_words=c.get("cut"),
                           fillers=c.get("fillers", e.get("fillers")) if words else False,
                           repeats=c.get("repeats", e.get("repeats", True)) if words else False,
                           silence=sil, keep=c.get("keep"), quiet=quiet(p, asrc) if sil else None)
    hop = 0.25
    mics = c.get("mics")                       # each speaker's own microphone file, if the cameras' sound is all the same
    level_src = [p.src(x) for x in mics] if mics else angles
    lv = [audio_levels(f, start, end, hop, offsets[i] if not mics else 0.0) for i, f in enumerate(level_src)]
    if mics and wide is not None:
        lv.insert(wide, [-120.0] * len(lv[0]))
    shots = vc.speaker_cuts(lv, hop, float(c.get("min_shot", 2.0)), wide=wide, wide_after=float(c.get("wide_after", 0)))
    notes.append(f"clips[{ci}] multicam: {len(shots)} shots over {end - start:.0f} s, offsets "
                 + ", ".join(f"{a.name} {o:+.2f}s" for a, o in zip(angles, offsets)))
    pieces, here = [], pos
    for a, b in kept:
        for s0, s1, ang in shots:
            s0, s1 = s0 + start, s1 + start
            lo, hi = max(a, s0), min(b, s1)
            if hi - lo < 0.05:
                continue
            pieces.append({"v": str(angles[ang]), "vs": offsets[ang], "a": str(asrc), "s": lo, "e": hi, "zoom": 1.0,
                           "out": here, "clip": ci, "angle": ang})
            here += hi - lo
    wds = []
    for w in vc.remap_words(words, kept, base=pos):
        wds.append(dict(w) | {"ref": w["id"] if ci == 0 else f"{asrc.stem}:{w['id']}"})
    return pieces, wds, here - pos


def sync_angles(p: Project, ref: Path, angles: list[Path]) -> list[float]:
    """Each angle's offset from the reference's clock (angle time = ref time + offset), cached in transcripts/."""
    cache = p.tr / "sync.json"
    have = json.loads(cache.read_text()) if cache.exists() else {}
    out = []
    import numpy as np
    def pcm(f):
        r = subprocess.run(["ffmpeg", "-v", "error", "-t", "120", "-i", str(f), "-vn", "-ac", "1", "-ar", "8000", "-f", "f32le", "-"],
                           capture_output=True)
        return np.frombuffer(r.stdout, dtype=np.float32)
    ref_pcm = None
    for a in angles:
        key = f"{ref.name}|{a.name}|{a.stat().st_size}"
        if a == ref:
            out.append(0.0)
            continue
        if key not in have:
            ref_pcm = pcm(ref) if ref_pcm is None else ref_pcm
            have[key] = -vc.sync_offset(ref_pcm, pcm(a), 8000)
        out.append(have[key])
    p.tr.mkdir(parents=True, exist_ok=True)
    cache.write_text(json.dumps(have, indent=1))
    return out


# ---------------------------------------------------------------- assemble: the cut, as one file

def _hash(*parts) -> str:
    h = hashlib.sha1()
    for x in parts:
        h.update(json.dumps(x, sort_keys=True, default=str).encode())
    return h.hexdigest()[:16]


def _file_key(f) -> list:
    st = Path(f).stat()
    return [str(f), st.st_size, int(st.st_mtime)]


def x264(quality="work"):
    return (["-c:v", "libx264", "-preset", "veryfast", "-crf", "14"] if quality == "work"
            else ["-c:v", "libx264", "-preset", "ultrafast", "-crf", "26"])


def cut_piece(pc: dict, i: int, n: int, canvas, fps, out: Path, draft=False):
    """One kept piece -> a .mov at the canvas size and frame rate, PCM sound with 30 ms ramps at its joins."""
    W, H = canvas
    dur = pc["e"] - pc["s"]
    vs = pc.get("vs", 0.0)
    args = ["ffmpeg", "-y", "-v", "error", "-nostdin"]
    if pc.get("still"):
        args += ["-loop", "1", "-framerate", f"{fps:g}", "-t", vc.frame_time(dur, fps), "-i", pc["v"]]
    else:
        args += ["-ss", vc.frame_time(pc["s"] + vs, fps), "-t", vc.frame_time(dur, fps), "-i", pc["v"]]
    if pc.get("a"):
        args += ["-ss", vc.frame_time(pc["s"], fps), "-t", vc.frame_time(dur, fps), "-i", pc["a"]]
    else:
        args += ["-f", "lavfi", "-t", vc.frame_time(dur, fps), "-i", "anullsrc=r=48000:cl=stereo"]
    z = pc.get("zoom", 1.0)
    # fill the canvas: the same shape scales; another shape sits on a blurred, filled copy of itself
    vf = (f"[0:v]setsar=1,split=2[f][b];[b]scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H},boxblur=30:2,"
          f"eq=brightness=-0.06[bg];[f]scale={W}:{H}:force_original_aspect_ratio=decrease[fg];[bg][fg]overlay=(W-w)/2:(H-h)/2")
    if z > 1.001:
        zw, zh = int(W * z) // 2 * 2, int(H * z) // 2 * 2
        vf += f",scale={zw}:{zh},crop={W}:{H}:(iw-{W})/2:(ih-{H})*0.42"   # a punch-in keeps the face's height (a bit above centre)
    vf += f",fps={fps:g},format=yuv420p[v]"
    fade = vc.splice_fades(dur, fade_in=i > 0, fade_out=i < n - 1)
    af = "[1:a]aresample=48000,aformat=sample_fmts=s16:channel_layouts=stereo" + (f",{fade}" if fade else "") + f",apad,atrim=0:{dur:.6f}[a]"
    args += ["-filter_complex", vf + ";" + af, "-map", "[v]", "-map", "[a]", "-t", vc.frame_time(dur, fps),
             *x264("draft" if draft else "work"), "-g", str(int(round(fps))), "-fps_mode", "cfr",
             "-c:a", "pcm_s16le", str(out)]
    run(args)


def assemble(p: Project, pl: dict, draft=False, log=say) -> Path:
    canvas, fps = pl["canvas"], pl["fps"]
    if draft:
        canvas = (canvas[0] // 4 * 2, canvas[1] // 4 * 2)
    seg_dir = p.work / "pieces"
    seg_dir.mkdir(parents=True, exist_ok=True)
    pieces = pl["pieces"]
    jobs, outs = [], []
    for i, pc in enumerate(pieces):
        key = _hash(_file_key(pc["v"]), pc.get("a") and _file_key(pc["a"]), {k: pc.get(k) for k in ("s", "e", "zoom", "vs", "still")},
                    canvas, fps, i > 0, i < len(pieces) - 1, draft, "v2")
        f = seg_dir / f"{key}.mov"
        outs.append(f)
        if not f.exists():
            jobs.append((pc, i, f))
    final = p.work / f"assembled-{_hash([o.name for o in outs])}.mov"
    if final.exists():
        return final
    t0 = time.time()
    if jobs:
        log(f"cutting {len(jobs)} of {len(pieces)} pieces ({len(pieces) - len(jobs)} cached)")
        with concurrent.futures.ThreadPoolExecutor(max_workers=room("cutting", log=log)) as ex:
            futs = [ex.submit(cut_piece, pc, i, len(pieces), canvas, fps, f.with_suffix(".part.mov"), draft) for pc, i, f in jobs]
            for fu in futs:
                fu.result()
        for pc, i, f in jobs:
            f.with_suffix(".part.mov").replace(f)
    lst = p.work / "pieces.txt"
    lst.write_text("".join(f"file '{o.as_posix()}'\n" for o in outs), encoding="utf-8")
    run(["ffmpeg", "-y", "-v", "error", "-f", "concat", "-safe", "0", "-i", str(lst), "-c", "copy", str(final.with_suffix(".part.mov"))])
    final.with_suffix(".part.mov").replace(final)
    for old in p.work.glob("assembled-*.mov"):                  # keep only the newest few
        if old != final and time.time() - old.stat().st_mtime > 3600:
            old.unlink(missing_ok=True)
    log(f"  cut and joined {len(pieces)} pieces in {time.time() - t0:.1f} s: {pl['length']:.2f} s at {canvas[0]}x{canvas[1]}, {fps:g} fps")
    return final


# ---------------------------------------------------------------- smart crop

def face_centres(video: Path, every: float = 0.25) -> list[tuple[float, float | None]]:
    """The main face's centre (fraction of the width) every `every` seconds, on a small copy: OpenCV 4's Haar
    cascades (frontal, then profile), or on OpenCV 5 the YuNet model (tools/video_setup.py fetches it). The
    biggest face wins; None where there is none."""
    import cv2
    import numpy as np
    m = probe(video)
    w = 320 if hasattr(cv2, "CascadeClassifier") else 640
    h = int(round(m["h"] * w / m["w"] / 2) * 2)
    r = subprocess.run(["ffmpeg", "-v", "error", "-i", str(video), "-vf", f"fps={1 / every:g},scale={w}:{h}",
                        "-pix_fmt", "bgr24", "-f", "rawvideo", "-"], capture_output=True)
    frames = np.frombuffer(r.stdout, np.uint8)
    n = len(frames) // (w * h * 3)
    frames = frames[: n * w * h * 3].reshape(n, h, w, 3)
    if hasattr(cv2, "CascadeClassifier"):
        front = cv2.CascadeClassifier(cv2.data.haarcascades + "haarcascade_frontalface_default.xml")
        side = cv2.CascadeClassifier(cv2.data.haarcascades + "haarcascade_profileface.xml")

        def find(img):
            g = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
            f = front.detectMultiScale(g, 1.15, 5, minSize=(w // 16, w // 16))
            return list(f) if len(f) else list(side.detectMultiScale(g, 1.15, 5, minSize=(w // 16, w // 16)))
    else:
        model = video_setup.yunet_path()
        if not model.exists():
            video_setup.install_face_model(say)
        det = cv2.FaceDetectorYN.create(str(model), "", (w, h), 0.7, 0.3, 50)

        def find(img):
            _, f = det.detect(img)
            return [] if f is None else [tuple(x[:4]) for x in f]
    out = []
    for i, f in enumerate(frames):
        faces = find(f)
        if len(faces):
            x, y, fw, fh = max(faces, key=lambda b: b[2] * b[3])
            out.append((round(i * every, 3), float((x + fw / 2) / w)))
        else:
            out.append((round(i * every, 3), None))
    return out


def frame_for(p: Project, pl: dict, fmt: str, e: dict, assembled: Path, size=None, log=say) -> tuple[str, dict]:
    """The filter that turns the edit's canvas into this format (at `size`, default the format's own), and what it
    decided (mode, keyframes)."""
    W, H = size or FORMATS[fmt]
    cw, ch = probe(assembled)["w"], probe(assembled)["h"]
    want = (e.get("crop") or {}).get(fmt)
    src_ar, out_ar = cw / ch, W / H
    if abs(src_ar - out_ar) / out_ar < 0.03:
        return f"scale={W}:{H}:flags=lanczos,setsar=1", {"mode": "scale"}
    if want is None:
        # cropping a tall picture into a wide frame loses too much: fit it on a blurred copy instead
        want = "fit" if src_ar < out_ar * 0.75 else "smart"
    if want == "fit":
        return (f"split=2[f0][b0];[b0]scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H},boxblur=40:2,eq=brightness=-0.08[bg0];"
                f"[f0]scale={W}:{H}:force_original_aspect_ratio=decrease[fg0];[bg0][fg0]overlay=(W-w)/2:(H-h)/2,setsar=1"), {"mode": "fit"}
    if src_ar > out_ar:                 # crop the sides
        crop_w = int(ch * out_ar) // 2 * 2
        if isinstance(want, (int, float)):
            x = (cw - crop_w) * float(want)
            keys = [(0.0, round(x, 2))]
        elif want == "center":
            keys = [(0.0, (cw - crop_w) / 2)]
        else:
            cache = p.work / f"faces-{assembled.stem}.json"
            if cache.exists():
                centres = [tuple(x) for x in json.loads(cache.read_text())]
            else:
                t0 = time.time()
                centres = face_centres(assembled)
                cache.write_text(json.dumps(centres))
                log(f"  found faces in {sum(c is not None for _, c in centres)} of {len(centres)} samples ({time.time() - t0:.1f} s)")
            cuts = sorted({round(pc["out"], 3) for pc in pl["pieces"]} - {0.0})
            keys = vc.crop_path(centres, pl["length"], cw, crop_w, cuts)
        expr = vc.piecewise_expr(keys)
        return (f"crop={crop_w}:{ch}:'{expr}':0,scale={W}:{H}:flags=lanczos,setsar=1",
                {"mode": "smart" if want == "smart" else str(want), "keys": keys})
    crop_h = int(cw / out_ar) // 2 * 2       # crop top and bottom: keep the upper middle (heads)
    y = (ch - crop_h) * (float(want) if isinstance(want, (int, float)) else 0.35)
    return f"crop={cw}:{crop_h}:0:{y:.0f},scale={W}:{H}:flags=lanczos,setsar=1", {"mode": "crop-height"}


# ---------------------------------------------------------------- the graphics layer

def graphics_config(p: Project, e: dict, pl: dict, fmt: str, scale: float = 1.0) -> dict | None:
    W, H = FORMATS[fmt]
    wt = pl["word_times"]
    cap = e.get("captions")
    cfg = {"w": int(W * scale) // 2 * 2, "h": int(H * scale) // 2 * 2, "fps": pl["fps"], "duration": pl["length"],
           "scheme": e.get("scheme") or "", "fonts": e.get("fonts") or "", "accent": e.get("accent") or "",
           "titles": [], "photos": [], "captions": None}
    if cap and cap.get("style") != "none" and pl["words"]:
        groups = vc.caption_groups(pl["words"], cap.get("energy") or {"pop": "high", "highlight": "high", "editorial": "calm"}.get(cap.get("style"), "conversational"),
                                   max_chars=cap.get("max_chars") or (24 if H > W * 1.2 and cap.get("style") in ("pop", "highlight") else None))
        cfg["captions"] = {"style": cap.get("style", "karaoke"), "size": float(cap.get("size", 1)), "place": cap.get("place", "auto"),
                           "emphasis": list(cap.get("emphasis") or []), "groups": groups}
    for i, t in enumerate(e.get("titles") or []):
        piece = str(t.get("piece") or "")
        if not (LIB / "motion/pieces" / piece / "piece.js").exists():
            raise SystemExit(f"titles[{i}]: no motion piece {piece!r} (library/motion/PIECES.md lists them)")
        cfg["titles"].append({"piece": piece, "at": parse_at(t.get("at", 0.3), wt, f"titles[{i}]"), "knobs": t.get("knobs") or {}})
    for i, ph in enumerate(e.get("photos") or []):
        src = str(ph.get("src") or "")
        if src.startswith("stock:"):
            sid = src[6:]
            src = f"https://picsum.photos/id/{sid}/{cfg['w']}/{cfg['h']}"
        else:
            p.src(src)
            src = "assets/" + Path(src).name if not src.startswith("assets/") else src
        at = parse_at(ph.get("at", 0), wt, f"photos[{i}]")
        cfg["photos"].append({"src": src, "at": at, "dur": float(ph.get("dur", 2.5)), "move": ph.get("move", "push"),
                              "fade": float(ph.get("fade", 0))})
    if not (cfg["captions"] or cfg["titles"] or cfg["photos"]):
        return None
    return cfg


OVERLAY_PAGE = """<!doctype html><html><head><meta charset="utf-8"><title>graphics</title></head><body>
<script type="module">
import {{ build }} from "/video/overlay.js";
await build({cfg});
</script></body></html>"""

SIG = r"""(() => { const st = document.querySelector('.film-stage'); let s = '';
  for (const e of st.querySelectorAll('[style]')) s += e.getAttribute('style') + '|';
  let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return s.length + ':' + h; })()"""


async def _shoot_range(pw, film, frames, fps, buf, ready):
    import render_motion as rm
    b, pg, m, errors = await rm.open_film(pw, film, 1.0)
    cdp = await pg.context.new_cdp_session(pg)
    await cdp.send("Emulation.setDefaultBackgroundColorOverride", {"color": {"r": 0, "g": 0, "b": 0, "a": 0}})
    box = await (await pg.query_selector(".film-stage")).bounding_box()
    clip = {**box, "scale": 1}
    last_sig, last, shot = None, None, 0
    for i in frames:
        await rm.seek(pg, i / fps)
        sig = await pg.evaluate(SIG)
        if sig != last_sig or last is None:
            r = await cdp.send("Page.captureScreenshot", {"format": "png", "clip": clip, "captureBeyondViewport": False,
                                                           "optimizeForSpeed": True})
            last, last_sig = r["data"], sig
            shot += 1
        buf[i] = last
        ready.set()
    await b.close()
    return errors, shot


async def _render_graphics(page: Path, out: Path, n: int, fps: float, workers: int, log=say):
    """The graphics page -> a see-through video (PNG frames in a .mov). Each browser takes a run of frames in order,
    and a frame whose page didn't change since the one before reuses that one's picture (a caption holds still for
    most of a second): only the frames that move are shot."""
    from playwright.async_api import async_playwright
    import render_motion as rm
    srv = rm.serve(page.parent)
    film = {"url": f"http://127.0.0.1:{srv.server_port}/film/{page.name}", "path": page}
    buf, ready = {}, asyncio.Event()
    size = math.ceil(n / workers)
    runs = [range(k * size, min(n, (k + 1) * size)) for k in range(workers) if k * size < n]
    ff = subprocess.Popen(["ffmpeg", "-y", "-v", "error", "-f", "image2pipe", "-c:v", "png", "-framerate", f"{fps:g}", "-i", "-",
                           "-c:v", "png", "-pix_fmt", "rgba", str(out)], stdin=subprocess.PIPE)
    try:
        async with async_playwright() as pw:
            async def staggered(k, r):
                await asyncio.sleep(k * 0.25)
                return await _shoot_range(pw, film, r, fps, buf, ready)
            jobs = [asyncio.create_task(staggered(k, r)) for k, r in enumerate(runs)]
            nxt, last_data, last_bytes = 0, None, None
            while nxt < n:
                if nxt in buf:
                    data = buf.pop(nxt)
                    if data is not last_data:
                        last_bytes, last_data = base64.b64decode(data), data
                    await asyncio.to_thread(ff.stdin.write, last_bytes)
                    nxt += 1
                    continue
                failed = [j for j in jobs if j.done() and j.exception()]
                if failed:
                    raise failed[0].exception()
                ready.clear()
                try:
                    await asyncio.wait_for(ready.wait(), 120)
                except asyncio.TimeoutError:
                    raise SystemExit(f"the graphics stalled at frame {nxt}")
            res = [await j for j in jobs]
    finally:
        ff.stdin.close()
        code = ff.wait()
        srv.shutdown()
    if code:
        raise SystemExit("ffmpeg failed writing the graphics layer")
    errors = sorted({x for r in res for x in r[0]})
    return sum(r[1] for r in res), errors


def graphics(p: Project, cfg: dict, fmt: str, draft=False, log=say) -> Path | None:
    if not cfg:
        return None
    key = _hash(cfg, (LIB / "video/overlay.js").stat().st_mtime, (LIB / "motion/core/motion.js").stat().st_mtime, "g3")
    name = tag(fmt) + ("-draft" if draft else "")
    out = p.work / f"graphics-{name}-{key}.mov"
    if out.exists():
        return out
    page = p.dir / f"_graphics-{name}.html"
    page.write_text(OVERLAY_PAGE.format(cfg=json.dumps(cfg, ensure_ascii=False)), encoding="utf-8")
    n = int(round(cfg["duration"] * cfg["fps"]))
    workers = room("drawing the graphics", log=log)
    t0 = time.time()
    shot, errors = asyncio.run(_render_graphics(page, out.with_suffix(".part.mov"), n, cfg["fps"], workers, log))
    out.with_suffix(".part.mov").replace(out)
    log(f"  graphics {fmt}{' draft' if draft else ''}: {n} frames, {shot} drawn ({n - shot} unchanged, reused) on {workers} browsers in {time.time() - t0:.1f} s")
    for x in errors[:6]:
        log("  " + x)
    return out


# ---------------------------------------------------------------- finish: one format

def find_look(name: str, p: Project) -> Path | None:
    if not name:
        return None
    for f in (p.dir / name, p.assets / name, LIB / "grades" / f"{name}.cube", LIB / "grades" / name):
        if f.is_file() and f.suffix == ".cube":
            return f
    raise SystemExit(f"no colour look {name!r} (library/grades/GRADES.md lists them, or a .cube in assets/)")


def finish(p: Project, e: dict, pl: dict, assembled: Path, fmt: str, out: Path, draft=False, log=say) -> dict:
    W, H = FORMATS[fmt]
    if draft:
        W, H = W // 4 * 2, H // 4 * 2
    fps = pl["fps"]
    frame, decided = frame_for(p, pl, fmt, e, assembled, (W, H), log)
    args = ["ffmpeg", "-y", "-v", "error", "-nostdin", "-i", str(assembled)]
    graph = [f"[0:v]{frame}[base]"]
    cur, k = "[base]", 1
    wt = pl["word_times"]
    for i, b in enumerate(e.get("broll") or []):
        src = p.src(b.get("src"))
        if kind(src) != "video":
            raise SystemExit(f"broll[{i}]: {src.name} is not a video (photos go in \"photos\")")
        at = parse_at(b.get("at", 0), wt, f"broll[{i}]")
        dur = float(b.get("dur", 3))
        frm = float(b.get("from", 0))
        sd = probe(src)["duration"]
        dur = min(dur, max(0.2, sd - frm), max(0.0, pl["length"] - at))
        if dur <= 0.1:
            continue
        args += ["-ss", vc.frame_time(frm, fps), "-t", vc.frame_time(dur, fps), "-i", str(src)]
        graph.append(f"[{k}:v]scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H},fps={fps:g},setsar=1,"
                     f"setpts=PTS-STARTPTS+{at:.6f}/TB[b{k}]")
        graph.append(f"{cur}[b{k}]overlay=0:0:enable='between(t,{at:.4f},{at + dur:.4f})':eof_action=pass[v{k}]")
        cur = f"[v{k}]"
        k += 1
    look = e.get("grade") or {}
    cube = find_look(look.get("look", ""), p) if look else None
    cwd = None
    if cube:
        local_cube = p.work / f"look-{cube.stem}.cube"
        if not local_cube.exists() or local_cube.stat().st_mtime < cube.stat().st_mtime:
            shutil.copy2(cube, local_cube)
        cwd = str(p.work)
        s = max(0.0, min(1.0, float(look.get("strength", 1.0))))
        if s >= 0.999:
            graph.append(f"{cur}lut3d=file={local_cube.name}:interp=tetrahedral[g]")
        else:
            graph.append(f"{cur}split=2[g0][g1];[g1]lut3d=file={local_cube.name}:interp=tetrahedral[g2];"
                         f"[g0][g2]blend=all_expr='A*{1 - s:.3f}+B*{s:.3f}'[g]")
        cur = "[g]"
    cfg = graphics_config(p, e, pl, fmt, 0.5 if draft else 1.0)
    gfx = graphics(p, cfg, fmt, draft, log) if cfg else None
    if gfx:
        args += ["-i", str(gfx)]
        graph.append(f"[{k}:v]format=rgba[gx];{cur}[gx]overlay=0:0:format=auto:eof_action=pass[o]")
        cur = "[o]"
        k += 1
    graph.append(f"{cur}format=yuv420p[vout]")
    graph.append(f"[0:a]loudnorm=I={LOUDNESS}:TP=-1.5:LRA=11,aresample=48000[aout]")
    import render_motion as rm
    nv = not draft and rm.nvenc_ok(GPU)
    enc = (["-c:v", "h264_nvenc", "-gpu", str(GPU), "-preset", "p5", "-tune", "hq", "-rc", "vbr", "-cq", "19", "-b:v", "0"]
           if nv else (["-c:v", "libx264", "-preset", "veryfast", "-crf", "28"] if draft else ["-c:v", "libx264", "-preset", "medium", "-crf", "18"]))
    script = p.work / f"graph-{tag(fmt)}.txt"
    script.write_text(";\n".join(graph), encoding="utf-8")
    mid = out.with_name(out.stem + ".speech.mp4")
    t0 = time.time()
    run(args + ["-filter_complex_script", str(script), "-map", "[vout]", "-map", "[aout]", *enc, "-r", f"{fps:g}",
                "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", "-t", vc.frame_time(pl["length"], fps), str(mid)], cwd=cwd)
    # music and sound effects on top, the music ducked under the voice (tools/sound.py)
    cues = []
    for i, s in enumerate(e.get("sounds") or []):
        cues.append({**s, "at": parse_at(s.get("at", 0), wt, f"sounds[{i}]")})
    music = None
    mu = e.get("music")
    if mu:
        tr = str(mu.get("track") or mu.get("src") or "")
        path = LIB / "music" / tr / "track.ogg" if tr and "." not in tr else p.src(tr)
        if not path.exists():
            raise SystemExit(f"music: no library track {tr!r} (library/music/MUSIC.md lists them)")
        file = str(path)
        frm = float(mu.get("from", 0))
        if probe(path)["duration"] - frm < pl["length"] + 0.5:
            # a bed shorter than the edit plays again from the top (the library beds are whole bars long, so the
            # repeat lands on the beat) rather than stopping partway
            loop = p.work / f"music-{_hash(_file_key(path), pl['length'], frm)}.wav"
            if not loop.exists():
                run(["ffmpeg", "-y", "-v", "error", "-stream_loop", "-1", "-ss", f"{frm:.3f}", "-i", str(path), "-t",
                     f"{pl['length'] + 1:.3f}", "-c:a", "pcm_s16le", str(loop)])
            file, mu = str(loop), {**mu, "from": 0}
        music = {"file": file, "at": float(mu.get("at", 0)), "from": float(mu.get("from", 0)), "gain_db": float(mu.get("gain_db", 0)),
                 "fade_out": float(mu.get("fade_out", 2.0)), "fade_in": float(mu.get("fade_in", 0.5)), "duck": mu.get("duck", True)}
    if cues or music:
        import sound as snd
        snd.mix(mid, cues, out, music=music, film_dir=p.dir)
        mid.unlink(missing_ok=True)
    else:
        mid.replace(out)
    poster = out.with_suffix(".jpg")
    t_poster = min(pl["length"] * 0.3, 3.0)
    run(["ffmpeg", "-y", "-v", "error", "-ss", f"{t_poster:.2f}", "-i", str(out), "-frames:v", "1", "-q:v", "3", str(poster)])
    took = time.time() - t0
    log(f"  {fmt}: {out.name} {W}x{H}, {pl['length']:.2f} s, {decided['mode']} frame, "
        + ("NVENC on GPU 0" if nv else "libx264") + f", finished in {took:.1f} s"
        + (f", graded {cube.stem}" if cube else "") + (f", music {mu.get('track') or mu.get('src')}" if mu else "")
        + (f", {len(cues)} sounds" if cues else ""))
    return {"format": fmt, "file": str(out), "frame": decided, "seconds": round(took, 1)}


def render(p: Project, formats=None, draft=False, log=say) -> dict:
    e = p.edit()
    t0 = time.time()
    notes = []
    pl = plan(p, e, notes)
    for n in notes:
        log("  note: " + n)
    p.out.mkdir(parents=True, exist_ok=True)
    assembled = assemble(p, pl, draft, log)
    done = []
    for fmt in formats or e.get("formats") or ["16:9"]:
        if fmt not in FORMATS:
            raise SystemExit(f"unknown format {fmt}: one of {', '.join(FORMATS)}")
        out = p.out / (f"draft-{tag(fmt)}.mp4" if draft else f"video-{tag(fmt)}.mp4")
        done.append(finish(p, e, pl, assembled, fmt, out, draft, log))
    summary = {"length": pl["length"], "pieces": len(pl["pieces"]), "words": len(pl["words"]), "outputs": done,
               "seconds": round(time.time() - t0, 1), "draft": draft, "at": time.strftime("%Y-%m-%d %H:%M:%S")}
    (p.out / ("draft.json" if draft else "render.json")).write_text(json.dumps(summary, indent=1), encoding="utf-8")
    log(f"rendered {len(done)} format{'s' if len(done) > 1 else ''} in {summary['seconds']} s")
    return summary


# ---------------------------------------------------------------- check

def check(p: Project, sheet=True, log=say) -> dict:
    """Everything that can be known about the edit without the full render: its length and pieces, what was cut,
    the transcript as edited (out/edit.txt), and warnings. With sheet, a quick draft and a contact sheet of it."""
    e = p.edit()
    notes = []
    pl = plan(p, e, notes)
    warn = list(notes)
    total_src = 0.0
    lines = []
    for ci, c in enumerate(e["clips"]):
        if "multicam" in c:
            continue
        src = p.src(c["src"])
        if kind(src) != "video":
            continue
        words = p.words(src)
        kept = c.get("_kept") or []
        span = (float(c.get("out") or probe(src)["duration"]) - float(c.get("in") or 0))
        total_src += span
        if words:
            lines.append(f"== clips[{ci}] {src.name}: kept {sum(b - a for a, b in kept):.1f} of {span:.1f} s in {len(kept)} pieces")
            lines.append(words_text([w for w in words if w["end"] > float(c.get("in") or 0)], kept))
            low = [w for w in words if w["p"] < 0.4 and any(a <= (w["start"] + w["end"]) / 2 < b for a, b in kept)]
            if low:
                warn.append(f"clips[{ci}]: {len(low)} words whisper was unsure of are in the edit ("
                            + ", ".join(f"{w['id']} “{w['text']}”" for w in low[:8])
                            + "): listen, and correct a caption with captions.fix {\"w5\": \"right word\"}")
        short = [b - a for a, b in kept if b - a < 0.5]
        if len(short) > 3:
            warn.append(f"clips[{ci}]: {len(short)} kept pieces under 0.5 s: the edit will look jumpy (cut whole phrases, or a lower silence setting)")
    out_txt = p.out / "edit.txt"
    p.out.mkdir(parents=True, exist_ok=True)
    out_txt.write_text("\n".join(lines) + "\n", encoding="utf-8")
    wt = pl["word_times"]
    windows = []
    for kind_, items in (("broll", e.get("broll") or []), ("photos", e.get("photos") or []), ("titles", e.get("titles") or [])):
        for i, it in enumerate(items):
            at = parse_at(it.get("at", 0), wt, f"{kind_}[{i}]")
            dur = float(it.get("dur", 3 if kind_ != "titles" else 4))
            if at >= pl["length"]:
                warn.append(f"{kind_}[{i}] at {at:.2f} s is after the edit ends ({pl['length']:.2f} s)")
            windows.append((kind_, i, at, at + dur))
            if kind_ in ("broll", "photos") and it.get("src") and not str(it["src"]).startswith("stock:"):
                p.src(it["src"])
    cov = [(k, i, a, b) for k, i, a, b in windows if k in ("broll", "photos")]
    for k1, i1, a1, b1 in cov:
        for k2, i2, a2, b2 in cov:
            if (k1, i1) < (k2, i2) and a1 < b2 and a2 < b1:
                warn.append(f"{k1}[{i1}] and {k2}[{i2}] overlap ({max(a1, a2):.1f}-{min(b1, b2):.1f} s): one hides the other")
    if e.get("music"):
        mu = e["music"]
        tr = str(mu.get("track") or mu.get("src") or "")
        if tr and "." not in tr and not (LIB / "music" / tr / "track.ogg").exists():
            warn.append(f"music: no library track {tr!r} (library/music/MUSIC.md lists them)")
    for i, s in enumerate(e.get("sounds") or []):
        parse_at(s.get("at", 0), wt, f"sounds[{i}]")
    look = (e.get("grade") or {}).get("look")
    if look:
        find_look(look, p)
    cfg = graphics_config(p, e, pl, (e.get("formats") or ["16:9"])[0])
    groups = (cfg or {}).get("captions", {}) or {}
    fast = [g for g in groups.get("groups", []) if g["end"] - g["start"] < 0.35]
    if len(fast) > 2:
        warn.append(f"captions: {len(fast)} screens show for under 0.35 s (fast speech): try energy \"high\" (fewer words a screen)")
    removed = total_src - sum(pc["e"] - pc["s"] for pc in pl["pieces"] if not pc.get("still")) if total_src else 0
    rep = {"length": pl["length"], "pieces": len(pl["pieces"]), "cut_seconds": round(removed, 2), "words": len(pl["words"]),
           "caption_screens": len(groups.get("groups", [])), "fps": pl["fps"], "canvas": pl["canvas"], "warnings": warn}
    log(f"edit: {pl['length']:.2f} s from {len(pl['pieces'])} pieces ({removed:.1f} s cut), {len(pl['words'])} words, "
        f"{rep['caption_screens']} caption screens, {pl['canvas'][0]}x{pl['canvas'][1]} at {pl['fps']:g} fps")
    log(f"  the edited transcript (cut words as [-word-]): {out_txt}")
    for w in warn:
        log("  warning: " + w)
    if sheet:
        r = render(p, formats=e.get("formats"), draft=True, log=log)
        for o in r["outputs"]:
            s = contact_sheet(Path(o["file"]), p.out / f"check-{tag(o['format'])}.jpg", pl["length"])
            every = max(0.5, pl["length"] / 12)
            log(f"  contact sheet {o['format']}: {s} (a frame every {every:.2f} s, left to right from {every / 2:.2f} s)")
            rep.setdefault("sheets", []).append(str(s))
    (p.out / "check.json").write_text(json.dumps(rep, indent=1), encoding="utf-8")
    return rep


def contact_sheet(video: Path, out: Path, length: float, n: int = 12) -> Path:
    every = max(0.5, length / n)
    m = probe(video)
    tall = m["h"] > m["w"]
    cols = 6 if tall else 4
    rows = math.ceil(min(n, max(1, int(length / every))) / cols)
    run(["ffmpeg", "-y", "-v", "error", "-i", str(video), "-vf",
         f"fps=1/{every:.3f},scale={240 if tall else 400}:-2,tile={cols}x{rows}:padding=4:color=0x111111",
         "-frames:v", "1", "-q:v", "3", str(out)])
    return out


def stills(p: Project, times: list[float], fmt: str | None = None, log=say) -> list[Path]:
    e = p.edit()
    fmt = fmt or (e.get("formats") or ["16:9"])[0]
    f = p.out / f"video-{tag(fmt)}.mp4"
    if not f.exists():
        raise SystemExit(f"render first: {f.name} is not there")
    out = []
    for t in times:
        s = p.out / f"still-{tag(fmt)}-{t:06.2f}.png".replace(":", "")
        run(["ffmpeg", "-y", "-v", "error", "-ss", f"{t:.3f}", "-i", str(f), "-frames:v", "1", str(s)])
        out.append(s)
        log(str(s))
    return out


def stock_photos(query: str, n: int = 8) -> list[dict]:
    cat = json.loads((LIB / "assets/photos/catalog.json").read_text(encoding="utf-8"))
    q = [w for w in re.findall(r"\w+", query.lower()) if len(w) > 2]
    scored = []
    for ph in cat:
        text = " ".join([ph.get("subject", ""), " ".join(ph.get("tags", [])), ph.get("category", ""), ph.get("mood", "")]).lower()
        s = sum(2 if w in ph.get("subject", "").lower() else 1 for w in q if w in text)
        if s:
            scored.append((s, ph))
    scored.sort(key=lambda x: -x[0])
    return [ph for _, ph in scored[:n]]


# ---------------------------------------------------------------- the command

def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("dir", help="the video project's folder (holds edit.json)")
    ap.add_argument("cmd", choices=["new", "import", "transcribe", "words", "check", "render", "stills", "photos", "plan"])
    ap.add_argument("arg", nargs="?", help="import: a file or link; transcribe/words: a clip; stills: times; photos: words")
    ap.add_argument("--format", action="append", help="render or stills: only this format (16:9, 9:16, 1:1, 4:5)")
    ap.add_argument("--draft", action="store_true", help="render a quick quarter-size draft (out/draft-*.mp4)")
    ap.add_argument("--no-sheet", action="store_true", help="check: skip the draft render and contact sheet")
    ap.add_argument("--model", help="transcribe: the whisper model (default " + video_setup.model_name() + ")")
    ap.add_argument("--language", default="auto", help="transcribe: the spoken language (en, es, ...; default auto)")
    ap.add_argument("--cut", action="store_true", help="words: show the edit's cuts as [-word-]")
    a = ap.parse_args(argv)
    p = Project(a.dir)
    if a.cmd == "new":
        p.new()
        say(f"made {p.edit_file}")
    elif a.cmd == "import":
        if not a.arg:
            raise SystemExit("import what? a file path or a link")
        import_media(p, a.arg)
    elif a.cmd == "transcribe":
        e = p.edit() if p.edit_file.exists() else DEFAULT_EDIT
        srcs = [p.src(a.arg)] if a.arg else list(dict.fromkeys(
            p.src(c["src"]) for c in e["clips"] if "src" in c and kind(c["src"]) == "video"))
        if not srcs:
            srcs = [f for f in sorted(p.assets.glob("*")) if kind(f) == "video"]
        for s in srcs:
            transcribe(p, s, a.model, a.language)
    elif a.cmd == "words":
        e = p.edit() if p.edit_file.exists() else DEFAULT_EDIT
        srcs = [p.src(a.arg)] if a.arg else [p.src(c["src"]) for c in e["clips"] if "src" in c and kind(c["src"]) == "video"]
        for s in srcs:
            w = p.words(s)
            if w is None:
                say(f"{s.name}: no transcript (transcribe it first)")
                continue
            kept = None
            if a.cut:
                pl_notes = []
                plan(p, e, pl_notes)
                kept = next((c.get("_kept") for c in e["clips"] if c.get("src") and p.src(c["src"]) == s), None)
            say(f"== {s.name} ({len(w)} words; word? = whisper was unsure)")
            say(words_text(w, kept))
    elif a.cmd == "plan":
        pl = plan(p)
        say(json.dumps({k: pl[k] for k in ("length", "fps", "canvas", "notes")} | {"pieces": [
            {k: (Path(v).name if k in ("v", "a") and v else v) for k, v in pc.items()} for pc in pl["pieces"]]}, indent=1))
    elif a.cmd == "check":
        check(p, sheet=not a.no_sheet)
    elif a.cmd == "render":
        render(p, a.format, a.draft)
    elif a.cmd == "stills":
        stills(p, [float(x) for x in re.split(r"[,\s]+", a.arg or "") if x], (a.format or [None])[0])
    elif a.cmd == "photos":
        for ph in stock_photos(a.arg or ""):
            say(f"stock:{ph['id']:<5} {ph.get('orientation', ''):9} {ph.get('subject', '')}  [{', '.join(ph.get('tags', [])[:6])}]")
    return 0


if __name__ == "__main__":
    for _s in (sys.stdout, sys.stderr):
        try:
            _s.reconfigure(encoding="utf-8", errors="replace")
        except (AttributeError, ValueError):
            pass
    sys.exit(main())
