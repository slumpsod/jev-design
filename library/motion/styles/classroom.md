# Classroom

1. **What it is.** A patient explainer: one idea at a time on a clean board, written in front of the viewer, each step
   left on screen long enough to follow. Maths, science, "how it works", lessons. Not a sales film: nothing sells,
   nothing slams.
2. **Scheme and type.** `blueprint-paper` (light) or `ink-press`; one display face for formulas and titles, the body
   face for notes. Titles in sentence case, 96-130 px; notes 34-40 px.
3. **Colour logic.** Ink for everything; the accent only for the unknown, the answer, or the one curve that matters.
   Never two accents.
4. **Look.** No grade (it's a board, not footage). A faint `background-field` grid (strength 0.2-0.3).
5. **Motion.** Things are written or drawn in (`equation` write, `line-draw`, curves drawn), never flown in. Eases
   `inOutCubic`, `smooth`; 0.7-1.2 s per move. Holds generous: (letters / 15 + 1.5) s at least, 2 s after a result.
6. **Camera.** Still. At most a slow push (2-3% over a scene) on a graph while the tracer runs.
7. **Sound.** `calm-84` low (gain -4 dB), or none. Soft taps (`click-tap-soft`) on each step; no whooshes, no impacts.
   Silence before the answer.
8. **Native moves.** `equation`, `function-graph`, `line-draw`, `steps-timeline`, `highlight-sweep` (`style: "circle"`),
   `bullet-list`. Shots: write-the-formula, graph-the-change, point-and-name, breath.
9. **Never.** A step that's wrong; more than one new idea on screen; text that leaves before it's read; glitch,
   pixel effects, camera shake.
10. **Varies.** Safe: scheme (any light paper scheme), bed, pace (0.7-1.2 s moves). Character: adding photos or 3D
    (keep them diagrams, not glamour shots). Fixed: written-in motion, one idea at a time.
