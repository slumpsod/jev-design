// Background field: a full-frame background that is always gently moving, behind everything else, so no hold
// ever looks frozen. Soft colour blobs drifting, a fine grid panning, rings breathing, or (from the website
// library's backgrounds) topographic contour lines, a perspective wire floor, a dot dome, or registration crosses.
// Build it first.
//   await build(film, { style: "blobs" });
import { css, rand, hash, cssColour } from "../../core/motion.js";

export const defaults = {
  style: "blobs",               // blobs: soft colour light drifting | grid: a fine line grid panning | rings: circles breathing out from the centre
                                // contours: topographic lines slowly shifting | wire: a perspective grid floor running towards you
                                // dots: a grid of dots bulging as if on a dome, drifting | crosses: small + marks scattered, drifting
  colours: ["var(--accent)", "var(--surface)", "var(--muted)"],   // blobs' colours
  strength: 0.35,               // 0..1: how strong it is against the background colour (keep text readable: 0.2-0.5)
  speed: 1,                     // 1 = slow and calm; 2 = livelier
  from: 0, to: null,            // s it is shown (to: null = to the end)
  seed: 3,
};

css("background-field", `
.bf{position:absolute;inset:0;overflow:hidden;z-index:-1;pointer-events:none}
.bf-blob{position:absolute;width:60%;aspect-ratio:1;border-radius:50%;filter:blur(calc(110*var(--u)));will-change:transform}
.bf-grid{position:absolute;inset:-200px;background-image:linear-gradient(var(--line) 1px,transparent 1px),linear-gradient(90deg,var(--line) 1px,transparent 1px);
  background-size:calc(96*var(--u)) calc(96*var(--u))}
.bf-ring{position:absolute;left:50%;top:50%;border:calc(2*var(--u)) solid var(--line);border-radius:50%;transform:translate(-50%,-50%)}`);

export async function build(film, knobs = {}, { at, parent = film.stage } = {}) {
  const k = { ...defaults, ...knobs, ...(at != null ? { from: at } : {}) }, tl = film.tl, r = rand(k.seed);
  const box = document.createElement("div");
  box.className = "bf";
  parent.insertBefore(box, parent.firstChild);
  const host = box;                                    // film.show() below owns the box's opacity...
  const inner = film.add(`<div style="position:absolute;inset:0;opacity:${k.strength}"></div>`, host);   // ...the strength is here
  const sp = k.speed;
  if (["contours", "wire", "dots", "crosses"].includes(k.style)) {
    const cv = film.add(`<canvas width="${film.w}" height="${film.h}" style="position:absolute;inset:0;width:100%;height:100%"></canvas>`, inner);
    const draw = CANVAS[k.style](cv.getContext("2d"), film, k, r);
    tl.fn((p, t) => draw(t * sp), { at: 0, dur: Infinity, grow: false });
  } else if (k.style === "grid") {
    const g = film.add(`<div class="bf-grid"></div>`, inner);
    tl.fn((p, t) => { g.style.transform = `translate(${(-t * 14 * sp) % 96}px, ${(-t * 9 * sp) % 96}px)`; }, { at: 0, dur: Infinity, grow: false });
  } else if (k.style === "rings") {
    const rings = [0, 1, 2, 3, 4].map(() => film.add(`<div class="bf-ring"></div>`, inner));
    tl.fn((p, t) => rings.forEach((el, i) => {
      const q = ((t * 0.12 * sp + i / rings.length) % 1);
      el.style.width = el.style.height = `${q * film.w * 1.3}px`;
      el.style.opacity = String(Math.sin(q * Math.PI));
    }), { at: 0, dur: Infinity, grow: false });
  } else {
    const blobs = k.colours.map(c => film.add(`<div class="bf-blob" style="background:${c}"></div>`, inner));
    const seeds = blobs.map(() => [r() * 6.28, r() * 6.28, 0.6 + r() * 0.5, 0.5 + r() * 0.5]);
    tl.fn((p, t) => blobs.forEach((el, i) => {
      const [a, b, fx, fy] = seeds[i], s = 0.11 * sp;
      const x = (0.5 + 0.38 * Math.sin(t * s * fx + a)) * film.w - film.w * 0.3;
      const y = (0.5 + 0.34 * Math.cos(t * s * fy + b)) * film.h - film.w * 0.3;
      el.style.transform = `translate(${x}px, ${y}px) scale(${1 + 0.15 * Math.sin(t * s + a)})`;
    }), { at: 0, dur: Infinity, grow: false });
  }
  film.show(box, k.from, k.to ?? undefined);
  return { end: k.from, el: box };
}

// ---- the canvas styles: each returns draw(t), drawing the moment t (already times speed) from t alone ----
function noise2(x, y, seed) {            // smooth value noise, 0..1
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const a = xf * xf * (3 - 2 * xf), b = yf * yf * (3 - 2 * yf), h = (i, j) => hash(xi + i, yi + j, seed);
  return (h(0, 0) * (1 - a) + h(1, 0) * a) * (1 - b) + (h(0, 1) * (1 - a) + h(1, 1) * a) * b;
}
const fbm = (x, y, seed) => (noise2(x, y, seed) * 0.6 + noise2(x * 2.1, y * 2.1, seed + 1) * 0.28 + noise2(x * 4.3, y * 4.3, seed + 2) * 0.12);

const CANVAS = {
  contours(cx, film, k) {
    const W = film.w, H = film.h, c = Math.round(14 * film.h / 1080), nx = Math.ceil(W / c) + 1, ny = Math.ceil(H / c) + 1;
    const f = new Float32Array(nx * ny), L = 9, ink = cssColour("var(--ink)");
    return t => {
      const ox = t * 0.012, oy = t * 0.007, shift = t * 0.004;
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) f[j * nx + i] = fbm(i * c / 520 + ox, j * c / 520 + oy, k.seed) + shift;
      cx.clearRect(0, 0, W, H); cx.strokeStyle = ink; cx.lineWidth = Math.max(1, film.h / 900); cx.beginPath();
      for (let l = 0; l < L * 2; l++) {
        const lv = l / L - Math.floor(shift * L) / L;       // levels follow the shift, so lines drift rather than pop
        for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
          const a = f[j * nx + i], b = f[j * nx + i + 1], d = f[(j + 1) * nx + i], e = f[(j + 1) * nx + i + 1];
          const pts = [];
          const edge = (v0, v1, x0, y0, x1, y1) => { if ((v0 < lv) !== (v1 < lv)) { const q = (lv - v0) / (v1 - v0); pts.push([x0 + (x1 - x0) * q, y0 + (y1 - y0) * q]); } };
          const x = i * c, y = j * c;
          edge(a, b, x, y, x + c, y); edge(b, e, x + c, y, x + c, y + c); edge(e, d, x + c, y + c, x, y + c); edge(d, a, x, y + c, x, y);
          for (let m = 0; m + 1 < pts.length; m += 2) { cx.moveTo(pts[m][0], pts[m][1]); cx.lineTo(pts[m + 1][0], pts[m + 1][1]); }
        }
      }
      cx.stroke();
    };
  },
  wire(cx, film) {
    const W = film.w, H = film.h, hz = H * 0.42, ink = cssColour("var(--ink)"), lw = Math.max(1, film.h / 800);
    return t => {
      cx.clearRect(0, 0, W, H);
      const g = cx.createLinearGradient(0, hz, 0, H); g.addColorStop(0, "rgba(0,0,0,0)"); g.addColorStop(0.35, ink); g.addColorStop(1, ink);
      cx.strokeStyle = g; cx.lineWidth = lw; cx.beginPath();
      for (let i = -24; i <= 24; i++) { cx.moveTo(W / 2 + i * W * 0.012, hz); cx.lineTo(W / 2 + i * W * 0.16, H * 1.25); }
      const z0 = (t * 0.35) % 1;
      for (let n = 0; n < 22; n++) { const z = n + 1 - z0, y = hz + (H * 0.9) / z; if (y > H) continue; cx.moveTo(0, y); cx.lineTo(W, y); }
      cx.stroke();
      cx.strokeStyle = ink; cx.globalAlpha = 0.5; cx.beginPath(); cx.moveTo(0, hz); cx.lineTo(W, hz); cx.stroke(); cx.globalAlpha = 1;
    };
  },
  dots(cx, film) {
    const W = film.w, H = film.h, ink = cssColour("var(--ink)"), step = 34 * film.h / 1080, R = Math.hypot(W, H) / 2;
    return t => {
      cx.clearRect(0, 0, W, H); cx.fillStyle = ink; cx.beginPath();
      const ox = (t * 6) % step, oy = (t * 3) % step;
      for (let y = -step; y < H + step; y += step) for (let x = -step; x < W + step; x += step) {
        const dx = x + ox - W / 2, dy = y + oy - H / 2, d = Math.hypot(dx, dy) / R, k = 1 + 0.45 * (1 - d * d);   // bulge out from the middle
        const px = W / 2 + dx * k, py = H / 2 + dy * k, rad = (1.2 + 2.6 * (1 - d)) * film.h / 1080;
        cx.moveTo(px + rad, py); cx.arc(px, py, Math.max(0.6, rad), 0, 6.2832);
      }
      cx.fill();
    };
  },
  crosses(cx, film, k, r) {
    const W = film.w, H = film.h, ink = cssColour("var(--ink)"), u = film.h / 1080;
    const marks = Array.from({ length: 70 }, () => [r() * W, r() * H, 6 + r() * 10, r() * 6.28]);
    return t => {
      cx.clearRect(0, 0, W, H); cx.strokeStyle = ink; cx.lineWidth = Math.max(1, 1.6 * u); cx.beginPath();
      for (const [x0, y0, s, ph] of marks) {
        const x = (x0 + t * 5 * u) % W, y = y0 + Math.sin(t * 0.25 + ph) * 8 * u, h = s * u;
        cx.moveTo(x - h, y); cx.lineTo(x + h, y); cx.moveTo(x, y - h); cx.lineTo(x, y + h);
      }
      cx.stroke();
    };
  },
};
