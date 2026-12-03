// library/features/velocity-bend-planes/feature.js
// Surfaces that bow while something is being turned and flatten when it stops, with a slow breath at rest. It patches
// the vertex stage of any three.js material: patch(shader, index) inside onBeforeCompile, then feed(speedX, speedY, dt).
// three.js (MIT). Described in library/sources/sites/k95.yaml (study only); code ours.
import { reducedMotion } from "../../demo-kit/kit.js";
export const defaults = {
  "depth-strength": 0.22, "bend-h": 1, "bend-v": 1, "arch-mode": "single-sine", // single-sine | linear-ramp | two-lobe | twist
  "speed-full": 0.05,              // the speed that counts as a full bend
  "velocity-decay": 0.9, "idle-amplitude": 0.02, "idle-frequency": 2.2, "idle-speed": 0.35, "per-panel-phase": "by-index", // by-index | uniform | random
};
const MODE = { "single-sine": 0, "linear-ramp": 1, "two-lobe": 2, twist: 3 };
export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs }, U = { uBH: { value: 0 }, uBV: { value: 0 }, uBT: { value: 0 }, uBD: { value: 0 }, uBI: { value: 0 }, uBF: { value: 0 }, uBM: { value: 0 } }; let h = 0, v = 0;
  const sync = () => { U.uBD.value = k["depth-strength"]; U.uBI.value = reducedMotion ? 0 : k["idle-amplitude"]; U.uBF.value = k["idle-frequency"]; U.uBM.value = MODE[k["arch-mode"]] || 0; }; sync();
  const clamp = (x) => Math.max(-1, Math.min(1, x));
  return { ok: true, uniforms: U, get h() { return h; }, get v() { return v; },
    patch(s, i = 0) { const ph = k["per-panel-phase"] === "uniform" ? 0 : k["per-panel-phase"] === "random" ? Math.random() * 6.28 : i * 1.7; Object.assign(s.uniforms, U, { uBP: { value: ph } });
      s.vertexShader = "uniform float uBH,uBV,uBT,uBD,uBI,uBF,uBM,uBP;\n" + s.vertexShader.replace("#include <begin_vertex>", `#include <begin_vertex>
        { float sx = sin(uv.x * 3.14159), sy = sin(uv.y * 3.14159), ax = sx, ay = sy;
          if (uBM > .5 && uBM < 1.5) { ax = uv.x * 2. - 1.; ay = uv.y * 2. - 1.; } else if (uBM > 1.5 && uBM < 2.5) { ax = sin(uv.x * 6.28318); ay = sin(uv.y * 6.28318); } else if (uBM > 2.5) { ax = (uv.x - .5) * (uv.y - .5) * 4.; ay = ax; }
          transformed.z += uBD * (uBH * ax + uBV * ay); transformed.x += uBD * .5 * uBH * (sy - .5); transformed.y += uBD * .5 * uBV * (sx - .5);
          transformed.z += uBI * (sin(uv.x * uBF + uBT + uBP) + sin(uv.y * uBF * 1.4 - uBT * 1.2 + uBP * 2.)); transformed.x += uBI * .35 * sin(uv.y * uBF * 2. + uBT + uBP); }`); },
    feed(x, y, dt = .016) { const g = reducedMotion ? 0 : 1, e = 1 - Math.pow(k["velocity-decay"], dt * 120); h += (clamp(x / k["speed-full"]) * g - h) * e; v += (clamp(y / k["speed-full"]) * g - v) * e; U.uBH.value = h * k["bend-h"]; U.uBV.value = v * k["bend-v"]; U.uBT.value += dt * k["idle-speed"] * 6.28; },
    update(n) { Object.assign(k, n); sync(); }, destroy() {} };
}
