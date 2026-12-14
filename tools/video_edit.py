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
import threading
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
PEAK = 0.79                     # the true-peak limiter's ceiling (-2 dBFS); the AAC encode is measured after (sound.encode)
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

    def add_clip(self, f: Path) -> bool:
        """A new video joins the end of the edit's clips (as the app does with an upload). False if it was there."""
        e = json.loads(self.edit_file.read_text(encoding="utf-8")) if self.edit_file.exists() else json.loads(json.dumps(DEFAULT_EDIT))
        rel = f"assets/{f.name}"
        if any(c.get("src") == rel for c in e.get("clips") or []):
            return False
        e.setdefault("clips", []).append({"src": rel})
        self.edit_file.write_text(json.dumps(e, indent=1, ensure_ascii=False), encoding="utf-8")
        return True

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


class _QuietLog:
    """yt-dlp's own messages stay out of the log: its errors come back as one plain sentence (import_link)."""
    def debug(self, msg):
        pass

    info = warning = error = debug


BROWSER_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"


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
            "progress_hooks": [hook], "noprogress": True, "windowsfilenames": True, "logger": _QuietLog()}
    from urllib.parse import urlsplit
    info = path = None
    for attempt in (0, 1):
        try:
            with yt_dlp.YoutubeDL(opts) as y:
                info = y.extract_info(url, download=True)
                path = Path(y.prepare_filename(info))
            break
        except yt_dlp.utils.DownloadError as x:
            msg = re.sub(r"\x1b\[[0-9;]*m", "", str(x)).replace("ERROR: ", "").strip()
            refused = re.search(r"HTTP Error (401|403|429)|Forbidden|Too Many Requests", msg)
            if refused and attempt == 0:
                u = urlsplit(url)
                m = re.fullmatch(r"/wikipedia/commons/(?:transcoded/)?[0-9a-f]/[0-9a-f]{2}/([^/]+)(?:/.*)?", u.path)
                if u.netloc == "upload.wikimedia.org" and m:
                    # Wikimedia refuses tools fetching its files directly; the file's Commons page works
                    url = f"https://commons.wikimedia.org/wiki/File:{m.group(1)}"
                    log(f"  upload.wikimedia.org refused the file: trying its page, {url}")
                else:
                    # some hosts refuse a client that doesn't look like a browser
                    opts = {**opts, "http_headers": {"User-Agent": BROWSER_UA, "Referer": f"{u.scheme}://{u.netloc}/"}}
                    log("  the site refused the download: trying again as a browser")
                continue
            if refused:
                raise SystemExit(f"this site refused the download ({refused.group(0)}). Try the page the video is on rather "
                                 f"than the file's own link (on Wikimedia Commons, the File: page), or download it and upload it.")
            raise SystemExit(f"couldn't import {url}: {msg.splitlines()[-1][:300] if msg else 'yt-dlp failed'}")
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


ENV_HOP = 0.01


def envelope(p: Project, src: Path):
    """The source's loudness every 10 ms (dB), for putting cut edges in the quiet between words: cached in work/."""
    import numpy as np
    m = probe(src)
    if not m["audio"]:
        return None
    f = p.work / f"{src.stem}.env-{_hash(_file_key(src))}.npy"
    if f.exists():
        return np.load(f)
    lv = np.asarray(audio_levels(src, 0.0, m["duration"], ENV_HOP), dtype=np.float32)
    p.work.mkdir(parents=True, exist_ok=True)
    np.save(f.with_suffix(".part.npy"), lv)
    f.with_suffix(".part.npy").replace(f)
    return lv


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
        # in every 30 s window, not only the first: past it whisper follows its own tidy text and drops the fillers
        # again (a 10-minute interview kept 0 of the "um"s a re-listen heard)
        args += ["--prompt", VERBATIM, "--carry-initial-prompt"]
    t0 = time.time()
    log(f"transcribing {src.name} ({m['duration']:.0f} s) with whisper.cpp {model} on GPU {os.environ.get('JEVD_WHISPER_GPU', 0)}")
    r = subprocess.run(args, capture_output=True, text=True, encoding="utf-8", errors="replace", env=video_setup.gpu_env(),
                       cwd=str(cli.parent))
    if r.returncode or not jf.exists():
        raise SystemExit("whisper.cpp failed: " + (r.stderr or r.stdout)[-1500:])
    data = json.loads(jf.read_text(encoding="utf-8", errors="replace"))
    words = vc.words_from_whisper(data)
    words, notes = vc.clean_words(words, m["duration"], tail_silence(wav, m["duration"]))
    if any(vc._bare(w["text"]) in vc.FILLERS for w in words):
        words = retime_fillers(p, wav, words, args, cli, log)
    words = check_doubts(p, wav, words, args, cli, log)
    words = vc.trim_to_sound(words, quiet(p, src))         # whisper stretches words over the pause after them
    # speech it wrote nothing for: found on the sound, and heard on its own so the transcript can say what it is
    un = vc.unheard_gaps(words, envelope(p, src), ENV_HOP, 0.0, m["duration"])
    if un:
        for u, h in zip(un, whisper_windows(wav, [(u["start"] - 0.3, u["end"] + 0.3) for u in un], args, cli, p.work / "unheard")):
            u["heard"] = " ".join(w["text"] for w in h or [])
        log(f"  {len(un)} stretches of speech with no words written down (shown as [unheard speech?] in the transcript)")
    gpu_used = bool(re.search(r"using (CUDA|Metal|Vulkan)\w* backend|ggml_cuda_init: found", r.stderr))
    out = {"src": f"assets/{src.name}", "model": model, "language": data.get("result", {}).get("language", language),
           "duration": m["duration"], "seconds": round(time.time() - t0, 1), "gpu": gpu_used, "notes": notes, "words": words, "unheard": un}
    p.words_file(src).write_text(json.dumps(out, indent=1, ensure_ascii=False), encoding="utf-8")
    (p.tr / (src.stem + ".txt")).write_text(words_text(words), encoding="utf-8")
    unsure = [w for w in words if w["p"] < 0.4]
    log(f"  {len(words)} words in {out['seconds']} s ({'GPU' if gpu_used else 'CPU'}), language {out['language']}"
        + (f"; {len(unsure)} unsure (marked ? in the transcript)" if unsure else ""))
    for n in notes:
        log("  " + n)
    jf.unlink(missing_ok=True)
    return out


FILLER_WINDOW = 1.5     # seconds of sound either side of a filler when it is timed again on its own
DOUBT_CONTEXT = 2.5     # seconds either side of a doubtful stretch when it is heard again (with less, whisper hears
                        # only fragments: 4 s around "6,000 miles per second" came back as "miles.")


def whisper_windows(wav: Path, spans: list[tuple[float, float]], args: list, cli: Path, d: Path) -> list[list[dict] | None]:
    """Whisper on several short stretches of a 16 kHz wav in one run (the model loads once): the words of each, timed
    in the file, or None where it failed. args: the transcribe command; its -f and -of are replaced."""
    import wave
    d.mkdir(parents=True, exist_ok=True)
    files = []
    with wave.open(str(wav)) as src:
        rate, total = src.getframerate(), src.getnframes()
        for k, (a, b) in enumerate(spans):
            a, b = max(0.0, a), min(total / rate, b)
            src.setpos(int(a * rate))
            f = d / f"win{k:04d}.wav"
            with wave.open(str(f), "wb") as out:
                out.setnchannels(1)
                out.setsampwidth(src.getsampwidth())
                out.setframerate(rate)
                out.writeframes(src.readframes(max(1, int((b - a) * rate))))
            files.append((a, f))
    base = [x for j, x in enumerate(args) if not (x in ("-f", "-of") or (j and args[j - 1] in ("-f", "-of")))]
    r = subprocess.run(base + [x for _, f in files for x in ("-f", str(f))], capture_output=True, text=True,
                       encoding="utf-8", errors="replace", env=video_setup.gpu_env(), cwd=str(cli.parent))
    out = []
    for a, f in files:
        jf = f.with_name(f.name + ".json")
        words = None
        if not r.returncode and jf.exists():
            words = vc.words_from_whisper(json.loads(jf.read_text(encoding="utf-8", errors="replace")), offset=a)
        jf.unlink(missing_ok=True)
        f.unlink(missing_ok=True)
        out.append(words)
    return out


def retime_fillers(p: Project, wav: Path, words: list[dict], args: list, cli: Path, log=say) -> list[dict]:
    """Time each filler again on a few seconds of sound around it. Over a long file whisper's times for a short "um"
    drift late (0.4-0.6 s on a 10-minute interview: the cut fell in the silence after it and the "um" stayed); on a
    short window they land on the sound, and so do its neighbours' (matched by text). All windows go through one
    whisper run."""
    import difflib
    fill = [i for i, w in enumerate(words) if vc._bare(w["text"]) in vc.FILLERS]
    spans = [(max(0.0, words[i]["start"] - FILLER_WINDOW), words[i]["end"] + FILLER_WINDOW) for i in fill]
    heard = whisper_windows(wav, spans, args, cli, p.work / "fillers")
    out = [dict(w) for w in words]
    moved = []
    for i, (a, b), local in zip(fill, spans, heard):
        if not local:
            continue
        # the filler's neighbours drift with it: match the window's words to the transcript's by text, and take the
        # window's times for those well inside it (its first and last words may be cut off by the window's edges)
        near = list(range(max(0, i - 6), min(len(words), i + 7)))
        g = [vc._bare(words[j]["text"]) for j in near]
        h = [vc._bare(w["text"]) for w in local]
        for blk in difflib.SequenceMatcher(None, g, h, autojunk=False).get_matching_blocks():
            for k in range(blk.size):
                j, w = near[blk.a + k], local[blk.b + k]
                if w["start"] < a + 0.3 or w["end"] > b - 0.3:
                    continue
                if j == i:
                    moved.append(w["start"] - words[i]["start"])
                out[j] |= {"start": round(w["start"], 3), "end": round(max(w["end"], w["start"] + (0.08 if j == i else 0.04)), 3)}
    # keep the words in order: a word never starts before the one before it
    for j in range(1, len(out)):
        if out[j]["start"] < out[j - 1]["start"]:
            out[j]["start"] = out[j - 1]["start"]
            out[j]["end"] = max(out[j]["end"], out[j]["start"] + 0.02)
    if moved:
        log(f"  timed {len(moved)} of {len(fill)} fillers again on their own (moved {sum(abs(x) for x in moved) / len(moved):.2f} s on average)")
    return out


def check_doubts(p: Project, wav: Path, words: list[dict], args: list, cli: Path, log=say) -> list[dict]:
    """Hear each doubtful stretch (vc.doubtful_spans) again with DOUBT_CONTEXT s around it. Where the second hearing
    has the stretch's words, it was said; where it doesn't, the stretch's words get "doubt": {why, heard, span} (the
    words heard instead), shown in `words` and warned about by `check`, so nobody captions or quotes made-up words."""
    import difflib
    spans = vc.doubtful_spans(words)
    if not spans:
        return words
    wins = [(words[s["i"]]["start"] - DOUBT_CONTEXT, words[s["j"]]["end"] + DOUBT_CONTEXT) for s in spans]
    heard = whisper_windows(wav, wins, args, cli, p.work / "doubts")
    out = [dict(w) for w in words]
    kept = retimed = 0
    for s, (a, b), local in zip(spans, wins, heard):
        if local is None:
            continue
        mine = [x for x in vc.said_words(words[k]["text"] for k in range(s["i"], s["j"] + 1)) if x not in vc.FILLERS]
        # only what was heard over the stretch itself: the context is there for whisper to hear it well, and it
        # holds the very phrase an echo copies ("186,000 miles per second" before a made-up "6,000 miles per second")
        lo, hi = words[s["i"]]["start"] - 0.6, words[s["j"]]["end"] + 0.6
        again = vc.said_words(w["text"] for w in local if lo <= (w["start"] + w["end"]) / 2 <= hi)
        found = sum(blk.size for blk in difflib.SequenceMatcher(None, mine, again, autojunk=False).get_matching_blocks())
        if not mine or found >= 0.8 * len(mine):
            # heard the same again: it was said. Its times come from this hearing (a squeezed run, "Now you're not
            # going" in 0.04 s, is how a cut by its ids missed the sound and let it play)
            idx = list(range(max(0, s["i"] - 3), min(len(words), s["j"] + 4)))
            g = [vc._bare(words[k]["text"]) for k in idx]
            h = [vc._bare(w["text"]) for w in local]
            for blk in difflib.SequenceMatcher(None, g, h, autojunk=False).get_matching_blocks():
                for m in range(blk.size):
                    k, w = idx[blk.a + m], local[blk.b + m]
                    if s["i"] <= k <= s["j"] and a + 0.3 <= w["start"] and w["end"] <= b - 0.3:
                        out[k] |= {"start": round(w["start"], 3), "end": round(max(w["end"], w["start"] + 0.04), 3)}
            retimed += 1
            continue
        instead = " ".join(w["text"] for w in local if lo <= (w["start"] + w["end"]) / 2 <= hi)
        span = f"{words[s['i']]['id']}-{words[s['j']]['id']}"
        for k in range(s["i"], s["j"] + 1):
            out[k]["doubt"] = {"span": span, "why": s["why"], "heard": instead}
        kept += 1
    for j in range(1, len(out)):                            # in order, as retime_fillers keeps them
        if out[j]["start"] < out[j - 1]["start"]:
            out[j]["start"] = out[j - 1]["start"]
            out[j]["end"] = max(out[j]["end"], out[j]["start"] + 0.02)
    log(f"  {len(spans)} doubtful stretches heard again: "
        + (f"{kept} may not have been said (marked {{?...?}} in the transcript)" if kept else "none made up")
        + (f", {retimed} confirmed and timed again" if retimed else ""))
    return out


def unheard(p: Project, src: Path, words: list[dict]) -> list[dict]:
    """Speech-level sound between the transcript's words that whisper wrote nothing for (vc.unheard_gaps): as found
    when it was transcribed (with what a second hearing made of it), else measured now."""
    f = p.words_file(src)
    if f.exists():
        d = json.loads(f.read_text(encoding="utf-8"))
        if isinstance(d, dict) and "unheard" in d:
            return d["unheard"]
    env = envelope(p, src)
    if env is None or not words:
        return []
    return vc.unheard_gaps(words, env, ENV_HOP, 0.0, probe(src)["duration"])


HEAR_CONTEXT = ((2.5, 2.5), (5.0, 5.0), (8.0, 2.0), (2.0, 8.0))   # seconds before and after the stretch, a hearing each
HEAR_MIN = 8.0          # no hearing shorter than this: at a file's start, 2.5 s "around" 0-1.8 s was 4.3 s of sound, and
                        # three windows on V2's first line heard "", "*music*" and "Space is really big."
HEAR_DRIFT = 3.0        # seconds whisper's times may be off by (under music, "Space" came back 1-4 s late)
_NOT_SPEECH = re.compile(r"^\s*[\[\(*♪].*[\]\)*♪]\s*$")


def hear_windows(a: float, b: float, length: float) -> list[tuple[float, float]]:
    """The windows hear() listens to a stretch in: each context of HEAR_CONTEXT, at least HEAR_MIN long, moved inside
    the file where it would run off an end."""
    out = []
    for before, after in HEAR_CONTEXT:
        lo, hi = a - before, b + after
        short = HEAR_MIN - (hi - lo)
        if short > 0:
            lo, hi = lo - short / 2, hi + short / 2
        if lo < 0:
            lo, hi = 0.0, hi - lo
        if hi > length:
            lo, hi = max(0.0, lo - (hi - length)), length
        w = (round(lo, 1), round(hi, 1))
        if w not in out:
            out.append(w)
    return out


HEAR_LEN = 12.0         # s: every hearing of words in the transcript is this long, on a grid fixed in the file,
HEAR_STEP = 2.5         # so a word gets the same hearings whatever range is asked ("Six" was heard 3, 2 and 1 times
HEAR_ROOM = 1.5         # in 4 as the range narrowed); a word counts only in hearings with this much sound each side


def grid_windows(spans: list[tuple[float, float]], length: float) -> tuple[list[tuple[float, float]], list[list[int]]]:
    """The fixed-grid windows (HEAR_LEN long, every HEAR_STEP s, the last one ending at the file's end) that hear each
    span with HEAR_ROOM of sound on both sides (a file's start or end counts as room), and for each span which of
    the windows those are."""
    L = min(HEAR_LEN, length)
    starts = sorted({min(k * HEAR_STEP, max(0.0, length - L)) for k in range(int(max(0.0, length - L) // HEAR_STEP) + 2)})
    wins = [(round(s0, 3), round(s0 + L, 3)) for s0 in starts]
    used, cover = [], []
    for a, b in spans:
        mine = [j for j, (lo, hi) in enumerate(wins)
                if (lo <= a - HEAR_ROOM or lo <= 0.0) and (hi >= b + HEAR_ROOM or hi >= length)]
        cover.append(mine)
        used += [j for j in mine if j not in used]
    used.sort()
    index = {j: k for k, j in enumerate(used)}
    return [wins[j] for j in used], [[index[j] for j in c] for c in cover]


def looped(heard: list[dict]) -> bool:
    """Whisper repeating itself: the same 5 words three times, or the same 8 twice, in one hearing."""
    toks = [vc._bare(w["text"]) for w in heard if vc._bare(w["text"])]
    for n, times in ((5, 3), (8, 2)):
        seen = {}
        for i in range(len(toks) - n + 1):
            key = tuple(toks[i:i + n])
            last = seen.get(key)
            if last is not None and i - last[0] >= n:
                seen[key] = (i, last[1] + 1)
                if last[1] + 1 >= times:
                    return True
            elif last is None:
                seen[key] = (i, 1)
    return False


def hearings_agree(heard: list[list[str]]) -> bool:
    """Whether several hearings of one stretch say the same (said_words, so "6,000" and "six thousand" agree): all
    alike, or all but one boundary word of a longer stretch, and none empty unless all are."""
    import difflib
    if not heard:
        return False
    if any(not h for h in heard):
        return all(not h for h in heard)
    for x in heard[1:]:
        if x == heard[0]:
            continue
        sm = difflib.SequenceMatcher(None, heard[0], x, autojunk=False)
        diff = [op for op in sm.get_opcodes() if op[0] != "equal"]
        if len(diff) > 1 or len(heard[0]) < 4:
            return False
        tag, i1, i2, j1, j2 = diff[0]
        edge = (i1 == 0 and j1 == 0) or (i2 == len(heard[0]) and j2 == len(x))
        if not (edge and max(i2 - i1, j2 - j1) == 1):
            return False
    return True


def match_hearing(words: list[dict], stretch: list[int], heard: list[dict]) -> tuple[set, list[str]]:
    """One hearing against the transcript, by text, not time (whisper's times drift by seconds between hearings under
    music: "Space" at 0.1 s in one, 1.0 s in another). Returns the stretch's word indexes it heard, and the words it
    heard inside the stretch that the transcript doesn't have."""
    import difflib
    if not heard:
        return set(), []
    lo, hi = heard[0]["start"] - HEAR_DRIFT, heard[-1]["end"] + HEAR_DRIFT
    near = [i for i, w in enumerate(words) if w["end"] > lo and w["start"] < hi]
    # whole words, each as it is said: "6" and "Six" are one word, but a word never takes part of another ("6,000"
    # as "six thousand" took the "six" of "about six trillion", and "Six" went unheard)
    # ("light-year" and "light year" are the same two words: a hyphenated word counts as its parts)
    said = lambda t: " ".join(vc.said_words([t])) or vc._bare(t)      # noqa: E731

    def units(items, ids):
        u, own = [], []
        for i in ids:
            for part in re.split(r"[-\u2010\u2013]", items[i]["text"]):
                if said(part):
                    u.append(said(part))
                    own.append(i)
        return u, own
    g, g_own = units(words, near)
    h, h_own = units(heard, range(len(heard)))
    upairs = [(blk.a + k, blk.b + k) for blk in difflib.SequenceMatcher(None, g, h, autojunk=False).get_matching_blocks()
              for k in range(blk.size)]
    pairs = [(g_own[a], h_own[b]) for a, b in upairs]
    hit = {}
    for a, _ in upairs:
        hit[g_own[a]] = hit.get(g_own[a], 0) + 1
    got = {i for i in stretch if hit.get(i, 0) and hit[i] == g_own.count(i)}       # all of a word's parts heard
    first, last = min(stretch), max(stretch)
    before = max((j for i, j in pairs if i < first), default=-1)
    after = min((j for i, j in pairs if i > last), default=len(heard))
    inner = {j for i, j in pairs if first <= i <= last}
    extra = [heard[j]["text"] for j in range(before + 1, after) if j not in inner and not _NOT_SPEECH.match(heard[j]["text"])]
    return got, extra


def hear(p: Project, src: Path, what: str, log=say) -> dict:
    """Whisper on one stretch again, several times with different sound around it (grid_windows: HEAR_LEN s on a grid
    fixed in the file, a word counted only in hearings with HEAR_ROOM s each side of it, so its count doesn't depend
    on the range asked; hear_windows for an unheard stretch), looped hearings left out, each matched to the
    transcript by its words: which of the stretch's words every hearing has,
    which none has (whisper may have made them up), and what the hearings add. what: word ids ("w70-w85"), an unheard
    stretch ("u3") or seconds ("28.5-31"). For a line that sounds wrong or surprising before captioning, quoting or
    cutting it. When the hearings disagree the answer is "unclear": listen, don't cut on one hearing."""
    words = p.words(src) or []
    ids = None
    if re.fullmatch(r"\s*\d*\.?\d+\s*-\s*\d*\.?\d+\s*", what):
        a, b = vc.parse_ranges(what)[0]
    else:
        rs = vc.parse_word_ranges(what, words, unheard(p, src, words))
        a, b = min(r[0] for r in rs), max(r[1] for r in rs)
        if not re.search(r"\bu\d", what):
            ids = [i for i, w in enumerate(words) if any(x <= (w["start"] + w["end"]) / 2 <= y for x, y in rs)]
    stretch = ids if ids is not None else [i for i, w in enumerate(words) if a <= (w["start"] + w["end"]) / 2 <= b]
    cli, mfile = video_setup.whisper_cli(), video_setup.model_path()
    if not cli or not mfile.exists():
        raise SystemExit("whisper.cpp is not installed: python tools/video_setup.py --install")
    wav = p.work / f"{src.stem}.16k.wav"
    if not wav.exists():
        run(["ffmpeg", "-y", "-v", "error", "-i", str(src), "-vn", "-ac", "1", "-ar", "16000", "-c:a", "pcm_s16le", str(wav)])
    args = [str(cli), "-m", str(mfile), "-f", "-", "-ojf", "-of", "-", "-l", "auto", "--prompt", VERBATIM]
    length = probe(src)["duration"]
    if stretch:
        wins, cover = grid_windows([(words[i]["start"], words[i]["end"]) for i in stretch] + [(a, b)], length)
        whole = set(cover.pop())        # the hearings that have the whole stretch with room: for what they add
        cover = dict(zip(stretch, cover))
    else:
        wins = hear_windows(a, b, length)
    got = whisper_windows(wav, wins, args, cli, p.work / "hear")
    hearings, dropped = [], 0
    for k, ((lo, hi), g) in enumerate(zip(wins, got)):
        if g is None:
            continue
        if looped(g):
            dropped += 1                # whisper went round in a loop: not a hearing
            continue
        if stretch:
            heard, extra = match_hearing(words, stretch, g)
            heard = {i for i in heard if k in cover[i]}
            extra = extra if k in whole else []
        else:                       # nothing in the transcript here (an unheard stretch): the words heard in it
            heard, extra = set(), [w["text"] for w in g if a - 0.3 <= (w["start"] + w["end"]) / 2 <= b + 0.3
                                   and not _NOT_SPEECH.match(w["text"])]
        hearings.append({"k": k, "window": [lo, hi], "heard": sorted(heard), "extra": extra,
                         "text": " ".join(w["text"] for w in g)})
    if not hearings:
        raise SystemExit("whisper.cpp failed on that stretch" + (" (every hearing looped)" if dropped else ""))
    n = len(hearings)
    # each word out of the hearings that have it with room around it (a word near a window's edge is often lost)
    ks = {h["k"] for h in hearings}
    of = {i: len(ks & set(cover[i])) if stretch else n for i in stretch}
    count = {i: sum(i in h["heard"] for h in hearings) for i in stretch}
    every = [i for i in stretch if of[i] and count[i] == of[i]]
    never = [i for i in stretch if count[i] == 0]
    some = [i for i in stretch if 0 < count[i] < of[i]]
    extras = [vc.said_words(h["extra"]) for h in hearings if not stretch or h["k"] in whole]
    added = hearings_agree(extras) and any(extras)
    show = lambda ix: " ".join(f"{words[i]['text']}({words[i]['id']})" for i in ix)     # noqa: E731
    lines = [f"{a:.2f}-{b:.2f} s, heard {n} times with different sound around it "
             + (f"({HEAR_LEN:g} s each on a fixed grid; a word counts only in the hearings with {HEAR_ROOM:g} s of sound "
                f"each side of it, so any range asked gives it the same count):" if stretch else f"(at least {HEAR_MIN:g} s each):")]
    if dropped:
        lines.append(f"  {dropped} more hearing{'s' if dropped > 1 else ''} left out: whisper repeated itself in a loop")
    lines += [f"  {h['window'][0]:.1f}-{h['window'][1]:.1f} s: \"{h['text']}\"" for h in hearings]
    if stretch:
        lines.append(f"  the transcript here: {show(stretch)}")
    if every:
        lines.append(f"  heard every time: {show(every)}")
    if never:
        lines.append(f"  heard in none of its hearings: {show(never)} (whisper may have made {'it' if len(never) == 1 else 'them'} up)")
    if some:
        lines.append("  heard only sometimes: " + ", ".join(f"{words[i]['text']}({words[i]['id']}) {count[i]} of {of[i]}" for i in some))
    if any(extras):
        lines.append("  also heard here: " + "; ".join(f"\"{' '.join(h['extra'])}\"" if h["extra"] else "nothing" for h in hearings))
    unclear = bool(some) or (any(extras) and not added)
    if unclear:
        # a worker can't listen: say exactly what to do instead
        # hide only what the hearings didn't agree on: a word heard most of the time is said (one hid "Six" with
        # the rest, and the caption read "about ... trillion miles")
        doubt = [i for i in stretch if count[i] * 2 <= of[i]]
        ids = ", ".join(_id_runs([words[i]["id"] for i in doubt])) if doubt else ""
        said = " ".join(words[i]["text"] for i in stretch)
        verdict = ("UNCLEAR: the hearings disagree, so nobody can tell from here what is said. Don't cut it (a short "
                   "window can miss a word someone really says): keep its sound in the edit. "
                   + (f"Keep the captions of the words heard most of the time; leave out only the ones heard half the "
                      f"time or less, with \"captions\": {{\"hide\": \"{ids}\"}} (hide nothing more). "
                      if ids else "Every word here was heard most of the time: keep its captions. ")
                   + "Don't quote it, title it or build on it. Ask the person in your reply, naming the time: "
                   f"\"At {a:.1f} s the transcript says “{said or '…'}” but it's hard to make out: what is said there?\"")
    elif never and not every:
        ids = ", ".join(_id_runs([words[i]["id"] for i in never]))
        verdict = ("not heard: none of the hearings has these words, so whisper may have made them up. Cut them "
                   f"(\"cut\": [\"{ids}\"]) if nothing is said there; if you keep the sound, leave them out of the captions "
                   f"(\"captions\": {{\"hide\": \"{ids}\"}}) and ask the person what is said at {a:.1f} s")
    elif never:
        ids = ", ".join(_id_runs([words[i]["id"] for i in never]))
        verdict = ("partly heard: the words heard in none of their hearings may be made up. Keep the sound and the "
                   f"captions of the rest; leave out only these with \"captions\": {{\"hide\": \"{ids}\"}} (hide nothing "
                   "more), don't quote them, and ask the person in your reply what is said at "
                   f"{words[never[0]]['start']:.1f} s (“{' '.join(words[i]['text'] for i in never)}”)")
    elif stretch:
        verdict = "heard as the transcript has it, every time" + (f", plus \"{' '.join(hearings[0]['extra'])}\"" if added else "")
    else:
        verdict = (f"heard alike every time: \"{' '.join(hearings[0]['extra'])}\"" if added else "nothing heard, every time")
    lines.append("  -> " + verdict)
    log("\n".join(lines))
    hide = (_id_runs([words[i]["id"] for i in stretch if count[i] * 2 <= of[i]]) if unclear
            else _id_runs([words[i]["id"] for i in never]))
    return {"start": a, "end": b, "verdict": verdict.split(":")[0].split(",")[0], "unclear": unclear, "hide": hide,
            "counts": {words[i]["id"]: [count[i], of[i]] for i in stretch}, "dropped": dropped,
            "every": [words[i]["id"] for i in every], "never": [words[i]["id"] for i in never],
            "some": {words[i]["id"]: count[i] for i in some}, "hearings": hearings}


def _id_runs(ids: list[str]) -> list[str]:
    """["w77", "w78", "w79", "w81"] -> ["w77-w79", "w81"]"""
    out, run = [], []
    for i in ids:
        if run and int(i[1:]) == int(run[-1][1:]) + 1:
            run.append(i)
        else:
            if run:
                out.append(run[0] if len(run) == 1 else f"{run[0]}-{run[-1]}")
            run = [i]
    if run:
        out.append(run[0] if len(run) == 1 else f"{run[0]}-{run[-1]}")
    return out


def words_text(words, kept=None, width=100, unheard=()) -> str:
    """The transcript to read and cut by: lines broken at pauses, each word with its id, unsure words with ?, pauses
    over 0.5 s shown, words whisper may have made up as {?...?} with what it heard there the second time, speech it
    wrote nothing for as [unheard speech? (u3)], and with kept (the edit's pieces) the cut words struck through as
    [-word-]."""
    lines, cur, last_end = [], [], None
    items = sorted([*words, *({**u, "unheard": True} for u in unheard)], key=lambda w: w["start"])
    for k, w in enumerate(items):
        if w.get("unheard"):
            heard = f": \"{w['heard']}\"" if w.get("heard") else ""
            token = f"[unheard speech? {w['end'] - w['start']:.1f}s ({w['id']}){heard}]"
            if kept is not None and not any(a < (w["start"] + w["end"]) / 2 < b for a, b in kept):
                token = f"[-{token}-]"
            if not cur:
                cur.append(f"{w['start']:7.2f}s")
            cur.append(token)
            continue
        gap = w["start"] - last_end if last_end is not None else 0
        if cur and (gap >= 0.5 or sum(len(x) + 1 for x in cur) > width or vc.SENTENCE_END.search(words_prev(cur))):
            lines.append(" ".join(cur))
            cur = []
        if not cur:
            cur.append(f"{w['start']:7.2f}s")
        if gap >= 0.5:
            cur.append(f"[pause {gap:.1f}s]")
        token = f"{w['text']}{'?' if w.get('p', 1) < 0.4 else ''}({w['id']})"
        d = w.get("doubt")
        if d:
            prev = next((x for x in reversed(items[:k]) if not x.get("unheard")), None)
            nxt = next((x for x in items[k + 1:] if not x.get("unheard")), None)
            if not (prev and (prev.get("doubt") or {}).get("span") == d["span"]):
                token = "{?" + token
            if not (nxt and (nxt.get("doubt") or {}).get("span") == d["span"]):
                token += f"?}} (heard again as: \"{d['heard'] or '(nothing)'}\")"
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
        un = unheard(p, src, words) if words and re.search(r"\bu\d", json.dumps(c.get("cut") or "")) else []
        try:
            kept = vc.compile_cuts(words, start, end, remove=c.get("remove"), remove_words=c.get("cut"), unheard=un,
                                   fillers=c.get("fillers", e.get("fillers")) if words else False,
                                   repeats=c.get("repeats", e.get("repeats", True)) if words else False,
                                   silence=sil if m["audio"] else None, keep=c.get("keep"),
                                   quiet=quiet(p, src) if sil and m["audio"] else None)
        except ValueError as x:
            raise SystemExit(f"clips[{ci}] ({src.name}): {x}")
        if words and m["audio"] and c.get("snap", e.get("snap", True)) and not c.get("keep"):
            kept = vc.snap_edges(kept, words, envelope(p, src), ENV_HOP, start, end)
        if not kept:
            raise SystemExit(f"clips[{ci}] ({src.name}): the cuts leave nothing")
        zoom = float(c.get("jumpcut_zoom", e.get("jumpcut_zoom") or 1.0) or 1.0)
        prefix = "" if ci == 0 else f"{src.stem}:"
        for i, (a, b) in enumerate(kept):
            # a jump cut (two pieces of one take) alternates between the wide and a punch-in, so it reads as a new angle
            z = zoom if (zoom > 1.001 and i % 2 == 1) else 1.0
            pieces.append({"v": str(src), "a": str(src) if m["audio"] else None, "s": a, "e": b, "zoom": z, "out": pos, "clip": ci})
            pos += b - a
        try:
            hide = vc.word_ids((e.get("captions") or {}).get("hide"), words, prefix)
        except ValueError as x:
            raise SystemExit(f"captions.hide ({src.name}): {x}")
        for w in vc.remap_words(words, kept, base=pos - sum(b - a for a, b in kept)):
            w = dict(w)
            w["ref"] = prefix + w["id"]
            if w["id"] in hide:
                w["hide"] = True        # heard in the edit, never captioned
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


AUDIO_PREROLL = 10.0    # seconds: the sound is seeked this much early, then trimmed (see cut_piece)


def cut_piece(pc: dict, i: int, n: int, canvas, fps, out: Path, draft=False, from_start=False):
    """One kept piece -> a .mov at the canvas size and frame rate, PCM sound with 30 ms ramps at its joins.

    The sound is never input-seeked to the exact time: on some sources (AV1 + Opus webm, as on Wikimedia Commons)
    FFmpeg's input seek lands the sound late and short (8.6 s back for a 12.5 s request), so the piece drifts. It is
    seeked AUDIO_PREROLL s early and trimmed to the sample with atrim, which lines up within a millisecond. A seek to
    0 is no seek at all: on the same files `-ss 0` alone lost a second of sound. A piece that still comes out short is
    cut again with its sound decoded from the file's start (slower, always right)."""
    W, H = canvas
    dur = pc["e"] - pc["s"]
    vs = pc.get("vs", 0.0)
    args = ["ffmpeg", "-y", "-v", "error", "-nostdin"]
    if pc.get("still"):
        args += ["-loop", "1", "-framerate", f"{fps:g}", "-t", vc.frame_time(dur, fps), "-i", pc["v"]]
    else:
        args += ["-ss", vc.frame_time(pc["s"] + vs, fps), "-t", vc.frame_time(dur, fps), "-i", pc["v"]]
    pre = 0.0
    if pc.get("a"):
        a_from = 0.0 if from_start else max(0.0, pc["s"] - AUDIO_PREROLL)
        pre = pc["s"] - a_from
        args += (["-ss", f"{a_from:.6f}"] if a_from > 0 else []) + ["-t", f"{dur + pre + 1.0:.6f}", "-i", pc["a"]]
    else:
        args += ["-f", "lavfi", "-t", vc.frame_time(dur, fps), "-i", "anullsrc=r=48000:cl=stereo"]
    z = pc.get("zoom", 1.0)
    m = {} if pc.get("still") else probe(Path(pc["v"]))
    if m.get("w") and abs(m["w"] / m["h"] - W / H) * max(W, H) < 1.0:
        vf = f"[0:v]setsar=1,scale={W}:{H}"           # the same shape fills the canvas: no blurred copy behind it
    else:
        # another shape sits on a blurred, filled copy of itself
        vf = (f"[0:v]setsar=1,split=2[f][b];[b]scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H},boxblur=30:2,"
              f"eq=brightness=-0.06[bg];[f]scale={W}:{H}:force_original_aspect_ratio=decrease[fg];[bg][fg]overlay=(W-w)/2:(H-h)/2")
    if z > 1.001:
        zw, zh = int(W * z) // 2 * 2, int(H * z) // 2 * 2
        vf += f",scale={zw}:{zh},crop={W}:{H}:(iw-{W})/2:(ih-{H})*0.42"   # a punch-in keeps the face's height (a bit above centre)
    vf += f",fps={fps:g},format=yuv420p[v]"
    fade = vc.splice_fades(dur, fade_in=i > 0, fade_out=i < n - 1)
    # pad at most one frame of silence: sound that comes back shorter than that is an error (check_piece), not hidden
    af = ("[1:a]" + (f"atrim=start={pre:.6f},asetpts=PTS-STARTPTS," if pre > 0 else "")
          + "aresample=48000,aformat=sample_fmts=s16:channel_layouts=stereo" + (f",{fade}" if fade else "")
          + f",apad=pad_dur={1.0 / fps:.6f},atrim=0:{dur:.6f}[a]")
    args += ["-filter_complex", vf + ";" + af, "-map", "[v]", "-map", "[a]", "-t", vc.frame_time(dur, fps),
             *x264("draft" if draft else "work"), "-g", str(int(round(fps))), "-fps_mode", "cfr",
             "-c:a", "pcm_s16le", str(out)]
    run(args)
    try:
        check_piece(out, dur, fps, pc)
    except SystemExit:
        if from_start or not pc.get("a"):
            raise
        cut_piece(pc, i, n, canvas, fps, out, draft, from_start=True)


def check_piece(f: Path, dur: float, fps: float, pc: dict | None = None):
    """A cut piece's sound and picture must each last the piece's length, to a frame: a shorter one means the source
    didn't decode where it was asked to, and every piece after it would drift."""
    r = run(["ffprobe", "-v", "error", "-count_packets", "-show_entries", "stream=codec_type,duration,nb_read_packets",
             "-of", "json", str(f)])
    got = {s["codec_type"]: s for s in json.loads(r.stdout)["streams"]}
    v = int(got.get("video", {}).get("nb_read_packets") or 0) / fps
    a = float(got.get("audio", {}).get("duration") or 0)
    frame = 1.0 / fps
    if abs(v - a) > frame + 1e-3 or abs(a - dur) > frame + 1e-3:
        where = f" ({Path(pc['v']).name} {pc['s']:.3f}-{pc['e']:.3f} s)" if pc else ""
        f.unlink(missing_ok=True)
        raise SystemExit(f"a cut piece{where} came out with {v:.3f} s of picture and {a:.3f} s of sound for {dur:.3f} s: "
                         "the source does not decode cleanly there (try re-importing it, or cut a little later)")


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
                    canvas, fps, i > 0, i < len(pieces) - 1, draft, "v3")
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

FACE_STEP = 0.125     # seconds between the frames faces are looked for in (and mouths compared across)


def faces_in(video: Path, step: float = FACE_STEP) -> list[list[dict]]:
    """Every face in a frame every `step` s, on a small copy: [{x, y, w, h, m}] per frame (fractions of the frame;
    m = how much the lower face changed since the frame before, less how much the upper face did, so talking counts
    and moving the head doesn't; d = how much the whole face changed, grey levels: about 0 for a face in a photo or a
    card, 5 or more for someone on camera). OpenCV 4's Haar cascades (frontal, then profile), or on OpenCV 5 the YuNet model
    (tools/video_setup.py fetches it)."""
    import cv2
    import numpy as np
    m = probe(video)
    w = 320 if hasattr(cv2, "CascadeClassifier") else 640
    h = int(round(m["h"] * w / m["w"] / 2) * 2)
    r = subprocess.run(["ffmpeg", "-v", "error", "-i", str(video), "-vf", f"fps={1 / step:g},scale={w}:{h}",
                        "-pix_fmt", "bgr24", "-f", "rawvideo", "-"], capture_output=True)
    frames = np.frombuffer(r.stdout, np.uint8)
    n = len(frames) // (w * h * 3)
    frames = frames[: n * w * h * 3].reshape(n, h, w, 3)
    if hasattr(cv2, "CascadeClassifier"):
        front = cv2.CascadeClassifier(cv2.data.haarcascades + "haarcascade_frontalface_default.xml")
        side = cv2.CascadeClassifier(cv2.data.haarcascades + "haarcascade_profileface.xml")

        def find(img):
            g = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
            f = front.detectMultiScale(g, 1.15, 5, minSize=(w // 24, w // 24))
            return list(f) if len(f) else list(side.detectMultiScale(g, 1.15, 5, minSize=(w // 24, w // 24)))
    else:
        model = video_setup.yunet_path()
        if not model.exists():
            video_setup.install_face_model(say)
        det = cv2.FaceDetectorYN.create(str(model), "", (w, h), 0.7, 0.3, 50)

        def find(img):
            _, f = det.detect(img)
            return [] if f is None else [tuple(x[:4]) for x in f]

    def patch(g, x, y, fw, fh, top):
        y0, y1 = (y + fh * 0.15, y + fh * 0.45) if top else (y + fh * 0.6, y + fh * 1.0)
        x0, x1 = x + fw * 0.2, x + fw * 0.8
        return g[max(0, int(y0)):max(1, int(y1)), max(0, int(x0)):max(1, int(x1))].astype(np.float32)
    out, prev = [], None
    for f in frames:
        g = cv2.cvtColor(f, cv2.COLOR_BGR2GRAY)
        found = []
        for x, y, fw, fh in find(f):
            mv, dv = 0.0, None
            if prev is not None:
                box = (slice(max(0, int(y)), max(1, int(y + fh))), slice(max(0, int(x)), max(1, int(x + fw))))
                dv = float(np.abs(g[box].astype(np.float32) - prev[box]).mean())
                lo, lo0 = patch(g, x, y, fw, fh, False), patch(prev, x, y, fw, fh, False)
                hi, hi0 = patch(g, x, y, fw, fh, True), patch(prev, x, y, fw, fh, True)
                if lo.size and lo.shape == lo0.shape and hi.size and hi.shape == hi0.shape:
                    mv = float(np.abs(lo - lo0).mean() - 0.7 * np.abs(hi - hi0).mean())
            found.append({"x": float((x + fw / 2) / w), "y": float((y + fh / 2) / h), "w": float(fw / w), "h": float(fh / h), "m": mv, "d": dv})
        out.append(found)
        prev = g
    return out


SCREEN_STEP = 1.0       # seconds of footage per answer to "is someone on camera" (faces_on_screen)
SCREEN_LOOK = 0.5       # seconds between the frames looked at for it
FACE_MIN = 0.08         # a face this tall (of the frame) or more is someone on camera, not a face in a crowd
FACE_LIVE = 1.0         # a face that changes less than this (grey levels) between looks is a picture of one: V3's Carl
                        # Sagan quote card measured 0.0-0.3, the speaker 5-18


def faces_on_screen(p: Project, src: Path) -> list[float]:
    """For each SCREEN_STEP s of a source clip, the height of the biggest live face in it (0 for none, or only a face
    in a photo), cached in work/:
    where the footage is a talking head, and where it is already a picture (animation, slides, b-roll, a quote card)."""
    cache = p.work / f"screen-{_hash(_file_key(src), SCREEN_STEP)}.json"
    if cache.exists():
        return json.loads(cache.read_text())
    looks = faces_in(src, SCREEN_LOOK)
    per = max(1, round(SCREEN_STEP / SCREEN_LOOK))
    live = [max((f["h"] for f in fr if f["d"] is None or f["d"] >= FACE_LIVE), default=0.0) for fr in looks]
    # every look in the second: a cut or a fade in it (a card fading in over the speaker) makes it not a talking head
    out = [round(min(live[k:k + per]), 3) for k in range(0, len(live), per)]
    p.work.mkdir(parents=True, exist_ok=True)
    cache.write_text(json.dumps(out))
    return out


def on_camera(p: Project, pl: dict, t: float, screens: dict) -> bool | None:
    """Whether someone is on camera at edit time t (a face FACE_MIN tall or more), None where it can't be told.
    screens: faces_on_screen per source, filled as needed."""
    for pc in pl["pieces"]:
        if pc["out"] <= t < pc["out"] + pc["e"] - pc["s"]:
            if pc.get("still"):
                return False
            src = Path(pc["v"])
            if src not in screens:
                screens[src] = faces_on_screen(p, src)
            k = int((pc["s"] + pc.get("vs", 0.0) + t - pc["out"]) / SCREEN_STEP)
            return screens[src][k] >= FACE_MIN if 0 <= k < len(screens[src]) else None
    return None


def face_track(p: Project, assembled: Path, log=say) -> list[tuple[float, float | None, tuple | None]]:
    """The face to follow over the edit, [(t, x, box)] (cached): with two or more people in frame, the one talking."""
    cache = p.work / f"faces2-{assembled.stem}.json"
    if cache.exists():
        return [(t, x, tuple(b) if b else None) for t, x, b in json.loads(cache.read_text())]
    t0 = time.time()
    samples = faces_in(assembled)
    track = vc.speaker_track(samples, FACE_STEP)
    cache.write_text(json.dumps(track))
    two = sum(len(s) > 1 for s in samples)
    log(f"  found faces in {sum(x is not None for _, x, _ in track)} of {len(track)} frames"
        + (f", two or more in {two} (following whoever talks)" if two else "") + f" ({time.time() - t0:.1f} s)")
    return track


def frame_for(p: Project, pl: dict, fmt: str, e: dict, assembled: Path, size=None, log=say) -> tuple[str, dict]:
    """The filter that turns the edit's canvas into this format (at `size`, default the format's own), and what it
    decided (mode, keyframes)."""
    W, H = size or FORMATS[fmt]
    cw, ch = probe(assembled)["w"], probe(assembled)["h"]
    want = (e.get("crop") or {}).get(fmt)
    src_ar, out_ar = cw / ch, W / H
    if abs(src_ar - out_ar) / out_ar < 0.03:
        return f"scale={W}:{H}:flags=lanczos,setsar=1", {"mode": "scale", "src": [cw, ch]}
    if want is None:
        # cropping a tall picture into a wide frame loses too much: fit it on a blurred copy instead
        want = "fit" if src_ar < out_ar * 0.75 else "smart"
    if want == "fit":
        return (f"split=2[f0][b0];[b0]scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H},boxblur=40:2,eq=brightness=-0.08[bg0];"
                f"[f0]scale={W}:{H}:force_original_aspect_ratio=decrease[fg0];[bg0][fg0]overlay=(W-w)/2:(H-h)/2,setsar=1"), {"mode": "fit", "src": [cw, ch]}
    if src_ar > out_ar:                 # crop the sides
        crop_w = int(ch * out_ar) // 2 * 2
        if isinstance(want, (int, float)):
            x = (cw - crop_w) * float(want)
            keys = [(0.0, round(x, 2))]
        elif want == "center":
            keys = [(0.0, (cw - crop_w) / 2)]
        else:
            centres = [(t, x) for t, x, _ in face_track(p, assembled, log)]
            cuts = {round(pc["out"], 3) for pc in pl["pieces"]} - {0.0}
            # a change of speaker far across the frame is a cut to them, not a pan
            known = [(t, x) for t, x in centres if x is not None]
            cuts |= {t for (_, x0), (t, x1) in zip(known, known[1:]) if abs(x1 - x0) > 0.2}
            cuts = sorted(cuts)
            keys = vc.crop_path(centres, pl["length"], cw, crop_w, cuts)
        expr = vc.piecewise_expr(keys)
        return (f"crop={crop_w}:{ch}:'{expr}':0,scale={W}:{H}:flags=lanczos,setsar=1",
                {"mode": "smart" if want == "smart" else str(want), "keys": keys, "src": [cw, ch], "crop_w": crop_w})
    crop_h = int(cw / out_ar) // 2 * 2       # crop top and bottom: keep the upper middle (heads)
    y = (ch - crop_h) * (float(want) if isinstance(want, (int, float)) else 0.35)
    return (f"crop={cw}:{crop_h}:0:{y:.0f},scale={W}:{H}:flags=lanczos,setsar=1",
            {"mode": "crop-height", "src": [cw, ch], "y": round(y), "crop_h": crop_h})


def to_frame(decided: dict, W: int, H: int, t: float, x: float, y: float) -> tuple[float, float]:
    """A point of the edit's canvas (fractions) at time t -> px in a format's frame (W x H), as frame_for framed it."""
    cw, ch = decided["src"]
    mode = decided["mode"]
    if mode == "scale":
        return x * W, y * H
    if mode == "fit":
        k = min(W / cw, H / ch)
        return (W - cw * k) / 2 + x * cw * k, (H - ch * k) / 2 + y * ch * k
    if mode == "crop-height":
        return x * W, (y * ch - decided["y"]) * H / decided["crop_h"]
    keys = decided["keys"]                      # the sides cropped, the crop's left edge moving over time
    left = keys[0][1]
    for (t0, x0), (t1, x1) in zip(keys, keys[1:]):
        if t0 <= t:
            left = x1 if t >= t1 else x0 + (x1 - x0) * (t - t0) / max(1e-6, t1 - t0)
    return (x * cw - left) * W / decided["crop_w"], y * H


def face_box(track, decided: dict, W: int, H: int, start: float, end: float) -> list[float] | None:
    """The followed face's box in a format's frame (px) over [start, end]: all of it, so a title placed clear of it
    stays clear for its whole time."""
    boxes = []
    for t, x, b in track or []:
        if b and start - 0.25 <= t <= end:
            (x0, y0), (x1, y1) = to_frame(decided, W, H, t, b[0], b[1]), to_frame(decided, W, H, t, b[2], b[3])
            if x1 > 0 and x0 < W:
                boxes.append((max(0, x0), max(0, y0), min(W, x1), min(H, y1)))
    if not boxes:
        return None
    # a little wider than the detector's box: hair, the chin and some air
    x0, y0, x1, y1 = min(b[0] for b in boxes), min(b[1] for b in boxes), max(b[2] for b in boxes), max(b[3] for b in boxes)
    pw, ph = (x1 - x0) * 0.15, (y1 - y0) * 0.25
    return [round(max(0, x0 - pw)), round(max(0, y0 - ph)), round(min(W, x1 + pw)), round(min(H, y1 + ph * 0.6))]


# ---------------------------------------------------------------- the graphics layer

TITLE_SPAN = 4.0        # seconds of a title's time its face box covers (most titles show for 2-5 s)


def graphics_config(p: Project, e: dict, pl: dict, fmt: str, scale: float = 1.0, faces=None) -> dict | None:
    """The graphics page's config for a format. faces: (track, decided) from face_track and frame_for, to keep titles
    off the speaker's face; without it titles go where their piece puts them."""
    W, H = FORMATS[fmt]
    wt = pl["word_times"]
    cap = e.get("captions")
    cfg = {"w": int(W * scale) // 2 * 2, "h": int(H * scale) // 2 * 2, "fps": pl["fps"], "duration": pl["length"],
           "scheme": e.get("scheme") or "", "fonts": e.get("fonts") or "", "accent": e.get("accent") or "",
           "titles": [], "photos": [], "captions": None}
    shown = [w for w in pl["words"] if not w.get("hide")]
    if cap and cap.get("style") != "none" and shown:
        groups = vc.caption_groups(shown, cap.get("energy") or {"pop": "high", "highlight": "high", "editorial": "calm"}.get(cap.get("style"), "conversational"),
                                   max_chars=cap.get("max_chars") or (24 if H > W * 1.2 and cap.get("style") in ("pop", "highlight") else None))
        cfg["captions"] = {"style": cap.get("style", "karaoke"), "size": float(cap.get("size", 1)), "place": cap.get("place", "auto"),
                           "emphasis": list(cap.get("emphasis") or []), "groups": groups}
        # text already in the footage (burned-in names, a station's bar): captions keep above it meanwhile
        cfg["clear"] = []
        for i, c in enumerate(cap.get("clear") or []):
            a = parse_at(c.get("from", 0), wt, f"captions.clear[{i}].from")
            b = parse_at(c["to"], wt, f"captions.clear[{i}].to") if c.get("to") not in (None, "") else pl["length"]
            above = float(c.get("above", 0.8))
            if not 0.2 <= above <= 1.0:
                raise SystemExit(f"captions.clear[{i}].above: {above} (a fraction of the height, where the text starts: 0.8 = 80% down)")
            cfg["clear"].append({"from": a, "to": b, "top": round(above * cfg["h"])})
    for i, t in enumerate(e.get("titles") or []):
        piece = str(t.get("piece") or "")
        if not (LIB / "motion/pieces" / piece / "piece.js").exists():
            raise SystemExit(f"titles[{i}]: no motion piece {piece!r} (library/motion/PIECES.md lists them)")
        at = parse_at(t.get("at", 0.3), wt, f"titles[{i}]")
        entry = {"piece": piece, "at": at, "knobs": t.get("knobs") or {}}
        if faces and t.get("over_face") is not True:
            box = face_box(faces[0], faces[1], cfg["w"], cfg["h"], at, min(pl["length"], at + TITLE_SPAN))
            if box:
                entry["avoid"] = box
        cfg["titles"].append(entry)
    for i, ph in enumerate(e.get("photos") or []):
        src = str(ph.get("src") or "")
        if src.startswith("stock:"):
            sid = src[6:]
            src = f"https://picsum.photos/id/{sid}/{cfg['w']}/{cfg['h']}"
        else:
            p.src(src)
            src = "assets/" + Path(src).name if not src.startswith("assets/") else src
        at = parse_at(ph.get("at", 0), wt, f"photos[{i}]")
        # checked here; drawn by ffmpeg in finish() (photo_layers), not by the browser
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


GFX_FLAGS = ("--disable-gpu-vsync", "--disable-frame-rate-limit")   # a capture needn't wait for a 60 Hz frame
GFX_RUN = 48            # frames a browser takes from the shared queue at a time
BROWSERS = max(1, min(3, int(os.environ.get("JEVD_VIDEO_BROWSERS", 3))))


FRAME_LIMIT = 20.0      # s one frame may take before its browser is taken for hung and started again


async def _shoot_runs(pw, film, take, fps, buf, ready, log=say):
    """One browser: takes runs of frames from the queue until it is empty. A browser that hangs on a frame (seen once
    in a few dozen renders, drawing one format while the other was encoding) is closed and a new one opened; the
    frame is tried once more."""
    import render_motion as rm

    async def start():
        b, pg, m, errors = await rm.open_film(pw, film, 1.0, GFX_FLAGS)
        cdp = await pg.context.new_cdp_session(pg)
        await cdp.send("Emulation.setDefaultBackgroundColorOverride", {"color": {"r": 0, "g": 0, "b": 0, "a": 0}})
        box = await (await pg.query_selector(".film-stage")).bounding_box()
        return b, pg, cdp, {**box, "scale": 1}, errors
    b, pg, cdp, clip, errors = await start()
    shot = restarts = 0
    while (frames := take()) is not None:
        last_sig, last = None, None
        for i in frames:
            async def one():
                await rm.seek(pg, i / fps)
                sig = await pg.evaluate(SIG)
                if sig != last_sig or last is None:
                    r = await cdp.send("Page.captureScreenshot", {"format": "png", "clip": clip, "captureBeyondViewport": False,
                                                                   "optimizeForSpeed": True})
                    return sig, r["data"], True
                return sig, last, False
            for attempt in (0, 1):
                try:
                    sig, data, new = await asyncio.wait_for(one(), FRAME_LIMIT)
                    break
                except asyncio.TimeoutError:
                    if attempt:
                        raise SystemExit(f"the graphics browser hung twice on frame {i}")
                    restarts += 1
                    log(f"  a graphics browser hung on frame {i}: starting a new one")
                    try:
                        await asyncio.wait_for(b.close(), 10)
                    except Exception:  # noqa: BLE001 - it is being replaced either way
                        pass
                    b, pg, cdp, clip, more = await start()
                    errors += more
                    last_sig, last = None, None
            last, last_sig = data, sig
            shot += new
            buf[i] = last
            ready.set()
    await b.close()
    return errors, shot


async def _render_graphics(page: Path, out: Path, n: int, fps: float, workers: int, log=say):
    """The graphics page -> a see-through video (PNG frames in a .mov). The browsers take runs of GFX_RUN frames from
    one queue, in order, so none sits idle while another has a busy stretch; within a run, a frame whose page didn't
    change since the one before reuses that one's picture (a caption holds still for most of a second)."""
    from playwright.async_api import async_playwright
    import render_motion as rm
    srv = rm.serve(page.parent)
    film = {"url": f"http://127.0.0.1:{srv.server_port}/film/{page.name}", "path": page}
    buf, ready = {}, asyncio.Event()
    runs = [range(a, min(n, a + GFX_RUN)) for a in range(0, n, GFX_RUN)]
    take = lambda: runs.pop(0) if runs else None     # noqa: E731 - one event loop: no lock needed
    ff = subprocess.Popen(["ffmpeg", "-y", "-v", "error", "-f", "image2pipe", "-c:v", "png", "-framerate", f"{fps:g}", "-i", "-",
                           "-c:v", "png", "-pix_fmt", "rgba", str(out)], stdin=subprocess.PIPE)
    try:
        async with async_playwright() as pw:
            async def staggered(k):
                await asyncio.sleep(k * 0.25)
                return await _shoot_runs(pw, film, take, fps, buf, ready, log)
            jobs = [asyncio.create_task(staggered(k)) for k in range(min(workers, len(runs)))]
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
        # said, so an export's time can be read: a redraw (new captions, a changed overlay.js) takes minutes
        log(f"  graphics {fmt}{' draft' if draft else ''}: drawn before, reused")
        return out
    page = p.dir / f"_graphics-{name}.html"
    page.write_text(OVERLAY_PAGE.format(cfg=json.dumps(cfg, ensure_ascii=False)), encoding="utf-8")
    n = int(round(cfg["duration"] * cfg["fps"]))
    workers = BROWSERS if room("drawing the graphics", log=log) > 1 else 1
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


_WORK_LOCK = threading.Lock()


def strength_cube(cube: Path, s: float, into: Path) -> Path:
    """The look at strength s as its own LUT in `into` (cached): s * look + (1 - s) * identity. The same picture as
    blending the graded frame over the plain one, but one table lookup instead of a per-pixel blend (which took ~45 s
    of a 50 s finish)."""
    with _WORK_LOCK:
        out = into / f"look-{cube.stem}-{round(s * 1000):04d}.cube"
        if out.exists() and out.stat().st_mtime >= cube.stat().st_mtime:
            return out
        head, vals, n = [], [], None
        for line in cube.read_text(encoding="utf-8", errors="replace").splitlines():
            parts = line.split()
            if parts and parts[0] == "LUT_3D_SIZE":
                n = int(parts[1])
            if len(parts) == 3:
                try:
                    vals.append(tuple(map(float, parts)))
                    continue
                except ValueError:
                    pass
            head.append(line)
        lo = [x.split()[1:] for x in head if x.split()[:1] == ["DOMAIN_MIN"]]
        hi = [x.split()[1:] for x in head if x.split()[:1] == ["DOMAIN_MAX"]]
        if not n or len(vals) != n ** 3 or any(list(map(float, v)) != [0, 0, 0] for v in lo) \
                or any(list(map(float, v)) != [1, 1, 1] for v in hi):
            raise SystemExit(f"{cube.name}: not a 0-1 3D LUT, so its strength can't be set (use strength 1)")
        rows = []
        for i, (r, g, b) in enumerate(vals):           # .cube order: red changes fastest
            ir, ig, ib = (i % n) / (n - 1), (i // n % n) / (n - 1), (i // (n * n)) / (n - 1)
            rows.append(f"{s * r + (1 - s) * ir:.6f} {s * g + (1 - s) * ig:.6f} {s * b + (1 - s) * ib:.6f}")
        part = out.with_suffix(".part")
        part.write_text("\n".join(head + rows) + "\n", encoding="utf-8")
        part.replace(out)
        return out


PHOTO_MOVES = {"push": (1.0, 1.08), "pull": (1.1, 1.0), "still": (1.0, 1.0)}


def photo_file(p: Project, src: str, W: int, H: int) -> Path:
    """A photo's file: one of theirs (assets/), or a stock photo fetched once into work/ at the frame's size."""
    if src.startswith("stock:"):
        sid = re.sub(r"[^0-9]", "", src[6:])
        f = p.work / f"stock-{sid}-{W}x{H}.jpg"
        if not f.exists():
            import urllib.request
            part = f.with_suffix(".part")
            with urllib.request.urlopen(f"https://picsum.photos/id/{sid}/{W}/{H}", timeout=60) as r:
                part.write_bytes(r.read())
            part.replace(f)
        return f
    return p.src(src)


PHOTO_JOBS = 3          # photo clips made at once (each one ffmpeg, about 200 MB)


def photo_clip(p: Project, img: Path, W: int, H: int, fps: float, move: str, n: int) -> Path:
    """One photo as its own clip of n frames, made once and kept in work/: the picture covering the frame, pushed
    (zoompan on a picture twice the frame's size, so the move is smooth to half a pixel). About 25 ms a frame, so it
    is worth keeping: a re-export reuses it."""
    z0, z1 = PHOTO_MOVES.get(move, PHOTO_MOVES["push"])
    out = p.work / f"photo-{_hash(_file_key(img), W, H, round(fps, 3), z0, z1, n)}.mkv"
    if out.exists():
        return out
    z = f"{z0}+{z1 - z0:.4f}*on/{max(1, n - 1)}"
    part = out.with_suffix(".part.mkv")
    run(["ffmpeg", "-y", "-v", "error", "-nostdin", "-i", str(img), "-filter_complex",
         f"scale={2 * W}:{2 * H}:force_original_aspect_ratio=increase,crop={2 * W}:{2 * H},setsar=1,"
         f"loop=loop={n - 1}:size=1:start=0,zoompan=z='{z}':x='iw/2-iw/zoom/2':y='ih/2-ih/zoom/2':d=1:s={W}x{H}:fps={fps:g},"
         f"format=yuv420p", "-frames:v", str(n), "-c:v", "ffv1", "-level", "3", str(part)])
    part.replace(out)
    return out


def photo_layers(p: Project, e: dict, pl: dict, W: int, H: int, fps: float, k: int) -> list[tuple[list, str]]:
    """Each photo as ffmpeg inputs and a filter chain from {cur} to {out}: its clip (photo_clip, made PHOTO_JOBS at a
    time), fades, then over the frame for its time. A browser drawing them as full-frame PNGs took about 0.7 s a
    frame: 114 s of a 150 s export."""
    from concurrent.futures import ThreadPoolExecutor
    jobs = []
    for i, ph in enumerate(e.get("photos") or []):
        at = parse_at(ph.get("at", 0), pl["word_times"], f"photos[{i}]")
        dur = min(float(ph.get("dur", 2.5)), max(0.0, pl["length"] - at))
        if dur > 0.1:
            jobs.append((at, dur, max(1, int(round(dur * fps))), min(float(ph.get("fade", 0) or 0), dur / 2),
                         photo_file(p, str(ph.get("src") or ""), W, H), ph.get("move", "push")))
    with ThreadPoolExecutor(PHOTO_JOBS) as pool:
        clips = list(pool.map(lambda j: photo_clip(p, j[4], W, H, fps, j[5], j[2]), jobs))
    out = []
    for (at, dur, n, fade, _, _), clip in zip(jobs, clips):
        j = k + len(out)                # this photo's input
        chain = f"[{j}:v]format=yuva420p"
        if fade > 0:
            chain += f",fade=t=in:st=0:d={fade:.3f}:alpha=1,fade=t=out:st={n / fps - fade:.3f}:d={fade:.3f}:alpha=1"
        chain += (f",setpts=PTS-STARTPTS+{at:.6f}/TB[pi{j}];"
                  f"{{cur}}[pi{j}]overlay=0:0:format=auto:enable='between(t,{at:.4f},{at + dur:.4f})':eof_action=pass{{out}}")
        out.append((["-i", str(clip)], chain))
    return out


def finish(p: Project, e: dict, pl: dict, assembled: Path, fmt: str, out: Path, draft=False, log=say, gfx=None) -> dict:
    """One format: frame, b-roll, grade, the graphics layer (gfx, drawn by graphics()), loudness, then music and
    sound effects."""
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
        # the LUT is read from work/ by a bare name: a Windows path's colon can't be escaped well in a filter graph
        s = max(0.0, min(1.0, float(look.get("strength", 1.0))))
        local_cube = strength_cube(cube, s, p.work)
        cwd = str(p.work)
        graph.append(f"{cur}lut3d=file={local_cube.name}:interp=tetrahedral[g]")
        cur = "[g]"
    # photos over the footage (after the grade, as they always were), under the captions and titles
    t1 = time.time()
    for ins, chain in photo_layers(p, e, pl, W, H, fps, k):
        args += ins
        graph.append(chain.replace("{cur}", cur).replace("{out}", f"[ph{k}]"))
        cur = f"[ph{k}]"
        k += 1
    if e.get("photos"):
        log(f"  photos {fmt}: {len(e['photos'])} ready in {time.time() - t1:.1f} s (made once by ffmpeg, kept in work/)")
    if gfx:
        args += ["-i", str(gfx)]
        graph.append(f"[{k}:v]format=rgba[gx];{cur}[gx]overlay=0:0:format=auto:eof_action=pass[o]")
        cur = "[o]"
        k += 1
    graph.append(f"{cur}format=yuv420p[vout]")
    # the speech to LOUDNESS by one gain from its measured loudness (loudnorm's own dynamic mode pumped, and its peaks
    # went through the limiter between samples), then a true-peak limiter; kept as PCM until the one AAC encode
    import sound as snd
    gain = max(-20.0, min(20.0, LOUDNESS - snd.integrated_lufs(assembled)))
    graph.append(f"[0:a]volume={gain:.2f}dB,{snd.limiter(PEAK)}[aout]")
    import render_motion as rm
    nv = not draft and rm.nvenc_ok(GPU)
    enc = (["-c:v", "h264_nvenc", "-gpu", str(GPU), "-preset", "p5", "-tune", "hq", "-rc", "vbr", "-cq", "19", "-b:v", "0"]
           if nv else (["-c:v", "libx264", "-preset", "veryfast", "-crf", "28"] if draft else ["-c:v", "libx264", "-preset", "medium", "-crf", "18"]))
    script = p.work / f"graph-{tag(fmt)}{'-draft' if draft else ''}.txt"
    script.write_text(";\n".join(graph), encoding="utf-8")
    mid = out.with_name(out.stem + ".speech.mov")
    t0 = time.time()
    run(args + ["-filter_complex_script", str(script), "-map", "[vout]", "-map", "[aout]", *enc, "-r", f"{fps:g}",
                "-c:a", "pcm_s24le", "-t", vc.frame_time(pl["length"], fps), str(mid)], cwd=cwd)
    t_picture = time.time() - t0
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
            with _WORK_LOCK:                        # the formats finish side by side: one makes it, the other waits
                if not loop.exists():
                    run(["ffmpeg", "-y", "-v", "error", "-stream_loop", "-1", "-ss", f"{frm:.3f}", "-i", str(path), "-t",
                         f"{pl['length'] + 1:.3f}", "-c:a", "pcm_s16le", str(loop.with_suffix(".part.wav"))])
                    loop.with_suffix(".part.wav").replace(loop)
            file, mu = str(loop), {**mu, "from": 0}
        music = {"file": file, "at": float(mu.get("at", 0)), "from": float(mu.get("from", 0)), "gain_db": float(mu.get("gain_db", 0)),
                 "fade_out": float(mu.get("fade_out", 2.0)), "fade_in": float(mu.get("fade_in", 0.5)), "duck": mu.get("duck", True)}
    src = mid
    t1 = time.time()
    if cues or music:
        src = out.with_name(out.stem + ".mix.mov")
        snd.mix(mid, cues, src, music=music, film_dir=p.dir, limit=PEAK, codec=["-c:a", "pcm_s24le"])
    t_mix, t1 = time.time() - t1, time.time()
    heard = snd.encode(src, out)
    t_aac = time.time() - t1
    for f in {mid, src}:
        f.unlink(missing_ok=True)
    poster = out.with_suffix(".jpg")
    t_poster = min(pl["length"] * 0.3, 3.0)
    run(["ffmpeg", "-y", "-v", "error", "-ss", f"{t_poster:.2f}", "-i", str(out), "-frames:v", "1", "-q:v", "3", str(poster)])
    took = time.time() - t0
    log(f"  {fmt}: {out.name} {W}x{H}, {pl['length']:.2f} s, {decided['mode']} frame, "
        + ("NVENC on GPU 0" if nv else "libx264") + f", finished in {took:.1f} s"
        + (f", graded {cube.stem}" if cube else "") + (f", music {mu.get('track') or mu.get('src')}" if mu else "")
        + (f", {len(cues)} sounds" if cues else "") + f"; {heard['lufs']:.1f} LUFS, peak {heard['true_peak']:+.1f} dBTP"
        + (f" (encoded {heard['tries']} times, {heard['gain_db']:+.1f} dB: AAC overshot)" if heard["tries"] > 1 else "")
        + f" [picture {t_picture:.1f} s" + (f", music and sounds {t_mix:.1f} s" if cues or music else "")
        + f", sound encoded and measured {t_aac:.1f} s]")
    return {"format": fmt, "file": str(out), "frame": decided, "seconds": round(took, 1),
            "lufs": heard["lufs"], "true_peak": heard["true_peak"]}


def edit_key(p: Project, e: dict) -> str:
    """What an export was made from: the edit, its clips' transcripts and the graphics code. Same key, same video."""
    files = [p.words_file(p.src(c["src"])) for c in e.get("clips") or [] if c.get("src")]
    return _hash(e, [_file_key(f) for f in files if f.exists()], (LIB / "video/overlay.js").stat().st_mtime,
                 Path(__file__).stat().st_mtime)


def render(p: Project, formats=None, draft=False, log=say) -> dict:
    e = p.edit()
    t0 = time.time()
    notes = []
    pl = plan(p, e, notes)
    for n in notes:
        log("  note: " + n)
    p.out.mkdir(parents=True, exist_ok=True)
    fmts = list(dict.fromkeys(formats or e.get("formats") or ["16:9"]))
    for fmt in fmts:
        if fmt not in FORMATS:
            raise SystemExit(f"unknown format {fmt}: one of {', '.join(FORMATS)}")
    # The graphics depend on the plan, so they are drawn (one format after another, BROWSERS browsers) while the
    # footage is cut; each format's finish starts once its graphics are there, beside the next one's. Titles also
    # need the speaker's face (kept clear of it), so with titles the graphics wait for the cut and the face track.
    scale = 0.5 if draft else 1.0
    titles = bool(e.get("titles"))
    framed: dict[str, concurrent.futures.Future] = {f: concurrent.futures.Future() for f in fmts}
    track: concurrent.futures.Future = concurrent.futures.Future()

    def draw(f):
        faces = (track.result(), framed[f].result()[1]) if titles else None
        return graphics(p, graphics_config(p, e, pl, f, scale, faces), f, draft, log)
    with concurrent.futures.ThreadPoolExecutor(max_workers=1) as gpool:
        gfx = {f: gpool.submit(draw, f) for f in fmts}
        try:
            assembled = assemble(p, pl, draft, log)
            for f in fmts:          # the crop (and its face track, cached) before the finishes run side by side
                framed[f].set_result(frame_for(p, pl, f, e, assembled, None, log))
            track.set_result(face_track(p, assembled, log) if titles else None)
        except BaseException as x:
            for fu in [track, *framed.values()]:
                if not fu.done():
                    fu.set_exception(x)
            raise
        side = 2 if len(fmts) > 1 and room("finishing", log=log) > 1 else 1
        with concurrent.futures.ThreadPoolExecutor(max_workers=side) as fpool:
            def one(fmt):
                g = gfx[fmt].result()
                out = p.out / (f"draft-{tag(fmt)}.mp4" if draft else f"video-{tag(fmt)}.mp4")
                return finish(p, e, pl, assembled, fmt, out, draft, log, gfx=g)
            done = [f.result() for f in [fpool.submit(one, fmt) for fmt in fmts]]
    summary = {"length": pl["length"], "pieces": len(pl["pieces"]), "words": len(pl["words"]), "outputs": done,
               "edit_key": edit_key(p, p.edit()),
               "seconds": round(time.time() - t0, 1), "draft": draft, "at": time.strftime("%Y-%m-%d %H:%M:%S")}
    (p.out / ("draft.json" if draft else "render.json")).write_text(json.dumps(summary, indent=1), encoding="utf-8")
    log(f"rendered {len(done)} format{'s' if len(done) > 1 else ''} in {summary['seconds']} s")
    return summary


# ---------------------------------------------------------------- check

TALL_FIRST = ["9:16", "4:5", "1:1", "16:9"]     # check drafts the tallest format: where crops and captions go wrong


def check(p: Project, sheet=True, log=say, all_formats=False) -> dict:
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
            un = unheard(p, src, words)
            lines.append(words_text([w for w in words if w["end"] > float(c.get("in") or 0)], kept, unheard=un))
            inside = lambda x: any(a <= (x["start"] + x["end"]) / 2 < b for a, b in kept)     # noqa: E731
            doubts = {}
            for w in words:
                if w.get("doubt") and inside(w):
                    doubts.setdefault(w["doubt"]["span"], (w["doubt"], []))[1].append(w["text"])
            hidden = vc.word_ids((e.get("captions") or {}).get("hide"), words, "" if ci == 0 else f"{src.stem}:")
            for span, (d, said) in doubts.items():
                if all(w["id"] in hidden for w in words if w.get("doubt") and w["doubt"]["span"] == span):
                    continue            # left out of the captions on purpose: nothing claims it was said
                warn.append(f"clips[{ci}] {span} “{' '.join(said)}” may not have been said ({', '.join(d['why'])}; heard again "
                            f"as “{d['heard'] or 'nothing'}”). Listen before keeping it: never caption, quote or correct "
                            f"the speaker on it. Cut it (cut {span}) or fix the caption (captions.fix)")
            loud = [u for u in un if inside(u)]
            if loud:
                warn.append(f"clips[{ci}]: speech whisper wrote nothing for is in the edit ("
                            + ", ".join(f"{u['id']} at {u['start']:.1f} s, {u['end'] - u['start']:.1f} s" for u in loud[:6])
                            + "): it plays with no caption. Cut it with cut [\"u3\"] if it isn't wanted, or listen first")
            fix = (e.get("captions") or {}).get("fix") or {}
            ref = (lambda w: w["id"]) if ci == 0 else (lambda w: f"{src.stem}:{w['id']}")
            # a word already corrected in captions.fix has been looked at: no need to warn about it again
            low = [w for w in words if w["p"] < 0.4 and ref(w) not in fix and not (ci == 0 and w["id"] in fix)
                   and any(a <= (w["start"] + w["end"]) / 2 < b for a, b in kept)]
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
    screens: dict = {}
    if cov or len(pl["pieces"]):
        try:
            seen = [on_camera(p, pl, t, screens) for t in [x * 2.0 + 1.0 for x in range(int(pl["length"] / 2.0))]]
            seen = [x for x in seen if x is not None]
            if seen:
                rep_face = sum(seen) / len(seen)
                log(f"  on screen: someone on camera in {rep_face:.0%} of the edit (the rest is already a picture: "
                    f"animation, slides, b-roll or cards)")
            for k, i, a, b in cov:
                b = min(b, pl["length"])
                ts = [a + (b - a) * (j + 0.5) / 5 for j in range(5)]
                cam = [x for x in (on_camera(p, pl, t, screens) for t in ts) if x is not None]
                off = len(cam) - sum(cam)
                if cam and off > len(cam) // 2:
                    warn.append(f"{k}[{i}] at {a:.1f}-{b:.1f} s covers footage with no one on camera (it is already a "
                                f"picture: animation, a slide, b-roll or a card): put {k} over the talking head instead, "
                                f"or leave this stretch as it is")
                elif off >= 2:
                    warn.append(f"{k}[{i}] at {a:.1f}-{b:.1f} s partly covers footage with no one on camera (a picture "
                                f"or card starts or ends under it): move it onto the talking head, or shorten it")
        except Exception as x:          # no OpenCV, an unreadable clip: the check goes on without it
            log(f"  (could not look for faces: {x})")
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
        fmts = list(e.get("formats") or ["16:9"])
        made = p.out / "render.json"
        done = json.loads(made.read_text()) if made.exists() else {}
        if done.get("edit_key") == edit_key(p, p.edit()) and all(Path(o["file"]).exists() for o in done["outputs"]):
            # the last export is this edit: its sheets cost nothing
            log("  the export in out/ is this edit: contact sheets from it")
            r = done
        else:
            if not all_formats:
                fmts = [min(fmts, key=lambda f: TALL_FIRST.index(f) if f in TALL_FIRST else 9)]
                if len(e.get("formats") or []) > 1:
                    log(f"  drafting {fmts[0]} only (check --all for every format)")
            r = render(p, formats=fmts, draft=True, log=log)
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
    ap.add_argument("cmd", choices=["new", "import", "transcribe", "words", "hear", "check", "render", "stills", "photos", "plan"])
    ap.add_argument("arg", nargs="?", help="import: a file or link; transcribe/words: a clip; hear: w70-w85, u3 or 28-31 "
                                           "(of the first clip, or CLIP:w70-w85); stills: times; photos: words")
    ap.add_argument("--format", action="append", help="render or stills: only this format (16:9, 9:16, 1:1, 4:5)")
    ap.add_argument("--draft", action="store_true", help="render a quick quarter-size draft (out/draft-*.mp4)")
    ap.add_argument("--no-sheet", action="store_true", help="check: skip the draft render and contact sheet")
    ap.add_argument("--all", action="store_true", help="check: draft every format (default: the tallest only)")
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
        f = import_media(p, a.arg)
        if kind(f) == "video" and p.add_clip(f):
            say(f"added clips[{len(p.edit()['clips']) - 1}]: assets/{f.name} (transcribe it next: {Path(sys.argv[0]).name} DIR transcribe)")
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
        if not srcs:
            vids = [f.name for f in sorted(p.assets.glob("*")) if kind(f) == "video"] if p.assets.exists() else []
            raise SystemExit("edit.json has no clips" + (f": add one, e.g. {{\"src\": \"assets/{vids[0]}\"}}, or name it: words {vids[0]}"
                                                         if vids else ": import a video first (import <file or link>)"))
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
            say(words_text(w, kept, unheard=unheard(p, s, w)))
    elif a.cmd == "hear":
        if not a.arg:
            raise SystemExit("hear what? word ids (w70-w85), an unheard stretch (u3) or seconds (28.5-31)")
        e = p.edit()
        clip, _, what = a.arg.rpartition(":")
        src = p.src(clip if "/" in clip else f"assets/{clip}") if clip else p.src(next(c["src"] for c in e["clips"] if c.get("src")))
        hear(p, src, what)
    elif a.cmd == "plan":
        pl = plan(p)
        say(json.dumps({k: pl[k] for k in ("length", "fps", "canvas", "notes")} | {"pieces": [
            {k: (Path(v).name if k in ("v", "a") and v else v) for k, v in pc.items()} for pc in pl["pieces"]]}, indent=1))
    elif a.cmd == "check":
        check(p, sheet=not a.no_sheet, all_formats=a.all)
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
