// library/features/generated-grain-tile/feature.js
// A fine printed grain made at load, never downloaded: a seeded generator paints a small square of grey noise on an
// offscreen canvas, the canvas becomes a data-URI PNG, and that tile repeats over the page on one fixed layer
// (or one layer per [data-grain] band). Fixing the seed makes the grain identical on every load; the optional
// jitter steps the layer between a few whole-pixel offsets for a film wobble. No library; code ours (studied:
// fr-nikastern).

export const defaults = {
  "tile-size": 180, seed: 1, contrast: 40, opacity: 0.12, "blend-mode": "normal", // normal | overlay | soft-light | multiply
  inset: 140, "pixel-scale": 1, tint: "", scope: "whole-document", // whole-document | per-section
  "animate-jitter": false, "jitter-frames": 6, "jitter-ms": 90, "z-index": 2147482000,
};

function mulberry(a) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

export function tile(k) {
  const s = Math.max(8, Math.round(k["tile-size"] / k["pixel-scale"])), c = document.createElement("canvas"); c.width = c.height = s;
  const g = c.getContext("2d"), im = g.createImageData(s, s), r = mulberry(k.seed), C = k.contrast;
  const t = /^#[0-9a-f]{6}$/i.test(k.tint || "") ? [1, 3, 5].map((i) => parseInt(k.tint.slice(i, i + 2), 16) / 255) : [1, 1, 1];
  for (let i = 0; i < s * s; i++) { const v = 128 + (r() * 2 - 1) * C; im.data[i * 4] = v * t[0]; im.data[i * 4 + 1] = v * t[1]; im.data[i * 4 + 2] = v * t[2]; im.data[i * 4 + 3] = 255; }
  g.putImageData(im, 0, 0); return c.toDataURL("image/png");
}

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs }, scope = root?.nodeType === 1 ? root : document, css = document.createElement("style"); document.head.append(css);
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let layers = [], url = "", jT = 0, f = 0;
  function build() {
    layers.forEach((l) => l.remove()); layers = [];
    if (k.scope === "per-section") for (const s of scope.querySelectorAll("[data-grain]")) { if (getComputedStyle(s).position === "static") s.style.position = "relative"; const l = document.createElement("div"); l.className = "grain-tile is-band"; l.setAttribute("aria-hidden", "true"); if (s.dataset.grain) l.style.opacity = s.dataset.grain; s.append(l); layers.push(l); }
    else { const l = document.createElement("div"); l.className = "grain-tile"; l.setAttribute("aria-hidden", "true"); document.body.append(l); layers.push(l); }
  }
  function style() {
    url = tile(k);
    css.textContent = `.grain-tile{position:fixed;inset:-${k.inset}px;z-index:${k["z-index"]};pointer-events:none;background:url(${url}) 0 0/${k["tile-size"]}px ${k["tile-size"]}px repeat;image-rendering:${k["pixel-scale"] > 1 ? "pixelated" : "auto"};opacity:${k.opacity};mix-blend-mode:${k["blend-mode"]}}.grain-tile.is-band{position:absolute;inset:0;z-index:0}@media print{.grain-tile{display:none}}`;
  }
  function jitter() {
    clearInterval(jT); layers.forEach((l) => (l.style.transform = ""));
    if (!k["animate-jitter"] || reduced) return;
    const offs = Array.from({ length: k["jitter-frames"] }, (_, i) => [Math.round(Math.sin(i * 2.3) * 40), Math.round(Math.cos(i * 1.7) * 40)]);
    jT = setInterval(() => { if (document.hidden) return; const [x, y] = offs[f++ % offs.length]; layers.forEach((l) => (l.style.transform = `translate(${x}px,${y}px)`)); }, k["jitter-ms"]);
  }
  build(); style(); jitter();
  return {
    ok: true, layers, get src() { return url; },
    update(n) { const re = "scope" in n && n.scope !== k.scope; Object.assign(k, n); if (re) build(); style(); jitter(); },
    destroy() { clearInterval(jT); layers.forEach((l) => l.remove()); css.remove(); },
  };
}
