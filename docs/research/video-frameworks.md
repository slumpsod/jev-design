# Remotion and HyperFrames, studied hands-on (2026-12-13)

This note is the study behind Pantheon's **video editing** category (`docs/editing-video.md`). Both frameworks were
cloned, installed and rendered on Jed's machine, then compared with our own film engine
(`library/motion/core/motion.js`, `tools/render_motion.py`). It says how each one works, what they do better than
us, what we already do better, and what we took and skipped.

**Licences.** Remotion is source-available under its own licence (a company licence above a size), not open source.
We read it and ran it to learn from it, and copied none of its code. HyperFrames (HeyGen) is Apache 2.0: ideas and
small pieces may be ported with credit; what we took is listed under "Adopted" and credited in `NOTICE.md`.

## What was run

| | Remotion 4.0.549 | HyperFrames 0.10.41 |
|---|---|---|
| Sample | `template-helloworld` (1920x1080, 150 frames) and `template-tiktok` (its own 12 s talking-head clip with word captions) | `hyperframes init --video` on the same 12 s clip, plus a karaoke caption layer written by hand from its transcript |
| Install | `npm install` (249 packages); first render downloads Chrome Headless Shell | `npx hyperframes`; first run downloads whisper.cpp and the `base.en` model |
| Transcribe | `sub.mjs`: `@remotion/install-whisper-cpp` fetched whisper.cpp 1.6.0 and `base.en` (148 MB), 90 s wall including downloads | `init --video` transcribed on the CPU build of whisper.cpp; 2 min 52 s wall including npx and the model download |
| Render, 12 s 1080x1920 at 30 fps (358 frames) | **72.5 s** of frame rendering at concurrency 8, then libx264 (no hardware encoder); 2 min 38 s wall with bundling | **52.1 s**: setup 7.5, video-frame extraction 5.0, audio 4.4, capture 35.1 (6 workers, screenshot capture), encode 0.3 (hardware), assemble 0.4; 2 min 6 s wall with npx |
| Output | both played the clip with the caption words picked out on time; checked frame at 2.1 s |

Both rendered a 12 s clip in about a minute: roughly real time ÷ 5. Our editing path (below) does the footage in
FFmpeg instead, and only the graphics go through a browser.

## How they work

### Timeline and composition model

- **Remotion** is React. A `<Composition>` declares width, height, fps and `durationInFrames`; inside it, `<Sequence
  from durationInFrames>` places children on the timeline, and every component reads `useCurrentFrame()` and computes
  its look from it (`interpolate`, `spring`). Time is an integer frame, never seconds. Props are validated with zod
  and `calculateMetadata` can set the length from the media (the TikTok template sets it from the video's duration).
- **HyperFrames** is plain HTML. The root `index.html` holds timed elements: `class="clip" data-start data-duration`
  (seconds), `data-track-index` only as an editor lane, sub-compositions mounted from `compositions/`. Motion is a
  paused GSAP timeline registered as `window.__timelines[id]`. Copy and media are variables (`data-var-text`,
  `data-var-src`) so their Studio can edit tags in place. A strict contract (no `Date.now()`, no unseeded random,
  never `play()`/seek media, no CSS transform on a GSAP-animated element) is enforced by `hyperframes check`.
- **Ours** is closest to HyperFrames: a page whose every frame is a pure function of time, `film.seek(t)`, a tween
  list on `film.tl`, pieces (`library/motion/pieces/*`) that return `{ end, shown }` so scenes chain by time.

### Deterministic seek and frame capture

- **Remotion** bundles the project with webpack, opens it in Chrome Headless Shell, sets the frame
  (`remotion_setFrame`) and waits for every `delayRender` handle to clear before each screenshot. Concurrency is
  per tab (8 here). Video is drawn by `<OffthreadVideo>`: a Rust "compositor" decodes the exact frame and hands it to
  the page as an image, which is accurate but slow (the log shows 1.3 to 1.6 s per frame extraction near the end of
  this clip, overlapped across tabs).
- **HyperFrames** serves the project, seeks the paused timeline through `window.__hf`, and captures with Chrome's
  `HeadlessExperimental.beginFrame` where the platform allows, else `Page.captureScreenshot` (Windows used
  screenshots). `<video>` elements are **replaced during capture by frames pre-extracted with FFmpeg**
  (`videoFrameExtractor`, `videoFrameInjector`), so footage never depends on the browser's decoder clock. Workers are
  sized from CPU and memory (`workerSizing`: about 1 GB per Chrome), capped at 24.
- **Ours** opens N Playwright browsers, gives each every Nth frame, captures JPEG over CDP and streams frames in order
  into ffmpeg (NVENC on GPU 0). It has no `<video>` at all: the film skill forbids a playing video, so footage was
  never possible in a film.

### Audio

- **Remotion** collects `<Audio>`/`<Video>` volume curves from the React tree and mixes in FFmpeg at the end.
- **HyperFrames** mixes every `<audio id>` and every `<video data-has-audio>` in its own mixer (envelopes, fades,
  `data-automation` volume lanes for ducking), encodes AAC itself. Its media skill bakes ducking with
  `sidechaincompress` for files leaving the project, and normalises to -14 LUFS with a two-pass `loudnorm`.
- **Ours** (`tools/sound.py`) mixes sound cues (each with a sync point) and a levelled music bed after the picture,
  with the bed ducked under everything else by `sidechaincompress` and a limiter. That already covers a video edit:
  keep the clip's own sound, duck music under speech.

### Captions from a transcript

- **Remotion** (`@remotion/install-whisper-cpp`, `@remotion/captions`): whisper.cpp with token timestamps, turned into
  `Caption {text, startMs, endMs, timestampMs, confidence}`; `createTikTokStyleCaptions` pages them by time
  (`combineTokensWithinMilliseconds`), and the template highlights the current word. Its whisper.cpp 1.6.0 heard
  "Remotion's" as "a emotions" with confidence 0.21: **keep the per-word confidence**, it marks the words to check.
- **HyperFrames** (`skills/hyperframes/references/captions.md`, `skills/media-use/audio/references/captions/*`):
  - words as `[{id: "w0", text, start, end}]`; ids are the stable handle for per-word edits;
  - **groups** of 2-3 words for high energy, 3-5 conversational, 4-6 calm; break at a sentence end, a pause of
    150 ms or more, or the word limit; one group on screen at a time; a group opens at or before its first word and
    closes at or after its last; a caption at exactly 0 s looks pre-existing, so start 0.1-0.3 s in;
  - **hard kill** at the group's end so a stale group can never stay on screen;
  - **fit** each group's font size to the safe width (1600 px landscape, 900 portrait; base 78, min 42) and divide by
    the emphasis scale; full-width centred container, `overflow: visible`;
  - **placement**: landscape 80-120 px from the bottom; 9:16 with the caption's bottom at least 672 px above the
    bottom edge (clear of every platform's UI); never over the face;
  - **legibility over footage** by the brightness behind the text: a scrim sized to the text, never a full-width bar;
  - **per-word emphasis** for names, numbers, ALL CAPS, emotional words; karaoke highlight as the baseline, intensity
    by energy;
  - **transcript hygiene**: whisper invents "Thank you." over silence and repeats over a silent tail (drop words that
    start inside the final silence); more than 20% music or junk tokens means a failed transcript; match caption
    words to transcript words by position, not text;
  - 15 ready-made caption components (highlight, pill karaoke, editorial emphasis, kinetic slam, neon...).
- **Ours** had a `captions` piece with invented timing (`wps`), not real word times.

### Editing real footage

- **Remotion** has no editing tools: a trim is `<OffthreadVideo startFrom endAt>` inside a `<Sequence>`; cuts and
  b-roll are more sequences. You write the edit in React.
- **HyperFrames** splits it in two:
  - *In the composition*: a clip plays a sub-window with `data-media-start` + `data-duration`; a crop is a
    `clip-path`. Nothing is re-encoded until render.
  - *As a file* (`skills/media-use/scripts/transcript-cut.mjs`, a "compiler, not a wrapper"): word timestamps plus
    the agent's decisions (`--remove` time ranges, `--remove-words` index ranges, `--remove-fillers um,uh`,
    `--cut-silence 0.8`, or `--keep`) compile to kept segments (`cutlist.mjs`: merge, invert, drop segments under
    0.2 s, pad silence cuts by 0.15 s), then FFmpeg cuts each segment and concatenates. The hard-won details are the
    valuable part:
    - intermediates carry **PCM audio** (an AAC encode per segment pads each with priming silence, a gap at every
      cut);
    - intermediates are **.mov, not .mkv** (Matroska rounds timestamps to the millisecond and moves frames off the
      grid);
    - **30 ms audio fades** at interior splices only (no click), scaled down on very short segments;
    - `-ss/-to` written to **6 decimals** (3 decimals can land a frame late at 30 fps);
    - constant frame rate from the first frame, a keyframe every second.
  - `measure cuts` lists every cut including jump cuts and punch-ins inside one take; `reverse-any-video` rebuilds a
    whole video as a project and diffs it frame by frame against the original.
  - Podcast speaker cuts and "edit your own footage" are features of their closed Studio app (the README lists a
    podcast edit "that cuts to whoever is talking"); the open repo has the building blocks only.

### Agent skills and catalogue

- **HyperFrames' skills** are the most developed part: `/hyperframes` holds a numbered contract (each rule one line,
  each checked by `check --json` with a `Fix:` line), a work loop (memory, doctor, timeline, check, snapshot,
  review), and a "what to read" table that sends the agent to one reference per job. Every rule carries a number
  ("2-3 words", "672 px", "150 ms"), never an adjective. `media-use` documents each FFmpeg operation as a recipe.
  `reverse-any-video` closes the loop with a measured diff.
- **Catalogue**: about 450 registry items (213 blocks, components such as `caption-*`, `lower-third`-like cards,
  transitions), installed as editable source with `hyperframes add`, each with a preview video.
- **Remotion** ships agent skills too (`packages/skills`), shorter: API reference more than editing judgement.
- **Ours**: `skills/film.md` already works the HyperFrames way (numbers, a check command, a contact sheet, a shot
  list), with a library of 47 pieces carrying cards in `PIECES.md`.

### Rendering speed and parallelism

| | Workers | Footage | Encoder | 12 s 1080x1920 |
|---|---|---|---|---|
| Remotion | tabs, `--concurrency` (8 here) | per-frame extraction by its compositor | libx264 by default | 72.5 s of rendering |
| HyperFrames | Chrome processes sized from RAM (6 here) | FFmpeg pre-extracts frames, injected as `<img>` | hardware when present | 52.1 s total |
| Ours (films) | browsers sized from RAM (8 max) | none | NVENC on GPU 0 | (no footage) |
| **Ours (video edit)** | browsers only for the graphics layer, unchanged frames reused | **FFmpeg cuts and composites the footage itself** | NVENC on GPU 0 | measured in `docs/editing-video.md` |

## Compared with our engine

**They do better**
- Real footage: both can play, trim and composite video, and HyperFrames' FFmpeg pre-extraction keeps it exact.
- Word-timed captions with a pagination rule and an exit guarantee.
- A file-level transcript cut with the splice details solved (PCM, .mov, fades, 6-decimal seeks).
- Audio: per-element volume lanes, loudness normalisation for publishing.
- HyperFrames' skill shape: a numbered contract that a checker enforces rule by rule.

**We already do better**
- **Encoding on the GPU by default** (NVENC on the 4080) and frames streamed into the encoder while the rest render.
- **Motion blur**: a measured multi-pass shutter per moving frame; neither has it by default.
- **Beat sync**: cuts and sound hits nudged onto the music's beats; music made in-house (`tools/music.py`).
- **Sound design**: 641 levelled CC0 effects with sync points (`tools/sound.py`); HyperFrames ships 20 effects.
- **Colour grading**: our own learned 3D LUTs and looks (`tools/grade.py`), not just bundled `.cube` files.
- **Checks aimed at quality, not only correctness**: the hook in the first seconds, platform-safe areas, reading
  time, overlap, contrast, still stretches, a contact sheet to look at.
- **Everything runs locally and free** with a local model; HyperFrames sends usage notes and steers to paid HeyGen
  generation for people, voice and b-roll.

## What we adopted

1. **An edit is data, compiled by a tool.** The worker writes `edit.json` (clips, cuts by word id, captions, b-roll,
   music, grade, titles, formats); `tools/video_edit.py` compiles it. The worker never hand-writes FFmpeg (the
   HyperFrames "compiler, not a wrapper" idea, applied to the whole edit).
2. **Word ids** (`w0`, `w1`...) per source as the handle for cuts and emphasis, with per-word confidence from
   whisper.cpp to flag doubtful words.
3. **The cut-list rules**: merge, invert, drop kept pieces under 0.2 s, pad silence cuts, PCM intermediates in .mov,
   30 ms fades at interior splices, 6-decimal seek times, constant frame rate. Re-implemented in Python
   (`tools/video_cut.py`) from the description above.
4. **Caption grouping and placement numbers**: 2-3 / 3-5 / 4-6 words by energy, breaks at 150 ms pauses and sentence
   ends, one group at a time with a hard end, first caption not before 0.1 s, fit to 1600 / 900 px, 9:16 bottom edge
   at least 672 px up, a scrim sized to the text. Our captions are drawn by our own motion core, in our schemes' fonts.
5. **Transcript hygiene**: drop "Thank you."-style words inside the final silence, flag a transcript with more than
   20% junk tokens, merge whisper sub-word tokens into words by their leading space.
6. **FFmpeg for footage, the browser for graphics** (HyperFrames' reason for pre-extracting frames, taken further):
   footage is cut, cropped, graded and mixed by FFmpeg; only the graphics layer (captions, titles, lower thirds,
   photo inserts) is rendered by our motion core, with a transparent background, and composited on top.
7. **Ducking with `sidechaincompress`** (we had it) and **-14 LUFS two-pass loudness** for the final export.

## What we skipped, and why

- React and webpack (Remotion): a bundle step per render, and a local 9B-35B worker writes plain HTML far more
  reliably than TSX.
- GSAP as a dependency: our core already has a seekable timeline.
- Their Studio editors, cloud and Lambda rendering, sharing, telemetry and HeyGen generation (avatars, voice
  cloning, lipsync, generated video): Pantheon is local and free.
- `reverse-any-video` as a feature (rebuild someone else's video): out of scope, and needs a re-shoot service.
- Parakeet (HyperFrames' default ASR on Apple silicon): whisper.cpp was asked for, runs on CUDA, Metal and CPU on all
  three platforms, and covers 99 languages.
- Per-frame browser capture of footage (both): FFmpeg does it faster and exactly.
