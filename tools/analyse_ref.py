"""A reference video, taken apart: its shots and how they change, the camera's moves, the beat, when and where text
appears, and its colours, written up as a shot list to rebuild it from.

    python tools/analyse_ref.py reference.mp4                 # writes reference.analysis/ next to it
    python tools/analyse_ref.py reference.mp4 --out refs/acme --tempo 90

It writes three files: Motion.md (the shot list, to read and to plan a film from), analysis.json (the same, for
code) and sheet.jpg (a frame from each shot, labelled). Only ffmpeg, numpy and Pillow are needed; words in the
text are read only if RapidOCR is installed (pip install rapidocr_onnxruntime), otherwise the text is found and
timed but not read.

How it works (the ideas are editast's, the video reverse-engineering tool by Pranav T, MIT licence; its notice is in
tools/LICENSES/editast-MIT.txt. This is a smaller numpy version written for this library, not their code):

1. Shots. Each frame becomes a small blurred grey thumbnail, normalised for brightness and contrast, so a fade or a
   flash changes nothing but its contrast. Two frames are alike when their thumbnails correlate (after lining them
   up, so a pan still matches) and their colours agree. A hard cut is a sharp peak of unlikeness against the
   frames around it (a threshold that adapts to how busy the video is), confirmed by the frames either side. Runs
   of near-blank frames are fades or flashes, and only count as a change of shot when what comes after differs from
   what came before (a flash inside a shot is not a cut). A dissolve is a stretch where frames drift steadily from
   one picture to another and each frame is a blend of the two ends.
2. Camera. Between frames of a shot: the shift by phase correlation, then the zoom by trying a range of scales.
   Summed over the shot they say pan, tilt, push in or pull out, how far (in % of the frame) and how the move is
   eased; a jitter left over is shake.
3. Beat: tools/beats.py on the sound (tempo, bars, drops), and how many cuts land on a beat.
4. Text: strong edges that hold still while the picture under them moves are grouped into lines, followed from
   sample to sample, and timed: when each line appears and goes, where it sits, how tall it is.
5. Look: each shot's main colours (k-means) and brightness, and the whole video's palette.
"""
from __future__ import annotations

import argparse
import json
import math
import subprocess
import sys
from dataclasses import dataclass, field, asdict
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import beats  # noqa: E402


@dataclass
class Params:
    width: int = 192              # analysis width (px) for shots and camera
    thumb: int = 64               # thumbnail width for shot similarity
    flat_std: float = 6.0         # a frame with less contrast than this (0..255) is blank: black, white or a solid
    cut_floor: float = 0.28       # a cut's score is at least this ...
    cut_k: float = 6.0            # ... and this many MADs above the median of the second around it
    same_shot: float = 0.55       # frames this alike (0..1) are the same shot
    flash_max: float = 0.2        # a blank run up to this long (s) is a flash, longer a fade
    dissolve_min: float = 0.2     # dissolves at least this long (s)
    text_fps: float = 10.0        # text samples per second
    text_width: int = 480         # analysis width for text
    move_min: float = 0.03        # a pan, tilt or zoom of less than 3% of the frame is no move
    shake_min: float = 0.004      # jitter (fraction of the frame, RMS) above this is shake


# ---------------------------------------------------------------- reading

def probe(path) -> dict:
    r = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries",
                        "stream=width,height,r_frame_rate:format=duration", "-of", "json", str(path)],
                       capture_output=True, text=True)
    if r.returncode:
        raise SystemExit(f"ffprobe could not read {path}: {r.stderr[-300:]}")
    j = json.loads(r.stdout)
    s = j["streams"][0]
    num, den = (int(x) for x in s["r_frame_rate"].split("/"))
    a = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "a", "-show_entries", "stream=index", "-of", "csv=p=0",
                        str(path)], capture_output=True, text=True)
    return {"w": int(s["width"]), "h": int(s["height"]), "fps": num / den if den else 30.0,
            "duration": float(j["format"].get("duration", 0)), "audio": bool(a.stdout.strip())}


def frames(path, width, height, fps=None) -> np.ndarray:
    """Every frame (or fps of them a second) as RGB uint8, width x height."""
    vf = (f"fps={fps}," if fps else "") + f"scale={width}:{height}:flags=area"
    r = subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-i", str(path), "-vf", vf, "-pix_fmt", "rgb24",
                        "-f", "rawvideo", "-"], capture_output=True)
    if r.returncode:
        raise SystemExit(f"ffmpeg could not decode {path}: {r.stderr.decode(errors='replace')[-300:]}")
    return np.frombuffer(r.stdout, np.uint8).reshape(-1, height, width, 3)


def grey(rgb) -> np.ndarray:
    return rgb[..., 0] * 0.299 + rgb[..., 1] * 0.587 + rgb[..., 2] * 0.114


def shrink(img, k) -> np.ndarray:
    """Block mean by an integer factor (the last rows / columns that don't fill a block are dropped)."""
    h, w = img.shape[0] // k * k, img.shape[1] // k * k
    return img[:h, :w].reshape(h // k, k, w // k, k, *img.shape[2:]).mean(axis=(1, 3))


# ---------------------------------------------------------------- comparing frames

def phase_shift(a, b):
    """How far b's content sits from a's, (dy, dx) in pixels, and how sure (the correlation peak, 0..1)."""
    h, w = a.shape
    win = np.outer(np.hanning(h), np.hanning(w))
    fa, fb = np.fft.rfft2((a - a.mean()) * win), np.fft.rfft2((b - b.mean()) * win)
    r = fa.conj() * fb
    r /= np.abs(r) + 1e-9
    c = np.fft.irfft2(r, s=(h, w))
    i = int(np.argmax(c))
    py, px = divmod(i, w)

    def sub(m, p, n):           # parabola through the peak and its neighbours, for a fraction of a pixel
        l, r_ = m[(p - 1) % n], m[(p + 1) % n]
        d = l - 2 * m[p] + r_
        return 0.0 if abs(d) < 1e-12 else 0.5 * (l - r_) / d
    dy = py + sub(c[:, px], py, h)
    dx = px + sub(c[py, :], px, w)
    if dy > h / 2:
        dy -= h
    if dx > w / 2:
        dx -= w
    return dy, dx, float(c[py, px])


def warp(img, scale=1.0, dy=0.0, dx=0.0):
    """img zoomed by scale about its centre and moved by (dy, dx), bilinear, edges clamped."""
    h, w = img.shape
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    cy, cx = (h - 1) / 2, (w - 1) / 2
    sy = np.clip(cy + (yy - cy - dy) / scale, 0, h - 1.001)
    sx = np.clip(cx + (xx - cx - dx) / scale, 0, w - 1.001)
    y0, x0 = sy.astype(int), sx.astype(int)
    fy, fx = sy - y0, sx - x0
    return (img[y0, x0] * (1 - fy) * (1 - fx) + img[y0 + 1, x0] * fy * (1 - fx)
            + img[y0, x0 + 1] * (1 - fy) * fx + img[y0 + 1, x0 + 1] * fy * fx)


def norm(t):
    s = t.std()
    return (t - t.mean()) / (s + 1e-6)


def corr(a, b, m=0):
    """Correlation of two normalised thumbnails, leaving a margin of m pixels out (what a move brings in)."""
    m = min(int(m), min(a.shape) // 4)
    if m:
        a, b = a[m:-m, m:-m], b[m:-m, m:-m]
    return float(np.mean(norm(a) * norm(b)))


def hist(rgb) -> np.ndarray:
    q = (rgb // 64).astype(np.int32).reshape(-1, 3)
    h = np.bincount(q[:, 0] * 16 + q[:, 1] * 4 + q[:, 2], minlength=64).astype(np.float32)
    return h / h.sum()


# ---------------------------------------------------------------- shots

@dataclass
class Shot:
    start: float
    end: float
    f0: int
    f1: int                       # frames f0 .. f1 - 1
    into: str = "start"           # how it begins: start, cut, flash, fade_black, fade_white, dissolve
    camera: dict = field(default_factory=dict)
    look: dict = field(default_factory=dict)
    text: list = field(default_factory=list)


def _aligned_sim(a, b):
    """How alike two thumbnails are, after lining them up (a pan or a shake still matches)."""
    s = corr(a, b, 2)
    if s > 0.9:
        return s
    dy, dx, _ = phase_shift(a, b)
    if abs(dy) < a.shape[0] / 3 and abs(dx) < a.shape[1] / 3:
        s = max(s, corr(warp(a, 1, dy, dx), b, int(max(abs(dy), abs(dx))) + 2))
    return s


def find_shots(rgb, fps, P: Params):
    """Shot boundaries: [(frame where the new shot starts, kind, first frame of the change, last frame of it)]."""
    n = len(rgb)
    g = grey(rgb.astype(np.float32))
    k = max(1, rgb.shape[2] // P.thumb)
    th = np.stack([shrink(x, k) for x in g])
    # a light blur: noise and grain shouldn't count
    th = (th + np.roll(th, 1, 1) + np.roll(th, -1, 1) + np.roll(th, 1, 2) + np.roll(th, -1, 2)) / 5
    std = th.reshape(n, -1).std(axis=1)
    mean = th.reshape(n, -1).mean(axis=1)
    hists = np.stack([hist(shrink(x.astype(np.float32), k)) for x in rgb])
    flat = std < P.flat_std

    def unlike(i, j):
        if flat[i] or flat[j]:
            return 1.0
        return (1 - max(0.0, _aligned_sim(th[i], th[j]))) * (0.5 + 0.5 * 0.5 * np.abs(hists[i] - hists[j]).sum())

    # 1. hard cuts between content frames
    score = np.zeros(n)
    prev = None
    for t in range(n):
        if flat[t]:
            continue
        if prev is not None and prev == t - 1:
            score[t] = unlike(prev, t)
        prev = t
    win = max(3, int(round(fps / 2)))
    bounds = []
    for t in range(1, n):
        lo, hi = max(0, t - win), min(n, t + win + 1)
        around = np.concatenate([score[lo:t], score[t + 1:hi]])
        med = np.median(around) if len(around) else 0
        mad = np.median(np.abs(around - med)) if len(around) else 0
        thr = max(P.cut_floor, med + P.cut_k * 1.4826 * mad)
        if score[t] < thr or score[t] < score[max(0, t - 1):t + 2].max():
            continue
        # confirm: the frames either side differ too (a one-frame glitch doesn't)
        if t >= 2 and t + 1 < n and not (flat[t - 2] or flat[t + 1]) and unlike(t - 2, t + 1) < thr * 0.6:
            continue
        bounds.append((t, "cut", t, t))

    # 2. blank runs: fades and flashes
    ends = {"opens": None, "closes": None}
    t = 0
    while t < n:
        if not flat[t]:
            t += 1
            continue
        a = t
        while t < n and flat[t]:
            t += 1
        b = t - 1                                                     # flat frames a .. b
        # grow over the ramps: the frames either side whose contrast keeps falling toward the blank run
        lo, hi = a, b
        while lo >= 2 and not flat[lo - 1] and std[lo - 1] < 0.9 * std[lo - 2] and a - lo < fps:
            lo -= 1
        while hi + 2 < n and not flat[hi + 1] and std[hi + 1] < 0.9 * std[hi + 2] and hi - b < fps:
            hi += 1
        before = next((i for i in range(lo - 1, max(-1, lo - 1 - int(fps)), -1) if not flat[i]), None)
        after = next((i for i in range(hi + 1, min(n, hi + 1 + int(fps))) if not flat[i]), None)
        colour = "white" if mean[a:b + 1].mean() > 128 else "black"
        if a == 0 or after is None or before is None:
            if a == 0 and after is not None:
                ends["opens"] = f"fade_{colour}_in"         # it fades up from black (or white) at the start
            elif after is None and b >= n - 2:
                ends["closes"] = f"fade_{colour}_out"
            continue
        same = _aligned_sim(th[before], th[after]) > P.same_shot
        bounds = [x for x in bounds if not (lo - 1 <= x[0] <= hi + 1)]  # a cut inside the run belongs to it
        if same:
            continue                                                    # a flash or a dip inside one shot
        short = (b - a + 1) / fps <= P.flash_max and (hi - lo + 1) / fps <= P.flash_max * 2
        kind = "flash" if short else f"fade_{colour}"
        mid = (lo + hi + 1) // 2
        bounds.append((mid, kind, lo, hi))
    bounds.sort()

    # 3. dissolves: a steady drift between two pictures where each frame is a blend of the two. Frames k apart
    # (at three spans, for short and long dissolves) differ a lot while neighbours differ little.
    step = max(2, int(round(fps * P.dissolve_min / 2)))
    near = lambda f, r: any(abs(f - x[0]) <= r for x in bounds)        # noqa: E731
    cand = set()
    for k in (step, step * 2, step * 4):
        for t in range(k, n - k):
            if flat[t - k] or flat[t + k] or near(t, k + step):
                continue
            if 1 - _aligned_sim(th[t - k], th[t + k]) > 0.3 and (flat[t - 1] or 1 - _aligned_sim(th[t - 1], th[t]) < 0.1):
                cand.add(t)
    runs, cur = [], []
    for t in sorted(cand):
        if cur and t - cur[-1] > 1:
            runs.append(cur)
            cur = []
        cur.append(t)
    if cur:
        runs.append(cur)
    for r in runs:
        a0, b0 = max(0, r[0] - step * 4), min(n - 1, r[-1] + step * 4)
        while a0 < r[0] and (flat[a0] or near(a0, 1)):
            a0 += 1
        while b0 > r[-1] and (flat[b0] or near(b0, 1)):
            b0 -= 1
        fit = _blend_fit(th, a0, b0)
        if fit and (fit[1] - fit[0] + 1) / fps >= P.dissolve_min * 0.75:
            lo, hi = fit
            bounds.append(((lo + hi + 1) // 2, "dissolve", lo, hi))

    # 4. slides and wipes: no cut, no blend, but half a second apart the picture is another one (where a pan or a
    # zoom still lines up). A layer that moves in over the last is a slide (its direction from the frame-to-frame
    # shift); a change with no movement is a wipe.
    lag = max(3, int(round(fps * 0.5)))
    far = np.zeros(n)
    for t in range(lag, n):
        if not (flat[t] or flat[t - lag]) and not near(t, lag + step) and not near(t - lag, step):
            far[t] = 1 - _aligned_sim(th[t - lag], th[t])
    t = lag
    while t < n:
        if far[t] <= 0.45:
            t += 1
            continue
        r0 = t
        while t < n and far[t] > 0.45:
            t += 1
        a0, b0 = r0 - lag, t - 1                                         # the change happens within these frames
        if (b0 - r0 + 1) < max(2, lag // 3):
            continue
        A, B = th[a0], th[b0]
        mid = min(range(a0 + 1, b0), key=lambda f: abs(_aligned_sim(th[f], A) - _aligned_sim(th[f], B)), default=(a0 + b0) // 2)
        # where the new picture comes in from: the centre of the part that already shows it, early on
        diff = np.abs(A - B) > 12
        side = None
        if diff.mean() > 0.05:
            for f in range(a0 + 1, b0):
                new_ = diff & (np.abs(th[f] - B) < np.abs(th[f] - A))
                if new_.sum() > 0.15 * diff.sum():
                    ys_, xs_ = np.nonzero(new_)
                    cy, cx = ys_.mean() / th.shape[1] - 0.5, xs_.mean() / th.shape[2] - 0.5
                    if max(abs(cy), abs(cx)) > 0.12:
                        side = ("bottom" if cy > 0 else "top") if abs(cy) >= abs(cx) else ("right" if cx > 0 else "left")
                    break
        # moving in (the changed part shifts from frame to frame), or revealed where it stands
        shifts = [phase_shift(g[f - 1], g[f])[:2] for f in range(a0 + 1, b0 + 1)]
        moving = [(dy, dx) for dy, dx in shifts if abs(dy) + abs(dx) > 1.0]
        slide = len(moving) >= 0.2 * len(shifts)
        kind = ("slide" if slide else "wipe") + (f" from the {side}" if side else "")
        bounds.append((mid, kind, a0, b0))
    bounds.sort()
    out = []
    for x in bounds:                                                    # one boundary per change
        if out and x[0] - out[-1][0] < max(2, fps * 0.15):
            continue
        out.append(x)
    return out, flat, ends


def _blend_fit(th, a, b):
    """Frames a..b: if each is A*(1-alpha) + B*alpha with alpha rising from 0 to 1 (A, B the ends), the blending
    frames (first, last); else None. Pans and zooms fail it: their middle frames are no blend of the ends."""
    A, B = norm(th[a]).ravel(), norm(th[b]).ravel()
    if np.mean(A * B) > 0.6:
        return None
    X = np.stack([A, B, np.ones_like(A)], 1)
    alphas, fits = [], []
    for t in range(a, b + 1):
        y = norm(th[t]).ravel()
        coef, res, *_ = np.linalg.lstsq(X, y, rcond=None)
        pred = X @ coef
        r2 = 1 - np.sum((y - pred) ** 2) / (np.sum((y - y.mean()) ** 2) + 1e-9)
        wa, wb = max(coef[0], 0), max(coef[1], 0)
        alphas.append(wb / (wa + wb + 1e-9))
        fits.append(r2)
    alphas, fits = np.array(alphas), np.array(fits)
    mid = (alphas > 0.2) & (alphas < 0.8)
    if mid.sum() < 2 or fits[mid].min() < 0.9:
        return None
    if np.any(np.diff(alphas[mid]) < -0.08) or alphas[0] > 0.25 or alphas[-1] < 0.75:
        return None
    moving = np.where((alphas > 0.04) & (alphas < 0.96))[0]
    return a + int(moving[0]), a + int(moving[-1])


# ---------------------------------------------------------------- the camera

def camera(g, f0, f1, fps, P: Params) -> dict:
    """The camera's move over frames f0..f1-1 of grey frames g (analysis size)."""
    h, w = g.shape[1:]
    k = max(1, w // 128)
    xs, ys, ss = [0.0], [0.0], [0.0]                     # cumulative content shift (fraction of frame) and log-scale
    for t in range(f0 + 1, f1):
        a, b = g[t - 1], g[t]
        if a.std() < P.flat_std or b.std() < P.flat_std:
            xs.append(xs[-1]); ys.append(ys[-1]); ss.append(ss[-1])
            continue
        dy, dx, _ = phase_shift(a, b)
        if abs(dy) > h / 3 or abs(dx) > w / 3:            # no reading: a jump this big between frames is no move
            dy = dx = 0.0
        sa, sb = shrink(a, k), shrink(b, k)
        m = int(max(abs(dy), abs(dx)) / k) + 3
        best = (-2.0, 1.0)
        for s in 1 + np.linspace(-0.03, 0.03, 13):
            c = corr(warp(sa, s, dy / k, dx / k), sb, m)
            if c > best[0]:
                best = (c, s)
        s = best[1]
        for s2 in (s - 0.0025, s + 0.0025, s - 0.00125, s + 0.00125):
            c = corr(warp(sa, s2, dy / k, dx / k), sb, m)
            if c > best[0]:
                best = (c, s2)
        xs.append(xs[-1] + dx / w)
        ys.append(ys[-1] + dy / h)
        ss.append(ss[-1] + math.log(best[1]))
    xs, ys, ss = np.array(xs), np.array(ys), np.array(ss)
    dur = (f1 - f0) / fps
    moves = []

    def ease(curve):
        tot = curve[-1] - curve[0]
        if abs(tot) < 1e-9 or len(curve) < 6:
            return "linear"
        p = (curve - curve[0]) / tot
        n3 = len(p) // 3
        first, last = p[n3], 1 - p[-n3 - 1]
        if first < 0.22 and last < 0.22:
            return "ease in-out"
        if first > 0.45:
            return "ease out (fast start)"
        if last > 0.45:
            return "ease in (fast finish)"
        return "linear"
    if abs(xs[-1]) >= P.move_min:
        moves.append({"move": "pan right" if xs[-1] < 0 else "pan left", "amount": round(abs(xs[-1]) * 100, 1),
                      "per_s": round(abs(xs[-1]) * 100 / dur, 1), "ease": ease(xs)})
    if abs(ys[-1]) >= P.move_min:
        moves.append({"move": "tilt down" if ys[-1] < 0 else "tilt up", "amount": round(abs(ys[-1]) * 100, 1),
                      "per_s": round(abs(ys[-1]) * 100 / dur, 1), "ease": ease(ys)})
    zoom = math.exp(ss[-1]) - 1
    if abs(zoom) >= P.move_min:
        moves.append({"move": "push in" if zoom > 0 else "pull out", "amount": round(abs(zoom) * 100, 1),
                      "per_s": round(abs(zoom) * 100 / dur, 1), "ease": ease(ss)})
    shake = 0.0
    if len(xs) > 8:
        # what is left once the smooth move is taken out, if it swings back and forth (a scroll that speeds up and
        # slows down leaves a residue too, but it doesn't swing several times a second)
        n = max(3, int(fps / 4)) | 1
        ker = np.ones(n) / n
        for c in (xs, ys):
            pad = np.pad(c, n // 2, mode="edge")
            res = c - np.convolve(pad, ker, mode="valid")
            v = np.diff(res)
            swings = np.sum(np.sign(v[1:]) * np.sign(v[:-1]) < 0) / dur
            if swings >= 4:
                shake = max(shake, float(np.sqrt(np.mean(res ** 2))))
    if shake > P.shake_min:
        moves.append({"move": "shake", "amount": round(shake * 100, 2)})
    return {"moves": moves or [{"move": "static"}],
            "curve": {"x": [round(v, 4) for v in xs[::max(1, len(xs) // 24)]],
                      "y": [round(v, 4) for v in ys[::max(1, len(ys) // 24)]],
                      "zoom": [round(math.exp(v), 4) for v in ss[::max(1, len(ss) // 24)]]}}


# ---------------------------------------------------------------- text

def _boxes(edge, cell, P: Params, h, w):
    """Line-shaped groups of edge pixels: [(x0, y0, x1, y1)] in pixels."""
    H, W = edge.shape[0] // cell, edge.shape[1] // cell
    dens = edge[:H * cell, :W * cell].reshape(H, cell, W, cell).mean(axis=(1, 3))
    on = dens > 0.06
    # close gaps between letters and words along the line
    run = 3
    cs = np.concatenate([np.zeros((H, 1)), np.cumsum(on, 1)], 1)
    left = np.clip(np.arange(W) - run, 0, W)
    right = np.clip(np.arange(W) + run + 1, 0, W)
    near_l = (cs[:, np.arange(W) + 1] - cs[:, left]) > 0
    near_r = (cs[:, right] - cs[:, np.arange(W)]) > 0
    closed = on | (near_l & near_r)
    seen = np.zeros_like(closed)
    out = []
    for y, x in zip(*np.nonzero(closed)):
        if seen[y, x]:
            continue
        stack, cells = [(y, x)], []
        seen[y, x] = True
        while stack:
            cy, cx = stack.pop()
            cells.append((cy, cx))
            for ny, nx in ((cy + 1, cx), (cy - 1, cx), (cy, cx + 1), (cy, cx - 1)):
                if 0 <= ny < H and 0 <= nx < W and closed[ny, nx] and not seen[ny, nx]:
                    seen[ny, nx] = True
                    stack.append((ny, nx))
        c = np.array(cells)
        y0, x0 = c.min(0)
        y1, x1 = c.max(0) + 1
        bh, bw = (y1 - y0) * cell / h, (x1 - x0) * cell / w
        fill = dens[y0:y1, x0:x1].mean()
        if not (0.015 <= bh <= 0.25) or bw < 1.5 * bh * h / w or bw > 0.97 or not (0.05 <= fill <= 0.7):
            continue
        out.append((x0 * cell / w, y0 * cell / h, x1 * cell / w, y1 * cell / h))
    return out


def _iou(a, b):
    ix = max(0, min(a[2], b[2]) - max(a[0], b[0]))
    iy = max(0, min(a[3], b[3]) - max(a[1], b[1]))
    i = ix * iy
    u = (a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - i
    return i / u if u else 0


def find_text(path, info, P: Params):
    """Lines of text on screen: [{start, end, box (fractions of the frame), place, height, arrives, words}]."""
    w = P.text_width
    h = int(round(w * info["h"] / info["w"] / 2)) * 2
    rgb = frames(path, w, h, P.text_fps)
    g = grey(rgb.astype(np.float32))
    cell = max(2, w // 120)
    samples = []
    for i in range(len(g)):
        e = np.zeros((h, w), bool)
        gx = np.abs(np.diff(g[i], axis=1))
        gy = np.abs(np.diff(g[i], axis=0))
        e[:, 1:] |= gx > 40
        e[1:, :] |= gy > 40
        # overlay text holds still: keep edges where the picture is unchanged a sample before or after
        still = np.ones((h, w), bool)
        nb = [j for j in (i - 1, i + 1) if 0 <= j < len(g)]
        if nb:
            still = np.zeros((h, w), bool)
            for j in nb:
                still |= np.abs(g[i] - g[j]) < 10
        samples.append(_boxes(e & still, cell, P, h, w))
    tracks = []
    for i, boxes in enumerate(samples):
        for b in boxes:
            tr = next((tr for tr in tracks if tr["last"] == i - 1 and _iou(tr["boxes"][-1], b) > 0.35), None)
            if tr is None:
                tr = {"first": i, "last": i, "boxes": []}
                tracks.append(tr)
            tr["boxes"].append(b)
            tr["last"] = i
    out = []
    for tr in tracks:
        n = tr["last"] - tr["first"] + 1
        if n / P.text_fps < 0.3:
            continue
        box = np.median(np.array(tr["boxes"]), 0)
        cx, cy = (box[0] + box[2]) / 2, (box[1] + box[3]) / 2
        place = ["top", "middle", "bottom"][min(2, int(cy * 3))] + "-" + ["left", "centre", "right"][min(2, int(cx * 3))]
        first = np.array(tr["boxes"][:3])
        moved = np.abs(((first[:, 0] + first[:, 2]) / 2) - ((first[-1, 0] + first[-1, 2]) / 2)).max() + \
            np.abs(((first[:, 1] + first[:, 3]) / 2) - ((first[-1, 1] + first[-1, 3]) / 2)).max()
        grows = len(first) > 1 and (first[-1, 2] - first[-1, 0]) > 1.3 * (first[0, 2] - first[0, 0])
        out.append({"start": round(tr["first"] / P.text_fps, 2), "end": round((tr["last"] + 1) / P.text_fps, 2),
                    "box": [round(float(v), 3) for v in box], "place": place,
                    "height": round(float(box[3] - box[1]) * 100, 1),
                    "arrives": "types or builds on" if grows else "moves in" if moved > 0.02 else "appears",
                    "words": None})
    _read_words(path, out)
    return out


def _read_words(path, lines):
    try:
        from rapidocr_onnxruntime import RapidOCR    # optional
    except Exception:
        return
    ocr = RapidOCR()
    for ln in lines:
        t = (ln["start"] + ln["end"]) / 2
        r = subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-ss", f"{t:.3f}", "-i", str(path), "-frames:v", "1",
                            "-f", "image2pipe", "-vcodec", "png", "-"], capture_output=True)
        res, _ = ocr(r.stdout)
        if res:
            ln["words"] = " ".join(x[1] for x in res)


# ---------------------------------------------------------------- the look

def palette(px, k=5, seed=0):
    """The main colours of RGB pixels (n, 3): [(hex, share)], most common first."""
    px = px.reshape(-1, 3).astype(np.float32)
    rng = np.random.default_rng(seed)
    if len(px) > 6000:
        px = px[rng.choice(len(px), 6000, replace=False)]
    c = [px[rng.integers(len(px))]]
    for _ in range(k - 1):                                   # k-means++ start
        d = np.min([((px - x) ** 2).sum(1) for x in c], axis=0)
        c.append(px[rng.choice(len(px), p=d / d.sum())] if d.sum() > 0 else px[rng.integers(len(px))])
    c = np.array(c)
    for _ in range(12):
        lab = np.argmin(((px[:, None] - c[None]) ** 2).sum(2), 1)
        c = np.array([px[lab == i].mean(0) if np.any(lab == i) else c[i] for i in range(k)])
    share = np.bincount(lab, minlength=k) / len(lab)
    order = np.argsort(-share)
    return [("#%02x%02x%02x" % tuple(int(round(v)) for v in c[i]), round(float(share[i]), 3)) for i in order if share[i] > 0.02]


def look(rgb) -> dict:
    y = grey(rgb.astype(np.float32))
    b = float(y.mean())
    return {"brightness": round(b / 255, 2), "key": "dark" if b < 80 else "bright" if b > 170 else "mid",
            "contrast": round(float(y.std()) / 255, 2), "palette": palette(rgb)}


# ---------------------------------------------------------------- putting it together

def analyse(path, P: Params | None = None, tempo=None) -> dict:
    P = P or Params()
    info = probe(path)
    fps = info["fps"]
    w = P.width
    h = int(round(w * info["h"] / info["w"] / 2)) * 2
    rgb = frames(path, w, h)
    n = len(rgb)
    bounds, flat, ends = find_shots(rgb, fps, P)
    g = grey(rgb.astype(np.float32))
    starts = [(0, ends["opens"] or "start", 0, 0)] + bounds
    shots = []
    for i, (f, kind, lo, hi) in enumerate(starts):
        f_end = starts[i + 1][0] if i + 1 < len(starts) else n
        # the camera and the look from the shot's clean frames (not its fade or dissolve)
        c0 = hi + 1 if kind not in ("start", "cut") and not kind.endswith("_in") else f
        c1 = starts[i + 1][2] if i + 1 < len(starts) and starts[i + 1][1] != "cut" else f_end
        c0, c1 = min(c0, f_end - 1), max(min(c1, f_end), min(c0, f_end - 1) + 1)
        sh = Shot(start=round(f / fps, 3), end=round(f_end / fps, 3), f0=f, f1=f_end, into=kind)
        sh.camera = camera(g, c0, c1, fps, P) if c1 - c0 > 2 else {"moves": [{"move": "static"}]}
        mid = (c0 + c1) // 2
        clean = [j for j in range(c0, c1) if not flat[j]]
        sh.look = look(rgb[clean[len(clean) // 2] if clean else mid])
        sh.look["frame"] = clean[len(clean) // 2] if clean else mid
        shots.append(sh)
    text = find_text(path, info, P)
    for ln in text:
        for sh in shots:
            if ln["start"] < sh.end and ln["end"] > sh.start:
                sh.text.append(ln)
    out = {"file": Path(path).name, "w": info["w"], "h": info["h"], "fps": round(fps, 3), "duration": round(n / fps, 3),
           "shots": [], "text": text, "music": None, "closes": ends["closes"]}
    for sh in shots:
        d = asdict(sh)
        d["transition_frames"] = None
        out["shots"].append(d)
    for i, (f, kind, lo, hi) in enumerate(bounds):
        out["shots"][i + 1]["transition"] = {"kind": kind, "from": round(lo / fps, 3), "to": round((hi + 1) / fps, 3)}
    for d in out["shots"]:
        d.pop("transition_frames")
    pooled = np.concatenate([rgb[s.look["frame"]].reshape(-1, 3) for s in shots])
    out["palette"] = palette(pooled, k=6)
    lens = [s.end - s.start for s in shots]
    out["pace"] = {"shots": len(shots), "average": round(float(np.mean(lens)), 2), "shortest": round(min(lens), 2),
                   "longest": round(max(lens), 2), "cuts_per_minute": round((len(shots) - 1) / max(out["duration"], 1e-6) * 60, 1),
                   "transitions": {k: sum(1 for b in bounds if b[1] == k) for k in sorted({b[1] for b in bounds})}}
    if info["audio"]:
        y = beats.load(path)
        if len(y) > beats.SR:
            grid = beats.analyse(y, beats.SR, **({"tempo": tempo} if tempo else {}))
            if grid.get("bpm"):
                cuts = [s.start for s in shots[1:]]
                off = beats.off_beat(cuts, grid, fps, division=2)
                spb = 60 / grid["bpm"]
                out["music"] = {"bpm": grid["bpm"], "first_downbeat": grid.get("first_downbeat", grid["first_beat"]),
                                "beats_per_bar": grid["beats_per_bar"], "drops": grid["drops"],
                                "sections": grid["sections"], "confidence": grid["confidence"],
                                "cuts_on_beat": len(cuts) - len(off), "cuts": len(cuts)}
                for d in out["shots"]:
                    d["beats"] = round((d["end"] - d["start"]) / spb, 1)
    return out


# ---------------------------------------------------------------- writing it up

def _camera_words(cam) -> str:
    parts = []
    for m in cam["moves"]:
        if m["move"] == "static":
            parts.append("static")
        elif m["move"] == "shake":
            parts.append(f"shake ({m['amount']}%)")
        else:
            parts.append(f"{m['move']} {m['amount']:g}% ({m['ease']})")
    return ", ".join(parts)


def _text_words(lines, most=4) -> str:
    """A shot's text for the table: lines that come and go together are one block."""
    blocks = []
    for t in sorted(lines, key=lambda t: (t["start"], t["box"][1])):
        b = next((b for b in blocks if abs(b[0]["start"] - t["start"]) < 0.25 and abs(b[0]["end"] - t["end"]) < 0.25), None)
        (b.append(t) if b else blocks.append([t]))
    out = []
    for b in blocks[:most]:
        t = b[0]
        words = " / ".join(x["words"] for x in b if x["words"])
        out.append(f"{t['start']:.1f}-{t['end']:.1f} s, {t['place']}, {max(x['height'] for x in b):g}% tall"
                   + (f" ({len(b)} lines)" if len(b) > 1 else "") + f", {t['arrives']}" + (f": \"{words}\"" if words else ""))
    if len(blocks) > most:
        out.append(f"{len(blocks) - most} more")
    return "; ".join(out)


INTO = {"start": "", "cut": "cut", "flash": "flash", "fade_black": "fade through black", "fade_white": "fade through white",
        "fade_black_in": "fade up from black", "fade_white_in": "fade up from white", "dissolve": "dissolve",
        "fade_black_out": "fade out to black", "fade_white_out": "fade out to white", "wipe": "wipe"}


def motion_md(a: dict) -> str:
    p = a["pace"]
    lines = [f"# {a['file']}: shot list", "",
             f"{a['duration']:.1f} s, {a['w']}x{a['h']} at {a['fps']:g} fps. {p['shots']} shots, {p['average']:.1f} s on "
             f"average ({p['shortest']:.1f} to {p['longest']:.1f} s), {p['cuts_per_minute']:g} changes a minute."]
    if p["transitions"]:
        lines.append("Changes: " + ", ".join(f"{v} {INTO.get(k, k)}" for k, v in p["transitions"].items()) + ".")
    m = a["music"]
    if m:
        lines.append(f"Music: {round(m['bpm'], 1):g} BPM, first downbeat {m['first_downbeat']:.2f} s"
                     + (", drops at " + ", ".join(f"{d['at']:.1f} s" for d in m["drops"]) if m["drops"] else "")
                     + f". {m['cuts_on_beat']} of {m['cuts']} changes land on a beat or half beat (within 1.5 frames).")
    else:
        lines.append("Music: no steady beat found (or no sound).")
    lines.append("Palette: " + " ".join(f"`{c}` {s * 100:.0f}%" for c, s in a["palette"]) + ".")
    if a.get("closes"):
        lines.append(f"Ends {INTO.get(a['closes'], a['closes'])}.")
    lines += ["", "| # | time (s) | length | in | camera | text | look |", "|---|---|---|---|---|---|---|"]
    for i, s in enumerate(a["shots"], 1):
        ln = f"{s['end'] - s['start']:.2f} s" + (f" ({s['beats']:g} beats)" if "beats" in s else "")
        tx = _text_words(s["text"])
        lk = s["look"]
        col = " ".join(f"`{c}`" for c, _ in lk["palette"][:3])
        lines.append(f"| {i} | {s['start']:.2f}-{s['end']:.2f} | {ln} | {INTO.get(s['into'], s['into'])} | "
                     f"{_camera_words(s['camera'])} | {tx} | {lk['key']}, {col} |")
    lines += ["", "## Rebuilding it in a film", "",
              "- Cuts: `film.show(el, from, to)` for each shot; a fade through black is a black layer's opacity "
              "(`tl.to(black, { opacity: [0, 1] })` and back), a dissolve two layers crossing opacity.",
              "- Camera: put each shot in a layer and move the layer (`x`, `y` for a pan or tilt, `scale` for a push), "
              "the amounts above as % of the frame, with the easing named.",
              "- Text: the sizes are % of the frame's height (1080 px: 10% is 108 px). `kinetic-title` and "
              "`word-swap` cover most lines that appear and lift away.",
              "- Music: pick a bed near the tempo (`python tools/music.py list`), or use the client's track with "
              "`python tools/beats.py`, and `await film.music(...)`; the beat sync moves the cuts onto the beat.",
              "", "The camera, text and colours are measured, not seen: check them against the video. "
              "Made by tools/analyse_ref.py."]
    return "\n".join(lines) + "\n"


def contact_sheet(path, a: dict, out: Path, width=320):
    from PIL import Image, ImageDraw, ImageFont
    info_h = int(round(width * a["h"] / a["w"] / 2)) * 2
    tiles = []
    for i, s in enumerate(a["shots"], 1):
        t = (s["look"]["frame"] + 0.5) / a["fps"]
        r = subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-ss", f"{t:.3f}", "-i", str(path), "-frames:v", "1",
                            "-vf", f"scale={width}:{info_h}", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], capture_output=True)
        img = Image.frombytes("RGB", (width, info_h), r.stdout) if len(r.stdout) == width * info_h * 3 \
            else Image.new("RGB", (width, info_h))
        tile = Image.new("RGB", (width, info_h + 34), (18, 18, 18))
        tile.paste(img, (0, 0))
        d = ImageDraw.Draw(tile)
        try:
            font = ImageFont.load_default(size=13)
        except TypeError:
            font = ImageFont.load_default()
        d.text((6, info_h + 3), f"{i}  {s['start']:.2f}-{s['end']:.2f} s  {INTO.get(s['into'], '')}", fill=(235, 235, 235), font=font)
        d.text((6, info_h + 18), _camera_words(s["camera"])[:48], fill=(170, 170, 170), font=font)
        tiles.append(tile)
    cols = min(4, len(tiles))
    rows = math.ceil(len(tiles) / cols)
    sheet = Image.new("RGB", (cols * (width + 6) + 6, rows * (info_h + 40) + 6), (8, 8, 8))
    for i, t in enumerate(tiles):
        sheet.paste(t, (6 + (i % cols) * (width + 6), 6 + (i // cols) * (info_h + 40)))
    sheet.save(out, quality=88)


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("video")
    ap.add_argument("--out", help="folder for the results (default: <video>.analysis next to it)")
    ap.add_argument("--tempo", type=float, help="roughly the tempo you hear, if the beat comes out at half or double")
    a = ap.parse_args(argv)
    v = Path(a.video)
    if not v.exists():
        raise SystemExit(f"no video at {v}")
    out = Path(a.out) if a.out else v.with_name(v.stem + ".analysis")
    out.mkdir(parents=True, exist_ok=True)
    res = analyse(v, tempo=a.tempo)
    (out / "analysis.json").write_text(json.dumps(res, indent=1), encoding="utf-8")
    (out / "Motion.md").write_text(motion_md(res), encoding="utf-8")
    contact_sheet(v, res, out / "sheet.jpg")
    p = res["pace"]
    print(f"{v.name}: {p['shots']} shots in {res['duration']:.1f} s, {len(res['text'])} lines of text"
          + (f", {res['music']['bpm']:g} BPM" if res["music"] else ", no beat"))
    print(f"  {out / 'Motion.md'}\n  {out / 'sheet.jpg'}\n  {out / 'analysis.json'}")


if __name__ == "__main__":
    main()
