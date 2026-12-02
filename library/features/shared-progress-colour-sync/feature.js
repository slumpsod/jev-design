// library/features/shared-progress-colour-sync/feature.js
//
// One number, three consumers: the same handoff ratio that moves the cloud also drives the WebGL colour
// uniform, the page's CSS custom properties and the ink of named DOM elements in the same frame - so the
// ground inverts from black to off-white while HTML and canvas cross together, and scrolling back unmorphs
// the whole page along the same path.
//
// Our own build of the technique described in library/sources/sites/newmix.yaml (study only - none of that
//   site's code, copy or assets are used). No library needed: the mixer is ours, mixing in linear light so
//   the midpoint does not go muddy the way an sRGB lerp does.
import { reducedMotion } from "../../demo-kit/kit.js";

export const defaults = {
  "progress-owner": "chapter-tween",    // | scrub | manual
  consumers: ["shader-uniform", "css-vars", "dom-colour"],
  "shader-uniform-name": "uColorMix",
  "css-var-names": ["--bg", "--ink", "--line"],
  "dom-targets": null,                  // a selector list of elements whose colour must invert
  "colour-from": ["#000000", "#ffffff"],// [ground, ink] of the dark chapter
  "colour-to": ["#f5f5f5", "#1a1a1a"], // [ground, ink] of the light chapter
  "interpolation-space": "perceptual",  // | srgb
  "mid-cross-guard": "hold-contrast",   // | none - the ink lags the ground so both stay readable mid-cross
  "hard-swap-at": 0.45,
  "contrast-floor": 3,
  "apply-per-frame": true,
  "snap-ends": 0.02,
  "also-drive": "colour-plus-geometry", // | colour-only - a shared offset the page can read as --sync-y
  "css-is-source": false,
  "section-scope": "handoff",           // | whole-page
  "at-chapter": 1,                      // which chapter index owns the light ground
  "announce": false,
  "debug-outline": false,
  "reduced-motion-mode": "instant-cut", // | follow-progress
};

const hex = (c) => {
  c = String(c).trim();
  if (c[0] === "#") {
    let h = c.slice(1);
    if (h.length === 3) h = h.split("").map((x) => x + x).join("");
    return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
  }
  const m = c.match(/[\d.]+/g);
  return m && m.length >= 3 ? m.slice(0, 3).map((x) => parseFloat(x) / 255) : [0, 0, 0];
};
const srgb2lin = (v) => (v <= 0.0404 ? v * 0.0773 : v >= 0.9366 ? 1 - 1.089 * Math.pow(1 - v, 1.5) : Math.pow(v, 2.2));
const lin2srgb = (v) => (v <= 0.0031 ? v * 12.92 : v >= 0.9599 ? 1 - 1.089 * Math.pow(1 - v, 1.5) : Math.pow(v, 1 / 2.2));
const mix = (a, b, t, perceptual) => {
  const out = [];
  for (let i = 0; i < 3; i++) {
    const x = perceptual ? srgb2lin(a[i]) : a[i], y = perceptual ? srgb2lin(b[i]) : b[i];
    let v = x + (y - x) * clamp(t, 0, 1);
    out.push(perceptual ? lin2srgb(v) : v);
  }
  return out;
};
const rgb = (c) => `rgb(${Math.round(clamp(c[0], 0, 1) * 255)} ${Math.round(clamp(c[1], 0, 1) * 255)} `
  + `${Math.round(clamp(c[2], 0, 1) * 255)})`;
const lum = (c) => 0.212 * c[0] + 0.715 * c[1] + 0.072 * c[2];
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const host = root && root.nodeType === 1 ? root : document.body;
  const fromBg = hex(k["colour-from"][0]), fromInk = hex(k["colour-from"][1]);
  const toBg = hex(k["colour-to"][0]), toInk = hex(k["colour-to"][1]);
  const fromLine = mix(fromBg, fromInk, 0.62, true), toLine = mix(toBg, toInk, 0.62, true);
  let els = [];
  const elsFor = () => {
    if (!k["dom-targets"]) return els;
    els = [...document.querySelectorAll(k["dom-targets"])];
    return els;
  };
  let raf = 0, current = 0, applied = 0, nBg = "--bg", nInk = "--ink", nLine = "--line";
  const write = (p) => {
    const lag = k["mid-cross-guard"] === "hold-contrast" ? 0.14 : 0;
    const bg = mix(fromBg, toBg, p, k["interpolation-space"] === "perceptual");
    const ink = mix(fromInk, toInk, clamp(p - lag, 0, 1), k["interpolation-space"] === "perceptual");
    const line = mix(fromLine, toLine, p, k["interpolation-space"] === "perceptual");
    [nBg, nInk, nLine] = k["css-var-names"];
    if (k["consumers"].includes("css-vars")) {
      host.style.setProperty(nBg, rgb(bg));
      host.style.setProperty(nInk, rgb(ink));
      host.style.setProperty(nLine, rgb(line));
      if (k["also-drive"] === "colour-plus-geometry")
        host.style.setProperty("--sync-y", (p * 100 - 100).toFixed(1) + "px");
    }
    if (k["consumers"].includes("dom-colour") && !k["css-is-source"]) {
      const tone = rgb(ink);
      elsFor().forEach((el) => { el.style.color = tone; });
    }
    if (k["consumers"].includes("shader-uniform")) window.jevCloud?.api?.setColourMix?.(p);
    if (k["debug-outline"]) host.style.outline = "1px solid rgba(255,0,0,.35)";
    current = p;
  };

  const read = () => {
    const j = window.jevChapters;
    if (!j) return k["progress-owner"] === "manual" ? applied : 0;
    if (k["progress-owner"] === "manual") return applied;
    const at = k["at-chapter"];
    let p;
    if (j.to === at && j.from !== at) p = j.progress;                      // arriving at the light chapter
    else if (j.from === at && j.to !== at) p = 1 - j.progress;             // leaving it, reversed
    else p = j.index >= at ? 1 : 0;                                       // holding a chapter's own ground
    if (k["section-scope"] === "handoff" && Math.abs(j.index - at) > 1) p = j.index >= at ? 1 : 0;
    if (k["snap-ends"] > 0 && (p < k["snap-ends"] || p > 1 - k["snap-ends"])) p = p < 0.5 ? 0 : 1;
    if (reducedMotion && k["reduced-motion-mode"] === "instant-cut")
      p = (k["hard-swap-at"] != null && p >= k["hard-swap-at"]) ? 1 : (p <= 1 - k["hard-swap-at"] ? 0 : p);
    return p;
  };

  if (k["apply-per-frame"]) {
    const tick = () => { raf = requestAnimationFrame(tick); write(read()); };
    raf = requestAnimationFrame(tick);
  } else write(read());

  const api = {
    value: () => current,
    set(p) { applied = clamp(p, 0, 1); write(current = applied); },
    update(next) {
      Object.assign(k, next);
      if (k["dom-targets"]) els = [...document.querySelectorAll(k["dom-targets"])];
      write(current);
    },
    destroy() {
      cancelAnimationFrame(raf);
      host.style.removeProperty(nBg); host.style.removeProperty(nInk); host.style.removeProperty(nLine);
    },
    state: "ready",
  };
  window.jevSync = api;
  return api;
}
