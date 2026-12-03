// library/features/glyph-cloud-morph-scrub/feature.js
// One cloud of points holds several arrangements (words, marks, cut-out pictures with their own colours) and one scroll
// value slides it from each to the next. Points leave in an order, bow on the way, and carry their colour across.
// Scrolling back takes the same road. Drives the homes of drag-mix-point-cloud, so the hand still stirs it throughout.
// Our own build of the technique read in library/sources/sites/newmix.yaml (study only). No library of its own.
import { sampleText, samplePath, sampleImage, fitLayout } from "../drag-mix-point-cloud/feature.js";
import { reducedMotion } from "../../demo-kit/kit.js";

export const defaults = {
  cloud: null,                          // the mounted drag-mix-point-cloud; empty = window.jevCloud.api
  shapes: [],                           // [{ text | path | src, width, height, x, y, colour, weight, font }] sizes and offsets in percent of the stage
  "word-text": "objects", "mark-source": null, "mark-view-box": [0, 0, 34, 34], // the short form: what the cloud holds now, or a mark, then a word
  "word-width": 60, "word-tracking": -0.02, "word-leading": 0.8,
  "sample-step": 3, "fill-density": 1, "sample-mode": "outline-plus-fill", // | outline | fill
  "progress-source": "sections",        // | chapter-tween (inner-scroller-chapters) | manual
  sections: "[data-cloud-shape]",       // one element per shape, in order, when sections drive it
  "hold": 0.35,                         // share of the distance between two sections a finished shape is held for
  "at-chapter": 1,
  "scrub-lag": 0.18,                    // seconds the cloud trails the scrollbar
  "morph-easing": "power2.in-out",      // | power3.out | sine.in-out | none
  "per-particle-lag": 0.45,             // share of the journey a point may start late by
  "travel-stagger-order": "random",     // | left-to-right | top-down | centre-out
  "travel-arc": "bow",                  // | straight | swirl | scatter
  "travel-spread": 90,                  // px the arc bows by
  "travel-map": "ordered",              // neighbours travel together | random: every point crosses the others
  "colour-mix-linked": true,            // also drives the cloud's own two-colour mix
  "hard-cut-at": 0.5,                   // reduced motion: where the next shape simply takes over
  "point-count-share": 1,               // the rest keep their first place
  "phone-sampling": "coarser",          // | same
  "alt-text": "", "poster-frame": null,
};
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const EASE = { "power2.in-out": p => p < .5 ? 2 * p * p : 1 - 2 * (1 - p) ** 2, "power3.out": p => 1 - (1 - p) ** 3, "power2.out": p => 1 - (1 - p) ** 2, "power4.out": p => 1 - (1 - p) ** 4, "sine.in-out": p => .5 - Math.cos(p * Math.PI) / 2, none: p => p };
const rgb = h => { const n = parseInt(String(h).replace("#", ""), 16); return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; };

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs }, host = root?.nodeType === 1 ? root : document.body, cloud = k.cloud || window.jevCloud?.api;
  let alt = null; if (k["alt-text"]) { alt = document.createElement("p"); alt.className = "gcms-alt"; alt.style.cssText = "position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);margin:0"; alt.textContent = k["alt-text"]; host.append(alt); }
  if (!cloud?.fields) { const note = document.createElement("p"); note.textContent = k["alt-text"] || k["word-text"]; if (k["poster-frame"]) { const im = new Image(); im.src = k["poster-frame"]; im.alt = note.textContent; note.replaceChildren(im); } host.append(note); alt?.remove(); return { state: "no-cloud", update() {}, setProgress() {}, destroy: () => note.remove() }; }
  const cache = new Map(); let stages = [], pos = 0, manual = 0, last = -1, off = null, dead = false;
  async function sample(s) {
    const key = JSON.stringify([s.text, s.path, s.src, s.weight, s.font, k["sample-step"], k["fill-density"], k["sample-mode"], k["word-tracking"], k["word-leading"], innerWidth < 700]); if (cache.has(key)) return cache.get(key);
    const step = k["sample-step"] * (innerWidth < 700 && k["phone-sampling"] === "coarser" ? 1.5 : 1) | 0 || 1, fill = k["sample-mode"] === "outline" ? 0 : k["sample-mode"] === "fill" ? 1 : k["fill-density"];
    const r = s.src ? await sampleImage({ src: s.src, step, fill, size: 560 }) : s.path ? samplePath({ d: s.path, step, fill, size: 520, viewBox: s.viewBox || k["mark-view-box"] }) : await sampleText({ text: s.text, step, fill, size: 460, weight: s.weight || 700, font: s.font || "", tracking: k["word-tracking"], leading: k["word-leading"] });
    cache.set(key, r); return r;
  }
  function seat(pos, colours, flat) { // one seat per point, spread evenly over the sample, in an order neighbours share
    const N = cloud.fields.count, m = pos.length / 2, at = new Uint32Array(N); let g = Math.max(1, Math.floor(m * .6180339)); const gcd = (a, b) => b ? gcd(b, a % b) : a; while (gcd(g, m) !== 1) g++;
    for (let i = 0; i < N; i++) at[i] = i * g % m;
    if (k["travel-map"] === "ordered") { let a = Infinity, b = -Infinity; for (let i = 0; i < pos.length; i += 2) { a = Math.min(a, pos[i]); b = Math.max(b, pos[i]); } const col = i => Math.floor((pos[i * 2] - a) / Math.max(1, b - a) * 40); at.sort((p, q) => col(p) - col(q) || pos[p * 2 + 1] - pos[q * 2 + 1]); }
    const x = new Float32Array(N), y = new Float32Array(N), c = new Float32Array(N * 3); for (let i = 0; i < N; i++) { const j = at[i], z = N > m ? 1.8 : 0; x[i] = pos[j * 2] + (Math.random() - .5) * z; y[i] = pos[j * 2 + 1] + (Math.random() - .5) * z; if (colours) c.set([colours[j * 3], colours[j * 3 + 1], colours[j * 3 + 2]], i * 3); else if (flat) c.set(flat, i * 3); }
    return { x, y, c: colours || flat ? c : null };
  }
  async function build() {
    const W = cloud.width, H = cloud.height, f = cloud.fields, list = k.shapes.length ? k.shapes : [k["mark-source"] ? { path: k["mark-source"], width: 18 } : { current: true }, { text: k["word-text"], width: k["word-width"] }], out = [];
    for (const s of list) {
      if (s.current) { out.push({ x: f.ax.slice(), y: f.ay.slice(), c: null }); continue; }
      const raw = await sample(s); if (dead) return; const fit = fitLayout({ positions: raw.positions.slice() }, { w: W * (s.width ?? k["word-width"]) / 100, h: H * (s.height ?? 70) / 100, x: W * (s.x || 0) / 100, y: H * (s.y || 0) / 100 });
      out.push(seat(fit.positions, raw.colours, s.colour ? rgb(s.colour) : null));
    }
    stages = out; if (stages[0].c) cloud.setLayout("A", (() => { const a = new Float32Array(f.count * 2); for (let i = 0; i < f.count; i++) { a[i * 2] = stages[0].x[i]; a[i * 2 + 1] = stages[0].y[i]; } return a; })(), stages[0].c); last = -1;
  }
  function target() {
    const n = stages.length - 1; if (n < 1) return 0;
    if (k["progress-source"] === "manual") return manual * n;
    if (k["progress-source"] === "chapter-tween") { const j = window.jevChapters, at = k["at-chapter"]; if (!j) return 0; return j.to === at && j.from !== at ? j.progress : j.from === at && j.to !== at ? j.to > at ? 1 : 1 - j.progress : j.index >= at ? 1 : 0; }
    const els = [...document.querySelectorAll(k.sections)]; if (els.length < 2) return 0; const mid = innerHeight / 2, c = els.map(e => { const r = e.getBoundingClientRect(); return r.top + r.height / 2; });
    if (mid <= c[0]) return 0; for (let i = 0; i < c.length - 1; i++) if (mid < c[i + 1]) { const p = (mid - c[i]) / (c[i + 1] - c[i]), h = clamp(k.hold, 0, .95) / 2; return Math.min(n, i + clamp((p - h) / (1 - h * 2), 0, 1)); } return n;
  }
  function drive(t, dt, f) {
    if (!stages.length) return; if (stages[0].x.length !== f.count) { build(); return; } const g = target(), slow = k["progress-source"] === "chapter-tween" || reducedMotion ? 0 : k["scrub-lag"]; pos += (g - pos) * (slow > 0 ? 1 - Math.exp(-dt / slow) : 1); if (Math.abs(g - pos) < .0004) pos = g;
    if (k["colour-mix-linked"] && !window.jevSync) cloud.setColourMix(clamp(pos / Math.max(1, stages.length - 1), 0, 1));
    if (pos === last) return; last = pos; const n = stages.length - 1, i0 = Math.min(Math.max(0, n - 1), Math.floor(pos)), A = stages[i0], B = stages[Math.min(n, i0 + 1)]; let p = pos - i0; if (reducedMotion) p = p >= k["hard-cut-at"] ? 1 : 0;
    const e = EASE[k["morph-easing"]] || EASE.none, lag = clamp(k["per-particle-lag"], 0, .95), order = k["travel-stagger-order"], arc = k["travel-arc"], sp = k["travel-spread"], W = cloud.width, H = cloud.height, N = Math.round(f.count * clamp(k["point-count-share"], .05, 1));
    for (let i = 0; i < N; i++) {
      const late = order === "left-to-right" ? clamp(A.x[i] / W + .5, 0, 1) : order === "top-down" ? clamp(A.y[i] / H + .5, 0, 1) : order === "centre-out" ? clamp(Math.hypot(A.x[i], A.y[i]) / (W * .4), 0, 1) : f.n[i], q = e(clamp((p - late * lag) / (1 - lag), 0, 1)), dx = B.x[i] - A.x[i], dy = B.y[i] - A.y[i]; let x = A.x[i] + dx * q, y = A.y[i] + dy * q;
      if (arc !== "straight" && q > 0 && q < 1) { const b = Math.sin(q * Math.PI) * sp, r = f.n[i] * 2 - 1; if (arc === "bow") { const l = Math.hypot(dx, dy) || 1; x += -dy / l * b * r; y += dx / l * b * r; } else if (arc === "swirl") { const a = q * 6.2832 + f.n[i] * .6; x += Math.cos(a) * b - 0; y += Math.sin(a) * b; } else { x += Math.cos(f.n[i] * 628) * b; y += Math.sin(f.n[i] * 628) * b; } }
      f.hx[i] = x; f.hy[i] = y; if (A.c && B.c) for (let c = 0; c < 3; c++) f.col[i * 3 + c] = A.c[i * 3 + c] + (B.c[i * 3 + c] - A.c[i * 3 + c]) * q;
    }
    if (A.c && B.c) f.colDirty = true; host.dispatchEvent(new CustomEvent("cloud:shape", { bubbles: true, detail: { position: pos, index: Math.round(pos) } }));
  }
  let rz = 0; const onResize = () => { clearTimeout(rz); rz = setTimeout(build, 180); }; addEventListener("resize", onResize);
  await build(); pos = target(); off = cloud.onFrame(drive);
  const api = { state: "ready", get position() { return pos; }, setProgress(p) { manual = clamp(p, 0, 1); }, async update(next = {}) { const rebuild = ["shapes", "word-text", "mark-source", "word-width", "word-tracking", "word-leading", "sample-step", "fill-density", "sample-mode", "travel-map"].some(n => n in next && String(next[n]) !== String(k[n])); Object.assign(k, next); if (rebuild) await build(); last = -1; }, destroy() { dead = true; off?.(); removeEventListener("resize", onResize); alt?.remove(); const f = cloud.fields; if (f) { f.hx.set(f.ax); f.hy.set(f.ay); } } };
  window.jevMorph = api; return api;
}
