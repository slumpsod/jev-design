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
was partly **local**. Then fit also tries a smooth **brightness map** over the frame (a vignette, a graduated
filter), fitted together with the LUT, and keeps it only if it cuts what is left by a quarter or more. A kept map is
written beside the .cube as `look_mask.png` (16-bit grey), and it is part of the look: apply both,
`grade.py video look.cube in.mp4 --mask look_mask.png --out out.mp4` (or `apply ... --mask`). Editors take it as
a multiply layer. What is still left after that (a mask or a brush on one object, a sky replacement) can't be
carried to other footage, and fit says so. `--no-local` gives the LUT alone.

The map is stretched to the picture it is applied to. When the stills' shape differs from the video's (portrait
stills, landscape video), an off-centre vignette lands only roughly. It changes brightness only: a graduated filter
that also tints (bluer sky) keeps its tint as part of what is left.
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
| Local edits (vignettes, graduated filters; 5 never seen while building it, one pair, 10 unseen photos): LUT alone / LUT + brightness map | 9.76 | 6.02 / **2.50** |
| ... the same rule on the 9 global grades: maps kept (a false map would darken every frame) | | **0 of 27**, unchanged 1.48 |
| A photographer's real retouch (MIT-Adobe FiveK, Expert C, 37 photos), fitted on the photo itself | 9.98 | **4.18** |

What that means:

- **A global look (any colour-to-colour change: curves, balance, saturation, film looks) is recreated almost
  exactly**, and from one pair. Use two or three pairs with different colours in them when you can: a single photo
  doesn't show every colour (one-pair sepia was 3.05, three pairs 0.55).
- **Vignettes and graduated filters now carry** with the brightness map (`python tools/grade_bench.py local`):
  6.02 to 2.50 on five held-out local grades, the map kept in 13 of 15 fits (missed once each on a light vignette
  and a graduated sky, where the LUT alone left less), never on a global grade. The map was built on one vignette
  pair (the Qwen4 test t4 below) and its settings were not changed after the bench ran. **Masks and brushes don't
  carry**: real retouches are partly that, which is why FiveK stops at 4.18.
- **A retoucher's per-photo choices are not one look.** Expert C's "style" learned from 18 photos and applied to
  the other 19 does no better than nothing (10.25 vs 9.98), because each photo got its own exposure fix; evening
  out exposure first made it worse (12.5). Learn a look from pairs that share one grade, not from a set of
  individually retouched photos.
- **`match` (no pair) is for a feel, not a copy**: carrying a graded photo's tone and colour spread onto a
  different scene measured worse than no grade against the exact grade (18.8). Use it as a starting point.
- On video, the worst frames are scenes whose colours the learned frame didn't contain (a film that changes scene).
  Learn from a frame of each scene, or from stills that cover the clip's colours.
- Smoothness (0.005 / 0.02 / 0.08) made no difference on one pair (1.21 / 1.17 / 1.17); 0.02 is the default.
- 2026-12: the default is now 0.3. A look fitted on two real FiveK edits split a foggy video's grey into cream and
  blue blotches at 0.02 (it found colours the pairs never had). 0.3 cut that (a blotch score of 3.0 to 1.9) with the
  same DEV error (0.69 to 0.68); on the held-out grades 0.49 became 0.52 (cross-process 0.25 to 0.32), and the local
  bench was a touch better. `fit --for IN.mp4` and `grade.py check CUBE IN.mp4` now say when a look adds blotches to
  the picture it is for (`BLOTCH` in grade.py, an untuned guess from that one clip). Pulling unseen colours toward one
  colour matrix instead was tried and dropped: it doubled the DEV error (1.1).

## Does the harness's model use it? (Qwen4, measured 2026-12-07)

Jobs worded as someone would ask ("our editor graded one still, give our video the same look"), run through the
harness on Qwen4 35B A3B with the local skill `learned-jev-design-colour-grading`, scored against the hidden true
grade on every 15th frame. t5-t7 were made after the brightness map was built.

| Job | No grade | Before (LUT only, old skill) | Now | Time now |
| --- | --- | --- | --- | --- |
| t4: one pair, warm + vignette | 15.06 | 7.42 (26 min, analysed the leftover by hand) | **2.72** | 9 min |
| t5: two pairs, graduated sky + grade | 8.65 | 6.41 (the grader alone) | **3.98** | 9 min |
| t6: one pair, global grade only | 5.64 | 1.91 (the grader alone) | **1.91**, no map | 14 min |
| t7: one pair, off-centre vignette + grade | 11.44 | 6.39 (the grader alone) | **4.27** | 9 min |

Qwen4 used fit's map every time it made one and got exactly what the grader alone gets: what is left is the
grader's limit (t5's sky also tints, t7's stills are portrait and the video landscape), not the model's.

The FiveK set is research-only: it stays in `workspace/grading/fivek/` and is never committed or shipped
(`bash tools/fivek/fetch.sh` gets it; the bench also needs `pip install rawpy`).
