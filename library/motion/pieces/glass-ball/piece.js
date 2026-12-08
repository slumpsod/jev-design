// Glass ball: a sphere of bevelled glass tiles flies together in front of a word, the word bending and splitting
// into colour through every tile; mid-way a hand sweeps past and knocks tiles loose, and they float home. 3D, on the
// film's clock (core/stage3d.js), from the website library's glass-tile-ball.
//   await build(film, { word: "Halden", title: "Slow coffee, done properly." }, { at: 0 });
import { cssColour } from "../../core/motion.js";
import { stage3d, textPlane, caption } from "../../core/stage3d.js";
import { mount as glassBall } from "../../../features/glass-tile-ball/feature.js";

export const defaults = {
  word: "Jev",                  // the word behind the glass, bent by it ("" for none; \n for two lines)
  wordColour: "var(--ink)",
  background: "var(--accent)",
  tint: "#ffffff",              // the glass's tint
  dur: 6,                       // s on screen
  knock: true,                  // a hand sweeps across mid-way and knocks tiles loose
  turn: 8,                      // deg a second the ball turns
  kicker: "", title: "", line: "",   // words over the scene ("" for none)
  place: "bottom-left",         // where the words go: bottom-left | bottom | center | top-left
  fadeIn: 0, fadeOut: 0.4,      // s
  seed: 5,
};

export async function build(film, knobs = {}, { at = film.tl.end, parent = film.stage } = {}) {
  const k = { ...defaults, ...knobs }, d = k.dur, hit = d * 0.45;
  const s = await stage3d(film, {
    at, dur: d, parent, background: k.background, environment: "none", shadows: false, fadeIn: k.fadeIn, fadeOut: k.fadeOut, seed: k.seed,
    camera: [{ t: 0, pos: [0, 0.35, 12.5], look: [0, 0.35, 0], fov: 34 }, { t: d, pos: [0.9, 0.6, 11.2], look: [0, 0.35, 0], fov: 34 }],
    pointer: k.knock ? t => t > hit && t < hit + 0.9 ? [-0.7 + (t - hit) / 0.9 * 1.4, 0.05] : null : null,
    build: async rig => {
      const longest = Math.max(...String(k.word).split("\n").map(l => l.length));   // the word fits inside the ball
      if (k.word) textPlane(rig, k.word, { size: Math.min(2, 6.4 / Math.max(1, longest)), colour: cssColour(k.wordColour), at: [0, 0, -3] });
      return glassBall(null, { rig, tint: k.tint, turn: k.turn, seed: k.seed });
    },
  });
  const c = caption(film, k, at + 1.8, s.end - 0.6, parent);
  return { end: s.end, shown: Math.max(c.shown, at + 2), el: s.box };
}
