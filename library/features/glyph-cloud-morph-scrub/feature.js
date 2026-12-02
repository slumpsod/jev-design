// library/features/glyph-cloud-morph-scrub/feature.js
//
// One cloud of points holding two arrangements at once - a mark and a word - slid between them by a single
// scroll value. Points travel from the mark's outline to the lettering with a small per-particle lag and
// a whole-letter jitter, the same value can flip the cloud's colour, and scrolling back unmorphs along
// the identical path.
//
// Our own build of the technique described in library/sources/sites/newmix.yaml (study only - none of that
//   site's hard-coded path arrays, code, copy or fonts are used; the outlines here are sampled by us from
//   whatever text and mark the design hands in).
// Sampling is shared with the cloud it drives: import { sampleText, samplePath } from the drag cloud, so a
//   fix to the sampler reaches both. Requires window.jevCloud (mount the drag cloud first); it writes the
//   cloud's homes each frame and reads the ratio from window.jevChapters.
import { sampleText, samplePath } from "../drag-mix-point-cloud/feature.js";
import { reducedMotion, coarsePointer } from "../../demo-kit/kit.js";

export const defaults = {
  "mark-source": null,                  // authored SVG path data (our own mark) for arrangement A
  "mark-view-box": [0, 0, 34, 34],
  "word-text": "objects",               // the thing the mark becomes: one or two short words
  "word-lines": 1,
  "word-tracking": -0.02,
  "sample-step": 4,
  "sample-mode": "outline-plus-fill",   // | outline | fill
  "fill-density": 0.35,
  "fonts-ready-gate": true,
  "progress-source": "chapter-tween",   // | scrub | manual
  "scrub-range": [0, 1],
  "morph-easing": "power3.out",
  "per-particle-lag": 0.06,             // fraction of the travel each particle may trail by
  "letter-jitter-px": 6,                // whole letters offset, not individual dots
  "travel-arc": "straight",             // | sine | swirl
  "travel-stagger-order": "random",     // | left-to-right | centre-out
  "colour-mix-linked": true,
  "hard-cut-at": 0.5,
  "reverse-on-scroll-up": true,
  "settled-then-physics": true,
  "poster-frame": null,                 // a still of the finished arrangement, for the light build
  "alt-text": "",                       // the cloud is decorative type; the word has to exist as text
  "point-count-share": 1,
  "phone-sampling": "coarser",          // | poster
  "word-width": 60,                     // percent of the viewport width the word is sized to
  "at-chapter": 1,
};

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const EASES = {
  "power3.out": (p) => 1 - Math.pow(1 - p, 3),
  "power2.out": (p) => 1 - Math.pow(1 - p, 2),
  "power4.out": (p) => 1 - Math.pow(1 - p, 4),
  "sine.in-out": (p) => Math.sin((p - 0.5) * Math.PI) * 0.5 + 0.5,
  "none": (p) => p,
};
const easeFor = (name) => EASES[name] || EASES["power3.out"];

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const cloud = window.jevCloud?.api, fields = window.jevCloud?.fields;
  if (!cloud || !fields) {                            // no cloud to drive: publish the alt text and stop
    const host = root && root.nodeType === 1 ? root : document.body;
    const note = document.createElement("p");
    note.className = "glyph-cloud-morph-scrub-poster";
    note.textContent = k["alt-text"] || k["word-text"];
    if (k["poster-frame"]) note.style.setProperty("--poster", `url(${k["poster-frame"]})`);
    host.appendChild(note);
    return { update: () => {}, destroy: () => note.remove(), state: "no-cloud" };
  }

  // ---- sample the two arrangements (A may already be set by the page; the mark is optional here)
  const phone = window.innerWidth < 700;
  const step = phone && k["phone-sampling"] === "coarser" ? k["sample-step"] * 2 : k["sample-step"];
  if (k["fonts-ready-gate"] && document.fonts) { try { await document.fonts.ready; } catch (e) {} }
  const fit = (arr, targetW) => {                      // scale sampled points to the design's word width
    let min = Infinity, max = -Infinity;
    for (let i = 0; i < arr.length; i += 2) { min = Math.min(min, arr[i]); max = Math.max(max, arr[i]); }
    const w = Math.max(1, max - min), s = targetW / w;
    const cx = (min + max) / 2;
    for (let i = 0; i < arr.length; i += 2) { arr[i] = (arr[i] - cx) * s; arr[i + 1] *= s; }
    return { min: min * s, max: max * s, w: targetW };
  };
  const fillD = k["sample-mode"] === "outline" ? 0 : k["sample-mode"] === "fill" ? 1 : k["fill-density"];

  const sampleB = async () => {
    const rows = String(k["word-text"]).split("\n").slice(0, Math.max(1, k["word-lines"]));
    const size = Math.round(Math.min(window.innerHeight * 0.5, window.innerWidth * 0.6));
    const s = await sampleText({ text: rows, tracking: k["word-tracking"], step, fill: fillD, size, lines: k["word-lines"] });
    fit(s.positions, window.innerWidth * clamp(k["word-width"], 10, 95) / 100);
    return s.positions;
  };
  const A = k["mark-source"] ? (() => {
    const s = samplePath({ d: k["mark-source"], step, fill: fillD, size: 340, viewBox: k["mark-view-box"] || [0, 0, 34, 34] });
    fit(s.positions, window.innerWidth * 0.16);
    return s.positions;
  })() : null;

  const B = await sampleB();
  if (A) cloud.setLayout("A", A);
  cloud.setLayout("B", B);

  // ---- whole-letter jitter buckets: the sampled x range is split by letter count, offsets are authored per
  //     bucket so a letter moves as one piece rather than dissolving into dust
  const letters = Math.max(1, String(k["word-text"]).replace(/\s|\n/g, "").length);
  const bx = (() => { let min = Infinity, max = -Infinity; for (let i = 0; i < B.length; i += 2) { min = Math.min(min, B[i]); max = Math.max(max, B[i]); } return [min, max]; })();
  let seed = 7;
  const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
  const jitX = [], jitY = [];
  for (let i = 0; i < letters; i++) { jitX.push((rnd() - 0.5) * 2 * k["letter-jitter-px"]); jitY.push((rnd() - 0.5) * 2 * k["letter-jitter-px"] * 0.6); }
  const bucketOf = (x) => clamp(Math.floor((x - bx[0]) / Math.max(1e-3, (bx[1] - bx[0]) / letters)), 0, letters - 1);

  // ---- the ratio
  const ease = easeFor(k["morph-easing"]);
  const share = clamp(k["point-count-share"], 0.1, 1);
  const f = fields;
  const progress = () => {
    if (k["progress-source"] === "manual") return api?.manual ?? 0;
    const j = window.jevChapters;
    if (!j) return 0;
    const at = k["at-chapter"];
    let p = 0;
    if (j.to === at && j.from !== at) p = j.progress;
    else if (j.from === at && j.to !== at) p = k["reverse-on-scroll-up"] ? 1 - j.progress : 1;
    else p = j.index >= at ? 1 : 0;
    const [a, b] = k["scrub-range"];
    p = clamp((p - a) / Math.max(0.001, b - a), 0, 1);
    if (reducedMotion) p = p >= k["hard-cut-at"] ? 1 : 0;
    return p;
  };

  const order = k["travel-stagger-order"];
  const off = (p) => {
    const e = ease(p);
    for (let i = 0; i < f.count; i++) {
      if (i >= f.count * share) continue;             // the ambient remainder keeps its arrival shape
      const lag = clamp(e * (1 + k["per-particle-lag"]) - f.n[i] * k["per-particle-lag"], 0, 1);
      const t = k["per-particle-lag"] > 0 && order === "left-to-right"
        ? clamp(e * (1 + k["per-particle-lag"]) - (f.ax[i] - bx[0]) / Math.max(1, bx[1] - bx[0]) * k["per-particle-lag"], 0, 1)
        : k["per-particle-lag"] > 0 && order === "centre-out"
          ? clamp(e * (1 + k["per-particle-lag"]) - Math.abs(f.ax[i]) / Math.max(1, bx[1]) * k["per-particle-lag"], 0, 1)
          : lag;
      const g = ease(t);
      const bk = bucketOf(f.bx[i]);
      let ax = 0, ay = 0;
      if (k["travel-arc"] === "sine") ay = Math.sin(Math.PI * g) * -22;
      else if (k["travel-arc"] === "swirl") { const a = Math.PI * g; ax = Math.cos(a) * 30 * (1 - g); ay = Math.sin(a) * -34 * (1 - g); }
      f.hx[i] = f.ax[i] + (f.bx[i] + jitX[bk] + ax - f.ax[i]) * g;
      f.hy[i] = f.ay[i] + (f.by[i] + jitY[bk] + ay - f.ay[i]) * g;
    }
  };

  let raf = 0;
  const tick = () => {
    raf = requestAnimationFrame(tick);
    const p = progress();
    off(p);
    if (k["colour-mix-linked"] && !window.jevSync) cloud.setColourMix(p);
  };
  raf = requestAnimationFrame(tick);

  const onResize = () => {                       // resize-remap: re-sample the outlines (the correct path)
    if (k["resize-remap"] === "resample") {
      sampleB().then((arr) => {
        cloud.setLayout("B", arr);
        bx[0] = Infinity; bx[1] = -Infinity;
        for (let i = 0; i < arr.length; i += 2) { bx[0] = Math.min(bx[0], arr[i]); bx[1] = Math.max(bx[1], arr[i]); }
      });
    }
  };
  if (k["resize-remap"] === "resample") { window.addEventListener("resize", onResize); }

  const api = {
    state: "ready",
    value: () => (window.jevChapters ? (window.jevChapters.index >= k["at-chapter"] ? 1 : 0) : 0),
    manual: null,
    update(next) { Object.assign(k, next); },
    setProgress(p) { api.manual = clamp(p, 0, 1); },
    destroy() {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", onResize);
      for (let i = 0; i < f.count; i++) { f.hx[i] = f.ax[i]; f.hy[i] = f.ay[i]; }   // hand the homes back
      window.jevCloud?.api?.setLayout?.("B", new Float32Array(f.count * 2));
    },
  };
  window.jevMorph = api;
  return api;
}
