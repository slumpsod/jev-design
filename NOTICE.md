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

## Elsewhere

The sounds, music, looks and library sources keep their own licence notes: `library/sounds/SOUNDS.md`,
`library/music/MUSIC.md`, `library/grades/GRADES.md` and the library's source records.
