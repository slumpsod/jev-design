// Wipe transition: coloured panels sweep across the whole frame to change scene. It returns `cover`, the moment the
// frame is fully covered: cut the old scene off and the new one on at that time (film.show), and nothing jumps.
//   const w = await build(film, { colours: ["var(--accent)", "var(--ink)"] }, { at: 4 });
//   film.show(sceneA, 0, w.cover); film.show(sceneB, w.cover);
import { css } from "../../core/motion.js";

export const defaults = {
  colours: ["var(--accent)", "var(--surface)"],   // one panel per colour, the last one on top
  direction: "left",            // left (panels travel left to right) | right | up | down
  dur: 0.9,                     // s for the whole wipe
  skew: 0,                      // deg of slant on the panels' edges (e.g. 12 for a diagonal wipe)
};

css("wipe-transition", `.wt{position:absolute;inset:0;pointer-events:none;z-index:50}
.wt-panel{position:absolute;inset:-10%}`);

export async function build(film, knobs = {}, { at = film.tl.end, parent = film.stage } = {}) {
  const k = { ...defaults, ...knobs }, tl = film.tl;
  const box = film.add(`<div class="wt">${k.colours.map(c => `<div class="wt-panel" style="background:${c}"></div>`).join("")}</div>`, parent);
  const panels = [...box.children];
  const horiz = k.direction === "left" || k.direction === "right";
  const sign = k.direction === "left" || k.direction === "up" ? 1 : -1;
  const span = horiz ? film.w * 1.3 : film.h * 1.3;
  const half = k.dur / 2, gap = Math.min(0.08, half / (panels.length + 1));
  panels.forEach((p, i) => {
    const key = horiz ? "x" : "y";
    tl.set(p, { [key]: -sign * span, skewX: k.skew }, { at: 0 });
    tl.to(p, { [key]: [-sign * span, 0] }, { at: at + i * gap, dur: half, ease: "inOutCubic" });
    tl.to(p, { [key]: sign * span }, { at: at + half + (panels.length - 1 - i) * gap + gap, dur: half, ease: "inOutCubic" });
  });
  const cover = at + (panels.length - 1) * gap + half;
  return { cover, end: at + half + panels.length * gap + half, el: box };
}
