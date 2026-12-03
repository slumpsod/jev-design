// library/features/frame-time-pixel-ratio-governor/feature.js
// Built from the technique recorded in library/sources/sites/twomuch.yaml (study only - none of that site's code
// is used here). Plain JS: no third-party library, so nothing to license beyond the study note.
//
// The canvas buys frames by giving up pixels. Frame deltas are pushed into a ring buffer, a trimmed mean is
// compared against two bounds with a dead band between them, and the drawing buffer's pixel ratio steps by
// `step` until the mean returns to the band. Sharpness gives, the frame rate does not. This module owns no
// clock: the page calls step(dt) from its single rAF (the same one that steps the physics and the camera),
// and hands the renderer in as a wiring handle so the buffer can be re-issued in the same frame.
export const defaults = {
  "buffer-size": 60,               // frames in the measurement window (about a second)
  "trim-edges": 2,                // extremes dropped before averaging
  "slow-bound-ms": 20,            // above this mean: drop the ratio (the studied 20)
  "fast-bound-ms": 10,            // below this mean: raise it (the studied 10)
  step: 0.2,                        // size of one resolution move
  "min-ratio": 0.8,               // below this, hairlines and small type stop surviving
  "max-ratio": 2,
  "govern-targets": "main-only",   // | all-canvases | none
  "skip-first-frames": 30,        // load must not force the floor
  cooldown: 60,                   // frames of waiting after a change
  "recompute-resolution-constants": true,
  "hud-attribute": false,         // writes the live ratio to data attributes for HUDs and tests
  "css-size-holds": true,         // the canvas keeps its CSS footprint, so nothing reflows
  // wiring, not design knobs:
  renderer: null,                 // a three renderer handle (zero-g-physics-collage returns one)
  canvases: null,                 // explicit canvas list; null = discover them
  ratio: null,                    // start here instead of measuring (null = devicePixelRatio clamped)
  onRatioChange: null,            // (ratio) => {} - re-issue hairline widths, blur radii, sprite sizes
};

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const html = document.documentElement;

  // ---- decide which canvases are governed, and leave small auxiliary ones alone ----
  let targets = [];
  if (k["govern-targets"] !== "none") {
    targets = k.canvases ||
      [...document.querySelectorAll("canvas")].filter(c => !c.classList.contains("ftprg-aux"));
    if (k["govern-targets"] === "main-only" && targets.length > 1) {
      targets = targets.slice().sort((a, b) => (b.clientWidth * b.clientHeight) - (a.clientWidth * a.clientHeight)).slice(0, 1);
    }
  }
  if (!targets.length && k.renderer) targets = [k.renderer.domElement];
  if (!targets.length) {                       // nothing to govern: report honestly instead of guessing
    html.dataset.pixelRatioGovernor = "off";
    return { update(next) { Object.assign(k, next); }, step: () => false, state: () => ({ ratio: 1, targets: 0 }), destroy() {} };
  }

  let ratio = k.ratio != null ? k.ratio
    : Math.min(Math.max(window.devicePixelRatio || 1, k["min-ratio"]), k["max-ratio"]);

  const buf = new Float64Array(Math.max(3, k["buffer-size"] | 0));
  let n = 0, filled = 0, waited = k["skip-first-frames"] | 0, cool = 0, mean = 0, changed = 0;

  function applyRatio() {                                            // pay the cost in the same frame
    changed++;
    for (const c of targets) {
      const w = c.clientWidth || c.width, h = c.clientHeight || c.height;
      if (k.renderer) {
        k.renderer.setPixelRatio(ratio);
        k.renderer.setSize(w, h, k["css-size-holds"] !== false);   // updateStyle:false keeps the CSS footprint
      } else {
        c.width = Math.max(1, Math.round(w * ratio));
        c.height = Math.max(1, Math.round(h * ratio));
      }
    }
    if (k["hud-attribute"]) {
      html.dataset.pixelRatio = ratio.toFixed(2);
      html.dispatchEvent(new CustomEvent("ftprg:ratio", { detail: { ratio, changed } }));
    }
    if (typeof k.onRatioChange === "function") k.onRatioChange(ratio);   // hairlines, blur radii, point sizes
    return true;
  }

  function step(dtMs) {
    if (waited > 0) { waited--; return false; }                 // load frames never move the ratio
    buf[n] = dtMs; n = (n + 1) % buf.length; if (filled < buf.length) filled = buf.length;
    if (cool > 0) { cool--; return false; }
    if (filled < Math.max(4, k["buffer-size"] | 0)) return false;
    // trimmed mean: one hitchy frame (GC, the first frames) must not trigger anything
    const s = [...buf].slice(0, filled).sort((a, b) => a - b);
    const trim = Math.min(k["trim-edges"] | 0, Math.floor(filled / 2));
    const core = s.slice(trim, filled - trim);
    mean = core.reduce((a, b) => a + b, 0) / core.length;
    if (mean > k["slow-bound-ms"] && ratio > k["min-ratio"]) {
      ratio = Math.max(k["min-ratio"], +(ratio - k.step).toFixed(3)); applyRatio(); cool = k.cooldown | 0; return true;
    }
    if (mean < k["fast-bound-ms"] && ratio < k["max-ratio"]) {
      ratio = Math.min(k["max-ratio"], +(ratio + k.step).toFixed(3)); applyRatio(); cool = k.cooldown | 0; return true;
    }
    return false;                    // the dead band between the bounds is deliberate: no oscillation
  }

  const onResize = () => { if (targets.length) applyRatio(); };   // a resize re-issues the buffer at the live ratio
  addEventListener("resize", onResize);
  if (k["hud-attribute"]) html.dataset.pixelRatio = ratio.toFixed(2);

  let timer = null;                                            // only for the "time" trigger without a page clock
  if (k["no-page-clock"]) {                                          // demos may drive it from its own loop
    let last = performance.now();
    timer = setInterval(() => { const t = performance.now(); step(t - last); last = t; }, 16);
  }

  return {
    update(next) {
      Object.assign(k, next);
      if (k["govern-targets"] === "none") { targets = []; html.dataset.pixelRatioGovernor = "off"; }
      if (next && next.ratio != null) { ratio = Math.min(Math.max(k.ratio, k["min-ratio"]), k["max-ratio"]); applyRatio(); }
      return ratio;
    },
    step,
    state: () => ({ ratio: +ratio.toFixed(3), mean: +mean.toFixed(2), changes: changed, targets: targets.length }),
    governor: () => ratio,                          // read this wherever a hairline or sprite size is computed
    destroy() {
      removeEventListener("resize", onResize);
      clearInterval(timer);
      if (k["hud-attribute"]) { delete html.dataset.pixelRatio; delete html.dataset.pixelRatioGovernor; }
    },
  };
}
