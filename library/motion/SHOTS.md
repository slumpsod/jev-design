# Shot recipes

A shot is more than a piece: it is pieces, timing, a camera move and sound put together to do one job. Each card
says what the shot is for, how long it runs (with the hold before and after, so the viewer can read it), how much
energy it has, how to build it from our pieces (`PIECES.md` has every knob), what the settings feel like when you
turn them, and what goes wrong. The card shape is video-shotcraft's (Vincentwei1021/video-shotcraft, Apache-2.0):
the text and the recipes are ours, for our engine.

Times are in seconds. `r` is what the piece before returned (`r.end`, `r.shown`). Plan a film as a run of shots:
vary their energy (one slow shot after two fast ones), and never use the same high-energy shot twice in a film.

---

## Opening

### title-slam
**One line:** the film's first words land on a hit of the music and the frame shakes once.  
**For:** a launch, a teaser, a bold claim. **Energy:** high. **Length:** 2.5-3.5 (0.3 before, 2 to read after).  
**Build:** `await film.music(track, { drop: 0.6 })`, then `kinetic-title` with `style: "rise"`, `size: 170`, at
`film.hits({ kind: "kick", from: 0.3, to: 1.2 })[0].at`. On that moment, `film.tl.to(film.stage, { x: [14*u, 0] },
{ at, dur: 0.25, ease: "outElastic" })` (or `y`). `film.sound("impact-heavy-hard", at)` unless the music hits there.  
**Feel:** a shake under 8 px at 1080p goes unseen; over 20 px reads as a glitch. `stagger` 0.02 snaps, 0.06 rolls.  
**Pitfalls:** the slam needs a still frame before it (at least 0.3 s): a title that slams onto a moving scene is lost.

### write-the-formula
**One line:** a formula writes itself in the middle of an empty frame, then turns into its answer.  
**For:** an explainer's opening question ("how much is 20% of 60?"), a lesson. **Energy:** low. **Length:** 4-8.  
**Build:** `background-field` (`style: "grid"`, `strength: 0.25`), then `equation` with 2-3 `lines` and short
`notes`; `highlight: ["x"]` for the unknown. Put a `"click-tap-soft"` on each step's change.  
**Feel:** `morph` 0.7 is brisk, 1.2 is teacherly; `hold` under 1.2 doesn't leave time to follow the step.  
**Pitfalls:** more than about 20 symbols in a line gets small; split it. Check every step is right.

### logo-on-the-beat
**One line:** the logo arrives with its name on the drop, the camera still.  
**For:** the brand's first appearance, or the end. **Energy:** medium. **Length:** 3-4 (hold 1.5 after).  
**Build:** `logo-sting` with `reveal: "spring"` at the drop (`film.music(track, { drop: r.at })`); the drop's impact
comes from the bed. `sweep: true` for a premium brand.  
**Pitfalls:** don't add a sound under a drop that already hits: two impacts at once read as one mushy one.

---

## Showing the product

### point-and-name
**One line:** a still or a screen holds while thin lines draw out to its parts and name them, one by one.  
**For:** features of a product, parts of a photo or a 3D model. **Energy:** low. **Length:** 4-7 (1 before the first line).  
**Build:** `photo-push` (`push: 0.05`, slow) or `model-spin`, then `line-draw` with 2-4 `lines`, `stagger` 0.6.  
**Feel:** `draw` 0.6 is crisp, 1.2 is calm. Labels need about (letters / 15 + 1.5) s each to be read.  
**Pitfalls:** labels near the frame's edge get cut in 9:16; keep points between 15% and 85%.

### screen-tour
**One line:** a phone or browser scrolls through the real product while a cursor clicks the thing that matters.  
**For:** apps and websites. **Energy:** medium. **Length:** 5-8.  
**Build:** `device-mockup` with their screenshot (`scroll: 0.6`, `hold: 1.2`), then `cursor` with one click on the
button at `r.still`, then `callout` on what the click changed.  
**Pitfalls:** a scroll and a cursor move at the same time split attention: scroll first, then point.

### before-and-after
**One line:** one frame, the old and the new, a divider sweeping across.  
**For:** a redesign, a renovation, a retouch. **Energy:** low-medium. **Length:** 4-6.  
**Build:** `before-after` with two pictures framed the same; a `whoosh-slow-soft` where the divider starts to move.  
**Pitfalls:** pictures that aren't lined up make the sweep look like a cut.

### physics-reveal
**One line:** the product's name falls in as blocks, clatters and settles into the word.  
**For:** a playful brand, a launch, a short name. **Energy:** medium-high. **Length:** 4.5-6.  
**Build:** `physics-drop` with `items: "letters"`, `word`, `material: "wood"` or `"plastic"`; its impacts make
their own sounds. A `kinetic-title` line under it once it has settled (`r.shown`).  
**Feel:** `drop` 0.8 is a quick rattle, 2 a slow cascade. Rubber bounces; wood lands.  
**Pitfalls:** over about 8 letters the blocks get small. Don't put music hits on top of the clatter.

---

## Numbers and data

### count-up-slam
**One line:** one number counts up fast and lands with a hit.  
**For:** a single proof point (users, saving, speed). **Energy:** high. **Length:** 3-4 (hold 1.5 after).  
**Build:** `stat-counter` (`dur: 1.2`, `style: "roll"` for an odometer); on `r.shown`, `film.sound("impact-light-firm")`
and a scale nudge on the number (`scale: [1.06, 1]`, ease `thereAndBack`).  
**Pitfalls:** made-up numbers; a count longer than 2 s feels slow.

### graph-the-change
**One line:** axes draw, the curve draws, a dot rides it and reads out the value at the moment that matters.  
**For:** growth, a rate, a break-even point. **Energy:** low. **Length:** 6-9.  
**Build:** `function-graph` with 1-2 `curves`, `tracer` across the interesting stretch, `points` for the moment.
`area` for "how much in total".  
**Feel:** `draw` 0.8 is lively, 1.6 is careful. A tracer `dur` under 1.5 is too quick to read its numbers.  
**Pitfalls:** use `bar-chart` for a table of numbers; a curve should come from a formula the brief gave you.

### show-the-slope
**One line:** two points on a line, a step across from one and up to the other, each side labelled, then the slope.  
**For:** "the slope is rise over run", "up 2 for every 1 across", a rate of change. **Energy:** low. **Length:** 6-9.  
**Build:** `function-graph` with the line in `curves`, `tangent: null`, and
`riseRun: { from: 1, to: 2, run: "across {dx}", rise: "up {dy}" }`; then an `equation` line "slope = rise / run = 2"
beside it if the film writes it out. Give the graph most of the frame (`box`), so the labels read.  
**Feel:** a step of 1 across reads best; a long step (from 0 to 3) shows the same slope but crowds the labels.  
**Pitfalls:** saying the slope in words while the graph shows nothing: the step is the explanation.

### bars-compare
**One line:** two to six bars grow one after another and one is picked out.  
**For:** before/after, by month, us against them. **Energy:** low-medium. **Length:** 4-6.  
**Build:** `bar-chart` with `highlight` on the winner; a soft tick per bar (`click-tap-soft`, every 0.15 s).  
**Pitfalls:** more than 6 bars; long labels on a vertical chart (use `direction: "horizontal"`).

---

## Transitions

### diamond-cut
**One line:** the frame breaks into pixel diamonds that grow and cover it, and the next scene uncovers the same way.  
**For:** a playful or retro film's chapter change. **Energy:** medium. **Length:** 1.2 out + 1.0 in.  
**Build:** `const t = await pixelFx.build(film, { effect: "diamond", dur: 1.2 }, { at })` (mode `through`, the
default), then build the next scene at `t.mid`, when the frame is covered. The cover is pixels of the accent's ramp:
never cover with the background colour (on a dark scheme it plays as a black screen).  
**Pitfalls:** a premium brand: use `noise-dissolve` or `wipe-transition` instead.

### hidden-cut
**One line:** a panel or a dissolve covers the frame for a moment and the scene behind changes.  
**For:** any change of subject. **Energy:** low-medium. **Length:** 0.8-1.4.  
**Build:** `wipe-transition` (`skew: 12` for a diagonal) or `noise-dissolve`; build the next scene to start at its middle.  
**Feel:** under 0.6 s it reads as a flash; over 1.6 as a pause.  
**Pitfalls:** three of the same transition in a row: change one.

### crt-off
**One line:** the picture collapses to a bright line, then a dot, then dark.  
**For:** a retro ending, "that's all", switching away from an old way of doing things. **Energy:** medium. **Length:** 0.8-1.2.  
**Build:** `pixel-fx` `effect: "crt-off"` over the scene; `tv-static` just before it for an old-TV film.  
**Pitfalls:** only at an end or a hard change of subject.

---

## Rhythm

### hits-montage
**One line:** pictures change on the music's snares, small moves on its kicks.  
**For:** a sizzle reel, a list of things, a fast middle. **Energy:** high. **Length:** 4-8.  
**Build:** `const snares = film.hits({ kind: "snare", from, to, every: 0.45 })`; a `photo-push` (`dur` to the next snare)
starting at each; on `film.hits({ kind: "kick", from, to, every: 0.4 })`, a 2-3% scale nudge on the stage.  
**Feel:** `every` 0.3 is frantic, 0.6 lets each picture register. Hats tell you how busy small moves may be.  
**Pitfalls:** cutting on every hit; one picture a beat for more than 4 s tires the eye. Leave one held shot.

### breath
**One line:** after a run of fast shots, one shot holds still for 2 s with almost no sound.  
**For:** the moment before the point of the film. **Energy:** low (on purpose). **Length:** 1.5-2.5.  
**Build:** a `quote-card` or a `kinetic-title` with `style: "blur"`; duck the music (`gain_db` lower on a section, or a
film whose bed has a break there: `film.music(track, { section: "break", on })`).  
**Pitfalls:** the first sound after the silence should matter (the drop, the logo).

---

## Ending

### lockup-and-call
**One line:** the logo shrinks into a lockup and the call to action arrives under it.  
**For:** every promo's end. **Energy:** low-medium. **Length:** 3-4, then a held last frame.  
**Build:** `logo-sting` (`exit: "shrink"`), then `end-card` with `cta` and `url`; the bed's end hit
(`film.hits({ kind: "end" })[0]`) on the card.  
**Pitfalls:** a URL nobody can type; a call to action that holds for under 2 s.

### confetti-finish
**One line:** a burst of pixel confetti over the last line.  
**For:** a celebration, a milestone, "we did it". **Energy:** medium. **Length:** 2-3.  
**Build:** `kinetic-title`, then `pixel-fx` `effect: "confetti"` at its `shown`; `film.sound("celebration-confetti", r.shown)`.  
**Pitfalls:** business-serious films.
