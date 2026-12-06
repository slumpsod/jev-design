# Colour grading

A grade is kept as a **3D LUT** (`.cube`, 33 points a side): every colour in, the colour out. Every editor
(Resolve, Premiere, Final Cut, Photoshop) and ffmpeg read it, so one look goes on a photo, a video and a rendered
film and matches exactly. Everything is in `tools/grade.py`.

## Use a look

Twelve ready looks are in `library/grades/` (`GRADES.md` says what each is for; the app's Motion page shows each one
before and after, with the `.cube` to download).

| On | How |
| --- | --- |
| A film | `Film.create({ scheme, grade: "warm-film" })`, or `render_motion.py <film> --out x.mp4 --grade warm-film` (a look's name or any `.cube` path). The renderer grades as it encodes; the browser preview stays ungraded. |
| A video | `python tools/grade.py video library/grades/warm-film.cube in.mp4 --out out.mp4` (ffmpeg `lut3d`, tetrahedral; NVENC when there is one; the sound is kept) |
| A picture | `python tools/grade.py apply library/grades/warm-film.cube in.jpg --out out.jpg` |

## Recreate someone's grade

| You have | Do |
| --- | --- |
| Before and after of the same shot (one or more pairs) | `python tools/grade.py fit before.jpg after.jpg [b2 a2 ...] --out workspace/<project>/look.cube` |
| Only a graded still you like, and your own footage | `python tools/grade.py match graded.jpg yours.jpg --out look.cube` (takes its tone and colour spread; rougher) |
| A filter recipe | `python tools/grade.py from-ffmpeg "curves=preset=vintage" --out look.cube` |

`fit` solves the LUT by least squares over sampled pixels, with a smoothness term so colours the pictures don't
contain follow the nearby trend. It prints how much of the change it explained. When a big part is left, the edit
was partly **local** (a vignette, a mask, a brush, a sky replacement): no LUT can carry that, and fit says so.
More pairs, with different colours in them, make a better LUT. `python tools/grade.py describe look.cube` puts a
grade in words (brighter, warmer highlights, less saturated...).

## How well it works (measured 2026-12-06)

`python tools/grade_bench.py all` (results in `workspace/grading/results/`; `summary` re-prints them). Numbers are
mean CIEDE2000 to the real graded picture: under 1 is invisible, 2-3 noticeable side by side, 5+ obvious.

| Test | No grade | Ours |
| --- | --- | --- |
| Grade learned from **one** before/after pair, on 10 photos it never saw (5 grades, 3 repeats) | 11.28 | **1.17** |
| ... from **three** pairs | 11.28 | **0.51** |
| Held-out grades (never tuned on), one pair / three pairs | 11.19 | **1.86 / 0.62** |
| Video: LUT learned from **one frame**, whole clip graded with ffmpeg (9 grades, 3 clips) | 9.70 | **1.50** (flicker 0.3, about 1 s a clip) |
| A photographer's real retouch (MIT-Adobe FiveK, Expert C, 37 photos), fitted on the photo itself | 9.98 | **4.18** |

What that means:

- **A global look (any colour-to-colour change: curves, balance, saturation, film looks) is recreated almost
  exactly**, and from one pair. Use two or three pairs with different colours in them when you can: a single photo
  doesn't show every colour (one-pair sepia was 3.05, three pairs 0.55).
- **Local edits don't carry**: a vignette, a mask, a brush. On a vignette, fit leaves 4.0 of 15.4 and warns
  (3 of 3; no false warnings on 12 global-grade fits; that threshold was set after seeing the held-out vignette,
  so it is not independently tested). Real retouches are partly local, which is why FiveK stops at 4.18.
- **A retoucher's per-photo choices are not one look.** Expert C's "style" learned from 18 photos and applied to
  the other 19 does no better than nothing (10.25 vs 9.98), because each photo got its own exposure fix; evening
  out exposure first made it worse (12.5). Learn a look from pairs that share one grade, not from a set of
  individually retouched photos.
- **`match` (no pair) is for a feel, not a copy**: carrying a graded photo's tone and colour spread onto a
  different scene measured worse than no grade against the exact grade (18.8). Use it as a starting point.
- On video, the worst frames are scenes whose colours the learned frame didn't contain (a film that changes scene).
  Learn from a frame of each scene, or from stills that cover the clip's colours.
- Smoothness (0.005 / 0.02 / 0.08) made no difference on one pair (1.21 / 1.17 / 1.17); 0.02 is the default.

The FiveK set is research-only: it stays in `workspace/grading/fivek/` and is never committed or shipped
(`bash tools/fivek/fetch.sh` gets it; the bench also needs `pip install rawpy`).
