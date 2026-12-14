# Film styles

A style is a contract for how a whole film looks, moves and sounds, so two films in one style feel made by the same
hand, and a worker asked for "a calm explainer" doesn't invent a style from nothing. Each card says the same things,
in the same order:

1. **What it is, and what it is not.** One paragraph, and the films it suits.
2. **Scheme and type.** A scheme from `library/schemes.yaml` (colours and fonts) and how type is used.
3. **Colour logic.** What the accent is for, and what never takes it.
4. **Look.** A grade from `library/grades/` (or none) and its strength; textures.
5. **Motion.** Eases, speeds, how things arrive and leave.
6. **Camera.** What moves the frame, and how much.
7. **Sound.** A bed from `library/music/MUSIC.md`, the kinds of sound effects, where it goes quiet.
8. **Native moves.** The pieces and shots (`SHOTS.md`) that belong to the style.
9. **Never.** The mistakes that break it.
10. **How much it may vary.** Which settings a brief may change, and what changes the style's character.

Pick one with the brief's mood and audience, read the card before writing the film, and follow it unless the brief
says otherwise. Before the whole film, render two or three stills of its key moments
(`python tools/render_motion.py film.html --stills 2,6,11`) and check them against the card.

**Making a style your own** (a client's brand): copy the closest card to the film's folder, then sort its lines
into three: safe to change (the scheme's colours, the fonts, the pace within its range, the bed), changes its
character (the motion's eases, the look, the camera), and can't change without becoming another style (what it is,
its native moves). Change the first freely, the second on purpose, the third never: pick another style instead.

The idea of a written style for each film, and of sorting what may change, comes from Lemo-Opuscar
(lemomo-ai/lemo-opuscar); the cards are our own.

| Style | For | Scheme | Bed |
|---|---|---|---|
| [classroom](classroom.md) | explainers, lessons, maths and science | blueprint-paper, ink-press | calm-84 |
| [swiss-grid](swiss-grid.md) | announcements, design-led brands, editorial | letterpress, acid-white | bright-118 |
| [arcade](arcade.md) | playful launches, games, kids' brands, events | poster-pop, glow-shelf | playful-108 |
| [glass-launch](glass-launch.md) | tech and product launches, premium hardware | midnight-pro, night-blue | tech-124 |
| [documentary](documentary.md) | founders' stories, testimonials, causes | sand-studio, warm-kitchen | calm-84 |
| [data-desk](data-desk.md) | results, reports, numbers, news-like updates | lab-black, ticker-noir | teaser-96 |
