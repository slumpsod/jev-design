# Pantheon

A companion app for [Paragon](https://github.com/slumpsod/jev-harness): a design worker that makes
**motion graphics, websites, colour grading and video editing**. It runs on the harness's
strong model (Strata) and leans on a large library of **sources, assets and recipes** instead of
inventing designs from nothing.

**Trying the beta?** Read [BETA.md](BETA.md): setup on your own computer, then `python tools/start.py`.

## Status

Early, and unverified. The first job is the library: studying the sites, templates and tools worth learning
from, and turning them into our own templates and features.

## Layout

| Path | What it holds |
|---|---|
| `library/app/` | **The app**: a library page to pick features (and a shape and colours) and a canvas where the harness builds the site live while you chat, pin comments on it and upload images, 3D and audio. See [docs/the-app.md](docs/the-app.md). Projects live in `workspace/projects/`. |
| `library/starters/` | Rough shapes for a whole site: greybox pages (product landing, agency, shop, local business, one-screen portfolio…) with the sections, type scale and feature slots in place, taking any colour scheme. Start here. See `starters/BRIEF.md`. |
| `library/schemes.yaml` | 35 named colour schemes with fixed roles (`--bg --surface --ink --muted --line --accent --on-accent`), contrast-checked; made by `tools/make_schemes.py`. |
| `library/make/` | The makers: a colour-scheme maker and a template maker (sections from any starter, slot picks, a scheme). Signed-in people save to `workspace/profiles/<name>/` through `tools/gallery_server.py` (sign-in = their Paragon dashboard account). |
| `library/templates/` | Whole-page compositions (layout, sections, type, palette, motion) with named **slots** for features. |
| `library/features/` | Single effects and components (cursor trail, glass lens, fluid reveal, smooth scroll…), each with the **knobs** a design can turn and the slots it fits; with code, a `feature.js` module and a `demo.html`. |
| `library/remakes/` | Each studied site rebuilt from library parts only, with a `recipe.yaml` (template + features + knob values + assets) and how close it got: the library's test, and the starting point for new designs. |
| `library/sources/` | The research the two come from: one YAML entry per website studied, plus `tools.yaml` for libraries, each with its licence and how we may use it. |
| `tools/` | The probe (headless browser pass over each site) and the runner that has the harness worker write the entries and split them into templates and features. |
| `library/sounds/` + `tools/sound.py` | **Sound effects**: 641 free (CC0) sounds for films and videos, each with a sync point and a level, a search by what happens on screen, and a mixer that puts them on any video or film (`film.sound(id, at)`). See [library/sounds/SOUNDS.md](library/sounds/SOUNDS.md). |
| `library/app/grade.html` + `tools/grading.py` | **The Grade tab**: upload pictures and videos, try the looks on them with a before/after slider, learn a look from a before/after pair or copy one from a reference picture, sliders on top of any look, your own presets, download graded files and `.cube` looks. `tools/grade.py` does it in seconds; **Ask Jev** turns a request in words into slider values as a worker turn with `skills/adjust.md`. |
| `library/music/` + `tools/music.py`, `tools/beats.py` | **Music**: six beds made for films (CC0, with exact beat grids), a beat finder for a client's own track, and the beat sync that moves a film's cuts and hits onto the music (`film.music(id, { drop })`). See [library/music/MUSIC.md](library/music/MUSIC.md). |
| `tools/analyse_ref.py` | **A reference video taken apart**: its shots and how they change, the camera's moves, when and where text arrives, the beat, the colours, as a `Motion.md` to build a film from. See "Learning from a reference video" in [docs/making-a-film.md](docs/making-a-film.md). |
| `library/grades/` + `tools/grade.py` | **Colour grading**: 12 ready looks (`.cube` LUTs, `GRADES.md`), and a grader that learns a look from before/after pictures and applies it to a picture, a video or a film. See [docs/colour-grading.md](docs/colour-grading.md). |
| `library/motion/` + `library/app/motion.html`, `film.html` | **Films** (motion graphics rendered to MP4): pieces, example films. In the app, the **Motion** tab is a film library (pick an example film, colours, pieces, format, length and sound) and opens a **film canvas**: chat, uploads, the rendered MP4 and a live scrubbable preview. A film project's worker turn gets the `film` (and `sound`) skills and the picked pieces' cards. See [docs/making-a-film.md](docs/making-a-film.md). |
| `library/print/` + `library/app/print.html`, `print-canvas.html` | **Print**: business cards (guilloche, monogram, topo lines, halftone, foil with a `spot.pdf` mask, a vCard QR code), flyers, posters, roll-ups and banners. Each a `design.html` sized in mm with bleed, its words in one CONFIG block; `tools/render_print.py` makes print.pdf (vector, editable text), a crop-marked copy, PNG proofs and a print check. The **Print** tab picks a template and fills the details; the print canvas edits them, chats with Jev (`skills/print.md`) and downloads the files. See [docs/print.md](docs/print.md). |
| `tools/site_import.py` | **Bring in an existing site** for a revamp: its pictures (logo, photos, icons) become `assets/old-*`, its words and contact details `imported/content.md`, its colours and fonts `imported/brand.json`. From the Library tray or a canvas's Uploads. |
| `skills/` + `tools/job_skills.py` | **The worker's skills**, one short procedure per kind of job: `website`, `film`, `grade`, `sound`, `adjust`, `print`, `video-edit`. They go straight into the worker's prompt, not into a list it may skip: the app's chat turns always carry `website`; `tools/ask_harness.py` detects the kind from a job's text (`--skill grade,sound` to name it, `--skill none`, or `JEVD_JOB_SKILLS=0` to turn it off). The library pipelines (remakes, demos, previews) have their own jobs and get none. `python tools/job_skills.py detect job.md` shows what a job would get. |
| `library/app/video.html`, `video-canvas.html` + `tools/video_edit.py` | **Video editing** of a person's own footage: upload clips or import one from a link (yt-dlp), words with times from whisper.cpp (on the GPU), cuts by transcript (click a word to cut it; fillers, stutters and long pauses go by themselves), captions in five styles, titles from motion pieces, b-roll, photos, music, sound and a grade, exported in 16:9 and 9:16 with a crop that follows the face. The edit is `edit.json`; a worker turn gets `skills/video-edit.md`. Setup: `python tools/start.py --setup-video`. See [docs/editing-video.md](docs/editing-video.md). |
| `library/app/mine.html` + `tools/mylibrary.py` | **Your library**: each person's brand kit, own media and styles (from a reference video or site through yt-dlp and `analyse_ref.py`, or from one of their own projects), shareable with other accounts, picked per project and given to every chat turn. See [docs/your-library.md](docs/your-library.md). |
| `docs/` | [The library format](docs/library-format.md) and notes. |

A design is **one template + its slots filled with features + knob values**, so any part can be swapped or
tuned. Each template and feature moves from `described` to `demo` (a working demo file) to `verified`
(rendered and checked).

## How the library is built

The harness worker (Jed's strong model, Strata, through `paragon`) does the research and writing; Claude sets
the jobs and checks the results.

```powershell
python tools/probe_sites.py workspace/probe library/sources/sites.txt   # screenshots + stack facts per site
python tools/pipeline.py --until 23:00      # worker, per site: entry -> template + features -> remake -> feature demos
python tools/library_index.py                # rebuild the INDEX.md files and the gallery
python tools/gallery_server.py               # serve the gallery on :8770, with sign-in and saving to profiles
```

The steps also run alone: `catalog_sites.py`, `remake_site.py <site>`, `build_demos.py --only <feature>`,
`build_site.py <id>` (an original site from a brief). The pipeline sends nothing while Strata is busy with another
task, stops starting new work after `--until`, and stops after the current job if `workspace/STOP` exists. Run it
again to carry on where it stopped.

## Licence rules for the library

The worker builds things for real use, so the library only holds what we are allowed to hold.
Every source entry carries a `use:` value:

- **`vendor`** – permissive licence (MIT, Apache, OFL, CC0): code or assets can be copied into the library.
- **`install`** – free to use in a site but not to redistribute (e.g. MIT + Commons Clause, GPL for CSS we
  don't want to inherit): the recipe says how to install it into a project; the code never lives in this repo.
- **`study`** – someone's live site or a marketplace template: we record the techniques and write our own
  recipe; we never copy its code, images, copy or fonts.
- **`fetch`** – free stock (Unsplash, Pexels…): fetched per project, never bulk-stored.

See [docs/sources.md](docs/sources.md) for the current catalog.
