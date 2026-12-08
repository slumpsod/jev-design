// Terrain flyover: the camera glides low over rocky ground towards a ridge line that fades into haze, dust drifting in
// the wind, the sun low to one side; a title can rise over it. 3D, on the film's clock (core/stage3d.js), from the
// website library's noise-terrain-horizon.
//   await build(film, { palette: "desert", title: "Further than you think" }, { at: 0 });
import { stage3d, caption } from "../../core/stage3d.js";
import { mount as land } from "../../../features/noise-terrain-horizon/feature.js";

export const defaults = {
  palette: "dusk",              // dusk | snow | desert | night | mist
  dur: 7,                       // s on screen
  speed: 1,                     // how far it travels (1 = a calm glide)
  rise: false,                  // true: the camera climbs as it goes, the horizon opening up
  dust: 260,                    // drifting grains in the air (0 for none)
  kicker: "", title: "", line: "", place: "center",
  fadeIn: 0.5, fadeOut: 0.5,
  seed: 2,
};

const PALETTES = {
  dusk: { sky: "#e7a9b8", top: "#c9839a", low: "#ffd2c2", rock: "#6d4a5a", drift: "#f3b9b9", grain: "#ffffff", env: "sunset", fog: 0.022 },
  snow: { sky: "#c9d3e3", top: "#8f9bb3", low: "#e8edf5", rock: "#59606e", drift: "#f2f5fa", grain: "#ffffff", env: "sky", fog: 0.02 },
  desert: { sky: "#f0c78f", top: "#e09a55", low: "#ffe2b5", rock: "#a8643a", drift: "#f4c48a", grain: "#fff0d0", env: "sunset", fog: 0.018 },
  night: { sky: "#141a35", top: "#070a1c", low: "#2c3463", rock: "#1c2133", drift: "#3d4669", grain: "#c8d0ff", env: "night", fog: 0.03 },
  mist: { sky: "#a7b0ab", top: "#7f8a85", low: "#d3d9d4", rock: "#3e4743", drift: "#b9c2bd", grain: "#ffffff", env: "sky", fog: 0.045 },
};

export async function build(film, knobs = {}, { at = film.tl.end, parent = film.stage } = {}) {
  const k = { ...defaults, ...knobs }, d = k.dur, P = PALETTES[k.palette] || PALETTES.dusk, go = 9 * k.speed;
  const s = await stage3d(film, {
    at, dur: d, parent, background: P.sky, environment: P.env, envIntensity: 0.25, fog: P.fog, fadeIn: k.fadeIn, fadeOut: k.fadeOut, seed: k.seed,
    camera: [{ t: 0, pos: [-1.5, 1.4, 9 + go / 2], look: [0, 1.6, -20], fov: 44 },
             { t: d, pos: [1.5, k.rise ? 4.5 : 1.8, 9 - go / 2], look: [0, k.rise ? 2.4 : 1.8, -20], fov: 42 }],
    build: async rig => land(null, { rig, rock: P.rock, drift: P.drift, "sky-top": P.top, "sky-low": P.low, grains: k.dust,
      "grain-colour": P.grain, seed: k.seed, clearing: 0, rough: 0.9 }),
  });
  const c = caption(film, k, at + 1, s.end - 0.7, parent);
  return { end: s.end, shown: Math.max(c.shown, at + 1), el: s.box };
}
