---
kind: grade
title: Colour grading (a look, a LUT, or matching someone's edit)
---
# Skill: colour grading

Pantheon's grader, `{root}/tools/grade.py`, does the work. **Your first real command is one of the grader
commands below.** Don't work out the grade yourself (no numpy colour maths, no hand-written ffmpeg colour filters, no
decoding frames to measure them): the grader is measured and gets within about 1 CIEDE2000 of a real grade.

Run it with `{python}` (it has numpy, scipy, OpenCV, scikit-image; the harness's own python does not).
Never make a venv or pip install. Use full paths: your working directory is not the project folder. The job's
paths like `workspace/...` are inside `{root}`.

## Pick the case, run its commands

1. **A look by name or mood** ("warm, filmic", "moody", "punchy"): read `{root}/library/grades/GRADES.md` (12 looks,
   each says when to use it), pick one, then
   `{python} {root}/tools/grade.py video {root}/library/grades/<id>.cube IN.mp4 --out OUT.mp4`
   (a photo: `grade.py apply <cube> IN.jpg --out OUT.jpg`). Keeps size, length and sound.
2. **Match an edit from before/after stills** (one pair or several): fit ALL the pairs in ONE command:
   `{python} {root}/tools/grade.py fit BEFORE1.jpg AFTER1.jpg [BEFORE2.jpg AFTER2.jpg ...] --out FOLDER/look.cube --for IN.mp4`
   (`--for` the picture or video it is for: fit then says whether the look holds up there. A WARNING about blotches
   is real: do what it says and report it.)
   If fit says it kept a brightness map, it wrote `look_mask.png` beside the cube: apply BOTH together:
   `{python} {root}/tools/grade.py video FOLDER/look.cube IN.mp4 --mask FOLDER/look_mask.png --out OUT.mp4`
   No map: the same command without `--mask`.
3. **Only a graded still, no before**: `grade.py match GRADED.jpg YOURS.jpg --out look.cube` (rough: say so).

## Check, then report

- `{python} {root}/tools/grade.py describe <cube>`: does it say the look that was asked for?
- One frame before and after: `ffmpeg -v error -y -ss <middle> -i IN.mp4 -frames:v 1 before.jpg` (same for OUT),
  look_at them.
- Write the report file the job asks for (write it, then check it exists): the look or the pairs used, the exact
  commands, fit's own numbers (how much the edit changed the picture, how close the grade gets) and whether a
  brightness map was used. A part fit says it could not carry over (a brush on one object): say so.

`fit` can take several minutes on big pictures and prints nothing until it is done. Run it in the foreground with a
long timeout (10 minutes) and wait for it: don't put it in the background and check on it, and don't start a
second copy. Each check costs a turn and changes nothing.

A grade job is a few commands: grade, check, report. Don't compare alternatives when fit already says how close it is.
Full notes, if you are stuck: `{root}/docs/colour-grading.md`.
