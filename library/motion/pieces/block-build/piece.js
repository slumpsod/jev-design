// Block build: rough stone blocks fly in and set themselves into a dome with a tunnel, a ring, a tower or a wall,
// lit from inside, on rocky ground under a soft sky, while the camera swings slowly round it. 3D, on the film's clock
// (core/stage3d.js), from the website library's block-assembly and noise-terrain-horizon.
//   await build(film, { shape: "ring", title: "Built to last" }, { at: 0 });
import { stage3d, caption } from "../../core/stage3d.js";
import { mount as blocks } from "../../../features/block-assembly/feature.js";
import { mount as land } from "../../../features/noise-terrain-horizon/feature.js";

export const defaults = {
  shape: "dome",                // dome | ring | tower | wall
  colour: "#5d616b",            // the blocks
  glow: "#e9f3ff",              // the light inside
  frost: 0.22,                  // 0..1 pale dust on the blocks' tops
  ground: true,                 // rocky ground and a sky; false: a flat background colour
  palette: "dusk",              // the ground and sky: dusk | snow | desert | night
  background: "#ffb9a6",        // the sky colour when ground is false
  dur: 7,                       // s on screen
  swing: 24,                    // deg the camera travels round it
  kicker: "", title: "", line: "", place: "bottom-left",
  fadeIn: 0.3, fadeOut: 0.4,
  seed: 3,
};

const PALETTES = {
  dusk: { sky: "#ffb9a6", top: "#ff9d8a", low: "#ffd9b8", rock: "#c86a5a", drift: "#ffb5a0", grain: "#fff3d0", env: "studioWarm" },
  snow: { sky: "#c9d3e3", top: "#8f9bb3", low: "#e8edf5", rock: "#59606e", drift: "#f2f5fa", grain: "#ffffff", env: "sky" },
  desert: { sky: "#f0c78f", top: "#e09a55", low: "#ffe2b5", rock: "#a8643a", drift: "#f4c48a", grain: "#fff0d0", env: "sunset" },
  night: { sky: "#1b2140", top: "#0d1128", low: "#39406b", rock: "#262b3d", drift: "#4d5577", grain: "#c8d0ff", env: "night" },
};

export async function build(film, knobs = {}, { at = film.tl.end, parent = film.stage } = {}) {
  const k = { ...defaults, ...knobs }, d = k.dur, P = PALETTES[k.palette] || PALETTES.dusk;
  const tall = { tower: 2.2, wall: 1.1 }[k.shape] || 1.3, r = 8.2, a0 = -k.swing / 2 * Math.PI / 180, a1 = k.swing / 2 * Math.PI / 180;
  const orbit = a => [Math.sin(a) * r, tall + 1.4, Math.cos(a) * r];
  const s = await stage3d(film, {
    at, dur: d, parent, background: k.ground ? P.sky : k.background, environment: P.env, envIntensity: 0.35, fog: k.ground ? 0.02 : 0,
    fadeIn: k.fadeIn, fadeOut: k.fadeOut, seed: k.seed,
    camera: [{ t: 0, pos: orbit(a0), look: [0, tall, 0], fov: 38 }, { t: d, pos: orbit(a1), look: [0, tall, 0], fov: 36 }],
    build: async rig => {
      const out = [];
      if (k.ground) out.push(await land(null, { rig, rock: P.rock, drift: P.drift, "drift-amount": 0.75, rough: 0.4, ridge: 7, "sky-top": P.top,
        "sky-low": P.low, grains: 60, "grain-colour": P.grain, sun: 1.6, "sky-light": 0.7, seed: k.seed }));
      out.push(await blocks(null, { rig, station: 0, at: [0, 0, 0], shape: k.shape, colour: k.colour, "core-colour": k.glow, frost: k.frost,
        "pointer-lift": 0, seed: k.seed }));
      return out;
    },
  });
  const c = caption(film, k, at + 2.4, s.end - 0.6, parent);
  return { end: s.end, shown: Math.max(c.shown, at + 2.8), el: s.box };
}
