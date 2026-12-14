# Round two: seven repos to learn from

December 2026. Read on GitHub only (READMEs, docs and key source through the GitHub API): nothing was cloned,
installed or run. Compared with what Pantheon has: the film engine (`library/motion/`: `motion.js`, `beat.js`,
`stage3d.js`, 50 pieces), `tools/render_motion.py` (with its reading-time and layout checks), `tools/sound.py`
and the sound library, `tools/beats.py` (beat grids for a client's track), `tools/music.py` (our own beds), grading
(`tools/grading.py`, `library/grades/`), the video editor (`tools/video_edit.py`) and the 3D pieces (stage3d,
particle-morph, model-spin, glass-ball, chrome-voxels, terrain-flyover).

What was built from it is listed at the end. Licences decide what we may take: MIT, ISC and Apache-2.0 allow
porting with credit (NOTICE.md); Lemo-Opuscar has no standard licence and Blender MCP is GPL-3.0, so from those two
we take ideas only and copy no text or code.

## 1. Lemo-Opuscar (lemomo-ai/lemo-opuscar; no standard licence: ideas only)

99 film styles for a coding agent. Each style is a `STYLE.md` "style prompt" plus a demo film made in code (canvas
and WebGL pages rendered frame by frame, scores from sample libraries, TTS narration). Two shared guides tell the
agent how to direct (`DIRECTOR.md`) and how to build (`TECHNIQUE.md`). The films (`lemo-opuscar-films`) are CC BY 4.0,
but we only looked at the gallery.

**Better than us**
- **A style is a written contract, in a fixed shape.** Every STYLE.md has the same sections: what it is (and is
  not), materials and rendering, colour logic, type, motion quality, camera grammar, sound palette, its native
  moves, the pitfalls of the medium, the engine, and how much it may vary. We have schemes (colours and fonts),
  looks (grades) and pieces, but nothing that says "a film in this style moves like this, sounds like this, and never
  does that". A worker asked for "a calm editorial film" has to invent the style each time.
- **Styles sorted by what the picture looks like** (15 families: documentary, painting, sketch, print, type, line
  diagrams, cartoons, games, film and tape, screens, light, 3D and miniature, instruments, data and maps), searchable
  by use (explainer, launch, news).
- **"Prove the look" before the film**: three style frames rendered with the real code, checked against the style,
  before the whole film is made. Our check renders the film and looks afterwards.
- **Directing rules we half have**: write the cue map on the music grid before animating; vary the pace (one
  acceleration, one held breath); "every visible action has a sound"; at least two real silences before the peak;
  sound as a transition (J- and L-cuts); a list of the failures seen most (subject too small, text on its own colour,
  subtitles over the subject, blank frames in transitions).
- **"Make a style your own"**: the agent sorts a style's traits into safe to change, changes its character, and
  can't change, before editing it.

**Already ours**: the reading-time check (`render_motion.py` measures every text's hold against its length), the
beat grid and sync, a film check with stills.

**Adopt**: style cards in our own words and shape, built on our pieces, schemes, looks, music and sounds; the
"three style frames first" step in the skill; the directing rules as checks or skill lines where they are not
already there.

**Skip**: their engine (we have ours), TTS and sample-library scoring (not ours to add here), image-generator
characters, and any of their text.

## 2. Manim (ManimCommunity/manim; MIT)

Mathematical animation in Python: scenes of "mobjects" (vector shapes), animations between them, LaTeX, graphs.

**Better than us**
- **Write and Create.** A shape or text is drawn as its outline first and then filled
  (`DrawBorderThenFill`, `Write`): the outline is the shape with no fill, drawn with `pointwise_become_partial` from 0
  to 1, then the fill is interpolated in. `Write` staggers the parts by their count (lag ratio `min(4 / n, 0.2)`, a
  run time of 1 s under 15 parts and 2 s above). Our `line-draw` draws strokes but nothing writes text or fills a
  shape after drawing it.
- **TransformMatchingTex / TransformMatchingShapes.** One equation becomes the next: parts with the same key (the
  same TeX token or the same shape) move to their new places, the rest fade out and in. This is the core move of
  every maths explainer ("x² + 2x = 3" becomes "x² + 2x − 3 = 0" with the shared terms sliding over). We have
  `word-swap` and `shape-morph`, nothing that keeps the shared parts of a line.
- **Axes and graphs.** `Axes`, `NumberPlane`, `plot(f)` drawn with Create, a dot that rides the curve through a
  `ValueTracker` and an updater, the area under a curve, a tangent line, labels that follow. Our `bar-chart` is the
  only chart.
- **Rate functions** named for what they do (`smooth`, `there_and_back`, `double_smooth`, `rush_into`).

**Adopt**: an `equation` piece (written in, then transformed into the next line keeping shared tokens) and a
`function-graph` piece (axes drawn, curves written, a tracer dot, area, tangent, labels), on our timeline, in HTML
and SVG, using our scheme colours.

**Skip**: LaTeX (a TeX install is too heavy for a worker; our equation pieces take a small markup for powers,
fractions and roots instead), the OpenGL renderer, 3D surfaces (stage3d covers 3D), Manim's own scene system.

## 3. pixelfx (patch-gg/pixelfx; MIT)

244 pixel-art effects (fire, explosions, magic, weather, UI, transitions, critters), each a small JS module that draws
into a low-resolution frame; a gallery, sprite-sheet export and a skill for making more.

**Better than us**
- **Palette ramps.** Every effect colours by a dark-to-bright ramp of 6-8 hex colours, hue-shifted (shadows cooler,
  highlights warmer), and any effect takes any ramp, resampled to its length, so a fire can burn blue. `at(ramp, t)`
  picks a step without blending (pixel art doesn't fade between colours); `blend` is only for light.
- **Two buffers: colour and light.** Opaque pixels in one, additive glow in the other, composited at the end: glow
  never darkens and never needs alpha sorting.
- **Simulations step at a fixed 120 Hz** whatever the frame rate, so an effect looks the same in a 24 fps film and a
  60 fps game. Our stage3d already steps at a fixed 1/60 s from the start; our 2D pieces are closed-form in t.
- **Acting**: an effect with a body has a wind-up before it, a freeze on contact (hit-stop, ~0.14 s), a shake, the
  target pushed back, and a recovery. "An effect on its own looks like a sticker."

**Adopt**: a `pixel-fx` piece: a low-resolution canvas scaled up with crisp pixels, effects drawn as a function of
time from a seed (fire, sparks, confetti, rain, snow, fireflies) and pixel transitions (iris, diamond wipe, blinds,
dissolve, CRT off), coloured by palette ramps with a light buffer added on top. The ramps are our own colours,
chosen by the same rule.

**Skip**: the 244 effects themselves (game VFX; most don't belong in a brand film), the character rig and acting
system (we have no characters), sprite sheets.

## 4. librosa (librosa/librosa; ISC)

The standard Python audio-analysis library.

**Better than us**
- **Onset detection** (`onset.onset_detect`): the onset envelope is normalised to 0-1, then peak-picked with
  settings found by a large search (a peak must be the maximum of the last 30 ms, at least 0.07 above the mean of
  the 100 ms around it, and 30 ms after the last onset), and each onset can be **backtracked** to the energy minimum
  before it, which is where a cut should go (a cut on the peak is late).
- **Harmonic/percussive separation** (`decompose.hpss`, Fitzgerald 2010): median-filter the spectrogram across time
  (harmonic: sustained) and across frequency (percussive: hits), and split it by soft masks. Onsets on the percussive
  part don't fire on chord changes or a sung vowel.
- **PLP** (predominant local pulse), for music whose tempo drifts, and recurrence-based segmentation.

**Already ours**: `tools/beats.py` is a numpy-only port (from editast, MIT) of the same methods librosa's beat
tracker uses: spectral-flux onset strength, an autocorrelation tempo with a prior, Ellis's dynamic programming,
and it adds downbeats, drops and sections. Our own beds (`tools/music.py`) also write their exact hits.

**What we lack**: the hits of a client's track. Its grid has beats and drops but no list of individual kicks,
snares and accents to put a cut or a slam on.

**Should we install librosa?** No, not now. It would bring scipy, numba (and llvmlite), soundfile, audioread,
pooch and scikit-learn: hundreds of MB and a JIT compile on first use, for two functions. Porting onset
peak-picking, backtracking and a light HPSS to numpy is about 100 lines, and it keeps `beats.py`'s rule that only
numpy and ffmpeg are needed. Reconsider if we want PLP for live, tempo-drifting music, or chroma and key detection.

**Adopt**: onsets with backtracking, on a percussive part split by median filtering, classed by band into kick,
snare and hat (see ShotCraft below), written into the grid as `hits` for any track, and read in films with
`film.hits()`.

## 5. Video ShotCraft (Vincentwei1021/video-shotcraft; Apache-2.0)

A Remotion skill that makes product promos: captures the product's pages, picks shots from 124 recipe cards (150
shots in 10 categories), storyboards, animates, cuts to the beat, adds sound design, checks frames, and exports an
MP4, an editable "Motion Workbench" timeline and a JianYing (CapCut CN) draft. The cards and references are
written in Chinese.

**Better than us**
- **Recipe cards for shots.** Each card: a one-line summary, what it is for, its length (with the hold before and
  after: "at least 30 frames of the wide shot before, 45 after to read the close-up"), its energy, the intent, the
  motion's core (eases, frames, values), a table of parameters with typical values **and what it feels like when
  you turn them** ("over 10 frames it reads as an ordinary push-in"), and known pitfalls ("never twice in a film").
  Our pieces' YAML has use-for and avoid lines, but no shots: a shot is a combination of pieces, camera and timing.
- **Hits by drum, each driving a kind of move.** Kick (40-160 Hz): impacts, slams; snare (150-500 Hz body plus
  1-3 kHz crack): a swap, a flash cut, a change of layout; hi-hat (6-14 kHz): how dense the small movements may be
  in that stretch. Detected on the percussive part.
- **Measure the cuts in the rendered film.** Re-run the beat grid on the film's own sound and compare every planned
  cut with the nearest beat: under 1.5 frames is ideal, over 3 frames must be fixed. A shift that is the same for
  every cut is the output's audio offset (AAC priming, about 1.3 frames at 30 fps), corrected once, never cut by cut.
  `beats.py --cuts` measures the distance of given moments from the beats; nothing measures a film's audio offset.
- **Sound design rules**: alternate two samples and step the volume down for a run of repeated sounds (no "machine
  gun"); the riser → impact → sparkle sentence for a shot that lands; place a sound by its peak, not its start (our
  sound kit already records each sound's sync point).
- **Grid fit by least squares** over all beats, and checking half and double tempo by where the kicks fall:
  `beats.py` already re-fits the tempo over all beats and tests half and double.

**Adopt**: shot recipe cards in our own words, for our pieces (`library/motion/SHOTS.md`); kick/snare/hat hits; an
output-offset and cut check on a rendered film; the no-machine-gun rule in physics and pixel effects that make many
sounds.

**Skip**: Remotion (we study it only), page capture (we have site import), the Motion Workbench (our app has its own
editor), JianYing export (a closed format for one market; an EDL or OTIO export would serve more editors if we want
one), Upload-Post publishing.

## 6. Blender MCP (ahujasid/mcp-for-blender; GPL-3.0: ideas only)

An add-on that runs a socket server inside a live Blender, and an MCP server that lets an LLM send it Python, look
at the scene, and import assets (Poly Haven, Sketchfab, Poly Pizza, and paid 3D generators).

**Better than us**
- **The model writes bpy itself**; the tools add only what Python can't do: **look** (viewport, camera, an
  auto-framed sheet of angles, an animation strip, wireframe or X-ray), a compact **scene summary** (one line an
  object), and asset import.
- **Safe mode**: each script is checked before it runs, and file, process, network and persistent code is blocked;
  the reason goes back to the model so it can fix the script.

**Our version, built differently**: no live socket and no add-on. A worker runs Blender in the background
(`blender -b --factory-startup`) on a script it wrote, checked first by our own safe-mode rules (an AST check: only
bpy, bmesh, mathutils and a few pure modules; no open, exec, eval or getattr; no file, add-on, preference, render or
handler operators; no file paths), while the tool itself does all the reading and writing; it saves a `.glb` for our 3D pieces
(model-spin and stage3d load glTF) and a sheet of angles to look at. Blender 4.2 is installed here; the tool says so
plainly when it isn't.

**Skip**: the paid generators, telemetry, remote connections, and every line of their code.

## 7. React Three Rapier (pmndrs/react-three-rapier; MIT)

React components for the Rapier physics engine (Rust compiled to WASM) in three.js scenes: rigid bodies, colliders
made from the meshes, instanced bodies, joints, sensors, collision events.

**Better than us**
- **Physics at all.** Our 3D pieces move by keyframes and noise; nothing falls, bounces, stacks or collides.
- **Colliders from the meshes** (`ball`, `cuboid`, `hull`), so adding physics to an object is one prop.
- **Collision events** with the contact force, which is exactly what a film needs to put a sound on every impact.
- **A fixed time step** for a deterministic world (the README warns that a varying step is not deterministic).

**Adopt**: a small physics world of our own, baked once from the start at a fixed 1/120 s step (so any frame is the
same picture every time, whatever order the film asks for them): spheres and boxes, gravity, a floor and walls, restitution and friction, sleep, and contact
events turned into film sounds (with the no-machine-gun rule). A `physics-drop` piece on it: things fall into the
frame, pile up and settle (balls, blocks, the letters of a word).

**Skip**: Rapier itself for now. Its WASM build is deterministic and far more capable (joints, hulls, CCD), and
Apache-2.0, so it could replace our solver behind the same piece later if films need stacks of many boxes; that
means vendoring a 1-2 MB WASM file, which wasn't to be downloaded in this round.

## What was built (branch `research-round2`)

| What | Where | From | Checked |
|---|---|---|---|
| Hits for any track: a percussive part by median filtering, onsets peak-picked and backtracked, classed kick/snare/hat by band, written into every grid; `film.hits({ kind, from, to, every })` | `tools/beats.py` (`hits`), `library/motion/core/motion.js`, `tools/music.py` (`drum_hits`: our beds' exact drums), `library/music/*/grid.json` | librosa (ISC), ShotCraft (Apache-2.0) | synthetic drums exact to 5 ms; on our six beds against their real drums: kick recall 0.73 / precision 0.79, hat 0.81 / 0.92, snare 0.37 / 0.51 (weak: claps rarely stand out); tuned on those same beds |
| A rendered film's audio offset (the AAC priming) | `tools/beats.py --offset TRACK --at --from` | ShotCraft | a 40 ms delay measured to within 4 ms in a test; not yet run on a rendered film |
| Manim's rate functions as eases (`smooth`, `thereAndBack`, `doubleSmooth`, `rushInto`, `rushFrom`, `inOutSine`) | `library/motion/core/motion.js` | Manim (MIT) | used by the new pieces |
| `equation`: written in (outline, then fill), then into the next line with shared symbols moving over | `library/motion/pieces/equation/` | Manim (MIT) | preview rendered and looked at |
| `function-graph`: axes and grid, curves drawn, a tracer with a readout, area, tangent, points | `library/motion/pieces/function-graph/` | Manim (MIT) | preview rendered and looked at |
| `pixel-fx`: low-res effects (fire, sparks, explosion, confetti, rain, snow, fireflies) and transitions (iris, diamond, blinds, dither, CRT off), palette ramps, a light buffer | `library/motion/pieces/pixel-fx/` | pixelfx (MIT) | preview rendered and looked at |
| A rigid-body world (spheres, boxes, floor, walls, friction, bounce), baked at 1/120 s, impacts turned into spaced, quieter-in-a-run sounds; `physics-drop` on it (letters land and read, or a pile of balls and blocks) | `library/motion/core/physics.js`, `library/motion/pieces/physics-drop/` | react-three-rapier (MIT), ShotCraft's sound rule | node tests (rest, determinism, walls, a 3-box stack, sound spacing); preview rendered and looked at |
| 17 shot recipe cards (opening, product, numbers, transitions, rhythm, ending) | `library/motion/SHOTS.md` | ShotCraft's card shape, our text | a test checks every piece, sound and bed they name exists |
| 6 style cards in a 10-part shape, and how to make one your own; the film skill reads one and renders style stills first | `library/motion/styles/`, `skills/film.md` | Lemo-Opuscar's idea, our text | same test; not yet used by a worker |
| Blender in the background: a safety check of the worker's script, a fresh factory scene, glTF, .blend, a six-angle look sheet on the 4080, a scene summary | `tools/blender.py` | Blender MCP's idea, our own code | 18 refusals tested; a real run (a bevelled, animated cup) on Blender 4.2 in 10 s on the 4080 |
