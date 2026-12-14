# Notices

Pantheon's own code is in this repository. The parts below come from, or are based on, other people's work.

## Video editing

- **HyperFrames** (HeyGen, Apache License 2.0, https://github.com/heygen-com/hyperframes). The rules for cutting
  footage in `tools/video_cut.py` and `tools/video_edit.py` follow HyperFrames' `transcript-cut` and `cutlist`
  scripts: lossless PCM intermediates in `.mov`, short fades at each splice, seek times to six decimals, a
  constant frame rate, a minimum length for a kept piece, and padding left around a removed silence. The caption
  rules in `tools/video_cut.py` (`caption_groups`) and `library/video/overlay.js` follow its caption guidance: words
  per screen by the speaker's energy, breaks at pauses and sentence ends, one group on screen at a time, text fitted
  to a safe width, the 9:16 bottom edge kept clear of the platforms' controls, and a backing plate sized to the text.
  This is our own code written from those ideas, not copied files. No Remotion code is used: Remotion is
  source-available, and we only studied it (see `docs/research/video-frameworks.md`).
- **whisper.cpp** (Georgi Gerganov and contributors, MIT License, https://github.com/ggml-org/whisper.cpp) and the
  Whisper models (OpenAI, MIT License). Downloaded by `tools/video_setup.py`, run as a separate program; not
  included in this repository.
- **yt-dlp** (The Unlicense, https://github.com/yt-dlp/yt-dlp). Installed from PyPI (`requirements.txt`).
- **FFmpeg** (LGPL 2.1 or GPL, depending on the build, https://ffmpeg.org). Called as a separate program; not
  included.
- **YuNet face detector** (Shiqi Yu and contributors, OpenCV Zoo, MIT License,
  https://github.com/opencv/opencv_zoo). The model file is downloaded by `tools/video_setup.py` when OpenCV has no
  Haar cascades.
- **The caption style previews** (`library/video/styles/`) are made from *Astronauts Koch and Meir React to
  International Space Station Mission Updates* (NASA, public domain), from
  [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Astronauts_Koch_and_Meir_React_to_International_Space_Station_Mission_Updates.webm).
  NASA does not endorse Pantheon.

## Motion, music and 3D (research round two)

Our own code, written from the ideas and published numbers of these projects; no files were copied (see
`docs/research/round-two-repos.md`).

- **librosa** (librosa development team, ISC License, https://github.com/librosa/librosa). The onset picking in
  `tools/beats.py` (`peak_pick`: a peak must be the maximum of the last 30 ms and 0.07 above the mean of the 100 ms
  around it, 30 ms after the last; `backtrack` to the energy minimum before it) and the harmonic/percussive split by
  median filtering (`percussive`, after Fitzgerald 2010) follow librosa's `onset.onset_detect`, `util.peak_pick`,
  `onset.onset_backtrack` and `decompose.hpss`. librosa itself is not a dependency.
- **Manim Community** (The Manim Community Developers and 3b1b, MIT License, https://github.com/ManimCommunity/manim).
  The `equation` piece follows `Write`/`DrawBorderThenFill` (outline, then fill; its run time and stagger by the
  number of parts) and `TransformMatchingTex` (shared parts move, the rest fade); `function-graph` follows
  `Axes`/`plot`/`get_area`/the tangent and tracer patterns; the eases `smooth`, `thereAndBack`, `doubleSmooth`,
  `rushInto`, `rushFrom` in `library/motion/core/motion.js` follow its rate functions.
- **pixelfx** (patch-gg, MIT License, https://github.com/patch-gg/pixelfx). The `pixel-fx` piece follows its palette
  ramps (hue-shifted dark-to-bright steps picked without blending), its colour and light buffers, and its effect
  and transition kinds. The palettes and effects are our own.
- **Video ShotCraft** (Vincentwei1021, Apache License 2.0, https://github.com/Vincentwei1021/video-shotcraft). The
  shape of the shot cards in `library/motion/SHOTS.md` (with the feel of each setting), the kick/snare/hat bands in
  `tools/beats.py`, the audio offset check (`--offset`) and the rule against "machine-gun" repeated sounds in
  `library/motion/core/physics.js` come from its references. The cards' text is ours.
- **React Three Rapier** (Poimandres, MIT License, https://github.com/pmndrs/react-three-rapier). Ideas only for
  `library/motion/core/physics.js` and `physics-drop`: a fixed step for a deterministic world, colliders from the
  shapes, collision events with their strength. The solver is our own; Rapier is not used.
- **Ideas only, nothing copied:** Lemo-Opuscar (lemomo-ai/lemo-opuscar, no standard licence) gave the idea of a
  written style for each film (`library/motion/styles/`), and Blender MCP (ahujasid/mcp-for-blender, GPL-3.0) the
  idea of a script check, a look sheet and a scene summary for `tools/blender.py`. No text or code from either is
  in this repository.
- **Blender** (Blender Foundation, GPL-2.0-or-later, https://www.blender.org). `tools/blender.py` runs an installed
  Blender as a separate program; Blender is not included.

## Elsewhere

The sounds, music, looks and library sources keep their own licence notes: `library/sounds/SOUNDS.md`,
`library/music/MUSIC.md`, `library/grades/GRADES.md` and the library's source records.
