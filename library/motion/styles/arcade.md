# Arcade

1. **What it is.** Loud, playful and a bit retro: chunky pixels, things that fall and bounce, confetti, the
   satisfaction of a game. Playful launches, games, kids' brands, events, a sale. Not for anything serious,
   premium or sad.
2. **Scheme and type.** `poster-pop` or `glow-shelf`; a heavy display face, big (150-200 px), short words. `scramble-text`
   with `font: "mono"` for scores and codes.
3. **Colour logic.** Saturated: the accent plus pixel palette ramps (`pixel-fx` `palette: "gold"`, `"magic"`,
   `"toxic"`); the background stays dark so effects glow.
4. **Look.** `punchy` at 0.5 on photos; `film-texture` off; a `tv-static` burst between chapters.
5. **Motion.** Bouncy: `outBack`, `spring`, `outElastic` on arrivals; 0.3-0.5 s; impacts freeze for a beat before
   the next move (hold 0.15 s on a hit, then go).
6. **Camera.** A shake on the big hit (8-14 px, once or twice a film), quick 4-6% punch-ins on kicks.
7. **Sound.** `playful-108`, or `tech-124` for a game; every visible action has a sound: impacts on landings, pops on
   arrivals, `celebration-confetti` on confetti. Physics impacts make their own.
8. **Native moves.** `physics-drop`, `pixel-fx` (sparks, confetti, diamond and crt-off transitions), `scramble-text`,
   `stat-counter`, `glitch`, `word-swap`. Shots: physics-reveal, count-up-slam, diamond-cut, confetti-finish,
   crt-off.
9. **Never.** Two effects at once; an effect without a sound; small text; more than one camera shake in 5 s.
10. **Varies.** Safe: scheme, palette ramps, bed, which effects. Character: dropping the pixel effects (then it's just
    loud). Fixed: playful bounce, sound on every action.
