# Motion pieces

Written by `tools/motion_index.py` from each piece's piece.yaml and piece.js: don't edit by hand.
Every piece: `const r = await NAME.build(film, { knobs }, { at, parent })`. Knobs you leave out keep their defaults. `at` is when it starts (s); r.end is when it is done, r.shown when its text has landed.

## background-field

A full-frame background that keeps gently moving behind everything: soft colour blobs drifting, a fine grid panning, rings breathing out, topographic contour lines, a perspective wire floor, a dot dome, or scattered registration crosses.

**Use for:** Text-only films and scenes, so a hold never looks frozen. Build it first; it runs for the whole film.  
**Avoid:** Strength above 0.5 behind small text; a busy style behind photos (photos cover it anyway).  
**Returns:** { end, el }  
**From the website library:** topographic-contour-field, perspective-wire-grid, dot-dome-ground, crosshair-mark-field

```js
import * as backgroundField from "/motion/pieces/background-field/piece.js";
await backgroundField.build(film, { style: "blobs" });
// knobs (defaults):
{
  style: "blobs",               // blobs: soft colour light drifting | grid: a fine line grid panning | rings: circles breathing out from the centre
                                // contours: topographic lines slowly shifting | wire: a perspective grid floor running towards you
                                // dots: a grid of dots bulging as if on a dome, drifting | crosses: small + marks scattered, drifting
  colours: ["var(--accent)", "var(--surface)", "var(--muted)"],   // blobs' colours
  strength: 0.35,               // 0..1: how strong it is against the background colour (keep text readable: 0.2-0.5)
  speed: 1,                     // 1 = slow and calm; 2 = livelier
  from: 0, to: null,            // s it is shown (to: null = to the end)
  seed: 3,
}
```

## bar-chart

A titled bar chart: bars grow one after another, values count up, one bar picked out in the accent colour. Vertical or horizontal.

**Use for:** Comparing 2 to 6 numbers the brief gave you (before/after, by month, by product).  
**Avoid:** Made-up numbers; more than 6 bars; long category labels on a vertical chart (use direction horizontal).  
**Returns:** { end, shown, el, layer }

```js
import * as barChart from "/motion/pieces/bar-chart/piece.js";
await barChart.build(film, { title: "Cups a day", data: [{ label: "Mon", value: 120 }, { label: "Sat", value: 340 }], highlight: "Sat" }, { at: 1 });
// knobs (defaults):
{
  title: "Visitors who stay past the first screen",   // "" for none
  data: [{ label: "Before", value: 38 }, { label: "After", value: 71 }],
  suffix: "%", prefix: "", decimals: 0,
  highlight: "After",           // the label of the bar in the accent colour ("" for none: all bars ink-coloured)
  max: null,                    // what the full height means (null = the biggest value)
  direction: "vertical",        // vertical | horizontal
  place: "center",
  hold: "auto",
}
```

## before-after

Two pictures in one frame and a divider with a round grip sweeping across, uncovering the "after"; labels in the corners.

**Use for:** A redesign (old site, new site), a renovation, a retouch, a product's old and new version.  
**Avoid:** Two pictures that aren't lined up (same framing, same size), or the default greyed "before" in a client film when they gave you a real one.  
**Returns:** { end, shown, el }  
**From the website library:** clip-split-compare-slider

```js
import * as beforeAfter from "/motion/pieces/before-after/piece.js";
await beforeAfter.build(film, { before: "/film/assets/old-site.png", after: "/film/assets/new-site.png" }, { at: 1 });
// knobs (defaults):
{
  before: "",                   // a picture path; "" = the after picture, greyed and flattened
  after: "",                    // a picture path; "" picks a photo from the catalogue by tags (placeholder only)
  tags: ["interior"],
  labels: ["Before", "After"],  // ["", ""] for none
  stops: [0.5, 1],              // where the divider stops in turn (share of the frame showing "after", from the left)
  each: 1.2,                    // s it rests at each stop
  move: 1.1,                    // s each move takes
  frame: "full",                // full | inset (framed with margins and rounded corners)
  fit: "cover",                 // cover | contain (screenshots you need whole)
  handle: true,                 // the round grip on the divider
  fadeOut: 0.5,
  seed: 2,
}
```

## block-build

Rough stone blocks fly in and set themselves into a dome with a tunnel, a ring, a tower or a wall, lit from inside, on rocky ground under a soft sky, while the camera swings slowly round it.

**Use for:** Building, making, foundations, a brand that 'builds': an opener or a chapter card, with a short title over it.  
**Avoid:** Back to back with another 3D piece (each takes a few seconds to assemble); a long caption covering the build.  
**Returns:** { end, shown, el }  
**From the website library:** block-assembly, noise-terrain-horizon

```js
import * as blockBuild from "/motion/pieces/block-build/piece.js";
await blockBuild.build(film, { shape: "ring", title: "Built to last" }, { at: 0 });
// knobs (defaults):
{
  shape: "dome",                // dome | ring | tower | wall
  colour: "#5d616b",            // the blocks
  glow: "#e9f3ff",              // the light inside
  frost: 0.22,                  // 0..1 pale dust on the blocks' tops
  ground: true,                 // rocky ground and a sky; false: a flat background colour
  palette: "dusk",              // the ground and sky: dusk | snow | desert | night
  background: "#ffb9a6",        // the sky colour when ground is false
  dur: 7,                       // s on screen
  swing: 24,                    // deg the camera travels round it
  kicker: "", title: "", line: "", place: "bottom-left",
  fadeIn: 0.3, fadeOut: 0.4,
  seed: 3,
}
```

## bullet-list

A heading, then points arriving one at a time, each held long enough to read before the next; earlier ones dim.

**Use for:** Features, steps, what's included: 2 to 5 short points.  
**Avoid:** More than 5 points or points longer than about 7 words (split into two scenes).  
**Returns:** { end, shown, el, layer }

```js
import * as bulletList from "/motion/pieces/bullet-list/piece.js";
await bulletList.build(film, { heading: "What you get", items: ["Titles", "Stings", "Explainers"] }, { at: 1 });
// knobs (defaults):
{
  heading: "Why it works",      // "" for none
  items: ["One idea per scene", "Text held long enough to read", "Motion that leads the eye"],
  marker: "dot",                // dot | number | dash | check
  place: "left",
  dim: true,                    // earlier points fade to the muted colour as the next arrives
  pace: "auto",                 // s between points ("auto" = time to read each)
  hold: "auto",                 // s after the last point before it leaves ("auto"; null keeps it)
}
```

## callout

Points at a spot in the frame: a dot lands and pulses, a line draws out, a label slides out at its end.

**Use for:** Over a photo-push or device-mockup, naming a part of the picture. One build per spot; stagger them by about 0.8 s.  
**Avoid:** Pointing at a spot you haven't looked at (check a still: the dot must sit on the thing); more than 3 at once.  
**Returns:** { end, shown, el }

```js
import * as callout from "/motion/pieces/callout/piece.js";
await callout.build(film, { x: 62, y: 40, label: "Roasted on site", side: "right" }, { at: p.shown + 0.5 });
// knobs (defaults):
{
  x: 50, y: 50,                 // the spot, in % of the frame
  label: "Hand-roasted",
  side: "right",                // which way the line goes: right | left | up | down
  length: 220,                  // line length in px at 1080p
  plate: true,                  // the label on a plate (for photos); false = bare text
  hold: "auto",                 // s shown ("auto" = time to read; null keeps it)
}
```

## captions

Words appearing as they would be spoken, a few at a time, the current word picked out: the social-video caption style.

**Use for:** Social clips meant to be watched without sound; a voice-over's words.  
**Avoid:** Using it as the only way a long message is said (people skim captions); more than 6 words a screen.  
**Returns:** { end, shown, el, layer }

```js
import * as captions from "/motion/pieces/captions/piece.js";
const c = await captions.build(film, { text: "We roast in small batches, slowly, by hand." }, { at: 1 });
// knobs (defaults):
{
  text: "Every frame of this film was drawn from time alone, so it renders the same on any machine.",
  wps: 2.6,                     // words per second (2.3-3 is natural speech)
  perScreen: 4,                 // words on screen at once (3-6)
  place: "bottom",              // bottom | center | top
  size: 64,                     // px at 1080p
  style: "pop",                 // pop: the whole screen shows, the word being said scales up in the accent colour | plain: words appear one by one
  plate: true,                  // a dark plate behind (for photos and footage)
}
```

## card-deck

Two to four cards in a row (a picture, a small dated or numbered line, a title) lifting into place one after another, tipped back in 3D as they come; then they drop away.

**Use for:** Services, products, chapters, seasons, case studies: a few parallel things with a picture each.  
**Avoid:** More than 4 cards (too small to read) or titles over about 5 words; on a vertical film use 2 cards or smaller width.  
**Returns:** { end, shown, el }  
**From the website library:** dated-media-card-deck, perspective-lift-appear

```js
import * as cardDeck from "/motion/pieces/card-deck/piece.js";
await cardDeck.build(film, { cards: [{ kicker: "Spring", title: "Ethiopia Guji" }, { kicker: "Summer", title: "Kenya Nyeri" }] }, { at: 1 });
// knobs (defaults):
{
  heading: "",                  // a line above the row ("" for none)
  cards: [{ kicker: "01 · Brand", title: "A name people repeat" }, { kicker: "02 · Web", title: "A site that sells" },
          { kicker: "03 · Film", title: "A story in 30 seconds" }],   // each { kicker, title, src } (src: a picture path)
  tags: ["interior"],           // catalogue photos for cards without src (placeholder only)
  ratio: 0.75,                  // picture height / width
  width: 470,                   // card width in px at 1080p
  place: "center",
  stagger: 0.18,
  hold: "auto",
  seed: 4,
}
```

## card-ring

Pictures standing on a ring in 3D that unfolds out of a spin, turns slowly (the far cards darker) and lifts away; an optional headline over it.

**Use for:** A body of work, a range of products, a team's faces: many pictures at once where no single one matters.  
**Avoid:** Pictures people must study (they turn away); fewer than 8 cards (the ring looks empty); a long title.  
**Returns:** { end, shown, el }  
**From the website library:** css-3d-card-ring

```js
import * as cardRing from "/motion/pieces/card-ring/piece.js";
await cardRing.build(film, { tags: ["architecture"], n: 12, title: "Selected work" }, { at: 1, dur: 6 });
// knobs (defaults):
{
  srcs: [],                     // picture paths; [] picks from the photo catalogue by tags (placeholder only)
  tags: ["architecture"],
  n: 12,                        // cards on the ring (8-20)
  card: [300, 400],             // card size in px at 1080p
  radius: "auto",               // px at 1080p ("auto" = just enough for the cards to stand side by side)
  tilt: -10,                    // deg the ring leans towards us (negative = seen from a little above)
  turn: 0.25,                   // turns of the ring over its time on screen
  title: "",                    // a headline over the ring ("" for none)
  dur: 6,                       // s on screen
  y: 54,                        // the ring's centre, % of the frame height
  seed: 3,
}
```

## chrome-voxels

A short word or a small pixel drawing built as a sculpture of polished chrome (or clay, or iridescent) bars, each run of cells one rounded bar, turning slowly in a studio's reflections.

**Use for:** A playful, techy or retro brand moment: a short word (OPEN, NEW, a 3-5 letter name) or a pixel icon, on a bold colour.  
**Avoid:** Words over ~6 letters (the pixels get too fine); calm, serious films.  
**Returns:** { end, shown, el }  
**From the website library:** voxel-chrome-sculpture, shared-chrome-env-material

```js
import * as chromeVoxels from "/motion/pieces/chrome-voxels/piece.js";
await chromeVoxels.build(film, { word: "OPEN", material: "chrome", title: "Now open" }, { at: 0 });
// knobs (defaults):
{
  word: "",                     // a short word (up to ~6 letters) drawn in pixels; "" uses the drawing
  rows: [],                     // or your own pixel drawing: rows of text, a digit 0-9 = a cell on that layer (3 = middle,
                                // higher stands forward), the same digits side by side join into one bar, "." = empty
  drawing: "key",               // when no word or rows: snail | umbrella | key | cup
  material: "chrome",           // chrome | clay | iridescent
  background: "var(--accent)",
  bands: ["#ff8a5c", "#ffd9c9", "#7a0d02"],   // the reflection's colours (chrome): bright, pale, dark
  dur: 6,                       // s on screen
  height: 4.4,                  // world units: how big it stands
  kicker: "", title: "", line: "", place: "bottom-left",
  fadeIn: 0.3, fadeOut: 0.4,
  seed: 1,
}
```

## cursor

A pointer that uses the screen: it glides in on an eased arc, hovers, clicks (a dip and a ripple, with a soft click) and drags things (they lift with a shadow, follow and settle). Returns when each action happens.

**Use for:** Over a device-mockup browser, a recreated UI or cards: so the viewer sees the press before the change. Time the change (a panel opening, a row ticking) to r.acts[i]. Use style "dot" for a touch on a phone.  
**Avoid:** Clicking on nothing (aim at the element: pass it as to); a pointer wandering with no action; more than about 4 steps in one shot; placing the target after building the cursor (it is measured when built).  
**Returns:** { end, shown, acts, el }: acts = the time of each step's action (the click, the drop, the hover), in order.

```js
import * as cursor from "/motion/pieces/cursor/piece.js";
const c = await cursor.build(film, { steps: [{ to: btn, do: "click" }, { to: [70, 40], do: "hover" }] }, { at: 2 });
// knobs (defaults):
{
  steps: [{ to: [50, 50], do: "click" }],   // in order. to: [x%, y%] of the frame, or an element (its middle) on screen
                                            // do: click | hover | drag (drag also needs drop: [x%, y%] or an element,
                                            // and moves `to`'s element, or `grab`, with it) ; wait: s to pause after
  from: [108, 104],             // where it comes in from, in % (off the frame: bottom right)
  style: "arrow",               // arrow | hand | dot (a touch: a soft dot, for a phone)
  size: 1,                      // 1 = a desktop pointer at 1080p
  speed: 1,                     // >1 moves faster
  sound: true,                  // a soft click on each click, a pop when a drag is dropped
  leave: true,                  // it glides back off the frame after the last step
}
```

## device-mockup

A phone or browser window rises into frame and its screen scrolls through a tall screenshot of a page, or steps through app screens drawn from a list (rows, a tap, a button, a confirmation).

**Use for:** Showing a website (src: a full-page screenshot of a built site) or acting out an app's steps in an explainer (screens: one entry per step; time the lines beside it to r.screens[i].shown).  
**Avoid:** A short screenshot (it can't scroll); text in a screenshot you need people to read (it is small: say it with a title instead); a phone with nothing new on it for long (step the screens instead).  
**Returns:** { end, shown, still, el, device, screens }: still = when the page stops scrolling (with hold > 0): start callouts after it; screens = [{ shown, tap }] per screen.

```js
import * as deviceMockup from "/motion/pieces/device-mockup/piece.js";
await deviceMockup.build(film, { device: "browser", src: "/film/assets/site-full.png", url: "halden.coffee" }, { at: 2, dur: 6 });
// knobs (defaults):
{
  device: "phone",              // phone | browser
  src: "",                      // a tall screenshot (full page); "" draws a placeholder page in the scheme's colours
  url: "jev.design",            // the browser's address bar ("" for none)
  dur: 6,                       // s on screen
  scroll: 0.7,                  // how far it scrolls: 0 = stays at the top, 1 = all the way to the bottom
  place: "center",              // center | left | right: where the device stands
  tilt: 0,                      // deg of rotation for a dynamic angle (e.g. -6)
  size: 1,                      // scale of the device (0.7 suits a vertical 9:16 film, where 1 nearly fills the height)
  hold: 0,                      // s at the end where the page stops scrolling (point callouts at it then: r.still)
  screens: [],                  // app screens to step through instead of src: { title, rows: ["Latte"] or [["Latte",
                                // "£3.40"]], pick: row index that gets tapped, button: "Pay £3.40" } or { done: "Ready at 7:45" }
                                // (a confirmation); they are illustrative screens, not the client's real app
  fadeOut: 0.5,
}
```

## end-card

The last frame. A coloured card wipes up in a circle, the mark spins in, the call to action rises word by word, the address draws its underline. It stays to the end.

**Use for:** The last 3 to 4 seconds of every film that asks people to do something.  
**Avoid:** Putting anything after it; a call to action longer than about 5 words.  
**Returns:** { end, shown, el, layer }: leave about 2 s after shown (film.ready adds 1.5 s).

```js
import * as endCard from "/motion/pieces/end-card/piece.js";
await endCard.build(film, { cta: "Start a project", url: "halden.coffee" }, { at: 12 });
// knobs (defaults):
{
  cta: "Let's make something",
  url: "jev.design",            // "" for none
  mark: "",                     // a marks() tag or id, or a picture path ("" for none)
  place: "center",
  background: "var(--accent)",  // the card's colour ("" keeps the scene behind)
  ink: "var(--on-accent)",      // its text colour
}
```

## equation

A line of maths written in (each symbol's outline drawn, then filled), then changed into the next line step by step: the symbols the lines share slide to their new places while the rest fade out and in, a short note under each step. Powers, indices, fractions, roots and Greek letters from a small markup.

**Use for:** Explainers and lessons: solving an equation, simplifying, a formula built up term by term, a rule of thumb as a formula (price x 1.2 = total). One idea, 2 to 5 steps.  
**Avoid:** More than 5 steps or about 20 symbols in a line (split it); maths the brief didn't give you (check every step is right); notes longer than a few words.  
**Returns:** { end, shown, el, steps }  
**From the website library:** Manim's Write and TransformMatchingTex (ManimCommunity/manim, MIT)

```js
import * as equation from "/motion/pieces/equation/piece.js";
await equation.build(film, { lines: ["x^2 + 2x = 3", "x^2 + 2x - 3 = 0", "(x + 3)(x - 1) = 0"] }, { at: 1 });
// knobs (defaults):
{
  lines: ["x^2 + 2x = 3", "x^2 + 2x - 3 = 0", "(x + 3)(x - 1) = 0"],   // each a step: a string, or { eq, note }
  notes: [],                    // a note under each step ("subtract 3", ...), same order as lines ("" for none)
  highlight: [],                // symbols in the accent colour on every line, e.g. ["x"]
  size: 140,                    // px at 1080p, the main symbols
  colour: "var(--ink)",
  accent: "var(--accent)",
  write: true,                  // the first line drawn in (outline, then fill); false: it fades up
  hold: 1.6,                    // s each line stays before it changes (and the last one before it goes)
  morph: 1.0,                   // s each change takes
  place: "center",              // center | top | bottom
  exit: true,                   // fade out after the last hold (false: it stays)
}
```

## film-texture

A finish over the whole film: grain that changes every frame, optional scanlines, a soft vignette and a faint flicker.

**Use for:** To make clean digital frames feel printed, filmic or like a screen. Build it last (it sits on top); it runs to the end.  
**Avoid:** Grain above about 0.15 or scanlines behind small text; using it on a crisp corporate or UI-demo film.  
**Returns:** { end, el }  
**From the website library:** generated-grain-tile, crt-glass-overlay

```js
import * as filmTexture from "/motion/pieces/film-texture/piece.js";
await filmTexture.build(film, { grain: 0.1, vignette: 0.35 });
// knobs (defaults):
{
  grain: 0.08,                  // 0..0.25: how visible the grain is (0 = none)
  scanlines: 0,                 // 0..0.4: horizontal lines, a screen feel (0 = none)
  vignette: 0.3,                // 0..0.7: corners darkened (0 = none)
  flicker: 0,                   // 0..0.08: brightness wobble frame to frame (an old projector)
  from: 0, to: null,            // s it is shown (to: null = to the end)
  seed: 13,
}
```

## function-graph

A graph built up in order: axes draw themselves with ticks and numbers, each curve is drawn along its length, then the area under a stretch fills in, a tangent grows at a point, marked points pop in, and a dot rides a curve with its x and y read out.

**Use for:** Explainers and lessons about how one thing changes with another: growth, a curve's shape, a break-even point, a rate of change; 1 to 3 curves from formulas the brief gave you.  
**Avoid:** Data from a table (use bar-chart); more than 3 curves; formulas you made up; a box narrower than half the frame (ticks crowd).  
**Returns:** { end, shown, el }  
**From the website library:** Manim's Axes, plot with Create, ValueTracker, get_area and tangent lines (ManimCommunity/manim, MIT)

```js
import * as functionGraph from "/motion/pieces/function-graph/piece.js";
await functionGraph.build(film, { curves: [{ fn: "x^2 - 1", label: "y = x² − 1" }], tracer: { from: -2, to: 2 } }, { at: 1 });
// knobs (defaults):
{
  x: [-3, 3],                   // the x range shown
  y: [-2, 6],                   // the y range shown
  step: null,                   // [x, y] between tick marks (null: about 6 a side)
  grid: true,                   // faint grid lines at the ticks
  labels: ["x", "y"],           // the axes' names ("" for none)
  curves: [{ fn: "x^2 - 1", colour: "var(--accent)", label: "y = x² − 1" }],
  tracer: { curve: 0, from: -2, to: 2, dur: 2.5, readout: true, decimals: 1 },   // a dot riding a curve (null for none)
  area: null,                   // { curve: 0, from: -1, to: 1, label: "" }: the area under a stretch fills in
  tangent: { curve: 0, at: 1.5, length: 2.5 },   // a tangent at x = at: a tangent line grows at x = at, its slope beside it
  points: [],                   // [{ x, y, label }]: marked points that pop in after the curves
  riseRun: null,                // { curve: 0, from: 0, to: 1, run: "run = {dx}", rise: "rise = {dy}",
                                //   slope: "slope = {dy} / {dx} = {m}" }: the slope as a step between the points at
                                //   x = from and x = to: across (the run), then up (the rise), each side labelled
                                //   ({dx} {dy} {m} are filled in; "" leaves a label out; "across {dx}" / "up {dy}" read plainer)
  title: "",
  box: [14, 12, 72, 76],        // the graph's box in % of the frame [left, top, width, height]
  colour: "var(--ink)",
  draw: 1.2,                    // s each curve takes to draw
  hold: 2.5,                    // s it stays after the last move (null keeps it)
}
```

## glass-ball

A 3D sphere of bevelled glass tiles flies together in front of a word, the word bending and splitting into colour through every tile; mid-way a hand sweeps past and knocks tiles loose, and they float home.

**Use for:** A striking opener or brand moment: the brand's name or one word behind the glass, on a bold colour.  
**Avoid:** Long words or sentences behind it (one short word); busy photo backgrounds (it needs a flat colour to bend).  
**Returns:** { end, shown, el }  
**From the website library:** glass-tile-ball

```js
import * as glassBall from "/motion/pieces/glass-ball/piece.js";
await glassBall.build(film, { word: "Halden", title: "Slow coffee, done properly." }, { at: 0 });
// knobs (defaults):
{
  word: "Jev",                  // the word behind the glass, bent by it ("" for none; \n for two lines)
  wordColour: "var(--ink)",
  background: "var(--accent)",
  tint: "#ffffff",              // the glass's tint
  dur: 6,                       // s on screen
  knock: true,                  // a hand sweeps across mid-way and knocks tiles loose
  turn: 8,                      // deg a second the ball turns
  kicker: "", title: "", line: "",   // words over the scene ("" for none)
  place: "bottom-left",         // where the words go: bottom-left | bottom | center | top-left
  fadeIn: 0, fadeOut: 0.4,      // s
  seed: 5,
}
```

## glitch

The frame tears for a moment and heals: it jolts, splits into red and cyan, torn coloured bands flash across, then it is clean. Returns cover for a hard cut inside it.

**Use for:** A cut between two scenes in a tech, music, gaming or street-style film; a hit on a single beat.  
**Avoid:** More than one or two in a film; calm, premium or food brands; running it over text people are still reading.  
**Returns:** { cover, end, el }: cut the old scene off and the new one on at cover.  
**From the website library:** one-shot-glitch-pass

```js
import * as glitch from "/motion/pieces/glitch/piece.js";
const g = await glitch.build(film, {}, { at: 4 });  film.show(sceneA, 0, g.cover); film.show(sceneB, g.cover);
// knobs (defaults):
{
  dur: 0.6,                     // s the tear lasts
  strength: 1,                  // 0.5 = a flicker, 1 = a tear, 1.5 = violent
  bands: 7,                     // torn bands flashing across
  colours: ["var(--accent)", "#00e5ff", "#ff2a6d"],   // the bands
  target: null,                 // an element to tear (null = the whole frame)
  seed: 9,
}
```

## highlight-sweep

A sentence lands, then one phrase in it gets a marker swept behind it, an underline, or a hand-drawn loop round it.

**Use for:** The key line of an explainer; pointing at the word that matters.  
**Avoid:** Highlighting more than one phrase; a phrase that wraps over two lines (keep it short).  
**Returns:** { end, shown, el, layer }

```js
import * as highlightSweep from "/motion/pieces/highlight-sweep/piece.js";
await highlightSweep.build(film, { text: "Most sites lose people in the first five seconds", mark: "first five seconds" }, { at: 1 });
// knobs (defaults):
{
  text: "Good motion shows people where to look",
  mark: "where to look",        // the phrase to highlight (must be in text)
  style: "marker",              // marker: a block of accent colour behind | underline | circle: a hand-drawn loop
  size: 96,                     // px at 1080p
  place: "center",
  hold: "auto",                 // s after the highlight ("auto" = time to read; null keeps it)
}
```

## jellyfish

One to three soft jellyfish drift in a deep tank, bells pulsing, ruffled arms and long threads trailing a beat behind; a calm, living backdrop for a line or two.

**Use for:** Calm, dreamy, wellness, ocean or 'breathe' moments; an ambient opener or a pause between busier scenes.  
**Avoid:** Corporate or data films; text in the middle of the frame (the main jellyfish sits there: use bottom-left).  
**Returns:** { end, shown, el }  
**From the website library:** drifting-jellyfish

```js
import * as jellyfish from "/motion/pieces/jellyfish/piece.js";
await jellyfish.build(film, { count: 3, title: "Breathe out" }, { at: 0 });
// knobs (defaults):
{
  count: 3,                     // 1 to 3
  colour: "#ff7ac6", core: "#ff4d5e", rim: "#fff2fb", deep: "#7a5cff",   // the bell, its centre, its edge, the inside
  water: "#0b1f8f",             // the tank
  beat: 0.42,                   // strokes a second
  dur: 7,                       // s on screen
  kicker: "", title: "", line: "", place: "bottom-left",
  fadeIn: 0.6, fadeOut: 0.6,
  seed: 3,
}
```

## kinetic-title

A kicker, a big headline and an optional sub line, revealed in sequence (lines rising from behind a mask, letters dropping in, or words sliding) and taken off again.

**Use for:** Opening titles, chapter cards, the one sentence a scene is about.  
**Avoid:** More than about 8 words in the headline; two titles on screen at once (wait for one's `end`).  
**Returns:** { end, shown, el, layer }: shown = the headline has landed; end = it has left (or landed, with hold: null).

```js
import * as kineticTitle from "/motion/pieces/kinetic-title/piece.js";
const t = await kineticTitle.build(film, { headline: "Make it move", kicker: "Studio reel 2026" }, { at: 0.4 });
// knobs (defaults):
{
  kicker: "Studio reel",        // small line above ("" for none)
  headline: "Make it move",
  sub: "",                      // smaller line below ("" for none)
  place: "center",              // center | left | bottom-left | top-left | ...
  style: "rise",                // rise: lines rise from behind a mask | blur: each word fades up from blurred to sharp with a
                                // small rise (the calm, premium one) | chars: letters drop in with a blur | slide: words slide in from the left
  size: 150,                    // headline size in px at 1080p
  stagger: 0.035,               // s between letters/words/lines
  dur: 0.8,                     // s each piece of the reveal takes
  hold: "auto",                 // s fully shown before it leaves: "auto" = time to read all its words; null keeps it on screen
  exit: "rise",                 // rise | fade | none
  accent: "kicker",             // which part takes the accent colour: kicker | headline | none
  drift: 0.04,                  // how much it slowly grows while on screen (0 = none): keeps a hold alive
}
```

## led-sign

Text drawn as a panel of glowing round diodes (the unlit ones faintly visible), running across the frame or lighting up column by column and holding.

**Use for:** Venues, events, transit, retro or night-time brands; a "now showing" line; texture between scenes.  
**Avoid:** Long messages in static mode (keep it under about 16 letters: they are shown in capitals); letters outside A-Z, 0-9 and common punctuation (they show as ?).  
**Returns:** { end, shown, el }  
**From the website library:** diode-matrix-marquee

```js
import * as ledSign from "/motion/pieces/led-sign/piece.js";
await ledSign.build(film, { text: "NOW ROASTING · ETHIOPIA GUJI · ", mode: "scroll", dur: 5 }, { at: 1 });
// knobs (defaults):
{
  text: "NOW SHOWING · A SMALL PROJECT · ",
  mode: "scroll",               // scroll: runs right to left | static: lights up, holds, goes dark
  pitch: 22,                    // px per diode at 1080p (letters are 7 diodes tall: 22 makes them about 150 px)
  y: 50,                        // the panel's centre, % of the frame height
  width: 100,                   // % of the frame width the panel spans (static mode fits the text inside it)
  ink: "var(--accent)",         // lit diodes
  ground: "#0b0b0b",            // the panel ("" for none: diodes straight on the scene)
  unlit: 0.12,                  // how visible unlit diodes are, 0..1
  glow: 0.6,
  speed: 30,                    // diode columns a second (scroll mode; a letter is 6 columns)
  dur: "auto",                  // s on screen. "auto": scroll = until the whole text has run across; static = light up, time to read, go dark
  shape: "round",               // round | square
  radius: 16,                   // panel corner radius, px at 1080p
}
```

## line-draw

Hairline connectors draw themselves across the frame from one point to another (straight, an elbow or a soft arc), a small ring landing at the end and a label arriving beside it, one after another.

**Use for:** Pointing out parts of a product, a photo or a 3D scene (over model-spin, photo-push, a screenshot); joining a word to a picture; a simple diagram.  
**Avoid:** More than 4 lines at once; labels near the frame's edge (keep points between 15% and 85%).  
**Returns:** { end, shown, el }  
**From the website library:** svg-line-draw-arrow-labels, geometry-readout-callouts

```js
import * as lineDraw from "/motion/pieces/line-draw/piece.js";
await lineDraw.build(film, { lines: [{ from: [30, 60], to: [62, 30], label: "Hand-roasted" }] }, { at: 2 });
// knobs (defaults):
{
  lines: [                      // from / to in % of the frame [x, y]; label at the end, note at the start ("" for none)
    { from: [22, 70], to: [46, 34], label: "Hand-roasted", note: "" },
    { from: [78, 72], to: [56, 46], label: "Single origin", note: "" },
  ],
  shape: "elbow",               // elbow | arc | straight
  colour: "var(--ink)",
  width: 2,                     // px at 1080p
  ring: true,                   // a small ring where it lands
  draw: 0.9,                    // s each line takes to draw
  stagger: 0.5,                 // s between lines
  hold: 2.5,                    // s they stay once all have landed (null keeps them)
}
```

## logo-sting

A mark springs in through a round reveal and the name arrives: sliding out from behind it (spring), decoding out of random letters (decode), dropping in letter by letter from a blur (letters) or opening from a hairline (split); the mark beside the name, above it (stacked), or the name alone and big (name). A light sweeps across; then it shrinks away or stays.

**Use for:** The first 3 seconds of a film, a brand moment, the end of an intro, a sting. Pick reveal by the brand's mood (decode: tech; letters: calm, premium; split: bold) and vary layout: the mark-beside-the-name default is what every sting looks like.  
**Avoid:** A long tagline (keep it under 5 words); a mark that is a real company's logo unless it is the client's own file.  
**Returns:** { end, shown, el, layer }

```js
import * as logoSting from "/motion/pieces/logo-sting/piece.js";
const s = await logoSting.build(film, { name: "Halden", mark: "monogram" }, { at: 0.2 });
// knobs (defaults):
{
  name: "Studio",               // the wordmark ("" for the mark alone)
  tagline: "",                  // a small line under it ("" for none)
  mark: "round",                // a marks() tag (round, angular, monogram, organic, letter, ring, star, arrow), a mark id,
                                // a path to an .svg/.png (e.g. "/film/assets/logo.svg"), or "" for no mark
  size: 180,                    // mark size in px at 1080p
  place: "center",
  layout: "beside",             // beside: the mark left of the name | stacked: the mark above the name, all centred |
                                // name: the name alone, big (the mark, if any, small above it)
  reveal: "spring",             // how the name arrives: spring: it slides out from behind the mark | decode: it decodes
                                // out of random letters (tech, data, audio) | letters: letters drop in from a blur, one by
                                // one (calm, premium) | split: it opens from a hairline, top and bottom halves parting (bold)
  sweep: true,                  // a band of light crosses the wordmark once it is out
  hold: "auto",                 // s shown before it leaves ("auto" = time to read; null keeps it)
  exit: "shrink",               // shrink | fade | none
}
```

## lower-third

A name and a role in a corner, on a plate, over footage or a scene. Bar grows, lines slide out, it holds, it wipes away.

**Use for:** Introducing a person, a place or a project over a photo-push or video.  
**Avoid:** Putting it where a caption or title already sits (photo-push's caption is bottom-left: use bottom-right).  
**Returns:** { end, shown, el, layer }

```js
import * as lowerThird from "/motion/pieces/lower-third/piece.js";
await lowerThird.build(film, { name: "Ana Ruiz", role: "Head of design, Halden" }, { at: 2 });
// knobs (defaults):
{
  name: "Ana Ruiz",
  role: "Head of design",
  place: "bottom-left",         // bottom-left | bottom-right | top-left | top-right
  panel: true,                  // a surface-coloured plate behind the text (for busy footage)
  hold: "auto",                 // s shown ("auto" = time to read; null keeps it)
}
```

## marquee-band

A band of repeated words sliding steadily across the frame, slanted, optionally two bands crossing.

**Use for:** Energy between scenes, a list of services, an event name: texture, not information.  
**Avoid:** Anything people must read once; leaving it on longer than about 4 s.  
**Returns:** { end, el }

```js
import * as marqueeBand from "/motion/pieces/marquee-band/piece.js";
await marqueeBand.build(film, { text: "Coffee · Roastery · Antwerp", dur: 4 }, { at: 6 });
// knobs (defaults):
{
  text: "Motion · Titles · Stings · Explainers",
  dur: 4,                       // s on screen
  speed: 260,                   // px a second at 1080p
  angle: -6,                    // deg of slant (0 = level)
  y: 50,                        // where the band sits, % of the frame height
  size: 120,                    // px at 1080p
  cross: false,                 // a second band slanting the other way, moving the other way
  colours: ["var(--accent)", "var(--on-accent)"],   // band, text
  fadeIn: 0.3, fadeOut: 0.3,
}
```

## model-spin

A 3D model rises onto a soft studio floor and turns on a turntable under studio light, its shadow under it, while the camera eases in; a name and a line can sit beside it.

**Use for:** A product shot when the client has a 3D model (.glb/.gltf) of it: a bottle, a gadget, a shoe. The library's scans (camera, helmet, bust, duck...) only as placeholders.  
**Avoid:** A library scan standing in for the client's real product in a finished film; models over ~30 MB (slow to load).  
**Returns:** { end, shown, el }  
**From the website library:** pointer-steered-glb-hero, shared-chrome-env-material (library/assets/models, hdri)

```js
import * as modelSpin from "/motion/pieces/model-spin/piece.js";
await modelSpin.build(film, { src: "assets/bottle.glb", title: "Halden Cold Brew", line: "Slow-steeped for 18 hours" }, { at: 1 });
// knobs (defaults):
{
  src: "",                      // your model: a .glb or .gltf path (e.g. "assets/bottle.glb"); "" uses `model`
  model: "helmet",              // the library's: helmet | camera | bust | duck | horse | apple | cat | tape
  background: "var(--surface)",
  floor: true,                  // a soft floor that catches its shadow
  light: "studio",              // studio | studioWarm | sky | sunset | night
  turn: 40,                     // deg it turns a second (0: still)
  start: -30,                   // deg it starts turned
  size: 3,                      // world units its biggest side is scaled to (the camera frames it whatever the size)
  side: "left",                 // where the model stands when there are words: left | right (center when no words)
  dur: 6,                       // s on screen
  kicker: "", title: "", line: "",
  fadeIn: 0.3, fadeOut: 0.4,
}
```

## noise-dissolve

A scene change that neither cuts nor fades: a colour eats into the frame through soft noisy islands with a glowing edge until it is covered, then dissolves away through a different noise to show the next scene; returns `cover`, the moment the frame is fully covered.

**Use for:** Between two scenes, especially into or out of a 3D or photo scene, for an organic, dreamy or premium change. Cut the old scene off and the new one on at `cover` (film.show).  
**Avoid:** Using it between every scene (1 or 2 per 30 s); hard-edged, techy films (use wipe-transition).  
**Returns:** { cover, end, el }  
**From the website library:** noise-dissolve-scene-crossfade

```js
import * as noiseDissolve from "/motion/pieces/noise-dissolve/piece.js";
const w = await noiseDissolve.build(film, { colour: "var(--accent)" }, { at: a.end - 0.5 });   // then the next scene from w.cover
// knobs (defaults):
{
  colour: "var(--accent)",      // what covers the frame
  edge: "#ffffff",              // the glow along the dissolving edge ("" for none)
  dur: 1.4,                     // s for the whole dissolve, in and out
  grain: 3.5,                   // the islands' size: 2 large and soft, 8 fine and busy
  soft: 0.08,                   // 0..0.3 how soft the edge is
  from: "none",                 // a direction the dissolve leans: none | left | right | up | down | center
  seed: 3,
}
```

## object-float

A cut-out object rises in with a soft shadow, hovers and rocks gently, while its name and a line about it slide out beside it.

**Use for:** A product moment: a bag of coffee, a bottle, a gadget, from the client's cut-out (transparent PNG/WebP), or the library's cutouts/inked catalogues for placeholders.  
**Avoid:** A photo with a background (it needs a cut-out); a catalogue object standing in for the client's real product in a finished film.  
**Returns:** { end, shown, el }  
**From the website library:** library/assets cutouts + inked, scattered-keepsake-cluster, pointer-magnet-stop-motion

```js
import * as objectFloat from "/motion/pieces/object-float/piece.js";
await objectFloat.build(film, { src: "/film/assets/bag.png", name: "Guji, washed", line: "Peach, jasmine, black tea" }, { at: 1 });
// knobs (defaults):
{
  src: "",                      // a cut-out picture path; "" picks from the catalogue below
  ids: ["camera_01"],           // catalogue ids; [] picks by tags (then name it to match what is picked)
  tags: ["retro"],
  pack: "cutouts",              // cutouts (photoreal) | inked (hand-inked drawings)
  name: "Camera 01",            // "" for no text (the object alone, centred)
  line: "",                     // a short line under the name ("" for none)
  kicker: "",                   // a small line above the name ("" for none)
  side: "right",                // which side of the object the text goes: right | left
  height: 640,                  // the object's height in px at 1080p
  turn: 6,                      // deg it rocks back and forth
  shadow: true,
  hold: "auto",                 // s after the text lands ("auto" = time to read; null keeps it)
  seed: 2,
}
```

## orbit-cards

Photos stand as cards on rings round the centre, the set turning slowly, then the rings unwind into one rising spiral while the camera drifts in: a lot of pictures shown at once, in 3D.

**Use for:** A portfolio, a menu, a year in pictures, a collection: 6 or more of the client's photos (fewer repeat round the rings).  
**Avoid:** Pictures that must be read (they are small and turning); a single hero photo (use photo-push).  
**Returns:** { end, shown, el }  
**From the website library:** ring-spiral-card-carousel

```js
import * as orbitCards from "/motion/pieces/orbit-cards/piece.js";
await orbitCards.build(film, { srcs: ["assets/1.jpg", "assets/2.jpg", "assets/3.jpg"], title: "A year of work" }, { at: 0 });
// knobs (defaults):
{
  srcs: [],                     // your pictures (repeated round the rings if there are few); [] uses the library's photos
  category: "food",             // the library's photos when srcs is empty: food | architecture | people | nature | product ...
  rows: 3,                      // rings
  perRing: 14,                  // cards on a ring
  spiral: true,                 // the rings unwind into a spiral half-way
  spin: 1,                      // how fast the set turns (1 = slow)
  background: "var(--bg)",
  dur: 7,                       // s on screen
  kicker: "", title: "", line: "", place: "bottom-left",
  fadeIn: 0.3, fadeOut: 0.4,
  seed: 4,
}
```

## particle-morph

Tens of thousands of glowing points gather out of a drifting cloud into a word, a logo or a picture, hold, then stream along bowed paths into the next shape; at the end they scatter again. The camera swings slowly, so the points read in depth.

**Use for:** A logo reveal (cloud to logo to name), a transformation (old name to new, problem to answer), a photo or product built from light. 2 or 3 shapes.  
**Avoid:** Long sentences (one or two words a shape); a photo with fine detail people must read; more than 4 shapes.  
**Returns:** { end, shown, formed (when each shape has formed), el }  
**From the website library:** particle-image-solid, glyph-cloud-morph-scrub, drag-mix-point-cloud

```js
import * as particleMorph from "/motion/pieces/particle-morph/piece.js";
await particleMorph.build(film, { shapes: [{ src: "assets/logo.png" }, { text: "Halden" }] }, { at: 0 });
// knobs (defaults):
{
  shapes: [{ text: "Jev" }, { text: "Design" }],   // in order: { text } a word, or { src } a logo (PNG with transparency:
                                                   // its shape, in its colours) or a photo (points in its colours)
  points: 40000,
  colour: "var(--accent)",      // the words' colour (logos and photos keep their own)
  size: 3.4,                    // a point's size, px at 1080p (at the shape's depth)
  background: "var(--bg)",
  hold: 1.4,                    // s each shape holds
  morph: 1.6,                   // s each move takes
  scatter: true,                // they scatter back into a cloud at the end
  depth: 0.5,                   // how far the points stand off the plane
  swing: 12,                    // deg the camera swings across the piece
  kicker: "", title: "", line: "", place: "bottom-left",
  fadeIn: 0.3, fadeOut: 0.4,
  dur: null,                    // s on screen in all; longer than its moves need = the last shape holds (a sting's end
                                // lockup); null = just long enough for its moves and holds
  seed: 1,
}
```

## photo-push

A photo filling the frame (or framed with margins) that slowly pushes in and drifts, with an optional caption on a shade.

**Use for:** Showing a place, a product or work; the background for a lower-third.  
**Avoid:** Picsum/catalogue photos in a client film (placeholders only: use the client's uploads as src). A caption longer than dur allows to read.  
**Returns:** { end, shown, el }: end = at + dur, when it is cut off.

```js
import * as photoPush from "/motion/pieces/photo-push/piece.js";
const p = await photoPush.build(film, { tags: ["architecture"], caption: "Built to last", dur: 5 }, { at: 0 });
// knobs (defaults):
{
  src: "",                      // a picture path; "" picks from the photo catalogue by tags
  tags: ["architecture"],       // photos() tags when there is no src
  seed: 1,
  frame: "full",                // full: the whole frame | inset: a framed picture with margins
  push: 0.12,                   // how far it zooms in over its time (0.12 = 12%)
  pan: "left",                  // left | right | up | down | none: the way the picture drifts
  dur: 5,                       // s on screen
  caption: "",                  // "" for none
  shade: 0.35,                  // a dark gradient under the caption, 0..1
  fadeIn: 0.6, fadeOut: 0.6,    // s (0 for a hard cut)
}
```

## photo-wall

A slightly turned wall of pictures in columns sliding past each other (rectangles or tall ovals), with an optional headline on a shade.

**Use for:** An opener or a "this is our world" moment: lots of pictures as texture behind one line.  
**Avoid:** Pictures that have to be recognised one by one; a title over a light wall without the shade.  
**Returns:** { end, shown, el }  
**From the website library:** mixed-aspect-media-wall, oval-mask-photo-flow

```js
import * as photoWall from "/motion/pieces/photo-wall/piece.js";
await photoWall.build(film, { tags: ["food"], title: "Made by hand" }, { at: 1, dur: 5 });
// knobs (defaults):
{
  srcs: [],                     // picture paths; [] picks from the photo catalogue by tags (placeholder only)
  tags: ["architecture"],
  cols: 5,                      // columns across the frame (3-7)
  shape: "rect",                // rect | oval (tall lens shapes)
  gap: 22,                      // px at 1080p
  rotate: -8,                   // deg the wall is turned
  speed: 70,                    // px a second each column travels (at 1080p)
  title: "",                    // over the wall on a shade ("" for none)
  shade: 0.5,                   // how dark the shade under the title is, 0..1
  dur: 5,                       // s on screen
  fadeIn: 0.5, fadeOut: 0.5,
  seed: 5,
}
```

## physics-drop

Things fall into the frame and settle by real physics: the letters of a word on blocks that land in a row and read at the end, or a pile of balls, blocks or both, bouncing off each other and the floor, with a sound on every hard hit (wood, plastic or rubber). 3D, baked so every frame is the same.

**Use for:** A playful reveal of a short word or name (a launch, a product name, "SALE"); a fun pile-up behind a title; showing 'lots of things' (orders, ideas, parcels) arriving. Once in a film, 4 to 7 s.  
**Avoid:** Words over about 8 letters (the blocks get small); premium or serious films; expecting a neat stack of many boxes (the solver is small: a few layers at most).  
**Returns:** { end, shown, el, events }  
**From the website library:** react-three-rapier's fixed-step physics and collision events (pmndrs/react-three-rapier, MIT); video-shotcraft's no-machine-gun sound rule (Apache-2.0)

```js
import * as physicsDrop from "/motion/pieces/physics-drop/piece.js";
await physicsDrop.build(film, { items: "letters", word: "LAUNCH" }, { at: 1 });
// knobs (defaults):
{
  items: "letters",             // letters (the word on blocks) | blocks | balls | mixed
  word: "HELLO",                // letters: the word (up to about 10 letters)
  count: 18,                    // blocks, balls or mixed: how many
  material: "wood",             // wood | plastic | rubber: how they bounce and sound ("none" for silence)
  colours: ["var(--accent)", "var(--ink)", "var(--muted)"],   // the bodies' colours, in turn
  letterColour: "var(--bg)",    // letters: the letter on each block
  tray: false,                  // walls round the floor, so a pile stays in frame
  spread: 1,                    // how widely they fall (1 = the frame's width)
  drop: 1.4,                    // s over which they're dropped, one after another
  dur: 6,                       // s on screen
  background: "var(--bg)",
  floor: null,                  // the floor's colour (null: the background's, so the floor has no edge)
  kicker: "", title: "", line: "", place: "top-left",
  fadeIn: 0.3, fadeOut: 0.4,
  seed: 5,
}
```

## pixel-fx

Pixel-art effects drawn on a low-resolution layer with crisp square pixels: fire, sparks, an explosion with smoke, confetti, rain, snow, fireflies; or a pixel transition that covers or uncovers the frame (iris, diamond, blinds, dither, crt-off). Coloured by dark-to-bright palette ramps with glow added on top.

**Use for:** Playful, retro or game-flavoured films: a launch with a burst of sparks, a win with confetti, a cosy scene with snow or fireflies, a chapter change with a diamond wipe or a CRT switch-off. Over a photo, a title or a 3D scene.  
**Avoid:** Serious or premium brand films (it reads as a game); more than one effect running at a time; fire or explosions about a real disaster.  
**Returns:** { end, shown, el }  
**From the website library:** pixelfx's palette ramps and colour-plus-light buffers (patch-gg/pixelfx, MIT); our own effects

```js
import * as pixelFx from "/motion/pieces/pixel-fx/piece.js";
await pixelFx.build(film, { effect: "sparks", x: 50, y: 55 }, { at: 2 });
// knobs (defaults):
{
  effect: "fire",               // fire | sparks | explosion | confetti | rain | snow | fireflies (effects)
                                // iris | diamond | blinds | dither | crt-off (transitions: cover or uncover the frame)
  dur: null,                    // s it runs (an effect's particles finish their lives after it); null: 3 for an effect,
                                // 1.2 for a transition going through, 0.6 for one going out or in
  x: 50, y: 70,                 // where it comes from, % of the frame (fire's base, a burst's centre, an iris's centre)
  size: 20,                     // % of the frame's width: fire's width, a burst's reach
  pixel: 6,                     // screen pixels per art pixel at 1080p (4 fine .. 10 chunky)
  palette: "auto",              // auto (the effect's own) | fire | ember | ice | magic | toxic | gold | accent | ["#hex", ...]
  density: 1,                   // more or fewer particles
  mode: "through",              // transitions: through (covers, then uncovers: build the next scene at r.mid) |
                                // out (covers and holds it until something is built over it) | in (uncovers)
  colour: "accent",             // transitions: what covers. accent: pixels in steps of the accent's ramp (or `palette`'s
                                // if it names one), so a dark scheme never gets a black screen | any CSS colour
  light: 1,                     // glow strength (0 none)
  seed: 7,
}
```

## quote-card

A testimonial: big quote marks land, the quote rises line by line, a rule draws and the person's name and role follow.

**Use for:** A real quote the brief gave you, with who said it.  
**Avoid:** Inventing quotes or names (never); quotes over about 25 words.  
**Returns:** { end, shown, el, layer }

```js
import * as quoteCard from "/motion/pieces/quote-card/piece.js";
await quoteCard.build(film, { quote: "They made our launch film in a day.", name: "Ana Ruiz", role: "Halden Coffee" }, { at: 2 });
// knobs (defaults):
{
  quote: "The film did in twenty seconds what our site took a page to say.",
  name: "Ana Ruiz",
  role: "Founder, Halden Coffee",   // "" for none
  size: 76,                     // quote size in px at 1080p
  place: "left",
  marks: true,                  // the big quote marks
  hold: "auto",                 // s fully shown ("auto" = time to read it all; null keeps it)
}
```

## readout-panel

A hairline-ruled panel of labels and values like an instrument spec sheet: the frame draws, rules run out, labels appear, numbers count up and text values type in.

**Use for:** Product specs, a project's facts (client, year, scope), a coffee's origin details: 3 to 6 label/value pairs the brief gave you.  
**Avoid:** Invented specs; more than 6 rows; long values (over about 18 letters: they won't fit the column).  
**Returns:** { end, shown, el }  
**From the website library:** parameter-readout-panel, micro-data-columns

```js
import * as readoutPanel from "/motion/pieces/readout-panel/piece.js";
await readoutPanel.build(film, { title: "Guji, washed", rows: [["Altitude", "2,100 m"], ["Process", "Washed"], ["Roast", "Light"]] }, { at: 1 });
// knobs (defaults):
{
  title: "Specification",       // "" for none
  code: "",                     // a small code in the corner, e.g. "No. 04" ("" for none)
  rows: [["Frame rate", "30 fps"], ["Resolution", "1920 × 1080"], ["Pieces", "34"], ["Render", "8 s"]],
  width: 900,                   // px at 1080p
  place: "center",
  mono: true,                   // values in a monospace face
  pace: 0.35,                   // s between rows
  hold: "auto",
}
```

## scramble-text

A headline that decodes itself out of random glyphs, letter by letter (scrambled letters in the accent colour), holds, then scrambles away.

**Use for:** Tech, data, audio or security brands; an opener or a chapter title that should feel like a signal coming in.  
**Avoid:** More than about 6 words; using it for every title in a film (once or twice is a moment, more is noise).  
**Returns:** { end, shown, el, layer }  
**From the website library:** scramble-decode-headline

```js
import * as scrambleText from "/motion/pieces/scramble-text/piece.js";
const s = await scrambleText.build(film, { text: "Signal over noise", kicker: "Halden audio" }, { at: 0.5 });
// knobs (defaults):
{
  text: "Signal over noise",
  kicker: "",                   // a small line above, fades in ("" for none)
  size: 140,                    // px at 1080p
  font: "display",              // display | mono (a monospace face reads more like a terminal)
  order: "left",                // which letters resolve first: left | centre | random
  dur: 1.3,                     // s the decode takes
  glyphs: "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789#%&*+=/<>",
  resample: 0.07,               // s between changes of the filler glyphs (smaller = busier)
  colour: "var(--accent)",      // the scrambled letters' colour (settled letters are ink)
  place: "center",
  hold: "auto",                 // s fully readable ("auto" = time to read; null keeps it)
  exit: "scramble",             // scramble: it decodes backwards and vanishes | fade | none
  seed: 4,
}
```

## shape-morph

A scene change with no dissolve: the outgoing scene's key object squashes slightly, then a shape grows out of it to fill the frame in the next scene's colour, and the next scene eases in from 93% on top.

**Use for:** Between scenes, from the thing the eye is on (a logo disc, a card, a button, a badge): pass it as from. Show the next scene at r.cover, or pass it as next. Circle from round things, rounded from cards.  
**Avoid:** Growing from an empty spot (it reads as a random blob); the colour the frame already is (a flat empty frame); a next scene that starts after cover (a beat of nothing); a colour the next scene doesn't use; using it for every change in a long film (mix with cuts).  
**Returns:** { cover, full, end, el }: cover = start the next scene here (the shape is three quarters grown, and the next scene rides in on it); full = the frame is filled.

```js
import * as shapeMorph from "/motion/pieces/shape-morph/piece.js";
const m = await shapeMorph.build(film, { from: badge, colour: "var(--accent)", next: sceneB }, { at: 5.2 });
// knobs (defaults):
{
  from: [50, 50],               // where it grows from: an element (its middle and size), or [x%, y%] of the frame
  shape: "circle",              // circle | rounded (a rounded square, corners easing square as it grows) | square
  size: 160,                    // px at 1080p it starts at, when from is a point (an element gives its own size)
  colour: "var(--bg)",          // the next scene's background: the frame fills with it
  next: null,                   // the next scene's element: it eases in from 93% at the cover (and is kept above the fill)
  squash: 0.08,                 // the anticipation before it grows (0 = none)
  dur: 0.8,                     // s from the start of the growth to the frame being covered
  plate: true,                  // the fill stays as the next scene's background (false: it goes at the cover)
}
```

## shape-reveal

A full-frame picture arriving through a shaped hole (an ellipse rising from the bottom edge, an organic blob, a diamond, or bars), then pushing in slowly; optional caption.

**Use for:** The first picture of a film or a chapter: a more designed entrance than photo-push's fade. Pair with photo-push for the pictures after it.  
**Avoid:** Using a different shape for every picture (pick one per film); the blob on a busy picture where its edge gets lost.  
**Returns:** { end, shown, el }  
**From the website library:** clip-path-wipe-reveal, blob-reveal

```js
import * as shapeReveal from "/motion/pieces/shape-reveal/piece.js";
const s = await shapeReveal.build(film, { src: "/film/assets/shop.jpg", shape: "blob", caption: "Open every day" }, { at: 2, dur: 5 });
// knobs (defaults):
{
  src: "",                      // a picture path; "" picks from the photo catalogue by tags (placeholder only)
  tags: ["interior"],
  seed: 1,
  shape: "ellipse",             // ellipse: grows up from the bottom edge | blob: an organic hole opening | diamond | bars
  bars: 6,                      // how many bars (shape bars)
  reveal: 1.1,                  // s the reveal takes
  push: 0.08,                   // how far it zooms in over its time
  dur: 5,                       // s on screen
  caption: "",                  // "" for none
  fadeOut: 0.5,
}
```

## stat-counter

A big number counting up to its value, a bar filling alongside, a label under it.

**Use for:** One fact that matters, as a number. For two or three side by side, make a row (a flex div added with film.add) and pass it as `parent`.  
**Avoid:** Numbers the brief didn't give you: don't invent statistics. Very long labels (keep under 10 words).  
**Returns:** { end, shown, el }

```js
import * as statCounter from "/motion/pieces/stat-counter/piece.js";
await statCounter.build(film, { value: 1240, suffix: "+", label: "sites built with the library" }, { at: 1 });
// knobs (defaults):
{
  value: 98,                    // the number it lands on
  from: 0,
  decimals: 0,
  prefix: "", suffix: "%",      // e.g. "$" / "k+" / "%"
  label: "of visitors stay past the first screen",
  bar: true,                    // a bar under the number that fills to value / max
  max: 100,                     // what a full bar means
  size: 220,                    // number size in px at 1080p
  place: "center",
  dur: 1.6,                     // s the count takes
  style: "count",               // count: the number ticks up | roll: each digit rolls up like an odometer, the last digits
                                // spinning furthest (from the website library's counter-roll-up)
  hold: "auto",
}
```

## steps-timeline

Numbered steps on a line that draws from one to the next; each dot pops and its words arrive in turn, held to be read.

**Use for:** A process, how it works, a short history: 3 to 5 steps.  
**Avoid:** More than 5 steps or step names over about 4 words (put the rest in details).  
**Returns:** { end, shown, el, layer }

```js
import * as stepsTimeline from "/motion/pieces/steps-timeline/piece.js";
await stepsTimeline.build(film, { title: "How it works", steps: ["Pick the parts", "Write the film", "Render"] }, { at: 1 });
// knobs (defaults):
{
  title: "How it works",        // "" for none
  steps: ["Pick the pieces", "Write the shot list", "Check every frame", "Render"],
  details: [],                  // optional second line per step (same order; "" to skip one)
  numbers: true,                // numbers in the dots
  place: "center",
  hold: "auto",
}
```

## terrain-flyover

The camera glides low over rocky ground towards a ridge line fading into haze, dust drifting in the wind, the sun low to one side; a title can rise over it.

**Use for:** An opener or a calm chapter card about journeys, the outdoors, ambition, distance; a quiet backdrop for one strong line.  
**Avoid:** Busy text over it (one title and a short line); fast-cut, loud films.  
**Returns:** { end, shown, el }  
**From the website library:** noise-terrain-horizon

```js
import * as terrainFlyover from "/motion/pieces/terrain-flyover/piece.js";
await terrainFlyover.build(film, { palette: "desert", title: "Further than you think" }, { at: 0 });
// knobs (defaults):
{
  palette: "dusk",              // dusk | snow | desert | night | mist
  dur: 7,                       // s on screen
  speed: 1,                     // how far it travels (1 = a calm glide)
  rise: false,                  // true: the camera climbs as it goes, the horizon opening up
  dust: 260,                    // drifting grains in the air (0 for none)
  kicker: "", title: "", line: "", place: "center",
  fadeIn: 0.5, fadeOut: 0.5,
  seed: 2,
}
```

## tv-static

The frame fills with grey television snow and a rolling tracking band (optionally tinted, with a blinking on-screen word like "PLAY"), then clears.

**Use for:** An opening or a channel-change cut in a retro, music, film-festival or nostalgic film. Cut scenes at r.cover.  
**Avoid:** More than about 1.5 s of it; more than one or two in a film; calm or premium brands.  
**Returns:** { cover, end, el }: cover = the frame is fully snow (cut scenes there).  
**From the website library:** vcr-static-intro

```js
import * as tvStatic from "/motion/pieces/tv-static/piece.js";
const s = await tvStatic.build(film, { dur: 1.2 }, { at: 0 });  film.show(firstScene, s.cover);
// knobs (defaults):
{
  dur: 1.2,                     // s on screen
  fadeIn: 0.15, fadeOut: 0.35,  // s
  tint: "",                     // a colour laid over the snow ("" for plain grey; e.g. "var(--accent)")
  label: "",                    // a small on-screen-display word in a corner, e.g. "PLAY ▶" ("" for none)
  seed: 11,
}
```

## type-ring

A line of text set round a circle that turns slowly, with a letter, a word or a picture (a logo, a cut-out) in the middle; it zooms in and fades out.

**Use for:** A badge-like brand moment ("roasted in Antwerp · since 2014"), a sting, beside a title as a seal.  
**Avoid:** Text that must be read in full (half of it is upside down); more than about 8 words round the ring.  
**Returns:** { end, shown, el }  
**From the website library:** kinetic-globe-ring-type

```js
import * as typeRing from "/motion/pieces/type-ring/piece.js";
await typeRing.build(film, { text: "ROASTED IN ANTWERP · SINCE 2014 · ", centre: "H" }, { at: 1, dur: 5 });
// knobs (defaults):
{
  text: "MOTION · TITLES · STINGS · EXPLAINERS · ",   // wraps once round the ring: end it with a separator
  centre: "",                   // a short word or letter in the middle ("" for none)
  src: "",                      // or a picture in the middle (a logo or a cut-out path)
  radius: 300,                  // px at 1080p
  size: 46,                     // letter size, px at 1080p
  turns: 0.15,                  // turns over its time on screen (negative = anticlockwise)
  ring: true,                   // a hairline circle inside the text
  place: "center",              // center | left | right (where the ring stands)
  dur: 5,                       // s on screen
}
```

## typewriter

A line types itself out behind a blinking caret; its last word can be deleted and retyped through a list of words.

**Use for:** A conversational opener ("Hello, we are ..."), a search-box or chat feel, saying a range of things in one line.  
**Avoid:** Long sentences (typing is slow to watch: keep the text under about 30 letters); more than 4 words in the list.  
**Returns:** { end, shown, el, layer }  
**From the website library:** typewriter-word-rotator

```js
import * as typewriter from "/motion/pieces/typewriter/piece.js";
const w = await typewriter.build(film, { text: "Hello, we are", words: ["Halden", "roasters", "neighbours"] }, { at: 0.5 });
// knobs (defaults):
{
  text: "Hello, we are",        // typed first, and stays
  words: ["Halden"],            // typed after it, one at a time: each but the last is deleted again ([] for none)
  size: 110,                    // px at 1080p
  font: "display",              // display | mono
  cps: 14,                      // letters typed a second (deleting is 2.5x faster)
  accent: true,                 // the rotating words in the accent colour
  caret: "bar",                 // bar | block | none
  place: "center",
  each: "auto",                 // s each word holds before it is deleted ("auto" = time to read the line)
  hold: "auto",                 // s the last word holds before it leaves ("auto"; null keeps it)
}
```

## veil-intro

The film opens on a solid panel with one letterspaced line (optionally a 0-100 counter); then the panel squeezes to a line, lifts off, or opens as a growing circle to uncover the film.

**Use for:** The very start of a film, instead of a fade in from black. Build it first; start the first scene at r.open (it is behind the veil until then).  
**Avoid:** Using it anywhere but the start; a long line (under about 6 words); starting the first scene's reveal before r.open.  
**Returns:** { open, end, shown, el }: open = the film under it starts to show.  
**From the website library:** intro-veil-collapse, ring-gauge-gate-screen

```js
import * as veilIntro from "/motion/pieces/veil-intro/piece.js";
const v = await veilIntro.build(film, { text: "Halden — season four" });   // start the first scene at v.open
// knobs (defaults):
{
  text: "Halden · Season four",
  colour: "var(--ink)",         // the panel
  ink: "var(--bg)",             // the line's colour
  collapse: "line",             // line: squeezes to a hairline then shrinks to nothing | up: lifts off the top | circle: closes to a dot
  counter: false,               // a 0-100 counter under the line while it holds (a loader feel)
  hold: "auto",                 // s the line holds ("auto" = time to read it)
  at: 0,
}
```

## wipe-transition

Coloured panels sweep across the whole frame (or thin slats rise one after another, a curtain) to change scene; returns `cover`, the moment the frame is fully covered.

**Use for:** Between scenes that look different (a dark text scene to a photo, a photo to a stat). Cut the old scene off and the new one on at `cover` (film.show).  
**Avoid:** Using one between every scene (it gets tiresome: 1 or 2 per 30 s); starting a piece's reveal before `cover` + 0.2.  
**Returns:** { cover, end, el }  
**From the website library:** slat-curtain-route-wipe (style slats)

```js
import * as wipeTransition from "/motion/pieces/wipe-transition/piece.js";
const w = await wipeTransition.build(film, { colours: ["var(--accent)", "var(--ink)"] }, { at: 4 });
// knobs (defaults):
{
  colours: ["var(--accent)", "var(--surface)"],   // one panel per colour, the last one on top
  direction: "left",            // left (panels travel left to right) | right | up | down
  dur: 0.9,                     // s for the whole wipe
  skew: 0,                      // deg of slant on the panels' edges (e.g. 12 for a diagonal wipe)
  style: "panels",              // panels: whole-frame panels sweep across | slats: thin strips rise one after another
                                // (in the first colour), then leave the same way (from the website library's slat-curtain-route-wipe)
  slats: 20,                    // strips, for style slats
}
```

## word-cloud

Short words burst out of the centre to scattered places at different sizes (the biggest in the accent colour), drift while read, then are pulled back in.

**Use for:** A range of services, values, tools or ingredients: 5 to 10 one- or two-word items, around an optional title.  
**Avoid:** More than about 10 words or long phrases (they won't fit or be read); anything whose order matters (use bullet-list).  
**Returns:** { end, shown, el }  
**From the website library:** centre-out-word-cloud

```js
import * as wordCloud from "/motion/pieces/word-cloud/piece.js";
await wordCloud.build(film, { words: ["Roasting", "Brewing", "Training", "Wholesale"], title: "What we do" }, { at: 1 });
// knobs (defaults):
{
  words: ["Brand", "Web", "Motion", "Type", "Print", "3D", "Sound", "Strategy"],
  title: "",                    // a line in the middle the words burst out of ("" for none)
  sizes: [52, 116],              // smallest and biggest word, px at 1080p
  accent: 1,                    // how many words (the biggest) take the accent colour
  spread: 0.8,                  // how far out they go, 0..1 of the frame
  hold: "auto",                 // s held ("auto" = time to read them all; null keeps them)
  seed: 6,
}
```

## word-swap

A sentence where one word rolls through a list (We make websites / films / brands), each held to be read, the gap resizing to fit.

**Use for:** Saying the range of what someone does, in one line; a punchy opener.  
**Avoid:** More than 4 words in the list, or long words that push the sentence past the frame (keep the sentence under about 30 characters).  
**Returns:** { end, shown, el, layer }

```js
import * as wordSwap from "/motion/pieces/word-swap/piece.js";
await wordSwap.build(film, { before: "We make", words: ["websites", "films", "brands"], after: "" }, { at: 1 });
// knobs (defaults):
{
  before: "We make",            // the text before the swapping word
  words: ["websites", "films", "brands"],
  after: "",                    // the text after it ("" for none)
  size: 130,                    // px at 1080p (shrinks to fit the frame if the longest word wouldn't)
  place: "center",
  accent: true,                 // the swapping word in the accent colour
  each: "auto",                 // s each word holds ("auto" = time to read the sentence, then 1 s a word)
  roll: 0.55,                   // s each roll takes
  hold: "auto",                 // s the last word holds before it leaves ("auto"; null keeps it)
}
```

## wordmark-band

One word set exactly as wide as the frame, its letters rising from behind a line one after another between two hairlines, with small print above and below.

**Use for:** A name that should feel big and confident: an opener, the end of an intro, a poster-like brand moment.  
**Avoid:** More than one or two short words (it gets thin and small); lowercase descenders cut by the mask (use capitals or check a still).  
**Returns:** { end, shown, el }  
**From the website library:** full-width-wordmark-band, svg-fit-line-wordmark

```js
import * as wordmarkBand from "/motion/pieces/wordmark-band/piece.js";
await wordmarkBand.build(film, { word: "HALDEN", above: "Coffee roasters", below: "Antwerp · since 2014" }, { at: 0.5 });
// knobs (defaults):
{
  word: "HALDEN",
  above: "",                    // small print above, left and right halves split at " | " (e.g. "Coffee | No. 01")
  below: "",                    // small print below, the same way
  width: 100,                   // % of the safe width the word fills
  y: "center",                  // center | bottom (the band sits on the bottom margin) | top
  accent: false,                // the word in the accent colour
  rule: true,                   // hairlines above and below the word
  stagger: 0.05,
  hold: "auto",
}
```
