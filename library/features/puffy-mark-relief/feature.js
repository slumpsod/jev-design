// library/features/puffy-mark-relief/feature.js
// A word blown up like a cushion: fat letters melted into one form, with loops to hang it by, lit as pale clay. It is
// drawn once from a distance field on a canvas, so any font works and there is no mesh to make. Show the picture, or
// hand api.src to a 3D scene as a flat piece. No library. Code ours (studied: twomuch).
export const defaults = {
  "text": "loosely", "font": "'Pacifico', cursive", "weight": 400, "lines": 1, "size": 260, "letter-spacing": -4, "line-height": 0.82, "skew": -0.06,
  "puff": 46,                           // px added round the letters: more melts them together
  "height": 62,                         // how far in from the edge the rounding reaches, px
  "letters": 0.35,                      // how far the letters still show inside the cushion, 0..1
  "loops": 3, "loop-size": 62, "loop-seed": 4,
  "colour": "#ececeb", "shade": "#b9bab9", "light": "#ffffff", "contrast": 0.62, "light-angle": 235, "gloss": 0.3,
  "as": "img",                          // img | none
};
function edt(f, W, H) { // squared distance to the nearest zero (Felzenszwalb and Huttenlocher)
  const INF = 1e12, n = Math.max(W, H), v = new Int32Array(n), z = new Float64Array(n + 1), g = new Float64Array(n), d = new Float64Array(n);
  const one = (len) => { let q = 0; v[0] = 0; z[0] = -INF; z[1] = INF; for (let i = 1; i < len; i++) { let s; do { s = ((g[i] + i * i) - (g[v[q]] + v[q] * v[q])) / (2 * i - 2 * v[q]); } while (s <= z[q] && --q > -1); q++; v[q] = i; z[q] = s; z[q + 1] = INF; } q = 0; for (let i = 0; i < len; i++) { while (z[q + 1] < i) q++; d[i] = (i - v[q]) ** 2 + g[v[q]]; } };
  for (let x = 0; x < W; x++) { for (let y = 0; y < H; y++) g[y] = f[y * W + x]; one(H); for (let y = 0; y < H; y++) f[y * W + x] = d[y]; }
  for (let y = 0; y < H; y++) { for (let x = 0; x < W; x++) g[x] = f[y * W + x]; one(W); for (let x = 0; x < W; x++) f[y * W + x] = d[x]; }
  return f;
}
const hex = (c) => { const x = document.createElement("canvas").getContext("2d"); x.fillStyle = c; const s = x.fillStyle; return [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16)); };
function blur(z, W, H, R, passes = 3) { const b = new Float32Array(W * H), n = 2 * R + 1; for (let p = 0; p < passes; p++) { for (let y = 0; y < H; y++) { let s = 0; for (let x = -R; x < W; x++) { if (x + R < W) s += z[y * W + x + R]; if (x - R > 0) s -= z[y * W + x - R - 1]; if (x >= 0) b[y * W + x] = s / n; } } for (let x = 0; x < W; x++) { let s = 0; for (let y = -R; y < H; y++) { if (y + R < H) s += b[(y + R) * W + x]; if (y - R > 0) s -= b[(y - R - 1) * W + x]; if (y >= 0) z[y * W + x] = s / n; } } } }

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs }, host = root?.nodeType === 1 ? root : null; let img = null, url = "", run = 0;
  const api = { ok: true, src: "", w: 0, h: 0, async update(n) { Object.assign(k, n); await draw(); }, destroy() { img?.remove(); URL.revokeObjectURL(url); } };
  async function draw() {
    const mine = ++run, f = `${k.weight} ${k.size}px ${k.font}`; await document.fonts.load(f, k.text).catch(() => {}); if (mine !== run) return;
    const words = k.lines > 1 ? k.text.split(" ") : [k.text], m = document.createElement("canvas").getContext("2d"); m.font = f; m.letterSpacing = k["letter-spacing"] + "px";
    const L = k["loop-size"], tw = Math.max(...words.map((w) => m.measureText(w).width)), pad = k.puff + (k.loops ? L * 1.3 : 0) + 10, lh = k.size * k["line-height"];
    const W = Math.ceil(Math.max(k.size * .6, tw) + pad * 2), H = Math.ceil(lh * (words.length - 1) + k.size * 1.15 + pad * 2), c = document.createElement("canvas"); c.width = W; c.height = H; const x = c.getContext("2d", { willReadFrequently: true });
    const text = (grow) => { x.save(); x.font = f; x.letterSpacing = k["letter-spacing"] + "px"; x.textAlign = "center"; x.textBaseline = "middle"; x.lineJoin = x.lineCap = "round"; x.translate(W / 2, H / 2); x.rotate(k.skew); words.forEach((w, i) => { const y = (i - (words.length - 1) / 2) * lh; if (grow) { x.lineWidth = grow * 2; x.strokeText(w, 0, y); } x.fillText(w, 0, y); }); x.restore(); };
    const dist = (inside) => { const px = x.getImageData(0, 0, W, H).data, a = new Float64Array(W * H); for (let i = 0; i < W * H; i++) a[i] = (px[i * 4 + 3] > 127) === inside ? 1e12 : 0; return edt(a, W, H); };
    text(0); const core = dist(false);            // how far each pixel is outside the letters
    x.clearRect(0, 0, W, H); text(k.puff);
    const px = x.getImageData(0, 0, W, H).data; let s = k["loop-seed"] * 48271 % 2147483647; const r = () => (s = s * 48271 % 2147483647) / 2147483647;
    for (let i = 0; i < k.loops; i++) { const a = -1.5 + i / Math.max(1, k.loops) * 6.283 + (r() - .5) * .6; let R = Math.max(W, H), hx, hy; do { R -= 2; hx = W / 2 + Math.cos(a) * R; hy = H / 2 + Math.sin(a) * R; } while (R > 10 && !(hx > 0 && hy > 0 && hx < W && hy < H && px[((hy | 0) * W + (hx | 0)) * 4 + 3] > 127)); x.lineWidth = L * .56; x.beginPath(); x.arc(hx + Math.cos(a) * L * .2, hy + Math.sin(a) * L * .2, L * .68, 0, 7); x.stroke(); }
    const inn = dist(true), z = new Float32Array(W * H), hR = k.height;
    for (let i = 0; i < W * H; i++) { const d = Math.sqrt(inn[i]); if (d <= 0) continue; const e = Math.min(1, d / hR), dome = Math.sqrt(1 - (1 - e) ** 2) * hR, q = Math.min(1, Math.sqrt(core[i]) / (k.puff * .9)); z[i] = dome * (1 - k.letters * .5 * q * q * (3 - 2 * q)); }
    blur(z, W, H, 4);
    const out = x.createImageData(W, H), A = hex(k.colour), B = hex(k.shade), Lc = hex(k.light), an = k["light-angle"] * Math.PI / 180, lx = Math.cos(an) * .75, ly = Math.sin(an) * .75, lz = .66;
    for (let y = 1; y < H - 1; y++) for (let X = 1; X < W - 1; X++) { const i = y * W + X, d2 = inn[i]; if (d2 <= 0) continue; const nx = -(z[i + 1] - z[i - 1]) / 2, ny = -(z[i + W] - z[i - W]) / 2, nl = Math.hypot(nx, ny, 1), dn = (nx * lx + ny * ly + lz) / nl, sh = Math.max(0, Math.min(1, (lz - dn) * k.contrast * 1.25)), hi = Math.max(0, dn - lz) * k.contrast, sp = Math.pow(Math.max(0, dn), 26) * k.gloss * Math.max(0, (dn - .86) / .14); for (let j = 0; j < 3; j++) out.data[i * 4 + j] = A[j] + (B[j] - A[j]) * sh + (Lc[j] - A[j]) * Math.min(1, hi + sp); out.data[i * 4 + 3] = 255 * Math.min(1, Math.sqrt(d2) / 1.5); }
    x.putImageData(out, 0, 0); const blob = await new Promise((q) => c.toBlob(q)); if (mine !== run) return; const old = url; url = URL.createObjectURL(blob); api.src = url; api.w = W; api.h = H;
    if (host && k.as === "img") { if (!img) { img = new Image(); img.style.cssText = "display:block;max-width:100%;height:auto"; host.append(img); } img.alt = k.text; img.src = url; } if (old) setTimeout(() => URL.revokeObjectURL(old), 500);
  }
  await draw(); return api;
}
