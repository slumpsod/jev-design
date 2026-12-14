"""A track's beat grid: tempo, beats, bars, drops and sections, so a film's cuts and hits can land on the music.

    python tools/beats.py track.mp3                  # writes track.grid.json next to it and prints a summary
    python tools/beats.py track.mp3 --out grid.json
    python tools/beats.py film.mp4 --cuts 0.8,2.4    # how far each of those moments is from a beat
    python tools/beats.py film.mp4 --offset track.mp3 --at 0 --from 0   # how late the track plays in a rendered film

The grid also lists the track's hits (kicks, snares, hats: "hits" in grid.json; film.hits() in a film), found on the
percussive part of the sound with librosa's onset picking and backtracking (ISC; see hits() below).

A film uses the grid through film.music() (library/motion/core/motion.js): a track in library/music/ already has
one (made with it by tools/music.py); a client's track gets one here, saved as <track>.grid.json, which film.music
reads. Only numpy and ffmpeg are needed.

How it works (adapted from editast's music analyser, editast/analyzers/audio.py, MIT licence, Copyright (c) 2026
Pranav T; the notice is in tools/LICENSES/editast-MIT.txt). The algorithms are theirs; this is a numpy-only port
(no scipy), trimmed to what films need:

1. Onset strength: the spectral flux of a 64-band mel spectrogram (positive dB steps), with the bands below 180 Hz
   carrying half the weight so kicks set the pulse, not hi-hats; detrended over 1 s and scaled to unit variance.
2. Tempo: the envelope's autocorrelation, each lag scored by a broad prior around 120 BPM times a comb over the
   beat, half-bar and bar multiples; refined to a fraction of a frame from the multiples' peaks.
3. Beats: Ellis's dynamic programming tracker; the grid is compared with double and half tempo (equal-strength
   midpoints or kicks between the beats force double; halving needs alternate beats that really differ); beats are
   snapped to the sharpest onset within 40 ms and the tempo is re-fitted over all of them.
4. Downbeats: the beat phase with the strongest bar accent (bass level against its bar, plus how much the sound
   changes at that beat); drops add a small vote.
5. Drops and sections: sustained rises of full-band and bass level, moved to the sharpest one-beat jump and snapped
   to a beat; the track is split at drops and strong level changes and each part labelled intro, build, drop, break,
   body or outro.
"""
from __future__ import annotations

import argparse
import json
import math
import subprocess
import sys
from dataclasses import dataclass, field
from pathlib import Path

import numpy as np

SR = 22050.0
EPS = 1e-10
BASS_BAND = (30.0, 150.0)

# editast's defaults (their names), all tunable through analyse(..., **params)
DEFAULTS = dict(low_hz=180.0, low_share=0.5, detrend_window=1.0, bpm_center=120.0, bpm_sigma=0.8, family_sigma=1.5,
                bpm_min=60.0, bpm_max=200.0, min_grid_duration=2.0, min_clarity=0.1, tightness=100.0, trim_level=0.3,
                even_ratio=0.8, kick_ratio=0.4, snap_window=0.04, meter=4, downbeat_novelty=0.5, downbeat_drop_vote=0.3,
                energy_smooth=0.2, drop_window=2.0, drop_min_level=0.6, silence_level=0.04, drop_ratio=1.5,
                drop_min_gap=4.0, max_drops=3, min_section=1.5, min_silence=0.5, seg_window=2.0, seg_ratio=1.5,
                quiet_level=0.5, drop_keep=0.7, intro_level=0.25, silence_frame_db=-50.0, silence_db=-60.0)


# ---------------------------------------------------------------- numpy stand-ins for the scipy calls

def _odd(n: float) -> int:
    k = max(1, int(round(n)))
    return k if k % 2 else k + 1


def _pow2(x: float) -> int:
    return int(2 ** max(6, round(math.log2(max(x, 1.0)))))


def uniform1d(x: np.ndarray, size: int) -> np.ndarray:
    """Moving average over `size` samples, centred, edges repeated (scipy.ndimage.uniform_filter1d, mode nearest)."""
    x = np.asarray(x, np.float64)
    size = max(1, int(size))
    left = size // 2
    xp = np.pad(x, (left, size - 1 - left), mode="edge")
    cs = np.concatenate([[0.0], np.cumsum(xp)])
    return (cs[size:] - cs[:-size]) / size


def gaussian1d(x: np.ndarray, sigma: float) -> np.ndarray:
    """Gaussian smoothing, edges reflected (scipy.ndimage.gaussian_filter1d)."""
    r = int(4 * sigma + 0.5)
    k = np.exp(-0.5 * (np.arange(-r, r + 1) / sigma) ** 2)
    k /= k.sum()
    xp = np.pad(np.asarray(x, np.float64), r, mode="symmetric")
    return np.convolve(xp, k, mode="valid")


def maximum1d(x: np.ndarray, size: int, constant: bool = False) -> np.ndarray:
    """Moving maximum over `size` samples, centred (scipy.ndimage.maximum_filter1d; edges repeated, or 0 if constant)."""
    left = size // 2
    pad = (left, size - 1 - left)
    xp = np.pad(x, pad, mode="constant", constant_values=0) if constant else np.pad(x, pad, mode="edge")
    return np.lib.stride_tricks.sliding_window_view(xp, size).max(axis=1)


def find_peaks(x: np.ndarray, height: float | None = None, distance: int = 1) -> np.ndarray:
    """Local maxima (a plateau counts once, at its middle), at least `height`, at least `distance` apart (the taller
    wins), like scipy.signal.find_peaks."""
    x = np.asarray(x, np.float64)
    if x.size < 3:
        return np.zeros(0, int)
    d = np.diff(x)
    peaks = []
    i = 1
    while i < x.size - 1:
        if d[i - 1] > 0:
            j = i
            while j < x.size - 1 and d[j] == 0:
                j += 1
            if j < x.size - 1 and d[j] < 0:
                peaks.append((i + j) // 2)
            i = j + 1
        else:
            i += 1
    p = np.asarray(peaks, int)
    if height is not None and p.size:
        p = p[x[p] >= height]
    if distance > 1 and p.size > 1:
        keep = np.ones(p.size, bool)
        for k in np.argsort(-x[p], kind="stable"):
            if keep[k]:
                near = np.abs(p - p[k]) < distance
                near[k] = False
                keep[near] = False
        p = p[keep]
    return p


# ---------------------------------------------------------------- front end

def _hz_to_mel(f):
    return 2595.0 * np.log10(1.0 + np.asarray(f, float) / 700.0)


def _mel_to_hz(m):
    return 700.0 * (10.0 ** (np.asarray(m, float) / 2595.0) - 1.0)


def mel_filterbank(sr, n_fft, n_mels, fmin=30.0, fmax=None):
    fmax = min(fmax or sr / 2.0, sr / 2.0)
    freqs = np.fft.rfftfreq(n_fft, 1.0 / sr)
    edges = _mel_to_hz(np.linspace(_hz_to_mel(fmin), _hz_to_mel(fmax), n_mels + 2))
    lo, mid, hi = edges[:-2, None], edges[1:-1, None], edges[2:, None]
    fb = np.maximum(0.0, np.minimum((freqs - lo) / (mid - lo), (hi - freqs) / (hi - mid)))
    empty = fb.sum(axis=1) <= 0.0
    if empty.any():
        nearest = np.abs(freqs[None, :] - mid[empty]).argmin(axis=1)
        fb[np.flatnonzero(empty), nearest] = 1.0
    return fb.astype(np.float32), edges[1:-1]


def _spectral_frames(y, sr, n_fft, hop, fb, chunk=1024):
    n = 1 + y.size // hop
    frames = np.lib.stride_tricks.sliding_window_view(np.pad(y, n_fft // 2), n_fft)[::hop][:n]
    window = (0.5 - 0.5 * np.cos(2 * np.pi * np.arange(n_fft) / n_fft)).astype(np.float32)   # periodic Hann
    freqs = np.fft.rfftfreq(n_fft, 1.0 / sr)
    bass_bins = (freqs >= BASS_BAND[0]) & (freqs <= BASS_BAND[1])
    if not bass_bins.any():
        bass_bins[1] = True
    fb_t = np.ascontiguousarray(fb.T)
    mel = np.empty((n, fb.shape[0]), np.float32)
    bass = np.empty(n, np.float32)
    for i in range(0, n, chunk):
        spec = np.fft.rfft(frames[i:i + chunk] * window, axis=1)
        power = (spec.real ** 2 + spec.imag ** 2).astype(np.float32)
        mel[i:i + chunk] = power @ fb_t
        bass[i:i + chunk] = power[:, bass_bins].sum(axis=1)
    return mel, bass


def _db(power, top_db=80.0):
    db = 10.0 * np.log10(np.maximum(power, EPS))
    return np.maximum(db, db.max() - top_db)


def _band_weights(centers, low_hz, low_share):
    low = centers <= low_hz
    w = np.full(centers.size, 1.0 / centers.size)
    if 0 < low.sum() < centers.size and 0.0 < low_share < 1.0:
        w[low] = low_share / low.sum()
        w[~low] = (1.0 - low_share) / (~low).sum()
    return w.astype(np.float32)


def _flux(db, weights):
    prev = np.vstack([np.full((1, db.shape[1]), db.min()), db[:-1]])
    return (np.maximum(db - prev, 0.0) @ weights).astype(np.float32)


def _frame_rms(y, n_frames, frame, hop):
    yp = np.pad(y.astype(np.float64), frame // 2)
    cs = np.concatenate([[0.0], np.cumsum(yp * yp)])
    starts = np.arange(n_frames) * hop
    end = np.minimum(starts + frame, cs.size - 1)
    return np.sqrt(np.maximum(cs[end] - cs[np.minimum(starts, cs.size - 1)], 0.0) / frame).astype(np.float32)


@dataclass
class Features:
    hop_s: float
    env: np.ndarray
    env_db: float
    rms: np.ndarray
    bass: np.ndarray
    bass_db: np.ndarray
    mel_db: np.ndarray
    fine_env: np.ndarray
    fine_hop_s: float


def features(y, sr, p) -> Features:
    scale = sr / SR
    n_fft, hop = _pow2(2048 * scale), max(1, int(round(512 * scale)))
    hop_s = hop / sr
    fmax = min(11025.0, sr / 2.0)
    fb, centers = mel_filterbank(sr, n_fft, 64, 30.0, fmax)
    mel, bass_pow = _spectral_frames(y, sr, n_fft, hop, fb)
    mel_db = _db(mel)
    flux = _flux(mel_db, _band_weights(centers, p["low_hz"], p["low_share"]))
    trend = uniform1d(flux, _odd(p["detrend_window"] / hop_s))
    env = np.maximum(flux - trend, 0.0)
    env_db = float(env.std()) or 1.0
    env = env / env_db
    fine_fft, fine_hop = _pow2(512 * scale), max(1, hop // 4)
    fb_f, centers_f = mel_filterbank(sr, fine_fft, 40, 30.0, fmax)
    mel_f, _ = _spectral_frames(y, sr, fine_fft, fine_hop, fb_f)
    fine = _flux(_db(mel_f), _band_weights(centers_f, p["low_hz"], p["low_share"]))
    fine = np.convolve(fine, [0.25, 0.5, 0.25], mode="same").astype(np.float32)
    return Features(hop_s, env.astype(np.float32), env_db, _frame_rms(y, mel.shape[0], n_fft, hop),
                    np.sqrt(bass_pow).astype(np.float32), _db(bass_pow).astype(np.float32), mel_db.astype(np.float32),
                    fine, fine_hop / sr)


# ---------------------------------------------------------------- tempo

def _prior(bpm, p, sigma=None):
    sigma = p["bpm_sigma"] if sigma is None else sigma
    return np.exp(-0.5 * (np.log2(np.asarray(bpm, float) / p["bpm_center"]) / sigma) ** 2)


def _autocorr(x, max_lag):
    x = x.astype(np.float64) - x.mean()
    n = x.size
    size = 1 << (2 * n - 1).bit_length()
    spec = np.fft.rfft(x, size)
    r = np.fft.irfft(spec.real ** 2 + spec.imag ** 2, size)[: max_lag + 1]
    r /= n - np.arange(max_lag + 1)
    return r / r[0] if r[0] > 0 else np.zeros_like(r)


def _parabolic(r, i):
    a, b, c = r[i - 1], r[i], r[i + 1]
    den = a - 2.0 * b + c
    return float(np.clip(0.5 * (a - c) / den, -0.5, 0.5)) if den < 0 else 0.0


def _comb(r, lags):
    total = np.zeros(lags.size)
    count = np.zeros(lags.size)
    for k in (1, 2, 4):
        half = k // 2
        idx = k * lags[:, None] + np.arange(-half, half + 1)
        ok = idx[:, -1] < r.size
        total[ok] += r[idx[ok]].max(axis=1)
        count[ok] += 1
    return np.where(count >= 2, total / np.maximum(count, 1), -np.inf)


def _estimate_period(env, hop_s, p):
    lag_lo = 60.0 / (p["bpm_max"] * hop_s)
    lag_hi = 60.0 / (p["bpm_min"] * hop_s)
    max_lag = min(int(0.75 * env.size), int(4 * lag_hi) + 4)
    lags = np.arange(max(2, math.ceil(lag_lo)), min(math.floor(lag_hi), (max_lag - 1) // 2) + 1)
    if lags.size == 0:
        return float("nan"), 0.0
    r = _autocorr(env, max_lag)
    comb = _comb(r, lags)
    score = _prior(60.0 / (lags * hop_s), p, p["family_sigma"]) * np.maximum(comb, 0.0)
    if not np.any(score > 0):
        return float("nan"), 0.0
    i = int(np.argmax(score))
    best = int(lags[i])
    est, wts = [], []
    for k in (1, 2, 3, 4):
        c = k * best
        if c + k + 1 >= r.size:
            break
        j = c - k + int(np.argmax(r[c - k:c + k + 1]))
        if 0 < j < r.size - 1 and r[j] > 0 and r[j] >= max(r[j - 1], r[j + 1]):
            est.append((j + _parabolic(r, j)) / k)
            wts.append(r[j])
    period = float(np.average(est, weights=wts)) if est else float(best)
    return period, float(np.clip(comb[i], 0.0, 1.0))


# ---------------------------------------------------------------- beats

def _trim(local, beats, period, level):
    if beats.size < 3:
        return beats
    reach = max(1, int(round(period / 8.0)))
    near = maximum1d(local, 2 * reach + 1, constant=True)[beats]
    strong = near >= level * np.median(near)
    pairs = np.flatnonzero(strong[:-1] & strong[1:])
    return beats[pairs[0]:pairs[-1] + 2] if pairs.size else beats


def _track(local, period, tightness, trim_level):
    """Ellis (2007) dynamic programming beat tracker; beat frame indices, ascending."""
    n = local.size
    lo = max(1, int(round(period / 2.0)))
    hi = max(lo + 1, int(round(2.0 * period)))
    if n <= lo:
        return np.zeros(0, int)
    d = np.arange(lo, hi + 1)
    tx = -tightness * np.log(d / period) ** 2
    cum = local.astype(np.float64).copy()
    back = np.full(n, -1, np.int64)
    for t0 in range(lo, n, lo):            # every predecessor is >= lo frames back: a block of lo frames is independent
        ts = np.arange(t0, min(t0 + lo, n))
        prev = ts[:, None] - d[None, :]
        cand = np.where(prev >= 0, cum[np.maximum(prev, 0)] + tx, -np.inf)
        k = cand.argmax(axis=1)
        rows = np.arange(ts.size)
        cum[ts] = local[ts] + cand[rows, k]
        back[ts] = prev[rows, k]
    beats, t = [], int(np.argmax(cum))
    while t >= 0:
        beats.append(t)
        t = int(back[t])
    return _trim(local, np.asarray(beats[::-1], int), period, trim_level)


def _kick(f: Features) -> np.ndarray:
    """Bass power added over two frames (an attack spans about two hops): kicks, which a held bass note can't mask."""
    power = f.bass.astype(np.float64) ** 2
    rise = np.zeros_like(power)
    rise[2:] = power[2:] - power[:-2]
    return maximum1d(np.sqrt(np.maximum(rise, 0.0)), 3)


def _salience(env, frames):
    return float(env[np.clip(frames, 0, env.size - 1)].mean()) if frames.size else 0.0


def _beat_grid(f: Features, p):
    env, hop_s = f.env, f.hop_s
    if env.size * hop_s < p["min_grid_duration"]:
        return np.zeros(0, int), float("nan"), 0.0
    period, clarity = _estimate_period(env, hop_s, p)
    if not np.isfinite(period) or clarity < p["min_clarity"]:
        return np.zeros(0, int), float("nan"), clarity

    def track(per):
        return _track(gaussian1d(env, max(0.5, per / 32.0)), per, p["tightness"], p["trim_level"])

    beats = track(period)
    peak_env = maximum1d(env, 3)
    kick = _kick(f)
    for _ in range(2):                     # the metrical level: this grid against double and half tempo
        if beats.size < 4:
            break
        bpm = 60.0 / (period * hop_s)
        on = _salience(peak_env, beats)
        options = {period: float(_prior(bpm, p)) * on}
        if 2.0 * bpm <= p["bpm_max"]:
            mids = (beats[:-1] + beats[1:]) // 2
            off = _salience(peak_env, mids)
            kicked = _salience(kick, mids) >= p["kick_ratio"] * _salience(kick, beats) > 0
            options[period / 2.0] = (np.inf if off >= p["even_ratio"] * on or kicked
                                     else float(_prior(2.0 * bpm, p)) * 0.5 * (on + off))
        if bpm / 2.0 >= p["bpm_min"]:
            alt = [beats[0::2], beats[1::2]]
            sal = [_salience(peak_env, a) for a in alt]
            strong = int(np.argmax(sal))
            kicked = _salience(kick, alt[1 - strong]) >= p["kick_ratio"] * _salience(kick, alt[strong]) > 0
            if sal[1 - strong] < p["even_ratio"] * sal[strong] and not kicked:
                options[period * 2.0] = float(_prior(bpm / 2.0, p)) * sal[strong]
        best = max(options, key=options.__getitem__)
        if best == period:
            break
        period = best
        beats = track(period)
    return beats, period, clarity


def _snap(times, fine, fine_hop_s, window_s):
    if times.size == 0:
        return times
    w = max(1, int(round(window_s / fine_hop_s)))
    pos = np.clip(np.round(times / fine_hop_s).astype(int)[:, None] + np.arange(-w, w + 1), 0, fine.size - 1)
    vals = fine[pos]
    k = vals.argmax(axis=1)
    peak = vals[np.arange(times.size), k]
    real = peak >= 0.3 * np.median(peak)
    return np.where(real, pos[np.arange(times.size), k] * fine_hop_s, times)


def _fit_period(times, period_s):
    """Beat index against time, a straight line fitted robustly: the period. Also returns the line's beat-0 time."""
    if times.size < 4:
        return period_s, float(times[0]) if times.size else 0.0
    steps = np.maximum(1.0, np.round(np.diff(times) / period_s))
    k = np.concatenate([[0.0], np.cumsum(steps)])
    a = np.column_stack([k, np.ones_like(k)])
    keep = np.ones(times.size, bool)
    slope, icpt = period_s, float(times[0])
    for _ in range(2):
        (slope, icpt), *_ = np.linalg.lstsq(a[keep], times[keep], rcond=None)
        resid = np.abs(times - (slope * k + icpt))
        keep = resid <= max(3.0 * 1.4826 * np.median(resid), 0.01)
        if keep.sum() < 4:
            break
    if abs(slope / period_s - 1.0) >= 0.05:
        return period_s, float(times[0])
    return float(slope), float(icpt)


def _steady_grid(beats: np.ndarray, period_s: float) -> tuple[float, float]:
    """One steady grid (period, and the time of a beat, in seconds) for the whole track from the tracked beats. The
    tracker can slip half a beat for a section where the off-beats are busy (an off-beat bass, open hats), and a
    least-squares line through every beat is then dragged off; production music keeps one tempo, so the grid that
    the most beats agree with (within an eighth of a beat) is found first, by trying periods within 0.6% and every
    phase, and the line is then fitted to the beats that agree with it."""
    best = (-1, period_s, float(beats[0]))
    for per in period_s * np.linspace(0.994, 1.006, 61):
        for ph in np.linspace(0, per, 32, endpoint=False):
            r = (beats - ph) / per
            agree = int((np.abs(r - np.round(r)) < 0.125).sum())
            if agree > best[0]:
                best = (agree, per, ph)
    _, per, ph = best
    r = (beats - ph) / per
    inl = np.abs(r - np.round(r)) < 0.125
    k = np.round(r[inl])
    if inl.sum() < 4:
        return per, ph
    a = np.column_stack([k, np.ones_like(k)])
    keep = np.ones(k.size, bool)
    for _ in range(2):
        (slope, icpt), *_ = np.linalg.lstsq(a[keep], beats[inl][keep], rcond=None)
        resid = np.abs(beats[inl] - (slope * k + icpt))
        keep = resid <= max(3.0 * 1.4826 * np.median(resid), 0.008)
        if keep.sum() < 4:
            break
    return float(slope), float(icpt)


def _downbeat_phase(beat_frames, f: Features, meter, drop_beats, p):
    if beat_frames.size < meter:
        return 0
    n = f.bass_db.size
    level = f.bass_db[np.clip(beat_frames[:, None] + np.arange(-1, 3), 0, n - 1)].max(axis=1)
    level = level - uniform1d(level.astype(np.float64), meter)
    bounds = np.concatenate([beat_frames, [min(n, 2 * beat_frames[-1] - beat_frames[-2])]])
    bounds = np.clip(bounds, 0, n - 1)
    seg = np.stack([f.mel_db[a:max(b, a + 1)].mean(axis=0) for a, b in zip(bounds[:-1], bounds[1:])])
    novelty = np.zeros(beat_frames.size)
    novelty[1:] = np.sqrt(np.mean((seg[1:] - seg[:-1]) ** 2, axis=1))

    def z(x):
        return (x - x.mean()) / x.std() if x.std() > 0 else np.zeros_like(x)

    accent = z(level) + p["downbeat_novelty"] * z(novelty)
    score = np.array([np.median(accent[ph::meter]) for ph in range(meter)])
    for j in drop_beats:
        score[j % meter] += p["downbeat_drop_vote"] / len(drop_beats)
    return int(np.argmax(score))


# ---------------------------------------------------------------- drops and sections

def _smooth_norm(x, seconds, hop_s):
    s = uniform1d(x.astype(np.float64), _odd(seconds / hop_s))
    ref = np.percentile(s, 95)
    return np.clip(s / ref, 0.0, 1.0) if ref > 0 else np.zeros_like(s)


def _window_means(x, w):
    n = x.size
    cs = np.concatenate([[0.0], np.cumsum(x)])
    t = np.arange(n)
    a, b = np.maximum(t - w, 0), np.minimum(t + w, n)
    before = (cs[t] - cs[a]) / np.maximum(t - a, 1)
    after = (cs[b] - cs[t]) / np.maximum(b - t, 1)
    valid = (t - a >= w / 2) & (b - t >= w / 2)
    return before, after, valid


def _nearest(values, t):
    return float(values[np.argmin(np.abs(values - t))]) if values.size else None


def _step_onset(rms, bass, beat_s, hop_s):
    w = max(2, int(round(max(beat_s, 0.25) / hop_s)))
    out = np.zeros(rms.size)
    for x, weight in ((bass, 1.0), (rms, 0.5)):
        ref = float(np.percentile(x, 95)) or 1.0
        before, after, _ = _window_means(x.astype(np.float64) / ref, w)
        out += weight * np.log((after + 0.02) / (before + 0.02))
    return out


def _drops(level, bass, step, hop_s, duration, beats, p):
    window = min(p["drop_window"], duration / 4.0)
    if window < 1.0:
        return []
    w = int(round(window / hop_s))
    eps = 0.02
    e_before, e_after, valid = _window_means(level, w)
    b_before, b_after, _ = _window_means(bass, w)
    r_e = (e_after + eps) / (e_before + eps)
    r_b = (b_after + eps) / (b_before + eps)
    score = np.sqrt(r_e * r_b)
    loudest = e_after[valid].max() if valid.any() else 0.0
    ok = (valid & (r_e > 1.1) & (r_b > 1.1) & (e_after >= p["drop_min_level"] * loudest)
          & (e_before >= p["silence_level"]))
    score = np.where(ok, score, 0.0)
    peaks = find_peaks(score, height=p["drop_ratio"], distance=max(1, int(round(p["drop_min_gap"] / hop_s))))
    peaks = sorted(peaks, key=lambda i: -score[i])[: int(p["max_drops"])]
    out = []
    for i in peaks:
        lo, hi = max(0, i - w), min(step.size, i + w + 1)
        t = (lo + int(np.argmax(step[lo:hi]))) * hop_s
        anchor = _nearest(beats, t)
        if anchor is not None and abs(anchor - t) <= 0.5:
            t = anchor
        if all(abs(t - d["at"]) >= 0.5 * p["drop_min_gap"] for d in out):
            out.append({"at": round(float(t), 4), "strength": round(float(r_e[i]), 2)})
    return sorted(out, key=lambda d: d["at"])


@dataclass
class _Seg:
    start: float
    end: float
    level: float = 0.0
    silent: bool = False
    drop: bool = False
    label: str = "body"


def _runs(mask):
    d = np.diff(np.concatenate([[0], mask.astype(np.int8), [0]]))
    return list(zip(np.flatnonzero(d == 1).tolist(), np.flatnonzero(d == -1).tolist()))


def _sections(energy, level, silent, hop_s, duration, drops, beats, p):
    min_len = p["min_section"]
    min_sil = int(round(p["min_silence"] / hop_s))
    sil = [(a * hop_s, min(b * hop_s, duration)) for a, b in _runs(silent) if b - a >= min_sil]
    sounds, pos = [], 0.0
    for a, b in sil:
        if a > pos:
            sounds.append((pos, a))
        pos = b
    if pos < duration:
        sounds.append((pos, duration))
    w = int(round(min(p["seg_window"], duration / 4.0) / hop_s))
    changes = []
    if w >= 4:
        before, after, valid = _window_means(level, w)
        step = np.where(valid, np.abs(np.log((after + 0.02) / (before + 0.02))), 0.0)
        for i in find_peaks(step, height=math.log(p["seg_ratio"]), distance=max(1, int(round(min_len / hop_s)))):
            t = i * hop_s
            snap = _nearest(beats, t)
            changes.append((snap if snap is not None and abs(snap - t) <= 0.3 else t, step[i]))
    segs = [_Seg(a, b, silent=True) for a, b in sil]
    drop_times = [d["at"] for d in drops]
    for a, b in sounds:
        cuts = [t for t in drop_times if a + 0.05 < t < b - 0.05]
        for t, _ in sorted(changes, key=lambda c: -c[1]):
            if a + min_len <= t <= b - min_len and all(abs(t - c) >= min_len for c in cuts):
                cuts.append(t)
        edges = [a, *sorted(cuts), b]
        for s, e in zip(edges[:-1], edges[1:]):
            segs.append(_Seg(s, e, drop=any(abs(s - t) < 0.05 for t in drop_times)))
    segs.sort(key=lambda s: s.start)
    for s in segs:
        f0, f1 = int(round(s.start / hop_s)), max(int(round(s.end / hop_s)), int(round(s.start / hop_s)) + 1)
        s.level = float(energy[f0:f1].mean()) if f0 < energy.size else 0.0
    _label(segs, drops, p)
    merged = []
    for s in segs:
        if merged and merged[-1].label == s.label:
            m = merged[-1]
            total = (m.end - m.start) + (s.end - s.start)
            m.level = (m.level * (m.end - m.start) + s.level * (s.end - s.start)) / max(total, EPS)
            m.end = s.end
        else:
            merged.append(s)
    return [{"start": round(s.start, 3), "end": round(s.end, 3), "label": s.label, "energy": round(s.level, 2)}
            for s in merged if s.end > s.start]


def _label(segs, drops, p):
    sound = [s for s in segs if not s.silent]
    if not sound:
        return
    ref = max(s.level for s in sound) or 1.0
    first_drop = drops[0]["at"] if drops else None
    first = next((k for k, s in enumerate(sound) if s.drop), None)
    opening = 0
    if first is not None:
        while opening < first - 1 and sound[opening].level >= p["drop_keep"] * sound[first].level:
            opening += 1
    drop_level, built = None, False
    for k, s in enumerate(sound):
        if first_drop is not None and s.start < first_drop - 0.05:
            if k < opening:
                s.label, drop_level = "drop", s.level
            elif drop_level is not None:
                s.label = "break"
            elif s.level >= p["intro_level"] * ref:
                s.label, built = "build", True
            else:
                s.label = "break" if built else "intro"
        elif s.drop:
            s.label, drop_level = "drop", s.level
        elif drop_level is not None:
            s.label = "drop" if s.level >= p["drop_keep"] * drop_level else "break"
        else:
            s.label = "body" if s.level >= p["quiet_level"] * ref else "break"
    loud = [k for k, s in enumerate(sound) if s.label in ("drop", "body")]
    if loud:
        for s in sound[loud[-1] + 1:]:
            s.label = "outro"
        if first_drop is None:
            for s in sound[:loud[0]]:
                s.label = "intro"
    for k in range(1, len(sound) - 1):
        s, nxt = sound[k], sound[k + 1]
        if s.label == "break" and nxt.drop and sound[k - 1].label == "break" and s.level > sound[k - 1].level:
            s.label = "build"
    for s in segs:
        if s.silent:
            s.label = "silence"


# ---------------------------------------------------------------- the analysis

def load(path, sr=SR) -> np.ndarray:
    """Any audio or video file's sound as mono float32 at sr (ffmpeg)."""
    r = subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-i", str(path), "-vn", "-ac", "1", "-ar", str(int(sr)),
                        "-f", "f32le", "-"], capture_output=True)
    if r.returncode:
        raise SystemExit(f"ffmpeg could not read {path}: {r.stderr.decode(errors='replace')[-300:]}")
    return np.frombuffer(r.stdout, np.float32).copy()


def analyse(y: np.ndarray, sr: float = SR, **params) -> dict:
    """The grid of mono audio y: {bpm, first_beat, beats_per_bar, beats, downbeats, drops, sections, confidence,
    duration}. tempo: roughly the tempo a listener hears, to choose between half and double speed. bpm and
    first_beat describe a steady grid (beat n at first_beat + n * 60 / bpm); beats are the
    beats as heard (they can drift from it if the track's tempo moves). No steady pulse: bpm is None."""
    p = {**DEFAULTS, **{k: v for k, v in params.items() if k not in ("tempo", "hits")}}
    y = np.nan_to_num(np.asarray(y, np.float32).ravel())
    duration = y.size / sr
    out = {"bpm": None, "first_beat": None, "beats_per_bar": int(p["meter"]), "beats": [], "downbeats": [], "drops": [],
           "sections": [], "confidence": 0.0, "duration": round(duration, 3)}
    if y.size:
        y = y - y.mean()
    if y.size < _pow2(2048 * sr / SR) or np.sqrt(np.mean(y.astype(np.float64) ** 2)) < 10 ** (p["silence_db"] / 20):
        return out
    f = features(y, sr, p)
    hop_s = f.hop_s
    energy = _smooth_norm(f.rms, p["energy_smooth"], hop_s)
    beat_frames, period, clarity = _beat_grid(f, p)
    beats, bpm, first = np.zeros(0), None, None
    if beat_frames.size >= 2:
        beats = _snap(beat_frames * hop_s, f.fine_env, f.fine_hop_s, p["snap_window"])
        period_s = period * hop_s
        keep = np.concatenate([[True], np.diff(beats) >= 0.5 * period_s])
        beats, beat_frames = beats[keep], beat_frames[keep]
        tempo = params.get("tempo")
        while tempo and 60.0 / period_s > tempo * 1.41 and beats.size >= 8:   # heard at half this speed: every other beat
            kick, pk = _kick(f), maximum1d(f.env, 3)
            alt = [beat_frames[0::2], beat_frames[1::2]]
            score = [_salience(kick, a) / (_salience(kick, beat_frames) or 1) + _salience(pk, a) / (_salience(pk, beat_frames) or 1)
                     for a in alt]
            k = int(np.argmax(score))
            beat_frames, beats, period_s, period = alt[k], beats[k::2], period_s * 2, period * 2
        while tempo and 60.0 / period_s < tempo / 1.41 and beats.size >= 2:  # heard at double: add the midpoints
            mids = (beats[:-1] + beats[1:]) / 2
            beats = np.sort(np.concatenate([beats, mids]))
            beat_frames = np.round(beats / hop_s).astype(int)
            period_s, period = period_s / 2, period / 2
        per, t0 = _steady_grid(beats, period_s)
        bpm = 60.0 / per
        first = max(0.0, t0 - per * math.floor(t0 / per + 0.05))      # the steady grid's first beat in the track
        # the beats: the steady grid from the first heard beat to the last
        k0, k1 = math.floor((beats[0] - first) / per + 0.5), math.floor((beats[-1] - first) / per + 0.5)
        beats = first + np.arange(k0, k1 + 1) * per
        beat_frames = np.round(beats / hop_s).astype(int)
    level_s = max(p["energy_smooth"], 60.0 / bpm if bpm else 0.5)
    level = _smooth_norm(f.rms, level_s, hop_s)
    step = _step_onset(f.rms, f.bass, 60.0 / bpm if bpm else 0.5, hop_s)
    drops = _drops(level, _smooth_norm(f.bass, level_s, hop_s), step, hop_s, duration, beats, p)
    meter = int(p["meter"])
    downbeats = []
    if beats.size:
        drop_beats = [int(np.argmin(np.abs(beats - d["at"]))) for d in drops]
        phase = _downbeat_phase(beat_frames, f, meter, drop_beats, p)
        downbeats = beats[phase::meter].tolist()
    smooth_rms = uniform1d(f.rms, _odd(p["energy_smooth"] / hop_s))
    silent = (energy < p["silence_level"]) | (smooth_rms < 10 ** (p["silence_frame_db"] / 20))
    out.update(bpm=round(bpm, 3) if bpm else None, first_beat=round(first, 4) if first is not None else None,
               beats=[round(float(b), 4) for b in beats], downbeats=[round(float(b), 4) for b in downbeats],
               drops=drops, sections=_sections(energy, level, silent, hop_s, duration, drops, beats, p),
               confidence=round(float(np.clip(clarity, 0, 1)), 3))
    if params.get("hits", True):
        out["hits"] = hits(y, sr, out["beats"])
    if downbeats and bpm:                   # the steady grid's first beat, moved to a downbeat (bar 1, beat 1)
        per = 60.0 / bpm
        k = round((downbeats[0] - out["first_beat"]) / per) % meter
        out["first_downbeat"] = round(out["first_beat"] + k * per, 4)
    return out


# ---------------------------------------------------------------- hits: the kicks, snares and hats of any track

# Which drum drives which move (from video-shotcraft's beat-sync notes, Apache-2.0): a kick is an impact or a slam,
# a snare is a swap or a flash cut, hats say how busy the small movements may be. Bands in Hz; a snare needs its body
# and its crack together.
HIT_BANDS = {"kick": [(40.0, 160.0)], "snare": [(150.0, 500.0), (1000.0, 3000.0)], "hat": [(6000.0, 11000.0)]}
HIT_WAIT = {"kick": 0.09, "snare": 0.09, "hat": 0.05}     # s: no second hit of a kind closer than this


def _median_filter(x: np.ndarray, size: int, axis: int, chunk: int = 512) -> np.ndarray:
    """A running median of a 2-D array along one axis (edges repeat), in chunks to keep memory small."""
    x = np.moveaxis(x, axis, -1)
    pad = size // 2
    xp = np.pad(x, [(0, 0)] * (x.ndim - 1) + [(pad, pad)], mode="edge")
    out = np.empty_like(x)
    for i in range(0, x.shape[0], chunk):
        out[i:i + chunk] = np.median(np.lib.stride_tricks.sliding_window_view(xp[i:i + chunk], size, axis=-1), axis=-1)
    return np.moveaxis(out, -1, axis)


def percussive(power: np.ndarray, hop_s: float, bin_hz: float) -> np.ndarray:
    """The percussive part of a power spectrogram [frames, bins] (Fitzgerald's median-filtering separation, as in
    librosa.decompose.hpss, ISC): a sustained sound is smooth across time, a hit is smooth across frequency; each bin
    keeps the share P^2 / (H^2 + P^2) of its power."""
    h = _median_filter(power, _odd(0.2 / hop_s), axis=0)          # across 0.2 s of time
    q = _median_filter(power, _odd(400.0 / bin_hz), axis=1)       # across 400 Hz
    mask = q * q / np.maximum(h * h + q * q, EPS)
    return power * mask


def peak_pick(env: np.ndarray, hop_s: float, delta: float = 0.07, wait: float = 0.03) -> np.ndarray:
    """Onset frames of an envelope normalised to 0..1, as librosa.onset.onset_detect picks them (ISC; its settings
    came from a large search): the frame is the largest of the last 30 ms, at least delta over the mean of the
    100 ms either side, and `wait` s after the last onset."""
    pre_max, pre_avg, post_avg = max(1, round(0.03 / hop_s)), max(1, round(0.10 / hop_s)), max(1, round(0.10 / hop_s)) + 1
    w = max(1, round(wait / hop_s))
    cs = np.concatenate([[0.0], np.cumsum(env, dtype=np.float64)])
    n = env.size
    out, last = [], -w - 1
    for i in range(1, n - 1):
        lo = max(0, i - pre_max)
        if env[i] < env[lo:i + 2].max() or env[i] <= 0:
            continue
        a, b = max(0, i - pre_avg), min(n, i + post_avg)
        if env[i] < (cs[b] - cs[a]) / (b - a) + delta or i - last <= w:
            continue
        out.append(i)
        last = i
    return np.array(out, int)


def backtrack(frames: np.ndarray, energy: np.ndarray) -> np.ndarray:
    """Each onset moved back to the energy minimum just before it (librosa.onset.onset_backtrack, ISC): where the
    sound starts to rise, which is where a cut should land (a cut on the peak is late)."""
    minima = np.flatnonzero((energy[1:-1] <= energy[:-2]) & (energy[1:-1] < energy[2:])) + 1
    minima = np.concatenate([[0], minima])
    idx = np.searchsorted(minima, frames, side="right") - 1
    return minima[np.clip(idx, 0, minima.size - 1)]


HIT_OWN = 0.08         # a hit's band must jump by this share of its loudest jumps (linear power) to be its hit
# Each kind's floors, measured on our six beds (tools/music.py, where every drum's time is known): what a real hit of the
# kind reaches and a bass note, a pluck or another drum's spill doesn't. own: the band's jump (as HIT_OWN); strength:
# the onset envelope at the hit; flat: how noise-like the 1-8 kHz jump is (a snare or clap is noise, a pluck a tone).
HIT_FLOOR = {"kick": {"own": 0.2, "strength": 0.5}, "snare": {"own": 0.15, "strength": 0.55, "flat": 0.01},
             "hat": {"own": HIT_OWN, "strength": 0.2}}
ATTACK_HOP = 64        # samples between looks at the loudness, for a hit's start (2.9 ms at 22.05 kHz)
ATTACK_WINDOW = 256    # samples of sound each look measures (11.6 ms)


def _attacks(y: np.ndarray, sr: float) -> tuple[np.ndarray, float]:
    """How fast the loudness rises, every ATTACK_HOP samples: the change in dB of the loudness of the ATTACK_WINDOW
    samples ending there. The window trails, so a hit's steepest rise is the first step after it starts; it is long
    enough that a low note doesn't flicker in it."""
    y = y.astype(np.float64)
    cs = np.concatenate([[0.0], np.cumsum(y * y)])
    ends = np.arange(ATTACK_HOP, y.size + 1, ATTACK_HOP)
    e = np.sqrt(np.maximum(cs[ends] - cs[np.maximum(ends - ATTACK_WINDOW, 0)], 0.0) / ATTACK_WINDOW)
    db = 20 * np.log10(np.maximum(e, 1e-6))
    return np.diff(db, prepend=db[:1]), ATTACK_HOP / sr


def _attack_near(attack, t: float) -> float:
    """Where a hit starts: the steepest rise of the loudness in the 60 ms before the spectral frame that found it
    (the frame is 46 ms long, so it sees a hit before it starts and peaks after), the way librosa's backtracking moves
    an onset back to where its energy starts to rise (ISC)."""
    rise, step = attack
    a, b = max(0, int((t - 0.06) / step)), min(rise.size, int((t + 0.03) / step) + 1)
    if b <= a:
        return t
    return (a + int(np.argmax(rise[a:b]))) * step       # the step ending where the rise is steepest starts at the hit


def _hit_shape(power: np.ndarray, freqs: np.ndarray, pk: int, hop_s: float) -> dict:
    """What a hit sounds like: flat (how noise-like its 1-8 kHz spectrum is, 0 tonal .. 1 white noise, as the jump at
    the hit) and low_decay (the 40-160 Hz power 0.1 s after the hit against at it: a kick dies, a bass note holds)."""
    j = min(power.shape[0] - 1, pk + 1)
    jump = np.maximum(power[j] - power[max(0, pk - 3)], 0.0)
    mid = (freqs >= 1000) & (freqs < 8000)
    x = jump[mid] + EPS
    flat = float(np.exp(np.log(x).mean()) / x.mean()) if mid.any() else 0.0
    low = (freqs >= 40) & (freqs < 160)
    later = min(power.shape[0] - 1, pk + max(1, round(0.1 / hop_s)))
    decay = float(power[later, low].sum() / max(power[pk:pk + 3, low].sum(axis=1).max(), EPS)) if low.any() else 0.0
    return {"flat": round(flat, 3), "low_decay": round(decay, 3)}


def hits(y: np.ndarray, sr: float = SR, beats=(), min_strength: float = 0.2, explain: bool = False) -> list[dict]:
    """The track's hits: [{at, kind (kick | snare | hat), strength 0..1, beat}], at being where the hit starts.
    Found on the percussive part only, so a chord change or a sung vowel is not a hit. beat: the nearest beat's
    index in `beats` and how far off it is (beats), when beats are given."""
    n_fft, hop = _pow2(1024 * sr / SR), max(1, int(round(256 * sr / SR)))
    hop_s, bin_hz = hop / sr, sr / n_fft
    if y.size < n_fft:
        return []
    frames = np.lib.stride_tricks.sliding_window_view(np.pad(y, n_fft // 2), n_fft)[::hop]
    window = (0.5 - 0.5 * np.cos(2 * np.pi * np.arange(n_fft) / n_fft)).astype(np.float32)
    power = np.empty((frames.shape[0], n_fft // 2 + 1), np.float32)
    for i in range(0, frames.shape[0], 2048):
        sp = np.fft.rfft(frames[i:i + 2048] * window, axis=1)
        power[i:i + 2048] = sp.real ** 2 + sp.imag ** 2
    perc = percussive(power, hop_s, bin_hz)
    freqs = np.fft.rfftfreq(n_fft, 1.0 / sr)
    loud = np.log1p(1000.0 * perc / max(float(perc.max()), EPS))
    flux = np.maximum(np.diff(loud, axis=0, prepend=loud[:1]), 0.0)          # to find hits (soft ones too)
    lin = np.maximum(np.diff(perc, axis=0, prepend=perc[:1]), 0.0)           # to tell whose hit it is
    spec = np.fft.rfft(y.astype(np.float64))
    sfreq = np.fft.rfftfreq(y.size, 1.0 / sr)
    full_attack = _attacks(y, sr)
    beats = np.asarray(beats, float)
    out = []
    for kind, bands in HIT_BANDS.items():
        envs, own = [], []
        for lo, hi in bands:
            sel = (freqs >= lo) & (freqs < min(hi, sr / 2))
            if not sel.any():
                break
            e = np.convolve(flux[:, sel].mean(axis=1), [0.25, 0.5, 0.25], mode="same")
            envs.append(e / max(float(np.percentile(e, 99.5)), EPS))
            m = np.convolve(lin[:, sel].sum(axis=1), [0.25, 0.5, 0.25], mode="same")
            own.append(m / max(float(np.percentile(m, 99.5)), EPS))
        if len(envs) != len(bands):
            continue
        # every band of the kind at once (a snare is its body and its crack together)
        env = np.clip(np.exp(np.mean([np.log(np.maximum(e, 1e-6)) for e in envs], axis=0)), 0.0, 1.0)
        mine = np.min(own, axis=0)
        # where each hit starts: a kick or snare on the whole sound (a band filter rings before a low hit, by 50 ms on
        # a kick), a hat on its own band (it is too quiet to show in the whole, and a high band barely rings)
        if kind == "hat":
            band = np.zeros(sfreq.size, bool)
            for lo, hi in bands:
                band |= (sfreq >= lo) & (sfreq < hi)
            attack = _attacks(np.fft.irfft(spec * band, y.size).astype(np.float32), sr)
        else:
            attack = full_attack
        for pk in peak_pick(env, hop_s, wait=HIT_WAIT[kind]):
            # the band's own power must have jumped too: a loud kick leaks a little into every band, and on a log scale
            # that little looks like a hat
            near = mine[max(0, pk - 2):pk + 3].max()
            if env[pk] < min_strength or near < HIT_OWN:
                continue
            h = {"at": round(_attack_near(attack, pk * hop_s), 4), "kind": kind, "strength": round(float(env[pk]), 2)}
            f = _hit_shape(power, freqs, pk, hop_s)
            f["own"] = round(float(near), 3)
            if explain:
                h["shape"] = f
            fl = HIT_FLOOR[kind]
            if f["own"] < fl["own"] or h["strength"] < fl["strength"] or f["flat"] < fl.get("flat", 0.0):
                if not explain:
                    continue
                h["rejected"] = True
            if beats.size >= 2:
                k = int(np.argmin(np.abs(beats - h["at"])))
                per = float(np.median(np.diff(beats)))
                h["beat"] = [k, round(float((h["at"] - beats[k]) / per), 2)]
            out.append(h)
    # a hat on a kick or a snare is part of that hit (a snare's noise reaches the hat band), not a hat of its own
    big = np.array(sorted(h["at"] for h in out if h["kind"] != "hat"))
    if big.size:
        out = [h for h in out if h["kind"] != "hat" or np.abs(big - h["at"]).min() > 0.03]
    return sorted(out, key=lambda h: h["at"])


def audio_offset(film, track, at: float = 0.0, frm: float = 0.0, span: float = 30.0, reach: float = 0.25) -> float:
    """How late (s) the track plays in a rendered film, beyond where it was put: AAC's priming and the muxer can move
    the sound by a frame or more, the same for every moment, so a cut that looks off the beat by the same amount
    everywhere is this, not the grid. Cross-correlates the two sounds' onset envelopes (film from `at`, track from
    `frm`, over `span` s, within +-reach s)."""
    def env(path, start):
        r = subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-ss", f"{start:.3f}", "-t", f"{span:.3f}",
                            "-i", str(path), "-vn", "-ac", "1", "-ar", "22050", "-f", "f32le", "-"], capture_output=True)
        x = np.frombuffer(r.stdout, np.float32)
        hop = 32
        n = x.size // hop
        e = np.sqrt((x[:n * hop].reshape(n, hop).astype(np.float64) ** 2).mean(axis=1))
        d = np.maximum(np.diff(np.log1p(1000 * e), prepend=0.0), 0.0)
        return d - d.mean(), hop / 22050.0
    a, hop_s = env(film, at)
    b, _ = env(track, frm)
    n = min(a.size, b.size)
    a, b = a[:n], b[:n]
    k = int(reach / hop_s)
    lags = range(-k, k + 1)
    score = [float(np.dot(a[max(0, L):n + min(0, L)], b[max(0, -L):n - max(0, L)])) for L in lags]
    return round(lags[int(np.argmax(score))] * hop_s, 4)


# ---------------------------------------------------------------- using a grid

def beat_time(grid: dict, n: float) -> float:
    """Where beat n falls in the track (n counts from the first downbeat, 0-based; fractions for off-beats)."""
    per = 60.0 / grid["bpm"]
    return grid.get("first_downbeat", grid["first_beat"]) + n * per


def nearest_beat(grid: dict, t: float, division: int = 1) -> float:
    """The beat (or 1/division of one) nearest to track time t."""
    per = 60.0 / grid["bpm"] / division
    b0 = grid.get("first_downbeat", grid["first_beat"])
    return b0 + round((t - b0) / per) * per


def off_beat(times, grid: dict, fps: float, offset: float = 0.0, tolerance_frames: float = 1.5, division: int = 1):
    """The moments (film time) more than tolerance_frames from a beat, as (moment, nearest beat, frames off).
    offset: the film time of the track's start (music at - from)."""
    out = []
    for t in times:
        b = nearest_beat(grid, t - offset, division) + offset
        off = (t - b) * fps
        if abs(off) > tolerance_frames:
            out.append((round(t, 3), round(b, 3), round(off, 1)))
    return out


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("audio", help="a track or a video with sound")
    ap.add_argument("--out", help="where to write the grid (default: <track>.grid.json next to it)")
    ap.add_argument("--cuts", help="moments to check against the grid, comma separated (seconds in the file)")
    ap.add_argument("--fps", type=float, default=30)
    ap.add_argument("--offset", metavar="TRACK", help="measure how late TRACK plays in AUDIO (a rendered film) "
                    "beyond where it was put (--at: film time it starts; --from: where in the track)")
    ap.add_argument("--at", type=float, default=0.0)
    ap.add_argument("--from", dest="frm", type=float, default=0.0)
    ap.add_argument("--tempo", type=float, help="roughly what tempo you hear (BPM): settles a track that could be read "
                    "at half or double speed (an 84 BPM ballad with busy eighths reads as 168 without it)")
    a = ap.parse_args(argv)
    if a.offset:
        off = audio_offset(a.audio, a.offset, a.at, a.frm)
        print(f"{Path(a.offset).name} plays {off * 1000:+.0f} ms ({off * a.fps:+.1f} frames at {a.fps:g} fps) from where it "
              f"was put in {Path(a.audio).name}" + ("" if abs(off * a.fps) < 0.5 else
              ": the same shift for every cut, so correct it once (the film's music `at`), not cut by cut"))
        return
    hint = dict(tempo=a.tempo) if a.tempo else {}
    g = analyse(load(a.audio), **hint)
    g["source"] = Path(a.audio).name
    if g["bpm"] is None:
        print(f"{a.audio}: no steady beat found (pulse clarity {g['confidence']}); a grid needs a track with a beat")
    else:
        if not a.tempo:
            print(f"(a tempo is often heard at half or double speed: if this one feels like {g['bpm'] / 2:.0f} or "
                  f"{g['bpm'] * 2:.0f}, run again with --tempo)")
        print(f"{a.audio}: {g['bpm']:.2f} BPM, first beat {g['first_beat']:.3f} s, first downbeat "
              f"{g.get('first_downbeat', g['first_beat']):.3f} s, {len(g['beats'])} beats, clarity {g['confidence']}")
        for d in g["drops"]:
            print(f"  drop at {d['at']:.2f} s (x{d['strength']})")
        print("  sections: " + ", ".join(f"{s['label']} {s['start']:.1f}-{s['end']:.1f}" for s in g["sections"]))
        hs = g.get("hits") or []
        if hs:
            def count(k):
                return sum(h["kind"] == k for h in hs)
            strong = sorted((h for h in hs if h["kind"] == "kick"), key=lambda h: -h["strength"])[:5]
            print(f"  hits: {count('kick')} kicks, {count('snare')} snares or claps, {count('hat')} hats; strongest kicks at "
                  + ", ".join(f"{h['at']:.2f}" for h in sorted(strong, key=lambda h: h["at"])))
        if a.cuts:
            bad = off_beat([float(x) for x in a.cuts.split(",")], g, a.fps)
            for t, b, off in bad:
                print(f"  {t:.3f} s is {off:+.1f} frames from the beat at {b:.3f} s")
            if not bad:
                print("  every moment given is on a beat (within 1.5 frames)")
    out = Path(a.out) if a.out else Path(a.audio).with_suffix(".grid.json")
    out.write_text(json.dumps(g, indent=1), encoding="utf-8")
    print(f"grid: {out}")


if __name__ == "__main__":
    main()
