# Editing video

Pantheon's **Video** tab edits a person's own footage: a talk, an interview, a podcast, a product clip. You upload
clips or import one from a link. whisper.cpp writes the words with their times, and the edit is cut from the
transcript: fillers, stutters and long pauses go, and you take out any word by clicking it. Captions, titles, b-roll,
photos, music and a grade go on top. It exports 16:9 and 9:16 (or 1:1, 4:5), with a crop that follows the speaker's face.

The study behind it (Remotion and HyperFrames, measured, and what we took from each) is
[research/video-frameworks.md](research/video-frameworks.md).

**Status:** it works end to end on real footage on Windows with an NVIDIA GPU (numbers below). Not yet done:
a graded round of worker turns on a live model; multicam on real footage (unit-tested only); the Linux and macOS setup
paths (written, not run).

## Setup

FFmpeg is already required. Video editing adds three things, all optional; the app works without them.

```
python tools/start.py --setup-video      # or: python tools/video_setup.py --install
```

- **yt-dlp** (`pip install -r requirements.txt`): imports a clip from a link.
- **whisper.cpp** (MIT): `video_setup.py` downloads the release build (b5907) into `~/.cache/pantheon/whisper`
  (`JEVD_WHISPER_HOME` to move it): the CUDA build on Windows with an NVIDIA GPU, else the CPU build. On Linux it
  builds from source with cmake (CUDA when `nvcc` is found); on macOS it uses Homebrew's `whisper-cli` (`brew install whisper-cpp`,
  Metal) if it is on the PATH, else builds. `JEVD_WHISPER_CLI` points at one you built yourself. An existing `whisper-cli` on the PATH is used as is.
- **A model:** `large-v3-turbo` (1.6 GB) with a GPU, `base` (148 MB) without one (`--model` to choose;
  `JEVD_WHISPER_MODEL` to override). Plus the YuNet face model (MIT, 230 KB) when OpenCV has no Haar cascades
  (OpenCV 5).

`python tools/start.py --check` lists what is there. Whisper runs on GPU 0 (`CUDA_DEVICE_ORDER=PCI_BUS_ID`,
`CUDA_VISIBLE_DEVICES=0`; `GPU` in `tools/video_edit.py`), and so does NVENC.

## In the app

**Video** (`/app/video.html`): your video projects, the caption styles (each a short preview on a real clip), looks,
music beds, and a tray: name, what it's for, formats and how tight to tidy (off, gentle, normal, tight). **Create**
makes a `kind: "video"` project and opens the **video canvas** (`/app/video-canvas.html?p=<id>`):

- **Chat:** tell Jev what you want ("a 45 s vertical cut for Instagram, the bit about the launch, add a lower third
  for Ana"). A turn gets the `video-edit` skill (and `sound` when there is music) and edits `edit.json`.
- **Player** with a format switcher, **Export** (renders every format in the background, no model involved) and
  **Download**.
- **Transcript:** every word of every clip. Click a word (or drag across several) to cut it or bring it back; cut
  words are struck through. This writes `cut` ranges into `edit.json`, so the chat and the pane edit the same thing.
- **Clips:** upload (up to 4 GB a file) or paste a link. A new clip joins the end of the edit and is transcribed on
  its own.

The project lives in `workspace/projects/<id>/video/`. Only `assets/` (your uploads) and `out/` (the exports) are
served; `edit.json`, the transcripts and the work files are not.

## The command line

```
python tools/video_edit.py DIR new                  # an empty project folder
python tools/video_edit.py DIR import <file|link>   # a file is copied into assets/, a link fetched with yt-dlp
python tools/video_edit.py DIR transcribe [clip]    # words with times, transcripts/<clip>.words.json
python tools/video_edit.py DIR words [--cut]        # the transcript with word ids; --cut marks what the edit cuts
python tools/video_edit.py DIR hear w70-w85         # that stretch heard again on its own (or u3, or 28.5-31)
python tools/video_edit.py DIR plan                 # the compiled edit: pieces, length, notes
python tools/video_edit.py DIR check [--no-sheet] [--all]   # warnings, out/edit.txt, a draft of the tallest format
                                                    # and its contact sheet (--all: every format; the export if current)
python tools/video_edit.py DIR render [--draft] [--format 9:16]
python tools/video_edit.py DIR stills 3.5 12 [--format 9:16]
python tools/video_edit.py DIR photos "coffee"      # stock photo ids for "stock:<id>"
```

## edit.json

The edit is data. `tools/video_edit.py` compiles it; nothing in it is FFmpeg syntax.

```json
{"clips": [{"src": "assets/talk.mp4", "in": 4.2, "out": 95, "cut": ["w12-w18", "w40"], "remove": "60.5-62.0"}],
 "fillers": true, "repeats": true, "silence": 0.6, "jumpcut_zoom": 1.08,
 "captions": {"style": "karaoke", "energy": "conversational", "emphasis": ["w33"], "fix": {"w5": "Remotion's"}},
 "titles": [{"piece": "lower-third", "at": "w3", "knobs": {"name": "Ana Ruiz", "role": "Founder, Halden"}}],
 "broll": [{"src": "assets/shop.mp4", "at": "w40", "dur": 3, "from": 2}],
 "photos": [{"src": "stock:431", "at": "w52", "dur": 2.5}],
 "music": {"track": "calm-84", "gain_db": -2}, "sounds": [{"sound": "whoosh-fast-soft", "at": "w40"}],
 "grade": {"look": "clean-commercial", "strength": 0.8}, "scheme": "ember-stage",
 "formats": ["16:9", "9:16"], "crop": {"9:16": "smart"}}
```

| Key | What it does |
|---|---|
| `clips` | In order, joined end to end. `src` (in the project), `in`/`out` (seconds in the file), `cut` (word ids and ranges, `"w12-w18"`), `remove` (time ranges, `"60.5-62.0, 70-71"`), `keep` (time ranges kept whatever the tidying says). Per-clip `fillers`, `repeats`, `silence`, `jumpcut_zoom` override the top level. A picture as a clip is a still (`"dur": 3`). A `multicam` clip: see below. |
| `fillers` | Cut um, uh, er, hmm, mm and the like (whisper is prompted to write them down, in every 30 s window, and each filler is timed again on a few seconds around it: over a long file whisper's filler times drift up to half a second late). |
| `snap` | `true` (default): every cut edge moves up to 0.2 s to the quietest moment between words, measured every 10 ms, so a cut doesn't clip a word's tail or leave half an "um". `false` for whisper's times as they are. |
| `repeats` | Cut the first of a stutter: "and, and", "I think, I think". |
| `silence` | Cut pauses longer than this many seconds, keeping 0.15 s each side. Pauses come from the sound (quiet stretches) and from the gaps between words. `null` for none. |
| `jumpcut_zoom` | Pieces of one take alternate between the wide and this punch-in (1.05 to 1.12), so a jump cut reads as a new angle. 1.0 for none. |
| `fps` | Output frame rate. Default: the source's, or 30 when the source is over 31 fps. |
| `captions` | `clear`: `[{"from", "to", "above"}]`, stretches where the footage has its own text along the bottom (burned-in names): the captions stay above `above` (a fraction of the height). `style`: karaoke, pop, highlight, clean, editorial or none. `energy`: high (2-3 words a screen), conversational (3-5), calm (4-6). `emphasis`: word ids in the accent colour. `fix`: `{"w5": "Remotion's"}` replaces a word's text, not its timing. `size` (1 = normal), `place` (auto, top, center), `max_chars`. |
| `titles` | Motion pieces from `library/motion/` with their `knobs` (`library/motion/PIECES.md`), at a time or word id. Each is shrunk to fit the frame less 5% each side (pieces size themselves for 16:9) and moved above or below the followed face for its first 4 s (`"over_face": true` to leave it). Captions move up while a title sits in the lower part of the frame. |
| `broll` | Another clip over the picture while the voice goes on: `src`, `at`, `dur`, `from` (where in that clip to start). |
| `photos` | A picture over the picture with a slow push: an upload or `"stock:<id>"`. `move` (push, pull, still), `fade`. |
| `music` | A library bed (`track`: an id from `library/music/MUSIC.md`) or a file (`"assets/song.mp3"`): `gain_db`, `from`, `duck`, `fade_in`, `fade_out`. It loops to the length and dips under the voice. |
| `sounds` | Sound effects from `library/sounds/` (`tools/sound.py find`), `at` a time or word id. |
| `grade` | A look from `library/grades/` or an uploaded `.cube`, with `strength`. On the footage only, not on the graphics. |
| `scheme`, `fonts`, `accent` | Colours and fonts for captions and titles (`library/schemes/`). |
| `formats` | Any of 16:9, 9:16, 1:1, 4:5. |
| `crop` | Per format: `smart` (follows the face; the default when the frame is narrower than the footage), `fit` (the whole frame on a blurred copy of itself; the default when it is wider), `center`, `scale`, or a number 0-1 to pin the crop left to right. |

**Times.** `at` is in the finished edit: seconds, or a word id, which means "when that word is said after the
cuts". Words of the first clip are `w0`, `w1`...; words of a later clip are `<file stem>:w40`. A word that was cut
has no time, and `check` says so.

**Inserts go over the talking head.** `check` looks at the footage under each b-roll and photo: a live face at least
8% of the frame tall in every look of a second (two looks a second, the faces cached per clip in `work/`) is someone
on camera. A face that doesn't change between looks is a picture of one (a quote card's photo measured 0.0-0.3 grey
levels, a speaker 5-18). An insert over footage with no one on camera for most of its time is warned about, and so
is one that partly covers such footage. `check` also prints how much of the edit has someone on camera: 100% on two
interviews, 3-14% on three NASA explainers that are mostly animation.

**Multicam** (podcasts, interviews):

```json
{"clips": [{"multicam": [{"src": "assets/cam-ana.mp4"}, {"src": "assets/cam-ben.mp4"}, {"src": "assets/wide.mp4", "wide": true}],
            "audio": 0, "min_shot": 2.0, "mics": ["assets/ana.wav", "assets/ben.wav"], "cut": ["w100-w140"]}]}
```

The angles are lined up by cross-correlating their sound (cached in `work/sync.json`). The edit cuts to whoever is
loudest on their own mic (each angle's sound, or `mics`), goes to the `wide` angle when both talk, and holds each shot
at least `min_shot` seconds. Words and cuts come from the `audio` angle's transcript. This is unit-tested on made-up
levels; it has not been run on real multicam footage yet.

## When the transcript is wrong

Whisper sometimes writes words nobody said and sometimes leaves speech out. `transcribe` checks for both:

- **Made-up words.** A stretch is a candidate when it shows two of three signs: three or more words said impossibly
  fast (whisper squeezed them in), a three-word phrase repeating one from the last 20 s, and whisper's own confidence
  under 0.6. Each candidate is heard again with 2.5 s around it, in one extra whisper run; where the second hearing
  has other words (compared as said: "mission's gonna" = "mission is going to", "6,000" = "six thousand"), its words
  are marked `{?...?}` in `words` with what was heard instead, and `check` warns while the edit keeps them. Where the
  second hearing agrees, the stretch takes its times from it (squeezed words get real times, so a cut by their ids
  takes their sound out). On the testing round's case, "One light year is about 6,000 miles per second. Six trillion
  miles" (said: "about six trillion miles"), the made-up stretch is marked and heard again as "...is about six
  trillion"; on three other clips 0-2 stretches are marked, 3 in a 10-minute interview.
- **Unheard speech.** Gaps between words where the sound stays within 18 dB of the speech level for 0.4 s or more show
  as `[unheard speech? 1.2s (u3): "..."]` (heard on their own when transcribed); `cut: ["u3"]` takes them out. With
  9 words dropped from a transcript on purpose, the gap was found where they were (330.2-332.1 s).

`hear` does it for any stretch on request, more carefully: it hears the stretch four times (2.5 s either side, 5 s,
and 8 s before or after; each at least 8 s long, moved inside the file at its start or end) in one whisper run. It
matches each hearing to the transcript by its words, not its times: under music whisper's times drift by seconds. It
then says which words every hearing has, which none has, what the hearings add, and "UNCLEAR" when they disagree.
On a video's first line, three hand-picked windows of 1.8-4.5 s heard "", "*music*" and "Space is really big."; with
8 s or more, every hearing has "Space".

## How it renders

1. **Transcribe** (once per clip): a 16 kHz wav to `whisper-cli -ojf -l auto` with a verbatim prompt, so fillers are
   written down. Word times come from the token offsets. Whisper's DTW timestamps were measured about 0.25 s late
   with near-zero word lengths, so they are not used. Each word's end is then pulled back out of the silence after
   it, using the measured quiet stretches. Words whisper is unsure of (confidence under 0.4) are marked.
2. **Plan:** the cuts compiled to the pieces kept, each word's time in the edit, the length and the frame grid.
3. **Cut:** each piece to its own intermediate (`.mov`, x264 crf 14, PCM sound, with a 30 ms fade at each splice so
   cuts don't click; times to 6 decimals; constant frame rate). The sound is seeked 10 s early and trimmed to the
   sample: FFmpeg's input seek returns AV1/Opus webm sound late and short (8.6 s for a 12.5 s piece), and every
   piece is checked to have as much sound as picture, to a frame. Footage the shape of the frame is scaled, with no
   blurred copy behind it. These are cached by content, so a change to captions
   or music re-cuts nothing. Then they are joined into one assembled file.
4. **Graphics:** captions, titles and photos are one page on our motion core (`library/video/overlay.js`), rendered
   with a transparent background by the same browser capture as films: 3 browsers (`JEVD_VIDEO_BROWSERS`) take runs
   of 48 frames from one queue, with Chrome's frame-rate limit off. A frame identical to the previous one (judged by
   the page's styles) is reused instead of drawn. The result is cached per format by its settings. The graphics are
   drawn while the footage is cut (with titles, after the face track, which they keep clear of).
5. **Finish**, once per format, in one FFmpeg pass, the formats side by side: frame (smart crop, fit or scale),
   b-roll, the grade (`lut3d`; a strength under 1 is baked into a copy of the look, in `work/`, rather than blended
   per pixel), the graphics on top, and the speech to -14 LUFS by one gain from its measured loudness, then a
   true-peak limiter at -2 dBFS (at 4x the sample rate), encoded with NVENC on GPU 0 (x264 without one, or for
   drafts), the sound kept as PCM. Then music and sound effects are mixed on by `tools/sound.py`, with the music
   ducked under the voice, through the same limiter.
6. **Sound encode:** the sound goes to AAC once, at 320 kb/s, and the file is decoded and measured (`ebur128`, true
   peak). At 192 kb/s ffmpeg's AAC overshot what it was given by up to 6 dB at a hard cut: one edit measured
   +3.8 dBTP from sound limited to -2 dBFS. At 320 kb/s it overshot by nothing on the same edits. While the true peak
   is over -1.5 dBTP the sound is encoded again, quieter by the overshoot (limiting harder made it worse). An export
   still over -1 dBTP fails. `render` prints each format's loudness and peak: -14.1 to -14.6 LUFS and -1.6 to
   -2.0 dBTP on three edits, one of them with music and a sound effect.

**Memory:** at most 2 workers by default (`JEVD_VIDEO_WORKERS`, up to 3). Before each heavy step the tool checks
free commit memory and waits for 15 GB (`JEVD_VIDEO_MIN_FREE_GB`), then drops to one worker if there still isn't enough.

## Measured

On Jed's PC (RTX 4080 for whisper and NVENC), on a public-domain NASA clip (110 s, 1920x1080, 23.976 fps,
two people talking, [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Astronauts_Koch_and_Meir_React_to_International_Space_Station_Mission_Updates.webm)):

| Step | Time |
|---|---|
| Import from the link (yt-dlp) | 11.8 s |
| Transcribe 110 s, large-v3-turbo on the GPU, fillers timed again | 5.5 s (407 words) |
| Transcribe a 10-minute interview | 13.7 s (1545 words; 24 of 32 fillers timed again) |
| Cut 9 pieces and join them | 3.1 s |
| Faces, 8 a second, following the talker | 3.7 s |
| Graphics, 62 s at 24 fps: 1488 frames, 699 drawn, 3 browsers | 12-13 s per format |
| Finish one format (NVENC), the two side by side | about 13 s each |
| **The whole render, both formats, 62 s out, a lower third, music and a grade** | **45.7 s** (126.9 s before the 2026-12-13 speed-ups) |
| Smoke test through the app (upload, transcribe, cut 2 words, export both) | 102.5 s (before the speed-ups) |

The export measured -14.8 LUFS (target -14) with a true peak of -1.9 dBTP (before the 320 kb/s encode), and its sound and picture end within
16 ms. The look at strength 0.6, baked into a LUT, matches the old per-pixel blend at PSNR 56 dB.

On the testing round's AV1 clips (NASA "We Asked a NASA Expert", AV1 and Opus webm), a re-transcription of the export
now hears 153 of 157 kept words in a 60 s edit (138 before the audio fix) and 261 of 262 in a 94 s one (match 0.78
before). On a 45 s stretch of a 10-minute interview, the fillers heard in the export went from 3-4 to 0 with the
fillers timed again and the edges snapped, and every kept word was still heard.

`python -m pytest tools/tests/test_video_cut.py tools/tests/test_video_edit.py` runs the cut rules and a real
render of a made-up clip, with no model involved. `python tools/smoke.py` exercises the app end to end. Set
`JEVD_SMOKE_SPEECH` to a talking clip so it transcribes and cuts by word; the silent test clip only checks upload
and export.

## Where things are

| | |
|---|---|
| `tools/video_edit.py` | the engine and its command line |
| `tools/video_cut.py` | the pure rules: cuts, fillers, repeats, silence, caption groups, speaker cuts, crop paths |
| `tools/video_setup.py` | whisper.cpp, the models, yt-dlp and the face model: what is there and installing it |
| `tools/video_previews.py` | the caption style previews and `library/video/video.json` |
| `library/video/overlay.js` | the graphics layer: caption styles, titles, photos |
| `library/app/video.html`, `video-canvas.html` | the Video library and canvas |
| `skills/video-edit.md` | what a worker turn is told |
| `tools/projects.py` (Video section), `tools/gallery_server.py` (`/api/projects/<id>/video`) | the project kind and its API |

Credits for what we ported (HyperFrames' cut and caption rules, Apache 2.0) and the tools we call are in
[NOTICE.md](../NOTICE.md).
