# Glass launch

1. **What it is.** A premium product reveal: dark space, glass and chrome in real 3D, light sweeping over a name,
   a slow build to one drop. Tech and product launches, hardware, an AI feature. Not chatty: few words, big moments.
2. **Scheme and type.** `midnight-pro` or `night-blue`; a clean geometric display face, light weight for titles,
   generous tracking on kickers (0.16em).
3. **Colour logic.** Near-black and white; the accent as light (a rim, a sweep, a glow), never as a flat fill.
4. **Look.** `cool-night` at 0.4 on any footage; 3D scenes with the `studio` or `night` environment.
5. **Motion.** Slow and smooth: `inOutCubic`, `smooth`, 0.9-1.5 s; things emerge from dark or blur (`kinetic-title`
   `style: "blur"`), never bounce.
6. **Camera.** Slow orbits and pushes in 3D (stage3d camera keys over 5-8 s); one fast move at the drop.
7. **Sound.** `tech-124` with its drop on the product's first full view (`film.music(..., { drop })`); risers into
   reveals, deep impacts (`impact-deep-soft`) only at the drop and the logo.
8. **Native moves.** `glass-ball`, `model-spin`, `particle-morph`, `orbit-cards`, `logo-sting` (`sweep: true`),
   `noise-dissolve`. Shots: logo-on-the-beat, point-and-name over `model-spin`, breath, lockup-and-call.
9. **Never.** Pixel effects, confetti, physics piles; bright backgrounds; more than one 3D scene on screen at once;
   text over a busy 3D scene without a scrim.
10. **Varies.** Safe: scheme (any dark one), the model, the bed's drop time. Character: a light background (it becomes
    a showroom film). Fixed: slow motion, light as the accent, one drop.
