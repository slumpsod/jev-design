---
kind: video-edit
title: Editing a person's own footage (cuts by transcript, captions, b-roll, titles, music, 16:9 and 9:16 exports)
---
# Skill: editing their video

The edit is data: `edit.json` in the project folder. You change the video by changing that file, and
`{root}/tools/video_edit.py` turns it into videos. Never write FFmpeg commands for the edit, never re-encode their
files yourself, never edit the library. The whole format is in `{root}/docs/editing-video.md`: read its
"edit.json" section once if anything below is unclear. Use full paths. Below, `DIR` is the video project folder your job names.

## The loop

1. **Read the words.** `{python} {root}/tools/video_edit.py DIR words --cut` prints every clip's transcript, a word
   with its id after it (`launch(w41)`), unsure words with `?`, pauses as `[pause 1.2s]`, and words the edit already
   cuts as `[-word-]`. No transcript yet? `... DIR transcribe` (whisper.cpp on GPU 0; a 2-minute clip takes ~10 s).
   **The transcript can be wrong.** Whisper sometimes writes words nobody said (it repeats a phrase from just before,
   or fills a pause) and sometimes misses speech. Words it may have made up are marked `{?...?}` with what it heard
   there the second time; speech it wrote nothing for shows as `[unheard speech? 1.2s (u3): "what it may be"]`, and
   plays in the edit with no caption unless you cut it (`"cut": ["u3"]`). Before you caption, quote, build the story
   on, or tell the person about a line that surprises you (a wrong-sounding number, a fact that seems off, a sentence
   that doesn't follow), check it: `... DIR hear w70-w85` (or `hear 28.5-31`, or `hear u3`) hears that stretch again
   several times (12 s windows on a grid fixed in the file, so a word gets the same count whatever range you ask;
   a hearing where whisper loops is left out), and says which words every hearing has, which none has,
   and "UNCLEAR" when they disagree. Never cut a word on one hearing, or on your own short window: a short window can
   miss a word someone really says (one heard a video's first word "Space" as nothing). Cut a word only when no
   hearing has it. **When `hear` says UNCLEAR or "partly heard" you can't settle it yourself (you can't listen), so do
   all three:**
   keep its sound (don't cut on it); hide only the words the hearings didn't agree on, with the list `hear` prints
   (`"captions": {"hide": "w79-w80"}`): a word heard most of the time (3 of 4) is said, so it keeps its caption,
   and never widen the list to the whole line; and ask the person in your reply, naming the time and the words
   ("At 31.2 s the transcript says '6,000 miles per second' but it's hard to make out: what is said there?").
   Never quote, title or build the story on an unclear line. Never tell the person the speaker made a mistake on
   the transcript's word alone.
2. **Decide the story in a line each,** in your head or a comment to them: what the video is for, its length, the
   opening line (the first 2 s earn the rest: start on the strongest sentence, not "Hi, so, um, today..."), and the
   end (a clear last line, never a cut mid-thought).
3. **Edit `edit.json`** (below). Cut by word ids, whole phrases and sentences: a cut from the start of one sentence to
   the start of the next is clean; a cut inside a sentence jumps.
4. **Check:** `{python} {root}/tools/video_edit.py DIR check`. It prints the length, what was cut, warnings, writes the
   edited transcript to `DIR/out/edit.txt`, renders a quick draft of the tallest format and makes its contact sheet
   (`DIR/out/check-9x16.jpg`, a frame every length/12 s; `check --all` drafts every format; after a `render` of the
   same edit it uses the export instead, in a second or two). Read `edit.txt` start to end: it is what
   the viewer hears. look_at each sheet: faces in frame, captions readable and clear of faces and titles, b-roll on
   the right words. It also says how much of the edit has someone on camera. Fix every warning you can.
5. **Render:** `{python} {root}/tools/video_edit.py DIR render` (`DIR/out/video-16x9.mp4`, `video-9x16.mp4`). Pieces are
   cached: after a captions or music change only the last step runs again.

## edit.json, the parts you will use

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

- **Clips** play in order, each trimmed to `in`/`out` (seconds in that file). `cut` takes word ranges out, `remove` time
  ranges. Several clips join end to end; a photo as a clip (`"src": "assets/x.jpg", "dur": 3`) is a still.
- **Tidying** (the person's pick on the Video page, already set): `fillers` cuts um/uh/er/hmm, `repeats` cuts the first
  of a stutter ("and, and"), `silence` cuts pauses longer than that many seconds (0.35 tight, 0.6 normal, 1.0 gentle),
  keeping 0.15 s of air each side. `jumpcut_zoom` 1.05-1.12 alternates the pieces of one take between wide and a
  punch-in so jump cuts read as new angles; 1.0 for none (interviews, calm talks).
- **Times** for titles, b-roll, photos and sounds are in the finished edit: seconds, or a word id (`"w40"` = when that
  word is said, after the cuts; a word from the second clip is `"<file stem>:w40"`). A word you cut has no time.
- **Captions:** style `karaoke` (default), `pop` and `highlight` (social, 2-3 words a screen), `clean` (subtitles),
  `editorial` (calm), or `none`. `energy` high / conversational / calm sets words per screen (2-3 / 3-5 / 4-6).
  `emphasis` word ids show in the accent colour (numbers and ALL CAPS already do). `fix` corrects a word whisper got
  wrong (the `?` words: names especially) without touching the cut. `hide` (`"w78-w80"`, or `"talk:w5"` in a second
  clip) leaves words out of the captions while their sound plays: for words `hear` calls UNCLEAR. Captions move up by themselves while a lower
  third is on screen. **Text already in the footage** (burned-in names, a station's bar along the bottom): look for it
  in the check sheets, and keep the captions above it for that stretch with
  `"clear": [{"from": 4, "to": "w30", "above": 0.78}]` (`above`: how far down the frame the text starts, 0.78 = 78%).
- **Titles** are motion pieces (`{root}/library/motion/PIECES.md` has every knob): `lower-third` (name and role when a
  person first speaks; one per person, 4-6 s), `kinetic-title` (an opening title over the first 2-3 s, or a chapter),
  `callout`, `stat-counter`, `end-card`. Words come from the brief and the footage, never invented. A title is
  shrunk to fit the frame (a 16:9-sized title in 9:16) and moved off the speaker's face by itself; still look at it
  in a still (`... DIR stills 1.5 --format 9:16`). `"over_face": true` on a title leaves it where its piece puts it.
- **B-roll** covers the speaker with another clip while their voice goes on (`from`: where in the b-roll clip to
  start). 2-5 s each, on the words it illustrates, never over the opening line or the speaker's first appearance.
  **Only over the talking head:** look at the sheets first. Where the footage is already a picture (animation, a
  slide, a quote card, their own b-roll), leave it: a photo there hides a better picture. `check` warns when an insert
  covers footage with no one on camera, and says how much of the edit has someone on it; on footage that is mostly
  pictures already (under about a third on camera), add few inserts or none.
  **Photos** do the same with a slow push: their uploads, or stock (`{python} {root}/tools/video_edit.py DIR photos
  "coffee"` lists ids for `"stock:<id>"`).
- **Music**: a library bed (`{root}/library/music/MUSIC.md`) or their file (`"track": "assets/song.mp3"`); it loops to
  the length and dips under the voice by itself. Leave it out under a serious interview unless asked. **Sounds**:
  `{python} {root}/tools/sound.py find "whoosh"`; at most one every few seconds, on b-roll or title moments.
- **Grade**: a look from `{root}/library/grades/GRADES.md` on the footage (not the graphics); strength 0.6-0.8 for
  people (skin goes strange at 1.0).
- **Formats**: `16:9`, `9:16`, `1:1`, `4:5`. A wide clip in 9:16 is cropped to follow the face (`smart`); a tall clip in
  16:9 sits on a blurred copy of itself (`fit`). With two or more people in a wide shot, the crop follows whoever's
  mouth is moving and cuts (not pans) when the talker changes. It can be wrong on someone who talks without moving
  much, or in a shot of many faces: look at the 9:16 sheet, and pin the crop for that clip (`crop: {"9:16": 0.3}`, 0
  left, 1 right), or use 16:9 for a wide conversation.

## Podcasts and interviews on several cameras

```json
{"clips": [{"multicam": [{"src": "assets/cam-ana.mp4"}, {"src": "assets/cam-ben.mp4"}, {"src": "assets/wide.mp4", "wide": true}],
            "audio": 0, "min_shot": 2.0, "cut": ["w100-w140"]}]}
```

The cameras are lined up by their sound, and the edit cuts to whoever is loudest on their own microphone (each
camera's sound, or `"mics": ["assets/ana.wav", "assets/ben.wav"]`), going wide when both talk. Shots last at least
`min_shot` seconds. Words and cuts come from the `audio` angle's transcript.

## Rules of thumb

- Shorter is better: cut repeats, false starts, asides and the "so, yeah" endings. Ask before cutting more than half
  of what they said, unless they asked for a short clip.
- Never change the meaning of what someone said by cutting words out of a sentence.
- 9:16 for social: the first caption by 0.3 s, captions `pop` or `highlight`, length 15-60 s.
- One lower third per person, the first time they speak. Titles never sit under captions (the tool lifts captions;
  don't put a bottom title where a caption shows for its whole time anyway).
- When `check` warns of unsure words in the edit, fix them in `captions.fix` from the brief or context; ask the person
  for a name you can't confirm. When it warns that words may not have been said, `hear` them, then cut them or fix
  the caption to what was said.
