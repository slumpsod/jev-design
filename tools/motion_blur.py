"""Motion blur for films: each frame is the average of several moments inside a shutter, like a film camera's.

tools/render_motion.py renders a film in passes when blur is on:

1. Every frame once, at its own moment (what it always did). From these, how far things move between neighbouring
   frames is measured, and each frame gets a first number of samples: 1 where nothing moves (most holds), more where
   something moves fast.
2. The frames that move are shot again at moments spread evenly across the shutter and averaged in linear light.
3. Each blurred frame is checked (settled): if averaging every other sample gives a different picture, the samples
   were too far apart for something in it, so it gets a moment between every two and is checked again, up to `most`.
   This catches what the first guess misses, like a small spark that jumps further than it is wide.

Every pass shoots in time order (frame by frame, and inside a frame), so a 3D stage that steps forward from its start
builds again only once a pass, when the pass begins.

The shutter is a fraction of a frame (0.5 is a film camera's 180-degree shutter: 1/60 s at 30 fps). It never spans a
hard cut: the film hands the renderer its cut times (film.cut(at), film.show(...) and every tl.set, which jump
instead of moving), and a frame's samples stay on its own side of the cut, so a cut stays a clean cut.

The approach follows Multiplane (github.com/LBEILC/Multiplane, Apache-2.0): a centred shutter clamped at declared
cuts, averaging in linear light, a static-frame skip, an edge-normalised motion estimate to choose the sample count,
and nested sample grids refined until the frame stops changing. This is our own code, written for Pantheon's renderer; nothing of Multiplane's is copied.
"""
from __future__ import annotations

import io
import math

import numpy as np

CUT_EPS = 1e-5        # a sample this close to a cut is moved onto its own side of it (a tl.set lasts 1e-6 s)
MAX_GAP_PX = 2.0      # samples no further apart than this on screen, so the blur is a smooth streak, not copies
SAMPLE_COUNTS = (1, 3, 5, 9, 17, 33)   # odd, so the frame's own moment is one of them and pass 1's shot is reused;
                                       # each is the one before with a moment between every two (2n-1)


def window(t: float, fps: float, duration: float, cuts, shutter: float) -> tuple[float, float]:
    """The moments the shutter is open for the frame at t: t +- shutter/2 frames, clamped so it never crosses a cut
    (a frame at or after a cut only sees after it; a frame before it only sees before it)."""
    half = shutter / fps / 2
    lo, hi = max(0.0, t - half), min(duration, t + half)
    for c in cuts:
        if c <= t:
            lo = max(lo, c + CUT_EPS if c > 0 else lo)
        else:
            hi = min(hi, c - CUT_EPS)
    lo, hi = min(lo, t), max(hi, t)        # the frame's own moment is always inside (a cut at t itself included)
    return lo, hi


def sample_times(t: float, fps: float, duration: float, cuts, shutter: float, n: int) -> list[float]:
    """n moments evenly across the shutter, from its opening to its closing, clamped at cuts, in time order. With an
    odd n and no clamping, the middle one is t itself (pass 1's shot is reused). The counts 3, 5, 9, 17, 33 nest: each
    grid is the one before with a moment added between every two (refine), so a frame that needs more samples keeps
    the ones it has."""
    if n <= 1:
        return [t]
    lo, hi = window(t, fps, duration, cuts, shutter)
    if hi - lo < 1e-9:
        return [t]
    # spread over what is left of the shutter: next to a cut it closes early (or opens late) rather than piling
    # samples on the last moment before the cut
    return [lo + i / (n - 1) * (hi - lo) for i in range(n)]


def refine(times: list[float]) -> list[float]:
    """The moments to add so a grid of n becomes the grid of 2n-1: one between every two, in time order."""
    return [(a + b) / 2 for a, b in zip(times, times[1:])]


def weights(n: int) -> np.ndarray:
    """How much each of n evenly spaced moments counts towards the frame: the trapezoid rule, so the two at the
    shutter's edges count half (each stands for half a slice), and a grid and its refinement agree on a steady
    picture."""
    if n == 1:
        return np.ones(1, np.float32)
    w = np.ones(n, np.float32)
    w[0] = w[-1] = 0.5
    return w / w.sum()


def samples_for(motion_px: float, shutter: float, most: int) -> int:
    """How many samples a frame needs when things move motion_px between frames: enough that neighbouring samples are
    at most MAX_GAP_PX apart on screen, rounded up to the next odd count, at most `most`."""
    streak = motion_px * shutter
    if streak < 0.5:
        return 1
    if math.isinf(streak):
        return max([n for n in SAMPLE_COUNTS if n <= most] or [1])
    need = math.ceil(streak / MAX_GAP_PX) + 1
    for n in SAMPLE_COUNTS:
        if n >= need and n <= most:
            return n
    return max([n for n in SAMPLE_COUNTS if n <= most] or [1])


# ---------------------------------------------------------------- measuring motion

def grey_small(jpeg: bytes, factor: int = 2) -> np.ndarray:
    """A JPEG as a small grey float array (decoded at 1/factor size: quick, JPEG's own scaling)."""
    from PIL import Image
    im = Image.open(io.BytesIO(jpeg))
    im.draft("L", (im.width // factor, im.height // factor))
    return np.asarray(im.convert("L"), np.float32)


def _ratio(a: np.ndarray, b: np.ndarray, block: int) -> float:
    """The largest block's change divided by its edge strength: about how many pixels its content moved."""
    h, w = a.shape[0] // block * block, a.shape[1] // block * block
    if h < block or w < block:
        return 0.0
    a, b = a[:h, :w], b[:h, :w]
    def edges(x):
        e = np.zeros_like(x)
        e[:, 1:] += np.abs(np.diff(x, axis=1))
        e[1:, :] += np.abs(np.diff(x, axis=0))
        return e
    bs = lambda x: x.reshape(h // block, block, w // block, block).sum((1, 3))
    d, ea, eb = bs(np.abs(a - b)), bs(edges(a)), bs(edges(b))
    ratio = d / np.maximum(np.maximum(ea, eb), 16.0)
    ratio[d < 2.0 * block * block / 8] = 0.0           # a block that barely changed (JPEG noise) didn't move
    return float(ratio.max())


def _half(x: np.ndarray) -> np.ndarray:
    h, w = x.shape[0] // 2 * 2, x.shape[1] // 2 * 2
    return x[:h, :w].reshape(h // 2, 2, w // 2, 2).mean((1, 3))


def motion_px(a: np.ndarray, b: np.ndarray, scale: float = 2.0, block: int = 8, levels: int = 4) -> float:
    """How far (in pixels of the full frame) the fastest thing moved between two grey frames. In each block, the
    change between the frames divided by the strength of its edges is about how far a moving edge travelled (the idea
    of Multiplane's localMotionDifference). That only holds while the move is shorter than a block: past it, flat
    areas change wholesale and the ratio runs away. So it is measured on a pyramid (each level half the size, where
    the same move is half as many pixels): readings that ran away are dropped and the largest of the others wins (a
    small thing at a coarse level reads short, since it blurs away). `scale` converts back from a downsized frame
    (grey_small's factor). Measured on squares: within 5% up to a block's travel at some level, a small object
    moving very fast (60 px a frame) can read about half its speed."""
    if a.shape != b.shape:
        raise ValueError("frames differ in size")
    best, floor, k = 0.0, 0.0, 0
    for k in range(levels):
        r = _ratio(a, b, block)
        if r > block * 1.25:                   # moved further than a block here: at least that far, and only a
            floor = block * 0.75 * scale * 2 ** k   # coarser level can say how much further
        elif r > 0:
            best = max(best, r * scale * 2 ** k)
        a, b = _half(a), _half(b)
        if min(a.shape) < block * 2:
            break
    return max(best, floor)


def plan(smalls: list[np.ndarray], shutter: float, most: int, cuts_frames: set[int] = frozenset(), scale: float = 2.0) -> list[int]:
    """A first guess at the samples for every frame from its neighbours: the motion into and out of frame i (not
    across a cut). It can guess low (a thing that jumps further than it is wide reads about its own width), so the
    renderer then checks each blurred frame with settled() and refines the ones that are not smooth yet."""
    n = len(smalls)
    between = [0.0] * max(0, n - 1)                 # motion from frame i to i+1
    for i in range(n - 1):
        if i + 1 in cuts_frames:
            continue                                 # a cut between them: not motion
        if np.array_equal(smalls[i], smalls[i + 1]):
            continue
        between[i] = motion_px(smalls[i], smalls[i + 1], scale)
    out = []
    for i in range(n):
        m = max(between[i - 1] if i > 0 else 0.0, between[i] if i < n - 1 else 0.0)
        out.append(samples_for(m, shutter, most))
    return out



# ---------------------------------------------------------------- averaging

_TO_LIN = ((np.arange(256) / 255.0) ** 1.0)
_TO_LIN = np.where(_TO_LIN <= 0.04045, _TO_LIN / 12.92, ((_TO_LIN + 0.055) / 1.055) ** 2.4).astype(np.float32)


def to_srgb8(lin: np.ndarray) -> np.ndarray:
    lin = np.clip(lin, 0.0, 1.0)
    s = np.where(lin <= 0.0031308, lin * 12.92, 1.055 * np.power(lin, 1 / 2.4) - 0.055)
    return np.clip(np.rint(s * 255.0), 0, 255).astype(np.uint8)


def average(images: list[np.ndarray], w=None) -> np.ndarray:
    """The weighted mean of uint8 RGB pictures in linear light (light adds up; averaging the sRGB numbers would darken
    every streak). w: one weight per picture (default equal); sample grids use weights(n)."""
    if len(images) == 1:
        return images[0]
    w = np.full(len(images), 1 / len(images), np.float32) if w is None else np.asarray(w, np.float32) / float(np.sum(w))
    acc = np.zeros(images[0].shape, np.float32)
    for im, k in zip(images, w):
        acc += _TO_LIN[im] * k
    return to_srgb8(acc)


SETTLED_LEVELS = 4.0   # the grid check: no 8x8 patch may change by more than this (of 255) on halving the samples


def settled(images: list[np.ndarray], block: int = 8) -> tuple[np.ndarray, bool]:
    """Average a frame's samples (an evenly spaced grid, in time order) and say whether that is smooth enough. Two
    checks, both needed to ask for more: the same average from every other sample looks different (where the samples
    are too far apart, the two show copies in different places; a fade or a glow agrees at once), and something
    still moves more than MAX_GAP_PX between neighbouring samples (so a fine streak's own steps, which differ between
    the grids too, don't ask for samples it doesn't need)."""
    n = len(images)
    full = average(images, weights(n))
    if n < 3:
        return full, n == 1
    half = average(images[::2], weights(len(images[::2])))
    d = np.abs(full.astype(np.int16) - half.astype(np.int16)).max(axis=2).astype(np.float32)
    h, w = d.shape[0] // block * block, d.shape[1] // block * block
    patches = d[:h, :w].reshape(h // block, block, w // block, block).mean(axis=(1, 3))
    if float(patches.max()) <= SETTLED_LEVELS:
        return full, True
    greys = [_half(im.astype(np.float32).mean(axis=2)) for im in images]
    gap = max(motion_px(a, b, 2.0) for a, b in zip(greys, greys[1:]))
    return full, gap <= MAX_GAP_PX


def next_count(n: int, most: int) -> int | None:
    """The next nested grid after n samples (2n-1), or None when that would pass `most`."""
    m = 2 * n - 1
    return m if n > 1 and m <= most else None


def decode(jpeg: bytes) -> np.ndarray:
    from PIL import Image
    return np.asarray(Image.open(io.BytesIO(jpeg)).convert("RGB"))


def cut_frames(cuts, fps: float, n: int) -> set[int]:
    """The frames that are the first after a cut (frame i shows the moment i / fps)."""
    out = set()
    for c in cuts:
        i = math.ceil(c * fps - 1e-9)
        if 0 < i < n:
            out.add(i)
    return out
