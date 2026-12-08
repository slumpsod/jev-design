// Jellyfish: one to three soft jellyfish drift in a deep tank, bells pulsing, ruffled arms and long threads trailing a
// beat behind, the water washing between two blues; a calm, living backdrop for a line or two. 3D, on the film's clock
// (core/stage3d.js), from the website library's drifting-jellyfish and dot-dome-ground.
//   await build(film, { count: 3, title: "Breathe out" }, { at: 0 });
import { stage3d, caption } from "../../core/stage3d.js";
import { mount as jelly } from "../../../features/drifting-jellyfish/feature.js";

export const defaults = {
  count: 3,                     // 1 to 3
  colour: "#ff7ac6", core: "#ff4d5e", rim: "#fff2fb", deep: "#7a5cff",   // the bell, its centre, its edge, the inside
  water: "#0b1f8f",             // the tank
  beat: 0.42,                   // strokes a second
  dur: 7,                       // s on screen
  kicker: "", title: "", line: "", place: "bottom-left",
  fadeIn: 0.6, fadeOut: 0.6,
  seed: 3,
};

export async function build(film, knobs = {}, { at = film.tl.end, parent = film.stage } = {}) {
  const k = { ...defaults, ...knobs }, d = k.dur, tall = film.h > film.w;
  const SPOT = tall ? [[0.2, 0.9, 0, 0.8], [-1.1, 1.7, -2.6, 0.5], [1.1, -0.2, -1.6, 0.4]]
    : [[0.9, 0.95, 0, 1], [-2.6, 1.35, -2.6, 0.62], [3.3, 0.4, -1.6, 0.5]];
  const s = await stage3d(film, {
    at, dur: d, parent, background: k.water, environment: "none", shadows: false, fadeIn: k.fadeIn, fadeOut: k.fadeOut, seed: k.seed,
    camera: [{ t: 0, pos: [0, -0.3, tall ? 11 : 8.6], look: [0, 0.4, 0], fov: 34 }, { t: d, pos: [0, 0.2, tall ? 10.4 : 8], look: [0, 0.6, 0], fov: 34 }],
    build: async rig => Promise.all(SPOT.slice(0, Math.max(1, Math.min(3, k.count))).map((p, i) => jelly(null, {
      rig, at: p.slice(0, 3), size: 0.95 * p[3], seed: k.seed + i, beat: k.beat * [1, 0.8, 1.25][i], tilt: 6 + [0, 9, -12][i],
      colour: k.colour, "core-colour": k.core, "rim-colour": k.rim, "deep-colour": k.deep, opacity: 0.85, click: "none" }))),
  });
  const c = caption(film, { ink: "#ffffff", ...k }, at + 1.2, s.end - 0.7, parent);
  return { end: s.end, shown: Math.max(c.shown, at + 1.2), el: s.box };
}
