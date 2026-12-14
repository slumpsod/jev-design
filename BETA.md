# Pantheon beta: setup for testers

Thanks for trying Pantheon. It is an app for making websites with Jev: you pick features from a library
(cursor effects, galleries, scroll motion, 3D scenes...), then Jev builds the site on a live canvas while you
chat with it and pin comments on what you see. It runs on **your own computer, with your own Paragon and
your own model**: nothing is sent to us.

There is also a **Motion** tab for short films, a **Video** tab that edits your own footage, a **Grade** tab that
colour-grades your own pictures and videos, and a **Print** tab for business cards, flyers and banners.

This is a beta. Things will break, and some turns will go badly. When they do, please tell us (see
[Feedback](#feedback)).

## What you need

- **A working Paragon** ([Paragon](https://github.com/slumpsod/jev-harness)), on the `stable` update
  channel and up to date (`paragon update`). Check it works first: `jevh --as front_end_designer -c "say hi"`
  should answer.
- **A capable strong model** in the harness (`models.strong` in its config, or the dashboard's Settings page).
  The app always runs its turns on the strong tier. Bigger is better here: a small model (around 9B) can build
  a simple page but gets lost on long jobs. We test with a 35B model on a 24 GB GPU.
- **Python 3.11 or newer**, **git**, and **ffmpeg** on your PATH (Windows: `winget install Gyan.FFmpeg`).
- About **1 GB of disk** (the library of features, sounds and film pieces).

Windows is what we use every day. Linux and macOS are less tested: tell us what breaks. On a Mac (Apple Silicon) the
app passes `python tools/smoke.py`, but the harness's own test suite does not finish there yet: about 10 tests fail
(most in the dashboard's browser tests) and one stalls, likely the test of stopping a whole process tree.

## Set up (once)

Put it **next to your harness** (so `.../jev-harness` and `.../jev-design` share a parent folder) and it
finds the harness by itself:

```
cd <the folder that holds jev-harness>
git clone https://github.com/slumpsod/jev-design.git
cd jev-design
python -m pip install -r requirements.txt
python -m playwright install chromium
python tools/start.py --check
```

The check lists anything missing and how to get it. If your harness is somewhere else, set `JEVH_HOME_REPO`
to its folder (and `JEVH_EXE` to its `paragon` command if that isn't in the harness's `.venv`).

## Start it

```
python tools/start.py
```

It checks again, starts the app at <http://127.0.0.1:8770/app/> and opens your browser. Ctrl+C stops it.
Use `--port 8775` if 8770 is taken.

**Signing in:** if your harness has no accounts (most don't), you're signed in automatically on this
computer and the top bar says "On this computer". If it has accounts (`paragon users add NAME`), sign in with
one. Other devices on your network can only use the app with an account.

## Make your first site

1. On the **Library** page, pick a few features (click *preview ↗* to try one first). A starter shape and
   colours are optional: Jev picks them if you don't.
2. Give it a name and say what it's for, then **Create and open canvas**.
3. In the chat, say what you want (or click *Build a first version from my picks*).
4. Wait. **A turn often takes 20 to 60 minutes** on a local model. You can close the page and come back;
   *Peek at work in progress* shows what it has saved so far.
5. When it replies, look at the site (Desktop and Phone views), pin comments on anything with **Comment**,
   upload your own photos, and send the next message. Each message is one turn.

Turns run **one at a time**: a second project waits its turn (the canvas shows how many are ahead).
**Stop** ends a turn early; what it saved stays.

Your projects are saved in `jev-design/workspace/projects/` (each one a folder with the site, the chat, the
comments and a log of every turn).

### Revamping a site you already have

Put its address in **Revamping a site?** in the Library tray (or under **Uploads** on the canvas). Pantheon opens it
and brings in its logo, pictures, words and contact details, so the new site keeps them. Only use it on sites you own
or may reuse.

## Make a business card, flyer or banner

1. On **Print**, pick a template: cards with a guilloche watermark, a monogram, survey lines, a halftone, gold foil or
   a QR code that saves your contact; a bold flyer; a roll-up banner; a wide banner.
2. Fill in your details on the right, pick the size, and **Create and open**. It renders in a few seconds.
3. On the canvas, change the words and colours under **Details**, upload your logo, and ask Jev in the chat for
   anything else. The yellow list above the design says what a printer would trip on.
4. **Download** `print.pdf` for the printer (exact size plus 3 mm bleed, vector, text still editable in Illustrator,
   Affinity, Inkscape or Acrobat). There's a copy with crop marks, PNG proofs, and a foil mask for the foil card.

## Make a film

The **Motion** tab makes motion graphics: short films rendered to an MP4 (a teaser, an explainer, a product
reveal, a social clip). The page has its own *How to make a film* guide at the top.

1. On **Motion**, pick what goes in it (all optional): an **example film** to start from, **colours** and the
   **pieces** you want (titles, logo reveals, photo moves, charts,
   captions...). Click *play ↗* on any card to see it.
2. In **Your film** on the right, give it a name, say what it's for (the subject, the words it must say, the
   mood), and choose the format (16:9, 9:16 vertical, 1:1), the length and the sound effects.
3. **Create and open film canvas**. Upload your photos, logo, clips or music under **Uploads**, then tell Jev in
   the chat what you want (or click *Make a first version from my picks*).
4. Jev writes the film, checks stills from it and renders the MP4: like a site, **a turn takes 20 to 60
   minutes**. **Rendered film** plays the MP4 from the last turn; **Live preview** plays the film in your browser
   with a scrubber and follows Jev's saves while it works.
5. Ask for changes (*"make scene 2 shorter"*, *"warmer colours"*), then **Download MP4**.

Films are projects too, saved in `workspace/projects/<id>/film/` (`film.html`, your `assets/`, `out/film.mp4`).

## Edit your videos

The **Video** tab edits your own footage: a talk, an interview, a podcast, a product clip. It needs a one-off setup
(whisper.cpp for the words and a model, 0.2 to 1.6 GB, and yt-dlp for links):

```
python tools/start.py --setup-video
```

1. On **Video**, pick a caption style (each card plays it on a real clip), a look and music if you want them, then
   name the video, say what it's for, pick the formats (16:9, 9:16 or both) and how tightly to tidy it.
2. **Create** opens the video canvas. Upload clips under **Clips** (or paste a link): each is transcribed on its
   own, in seconds with an NVIDIA GPU, longer without.
3. Read the **Transcript** and click words (or drag across several) to cut them; ums, stutters and long pauses are
   cut for you. **Export** renders every format in the background, no model involved: about a minute per format
   for a one-minute video with an NVIDIA GPU, longer without.
4. Or tell Jev in the chat what you want ("a 40 s vertical cut of the bit about the launch, with a lower third for
   Ana"). Like a site, a turn takes a while.

Video projects are saved in `workspace/projects/<id>/video/`. More in [docs/editing-video.md](docs/editing-video.md).

## Grade pictures and videos

The **Grade** tab colour-grades your own pictures and videos. No model is involved, so it takes seconds:

- Upload pictures or videos, pick one of the 12 ready-made looks (each card shows *your* picture in that look),
  and drag across the picture to compare it with the original. **Strength** tones the look down.
- **Download graded** saves the full-size picture. For a video, **Grade the whole video** runs in the background
  and gives you a download when it's done.
- **Your looks:** upload the same picture as shot and as someone graded it, and **Learn this look** (about
  20 seconds) to put that look on anything else. Or **Copy a picture's look** from any picture whose colours you like.
- **Adjust & ask Jev:** 14 sliders on top of any look (exposure, contrast, blacks, shadows, highlights, whites,
  saturation, vibrance, warmth, tint, and a colour for the shadows and the highlights). Or just tell Jev in words,
  e.g. *"make the darks darker and the colours more vibrant"*: it tries the change on your picture, measures it and
  looks at it, then sets the sliders and tells you what it did. That is a worker turn, so it takes a few minutes.
- **Save as my preset** keeps the look, its strength and your sliders as one of your own looks, to put on anything.
- **Look file (.cube)** downloads the whole grade (the look with your sliders) as a LUT that editors such as Premiere,
  DaVinci Resolve and Final Cut can open.

Your files and looks are saved in `jev-design/workspace/grading/`.

## Feedback

Use **Beta · feedback** in the app's top bar (it opens a GitHub issue), or message Jed. Most useful:

- what you asked for, what you expected, and what happened (a screenshot helps);
- your model (name and size) and your OS;
- for a turn that went wrong: the project's latest `logs/turn-*.log` from
  `workspace/projects/<project id>/` (the id is the `?p=` in the canvas address). Logs can contain the
  text of your project: look before you attach one.

## Updating

```
cd jev-design && git pull
paragon update
```

Then restart `python tools/start.py`.

## Known limits

- Films are newer than sites and less tested: a local model may need a second turn (*"render it"*,
  *"carry on"*) to finish one.
- Quality depends heavily on your model. A turn that runs out of time (60 minutes) says what it changed;
  reply *carry on* to continue.
- One turn at a time, across all projects.
- Print PDFs are RGB. Most online printers convert them; if yours insists on CMYK, it can convert them for you.
- QR codes on print designs load a small library from a public CDN: offline they show a placeholder box.
- Some features (3D scenes, some scroll effects) load libraries from public CDNs, so they need an internet
  connection.
