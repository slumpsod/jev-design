"""Music beds for films, made here from code: every note is ours, so they are CC0 and live in the library.

    python tools/music.py build              # (re)make every bed in library/music/ (track.ogg + grid.json each)
    python tools/music.py build tech-124     # just one
    python tools/music.py list               # what there is, with tempo, length and where the drop is

Free music that may be kept in a library and reused in client work is rare (library/sounds/SOUNDS.md), so these
beds are synthesised: drums, bass, pads, plucks, risers and impacts, from sine waves and noise with numpy. Because
the notes are placed by code, every bed's beat grid is exact (grid.json: tempo, bars, sections, the drop, the hits),
and a film lines its cuts up with it (film.music in library/motion/core/motion.js). tools/beats.py makes the same
grid for a client's own track.

They are beds, not songs: steady, a little plain, made to sit under sound effects and a voice. Listen before you use
one (library/music/MUSIC.md lists what each is for), and use a client's licensed track for anything that should
stand on its own.

Every bed is levelled to -16 LUFS (integrated, measured by ffmpeg's ebur128); the renderer brings it down under the
effects when it mixes (tools/sound.py).
"""
from __future__ import annotations

import argparse
import json
import re
import subprocess
import sys
import tempfile
from dataclasses import dataclass, field
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
LIB = ROOT / "library/music"
SR = 48000
TARGET_LUFS = -16.0

NOTE = {n: i for i, n in enumerate(["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"])}
NOTE.update({"Db": 1, "Eb": 3, "Gb": 6, "Ab": 8, "Bb": 10})
QUALITY = {"": (0, 4, 7), "m": (0, 3, 7), "maj7": (0, 4, 7, 11), "m7": (0, 3, 7, 10), "7": (0, 4, 7, 10),
           "sus2": (0, 2, 7), "sus4": (0, 5, 7), "add9": (0, 4, 7, 14), "m9": (0, 3, 7, 10, 14), "5": (0, 7)}


def hz(midi: float) -> float:
    return 440.0 * 2 ** ((midi - 69) / 12)


def chord(name: str, octave: int = 4) -> list[int]:
    """'Am7' -> midi notes from the root in that octave."""
    m = re.fullmatch(r"([A-G][b#]?)(.*)", name)
    root = 12 * (octave + 1) + NOTE[m.group(1)]
    return [root + i for i in QUALITY[m.group(2)]]


def root(name: str, octave: int = 2) -> int:
    return chord(name, octave)[0]


# ---------------------------------------------------------------- sound sources

_rng = np.random.default_rng(7)     # the same noise every build: a bed comes out the same each time


def noise(n: int) -> np.ndarray:
    return _rng.standard_normal(n).astype(np.float32)


def t_axis(dur: float) -> np.ndarray:
    return np.arange(int(dur * SR), dtype=np.float32) / SR


def fft_filter(x: np.ndarray, gain) -> np.ndarray:
    """A fixed filter: multiply the spectrum by gain(freqs)."""
    n = x.shape[-1]
    size = 1 << (n - 1).bit_length()
    f = np.fft.rfftfreq(size, 1 / SR)
    return np.fft.irfft(np.fft.rfft(x, size) * gain(f), size)[..., :n].astype(np.float32)


def lowpass(x, fc, order=2):
    return fft_filter(x, lambda f: 1 / np.sqrt(1 + (f / fc) ** (2 * order)))


def highpass(x, fc, order=2):
    return fft_filter(x, lambda f: 1 / np.sqrt(1 + (fc / np.maximum(f, 1e-3)) ** (2 * order)))


def bandpass(x, lo, hi, order=2):
    return highpass(lowpass(x, hi, order), lo, order)


def adsr(n: int, a: float, d: float, s: float, r: float, hold: float | None = None) -> np.ndarray:
    """An envelope n samples long: attack, decay to the sustain level, held until `hold` s, then released."""
    t = np.arange(n) / SR
    hold = n / SR - r if hold is None else hold
    e = np.where(t < a, t / max(a, 1e-6), s + (1 - s) * np.exp(-(t - a) / max(d, 1e-6)))
    rel = np.clip(1 - (t - hold) / max(r, 1e-6), 0, 1)
    return (e * np.where(t > hold, rel, 1)).astype(np.float32)


def additive(freq: float, dur: float, harmonics, decay_base: float, decay_tilt: float = 0.0, detune: float = 0.0,
             phase_seed: int = 0) -> np.ndarray:
    """Sum of harmonics k*freq with amplitude a_k, each decaying with its own time constant (higher ones faster when
    decay_tilt > 0); harmonics above 18 kHz are left out (no aliasing)."""
    t = t_axis(dur)
    out = np.zeros_like(t)
    ph = np.random.default_rng(phase_seed).uniform(0, 2 * np.pi, len(harmonics))
    for k, a in enumerate(harmonics, 1):
        f = freq * k * (1 + detune * (k - 1) ** 1.5 * 1e-4)
        if f > 18000 or a == 0:
            continue
        tau = decay_base / (1 + decay_tilt * (k - 1))
        out += a * np.sin(2 * np.pi * f * t + ph[k - 1]) * np.exp(-t / tau)
    return out


def saw(freq: float, dur: float, n_harm: int = 40) -> np.ndarray:
    t = t_axis(dur)
    out = np.zeros_like(t)
    for k in range(1, n_harm + 1):
        if freq * k > 16000:
            break
        out += np.sin(2 * np.pi * freq * k * t) / k
    return out * 0.6


# ---------------------------------------------------------------- instruments (mono, about -6 dBFS peak)

def kick(punch: float = 1.0, length: float = 0.42, low: float = 46.0, high: float = 150.0) -> np.ndarray:
    t = t_axis(length)
    f = low + (high - low) * np.exp(-t / (0.035 / punch))
    body = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / 0.16)
    click = highpass(noise(t.size), 2500) * np.exp(-t / 0.004) * 0.25 * punch
    return np.tanh(1.6 * (body + click)) * 0.55


def snare(tone: float = 190.0) -> np.ndarray:
    t = t_axis(0.3)
    body = np.sin(2 * np.pi * tone * t) * np.exp(-t / 0.05) * 0.5
    rattle = bandpass(noise(t.size), 1500, 9000) * np.exp(-t / 0.11) * 0.7
    return (body + rattle) * 0.6


def clap() -> np.ndarray:
    t = t_axis(0.35)
    env = np.zeros_like(t)
    for d in (0.0, 0.011, 0.022):
        env += np.where(t >= d, np.exp(-(t - d) / 0.006), 0)
    env += np.where(t >= 0.03, np.exp(-(t - 0.03) / 0.09), 0) * 0.6
    return bandpass(noise(t.size), 900, 5000) * env * 0.55


def snap() -> np.ndarray:
    t = t_axis(0.12)
    return bandpass(noise(t.size), 1800, 7000) * np.exp(-t / 0.012) * 0.5


def hat(open_: bool = False) -> np.ndarray:
    t = t_axis(0.45 if open_ else 0.09)
    return highpass(noise(t.size), 7500, 3) * np.exp(-t / (0.16 if open_ else 0.022)) * 0.32


def shaker() -> np.ndarray:
    t = t_axis(0.12)
    e = np.clip(t / 0.02, 0, 1) * np.exp(-np.maximum(t - 0.02, 0) / 0.03)
    return bandpass(noise(t.size), 4000, 12000) * e * 0.18


def tom(midi: float) -> np.ndarray:
    t = t_axis(0.6)
    f = hz(midi) * (1 + 0.6 * np.exp(-t / 0.03))
    return np.tanh(1.3 * np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / 0.22)) * 0.5


def bass(midi: float, dur: float, kind: str = "round") -> np.ndarray:
    n = int(dur * SR)
    t = np.arange(n) / SR
    f = hz(midi)
    if kind == "sub":
        x = np.sin(2 * np.pi * f * t)
    elif kind == "pluck":                       # a bright plucked bass: harmonics fade fast
        x = additive(f, dur, [1, 0.6, 0.4, 0.25, 0.15, 0.1], 0.35, 1.2)[:n] + 0.6 * np.sin(2 * np.pi * f * t)
    else:                                       # round: sine with a little drive
        x = np.tanh(2.2 * np.sin(2 * np.pi * f * t)) * 0.7 + 0.3 * np.sin(2 * np.pi * f / 2 * t)
    return x * adsr(n, 0.004, 0.25, 0.75, 0.04) * 0.5


def pad(notes: list[int], dur: float, bright: float = 2200.0) -> np.ndarray:
    """Detuned saws on every note, low-passed, slow in and out; stereo (2, n)."""
    n = int(dur * SR)
    out = np.zeros((2, n), np.float32)
    for m in notes:
        for side, cents in ((0, -7), (1, 7), (0, 3), (1, -3)):
            out[side] += saw(hz(m) * 2 ** (cents / 1200), dur, 24)[:n]
    out = lowpass(out, bright, 2)
    return out * adsr(n, min(0.6, dur / 3), 0.5, 0.9, min(0.8, dur / 3)) * (0.14 / max(1, len(notes)) ** 0.5)


def pluck(midi: float, dur: float = 0.6, tone: str = "glass") -> np.ndarray:
    f = hz(midi)
    if tone == "marimba":                      # wooden: a strong fundamental and a 4x overtone that dies fast
        x = additive(f, dur, [1, 0, 0, 0.35, 0, 0, 0, 0, 0, 0.1], 0.28, 2.5)
    elif tone == "keys":                       # an electric-piano-ish bell
        x = additive(f, dur, [1, 0.5, 0.2, 0.12, 0.06, 0.04, 0.02], 0.9, 0.8, detune=3)
        x += 0.15 * additive(f * 3.5, dur, [1], 0.12)
    else:                                      # glass: bright, quick
        x = additive(f, dur, [1, 0.45, 0.3, 0.2, 0.15, 0.1, 0.07, 0.05], 0.4, 1.5, detune=2)
    n = x.size
    return x * adsr(n, 0.002, 1.0, 1.0, 0.05) * 0.28


def riser(dur: float) -> np.ndarray:
    """Noise that opens up and a pitch sweep, getting louder to the end (stereo)."""
    n = int(dur * SR)
    t = np.arange(n) / SR
    p = t / dur
    chunks, out = 24, np.zeros(n, np.float32)
    raw = noise(n)
    edges = np.linspace(0, n, chunks + 1).astype(int)
    for i in range(chunks):                     # a low-pass that opens chunk by chunk, crossfaded
        a, b = max(0, edges[i] - 2400), min(n, edges[i + 1] + 2400)
        fc = 400 * (40 ** ((edges[i] + edges[i + 1]) / 2 / n))
        seg = lowpass(raw[a:b], fc, 2)
        w = np.ones(b - a, np.float32)
        ramp = min(2400, (b - a) // 2)
        if a > 0:
            w[:ramp * 2] = np.linspace(0, 1, ramp * 2)[: w[:ramp * 2].size]
        if b < n:
            w[-ramp * 2:] = np.linspace(1, 0, ramp * 2)
        out[a:b] += seg * w
    sweep = np.sin(2 * np.pi * np.cumsum(180 * 8 ** p) / SR) * 0.25
    x = (out * 0.35 + sweep) * p ** 2.2
    return np.stack([x * (1 - 0.15 * np.sin(9 * t)), x * (1 - 0.15 * np.cos(9 * t))]) * 0.6


def impact(length: float = 2.4) -> np.ndarray:
    """A low boom with a burst of noise on top, for a drop or a reveal."""
    t = t_axis(length)
    f = 38 + 90 * np.exp(-t / 0.08)
    boom = np.tanh(2.0 * np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / 0.7)) * 0.7
    crack = bandpass(noise(t.size), 300, 6000) * np.exp(-t / 0.12) * 0.45
    return (boom + crack) * 0.8


def reverb(x: np.ndarray, seconds: float = 1.8, mix: float = 0.25, bright: float = 6000) -> np.ndarray:
    """A plate-like tail: the sound convolved with decaying stereo noise."""
    n = int(seconds * SR)
    t = np.arange(n) / SR
    ir = np.stack([lowpass(noise(n), bright), lowpass(noise(n), bright)]) * np.exp(-t * 6.9 / seconds)
    ir[:, : int(0.012 * SR)] = 0                        # a short pre-delay
    ir /= np.sqrt((ir ** 2).sum(axis=1, keepdims=True))
    x2 = np.atleast_2d(x)
    if x2.shape[0] == 1:
        x2 = np.vstack([x2, x2])
    size = 1 << (x2.shape[1] + n).bit_length()
    wet = np.fft.irfft(np.fft.rfft(x2, size) * np.fft.rfft(ir, size), size)[:, : x2.shape[1]]
    return (x2 * (1 - mix) + wet * mix * 2.2).astype(np.float32)


def delay(x: np.ndarray, beat: float, feedback: float = 0.35, mix: float = 0.3) -> np.ndarray:
    """A ping-pong echo of a dotted eighth (stereo in, stereo out)."""
    d = int(beat * 0.75 * SR)
    out = x.copy()
    tap = x.copy()
    for k in range(1, 5):
        tap = np.roll(tap, d, axis=1) * feedback
        tap[:, :d] = 0
        out[k % 2] += tap[(k + 1) % 2] * mix * 2
    return out


# ---------------------------------------------------------------- the sequencer

@dataclass
class Bed:
    id: str
    title: str
    bpm: float
    bars: int
    chords: list[str]                      # one per bar, repeated if shorter
    sections: list[tuple[int, int, str, set]]   # (first bar, last bar exclusive, label, layers)
    mood: str
    use_for: str
    drop: int | None = None               # the bar a drop lands on (riser before it, impact on it)
    swing: float = 0.0
    patterns: dict = field(default_factory=dict)   # layer -> 16-step pattern ('x' hit, '.' rest, 'o' accent)
    tones: dict = field(default_factory=dict)      # instrument choices
    tail: float = 3.0                     # seconds after the last bar (the last chord rings out)


def steps(pattern: str):
    return [(i, c) for i, c in enumerate(pattern) if c not in ".-"]


DRUM_KIND = {"kick": "kick", "snare": "snare", "clap": "snare", "snap": "snare", "hat": "hat", "ohat": "hat",
             "shaker": "hat", "toms": "tom"}
DEFAULT_DRUMS = {"kick": "x...x...x...x...", "snare": "....x.......x...", "hat": "..x...x...x...x."}


def drum_hits(bed: Bed) -> list[dict]:
    """Every drum the bed plays, as a film reads hits (film.hits()): {at, kind, strength}, kind kick, snare (snare,
    clap, snap), hat (hats, shaker) or tom; strength 1 for an accent, less for a ghost note. Exact, from the patterns
    render() plays (tools/beats.py finds the same for a track it didn't make)."""
    beat = 60.0 / bed.bpm
    step = beat / 4
    pat = {**DEFAULT_DRUMS, **bed.patterns}
    out = []
    for b in range(bed.bars):
        lay = next((lay for s0, s1, _, lay in bed.sections if s0 <= b < s1), set())
        for name, kind in DRUM_KIND.items():
            if name not in lay:
                continue
            for i, c in steps(pat.get(name, "x.......x.....x." if name == "toms" else "")):
                swing = bed.swing * step if i % 2 and name != "toms" else 0
                g = 1.0 if c in "xo" else 0.6
                g *= 1.15 if c == "o" else (0.8 if name in ("hat", "shaker") and i % 4 else 1.0)
                out.append({"at": round(b * 4 * beat + i * step + swing, 4), "kind": kind, "strength": round(min(g, 1.0), 2)})
    return sorted(out, key=lambda h: (h["at"], h["kind"]))


def render(bed: Bed) -> tuple[np.ndarray, dict]:
    global _rng
    _rng = np.random.default_rng(sum(map(ord, bed.id)))     # each bed's own noise: the same whichever beds are built
    beat = 60.0 / bed.bpm
    bar = 4 * beat
    step = beat / 4
    total = bed.bars * bar + bed.tail
    n = int(total * SR)
    bus = {k: np.zeros((2, n), np.float32) for k in ("drums", "bass", "pad", "lead", "fx")}
    kicks: list[float] = []

    def put(name, x, at, pan=0.0, gain=1.0):
        i = int(round(at * SR))
        if i >= n:
            return
        x = np.atleast_2d(x).astype(np.float32)
        if i < 0:                                   # starts before the track: its tail only
            x, i = x[:, -i:], 0
        if x.shape[0] == 1:
            l, r = np.cos((pan + 1) * np.pi / 4), np.sin((pan + 1) * np.pi / 4)
            x = np.vstack([x[0] * l * 1.41, x[0] * r * 1.41])
        m = min(x.shape[1], n - i)
        bus[name][:, i:i + m] += x[:, :m] * gain

    def layers_at(b):
        for s0, s1, _, lay in bed.sections:
            if s0 <= b < s1:
                return lay
        return set()

    pat = {**DEFAULT_DRUMS, **bed.patterns}
    cache = {"kick": kick(bed.tones.get("kick_punch", 1.0)), "snare": snare(), "clap": clap(), "snap": snap(),
             "hat": hat(), "ohat": hat(True), "shaker": shaker()}
    for b in range(bed.bars):
        lay = layers_at(b)
        ch = bed.chords[b % len(bed.chords)]
        t0 = b * bar
        for name in ("kick", "snare", "clap", "snap", "hat", "ohat", "shaker"):
            if name not in lay:
                continue
            for i, c in steps(pat.get(name, "")):
                at = t0 + i * step + (bed.swing * step if i % 2 else 0)
                g = 1.0 if c in "xo" else 0.6
                g *= 1.15 if c == "o" else (0.8 if name in ("hat", "shaker") and i % 4 else 1.0)
                put("drums", cache[name], at, pan={"hat": 0.25, "ohat": 0.25, "shaker": -0.3, "snap": -0.1}.get(name, 0), gain=g)
                if name == "kick":
                    kicks.append(at)
        if "toms" in lay:
            for i, c in steps(pat.get("toms", "x.......x.....x.")):
                put("drums", tom(root(ch, 2) + 12 + (5 if i > 8 else 0)), t0 + i * step, gain=0.9)
        if "bass" in lay:
            kind = bed.tones.get("bass", "round")
            for i, c in steps(pat.get("bass", "x.......x.......")):
                length = pat.get("bass", "x.......x.......")[i + 1:] + "x"
                dur = (length.find("x") + 1 if "x" in length else 4) * step
                put("bass", bass(root(ch, 2) + (12 if c == "o" else 0), min(dur, 2 * beat) * 0.95, kind), t0 + i * step)
        if "pad" in lay:
            notes = chord(ch, bed.tones.get("pad_octave", 4))
            put("pad", pad(notes, bar + 0.8, bed.tones.get("pad_bright", 2200)), t0 - 0.05)
        if "arp" in lay:
            notes = chord(ch, bed.tones.get("arp_octave", 5))
            seq = pat.get("arp", "xxxxxxxxxxxxxxxx")
            order = bed.tones.get("arp_order", [0, 1, 2, 1])
            for j, (i, c) in enumerate(steps(seq)):
                m = notes[order[j % len(order)] % len(notes)]
                put("lead", pluck(m, 0.5, bed.tones.get("arp_tone", "glass")), t0 + i * step + (bed.swing * step if i % 2 else 0),
                    pan=0.35 * np.sin(j * 1.3), gain=0.9 if c == "x" else 0.6)
        if "keys" in lay:
            notes = chord(ch, bed.tones.get("keys_octave", 4))
            for i, c in steps(pat.get("keys", "x.......x.......")):
                for k, m in enumerate(notes):
                    put("lead", pluck(m, 1.6, "keys"), t0 + i * step + k * 0.012, pan=-0.2 + 0.2 * k, gain=0.6)
        if "bell" in lay:
            notes = chord(ch, 5)
            for i, c in steps(pat.get("bell", "x...............")):
                put("lead", pluck(notes[-1] + 12, 1.4, "keys"), t0 + i * step, pan=0.3, gain=0.5)
    hits = []
    if bed.drop:
        d = bed.drop * bar
        r = riser(2 * bar if bed.bpm < 110 else bar * 2)
        put("fx", r, d - r.shape[1] / SR)
        put("fx", impact(), d, gain=1.0)
        hits.append({"at": round(d, 4), "bar": bed.drop + 1, "kind": "drop", "what": "drop: a riser into an impact"})
    end = bed.bars * bar
    if bed.tones.get("end_hit", True):
        put("fx", impact(3.0) * 0.6, end)
        hits.append({"at": round(end, 4), "bar": bed.bars + 1, "kind": "end", "what": "the last hit (the end card's sting)"})
        lay = layers_at(bed.bars - 1)
        if "pad" in lay or bed.tones.get("end_pad", True):
            put("pad", pad(chord(bed.chords[0], 4), bed.tail, 1800), end)

    # sidechain: pads and bass duck under each kick, the pump of dance music
    if kicks and bed.tones.get("pump", 0.0):
        env = np.ones(n, np.float32)
        t = np.arange(int(0.3 * SR)) / SR
        dip = 1 - bed.tones["pump"] * np.exp(-t / 0.09)
        for k in kicks:
            i = int(k * SR)
            m = min(dip.size, n - i)
            env[i:i + m] = np.minimum(env[i:i + m], dip[:m])
        bus["pad"] *= env
        bus["bass"] *= env * 0.5 + 0.5
    lead = delay(bus["lead"], beat, 0.3, bed.tones.get("echo", 0.25))
    mix = (bus["drums"] * 0.9 + bus["bass"] * 0.9 + reverb(bus["pad"], 2.5, 0.35) + reverb(lead, 1.6, 0.25)
           + reverb(bus["fx"], 2.2, 0.2))
    mix = highpass(mix, 28, 2)
    mix = np.tanh(mix * 1.1) / np.tanh(1.1)            # soft clip: a gentle glue, no hard overs
    grid = {"id": bed.id, "title": bed.title, "mood": bed.mood, "use_for": bed.use_for, "bpm": bed.bpm,
            "first_beat": 0.0, "first_downbeat": 0.0, "beats_per_bar": 4, "bars": bed.bars,
            "duration": round(total, 3), "chords": [bed.chords[b % len(bed.chords)] for b in range(bed.bars)],
            "sections": [{"start": round(s0 * bar, 4), "end": round(min(s1, bed.bars) * bar, 4), "bar": s0 + 1, "label": lab}
                         for s0, s1, lab, _ in bed.sections],
            "drops": [{"at": round(bed.drop * bar, 4), "bar": bed.drop + 1}] if bed.drop else [],
            "hits": sorted(hits + drum_hits(bed), key=lambda h: h["at"]), "licence": "CC0-1.0 (made by tools/music.py)"}
    return mix, grid


# ---------------------------------------------------------------- the beds

ALL = {"kick", "snare", "hat", "bass", "pad", "arp"}

BEDS = [
    Bed("bright-118", "Bright", 118, 16, ["C", "G", "Am7", "F"],
        [(0, 4, "intro", {"pad", "arp", "shaker"}), (4, 8, "build", {"pad", "arp", "kick", "shaker", "bass"}),
         (8, 15, "drop", {"pad", "arp", "kick", "clap", "hat", "bass", "shaker"}), (15, 16, "outro", {"pad", "arp"})],
        mood="bright, optimistic product demo", use_for="product demos, hardware, feature tours (launch-idea, launch-hello)",
        drop=8, patterns={"clap": "....x.......x...", "arp": "x.xx.xx.x.xx.xx.", "bass": "x.....x.x.......",
                          "shaker": "xxxxxxxxxxxxxxxx"},
        tones={"arp_tone": "glass", "arp_order": [0, 2, 1, 2, 3], "pump": 0.35, "bass": "pluck"}),
    Bed("calm-84", "Calm", 84, 12, ["Dmaj7", "Bm7", "Gmaj7", "Aadd9"],
        [(0, 4, "intro", {"pad", "bell"}), (4, 8, "body", {"pad", "keys", "bass", "kick"}),
         (8, 11, "lift", {"pad", "keys", "bass", "kick", "shaker", "bell"}), (11, 12, "outro", {"pad", "bell"})],
        mood="calm, cinematic, spacious", use_for="model launches, thoughtful announcements (launch-horizon)",
        drop=None, patterns={"kick": "x.........x.....", "keys": "x.....x.....x...", "bass": "x...........x...",
                             "shaker": "..x...x...x...x.", "bell": "x.......x......."},
        tones={"bass": "sub", "pad_bright": 1600, "pad_octave": 3, "echo": 0.35}),
    Bed("playful-108", "Playful", 108, 16, ["F", "Dm7", "Bb", "C"],
        [(0, 2, "intro", {"arp", "snap"}), (2, 8, "body", {"arp", "snap", "kick", "bass", "pad"}),
         (8, 15, "lift", {"arp", "snap", "kick", "bass", "pad", "hat", "clap"}), (15, 16, "outro", {"arp", "pad"})],
        mood="friendly, playful, light", use_for="consumer features, friendly assistants (launch-agent)",
        drop=None, swing=0.18, patterns={"arp": "x.x.xx.x.x.xx.x.", "snap": "....x.......x...", "kick": "x..x..x...x.....",
                                         "bass": "x..x..x...x..o..", "clap": "....x.......x..x", "hat": "x.x.x.x.x.x.x.x."},
        tones={"arp_tone": "marimba", "arp_order": [0, 1, 2, 3, 2, 1], "bass": "pluck", "pad_bright": 1800}),
    Bed("tech-124", "Tech", 124, 18, ["Am", "Am", "F", "G"],
        [(0, 4, "intro", {"arp", "hat"}), (4, 10, "build", {"arp", "hat", "kick", "bass"}),
         (10, 17, "drop", {"arp", "hat", "ohat", "kick", "clap", "bass", "pad"}), (17, 18, "outro", {"arp", "pad"})],
        mood="technical, precise, cool", use_for="developer tools, 3D, glassy UI (launch-orbit, launch-glass)",
        drop=10, patterns={"arp": "xxxxxxxxxxxxxxxx", "bass": "x.xox.xox.xox.xo", "ohat": "..x...x...x...x.",
                          "hat": "xxxxxxxxxxxxxxxx", "clap": "....x.......x..."},
        tones={"arp_tone": "glass", "arp_octave": 5, "arp_order": [0, 1, 2, 3, 2, 1, 0, 2], "pump": 0.5, "bass": "round",
               "pad_bright": 3000}),
    Bed("teaser-96", "Teaser", 96, 12, ["Em", "Em", "C", "B"],
        [(0, 4, "intro", {"bass", "snap"}), (4, 8, "build", {"bass", "snap", "toms", "pad"}),
         (8, 11, "drop", {"bass", "kick", "snare", "hat", "pad", "toms"}), (11, 12, "outro", {"pad"})],
        mood="dark, tense, minimal", use_for="teasers, countdowns, monochrome reveals (launch-drop)",
        drop=8, patterns={"bass": "x.x.x.x.x.x.x.x.", "snap": "x...............", "toms": "x.......x.....x.",
                          "kick": "x.....x...x.....", "snare": "....x.......x..."},
        tones={"bass": "round", "pad_bright": 1200, "pad_octave": 3, "kick_punch": 1.3}),
    Bed("drive-128", "Drive", 128, 20, ["Dm", "Bb", "F", "C"],
        [(0, 4, "intro", {"kick", "hat", "bass"}), (4, 8, "build", {"kick", "hat", "bass", "arp", "pad"}),
         (8, 18, "drop", {"kick", "hat", "ohat", "clap", "bass", "arp", "pad"}), (18, 20, "outro", {"pad", "arp"})],
        mood="energetic, launch week", use_for="roundups, many announcements, fast cuts (launch-roundup)",
        drop=8, patterns={"bass": ".x.x.x.x.x.x.x.x", "ohat": "..x...x...x...x.", "clap": "....x.......x...",
                          "arp": "x.xx.xx.x.xx.xx."},
        tones={"arp_tone": "glass", "pump": 0.55, "bass": "round", "arp_order": [0, 2, 1, 2]}),
]


# ---------------------------------------------------------------- level and files

def loudness(wav: Path) -> float:
    """Integrated loudness (LUFS) by ffmpeg's ebur128."""
    r = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", str(wav), "-af", "ebur128", "-f", "null", "-"],
                       capture_output=True, text=True)
    m = re.findall(r"I:\s+(-?[\d.]+) LUFS", r.stderr)
    if not m:
        raise SystemExit("ffmpeg's ebur128 gave no loudness:\n" + r.stderr[-400:])
    return float(m[-1])


def write_wav(path: Path, x: np.ndarray):
    import wave
    pcm = (np.clip(x.T, -1, 1) * 32767).astype("<i2")
    with wave.open(str(path), "wb") as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(pcm.tobytes())


def build(bed: Bed, out_dir: Path = LIB) -> dict:
    mix, grid = render(bed)
    folder = out_dir / bed.id
    folder.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as td:
        wav = Path(td) / "raw.wav"
        peak = float(np.abs(mix).max()) or 1.0
        write_wav(wav, mix / peak * 0.5)
        gain = TARGET_LUFS - loudness(wav)
        level = mix / peak * 0.5 * 10 ** (gain / 20)
        over = float(np.abs(level).max())
        if over > 0.89:                                    # louder than -1 dBFS: a gentle limiter, not a clip
            level = np.tanh(level / over * 2.0) / np.tanh(2.0) * 0.89
        write_wav(wav, level)
        grid["loudness_lufs"] = round(loudness(wav), 1)
        subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", str(wav), "-c:a", "libvorbis", "-q:a", "5",
                        str(folder / "track.ogg")], check=True)
    (folder / "grid.json").write_text(json.dumps(grid, indent=1), encoding="utf-8")
    return grid


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    sub = ap.add_subparsers(dest="cmd", required=True)
    p = sub.add_parser("build")
    p.add_argument("ids", nargs="*")
    p.add_argument("--dir", type=Path, default=LIB)
    sub.add_parser("list")
    a = ap.parse_args(argv)
    if a.cmd == "build":
        for bed in BEDS:
            if a.ids and bed.id not in a.ids:
                continue
            g = build(bed, a.dir)
            print(f"{bed.id}: {g['bpm']} BPM, {g['bars']} bars, {g['duration']} s, {g['loudness_lufs']} LUFS"
                  + (f", drop at {g['drops'][0]['at']} s (bar {g['drops'][0]['bar']})" if g["drops"] else ""))
    else:
        for bed in BEDS:
            print(f"{bed.id:12} {bed.bpm:5g} BPM  {bed.bars} bars  drop {('bar ' + str(bed.drop + 1)) if bed.drop else '-':7}  "
                  f"{bed.mood}. For {bed.use_for}")


if __name__ == "__main__":
    main()
