"""Sound effects for films and videos: find one, place it on a moment, mix it in.

The library is library/sounds/ (SOUNDS.md says what is there). Every sound has a sync point: the part of it that
should meet the moment (a whoosh's fastest point, an impact's hit, a riser's end). A cue says which sound and the
moment; the sound then starts at  moment - sync point.  Levels: every sound is brought to the SFX Kit's scale, where
a medium effect's loudest 150 ms is about -20.5 LUFS, so a cue's gain_db is a change from there.

  python tools/sound.py find "logo reveal"                # the sounds that fit a moment, best first
  python tools/sound.py show whoosh-fast-soft             # everything about one sound
  python tools/sound.py mix in.mp4 cues.json --out out.mp4  # put sounds on a video (keeps its own sound)
  python tools/sound.py mix in.mp4 cues.json --out out.mp4 --music calm-84   # ... with a music bed (library/music/)
  python tools/sound.py play whoosh-fast-soft --out x.wav  # one sound, levelled, to listen to
  python tools/sound.py index                             # re-measure the sounds that came without data

cues.json: [{"sound": "whoosh-fast-soft", "at": 1.2}, {"sound": "impact-light-firm", "at": 1.5, "gain_db": -3}]
(optional per cue: gain_db, rate 0.85..1.2 to fit a move's length; the sync point moves with the rate).
Films: Film.create({ sounds: [...] }) or film.sound("id", at) and the renderer mixes them (docs/making-a-film.md).
Music: a bed from library/music/ (tools/music.py made them; MUSIC.md lists them) or a track of the client's, levelled to
MUSIC_LUFS and dipped under the effects while they sound. Films: await film.music("calm-84", { drop: 12 }).
"""
from __future__ import annotations

import argparse
import json
import math
import re
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
LIB = ROOT / "library/sounds"
KIT = LIB / "sfx-kit"
MORE = LIB / "more.json"            # the sounds that came without data (Kenney, SSE), measured by `index`
MEDIUM_LUFS = -20.5                 # the kit's scale: a medium effect's loudest 150 ms at 0 dB
AUDIO = (".wav", ".ogg", ".mp3", ".flac")


# ---------------------------------------------------------------- reading and measuring

def channels(path) -> int:
    r = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "a:0", "-show_entries", "stream=channels", "-of", "csv=p=0",
                        str(path)], capture_output=True, text=True, check=True)
    return int(r.stdout.strip().split(",")[0])


def read(path, sr=48000) -> np.ndarray:
    """Any audio file as float32 stereo (samples, 2) at sr. Mono goes on both speakers at full level (ffmpeg's own
    mono-to-stereo is 3 dB down, which would make every mono sound measure and play 3 dB quiet)."""
    ch = min(channels(path), 2)
    r = subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-i", str(path), "-f", "f32le", "-acodec", "pcm_f32le",
                        "-ar", str(sr), "-ac", str(ch), "-"], capture_output=True, check=True)
    x = np.frombuffer(r.stdout, np.float32).reshape(-1, ch)
    return np.repeat(x, 2, 1) if ch == 1 else x


def _k_weight(x, sr=48000):
    """ITU-R BS.1770 K-weighting (the two filters, coefficients for 48 kHz)."""
    from scipy.signal import lfilter
    b1, a1 = [1.53512485958697, -2.69169618940638, 1.19839281085285], [1.0, -1.69065929318241, 0.73248077421585]
    b2, a2 = [1.0, -2.0, 1.0], [1.0, -1.99004745483398, 0.99007225036621]
    return lfilter(b2, a2, lfilter(b1, a1, x, axis=0), axis=0)


def measure(path) -> dict:
    """Length, level (loudest 150 ms, K-weighted, as the kit measures it) and timing of one sound."""
    x = read(path)
    sr = 48000
    mono = np.abs(x).max(1)
    k = _k_weight(x.astype(np.float64))
    win = int(0.15 * sr)
    ms = np.convolve((k ** 2).sum(1) / 2, np.ones(win) / win, "same")   # mono sounds count as on both speakers
    lufs = -0.691 + 10 * np.log10(max(ms.max() * 2, 1e-12))
    env = np.convolve(mono, np.ones(int(0.01 * sr)) / int(0.01 * sr), "same")
    peak_t = float(np.argmax(env) / sr)
    above = np.nonzero(env > env.max() * 10 ** (-40 / 20))[0]
    onset = np.nonzero(env > env.max() * 10 ** (-20 / 20))[0]
    return {"duration": round(len(x) / sr, 3), "lufs": round(float(lufs), 1),
            "true_peak_dbfs": round(float(20 * np.log10(max(np.abs(x).max(), 1e-9))), 1),
            "timing": {"audible_start": round(float(above[0] / sr), 3) if len(above) else 0.0,
                       "onset": round(float(onset[0] / sr), 3) if len(onset) else 0.0,
                       "peak": round(peak_t, 3),
                       "audible_end": round(float(above[-1] / sr), 3) if len(above) else round(len(x) / sr, 3)}}


# ---------------------------------------------------------------- the library

def _words(name: str) -> list[str]:
    s = re.sub(r"[_\-\d]+", " ", re.sub(r"([a-z])([A-Z])", r"\1 \2", Path(name).stem))
    return [w.lower() for w in s.split() if w]


KENNEY = {"interface": "Kenney Interface Sounds: short UI sounds (clicks, toggles, confirmations, errors, drops)",
          "ui": "Kenney UI Audio: clicks, switches and rollovers",
          "sci-fi": "Kenney Sci-fi Sounds: lasers, engines, force fields, impacts, explosions",
          "digital": "Kenney Digital Audio: retro game tones, lasers, phasers, power-ups, zaps"}


def index():
    """Measure every sound that came without data and write more.json (the kit has its own sounds.json)."""
    out = []
    for pack, about in KENNEY.items():
        for f in sorted((LIB / "kenney" / pack).iterdir()):
            if f.suffix.lower() in AUDIO:
                out.append({"id": f"kenney-{pack}-{f.stem}".lower().replace("_", "-"), "source": "kenney", "pack": about,
                            "file": str(f.relative_to(LIB)).replace("\\", "/"), "tags": _words(f.name) + [pack]})
    for f in sorted((LIB / "sse-swooshes").glob("*.wav")):
        out.append({"id": f.stem, "source": "sse", "pack": "USC/Sunset Editorial swooshes (Internet Archive)",
                    "file": str(f.relative_to(LIB)).replace("\\", "/"), "tags": _words(f.name) + ["whoosh", "swoosh", "transition"]})
    for i, s in enumerate(out):
        m = measure(LIB / s["file"])
        s.update(m, channels=min(channels(LIB / s["file"]), 2))
        s["name"] = " ".join(s["tags"][:-1] if s["source"] == "kenney" else s["tags"][:3])
        s["description"] = f"{s['pack']}. Described from its file name only: {' '.join(_words(Path(s['file']).name))}."
        s["sync"] = {"at": m["timing"]["peak"], "meets": "loudest point",
                     "how": "Measured, not chosen by ear: the sync point is its loudest 10 ms. For a click or hit that is "
                            "the hit; for a long sound check it by listening."}
        print(f"\r  {i + 1}/{len(out)}", end="", flush=True)
    MORE.write_text(json.dumps({"about": "Sounds that came without data, measured by tools/sound.py index (level on the "
                                         "SFX Kit's scale: loudest 150 ms, K-weighted).", "sounds": out}, indent=1),
                    encoding="utf-8")
    print(f"\n{MORE}: {len(out)} sounds")


def library() -> dict[str, dict]:
    sounds = {}
    for s in json.loads((KIT / "sounds.json").read_text(encoding="utf-8"))["sounds"]:
        s = dict(s, source="sfx-kit", path=str(KIT / s["file"]))
        sounds[s["id"]] = s
    if MORE.exists():
        for s in json.loads(MORE.read_text(encoding="utf-8"))["sounds"]:
            sounds[s["id"]] = dict(s, path=str(LIB / s["file"]))
    return sounds


def level(s) -> float:
    """The sound's loudest 150 ms, LUFS."""
    return s["level"]["lufs"] if "level" in s else s["lufs"]


def base_gain(s) -> float:
    """dB that puts a sound on the kit's scale: kit sounds are already there; the others go to a medium effect."""
    return 0.0 if s["source"] == "sfx-kit" else MEDIUM_LUFS - level(s)


def find(query: str, n=10, source=None) -> list[tuple[float, dict]]:
    q = [w for w in re.findall(r"[a-z0-9]+", query.lower()) if w not in {"a", "an", "the", "of", "for", "and", "to", "in", "on"}]
    out = []
    for s in library().values():
        if source and s["source"] != source:
            continue
        fields = [(s["id"], 3), (s.get("name", ""), 2), (" ".join(s.get("use_for", [])), 3), (" ".join(s.get("tags", [])), 2),
                  (s.get("description", ""), 1)]
        avoid = " ".join(s.get("avoid_for", [])).lower()
        score = 0.0
        for w in q:
            for text, wt in fields:
                if re.search(rf"\b{re.escape(w)}", text.lower()):
                    score += wt
            if re.search(rf"\b{re.escape(w)}", avoid):
                score -= 2
        if s["source"] == "sfx-kit":
            score += 0.5                     # curated, with chosen sync points: preferred on a tie
        if score > 0:
            out.append((score, s))
    out.sort(key=lambda x: -x[0])
    return out[:n]


# ---------------------------------------------------------------- mixing

def plan(cues, sounds=None) -> list[dict]:
    """Each cue with its sound, its start (moment - sync point / rate) and its gain."""
    sounds = sounds or library()
    out, seen = [], {}
    for c in cues:
        s = sounds.get(c["sound"])
        if not s:
            close = [x[1]["id"] for x in find(c["sound"].replace("-", " "), 3)]
            raise SystemExit(f'no sound "{c["sound"]}"' + (f" (did you mean: {', '.join(close)}?)" if close else ""))
        n = seen[s["id"]] = seen.get(s["id"], -1) + 1
        # one sound repeated note for note sounds mechanical: each repeat is nudged in pitch and level (unless the cue
        # sets its own rate), so a run of the same pop or click reads as played, not pasted
        rate = float(c["rate"]) if "rate" in c else REPEAT_RATE[n % len(REPEAT_RATE)]
        vary = 0.0 if "rate" in c else REPEAT_DB[n % len(REPEAT_DB)]
        lo, hi = s.get("adapt", {}).get("rate", [0.85, 1.2])
        rate = rate if "rate" in c else min(hi, max(lo, rate))
        if not lo - 1e-6 <= rate <= hi + 1e-6:
            print(f'  {s["id"]}: rate {rate} is outside what it allows ({lo}..{hi}); use a longer or shorter sibling', file=sys.stderr)
        start = float(c["at"]) - s["sync"]["at"] / rate
        out.append({"sound": s["id"], "path": s["path"], "channels": s.get("channels", 2), "at": float(c["at"]), "start": round(start, 4), "rate": rate,
                    "gain_db": round(base_gain(s) + float(c.get("gain_db", 0)) + vary, 2), "duration": s["duration"] / rate})
    return out


REPEAT_RATE = [1.0, 1.04, 0.97, 1.06, 0.95, 1.02]    # the 1st, 2nd, 3rd ... use of one sound in a piece
REPEAT_DB = [0.0, -1.0, -0.5, -1.5, -0.8, -0.3]


def _has_audio(video) -> bool:
    r = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "a", "-show_entries", "stream=index", "-of", "csv=p=0",
                        str(video)], capture_output=True, text=True)
    return bool(r.stdout.strip())


def _duration(video) -> float:
    r = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(video)],
                       capture_output=True, text=True, check=True)
    return float(r.stdout.strip())


MUSIC_LUFS = -22.0      # a music bed's level under the effects (integrated); a film's music gain_db changes it
DUCK = dict(threshold=0.02, ratio=4, attack=8, release=320)   # how the music dips under the effects


def music_file(music: dict, film_dir=None) -> Path:
    """Where a film's music is: "/music/<id>/track.ogg" in the library, "/film/<file>" next to the film, or a path."""
    f = music["file"]
    if f.startswith("/film/"):
        if film_dir is None:
            raise SystemExit(f"music {f} is in the film's folder, and the mix wasn't told where that is")
        return Path(film_dir) / f[len("/film/"):]
    if f.startswith("/") and (ROOT / "library" / f[1:]).exists() or not Path(f).exists() and f.startswith("/music/"):
        return ROOT / "library" / f[1:]
    return Path(f)


_LOUD = {}


def integrated_lufs(path) -> float:
    """A file's integrated loudness by ffmpeg's ebur128 (remembered per file for the run)."""
    key = str(Path(path).resolve())
    if key not in _LOUD:
        r = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", str(path), "-af", "ebur128", "-f", "null", "-"],
                           capture_output=True, text=True)
        m = re.findall(r"I:\s+(-?[\d.]+) LUFS", r.stderr)
        if not m:
            raise SystemExit(f"could not measure the loudness of {path}")
        _LOUD[key] = float(m[-1])
    return _LOUD[key]


def limiter(limit: float) -> str:
    """A true-peak limiter: alimiter at 4x the rate, so the peaks between samples are caught too (a limiter at 48 kHz
    lets them through, and AAC then overshoots them by several dB)."""
    return f"aresample=192000,alimiter=limit={limit:.4f}:attack=1:release=60:level=false,aresample=48000"


def loudness(path) -> dict:
    """A file's sound as it plays: integrated loudness (LUFS) and true peak (dBTP), decoded, by ffmpeg's ebur128."""
    r = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", str(path), "-map", "0:a:0", "-af", "ebur128=peak=true",
                        "-f", "null", "-"], capture_output=True, text=True, encoding="utf-8", errors="replace")
    i = re.findall(r"I:\s+(-?[\d.]+) LUFS", r.stderr)
    tp = re.findall(r"Peak:\s+(-?[\d.]+|-inf) dBFS", r.stderr)
    if not i or not tp:
        raise SystemExit(f"could not measure the sound of {path}")
    return {"lufs": float(i[-1]), "true_peak": float(tp[-1]) if tp[-1] != "-inf" else -120.0}


TP_AIM = -1.5       # dBTP an encoded export is made to stay under
TP_MAX = -1.0       # dBTP an export may not go over (the platforms' limit): a louder one fails


AAC_RATE = "320k"   # at 192k ffmpeg's AAC overshot limited speech by up to 6 dB at a hard cut (+3.8 dBTP from -2.0);
                    # at 256k by 0.1, at 320k not at all, on the same edits (YouTube asks for 384k stereo)


def encode(src, out, tries: int = 4, rate: str = AAC_RATE) -> dict:
    """The picture copied and the sound (PCM, already through the true-peak limiter) encoded to AAC, then decoded and
    measured: AAC can overshoot what it is given (by up to 6 dB at a hard cut, at 192k). While the true peak is over
    TP_AIM, the sound is encoded again that much quieter (limiting harder made it worse). An export still over TP_MAX
    is an error."""
    src, out = Path(src), Path(out)
    part = out.with_name(out.stem + ".part" + out.suffix)
    gain, got = 0.0, None
    for n in range(tries):
        af = ["-af", f"volume={gain:.2f}dB"] if gain else []
        subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", str(src), "-map", "0:v?", "-map", "0:a",
                        "-c:v", "copy", *af, "-c:a", "aac", "-b:a", rate, "-movflags", "+faststart", str(part)], check=True)
        got = {**loudness(part), "tries": n + 1, "gain_db": round(gain, 2)}
        if got["true_peak"] <= TP_AIM:
            break
        gain -= got["true_peak"] - TP_AIM + 0.2
    if got["true_peak"] > TP_MAX:
        part.unlink(missing_ok=True)
        raise SystemExit(f"the export's sound peaks at {got['true_peak']:+.1f} dBTP after {tries} tries (over {TP_MAX} dBTP)")
    part.replace(out)
    return got


MIX_LIMIT = 120     # seconds a mix may take beyond 4 s per second of film


def mix(video, cues, out, keep_audio=True, music=None, film_dir=None, limit=0.89, codec=None):
    """Put the cues' sounds (and a music bed) on a video: the picture is copied as it is, the sound is the video's own
    (if any) plus the cues plus the music, with a limiter so stacked sounds can't clip. Returns the plan.

    music: a film's music ({file, at, from, gain_db, fade_in, fade_out, duck}, from film.music): the track starts at
    `at` seconds into the video, `from` seconds into itself (fading in over fade_in seconds when that is partway),
    levelled to MUSIC_LUFS + gain_db, faded out over the last fade_out seconds, and ducked under the effects (duck
    false for none). limit: the limiter's ceiling (linear, 0.89 = -1 dBFS), a true-peak one. codec: the sound's
    ffmpeg codec arguments (AAC 192k when None; the video editor mixes to PCM, then encodes and measures with encode)."""
    p = plan(cues)
    dur = _duration(video)
    args, parts = ["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", str(video)], []
    for i, c in enumerate(p, 1):
        args += ["-i", c["path"]]
        mono = c.get("channels", 2) == 1
        f = f"[{i}:a]aresample=48000" + (",pan=stereo|c0=c0|c1=c0" if mono else ",aformat=channel_layouts=stereo")
        if c["rate"] != 1:
            f += f",asetrate={48000 * c['rate']:.0f},aresample=48000"
        if c["start"] < 0:                              # the sound would start before the video: cut its lead-in
            f += f",atrim=start={-c['start']:.4f},asetpts=PTS-STARTPTS,afade=t=in:d=0.02"
        f += f",volume={c['gain_db']}dB,adelay={max(c['start'], 0) * 1000:.0f}:all=1[s{i}]"
        parts.append(f)
    fx = [f"[s{i}]" for i in range(1, len(p) + 1)]
    if keep_audio and _has_audio(video):
        parts.append("[0:a]aformat=sample_rates=48000:channel_layouts=stereo[s0]")
        fx.insert(0, "[s0]")
    real = len(fx)
    # A silent track exactly the film's length sets the mix's length. Padding the sounds with apad instead is a race in
    # ffmpeg 8: the same command sometimes stops the sound where the last cue ends and sometimes never finishes.
    parts.append(f"anullsrc=r=48000:cl=stereo,atrim=end={dur:.3f}[sil]")
    fx.append("[sil]")
    ins = "".join(fx)
    n = len(fx)
    if music:
        path = music_file(music, film_dir)
        if not path.exists():
            raise SystemExit(f"the film's music is missing: {path}")
        k = len(p) + 1
        args += ["-i", str(path)]
        gain = MUSIC_LUFS + float(music.get("gain_db", 0)) - integrated_lufs(path)
        at, frm = max(0.0, float(music.get("at", 0))), max(0.0, float(music.get("from", 0)))
        fade = float(music.get("fade_out", 1.5))
        m = f"[{k}:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo"
        if frm > 0:
            m += f",atrim=start={frm:.4f},asetpts=PTS-STARTPTS,afade=t=in:d={max(0.03, float(music.get('fade_in') or 0)):.3f}"
        m += f",volume={gain:.2f}dB,adelay={at * 1000:.0f}:all=1,atrim=end={dur:.3f}"
        if fade > 0:
            m += f",afade=t=out:st={max(0.0, dur - fade):.3f}:d={fade:.3f}"
        real += 1
        if music.get("duck", True) and real > 1:
            # the effects, mixed, drive a compressor on the music: it dips while they sound and comes back after
            parts.append(f"{ins}amix=inputs={n}:normalize=0:duration=longest,asplit=2[fx][key]")
            d = DUCK
            parts.append(m + f"[mus];[mus][key]sidechaincompress=threshold={d['threshold']}:ratio={d['ratio']}:"
                             f"attack={d['attack']}:release={d['release']}[duck]")
            ins, n = "[fx][duck]", 2
        else:
            parts.append(m + "[mus]")
            ins, n = ins + "[mus]", n + 1
    if not real:
        raise SystemExit("nothing to mix: no cues, no sound in the video and no music")
    parts.append(f"{ins}amix=inputs={n}:normalize=0:duration=longest,{limiter(limit)},atrim=end={dur:.3f}[a]")
    codec = list(codec or ["-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart"])
    args += ["-filter_complex", ";".join(parts), "-map", "0:v", "-map", "[a]", "-c:v", "copy", *codec, "-t", f"{dur:.3f}", str(out)]
    # cap the output at the film's length, and stop a mix that still runs past MIX_LIMIT
    try:
        subprocess.run(args, check=True, timeout=MIX_LIMIT + dur * 4)
    except subprocess.TimeoutExpired:
        raise SystemExit(f"the sound mix did not finish in {MIX_LIMIT + dur * 4:.0f} s; the silent film is untouched "
                         f"(render with --no-sound to get the picture)")
    late = [c for c in p if c["start"] > dur]
    for c in late:
        print(f"  {c['sound']} at {c['at']} s is after the video ends ({dur:.2f} s): not heard", file=sys.stderr)
    return p


# ---------------------------------------------------------------- the command

def _line(s, score=None) -> str:
    use = "; ".join(s.get("use_for", [])[:2]) or " ".join(s.get("tags", []))
    meets = s["sync"].get("meets", "")
    return (f"{s['id']:34} {s['duration']:5.2f} s  sync {s['sync']['at']:.3f} ({meets})  {s['source']:7}  "
            f"{s.get('description', '')[:70]}  For: {use[:60]}")


def main(argv=None):
    for st in (sys.stdout, sys.stderr):
        if hasattr(st, "reconfigure"):
            st.reconfigure(errors="replace")
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    sub = ap.add_subparsers(dest="cmd", required=True)
    p = sub.add_parser("find"); p.add_argument("query"); p.add_argument("-n", type=int, default=10)
    p.add_argument("--source", choices=["sfx-kit", "kenney", "sse"])
    p = sub.add_parser("show"); p.add_argument("id")
    p = sub.add_parser("mix"); p.add_argument("video"); p.add_argument("cues"); p.add_argument("--out", required=True)
    p.add_argument("--drop-audio", action="store_true", help="replace the video's own sound instead of adding to it")
    p.add_argument("--music", help="a music bed under it all: a library/music id or an audio file")
    p.add_argument("--music-at", type=float, default=0, help="when the music starts in the video (s)")
    p.add_argument("--music-from", type=float, default=0, help="where in the track to start (s)")
    p.add_argument("--music-gain", type=float, default=0, help="dB from the usual music level")
    p = sub.add_parser("play"); p.add_argument("id"); p.add_argument("--out", required=True)
    sub.add_parser("index")
    a = ap.parse_args(argv)
    if a.cmd == "find":
        hits = find(a.query, a.n, a.source)
        if not hits:
            print("nothing fits; try other words (what happens on screen: appear, slide, land, logo, click, success...)")
        for sc, s in hits:
            print(_line(s))
    elif a.cmd == "show":
        s = library().get(a.id) or SystemExit(f"no sound {a.id}")
        if isinstance(s, SystemExit):
            raise s
        print(json.dumps({k: v for k, v in s.items() if k != "path"}, indent=1))
        print("file:", s["path"])
    elif a.cmd == "mix":
        cues = json.loads(Path(a.cues).read_text(encoding="utf-8"))
        music = cues.get("music") if isinstance(cues, dict) else None
        cues = cues.get("sounds", cues) if isinstance(cues, dict) else cues
        if a.music:
            f = a.music if Path(a.music).suffix else f"/music/{a.music}/track.ogg"
            music = {"file": str(Path(f).resolve()) if Path(f).suffix and Path(f).exists() else f, "at": a.music_at,
                     "from": a.music_from, "gain_db": a.music_gain}
        for c in mix(a.video, cues, a.out, keep_audio=not a.drop_audio, music=music, film_dir=Path(a.cues).parent):
            print(f"  {c['sound']:34} meets {c['at']:6.2f} s  starts {c['start']:6.2f} s  {c['gain_db']:+.1f} dB")
        print(a.out)
    elif a.cmd == "play":
        s = library()[a.id]
        subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", s["path"], "-af", f"volume={base_gain(s)}dB",
                        a.out], check=True)
        print(a.out)
    elif a.cmd == "index":
        index()


if __name__ == "__main__":
    main()
