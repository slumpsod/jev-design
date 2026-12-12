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

## The one rule

Everything that moves goes on the film's timeline (`film.tl.to`, `film.tl.fn`). Never CSS transitions or
animations, setTimeout/setInterval/requestAnimationFrame, Math.random() while drawing, or a playing `<video>`.

## Work in this order

1. **Shot list** in a comment at the top of film.html: each scene, its words (the brief's own words; never invent
   numbers, names or quotes), the piece that shows it, about how long. Check the total fits the length asked.
2. **Write the whole film in one go**, within your first few steps: `await Film.create({ scheme })`, then the pieces
   chained by their returned times (`a.end`, `b.shown`), never by numbers you added up; `film.ready()` last.
3. **Check:** `{python} {root}/tools/render_motion.py <film folder> --check`. Fix every error it prints, then
   look_at `<film folder>/out/sheet.png` and fix what looks wrong (overlaps, text off the frame, empty frames). Check again.
   A warning is a fault until a still at that moment (`--stills T`) shows it isn't: look before you explain one away.
   `empty:` means nothing to read or see change; a still mock-up (a phone, a box) that doesn't change counts as empty.
   `still:` means nothing new appeared for longer than its words take to read (shortest in stings and vertical clips).
   Fix it with something new: the next step on the phone, a picture, the next line, or a cut. A slow drift, zoom or
   wobble added to quiet it doesn't count and won't.
4. **Render:** `{python} {root}/tools/render_motion.py <film folder> --out <film folder>/out/film.mp4`. It renders
   with motion blur; `Film.create({ shutter: 0 })` for a film of small UI text that must stay crisp. A render takes
   a few minutes (roughly 4 to 10 s per second of film); let it finish, don't wrap it in `timeout`. Only one runs at a
   time on a computer (another waits), the old film.mp4 stays until the new one is complete, and a stuck render
   stops itself with a message.
5. **Reply** with the film's length, its scenes, and anything you guessed. Hand over `out/film.mp4`.

Look at a film only through the renderer (`--check`'s sheet, `--stills 1.2,4.5`), never by opening film.html from
disk (a `file://` page can't load the modules: expected, not a bug). If the renderer fails, say how; never kill
browsers or other processes. When the check is clean and the MP4 is rendered, stop: don't polish past the brief.

3D: `glass-ball`, `block-build`, `chrome-voxels`, `model-spin` (their own .glb model), `terrain-flyover`, `jellyfish`,
`orbit-cards` and `particle-morph` are real 3D scenes (see "3D pieces" in making-a-film.md): one or two per film,
each held 5 to 8 s, cut to or joined by `noise-dissolve`. Never write your own three.js loop: use `stage3d`.

Sound effects: `film.sound("id", at)` (see the sound skill or `{root}/library/sounds/SOUNDS.md`). A colour look:
`Film.create({ ..., grade: "<id>" })` from `{root}/library/grades/GRADES.md`.

Music: `await film.music("<id>", { drop: <the big moment> })` with a bed from `{root}/library/music/MUSIC.md` chosen by
mood, or a section's start (`{ section, on }`) for a bed with no drop. The film's cuts and hits then move onto the
beat by themselves; use `film.bar(n)` / `film.beat(n)` for anything that should land exactly on one, and
`{ free: true }` on a sound that shouldn't follow the music. Fix the `beat:` notes `--check` prints.
To learn from a reference video: `{python} {root}/tools/analyse_ref.py <video>` and read its Motion.md.
