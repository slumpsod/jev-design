---
kind: sound
title: Sound effects and sound design (whooshes, hits, clicks, stings) on a video or film
---
# Skill: sound effects

Pantheon has 641 free (CC0) sound effects in `{root}/library/sounds/` (`SOUNDS.md` says what is there) and a
tool, `{root}/tools/sound.py`, that finds them, puts each on its moment and mixes them. Use them: don't search the
web, generate sounds, or mix with your own ffmpeg filters. Run it with `{python}` (never a venv or
pip install). Use full paths: the job's `workspace/...` paths are inside `{root}`.

## 1. The moments

Sound the moments that matter, not every move: a title or logo landing, a reveal, a cut between shots, something
arriving, the end. Get their times from what you have: a film's piece times; a video's cuts with
`ffmpeg -i IN.mp4 -vf "select='gt(scene,0.3)',showinfo" -f null - 2>&1 | findstr pts_time`; or frames you look at.
A cue's time is **when the moment happens on screen**: the start of the move (an entrance, a cut, a press), or the
moment a number or result is fully shown for a success sound.

Fewer, better-timed sounds beat many. For things arriving one after another, sound the first, the last or the
strongest, not every one, unless that rhythm is the point. Keep one family of sounds through a piece (soft clicks and
pops, or cards, or deep hits), soft and warm ones for anything repeated, and save bright or odd sounds for one
accent or a loud, fast tone. A pointer's click or a drag's drop sounds on its own (the `cursor` piece adds them).
Whooshes are for movement (a camera move, a slide, something flying in); a cut or a shape turning into the next
scene gets a pop, a tick or a soft hit instead. No dings or bells on every step. A sound used more than once is
varied in pitch and level by the mixer on its own.

## 2. The sounds

`{python} {root}/tools/sound.py find "what happens on screen"` (e.g. "scene change", "logo reveal",
"message arrives", "card slides in"). Prefer the `sfx-kit` results (they have sync points and use-for notes);
`{root}/library/sounds/sfx-kit/GUIDE.md` has a table of moments and sounds. One intensity for a whole piece: soft
for calm, medium, hard for energetic.

## 3. Put them on

- **A Pantheon film** (film.html): `film.sound("id", at)` before `film.ready()`, `at` from the pieces' returned
  times; render as usual (`{root}/tools/render_motion.py <film folder> --out <film folder>/out/film.mp4`): the renderer
  mixes the sounds in.
- **Any video**: write `cues.json`, `[{"sound": "whoosh-medium-soft", "at": 3.33}, ...]` (optional `gain_db`,
  `rate`), then `{python} {root}/tools/sound.py mix IN.mp4 cues.json --out OUT.mp4`.
- **Just one sound to save** (e.g. as a .wav): `{python} {root}/tools/sound.py play <id> --out OUT.wav`
  writes it, levelled. `sound.py show <id>` prints its details and file. All library sounds are CC0 (free for
  commercial use, no credit needed); `{root}/library/sounds/SOUNDS.md` names each source and licence.

The tool lines each sound's sync point up with `at` and levels every sound: don't hand-offset or hand-level.

## 4. Check and report

`ffprobe` the output: an audio stream, and the video's length. Write the report file the job asks for (then check
it exists): each cue (time, moment, sound id, why) and the exact commands.
