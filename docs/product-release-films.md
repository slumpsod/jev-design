# Product release films

Eight film templates for announcing a product or a feature, in `library/motion/films/launch-*/film.html`. Each one
studies a real launch video or launch page and recreates its structure, pacing and motion with the library's own
pieces. Every name, word, colour, logo and picture in them is a placeholder: nothing is copied from the brands
studied (no code, footage, fonts, logos or copy). Swap the words at the top of each film for the client's.

| # | Film | Studied from | Mood | Length |
|---|------|--------------|------|--------|
| 1 | [launch-idea](#1-launch-idea) | Google Gemini, "Idea to Finished Video" | bright, product demo | about 31 s |
| 2 | [launch-horizon](#2-launch-horizon) | Anthropic, "Introducing Claude Opus 5.5" | calm, cinematic | about 22 s |
| 3 | [launch-agent](#3-launch-agent) | OpenAI, "Dots now available to Plus users worldwide" | friendly, playful | about 30 s |
| 4 | [launch-orbit](#4-launch-orbit) | Linear, Loops | technical, 3D | about 30 s |
| 5 | [launch-hello](#5-launch-hello) | Apple, MacBook Neo film | bright studio, hardware | about 31 s |
| 6 | [launch-glass](#6-launch-glass) | Raycast, version 2 | dark, glassy software UI | about 29 s |
| 7 | [launch-drop](#7-launch-drop) | Nothing, December drop teaser | monochrome teaser | about 23 s |
| 8 | [launch-roundup](#8-launch-roundup) | Vercel, Ship 26 | launch-week roundup | about 29 s |

## How these were studied

YouTube would not play in the research browser (it asked to sign in to prove it wasn't a bot, or said the video was
unavailable), so the three YouTube videos (1, 2, 3) and Vercel's film (8) were **not watched frame by frame**. Their
recreations come from each launch's page, transcript, description, key art and stills, and the motion is the
common grammar of that kind of film. Linear's Loops film (4) was watched in full on its page. Apple's film (5) was
watched in part (stills at about 0:59 and 1:26) with the rest from its page. Raycast's (6) and Nothing's (7)
motion comes from their launch pages, which animate on scroll; Nothing's hero video would not play.

If you can watch a source, compare it with the film and adjust the timings at the top of the script: every film
keeps its beats in a few constants.

## Rendering and checking

The films were written without a browser to render them, so render and check each one before using it:

```
python tools/render_motion.py library/motion/films/launch-idea/film.html --check
python tools/render_motion.py library/motion/films/launch-idea/film.html --out out/launch-idea.mp4
```

Each film now has a music bed (`library/music/`) and its cuts and hits are moved onto the beat (docs/making-a-film.md,
"Music and the beat"). `--check` prints a music line and a note for anything still off the beat; `--no-music`
renders the film without the bed to compare. Listen to each one: the beds were made, not heard, when they were added.

`python tools/motion_previews.py` then makes the short preview clips the Motion tab plays. The checker's warnings
(text on screen too briefly, too near the edge, overlapping, nothing moving for 3 s) are the first thing to fix.

## Shared grammar of a launch film

Almost every launch film studied follows the same five beats, whatever its mood:

1. **A hook in the first two seconds**: something already moving (a ring drawing, a horizon rising, a typed prompt).
2. **The name**: big, alone, landing on a sound (a riser into an impact, or a soft sting).
3. **What it does**: one idea at a time, each held for its reading time (0.6 s + 0.3 s a word).
4. **Proof**: a demo of the interface, a number, a list of what shipped, or where it's available.
5. **The end card**: the call to action and the address, with a sting, held for at least 1.5 s.

Ease in and out of camera moves (`inOutCubic`); land text and objects with a fast settle (`outExpo`, `outQuart`) or a
spring for anything friendly (`spring`, `outBack`). Sound marks every cut: a whoosh under a move, a tick or blip
under each item, a riser into the name, a sting under the end card.

---

## 1. launch-idea

**Studied from:** Google's Gemini "Idea to Finished Video" (https://youtu.be/k1Y_dohjajA). Not watched: built from
its page, transcript and key art (a pale blue sky, an iridescent glass shape). The story is the tool turning a
one-line brief into a finished film.

**Structure and timing**

| Time | Scene | Piece or technique |
|------|-------|--------------------|
| 0-1 | pale blue sky, clouds drifting; the prompt box rises; a four-point star spins in by its label | canvas sky (`tl.fn`), frosted white box |
| 1-4.4 | the prompt types itself out behind a caret | `film.split(chars)` shown one by one in `tl.fn`, 20 letters a second |
| 4.6 | the send button is pressed | scale 1 → 0.86 → 1 (spring) |
| 5-11.7 | the box lifts; a blurred ring of blue, violet and pink turns behind it; four steps appear, each spins then ticks | conic gradient turned with a `--a` var; SVG ring, gradient arc, tick drawn with `draw` |
| 11.6-15 | six clips fly onto a timeline, a playhead runs across | `photos()` thumbnails, `outBack` with stagger |
| 14.6-22.7 | the first clip opens out to fill the frame; three archive-style photos with one caption each | `inset` clip from the clip's box to the full frame; `photo-push`, grey-sepia filter |
| 22.8-28.8 | the name behind a glass ball, the one-line claim | `glass-ball` |
| 28.7- | end card | `end-card` |

**Typography.** The scheme's grotesk (clean-product). Prompt 56 px medium, label 34 px muted, steps 46 px, track
label 40 px, captions 76 px semibold white on a dark gradient.

**Camera.** No camera: the sky pushes in 4% over 15 s; each photo pushes 10% and pans (left, right, up).

**Transitions.** The prompt box lifts to make room (0.9 s `inOutCubic`); box and steps leave up with a blur; the
first clip on the timeline opens out to the full frame (0.8 s `inOutCubic`) and becomes the reel's first shot;
photos cross-fade over 0.35 s.

**Easing.** Arrivals `outExpo`; the button `outQuad` down, `spring` back; clips `outBack`; ticks `outBack` fill and
`outCubic` draw; the playhead `inOutCubic`.

**Sound.** `keyboard-typing-quick-medium` under the typing; `keyboard-return-soft` with `click-button-soft` on send;
`digital-process-subtle` as each step starts and `tone-step-1..4` as it ticks; `notification-success-soft` when all
are done; `pop-small-in` per clip; `riser-2s-soft` into the reel; `whoosh-slow-soft` per photo;
`shimmer-long-soft` under the glass ball; `sting-airy-long` on the end card.

**Music.** `bright-118` (bright, optimistic), its drop on the first photo of the reel (about 15 s); the typing and the steps' process sounds are `free`, so the sync leaves them alone.

**Recreate it**

1. Make a pale sky: a vertical gradient on a canvas, with 6 to 10 soft white ellipses drifting at different speeds,
   drawn from `t` alone.
2. Put a frosted white card in the upper middle: 40 px corners, a soft blue shadow, a label line and the prompt.
3. Split the prompt into letters and show them one by one from 1 s, with a caret that follows the last letter and
   blinks when idle. Press the send button.
4. Lift the card and list the tool's steps under it, each with a spinner that turns into a tick about 1 s later.
   While it works, turn a blurred ring of the brand's colours behind the card.
5. Clear the screen and drop 5 to 7 thumbnails onto a track with a staggered `outBack`; run a playhead across.
6. Open the first thumbnail out to the full frame (tween `inset` from its box to 0) and run a reel of three or four
   photos with one short caption each.
7. Finish on the name (glass ball, or a logo sting) and the end card.

---

## 2. launch-horizon

**Studied from:** Anthropic's "Introducing Claude Opus 5.5" (https://youtu.be/1f13Bl1sYkw), 20 s. Not watched:
built from its launch page and key art (a grainy planet horizon at sunrise, a serif "Introducing").

**Structure and timing**

| Time | Scene | Technique |
|------|-------|-----------|
| 0-6.5 | a starry black sky; a planet's horizon rises into frame and the sky warms, blue to orange, as the stars fade | canvas sky and stars, a huge circle for the planet with a warm rim and a blue haze |
| 2.6 | "Introducing" rises from behind the horizon, letters sharpening one by one | text in a band clipped at the horizon line |
| 5.4-5.6 | it shrinks up into a kicker; the name rises under it; a flare runs along the horizon | riser lands on the name |
| 8.6 | both drift up and blur away | |
| 9.1-15.8 | three short claims, word by word out of a blur | `film.split(words)`, 0.09 s stagger |
| 16- | cream end card opening from the centre; a warm line draws across it, the horizon again | `end-card` |

**Typography.** One serif (the editorial scheme's display face) at weight 400 only: "Introducing" 124 px, the name
176 px, claims 104 px, centred. Don't let the end card fake a bold: the film sets its call to action to 400.

**Camera.** Locked off. The horizon itself is the move: it rises from 98% to 66% of the frame height over 6.3 s
(`inOutCubic`), then keeps drifting up 2% to the end; the sky pushes in 3%.

**Transitions.** Text rises from behind the horizon (the band's height follows the horizon each frame, with
overflow hidden). Exits are blur plus fade (0.5 to 0.7 s `inCubic`). The end card wipes open in a circle.

**Easing.** `outQuart` for text rising, `outCubic` for the sunrise and word reveals, `inCubic` for exits.

**Sound.** `whoosh-medium-soft` under "Introducing"; `riser-4s-soft` with `shimmer-medium-soft` landing on the
name; `whoosh-slow-soft` per claim; `sting-airy-short` on the end card. Heavy grain (0.12) and vignette (0.45).

**Music.** `calm-84` (calm, spacious), its body starting at 5.6 s, as the name rises and the riser lands. It has no drop.

**Recreate it**

1. Draw the sky on a canvas: a gradient from the horizon line up (orange, coral, blue, black) and a sun glow sitting
   on the horizon, all scaled by how far the sunrise has come.
2. Put a circle many times wider than the frame below it as the planet, with a thin warm rim light.
3. Animate the horizon's height with one function of time and use it for the sky, the planet and a clipping band.
4. Put the kicker and the name inside the band so they rise from behind the horizon; shrink the kicker as the name
   arrives.
5. Show two to four short claims one at a time, word by word out of a blur, each held for its reading time.
6. End on a pale end card with the name, "Available today" and the address, and draw one warm line across it.

---

## 3. launch-agent

**Studied from:** OpenAI's "Dots now available to Plus users worldwide" (https://youtu.be/p-44TsNnK6A), 35 s. Not
watched: built from its description and stills (an availability announcement, a list of regions, a friendly green
round character). The character in the film is our own.

**Structure and timing**

| Time | Scene | Technique |
|------|-------|-----------|
| 0-3 | a round lime character springs in, looks around, blinks; it breathes the whole film and casts a soft shadow | SVG body and eyes, squash and stretch |
| 3-8.5 | it hops aside; the headline rises line by line; it lands on the last word | `kinetic-title` (rise), hop on an arc |
| 8.5-15 | a globe of 1100 dots turns and lights up west to east, rings pinging out from a few places; "Every region, lit up." | canvas globe |
| 15-21 | "Now in ..." rolls through five places | `word-swap` |
| 21-26 | four plan pills pop in; the character hops along them, each pill turning lime | `outBack` pops, `tone-step-1..4` |
| 26- | end card in the accent colour; the character pops up beside it and blinks | `end-card` |

**Typography.** The grotesk scheme (zero-g): headline 112 px left-aligned, the place names 140 px, plan pills 54 px. Lime accent on near-white.

**Camera.** Locked off; the globe turns and tilts on its own.

**Transitions.** The character connects every scene: it hops from one to the next, so cuts feel like one
continuous shot. Scenes leave with short fades.

**Easing.** `spring` for every landing and squash; `outBack` for pills; an arc with `outQuad` up and `inQuad` down for
hops.

**Sound.** `pop-large-in` as the character arrives and `pop-small-bubble` on the blink; `whoosh-fast-soft` on the
hop and `move-bounce` on the landing; `digital-scan-subtle` and `shimmer-medium-soft` under the globe;
`pop-small-in` per pill and a rising `tone-step` per hop; `sting-playful-short` on the end card.

**Music.** `playful-108` (friendly, light), its lift starting as "Now in ..." begins rolling through the places (about 15 s).

**Recreate it**

1. Draw a simple character (a circle and two capsule eyes) and write helpers to place it, hop it along an arc
   with squash and stretch, blink and glance. Give it a shadow that shrinks as it leaves the ground, and a slow
   breath (scale on an inner box) so it is never still.
2. Bring the headline in line by line, then hop the character onto the right end of its last line.
3. Turn a globe of Fibonacci-spread points on a canvas and light them in a wave by longitude.
4. Roll the place names with a word swap, the last one being the most general ("your city").
5. Pop the plans in as pills and hop across them, colouring each as it's touched, one rising note per hop.
6. End card in the accent colour.

---

## 4. launch-orbit

**Studied from:** Linear's Loops launch (on linear.app), about 40 s, watched in full.

**Structure and timing**

| Time | Scene | Technique |
|------|-------|-----------|
| 0-2.2 | a tilted ring draws itself round from the first node; dotted inner rings and ticks fade up | one canvas in `tl.fn` |
| 2-20.2 | a comet runs node to node, 2.6 s a step, leaving the ring lit behind it; a ripple spreads from each node and a hairline joins it to its monospace label | 3D projection of a circle; dust floating in the same 3D space |
| 8, 16.5 | the camera pushes in, then pulls out | keyframed yaw, pitch and zoom |
| 20.2 | the loop closes: the ring flashes once | |
| 21-24.5 | the ring sinks away; the feature's mark draws itself, stroke by stroke | SVG ellipses with `draw` |
| 24.5-28 | one line rises | `kinetic-title` |
| 28- | the wordmark lockup, held | `logo-sting` |

**Typography.** Monospace capitals (JetBrains Mono): a 32 px kicker over a 40 px label at each node. The line and
wordmark in the brutal scheme's grotesk. White on black only.

**Camera.** The ring is a circle projected in 3D: yaw swings from -18° to 40°, pitch from 66° to 72°, zoom 0.92 →
1.12 → 0.7, all keyframed and eased with `inOutCubic`. Far labels blur with depth; labels stay inside the safe area.

**Transitions.** None in the ring section: it's one continuous shot. Then the ring sinks and fades into the mark.

**Easing.** `inOutCubic` for the comet between nodes and for the camera; `outCubic` for label fades.

**Sound.** `whoosh-slow-soft` as the ring draws; `digital-blip-subtle` on every node; `whoosh-slow-soft` on each camera
push; `riser-2s-soft` with `shimmer-short-soft` as the loop closes; `sting-minimal-long` under the mark.

**Music.** `tech-124` (technical, cool), its drop as the comet closes the loop and the ring flashes (20.2 s).

**Recreate it**

1. Write `project(x, y, z)` for a ring with a yaw, a pitch and a zoom, and keyframe those three over the film.
2. Draw on one canvas: floating dust, the ring with ticks every 3° (long ones every 30°), dotted inner rings, the
   part of the ring already run lit brighter, a comet with a fading trail, diamond nodes that fill once passed and
   send a ripple out in the ring's plane.
3. Place a label at each node every frame (DOM text, so it stays sharp), blurred by depth and clamped to the safe
   area; light it as the comet arrives and dim it at the next step.
4. Close the loop with a single flash, sink the ring, then show the mark, one line and the wordmark.

---

## 5. launch-hello

**Studied from:** Apple's MacBook Neo film (apple.com, "Watch the film", 3:42), watched in part, and its page
("Hello, ...", four colours, a bright white studio, a paper rocket on screen, paper confetti).

**Structure and timing**

| Time | Scene | Technique |
|------|-------|-----------|
| 0.4-3.6 | "Hello, Nimbus." drops in letter by letter, holds, lifts away | `film.split(chars)`, spring with blur |
| 4-10.6 | the laptop rises, its lid opens, a light sweeps the glass, wallpaper bars grow, a paper rocket loops across; one line under it | CSS lid on a hinge var, SVG rocket |
| 11-16.6 | four finishes in an arch, each turning on its own, its name beside a swatch | `scaleX` by the cosine of an angle |
| 17-21 | the battery figure counts up; paper confetti bursts as it lands | `stat-counter`, seeded canvas confetti |
| about 21 | one line | `kinetic-title` |
| about 25 | the name as wide as the frame | `wordmark-band` |
| about 29 | end card | `end-card` |

**Typography.** The grotesk scheme (zinc) at its heaviest: 200 px extra-bold "Hello", 84 px arch title, 64 px line,
260 px figure. Near-black on white.

**Camera.** None: every move is the object's. The laptop pushes in 3%, the studio 3% over the film.

**Transitions.** Letters lift away in a quick stagger; the laptop shrinks and blurs out; the finishes rise from below
and leave upward. The objects carry the film, so text never competes with them on screen.

**Easing.** `spring` for the letters, `outExpo` for the laptop rising, `inOutCubic` for the lid and the rocket's path,
`outBack` for the finishes.

**Sound.** `shimmer-short-soft` and `impact-light-soft` under "Hello"; `whoosh-medium-soft` and `transform-grow` as the
laptop opens; `tone-ding-mid` on the wallpaper; `swipe-slow-soft` with the rocket; `pop-small-in` per finish;
`riser-1s-soft` into `appear-burst` for the confetti; `sting-bright-short` on the end card.

**Music.** `bright-118`, its drop as the battery figure lands and the confetti bursts (about 18.5 s).

**Recreate it**

1. Light a white seamless studio with one radial gradient (white in the middle, pale grey at the edges).
2. Land the greeting letter by letter with a spring, from above, out of a blur.
3. Build the laptop from boxes: a dark lid (rotated on a hinge with a CSS variable you tween from 0 to 1) and a
   silver base. Grow a wallpaper on its screen and fly something playful across it.
4. Show the finishes as an arch of closed lids, each turning on its own (scaleX by the cosine), names under them.
5. Count up one number that matters, with paper confetti in the finish colours as it lands.
6. One line, the name full width, the end card.

---

## 6. launch-glass

**Studied from:** Raycast's version 2 launch page (raycast.com/new): a dark page, a headline sharpening from a blur, a
tilted 3D glass launcher with command rows and an action bar, "Same shortcut. New everything.", a grid of feature
cards. Its film was not watched.

**Structure and timing**

| Time | Scene | Technique |
|------|-------|-----------|
| 0.3-3.4 | the opening line sharpens out of a blur, then lifts away | words, blur 28 → 0 |
| 3.4-12 | the glass panel swings in tilted and turns toward camera, a glint crossing it; the selection steps down four rows, each icon glowing as it's chosen; Return opens one and a confirmation slides down | CSS `rotateX`/`rotateY` from two tweened vars |
| 12-16.5 | "Same shortcut. New everything." over two keycaps that press | keycaps with a hard bottom shadow |
| 16.9-23 | six feature cards rise in a grid; a light sweeps across them | skewed gradient sweep per card |
| 23.2-25.5 | the closing line; a cursor moves to the Download button and presses it | SVG cursor |
| 26.4- | end card | `end-card` |

**Typography.** The tech scheme (tool-dark): opening line 128 px, panel rows 38 px, kinds and shortcuts 32 px,
card titles 42 px over 32 px lines. White and grey on near-black, one orange accent.

**Camera.** The panel turns from 28° by -18° to 6° by -3° over 5.6 s (`outCubic`) while pushing in 7%. The warm
glow behind everything breathes over the whole film.

**Transitions.** Blur in, blur out. Scenes rise in from below and leave upward or downward with a blur, never a hard
cut, so the film feels like one glass surface.

**Easing.** `outExpo` for arrivals, `outCubic` for the selection bar (0.28 s a step), `spring` for keycaps and the
button release, `inOutCubic` for the cursor and the sweep.

**Sound.** `whoosh-medium-soft` and `shimmer-short-soft` on the opening; `digital-power-up` as the panel arrives;
`click-hover-soft` per selection step; `keyboard-return-soft` and `tone-ding-mid` on Return; `click-button-firm` per
keycap; `pop-small-in` per card; `swipe-medium-soft` between scenes; `click-button-medium` on Download;
`sting-tech-short` on the end card.

**Music.** `tech-124`, its drop as the feature cards rise (about 17 s).

**Recreate it**

1. A near-black ground with a warm radial glow low in the frame.
2. A headline whose words sharpen out of a heavy blur, one after another.
3. A frosted panel (a translucent gradient, a hairline border, a backdrop blur) with a search row, six rows and an
   action bar. Tilt it with two CSS variables and tween them toward zero as it arrives.
4. Step a selection bar down the rows with a click per step, glowing each chosen icon; press Return, tint the
   selected row and slide down a one-line confirmation of what it did.
5. Show the shortcut on keycaps that press, under the line about it.
6. A grid of feature cards, one title and one line each, with a light sweeping across them.
7. The closing line, a cursor pressing Download, the end card.

---

## 7. launch-drop

**Studied from:** Nothing's site (nothing.tech) and its teaser for a December drop: a dot-matrix logo face, grey and
white with a red dot, a see-through product, light patterns on its back, a date, "Join the waitlist". Its hero
film would not play; the motion is built from the page and the brand's stills.

**Structure and timing**

| Time | Scene | Technique |
|------|-------|-----------|
| 0-1.4 | black; one red dot blinks three times; a faint dot grid fades up behind everything | `tl.set` on opacity |
| 1.4-4.6 | the name lights up on a diode panel, column by column | `led-sign` (static) |
| 4.8-13.6 | a two-frame white flash cuts to the device, which draws itself in hairlines; its ring of 36 glowing lights fills, breathes, chases, flickers | SVG drawn with `draw`, opacity per segment in `tl.fn` |
| 6.8-13 | three spec labels decode on leader lines | own scramble in `tl.fn` with `hash` |
| 13.6-20 | the date on the diode panel; a countdown ticks under it; a small red light blinks in the corner throughout | `led-sign`, a mono clock in `tl.fn` |
| 20.1- | end card, flipped to light | `end-card` |

**Typography.** Diode dots for the name and date; monospace capitals (JetBrains Mono) for specs (34 px), the clock
(72 px) and units (32 px). White, grey, one red dot.

**Camera.** None. The device turns 6° over its scene.

**Transitions.** Light on, light off: everything arrives by lighting up (diodes, ring segments, decoding letters)
and leaves by going dark. The end card flips the palette to light grey for the final beat.

**Easing.** Mostly linear and stepped (it's a machine): segment fills are counted, flicker is stepped at 14 Hz.
The device's arrival is `outExpo`, the hairlines `inOutCubic`.

**Sound.** `digital-blip-clear` per red blink; `digital-process-clear` as the name lights and `impact-light-firm`
when it's full; `digital-power-up` on the device; `digital-scan-subtle` per spec; `digital-scramble` and
`digital-glitch-subtle` under the chase and flicker; `click-tap-soft` per countdown second; `sting-tech-long` on the
end card.

**Music.** `teaser-96` (dark, tense), its drop as the date lights up on the sign; the process sounds are `free`.

**Recreate it**

1. Open on black with one blinking red dot.
2. Light the name on a diode panel (`led-sign`, static, no panel behind it, unlit diodes faint).
3. Draw a see-through device in hairlines (circles and a few inner shapes), then a ring of light segments.
4. Run the ring through four patterns: fill, breathe, chase, flicker. Decode spec labels beside it on leader lines.
5. Show the date on the diode panel and a countdown under it.
6. Flip to a light end card: "Join the waitlist" and the address.

---

## 8. launch-roundup

**Studied from:** Vercel's Ship 26 page (vercel.com/ship/2026): black, hairline grid, monospace capitals, a
"Just announced" list of eight launches, "Save the date". Its film is on YouTube and was not watched.

**Structure and timing**

| Time | Scene | Technique |
|------|-------|-----------|
| 0-2.4 | the hairline grid draws out from the centre; the event line types in mono | SVG paths with `draw`, sorted by distance |
| 2.4-6 | the title rises | `kinetic-title` |
| 6-21 | "Just announced": eight cards cut hard on every bar of the music (1.875 s at 128 BPM), each with its own coloured glow; the grid flashes and a line scans down on every cut; a counter and a bar of eight ticks | `film.show` cuts |
| 21.2- | "Save the date" and the next event; the end card | `kinetic-title`, `end-card` |

**Typography.** The tech scheme (lab-black): card names 140 px tight, lines 52 px grey, outlined index numbers 200 px
in mono, mono tags and headers 32 to 34 px. White on black.

**Camera.** None; the grid pushes in 6% across the film.

**Transitions.** Hard cuts on the beat between cards, with each card's parts sliding a short way in (`outExpo`
0.45 s) so the cut lands with energy. A tick of the progress bar fills under each card.

**Easing.** `outExpo` for every slide, linear for the bar and the grid.

**Sound.** `digital-scan-subtle` with the grid; `keyboard-typing-quick-short` under the event line;
`riser-1s-strong` into the first card; `click-snap-firm` with a quiet `whoosh-fast-soft` on every cut;
`boom-hit-soft` on "Save the date"; `sting-bold-short` on the end card.

**Music.** `drive-128` (energetic), its drop as the first card cuts in; each card is one bar of it (1.875 s), and the typing is `free`.

**Recreate it**

1. Draw a hairline grid out from the centre.
2. Type the event's name in mono and raise a title that says how many things shipped.
3. Cut hard between one card per launch on a fixed beat (2 s or so): a big number, the name, one line of four
   words or fewer, a tag. Keep a counter and a progress bar running across the cards.
4. Close on the next date and the end card.
