# Swiss grid

1. **What it is.** Type does the work: big flush-left headlines on a strict grid, one signal colour, every move on
   the beat. Announcements, design-led brands, editorial. Not cosy, not glossy: no 3D glamour, no gradients.
2. **Scheme and type.** `letterpress`, `acid-white` or `zinc`; one grotesque display face, tight tracking (-0.02em),
   headlines 140-200 px, flush left (`place: "left"` / `"top-left"`).
3. **Colour logic.** Black on white; the accent only for a rule, a number, or one word. A full accent frame at most
   once (a `wipe-transition` panel).
4. **Look.** No grade on graphics; photos `mono-contrast` at 0.6 when used.
5. **Motion.** Snappy: `outExpo` and `inOutExpo`, 0.4-0.6 s; text rises from behind masks (`kinetic-title`
   `style: "rise"`). Cuts land on beats and bars (`film.bar(n)`).
6. **Camera.** Still. Movement comes from type and panels, never from the frame.
7. **Sound.** `bright-118` (or a client's track with a clear grid). Kicks drive cuts; a crisp tick per word swap.
8. **Native moves.** `kinetic-title`, `word-swap`, `marquee-band`, `wipe-transition` (`style: "slats"`), `bar-chart`,
   `stat-counter` (`style: "roll"`). Shots: title-slam (without the shake), hits-montage, hidden-cut, lockup-and-call.
9. **Never.** Centred everything; more than two type sizes on a screen; drop shadows; bouncy eases (`outBack`,
   `spring`); pixel effects.
10. **Varies.** Safe: scheme, accent, bed. Character: eases (slower makes it editorial, not Swiss). Fixed: the grid,
    flush-left type, one accent.
