"""Colour grading: learn a grade from before/after pictures, then apply it to pictures, videos and films.

A grade is kept as a 3D LUT (a .cube file: every colour in, the colour out), the format every editor and ffmpeg
read, so the same look goes on a photo, a video or a rendered film and matches exactly.

  python tools/grade.py fit BEFORE AFTER [BEFORE2 AFTER2 ...] --out look.cube     # learn it from pairs
  python tools/grade.py match REFERENCE TARGET --out look.cube                    # no pair: take a graded still's look
  python tools/grade.py apply look.cube IN.jpg --out OUT.jpg                      # a picture
  python tools/grade.py video look.cube IN.mp4 --out OUT.mp4                      # a video (ffmpeg, keeps the sound)
  python tools/grade.py describe look.cube                                        # the grade in words
  python tools/grade.py from-ffmpeg "curves=preset=vintage" --out vintage.cube    # any ffmpeg filter chain as a LUT

fit: the pairs must be the same picture (any size: the after is resized to the before). The LUT is solved by least
squares over sampled pixels with a smoothness term, so colours the pictures don't contain follow the nearby trend
instead of jumping. When a LUT leaves a large rest, fit also tries a smooth brightness map over the frame (a vignette,
a graduated filter) fitted together with the LUT; if that explains it, it writes look_mask.png beside the .cube, and
apply/video take it with --mask. A rest still large after that is a mask or a brush, which neither can carry.
"""
from __future__ import annotations

import argparse
import json
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np

N = 33          # LUT size (33^3 nodes, the common grading size)
SMOOTH = 0.3    # how straight unseen colours run between seen ones. 0.02 until 2026-12, when a look fitted on two real
                # edits split a foggy clip into cream and blue blotches (blotch 3.0); 0.3 cuts that to 1.9 with the
                # same error on the bench's DEV grades (0.68 vs 0.69, one pair each, 10 held-out photos)


# ---------------------------------------------------------------- pictures

def load(path, max_side: int | None = None) -> np.ndarray:
    """A picture as float32 RGB 0..1 (8- or 16-bit; alpha dropped)."""
    import cv2
    a = cv2.imread(str(path), cv2.IMREAD_UNCHANGED)
    if a is None:
        from PIL import Image
        a = np.asarray(Image.open(path).convert("RGB"))[:, :, ::-1]
    if a.ndim == 2:
        a = np.stack([a] * 3, -1)
    a = a[:, :, :3][:, :, ::-1]
    scale = 65535.0 if a.dtype == np.uint16 else 255.0
    img = a.astype(np.float32) / scale
    if max_side and max(img.shape[:2]) > max_side:
        k = max_side / max(img.shape[:2])
        img = resize(img, (round(img.shape[1] * k), round(img.shape[0] * k)))
    return img


def resize(img, wh):
    import cv2
    return cv2.resize(img, wh, interpolation=cv2.INTER_AREA)


def save(img, path):
    import cv2
    a = np.clip(img, 0, 1)
    cv2.imwrite(str(path), (a[:, :, ::-1] * 255 + 0.5).astype(np.uint8))


# ---------------------------------------------------------------- the LUT

def identity(n=N) -> np.ndarray:
    g = np.linspace(0, 1, n, dtype=np.float32)
    r, gg, b = np.meshgrid(g, g, g, indexing="ij")
    return np.stack([r, gg, b], -1)          # lut[ri, gi, bi] = (r, g, b)


def apply(lut: np.ndarray, img: np.ndarray) -> np.ndarray:
    """Trilinear lookup (the same as ffmpeg lut3d interp=trilinear)."""
    n = lut.shape[0]
    x = np.clip(img.reshape(-1, 3), 0, 1) * (n - 1)
    i0 = np.minimum(np.floor(x).astype(np.int32), n - 2)
    f = x - i0
    out = np.zeros_like(x)
    for dr in (0, 1):
        wr = f[:, 0] if dr else 1 - f[:, 0]
        for dg in (0, 1):
            wg = f[:, 1] if dg else 1 - f[:, 1]
            for db in (0, 1):
                wb = f[:, 2] if db else 1 - f[:, 2]
                out += (wr * wg * wb)[:, None] * lut[i0[:, 0] + dr, i0[:, 1] + dg, i0[:, 2] + db]
    return out.reshape(img.shape).astype(np.float32)


def _weights(x, n):
    """Sparse trilinear weights: P x n^3."""
    from scipy.sparse import csr_matrix
    x = np.clip(x, 0, 1) * (n - 1)
    i0 = np.minimum(np.floor(x).astype(np.int64), n - 2)
    f = x - i0
    rows, cols, vals = [], [], []
    p = np.arange(len(x))
    for dr in (0, 1):
        wr = f[:, 0] if dr else 1 - f[:, 0]
        for dg in (0, 1):
            wg = f[:, 1] if dg else 1 - f[:, 1]
            for db in (0, 1):
                wb = f[:, 2] if db else 1 - f[:, 2]
                idx = ((i0[:, 0] + dr) * n + (i0[:, 1] + dg)) * n + (i0[:, 2] + db)
                rows.append(p); cols.append(idx); vals.append(wr * wg * wb)
    return csr_matrix((np.concatenate(vals), (np.concatenate(rows), np.concatenate(cols))), shape=(len(x), n ** 3))


def _laplacian(n):
    """Second differences along each axis of the n^3 grid (penalising curvature: unseen colours follow a straight
    line from the seen ones)."""
    from scipy.sparse import vstack, coo_matrix
    idx = np.arange(n ** 3).reshape(n, n, n)
    blocks = []
    for ax in range(3):
        a = np.moveaxis(idx, ax, 0)
        c, lo, hi = a[1:-1].ravel(), a[:-2].ravel(), a[2:].ravel()
        m = len(c)
        r = np.repeat(np.arange(m), 3)
        cols = np.stack([lo, c, hi], 1).ravel()
        v = np.tile([1.0, -2.0, 1.0], m)
        blocks.append(coo_matrix((v, (r, cols)), shape=(m, n ** 3)))
    return vstack(blocks).tocsr()


def sample(pairs, k=250_000, seed=0):
    """Pixels from every pair (the same number from each), as (src, dst) rows."""
    rng = np.random.default_rng(seed)
    S, D = [], []
    per = max(1, k // len(pairs))
    for b, a in pairs:
        if a.shape[:2] != b.shape[:2]:
            a = resize(a, (b.shape[1], b.shape[0]))
        s, d = b.reshape(-1, 3), a.reshape(-1, 3)
        i = rng.choice(len(s), size=min(per, len(s)), replace=False)
        S.append(s[i]); D.append(d[i])
    return np.concatenate(S), np.concatenate(D)


def local_edit(rest: float, total: float) -> bool:
    """Is what a fitted LUT left over too much to be a global grade? (Measured: global grades leave at most 0.43,
    a vignette 4.0 of 15.4. Set after seeing the held-out vignette, so not independently tested.)"""
    return rest > 2.0 and rest > 0.15 * total


def fit(pairs, n=N, smooth=SMOOTH, k=250_000) -> np.ndarray:
    """A LUT that takes every before to its after, as closely as one colour-to-colour function can."""
    from scipy.sparse import identity as speye
    from scipy.sparse.linalg import splu
    src, dst = sample(pairs, k)
    A = _weights(src, n)
    L = _laplacian(n)
    # the pull on each node is relative to how many pixels reach it, so `smooth` means the same for any sample size
    lam = smooth * len(src) / n ** 3
    M = (A.T @ A + lam * (L.T @ L) + 1e-6 * speye(n ** 3)).tocsc()
    lu = splu(M)
    base = identity(n).reshape(-1, 3)
    rhs = A.T @ dst + 1e-6 * base
    out = np.stack([lu.solve(np.asarray(rhs[:, c]).ravel()) for c in range(3)], -1)
    return np.clip(out, 0, 1).reshape(n, n, n, 3).astype(np.float32)


# ---------------------------------------------------------------- the local part (a vignette, a graduated filter)

def _basis(h, w):
    """Smooth functions of position: centred, scaled so the corner is at radius 1 for any shape."""
    y, x = np.mgrid[0:h, 0:w].astype(np.float32)
    half = np.hypot(w, h) / 2
    u, v = (x - (w - 1) / 2) / half, (y - (h - 1) / 2) / half
    r2 = u * u + v * v
    return np.stack([np.ones_like(u), u, v, u * u, u * v, v * v, u ** 3, u * u * v, u * v * v, v ** 3, r2 * r2, r2 ** 3], -1)


def _lum(img):
    return img @ np.array([0.2126, 0.7152, 0.0722], np.float32)


def mask_from(coef, h, w) -> np.ndarray:
    """The brightness map (0..1, brightest point 1) at any size."""
    g = np.exp(_basis(h, w) @ coef)
    return (g / g.max()).astype(np.float32)


def _fit_gain(pairs, preds):
    """log(after / LUT(before)) in brightness, as a smooth function of position, over every pair."""
    X, Y = [], []
    for (_, a), p in zip(pairs, preds):
        h, w = p.shape[:2]
        s = max(1, round(max(h, w) / 240))                         # about 240 px a side is plenty for a smooth map
        la, lp = _lum(a[::s, ::s]), _lum(p[::s, ::s])
        ok = (la > 0.03) & (la < 0.97) & (lp > 0.03) & (lp < 0.97)
        X.append(_basis(h, w)[::s, ::s][ok]); Y.append(np.log(la[ok] / lp[ok]))
    X, Y = np.concatenate(X), np.concatenate(Y)
    wts = np.ones_like(Y)
    for _ in range(3):                                               # reweight: edges and highlights don't pull it
        sw = np.sqrt(wts)
        coef, *_ = np.linalg.lstsq(X * sw[:, None], Y * sw, rcond=None)
        r = np.abs(Y - X @ coef)
        wts = 1 / np.maximum(r / (1.5 * np.median(r) + 1e-6), 1)
    return coef


def _same(b, a):
    return a if a.shape == b.shape else resize(a, (b.shape[1], b.shape[0]))


def fit_local(pairs, smooth=SMOOTH, rounds=3):
    """A LUT and a brightness map over the frame, fitted together: after ~= mask(x, y) * LUT(before).
    The map is shared by every pair (a vignette or a graduated filter is part of the look, not of one photo)."""
    pairs = [(b, _same(b, a)) for b, a in pairs]
    masks = [np.ones(b.shape[:2], np.float32) for b, _ in pairs]
    coef = None
    for _ in range(rounds):
        lut = fit([(b, np.clip(a / np.maximum(m, 0.05)[..., None], 0, 1)) for (b, a), m in zip(pairs, masks)], smooth=smooth)
        preds = [apply(lut, b) for b, _ in pairs]
        coef = _fit_gain(pairs, preds)
        coef[0] = 0
        masks = [mask_from(coef, *b.shape[:2]) for b, _ in pairs]
    lut = fit([(b, np.clip(a / np.maximum(m, 0.05)[..., None], 0, 1)) for (b, a), m in zip(pairs, masks)], smooth=smooth)
    return lut, coef


LAST_NOTE = ""       # what fit_grade left out and why ("" when nothing was)


def _shrink(img, side):
    k = side / max(img.shape[:2])
    return img if k >= 1 else resize(img, (round(img.shape[1] * k), round(img.shape[0] * k)))


def fit_grade(pairs, smooth=SMOOTH, local=True):
    """What `fit` does: a LUT; and when it leaves a local-sized rest, a LUT plus brightness map, kept only if the map
    cuts the rest by a quarter or more. Returns (lut, map coefficients or None, change per pair, rest per pair)."""
    pairs = [(b, _same(b, a)) for b, a in pairs]
    lut = fit(pairs, smooth=smooth)
    total = [delta_e(b, a) for b, a in pairs]
    rest = [delta_e(apply(lut, b), a) for b, a in pairs]
    global LAST_NOTE
    LAST_NOTE = ""
    if local and any(local_edit(r, t) for r, t in zip(rest, total)):
        llut = None
        # short of memory: try again on smaller copies (the map is smooth, so half size loses nothing that shows)
        for side in (None, 800, 480):
            try:
                small = pairs if side is None else [(_shrink(b, side), _shrink(a, side)) for b, a in pairs]
                llut, coef = fit_local(small, smooth=smooth)
                if side:
                    print(f"(the brightness map was fitted on copies {side} px across: the computer was short of memory)")
                break
            except MemoryError:
                import gc
                gc.collect()
        if llut is None:
            LAST_NOTE = ("the brightness map (vignette) part could not be fitted: the computer ran short of memory. This "
                         "look is the colour LUT only; fit again when less is running (or with a smaller --max-side) to "
                         "get the brightness map too")
            print(LAST_NOTE)
            return lut, None, total, rest
        try:
            lrest = [delta_e(apply_mask(apply(llut, b), mask_from(coef, *b.shape[:2])), a) for b, a in pairs]
        except MemoryError:                  # the map is size-free: judge it on small copies
            lrest = [delta_e(apply_mask(apply(llut, b), mask_from(coef, *b.shape[:2])), a)
                     for b, a in ((_shrink(b, 480), _shrink(a, 480)) for b, a in pairs)]
        if np.mean(lrest) < 0.75 * np.mean(rest):
            return llut, coef, total, lrest
    return lut, None, total, rest


def apply_mask(img, mask_img):
    """Darken a picture by a saved brightness map (any size: it is stretched to the picture)."""
    m = mask_img if mask_img.ndim == 2 else mask_img[..., 0]
    if m.shape != img.shape[:2]:
        m = resize(m, (img.shape[1], img.shape[0]))
    return img * m[..., None]


def save_mask(mask, path):
    import cv2
    cv2.imwrite(str(path), (np.clip(mask, 0, 1) * 65535 + 0.5).astype(np.uint16))


def fit_affine(pairs) -> np.ndarray:
    """The simplest baseline: one 3x4 colour matrix, as a LUT."""
    src, dst = sample(pairs, 100_000)
    X = np.c_[src, np.ones(len(src))]
    M, *_ = np.linalg.lstsq(X, dst, rcond=None)
    g = identity().reshape(-1, 3)
    return np.clip(np.c_[g, np.ones(len(g))] @ M, 0, 1).reshape(N, N, N, 3).astype(np.float32)


# ---------------------------------------------------------------- does a look hold up on the picture it is for?

BLOTCH = 2.4   # added colour detail in flat areas (CIELAB a/b per pixel, the worst of 3 frames) above which a look
               # reads as blotchy. From one case, so an untuned guess: the Haiku test's foggy clip measured 3.0 with
               # the old smoothing (visibly blotchy), 1.9 with the new (clean), 0.4-0.6 for the library's looks


def _video_frames(path, n=3) -> list:
    """n frames spread over a video."""
    out = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(path)],
                         capture_output=True, text=True)
    dur = float(out.stdout.strip() or 0) or 1.0
    return [_frame(path, dur * (i + 0.5) / n) for i in range(n)]


def blotches(lut, img, mask=None) -> float:
    """How much colour detail the look adds where the picture is smooth (fog, sky, skin, walls): a LUT fitted on
    pictures that don't reach those colours can split one soft grey into cream and blue patches. 0 adds none."""
    out = apply(lut, img)
    if mask is not None:
        out = apply_mask(out, mask)
    def grad(x):
        x = to_lab(x)[..., 1:]
        return np.abs(np.diff(x, axis=0))[:, :-1].sum(-1) + np.abs(np.diff(x, axis=1))[:-1].sum(-1)
    gs, go = grad(img), grad(out)
    flat = gs < np.percentile(gs, 40)
    return float(go[flat].mean() - gs[flat].mean())


def check_on(lut, target, mask=None) -> str:
    """The look on the picture or video it is for: a line saying whether it holds up there."""
    is_video = str(target).lower().endswith((".mp4", ".mov", ".webm", ".mkv"))
    imgs = _video_frames(target) if is_video else [load(target, 1200)]
    m = None
    worst = 0.0
    for img in imgs:
        if mask is not None:
            m = resize(mask[..., None].repeat(3, -1), (img.shape[1], img.shape[0]))[..., 0]
        for side in (None, 800, 480):           # short of memory: measure on a smaller copy
            try:
                im = img if side is None else _shrink(img, side)
                mm = m if side is None or m is None else resize(m[..., None].repeat(3, -1), (im.shape[1], im.shape[0]))[..., 0]
                worst = max(worst, blotches(lut, im, mm))
                break
            except MemoryError:
                import gc
                gc.collect()
    name = Path(target).name
    if worst > BLOTCH:
        return (f"WARNING on {name}: the look adds blotches ({worst:.1f}, over {BLOTCH:g}): soft areas (fog, sky, walls) "
                "split into patches of different colour, because the pairs don't contain colours like these. Look at a "
                "frame. Fixes: add a before/after pair closer to this footage, fit with a higher --smooth (1.0), or "
                "use a named look from GRADES.md instead; say so in the report")
    return f"on {name}: no blotches ({worst:.1f}, under {BLOTCH:g})"


# ---------------------------------------------------------------- colour science bits

def to_lab(img):
    from skimage.color import rgb2lab
    return rgb2lab(np.clip(img, 0, 1))


def delta_e(a, b) -> float:
    """Mean CIEDE2000 between two pictures (1 = just noticeable side by side, 2-3 = noticeable, 5+ = obvious)."""
    from skimage.color import deltaE_ciede2000
    return float(np.mean(deltaE_ciede2000(to_lab(a), to_lab(b))))


def match(reference: np.ndarray, target: np.ndarray, n=N, strength=1.0) -> np.ndarray:
    """No pair: move the target's colours to the reference's, as a LUT. Lightness by histogram matching (keeps the
    tone curve's shape), colour by mean and spread in Lab (Reinhard). strength 0..1 blends it with no change."""
    from skimage.color import lab2rgb
    ref, tgt = to_lab(reference).reshape(-1, 3), to_lab(target).reshape(-1, 3)
    qs = np.linspace(0, 100, 257)
    tq, rq = np.percentile(tgt[:, 0], qs), np.percentile(ref[:, 0], qs)
    tq = np.maximum.accumulate(tq + np.arange(len(tq)) * 1e-6)
    g = identity(n).reshape(-1, 3)
    lab = to_lab(g.reshape(n, n * n, 3)).reshape(-1, 3)
    L = np.interp(lab[:, 0], tq, rq)
    ab = (lab[:, 1:] - tgt[:, 1:].mean(0)) * (ref[:, 1:].std(0) / np.maximum(tgt[:, 1:].std(0), 1e-3)) + ref[:, 1:].mean(0)
    import warnings
    with warnings.catch_warnings():                                      # colours outside sRGB are clipped below
        warnings.simplefilter("ignore")
        out = lab2rgb(np.c_[L, ab].reshape(n, n * n, 3)).reshape(-1, 3)
    out = g + strength * (out - g)
    return np.clip(out, 0, 1).reshape(n, n, n, 3).astype(np.float32)


def describe(lut: np.ndarray) -> dict:
    """The grade in numbers and words, read off the LUT at a grey ramp and a ring of colours."""
    from skimage.color import rgb2lab
    greys = np.linspace(0.05, 0.95, 10, dtype=np.float32)
    gin = np.stack([greys] * 3, -1)[None]
    gout = apply(lut, gin)
    lin, lout = rgb2lab(gin)[0], rgb2lab(gout)[0]
    mid, dark, light = 4, 1, 8
    slope = (lout[6, 0] - lout[2, 0]) / max(lin[6, 0] - lin[2, 0], 1e-3)
    hues = np.linspace(0, 1, 12, endpoint=False)
    import colorsys
    ring = np.array([colorsys.hsv_to_rgb(h, 0.45, 0.7) for h in hues], np.float32)[None]
    cin, cout = rgb2lab(ring)[0], rgb2lab(apply(lut, ring))[0]
    chroma = float(np.mean(np.hypot(cout[:, 1], cout[:, 2])) / np.mean(np.hypot(cin[:, 1], cin[:, 2])))
    d = {"brightness": round(float(lout[mid, 0] - lin[mid, 0]), 1),          # L* of mid grey (+ = brighter)
         "contrast": round(float(slope), 2),                                  # 1 = unchanged
         "black_level": round(float(lout[0, 0] - lin[0, 0]), 1),             # + = lifted (faded) shadows
         "white_level": round(float(lout[-1, 0] - lin[-1, 0]), 1),           # - = rolled-off highlights
         "shadow_tint": [round(float(lout[dark, 1]), 1), round(float(lout[dark, 2]), 1)],   # a*, b* (+a red, +b yellow)
         "mid_tint": [round(float(lout[mid, 1]), 1), round(float(lout[mid, 2]), 1)],
         "highlight_tint": [round(float(lout[light, 1]), 1), round(float(lout[light, 2]), 1)],
         "saturation": round(chroma, 2)}                                     # 1 = unchanged
    w = []
    if abs(d["brightness"]) > 2: w.append("brighter" if d["brightness"] > 0 else "darker")
    if abs(d["contrast"] - 1) > 0.06: w.append("more contrast" if d["contrast"] > 1 else "less contrast")
    if d["black_level"] > 2.5: w.append("lifted, faded blacks")
    if d["white_level"] < -2.5: w.append("softened highlights")
    def tint(ab, where):
        a, b = ab
        if np.hypot(a, b) < 2.5: return
        warm = "warm" if b > 0 else "cool"
        if abs(a) > abs(b): warm = "magenta" if a > 0 else "green"
        if b < -2.5 and a < 0: warm = "teal"
        w.append(f"{warm} {where}")
    tint(d["shadow_tint"], "shadows"); tint(d["mid_tint"], "midtones"); tint(d["highlight_tint"], "highlights")
    if abs(d["saturation"] - 1) > 0.08: w.append("more saturated" if d["saturation"] > 1 else "less saturated")
    if d["saturation"] < 0.15: w[-1:] = ["black and white"]
    d["words"] = ", ".join(w) or "almost no change"
    return d


# ---------------------------------------------------------------- .cube files

def write_cube(lut: np.ndarray, path, title="jev-design grade"):
    n = lut.shape[0]
    lines = [f'TITLE "{title}"', f"LUT_3D_SIZE {n}", "DOMAIN_MIN 0 0 0", "DOMAIN_MAX 1 1 1"]
    # .cube order: red changes fastest, then green, then blue
    for b in range(n):
        for g in range(n):
            for r in range(n):
                v = lut[r, g, b]
                lines.append(f"{v[0]:.4f} {v[1]:.4f} {v[2]:.4f}")   # 1/10000: far finer than 8- or 10-bit video
    Path(path).write_text("\n".join(lines) + "\n", encoding="ascii")


def read_cube(path) -> np.ndarray:
    n, vals = None, []
    for ln in Path(path).read_text(encoding="utf-8", errors="replace").splitlines():
        s = ln.strip()
        if not s or s.startswith("#"):
            continue
        if s.upper().startswith("LUT_3D_SIZE"):
            n = int(s.split()[1])
        elif s[0].isdigit() or s[0] in "-.":
            vals.append([float(x) for x in s.split()[:3]])
    if not n or len(vals) != n ** 3:
        raise ValueError(f"{path}: not a 3D .cube (size {n}, {len(vals)} rows)")
    a = np.array(vals, np.float32).reshape(n, n, n, 3)      # [b][g][r]
    return np.transpose(a, (2, 1, 0, 3)).copy()


# ---------------------------------------------------------------- ffmpeg

def _ffmpeg_lut_filter(cube: Path) -> tuple[str, str]:
    """lut3d wants the path inside a filter string, where ':' and '\\' are special: run ffmpeg from the cube's folder."""
    return f"lut3d=file='{cube.name}':interp=tetrahedral", str(cube.parent)


def _encoder() -> list[str]:
    try:
        r = subprocess.run(["ffmpeg", "-hide_banner", "-f", "lavfi", "-i", "color=c=black:s=256x256:d=0.1", "-c:v",
                            "h264_nvenc", "-f", "null", "-"], capture_output=True, timeout=20)
        if r.returncode == 0:
            return ["-c:v", "h264_nvenc", "-preset", "p5", "-cq", "19"]
    except Exception:  # noqa: BLE001
        pass
    return ["-c:v", "libx264", "-crf", "17", "-preset", "medium"]


def video(cube, src, out, extra_filter="", mask=None):
    cube, src, out = Path(cube).resolve(), Path(src).resolve(), Path(out).resolve()
    f, cwd = _ffmpeg_lut_filter(cube)
    vf = f + ("," + extra_filter if extra_filter else "")
    if mask:
        # the map is one still, held for the whole clip (blend repeats its last frame), stretched to the video
        wh = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height",
                             "-of", "csv=p=0:s=x", str(src)], capture_output=True, text=True, check=True).stdout.split()[0]
        fc = (f"[0:v]{vf},format=gbrp16le[g];[1:v]scale={wh.replace('x', ':')}:flags=bicubic,format=gbrp16le[m];"
              f"[g][m]blend=all_mode=multiply,format=yuv420p[v]")
        cmd = ["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", str(src), "-i", str(Path(mask).resolve()),
               "-filter_complex", fc, "-map", "[v]", "-map", "0:a?", *_encoder(),
               "-pix_fmt", "yuv420p", "-c:a", "copy", "-movflags", "+faststart", str(out)]
    else:
        cmd = ["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", str(src), "-vf", vf, *_encoder(),
               "-pix_fmt", "yuv420p", "-c:a", "copy", "-movflags", "+faststart", str(out)]
    subprocess.run(cmd, check=True, cwd=cwd)


def from_ffmpeg(chain: str, n=N) -> np.ndarray:
    """Any ffmpeg colour filter chain as a LUT: grade an identity Hald image with it and read it back."""
    level = 8                                     # Hald level 8: 64^3 colours in a 512x512 image
    with tempfile.TemporaryDirectory() as td:
        src, dst = Path(td) / "id.png", Path(td) / "out.png"
        subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i", f"haldclutsrc={level}",
                        "-frames:v", "1", "-pix_fmt", "rgb48be", str(src)], check=True)
        subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", str(src), "-vf", chain + ",format=rgb48be",
                        "-frames:v", "1", str(dst)], check=True)
        h = load(dst)
    m = level * level                             # 64 levels per channel; red fastest, then green, then blue
    h = h.reshape(m, m, m, 3)                     # [b][g][r]
    big = np.transpose(h, (2, 1, 0, 3))
    if n == m:
        return big
    from scipy.ndimage import map_coordinates
    g = np.linspace(0, m - 1, n)
    R, G, B = np.meshgrid(g, g, g, indexing="ij")
    return np.stack([map_coordinates(big[..., c], [R, G, B], order=1) for c in range(3)], -1).astype(np.float32)


# ---------------------------------------------------------------- the command

# ---------------------------------------------------------------- adjustments (sliders, on top of a look)
# Each slider is 0 when untouched. They work on the look's output colours, so a look + adjustments is still one LUT.
ADJUST = {
    "exposure":    (-1.0, 1.0, "Exposure", "brighter or darker overall (1 = one stop)"),
    "contrast":    (-1.0, 1.0, "Contrast", "more or less difference between darks and lights"),
    "blacks":      (-1.0, 1.0, "Blacks", "the very darkest tones: down = deeper, crushed blacks; up = lifted, faded"),
    "shadows":     (-1.0, 1.0, "Shadows", "dark tones: down = darker darks, up = open them up"),
    "highlights":  (-1.0, 1.0, "Highlights", "light tones: down = recover/soften, up = brighter"),
    "whites":      (-1.0, 1.0, "Whites", "the very brightest tones"),
    "saturation":  (-1.0, 1.0, "Saturation", "all colours stronger or weaker (-1 = black and white)"),
    "vibrance":    (-1.0, 1.0, "Vibrance", "dull colours stronger, already-strong ones left alone"),
    "temperature": (-1.0, 1.0, "Warmth", "up = warmer (orange), down = cooler (blue)"),
    "tint":        (-1.0, 1.0, "Tint", "up = magenta, down = green"),
    "shadow_hue":  (0.0, 360.0, "Shadow colour", "the hue the shadows lean to (0 red, 30 orange, 200 teal, 220 blue)"),
    "shadow_tone": (0.0, 1.0, "Shadow colour amount", "how much the shadows take that colour"),
    "highlight_hue":  (0.0, 360.0, "Highlight colour", "the hue the highlights lean to"),
    "highlight_tone": (0.0, 1.0, "Highlight colour amount", "how much the highlights take that colour"),
}


def clean_adjust(d) -> dict:
    """Only known sliders, as numbers in range; untouched ones left out."""
    out = {}
    for k, v in (d or {}).items() if isinstance(d, dict) else []:
        if k in ADJUST:
            try:
                x = float(v)
            except (TypeError, ValueError):
                continue
            lo, hi = ADJUST[k][:2]
            x = round(max(lo, min(hi, x)), 3 if hi <= 1 else 0)
            if x:
                out[k] = x
    return out


def _hue_rgb(h):
    import colorsys
    return np.array(colorsys.hsv_to_rgb((h % 360) / 360, 1, 1), dtype=np.float32)


def adjust_rgb(x, a: dict):
    """Apply the sliders to colours (any array ending in RGB, 0..1): a LUT's outputs or a picture."""
    a = clean_adjust(a)
    if not a:
        return x
    x = np.asarray(x, dtype=np.float32).copy()
    w = np.array([0.2126, 0.7152, 0.0722], dtype=np.float32)
    if a.get("exposure"):
        x = x * (2.0 ** a["exposure"])
    t, n = a.get("temperature", 0.0), a.get("tint", 0.0)
    if t or n:
        x = x * np.array([1 + 0.10 * t + 0.03 * n, 1 - 0.07 * n, 1 - 0.12 * t + 0.03 * n], dtype=np.float32)
    lum = np.clip(x @ w, 0, 1)
    d = np.zeros_like(lum)
    if a.get("blacks"):
        d += a["blacks"] * 0.10 * np.clip(1 - lum / 0.3, 0, 1) ** 2
    if a.get("shadows"):
        d += a["shadows"] * 0.14 * np.exp(-((lum - 0.25) / 0.17) ** 2)
    if a.get("highlights"):
        d += a["highlights"] * 0.14 * np.exp(-((lum - 0.75) / 0.17) ** 2)
    if a.get("whites"):
        d += a["whites"] * 0.10 * np.clip((lum - 0.7) / 0.3, 0, 1) ** 2
    if a.get("contrast"):
        s_curve = lum * lum * (3 - 2 * lum)
        d += a["contrast"] * 0.9 * (s_curve - lum)
    x = x + d[..., None]
    lum = x @ w
    sat, vib = a.get("saturation", 0.0), a.get("vibrance", 0.0)
    if sat or vib:
        chroma = x - lum[..., None]
        spread = np.clip(x.max(-1) - x.min(-1), 0, 1)
        k = 1 + sat + vib * (1 - spread) ** 2 * 1.2
        x = lum[..., None] + chroma * np.clip(k, 0, None)[..., None]
    for part, weight in (("shadow", lambda l: np.clip(1 - l / 0.5, 0, 1) ** 2), ("highlight", lambda l: np.clip((l - 0.5) / 0.5, 0, 1) ** 2)):
        amt = a.get(part + "_tone", 0.0)
        if amt:
            c = _hue_rgb(a.get(part + "_hue", 0.0))
            c = c - c @ w                      # the colour without its brightness: tints, doesn't brighten
            x = x + amt * 0.18 * weight(np.clip(lum, 0, 1))[..., None] * c
    return np.clip(x, 0, 1)


def measure(img) -> dict:
    """Numbers to check a grade by (0..1 unless said): where the blacks and whites sit, how much is crushed or
    clipped, the tones' middle, how colourful and how warm it is."""
    w = np.array([0.2126, 0.7152, 0.0722], dtype=np.float32)
    lum = np.clip(img @ w, 0, 1)
    spread = img.max(-1) - img.min(-1)
    p = lambda q: float(np.percentile(lum, q))
    out = {"black_point": p(1), "shadows": float(lum[lum < 0.33].mean()) if (lum < 0.33).any() else 0.0,
           "midtones": p(50), "highlights": float(lum[lum > 0.66].mean()) if (lum > 0.66).any() else 1.0,
           "white_point": p(99), "crushed_pct": float((lum < 0.02).mean() * 100), "clipped_pct": float((lum > 0.98).mean() * 100),
           "contrast": float(lum.std()), "saturation": float(spread.mean()),
           "warmth": float((img[..., 0] - img[..., 2]).mean()), "tint": float((img[..., 1] - (img[..., 0] + img[..., 2]) / 2).mean())}
    return {k: round(v, 3) for k, v in out.items()}


def visible(a, b) -> float:
    """How much a change shows: CIEDE2000 in the most-changed tenth of the picture (so a change to the darks alone
    still counts). Measured on the slider table's own values: "a bit" about 2, plain 3 to 5, "a lot" 6 or more."""
    from skimage.color import deltaE_ciede2000
    if a.shape != b.shape:
        b = resize(b, (a.shape[1], a.shape[0]))
    k = max(1, round(max(a.shape[:2]) / 400))
    return float(np.percentile(deltaE_ciede2000(to_lab(a[::k, ::k]), to_lab(b[::k, ::k])), 90))


def visible_words(v) -> str:
    if v < 1.0:
        return "none to see"
    if v < 3.0:
        return "slight (right for 'a bit'; too little for a plain request: go further)"
    if v < 6.0:
        return "clear (right for a plain request)"
    return "strong (right for 'a lot'; too much for 'a bit')"


MEASURE_NOTES = {"black_point": "darkest 1%", "shadows": "mean of the darks", "midtones": "median", "highlights": "mean of the lights",
                 "white_point": "brightest 1%", "crushed_pct": "% pure black", "clipped_pct": "% pure white",
                 "contrast": "tone spread", "saturation": "colourfulness", "warmth": "+ warm / - cool", "tint": "+ green / - magenta"}


def main(argv=None):
    for s in (sys.stdout, sys.stderr):
        if hasattr(s, "reconfigure"):
            s.reconfigure(errors="replace")
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    sub = ap.add_subparsers(dest="cmd", required=True)
    p = sub.add_parser("fit"); p.add_argument("pictures", nargs="+"); p.add_argument("--out", required=True)
    p.add_argument("--smooth", type=float, default=SMOOTH); p.add_argument("--max-side", type=int, default=1600)
    p.add_argument("--no-local", action="store_true", help="never add a brightness map, only the LUT")
    p.add_argument("--for", dest="target", help="the picture or video the look is for: checks it holds up there (blotches)")
    p = sub.add_parser("check", help="does a look hold up on this picture or video (blotches on colours it never saw)?")
    p.add_argument("cube"); p.add_argument("target"); p.add_argument("--mask")
    p = sub.add_parser("match"); p.add_argument("reference"); p.add_argument("target"); p.add_argument("--out", required=True)
    p.add_argument("--strength", type=float, default=1.0)
    p = sub.add_parser("apply"); p.add_argument("cube"); p.add_argument("picture"); p.add_argument("--out", required=True)
    p.add_argument("--mask", help="the brightness map fit wrote beside the .cube (a vignette or graduated filter)")
    p = sub.add_parser("video"); p.add_argument("cube"); p.add_argument("src"); p.add_argument("--out", required=True)
    p.add_argument("--mask", help="the brightness map fit wrote beside the .cube (a vignette or graduated filter)")
    p = sub.add_parser("adjust", help="put slider values (and optionally a look) on a picture")
    p.add_argument("picture"); p.add_argument("--set", default="{}", help='JSON, e.g. {"blacks": -0.3, "vibrance": 0.35}')
    p.add_argument("--look", help="a .cube to apply first"); p.add_argument("--strength", type=float, default=1.0)
    p.add_argument("--mask", help="the look's brightness map, if it has one"); p.add_argument("--out", required=True)
    p = sub.add_parser("measure", help="the numbers to check a grade by")
    p.add_argument("picture"); p.add_argument("--vs", help="another picture (e.g. the one before your change): show both")
    p = sub.add_parser("sliders", help="the adjustment sliders, their ranges and what each does")
    p = sub.add_parser("describe"); p.add_argument("cube")
    p = sub.add_parser("from-ffmpeg"); p.add_argument("chain"); p.add_argument("--out", required=True)
    a = ap.parse_args(argv)

    if a.cmd == "fit":
        print(f"fitting {len(a.pictures) // 2} pair(s): this can take a few minutes and prints the result when it is "
              "done; wait for it", flush=True)
        if len(a.pictures) % 2:
            raise SystemExit("fit takes pairs: BEFORE AFTER [BEFORE AFTER ...]")
        pairs = [(load(a.pictures[i], a.max_side), load(a.pictures[i + 1], a.max_side)) for i in range(0, len(a.pictures), 2)]
        pairs = [(b, _same(b, af)) for b, af in pairs]
        lut, coef, total, rest = fit_grade(pairs, smooth=a.smooth, local=not a.no_local)
        names = [Path(n).name for n in a.pictures[::2]]
        mask_path = None
        if coef is not None:
            mask_path = Path(a.out).with_name(Path(a.out).stem + "_mask.png")
            b0 = pairs[0][0]
            k = 1920 / max(b0.shape[:2])
            save_mask(mask_from(coef, round(b0.shape[0] * k), round(b0.shape[1] * k)), mask_path)
        write_cube(lut, a.out, Path(a.out).stem)
        for n, t, r in zip(names, total, rest):
            print(f"{n}: the grade changed it by {t:.1f} dE; the grade reproduces it to {r:.1f} dE"
                  + ("  (a large rest: part of this edit is local, a mask or a brush, which neither a LUT nor a "
                     "brightness map can carry)" if local_edit(r, t) else ""))
        print(f"{a.out}: {describe(lut)['words']}")
        if mask_path:
            m = load(mask_path)[..., 0]
            print(f"{mask_path}: part of the edit was a brightness change over the frame (a vignette or a graduated "
                  f"filter; darkest {m.min():.2f} of the brightest). It is part of the look: apply BOTH, with "
                  f"--mask {mask_path} on apply and video. corners: {[round(float(x), 2) for x in m[[0, -1]][:, [0, -1]].ravel()]}, "
                  f"top/bottom middle: {m[0, m.shape[1] // 2]:.2f}/{m[-1, m.shape[1] // 2]:.2f}")
        if a.target:
            print(check_on(lut, a.target, load(mask_path)[..., 0] if mask_path else None))
    elif a.cmd == "check":
        print(check_on(read_cube(a.cube), a.target, load(a.mask)[..., 0] if a.mask else None))
    elif a.cmd == "match":
        tgt = load(a.target, 1200) if not a.target.lower().endswith((".mp4", ".mov", ".webm", ".mkv")) else _frame(a.target)
        lut = match(load(a.reference, 1200), tgt, strength=a.strength)
        write_cube(lut, a.out, Path(a.out).stem)
        print(f"{a.out}: {describe(lut)['words']}")
    elif a.cmd == "apply":
        img = apply(read_cube(a.cube), load(a.picture))
        save(apply_mask(img, load(a.mask)[..., 0]) if a.mask else img, a.out)
        print(a.out)
    elif a.cmd == "video":
        video(a.cube, a.src, a.out, mask=a.mask)
        print(a.out)
    elif a.cmd == "adjust":
        lut = identity()
        if a.look:
            lut = read_cube(a.look)
            if a.strength < 1:
                lut = identity(lut.shape[0]) + max(0.0, a.strength) * (lut - identity(lut.shape[0]))
        adj = clean_adjust(json.loads(a.set))
        img = apply(adjust_rgb(lut, adj), load(a.picture))
        save(apply_mask(img, load(a.mask)[..., 0]) if a.mask else img, a.out)
        print(a.out, json.dumps(adj))
    elif a.cmd == "measure":
        img = load(a.picture, 1200)
        m = measure(img)
        other = load(a.vs, 1200) if a.vs else None
        o = measure(other) if a.vs else None
        for k, v in m.items():
            print(f"{k:13} {v:7.3f}" + (f"   (other: {o[k]:7.3f}, change {v - o[k]:+.3f})" if o else "") + f"   {MEASURE_NOTES[k]}")
        if other is not None:
            v = visible(img, other)
            print(f"{'visible':13} {v:7.1f}   how much the change shows: {visible_words(v)}")
    elif a.cmd == "sliders":
        for k, (lo, hi, name, what) in ADJUST.items():
            print(f"{k:15} {lo:g}..{hi:g}  {name}: {what}")
    elif a.cmd == "describe":
        print(json.dumps(describe(read_cube(a.cube)), indent=1))
    elif a.cmd == "from-ffmpeg":
        lut = from_ffmpeg(a.chain)
        write_cube(lut, a.out, Path(a.out).stem)
        print(f"{a.out}: {describe(lut)['words']}")


def _frame(video_path, at=1.0) -> np.ndarray:
    """One frame of a video (for `match` against footage)."""
    with tempfile.TemporaryDirectory() as td:
        p = Path(td) / "f.png"
        subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-ss", str(at), "-i", str(video_path),
                        "-frames:v", "1", str(p)], check=True)
        return load(p, 1200)


if __name__ == "__main__":
    main()
