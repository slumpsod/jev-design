---
kind: film
title: Motion graphics films (titles, stings, explainers, social clips) rendered to MP4
---
# Skill: making a film (motion graphics)

A film is one web page, `film.html`, built from the library's pieces and turned into an MP4 by
`{root}/tools/render_motion.py`. Build from the pieces; don't write your own animation engine, and don't edit or
copy the library's code.

Read these two first, and only these: `{root}/docs/making-a-film.md` (the rules and the core's API) and
`{root}/library/motion/PIECES.md` (each piece's card: what it shows, its knobs, what it returns). Start from the
example film nearest the brief's mood in `{root}/library/motion/films/` (showreel, explainer, workshop, signal; for
a product or feature launch, one of the eight `launch-*` films, described in `{root}/docs/product-release-films.md`):
copy its shape, not its words. Use full paths: your working directory is not the project folder.

Then, while planning: pick the style that fits the brief from `{root}/library/motion/styles/README.md` and read that one card (its scheme, look, bed, motion, native moves and what it must never do), and take shots from `{root}/library/motion/SHOTS.md` (recipes of pieces, timing and sound, with what each setting feels like). Render two or three stills of the key moments and check them against the card before the rest.

## The one rule

Everything that moves goes on the film's timeline (`film.tl.to`, `film.tl.fn`). Never CSS transitions or
animations, setTimeout/setInterval/requestAnimationFrame, Math.random() while drawing, or a playing `<video>`.

## Plan it before you build it

Answer these in the comment at the top of film.html, in a line each, before the shot list:
- **The angle:** what this film says about this business that no other business's film would. Use its own words and
  claims; generic lines ("streamline your workflow", "the future of X") are out.
- **The hook (first 2 seconds):** the line, picture or motion that earns the rest. Plan it first. Open on motion
  (the first line already arriving), never on an empty or still frame.
- **The shape:** hook (2-3 s), reveal (2-4 s), two or three sharp moments, then the name and the ask (2-4 s). A
  starting shape, not a template.
- **The tone,** and what it means for pace:

  | Tone | Scenes (20 s) | Moves between scenes |
  |---|---|---|
  | playful | 4-5, 3-5 s each | soft wipes, slides |
  | polished / premium | 3-4, long holds | slow fades (0.6-0.8 s) |
  | bold / launch | 4-5, big type | dramatic wipes |
  | fast / social | 6-8, some under 2 s | hard cuts, flash, zoom |
  | calm / deadpan | 3-4, big empty space | slow fades |
  | app / product | 4-6 feature moments | slides |

- **Show the thing in use.** When there is an app, a site or a product, the middle scenes show it working: the tap,
  the screen that follows, the result (device-mockup `screens`, `cursor` clicks and drags). A stat card or a headline
  block can frame that once; it can't stand in for it. With no product to show, animate the idea itself, or let
  big type carry it.
- **Make it alive:** things that arrive one by one, a pointer that clicks, typing, a swipe, beat a still slide.
  Say in the shot list what appears in what order, and what is pressed.

Pace comes from motion and cuts, never from pulling words away early: a line can slam in fast, then it holds long
enough to read (about 0.3 s a word, at least 0.8 s for a short label). If a scene has more to read than its time
allows, cut words or split the scene; don't speed it up. Lines that arrive one after another land about a second
apart, not on every fast beat; quick accents (a glow, a dot, a tick) may hit every beat.

## How it should look

- **Scenes turn into each other.** The outgoing scene's key object (a logo disc, a card, a button, a badge) grows to
  fill the frame and becomes the next scene: `shape-morph`. No plain crossfade between two busy scenes; a wipe or a
  cut is the fallback.
- **What matters sits dead centre,** so the eye never hunts for it. The end card is centred and still: no drift on
  the last shot.
- **Something always moves,** even in a hold (a slow push or drift), and a move never turns back on itself: no zoom
  in then out, no grow then shrink. A hold that drifts still needs something new within its reading time.
- **Fast first, then slow for longer.** Snappy entrances, generous holds. First drafts are nearly always too quick.
- **Words:** short lines, sentence case, a full stop on a statement. For a calm or premium tone, `kinetic-title`
  `style: "blur"` (each word fades up from blurred to sharp). No bounces or scale pops on words.
- **One small payoff** where it lands: a light sweep across the name, a tick stamping on, a glow as the logo settles.
  One, not one per scene. No lens flares, light leaks, heavy drop shadows or glows on everything.
- **A picture or a moving object in most beats,** not only words, above all in a reel: the product, the place, a
  pot sliding in under "20% off all pots". Use the person's uploads, or `photo-push` / `shape-reveal` with tags
  from the catalogue. A film that is words on a plain ground gives a thumb nothing to stop for.

Every name, number, feature and quote on screen comes from the brief or the person's material. Jokes, hooks and
connecting lines are yours to write; claims about the business are not.

In a vertical (9:16) film, keep words meant to be read between 13% and 80% of the height and out of the right 140
px of the lower half: Reels, TikTok and Shorts draw their own name, caption and buttons there.

## Work in this order

1. **Shot list** in a comment at the top of film.html, under the plan: each scene, its words (the brief's own words;
   never invent numbers, names or quotes), the piece that shows it, about how long. Check the total fits the length asked.
2. **Write the whole film in one go**, within your first few steps: `await Film.create({ scheme })`, then the pieces
   chained by their returned times (`a.end`, `b.shown`), never by numbers you added up; `film.ready()` last.
3. **Check:** `{python} {root}/tools/render_motion.py <film folder> --check`. Fix every error it prints, then
   look_at `<film folder>/out/sheet.png` and fix what looks wrong (overlaps, text off the frame, empty frames). Check again.
   A warning is a fault until a still at that moment (`--stills T`) shows it isn't: look before you explain one away.
   `empty:` means nothing to read or see change; a still mock-up (a phone, a box) that doesn't change counts as empty.
   `still:` means nothing new appeared for longer than its words take to read (shortest in stings and vertical clips).
   `length:` means the film is not the length the person asked for: cut or add scenes until it is, don't explain it.
   `pictures:` names what each photo shows: one that isn't about this film's subject (a wedding in a plant shop's
   reel) goes, even if the reply would have to say less.
   Fix it with something new: the next step on the phone, a picture, the next line, or a cut. A slow drift, zoom or
   wobble added to quiet it doesn't count and won't.
   `hook:` means the opening is slow (nothing moving at once, or nothing to read by 2.5 s); `platform:` means words
   sit where a phone app draws its own buttons. Also look at a still in the middle of each change between scenes
   (`--stills` at the moment one leaves and the next arrives): two busy layouts crossfading make a muddy double
   picture; let the old one leave before the new one arrives, or pass through the background.
4. **Render:** `{python} {root}/tools/render_motion.py <film folder> --out <film folder>/out/film.mp4`. It renders
   with motion blur; `Film.create({ shutter: 0 })` for a film of small UI text that must stay crisp. A render takes
   a few minutes (roughly 4 to 10 s per second of film); let it finish, don't wrap it in `timeout`. Only one runs at a
   time on a computer (another waits), the old film.mp4 stays until the new one is complete, and a stuck render
   stops itself with a message.
5. **Reply** with the film's length, its scenes, and anything you guessed, plus a one or two sentence caption they
   could post with it (specific, in the film's tone, no "excited to share"). Hand over `out/film.mp4`. The render
   also writes `out/film.jpg`, the thumbnail: the middle of the end hold, or `film.poster = <seconds>` for a
   stronger settled frame (words fully in, not mid-change).

Look at a film only through the renderer (`--check`'s sheet, `--stills 1.2,4.5`), never by opening film.html from
disk (a `file://` page can't load the modules: expected, not a bug). If the renderer fails, say how; never kill
browsers or other processes. When the check is clean and the MP4 is rendered, stop: don't polish past the brief.

3D: `glass-ball`, `block-build`, `chrome-voxels`, `model-spin` (their own .glb model), `terrain-flyover`, `jellyfish`,
`orbit-cards` and `particle-morph` are real 3D scenes (see "3D pieces" in making-a-film.md): one or two per film,
each held 5 to 8 s, cut to or joined by `noise-dissolve`. Never write your own three.js loop: use `stage3d`.
`physics-drop` drops a word's letters (or balls and blocks) by real physics, with impact sounds. A model nobody has: `python {root}/tools/blender.py run job.py --out DIR` builds it from a bpy script (look at `DIR/look.png` before using `DIR/model.glb`).

Sound effects: `film.sound("id", at)` (see the sound skill or `{root}/library/sounds/SOUNDS.md`). A colour look:
`Film.create({ ..., grade: "<id>" })` from `{root}/library/grades/GRADES.md`.

Music: `await film.music("<id>", { drop: <the big moment> })` with a bed from `{root}/library/music/MUSIC.md` chosen by
mood, or a section's start (`{ section, on }`) for a bed with no drop. The film's cuts and hits then move onto the
beat by themselves; use `film.bar(n)` / `film.beat(n)` for anything that should land exactly on one, and
`{ free: true }` on a sound that shouldn't follow the music. Fix the `beat:` notes `--check` prints.
Drums: `film.hits({ kind: "kick", from, to, every: 0.5 })` lists the music's hits in film time. Put impacts and slams on kicks, swaps and flash cuts on snares, and keep small movements as busy as the hats are; not on every hit (leave time to see). To put one move on a drum near a time, `film.hitNear(t, { kind: "snare" })` gives `{ at, kind, exact }`: with no snare near it uses the nearest other drum or the beat and the check says so; never claim a move is on a snare unless `exact`.
To learn from a reference video: `{python} {root}/tools/analyse_ref.py <video>` and read its Motion.md.
