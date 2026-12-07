"""How well tools/grade.py recreates colour grades, on photos and video. Results: workspace/grading/results/.

  python tools/grade_bench.py synthetic [--holdout] [--reps 3]   # grades made with ffmpeg filters (exact truth)
  python tools/grade_bench.py video                             # the same, on video clips, frame by frame
  python tools/grade_bench.py fivek                             # real retouches: MIT-Adobe FiveK, Expert C
  python tools/grade_bench.py local                             # grades with a vignette or graduated filter
  python tools/grade_bench.py all
  python tools/grade_bench.py summary                           # re-print the last results

Every number is mean CIEDE2000 between our result and the real graded picture (lower is better: under 1 is
invisible, 2-3 noticeable side by side, 5+ obvious). "none" is the graded picture against the ungraded one: how big
the grade was.

synthetic: each grade is an ffmpeg filter chain (an implementation independent of ours). A grade is learned from ONE
(or three) before/after photos and applied to 10 other photos it never saw. Methods: affine (one 3x4 colour matrix),
lut (tools/grade.py fit), match (no pair: tools/grade.py match from the graded training photo). The LUT's smoothness
was chosen on the dev grades only; --holdout runs the grades it was never tuned on (and one local grade, a vignette,
that no LUT can carry: the check is that fit says so).

video: a clip graded with the ffmpeg chain is the truth; the LUT is learned from ONE frame pair and run over the whole
clip with ffmpeg lut3d; every 10th frame is compared. Also reports flicker (how much the error moves frame to frame).

local: grades with a position part (vignettes, graduated filters), none of them seen while the brightness map was
built (it was built on one vignette pair, the Qwen4 test t4). A grade is learned from ONE pair the way `fit` does it
(G.fit_grade: a map only when the LUT leaves a local-sized rest and the map cuts it by a quarter) and applied to 10
other photos. The global grades run too: there the map must never be kept (a false map would darken every frame).

fivek: 40 photos from MIT-Adobe FiveK (research-only licence: kept in workspace/, never committed), the raw input
developed with rawpy, against Expert C's retouch. recreate: a LUT fitted on the photo itself (how much of a real
retouch is a global colour change at all). look: Expert C's style learned from 30 photos, applied to 10 others.
"""
from __future__ import annotations

import argparse
import json
import subprocess
import sys
import time
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import grade as G  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
W = ROOT / "workspace/grading"
OUT = W / "results"
PHOTOS = W / "photos"

DEV = {
    "teal-orange": "colorbalance=rs=-0.15:gs=-0.02:bs=0.2:rh=0.15:gh=0.03:bh=-0.15,eq=saturation=1.2",
    "vintage": "curves=preset=vintage",
    "warm-fade": "colortemperature=temperature=4300,curves=master='0/0.09 0.5/0.52 1/0.93'",
    "punchy": "eq=contrast=1.25:saturation=1.45:gamma=0.95",
    "cool-night": "colortemperature=temperature=9500,eq=brightness=-0.07:saturation=0.75:contrast=1.1",
}
HOLDOUT = {
    "cross-process": "curves=preset=cross_process",
    "bleach-bypass": "hue=s=0.45,curves=preset=strong_contrast",
    "sepia": "hue=s=0,colorchannelmixer=rr=0.393:rg=0.769:rb=0.189:gr=0.349:gg=0.686:gb=0.168:br=0.272:bg=0.534:bb=0.131",
    "green-matrix": "colorbalance=gs=0.12:gm=0.08:rh=-0.05,eq=saturation=0.85,curves=preset=medium_contrast",
    "vignette-warm (local)": "colortemperature=temperature=5000,vignette=PI/4",
}
LOCAL = {
    "vignette-light": "colorbalance=rm=0.05:bm=-0.05,vignette=PI/6",
    "vignette-offcentre": "eq=saturation=0.8:contrast=1.1,vignette=angle=PI/4.5:x0=w*0.38:y0=h*0.42",
    "graduated-sky": "format=gbrp,geq=r='r(X,Y)*min(1,0.55+0.9*Y/H)':g='g(X,Y)*min(1,0.55+0.9*Y/H)':b='b(X,Y)*min(1,0.6+0.8*Y/H)',curves=preset=lighter",
    "teal-vignette": "colorbalance=rs=-0.1:bs=0.15:rh=0.12:bh=-0.1,vignette=PI/3.5",
    "graduated-side": "format=gbrp,geq=r='r(X,Y)*min(1,0.65+0.7*X/W)':g='g(X,Y)*min(1,0.65+0.7*X/W)':b='b(X,Y)*min(1,0.65+0.7*X/W)',colortemperature=temperature=5600",
}
SMOOTHS = [0.005, 0.02, 0.08]            # tried on DEV only; the chosen one is G.fit's default


def ff(src: Path, chain: str, dst: Path):
    subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", str(src), "-vf", chain, str(dst)], check=True)


def graded(photo: Path, name: str, chain: str) -> np.ndarray:
    d = W / "graded" / name.split(" ")[0]
    d.mkdir(parents=True, exist_ok=True)
    out = d / photo.name
    if not out.exists():
        ff(photo, chain, out)
    return G.load(out)


def stat(xs):
    return {"mean": round(float(np.mean(xs)), 2), "max": round(float(np.max(xs)), 2), "n": len(xs)}


def synthetic(a) -> dict:
    photos = sorted(PHOTOS.glob("p*.png"))
    train, test = photos[:6], photos[20:30]
    grades = HOLDOUT if a.holdout else DEV
    res = {}
    for name, chain in grades.items():
        before = {p: G.load(p) for p in train + test}
        after = {p: graded(p, name, chain) for p in train + test}
        r = {"none": [], "affine": [], "match": [], "lut_1pair": [], "lut_3pairs": [], "fit_rest": [], "fit_warns": 0, "secs": []}
        if not a.holdout:
            for s in SMOOTHS:
                r[f"lut_1pair_s{s}"] = []
        for rep in range(a.reps):
            tr = train[rep]
            t0 = time.time()
            lut = G.fit([(before[tr], after[tr])])
            r["secs"].append(time.time() - t0)
            lut3 = G.fit([(before[p], after[p]) for p in train[rep:rep + 3]])
            aff = G.fit_affine([(before[tr], after[tr])])
            rest, total = G.delta_e(G.apply(lut, before[tr]), after[tr]), G.delta_e(before[tr], after[tr])
            r["fit_rest"].append(rest)
            r["fit_warns"] += int(G.local_edit(rest, total))          # the same rule fit prints its warning on
            extra = {s: G.fit([(before[tr], after[tr])], smooth=s) for s in SMOOTHS} if not a.holdout else {}
            for p in test:
                b, t = before[p], after[p]
                r["none"].append(G.delta_e(b, t))
                r["affine"].append(G.delta_e(G.apply(aff, b), t))
                r["lut_1pair"].append(G.delta_e(G.apply(lut, b), t))
                r["lut_3pairs"].append(G.delta_e(G.apply(lut3, b), t))
                r["match"].append(G.delta_e(G.apply(G.match(after[tr], b), b), t))
                for s, l in extra.items():
                    r[f"lut_1pair_s{s}"].append(G.delta_e(G.apply(l, b), t))
            print(f"  {name} rep {rep}: lut {np.mean(r['lut_1pair'][-len(test):]):.2f} / none {np.mean(r['none'][-len(test):]):.2f}", flush=True)
        res[name] = {k: (stat(v) if isinstance(v, list) else v) for k, v in r.items()}
    return res


def local(a) -> dict:
    photos = sorted(PHOTOS.glob("p*.png"))
    train, test = photos[:6], photos[20:30]
    res = {}
    for name, chain in {**LOCAL, **DEV, **{k: v for k, v in HOLDOUT.items() if "local" not in k}}.items():
        kind = "local" if name in LOCAL else "global"
        before = {p: G.load(p) for p in train + test}
        after = {p: graded(p, name, chain) for p in train + test}
        r = {"kind": kind, "none": [], "lut_only": [], "ours": [], "maps_kept": 0, "secs": []}
        for rep in range(a.reps):
            tr = train[rep]
            t0 = time.time()
            lut, coef, _, _ = G.fit_grade([(before[tr], after[tr])])
            r["secs"].append(time.time() - t0)
            plain = G.fit([(before[tr], after[tr])]) if coef is not None else lut
            r["maps_kept"] += int(coef is not None)
            for p in test:
                b, t = before[p], after[p]
                o = G.apply(lut, b)
                if coef is not None:
                    o = G.apply_mask(o, G.mask_from(coef, *b.shape[:2]))
                r["none"].append(G.delta_e(b, t))
                r["lut_only"].append(G.delta_e(G.apply(plain, b), t))
                r["ours"].append(G.delta_e(o, t))
            print(f"  {name} rep {rep}: ours {np.mean(r['ours'][-len(test):]):.2f} / lut only "
                  f"{np.mean(r['lut_only'][-len(test):]):.2f} / none {np.mean(r['none'][-len(test):]):.2f}"
                  f"  map {'kept' if coef is not None else 'no'}  {r['secs'][-1]:.0f} s", flush=True)
        res[name] = {k: (stat(v) if isinstance(v, list) else v) for k, v in r.items()}
    return res


def frames(video: Path, chain: str | None, d: Path, every=10) -> list[Path]:
    d.mkdir(parents=True, exist_ok=True)
    vf = (chain + "," if chain else "") + f"select='not(mod(n\\,{every}))'"
    subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", str(video), "-vf", vf, "-vsync", "vfr",
                    str(d / "f%04d.png")], check=True)
    return sorted(d.glob("f*.png"))


def video(a) -> dict:
    clips = [ROOT / "library/assets/clips/screen_roll.mp4", ROOT / "library/assets/clips/bust_turn.mp4",
             ROOT / "library/motion/films/signal/preview.mp4"]
    res = {}
    for name, chain in {**DEV, **{k: v for k, v in HOLDOUT.items() if "local" not in k}}.items():
        per = {"none": [], "lut": [], "flicker": [], "secs_grade_video": []}
        for clip in clips:
            d = W / "video" / name / clip.stem
            truth = frames(clip, chain, d / "truth")
            src = frames(clip, None, d / "src")
            i = min(len(src) - 1, 3)                                    # learn from ONE frame (about 1 s in)
            lut = G.fit([(G.load(src[i]), G.load(truth[i]))])
            cube = d / "look.cube"
            G.write_cube(lut, cube)
            t0 = time.time()
            G.video(cube, clip, d / "graded.mp4")                         # the real path: ffmpeg lut3d + encoder
            per["secs_grade_video"].append(time.time() - t0)
            ours = frames(d / "graded.mp4", None, d / "ours")
            errs = [G.delta_e(G.load(o), G.load(t)) for o, t in zip(ours, truth)]
            per["lut"] += errs
            per["none"] += [G.delta_e(G.load(s), G.load(t)) for s, t in zip(src, truth)]
            per["flicker"].append(float(np.std(errs)))
            print(f"  {name} {clip.stem}: lut {np.mean(errs):.2f} (flicker {np.std(errs):.2f}) over {len(errs)} frames", flush=True)
        res[name] = {k: stat(v) for k, v in per.items()}
    return res


# ------------------------------------------------------------ FiveK

def prophoto_to_srgb(img):
    """16-bit ProPhoto RGB (ROMM, gamma 1.8, D50) -> sRGB (D65)."""
    lin = np.where(img < 16 / 512, img / 16, img ** 1.8)
    M_pp = np.array([[0.7976749, 0.1351917, 0.0313534], [0.2880402, 0.7118741, 0.0000857], [0.0, 0.0, 0.8252100]])
    brad = np.array([[0.9555766, -0.0230393, 0.0631636], [-0.0282895, 1.0099416, 0.0210077], [0.0122982, -0.0204830, 1.3299098]])
    xyz_srgb = np.array([[3.2404542, -1.5371385, -0.4985314], [-0.9692660, 1.8760108, 0.0415560], [0.0556434, -0.2040259, 1.0572252]])
    M = xyz_srgb @ brad @ M_pp
    s = np.clip(lin @ M.T, 0, 1)
    return np.where(s <= 0.0031308, 12.92 * s, 1.055 * s ** (1 / 2.4) - 0.055).astype(np.float32)


def fivek_prep(side=900) -> list[tuple[Path, Path]]:
    import rawpy
    base = W / "fivek"
    out = base / "pairs"
    out.mkdir(exist_ok=True)
    pairs = []
    for id_ in (base / "pick.txt").read_text().split():
        dng, tif = base / "dng" / f"{id_}.dng", base / "tiff_c" / f"{id_}.tif"
        b, a = out / f"{id_}_before.png", out / f"{id_}_after.png"
        if not (b.exists() and a.exists()):
            if not (dng.exists() and tif.exists()):
                continue
            with rawpy.imread(str(dng)) as raw:
                rgb = raw.postprocess(use_camera_wb=True, output_bps=16, no_auto_bright=False)
            before = rgb.astype(np.float32) / 65535
            after = prophoto_to_srgb(G.load(tif))
            if before.shape[:2] != after.shape[:2]:
                if (before.shape[0] > before.shape[1]) != (after.shape[0] > after.shape[1]):
                    print(f"  {id_}: orientation differs, skipped"); continue
                ra, rb = before.shape[1] / before.shape[0], after.shape[1] / after.shape[0]
                if abs(ra - rb) > 0.02:
                    print(f"  {id_}: cropped by the retoucher ({before.shape[:2]} vs {after.shape[:2]}), skipped"); continue
            k = side / max(after.shape[:2])
            wh = (round(after.shape[1] * k), round(after.shape[0] * k))
            G.save(G.resize(before, wh), b); G.save(G.resize(after, wh), a)
        pairs.append((b, a))
    return pairs


def fivek(a) -> dict:
    pairs = fivek_prep()
    if len(pairs) < 12:
        raise SystemExit(f"only {len(pairs)} FiveK pairs ready (get them first: bash tools/fivek/fetch.sh)")
    imgs = [(G.load(b), G.load(af)) for b, af in pairs]
    names = [b.name.replace("_before.png", "") for b, _ in pairs]
    res = {"pairs": len(pairs), "recreate": {"none": [], "affine": [], "lut": []}, "look": {}}
    for (b, t) in imgs:
        res["recreate"]["none"].append(G.delta_e(b, t))
        res["recreate"]["affine"].append(G.delta_e(G.apply(G.fit_affine([(b, t)]), b), t))
        res["recreate"]["lut"].append(G.delta_e(G.apply(G.fit([(b, t)]), b), t))
    res["recreate_by_photo"] = {n: round(v, 2) for n, v in zip(names, res["recreate"]["lut"])}
    res["recreate"] = {k: stat(v) for k, v in res["recreate"].items()}
    # the look: learned from the first 30, tested on the rest (two folds, so every photo is tested once)
    look = {"none": [], "affine": [], "lut": []}
    n = len(imgs)
    for fold in range(2):
        test_idx = list(range(fold * n // 2, (fold + 1) * n // 2))
        train = [imgs[i] for i in range(n) if i not in test_idx]
        lut, aff = G.fit(train, smooth=0.08), G.fit_affine(train)
        for i in test_idx:
            b, t = imgs[i]
            look["none"].append(G.delta_e(b, t))
            look["affine"].append(G.delta_e(G.apply(aff, b), t))
            look["lut"].append(G.delta_e(G.apply(lut, b), t))
        res["look_cube_fold%d" % fold] = G.describe(lut)
    res["look"] = {k: stat(v) for k, v in look.items()}
    return res


# ------------------------------------------------------------ report

def summary():
    lines = ["Colour grading bench (tools/grade_bench.py). Mean CIEDE2000 to the real graded picture; lower is better.", ""]
    for part in ("synthetic", "synthetic_holdout", "video", "local", "fivek"):
        f = OUT / f"{part}_raw.json"
        if not f.exists():
            continue
        r = {k: v for k, v in json.loads(f.read_text(encoding="utf-8")).items() if not k.startswith("_")}
        lines.append(f"== {part}")
        if part.startswith("synthetic"):
            cols = ["none", "affine", "match", "lut_1pair", "lut_3pairs"] + sorted(k for k in next(iter(r.values())) if k.startswith("lut_1pair_s"))
            lines.append(f"{'grade':24}" + "".join(f"{c:>15}" for c in cols) + "   fit rest / warned")
            for g, v in r.items():
                lines.append(f"{g:24}" + "".join(f"{v[c]['mean']:>15.2f}" for c in cols)
                             + f"   {v['fit_rest']['mean']:.2f} / {v['fit_warns']} of {v['fit_rest']['n']}")
            m = {c: np.mean([v[c]["mean"] for g, v in r.items() if "local" not in g]) for c in cols}
            lines.append(f"{'mean (global grades)':24}" + "".join(f"{m[c]:>15.2f}" for c in cols))
        elif part == "local":
            lines.append(f"{'grade':24}{'kind':>8}{'none':>8}{'lut only':>10}{'ours':>8}{'map kept':>10}{'s/fit':>8}")
            for g, v in r.items():
                lines.append(f"{g:24}{v['kind']:>8}{v['none']['mean']:>8.2f}{v['lut_only']['mean']:>10.2f}{v['ours']['mean']:>8.2f}"
                             f"{v['maps_kept']:>6} of {v['secs']['n']}{v['secs']['mean']:>8.0f}")
            for kind in ("local", "global"):
                rows = [v for v in r.values() if v["kind"] == kind]
                lines.append(f"{'mean (' + kind + ')':24}{'':>8}{np.mean([v['none']['mean'] for v in rows]):>8.2f}"
                             f"{np.mean([v['lut_only']['mean'] for v in rows]):>10.2f}{np.mean([v['ours']['mean'] for v in rows]):>8.2f}"
                             f"{sum(v['maps_kept'] for v in rows):>6} of {sum(v['secs']['n'] for v in rows)}")
        elif part == "video":
            lines.append(f"{'grade':24}{'none':>10}{'lut':>10}{'worst':>10}{'flicker':>10}{'s/clip':>10}")
            for g, v in r.items():
                lines.append(f"{g:24}{v['none']['mean']:>10.2f}{v['lut']['mean']:>10.2f}{v['lut']['max']:>10.2f}"
                             f"{v['flicker']['mean']:>10.2f}{v['secs_grade_video']['mean']:>10.1f}")
        else:
            lines.append(f"{r['pairs']} photos. recreate (a LUT fitted on the photo itself): " +
                         ", ".join(f"{k} {v['mean']:.2f}" for k, v in r["recreate"].items()))
            lines.append("look (Expert C's style learned from the other half, applied to unseen photos): " +
                         ", ".join(f"{k} {v['mean']:.2f}" for k, v in r["look"].items()))
            worst = sorted(r["recreate_by_photo"].items(), key=lambda x: -x[1])[:5]
            lines.append("hardest to recreate (most local editing): " + ", ".join(f"{n} {v}" for n, v in worst))
            lines.append("Expert C's look, in words: " + r["look_cube_fold0"]["words"])
        lines.append("")
    text = "\n".join(lines)
    (OUT / "summary.txt").write_text(text, encoding="utf-8")
    print(text)


def main():
    for s in (sys.stdout, sys.stderr):
        if hasattr(s, "reconfigure"):
            s.reconfigure(errors="replace")
    ap = argparse.ArgumentParser()
    ap.add_argument("part", choices=["synthetic", "video", "local", "fivek", "all", "summary"])
    ap.add_argument("--holdout", action="store_true")
    ap.add_argument("--reps", type=int, default=3)
    a = ap.parse_args()
    OUT.mkdir(parents=True, exist_ok=True)
    parts = ["synthetic", "synthetic_holdout", "video", "local", "fivek"] if a.part == "all" else [a.part]
    for p in parts:
        if p == "summary":
            break
        t = time.time()
        if p.startswith("synthetic"):
            a.holdout = a.holdout or p.endswith("holdout")
            name = "synthetic_holdout" if a.holdout else "synthetic"
            r = synthetic(a)
        elif p == "video":
            name, r = "video", video(a)
        elif p == "local":
            name, r = "local", local(a)
        else:
            name, r = "fivek", fivek(a)
        (OUT / f"{name}_raw.json").write_text(json.dumps(r, indent=1), encoding="utf-8")
        print(f"{name}: {time.time() - t:.0f} s", flush=True)
        if a.part == "all":
            a.holdout = False
    summary()


if __name__ == "__main__":
    main()
