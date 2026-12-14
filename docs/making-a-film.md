# Making a film (motion graphics)

A film is a video: titles, a logo sting, an explainer, a social clip. You write it as one web page, `film.html`, and
`tools/render_motion.py` turns it into an MP4. The parts are in `library/motion/`: the core (`core/motion.js`), the
pieces (`pieces/<id>/piece.js`, cards in `library/motion/PIECES.md`), and four examples: `films/showreel/film.html`
(titles, sting, photo, stat, list, end card), `films/explainer/film.html` (background, word swap, steps, a site in
a browser with callouts, chart, quote, captions, marquee), `films/workshop/film.html` (calm and product-led: veil
intro, contour background, wordmark band, a cut-out object, readout panel, before/after, card deck, rolling digits,
type ring, grain) and `films/signal/film.html` (loud and textured: TV static, LED sign, scramble, typewriter, wire
floor, glitch, word cloud, photo wall, card ring, slat wipe, shape reveal, scanlines). For a product or feature
launch there are eight more, `films/launch-*/film.html`, each studied from a real launch film: their breakdowns and
step-by-step recreations are in `docs/product-release-films.md`. Start from the example nearest the brief's mood and
the cards, not from scratch.

Many pieces are the website library's effects (`library/features/`) put on the film's clock: a card's "From the
website library" line names the feature, whose demo shows the idea live. The library's pictures work in films too:
`photos()` (placeholders), `cutouts()` and `inked()` (objects with no background, for object-float or type-ring's
centre), `marks()` (logo-sting, end-card). A site you built goes in as a screenshot (device-mockup, before-after).
The app's Motion page (`/app/motion.html`) shows every piece and example film playing, each with a link to play it
with a scrubber.

## The one rule: every frame comes from the time

The renderer asks the page for one moment at a time (`seek(t)`) and photographs it. So everything that moves must
be on the timeline (`film.tl`), and must look the same every time it is asked for the same moment.

- **Never** use CSS `transition`, CSS `@keyframes`/`animation`, `setTimeout`, `setInterval`, `requestAnimationFrame`,
  `Math.random()` at draw time, GSAP's own clock, or a `<video>` that plays by itself. They run on the wall clock, and
  the video will stutter, skip or freeze. (`Math.random()` once while building is fine; a seeded pick is better.)
- Canvas, WebGL or anything drawn by code: `film.tl.fn((p, t) => draw(p, t), { at, dur })`, drawing from p and t alone.

## A film, start to finish

```html
<!doctype html><html lang="en"><meta charset="utf-8"><title>Halden: brand film</title><body>
<script type="module">
import { Film } from "/motion/core/motion.js";
import * as logoSting from "/motion/pieces/logo-sting/piece.js";
import * as kineticTitle from "/motion/pieces/kinetic-title/piece.js";
import * as endCard from "/motion/pieces/end-card/piece.js";

const film = await Film.create({ scheme: "ember-stage" });        // 1920x1080, 30 fps; { w: 1080, h: 1920 } for vertical
const s = await logoSting.build(film, { name: "Halden", mark: "round" }, { at: 0.3 });
const t = await kineticTitle.build(film, { headline: "Coffee, roasted slow" }, { at: s.end + 0.1 });
await endCard.build(film, { cta: "Visit the roastery", url: "halden.coffee" }, { at: t.end });
film.ready();                                                      // always last
</script>
```

Chain the pieces by their returned times (`s.end`, `t.shown`, `w.cover`), never by numbers you added up yourself:
then changing one piece moves everything after it.

## The core (`/motion/core/motion.js`)

- `await Film.create({ w, h, fps, duration, scheme, fonts, grade })`: the stage. `scheme` is an id from `library/schemes.json`
  (its colours become `--bg --surface --ink --muted --line --accent --on-accent`, its font pair
  `--font-display --font-body`). Leave `duration` out: it is the last move + 1.5 s. `grade` is a look from `library/grades/`
  (`GRADES.md`; the app's Motion page shows them) or a `.cube` path: the renderer colour-grades the video as it
  encodes (`docs/colour-grading.md`). Pick one when the film is mostly photos and the brief has a mood; skip it for
  flat, all-type films.
- `film.sound(id, at, { gain_db, rate })`: a sound effect from `library/sounds/` (`SOUNDS.md`) on a moment; the
  renderer mixes it in (`--no-sound` leaves them out; the browser preview plays only the music). `at` is **when the moment
  happens** (a card lands, a word appears, the logo hits), not when the sound starts: the sound's sync point is put
  on it. Use a piece's returned times (`shown` is when its entrance has finished, so a hit on an arrival goes a little
  before it, where the move settles). Find sounds by what happens on screen: `python tools/sound.py find "card slides in"`.
  A few well-placed sounds beat one on every move; keep one intensity (soft, medium or hard) for the whole film.
  `{ free: true }` keeps a sound out of the beat sync (an ambience, typing, a whoosh under a long move).
- `await film.music(id, { drop })`: a music bed under the whole film, and the beat its cuts land on. See "Music and
  the beat" below.
- `film.add(html, parent?)` adds elements (returns the first). `film.layer(place)` is a full-frame box inside the
  safe margins with its content placed: `center left right top bottom top-left bottom-left top-right bottom-right`.
- Sizes: write them in 1080p pixels times `var(--u)` (`font-size: calc(96*var(--u))`), so a vertical or 4K film
  scales. `--safe-x` and `--safe-y` are the 5% margins.
- `film.split(el, "chars" | "words" | "lines", { mask: true })`: spans to animate one by one (mask: each sits in an
  overflow-hidden box, for the rise-from-a-line reveal).
- `film.tl.to(targets, { prop: [from, to] }, { at, dur, ease, stagger, order, grow })` returns when it ends.
  Props: `x y` (px), `scale scaleX scaleY rotate skewX`, `opacity`, `blur` (px), `draw` (0..1, SVG strokes),
  `inset: [[t, r, b, l], [t, r, b, l]]` (a clip wipe, %), `circle` (a round reveal, %, `origin: "50% 100%"`),
  `count` (a number written as text; `format: { decimals, prefix, suffix }`), colours
  (`color background fill stroke borderColor`, as `#hex` or `var(--accent)`), any CSS property or `--var`.
  A value given alone (`{ opacity: 0 }`) carries on from that prop's last tween. Add tweens in time order.
  `grow: false` for a slow background drift that runs to the end without making the film longer.
- `film.tl.set(targets, props, { at })` jumps; `film.show(el, from, to)` cuts something in at `from` and out at `to`.
- Eases: `outCubic` (default), `outQuart`, `outExpo` (fast start, long settle: reveals), `inCubic` (exits),
  `inOutCubic` (moves between two places, wipes), `outBack` (a little overshoot), `spring` (a settle with a bounce),
  `linear` (only for drifts and pushes).
- `readTime(words)`: the seconds a viewer needs to read that many words. The check holds you to it.

## 3D pieces (`/motion/core/stage3d.js`)

Seven pieces are real 3D scenes, made from the website library's 3D features: `glass-ball`, `block-build`,
`chrome-voxels`, `model-spin` (a client's .glb/.gltf model on a turntable), `terrain-flyover`, `jellyfish`,
`orbit-cards` (photos on rings in 3D), and `particle-morph` (points forming a word, logo or photo, then the next) is
drawn the same way. Use them like any piece: they return `end` and `shown`, take `kicker`/`title`/`line` for words over
the scene, and `dur` for their length. Each one is a full-frame scene of its own, so cut to it (or into it with
`noise-dissolve` / `wipe-transition`) rather than layering two 3D pieces at once. Put `line-draw` over `model-spin` to
point at parts of a product.

`physics-drop` is the one with real physics: letters on blocks, balls or boxes fall, collide and settle, with a sound on
every hard hit. Its world (`core/physics.js`) is baked from the start at a fixed 1/120 s, so it obeys the same rule.

**A model that doesn't exist yet.** When the film needs an object nobody has a model of (a cup, a parcel, a simple
gadget) and Blender is installed, write a plain bpy script that builds it and run
`python tools/blender.py run job.py --out DIR`: it checks the script first (no files, other modules, add-ons or
network), runs it in a fresh background Blender, and writes `DIR/model.glb` for `model-spin`, `DIR/look.png` (the model
from six angles: look at it before using it) and `DIR/scene.txt` (every object, its size, faces, materials). The
script only models; the tool reads and writes the files. `python tools/blender.py where` says whether Blender is here.

They run on the film's clock through `stage3d(film, { at, dur, camera, environment, build })`: a three.js stage whose
frames are stepped 1/60 s at a time from the start, so every frame is the same picture however often it is asked
for. To build your own 3D scene, use it rather than a renderer of your own: put the objects in `build(rig)`, move
them in `rig.onFrame((dt, t) => ...)` from `t` alone, and give the camera as keys
`[{ t, pos, look, fov }]` (t in the stage's own seconds). A rig-based feature from `library/features/` (its demo
mounts `scene-timeline-scroll-rig`) builds straight into it: `build: rig => feature.mount(null, { rig, ... })`.

A 3D piece takes a few seconds to assemble and reads best held 5 to 8 s: one or two in a 30 s film, not one after
another.

## Music and the beat

`library/music/` holds six beds made for films (`MUSIC.md`: tempo, length, mood, where the drop is). Pick the one
whose mood fits and line its big moment up with the film's:

```js
await film.music("tech-124", { drop: logo.shown });            // the drop lands as the logo arrives
await film.music("calm-84", { section: "body", on: 5.6 });     // a bed with no drop: a section's start on a time
const BEAT = film.bar(2) - film.bar(1);                         // one bar, for scenes that change on every bar
film.tl.to(card, { y: [80, 0] }, { at: film.bar(5), dur: 0.5 }); // on the downbeat of bar 5
for (const k of film.hits({ kind: "kick", from: 8, to: 16, every: 1 }))   // a slam on the strongest kick each second
  film.tl.to(logo, { scale: [1.06, 1] }, { at: k.at, dur: 0.25 });
film.sound("impact-heavy-hard", film.beat(32));
```

Call it once, after the moment it lines up with exists and before anything that uses `film.beat` / `film.bar`. A
client's own track works too: `python tools/beats.py song.mp3` writes `song.grid.json` (check the tempo it prints:
`--tempo 90` if it heard half or double), then `await film.music("song.mp3", { drop: 12 })` with both files in the
film's folder.

**The beat sync.** With music on, `film.ready()` moves the film's cuts and sound hits onto the music's beats and
half beats by playing short stretches of the film a little slower (up to 12%) or faster (up to 8%), so you can write
the film in round numbers and still have it land on the beat. The moment the drop is lined up with never moves, and
anything already on a beat (times from `film.bar` / `film.beat`) stays where it is. A hit it can't reach without
going past those limits is left where you put it. `{ sync: false }` turns it off, `{ stretch, shrink }` changes the
limits, and `film.syncReport` lists what moved and what didn't.

**In the render.** The bed is mixed under the sound effects at -22 LUFS (`gain_db` to change it), dipped while an
effect plays, faded in if it starts partway through and faded out over the film's last 1.5 s. `--check` prints a
music line (the bed, its tempo, where the drop is, and how many moments the sync moved and how far it changed the speed) and a note for each cut or hit that is still
more than 1.5 frames off the beat, each stretch played more than 10% slower or faster, and a bed that ends before the
film does. `--no-music` renders without the bed (the timing stays synced) to hear the effects alone.

Choose by mood, and listen: a bed with a riser before its drop doubles a riser sound effect, and a pitched sound
(a chime, a tone step) can clash with the bed's key. Leave one of the two out.

## Motion blur

`--out` renders with motion blur, like a camera with its shutter open for half a frame: a frame where something moves
is photographed again at moments across that half frame and the photographs are averaged (in linear light, so bright
edges stay bright). How many depends on how far things move in that frame: none for a still frame, up to 17
(`--most`) for a fast one, refined until no separate copies show. It never blurs across a cut (`film.show`, every
`tl.set`, or `film.cut(t)` for one of your own). The film's moves stay exactly as written; only how each frame is
exposed changes.

- `Film.create({ shutter: 0 })` for a film of UI or small text that must stay crisp, or 0.25 for a lighter blur;
  `--shutter` on the command line wins over the film's own.
- `--blur off` for a quick draft render, `--blur 9` for the same number of samples on every moving frame.
- `--stills 4.2 --blur 17` shows one frame blurred, to judge it before a full render.
- A blurred render takes longer: a still frame costs one photograph, a moving one up to 17.

## Learning from a reference video

`python tools/analyse_ref.py reference.mp4` takes a video apart and writes `reference.analysis/` beside it:
`Motion.md` (a table of the shots: when each starts, how it comes in, the camera's move, when and where text arrives,
its colours; then tips for rebuilding it as a film), `analysis.json` (the same in numbers) and `sheet.jpg` (a frame
from each shot). It finds hard cuts, fades, flashes, dissolves, slides and wipes; pans, tilts, pushes and shake;
lines of text (the words themselves only if `rapidocr_onnxruntime` is installed); and with sound, the tempo, the
beat grid and how many cuts land on it. Read Motion.md, write the shot list from it, and build with the library's
pieces: it shows the reference's rhythm and moves, never its content to copy. The numbers are measured from pixels,
so check them against the video: a fast slide can read as a wipe, and a scrolling screen as a long tilt.

## Craft: what makes it look professional

- **One idea per scene, one main move at a time.** If two things move, one leads and the other follows 0.1–0.3 s later.
- **Reading time.** Text stays fully shown and still (or slowly drifting) for at least `readTime(words)`: about
  0.6 s + 0.3 s a word. A 6-word line needs 2.4 s. The pieces' `hold: "auto"` does this for you.
- **Timing.** Entrances 0.4–0.9 s, exits faster (0.3–0.5 s). Staggers 0.03–0.06 s between letters, 0.06–0.12 s
  between words or lines. Nothing frozen for more than about 3 s: give holds a slow drift (scale 1 → 1.03).
- **Easing.** Things arrive with an ease-out (`outExpo`, `outCubic`), leave with an ease-in (`inCubic`), and travel
  with an in-out. Never `linear` on something arriving.
- **Direction.** Keep one direction of travel through a film (things come in from the left and leave to the right,
  or rise in and rise out) unless a change of direction means something.
- **Type.** Body text at least 40px at 1080p, nothing under 32px (people watch on phones). Headlines 110–180px.
  At most about 8 words in a headline. Use the scheme's two fonts only.
- **Colour.** The scheme's roles only. The accent is for one thing per scene (a word, a bar, a mark).
- **Safe area.** Text inside the 5% margins (`film.layer` keeps it there).
- **Vertical films** (`{ w: 1080, h: 1920 }`): the pieces fit themselves to the narrower frame (card rows stack,
  objects put their text underneath), but check the sheet: long words still wrap.
- **Length.** Social clip 6–15 s, sting 3–5 s, explainer 30–60 s. Hold the last frame about 1.5 s (automatic).
- **Point at what is there.** A callout's dot must sit on the thing it names: take a still and look before you
  trust a position.
- **Content.** Use the words the brief gives. Never invent statistics, names or quotes. The photo catalogue is
  placeholder only: in a client film use their uploads (`src: "/film/assets/<name>"`).

## Work in this order

1. **Shot list first.** Before writing code, write the beats in a comment at the top of film.html: each scene, its
   words, the piece that shows it, and roughly how long it lasts. Check that the total fits the length asked for.
2. **Write the whole film**, from the cards in `library/motion/PIECES.md` (don't read the pieces' code unless a card
   leaves you stuck). Your own elements: `film.add` + `film.tl.to`.
3. **Check it:** `python tools/render_motion.py <film folder> --check`. It prints errors and the things to look at
   (timing, safe area, size, overlap, text peeking past a mask, nothing new on screen for longer than its words take to read, empty frames, a slow opening (`hook:`), words under a phone app's buttons in a vertical film (`platform:`), the ending, the beat), and writes a contact sheet (`out/sheet.png`,
   a frame every second or so). Look at the sheet with `look_at`. Fix what it says, then check again.
4. **Look closely** at the moments that matter: `--stills 1.2,4.5,9` writes those frames as PNGs.
5. **Render** once the check is clean and the sheet looks right: `--out <film folder>/out/film.mp4`. It is quick
   (8 browsers capture frames side by side and the RTX 4080 encodes them: a 40 s film took about 10 s before motion blur, which adds a photograph for each sample of a moving frame), so render
   again after every fix rather than reasoning about whether a change worked.
   One render runs at a time on a computer (a second waits for the first: two at once can run it out of memory),
   it writes to `film.partial.mp4` and replaces `film.mp4` only when it has finished, so a failed render keeps the
   last good video, and a render that shoots no new frame for 5 minutes stops itself with a message. With little
   memory free it uses fewer browsers, and if it still runs out it tries again with half as many. It also writes the
   thumbnail beside the video (`film.jpg`): the middle of the end hold, or set `film.poster = <seconds>` before
   `film.ready()` for a stronger settled frame. Its progress goes to the log on its own lines when it runs in the background.
6. Say what you made: its length, its scenes, and anything you left out or guessed. Hand over the video
   (`out/film.mp4`), not film.html: the harness opens handed-over pages straight from disk, where a film can't load
   its modules, and would report it as broken.

**Look at a film through the renderer** (`--check`'s sheet, `--stills`), never by opening film.html from disk: a
`file://` page can't load the library's modules, and that is expected, not a bug to work around. Never copy or inline
the library's code into a film. (A film inside `library/motion/films/` also plays in a browser from the gallery
server, e.g. `http://127.0.0.1:8770/motion/films/showreel/film.html`, with a scrubber: space, arrows, `?t=4.2`.)

**When the check is clean and the film is rendered, you are done:** reply. Don't keep polishing past the brief, and
never kill browser or other processes on this machine: if the renderer fails, say how it failed.
