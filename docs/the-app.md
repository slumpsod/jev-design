# The app: build a website with Jev

Three pages, served by `tools/gallery_server.py` (start it by hand: `python tools/gallery_server.py`), at `/app/`.
Sign in with your Paragon dashboard name and password.

**Library** (`/app/`): browse and search every feature (the same cards and variants as the gallery), tick as many
as you want, optionally choose a shape (a starter or one of your own templates) and a colour scheme, give the site
a name and a line about what it is for, then **Open canvas**. The picks are kept in the browser until then, and
saved to the project when you open it. Come back with `/app/?p=<id>` (the Canvas's "Change picks" link) to change them.

**Canvas** (`/app/canvas.html?p=<id>`):

- **Chat** with the harness. Each message becomes a turn on the harness's main model (`paragon -c ... --as
  front_end_designer`, one turn at a time across all projects, waiting while the model is busy with someone's
  task). The turn gets the picks, the uploads, the open comments and the last 10 messages. Its progress steps and a
  **Stop** button show while it runs. A message sent during a turn gets its own turn next.
- **The site** in the middle, as the last turn left it: when a turn ends its result is copied into place
  (`shown/`) and the preview reloads, keeping your scroll position. Half-built states are not shown (they look
  broken); while a turn runs, a badge says so, and **Peek at work in progress** shows the site as the worker has it
  right now (`/p/<id>/_live/`). Desktop or phone width. **Open ↗** is the site on its own: `/p/<id>/`, a link that
  works without signing in (the id is the secret), so you can show someone.
- **Comment**: press ✎ Comment, click anything on the site, write a note. It is pinned there (by CSS selector) and
  goes to Jev with every message; tick "ask Jev to do it now" to send it straight away. The worker marks the
  comments it dealt with (`RESOLVED: c1, c3`), which ticks them off.
- **Uploads**: drop images, 3D models (.glb, .gltf + .bin, .hdr), audio and video (up to 80 MB each). They land in
  the site's `assets/` folder and the worker uses them as `assets/<name>`. "use in chat" starts a message about one.
- **Bring in an existing site** (Uploads, or *Revamping a site?* in the Library tray): give the address of a site
  the person owns, and `tools/site_import.py` opens it in a browser, walks the start page and a few pages it links to,
  and saves its pictures once each as `assets/old-<name>` (logos, icons, photos, backgrounds, the share image, each
  with a guessed role), its words and contact details as `imported/content.md`, and its colours and font names as
  `imported/brand.json` (font files are not copied). The next turns are told to keep the facts and the logo and
  restyle the rest. A print piece can do the same to fetch a logo.

**Motion** (`/app/motion.html`): the film library. The example films and every motion piece, each playing as a
short clip, searchable, with **play ↗** (the piece or film in the browser with a scrubber) and a link to the
website feature it came from. A guide at the top says how to make a film. Pick an example film to start from,
colours and pieces (colour grading lives in the Grade tab); the **Your film** tray takes the name, what it's for, the format (16:9, 9:16, 1:1), the
length (3 to 180 s) and the sound effects (none, soft, medium, hard), and **Create and open film canvas** makes a
film project (`kind: "film"`).

**Film canvas** (`/app/film.html?p=<id>`; the site canvas sends a film here): the chat, **Rendered film** (the MP4
from the last finished turn, with **Download MP4**), **Live preview** (the project's `film.html` with its
scrubber, reloaded as the worker saves), and tabs for Picks (format, length and sound can be changed here),
Uploads and a Guide. A film turn's prompt (`FILM_JOB` in `tools/projects.py`) carries the picks, the picked
pieces' cards from `library/motion/PIECES.md`, and the `film` skill (plus `sound` unless the film is silent).
A film project keeps `film/film.html`, `film/assets/` (uploads) and `film/out/film.mp4`; the version the canvas
follows is the MP4's time, the live one `film.html`'s.

**Video** (`/app/video.html`) and the **video canvas** (`/app/video-canvas.html?p=<id>`; the site canvas sends a
video project here): edits the person's own footage. The library page shows their video projects, the caption styles
(short previews on a real clip), looks and music beds, and a tray (name, brief, formats, tidying) that makes a
`kind: "video"` project. The canvas has the chat, a player with a format switcher, **Export** (renders every format in
the background, no model), the **Transcript** (click words to cut them, which writes `cut` ranges into `edit.json`),
**Clips** (upload or a link; each new clip is transcribed) and a Guide. A video turn's prompt (`VIDEO_JOB_TEXT` in
`tools/projects.py`) carries the picks and the `video-edit` skill (plus `sound` when there is music). See
[editing-video.md](editing-video.md).

**Print** (`/app/print.html`) and the **print canvas** (`/app/print-canvas.html?p=<id>`): business cards, flyers,
posters, roll-ups and banners from print templates, rendered to print-ready PDFs. See [print.md](print.md).

On a phone the canvas stacks: the site on top, then tabs for Chat, Picks, Uploads and Comments.

## Where things are

`workspace/projects/<id>/project.json` (name, owner, brief, picks, comments, chat), `site/` (the website the worker
edits), `shown/` (a copy made when each turn ends: what the preview and the link show),
`site/assets/` (uploads), `logs/turn-*.log` (each turn's full harness log). The worker checks its work with
`python tools/check_project.py <id>` (desktop and phone screenshots, errors, failed requests).
Each turn's prompt ends with the website skill (`skills/website.md`, through `tools/job_skills.py`): the order of
work and the rules, in the prompt itself so a small model can't skip it.
Code: `tools/projects.py` (storage, the turn queue, the job prompt), the routes in `tools/gallery_server.py`,
the pages in `library/app/` (`catalog.json` is written by `tools/library_index.py`, `motion.json` and the clips by
`tools/motion_previews.py`).

## Limits

- Only the owner can see or change a project through the API; changes are accepted only from the app's own pages.
  A built site's scripts run on the same origin as the app, so that is a speed bump, not a wall: the worker is told
  never to call `/api/`, and you should not paste untrusted scripts into a site.
- One turn at a time: a second person's message waits for the first turn to end.
- Turns stop after an hour (say "carry on").
