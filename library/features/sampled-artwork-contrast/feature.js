// library/features/sampled-artwork-contrast/feature.js
// Text that sits on a picture picks its own ink. The picture is drawn small into a canvas, the luminance of its left
// and right halves (or the whole) is averaged, and above the threshold the ink is dark, below it light; the result is
// written as --ink-left / --ink-right (and --ink) on a target so a status bar, a caption or a nav pill can follow.
// Results are cached per picture. Pictures from another origin must allow CORS, or the tone override is used.
// No library; code ours (studied: fr-foldfolio).

export const defaults = {
  "sample-grid": 4, "derivative-width": 64, threshold: 0.6, "luma-formula": "weighted", "ink-dark": "#111111", "ink-light": "#ffffff", // weighted | average
  "per-half": true, "tone-override": "auto", "transition-time": 0.3, target: null, // auto | light | dark
};
const cache = new Map();

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs }, target = k.target || root;
  target.style.setProperty("--ink-transition", k["transition-time"] + "s");
  const lum = (r, g, b) => (k["luma-formula"] === "weighted" ? .2126 * r + .7152 * g + .0722 * b : (r + g + b) / 3) / 255;
  async function measure(src) {
    if (cache.has(src)) return cache.get(src);
    const p = new Promise((res) => { const im = new Image(); im.crossOrigin = "anonymous"; im.onload = () => { try { const w = k["derivative-width"], h = Math.max(1, Math.round(w * im.naturalHeight / im.naturalWidth)), c = document.createElement("canvas"); c.width = w; c.height = h; const x = c.getContext("2d", { willReadFrequently: true }); x.drawImage(im, 0, 0, w, h);
      const half = (x0, x1) => { let s = 0, n = 0; const g = k["sample-grid"]; for (let gy = 0; gy < g; gy++) for (let gx = 0; gx < g; gx++) { const px = Math.floor(x0 + (x1 - x0) * (gx + .5) / g), py = Math.floor(h * (gy + .5) / g / 3), d = x.getImageData(px, py, 1, 1).data; s += lum(d[0], d[1], d[2]); n++; } return s / n; };
      res({ left: half(0, w / 2), right: half(w / 2, w), all: half(0, w) }); } catch { res(null); } }; im.onerror = () => res(null); im.src = src; });
    cache.set(src, p); return p;
  }
  const ink = (l) => (k["tone-override"] === "light" ? k["ink-light"] : k["tone-override"] === "dark" ? k["ink-dark"] : l > k.threshold ? k["ink-dark"] : k["ink-light"]);
  async function from(srcLeft, srcRight) {
    const a = srcLeft ? await measure(srcLeft) : null, b = srcRight ? await measure(srcRight) : a;
    const L = a ? (k["per-half"] && !srcRight ? a.left : a.all) : .3, R = b ? (k["per-half"] && !srcRight ? b.right : b.all) : .3;
    target.style.setProperty("--ink-left", ink(L)); target.style.setProperty("--ink-right", ink(R)); target.style.setProperty("--ink", ink((L + R) / 2)); return { left: L, right: R };
  }
  return { ok: true, from, measure, update(n) { Object.assign(k, n); } };
}
