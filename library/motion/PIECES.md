# Motion pieces

Written by `tools/motion_index.py` from each piece's piece.yaml and piece.js: don't edit by hand.
Every piece: `const r = await NAME.build(film, { knobs }, { at, parent })`. Knobs you leave out keep their defaults. `at` is when it starts (s); r.end is when it is done, r.shown when its text has landed.

## background-field

A full-frame background that keeps gently moving behind everything: soft colour blobs drifting, a fine grid panning, or rings breathing out.

**Use for:** Text-only films and scenes, so a hold never looks frozen. Build it first; it runs for the whole film.  
**Avoid:** Strength above 0.5 behind small text; a busy style behind photos (photos cover it anyway).  
**Returns:** { end, el }

```js
import * as backgroundField from "/motion/pieces/background-field/piece.js";
await backgroundField.build(film, { style: "blobs" });
// knobs (defaults):
{
  style: "blobs",               // blobs: soft colour light drifting | grid: a fine line grid panning | rings: circles breathing out from the centre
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

## device-mockup

A phone or browser window rises into frame and its screen scrolls through a tall screenshot of a page.

**Use for:** Showing a website or app in a film: give src a full-page screenshot (a built site's shown/ page, captured tall).  
**Avoid:** A short screenshot (it can't scroll); text in the screenshot you need people to read (it is small: say it with a title instead).  
**Returns:** { end, shown, still, el, device }: still = when the page stops scrolling (with hold > 0): start callouts after it.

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
  hold: 0,                      // s at the end where the page stops scrolling (point callouts at it then: r.still)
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
  style: "rise",                // rise: lines rise from behind a mask | chars: letters drop in with a blur | slide: words slide in from the left
  size: 150,                    // headline size in px at 1080p
  stagger: 0.035,               // s between letters/words/lines
  dur: 0.8,                     // s each piece of the reveal takes
  hold: "auto",                 // s fully shown before it leaves: "auto" = time to read all its words; null keeps it on screen
  exit: "rise",                 // rise | fade | none
  accent: "kicker",             // which part takes the accent colour: kicker | headline | none
  drift: 0.04,                  // how much it slowly grows while on screen (0 = none): keeps a hold alive
}
```

## logo-sting

A mark springs in through a round reveal, the wordmark slides out from behind it, a light sweeps across; then it shrinks away or stays.

**Use for:** The first 3 seconds of a film, a brand moment, the end of an intro.  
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

## wipe-transition

Coloured panels sweep across the whole frame to change scene; returns `cover`, the moment the frame is fully covered.

**Use for:** Between scenes that look different (a dark text scene to a photo, a photo to a stat). Cut the old scene off and the new one on at `cover` (film.show).  
**Avoid:** Using one between every scene (it gets tiresome: 1 or 2 per 30 s); starting a piece's reveal before `cover` + 0.2.  
**Returns:** { cover, end, el }

```js
import * as wipeTransition from "/motion/pieces/wipe-transition/piece.js";
const w = await wipeTransition.build(film, { colours: ["var(--accent)", "var(--ink)"] }, { at: 4 });
// knobs (defaults):
{
  colours: ["var(--accent)", "var(--surface)"],   // one panel per colour, the last one on top
  direction: "left",            // left (panels travel left to right) | right | up | down
  dur: 0.9,                     // s for the whole wipe
  skew: 0,                      // deg of slant on the panels' edges (e.g. 12 for a diagonal wipe)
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
