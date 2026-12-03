// library/features/crosshair-mark-field/feature.js
//
// Registration marks, the way a printer leaves them on a sheet: thin, one ink, partial strength. They can simply sit
// there, or each one hangs on a small spring and answers the pointer, and four of them will leave their places to
// frame whatever you are pointing at. One canvas, no library; it rests when nothing moves.
// The quiet version is described in library/sources/sites/laxspace.yaml (study only); this code is ours.
import { reducedMotion } from "../../demo-kit/kit.js";

export const defaults = {
  "field-colour": null,                 // paints the host's ground when set
  "mark-colour": "#000000", "opacity": 0.5,
  "mark-count": 5, "mark-size": 14, "mark-stroke": 1,   // px
  "mark-glyph": "plus",                 // plus | cross | tick | dot | ring | target | bracket | none
  "placement": "hand-placed",           // hand-placed | grid | staggered | seeded-random | corners
  "seed": "sheet-04",
  "margin": 0.04,                       // share of the field kept clear at its edges
  "react": "none",                      // none | turn | push | pull | swell | comb (all point along the pointer's travel)
  "reach": 280, "react-amount": 1,
  "click-ripple": false,
  "stiffness": 120, "damping": 13,
  "frame": null,                        // selector: four marks fly to the corners of the one under the pointer (or with focus)
  "frame-gap": 14, "frame-size": 26, "frame-colour": null,
  "breathe": 0,                         // idle drift, px
  "hide-under": 0,                      // field widths below this show nothing
  "layer-order": "behind-content",      // behind-content | behind-hero-above-field | above-field-only | on-top
  "pointer-reactive": false, "pointer-reactive-reach": 0,   // older names
};
const HAND = [[8, 14], [26, 8], [50, 92], [72, 12], [92, 26], [14, 68], [63, 7], [86, 74], [38, 22], [8, 92], [46, 55], [94, 55], [30, 46], [68, 34], [57, 78], [20, 32], [80, 46], [11, 44], [35, 78], [62, 20], [88, 10], [44, 12], [74, 88], [52, 34]];

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs }, host = root && root.nodeType === 1 ? root : document.body, box = document.createElement("div"), cv = document.createElement("canvas"), c = cv.getContext("2d"); box.className = "crosshair-mark-field"; box.setAttribute("aria-hidden", "true"); box.append(cv); host.append(box);
  let W = 1, H = 1, dpr = 1, M = [], raf = 0, last = 0, mx = -1e5, my = -1e5, vx = 0, vy = 0, ripples = [], frameEl = null, F = [], dead = false, seen = true; const ac = new AbortController(), on = (t, n, f, o) => t.addEventListener(n, f, { signal: ac.signal, passive: true, ...o });
  function place() {
    const n = Math.max(0, Math.min(1600, Math.round(k["mark-count"]))), m = k.margin, P = (x, y) => ({ hx: (m + x * (1 - 2 * m)) * W, hy: (m + y * (1 - 2 * m)) * H }); let pts = [];
    if (k["mark-glyph"] === "none" || box.clientWidth < k["hide-under"]) pts = []; else if (k.placement === "grid" || k.placement === "edge-grid" || k.placement === "staggered") { const cols = Math.max(2, Math.round(Math.sqrt(n * W / H))), rows = Math.max(2, Math.round(n / cols)), st = k.placement === "staggered"; for (let j = 0; j < rows; j++) for (let i = 0; i < cols - (st && j % 2 ? 1 : 0); i++) pts.push(P((i + (st && j % 2 ? .5 : 0)) / (cols - 1), j / (rows - 1))); }
    else if (k.placement === "seeded-random") { let h = 7; for (const ch of String(k.seed)) h = (h * 131 + ch.charCodeAt(0)) % 233279; const r = () => (h = (h * 9301 + 49297) % 233280) / 233280; const cell = []; for (let i = 0; i < n; i++) { let best = null, bd = -1; for (let t = 0; t < 8; t++) { const q = [r(), r()], d = Math.min(9, ...cell.map(p => Math.hypot((p[0] - q[0]) * W, (p[1] - q[1]) * H))); if (d > bd || !cell.length) { bd = d; best = q; } if (cell.length > 300) break; } cell.push(best); pts.push(P(...best)); } }
    else if (k.placement === "corners") pts = [[0, 0], [1, 0], [0, 1], [1, 1], [.5, 0], [.5, 1], [0, .5], [1, .5]].slice(0, n).map(p => P(...p)); else pts = HAND.slice(0, n).map(([x, y]) => ({ hx: x / 100 * W, hy: y / 100 * H }));
    M = pts.map((p, i) => ({ ...p, x: M[i]?.x ?? p.hx, y: M[i]?.y ?? p.hy, vx: 0, vy: 0, a: 0, va: 0, s: 1, vs: 0, i })); F = F.length ? F : [0, 1, 2, 3].map(i => ({ x: W / 2, y: H / 2, vx: 0, vy: 0, o: 0, i }));
  }
  function size() { const r = box.getBoundingClientRect(); W = Math.max(1, r.width); H = Math.max(1, r.height); dpr = Math.min(2, devicePixelRatio || 1); cv.width = W * dpr; cv.height = H * dpr; place(); kick(); }
  function glyph(x, y, s, a, kind) {
    c.save(); c.translate(x, y); c.rotate(a); const h = s / 2; c.beginPath(); if (kind === "plus" || kind === "cross") { if (kind === "cross") c.rotate(Math.PI / 4); c.moveTo(-h, 0); c.lineTo(h, 0); c.moveTo(0, -h); c.lineTo(0, h); } else if (kind === "tick" || kind === "diagonal") { c.moveTo(-h, 0); c.lineTo(h, 0); } else if (kind === "ring") c.arc(0, 0, h * .7, 0, 7); else if (kind === "target") { c.arc(0, 0, h * .55, 0, 7); c.moveTo(-h, 0); c.lineTo(h, 0); c.moveTo(0, -h); c.lineTo(0, h); } else if (kind === "bracket") { c.moveTo(-h, h); c.lineTo(-h, -h); c.lineTo(h, -h); } if (kind === "dot") { c.arc(0, 0, Math.max(.6, h * .4), 0, 7); c.fill(); } else c.stroke(); c.restore();
  }
  function step(now) {
    raf = 0; if (dead) return; const dt = Math.min(.033, (now - last) / 1000 || .016); last = now; vx *= Math.exp(-dt * 3); vy *= Math.exp(-dt * 3); const react = k.react !== "none" ? k.react : k["pointer-reactive"] ? "swell" : "none", reach = k["pointer-reactive-reach"] || k.reach, A = k["react-amount"], K = k.stiffness, D = k.damping; let busy = k.breathe > 0 && !reducedMotion; ripples = ripples.filter(r => (r.t += dt) < 1.6); if (ripples.length) busy = true;
    c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, W, H); c.strokeStyle = c.fillStyle = k["mark-colour"]; c.lineWidth = k["mark-stroke"]; c.globalAlpha = k.opacity;
    for (const m of M) {
      let tx = m.hx, ty = m.hy, ta = 0, ts = 1; const dx = m.hx - mx, dy = m.hy - my, d = Math.hypot(dx, dy) || 1, n = Math.max(0, 1 - d / Math.max(1, reach)), e = n * n * (3 - 2 * n) * A;
      if (!reducedMotion && e > 0) { if (react === "turn") ta = Math.atan2(dy, dx); else if (react === "push") { tx += dx / d * e * reach * .3; ty += dy / d * e * reach * .3; } else if (react === "pull") { tx -= dx * e * .55; ty -= dy * e * .55; } else if (react === "swell") { ts = 1 + e * 2.2; ta = e * Math.PI / 4; } else if (react === "comb" && Math.hypot(vx, vy) > 5) { ta = Math.atan2(vy, vx) * Math.min(1, e * 1.6); tx += vx * e * .03; ty += vy * e * .03; } }
      for (const r of ripples) { const q = Math.hypot(m.hx - r.x, m.hy - r.y), w = r.t * 900, g = Math.exp(-(((q - w) / 70) ** 2)) * (1 - r.t / 1.6); if (g > .01) { ts += g * 2; tx += (m.hx - r.x) / (q || 1) * g * 26; ty += (m.hy - r.y) / (q || 1) * g * 26; } }
      if (k.breathe && !reducedMotion) { tx += Math.sin(now / 1400 + m.i * 1.7) * k.breathe; ty += Math.cos(now / 1700 + m.i * 2.3) * k.breathe; }
      const sp = (p, v, t) => { m[v] += (K * (t - m[p]) - D * m[v]) * dt; m[p] += m[v] * dt; if (Math.abs(m[v]) > .05 || Math.abs(t - m[p]) > .02) busy = true; }; if (reducedMotion) Object.assign(m, { x: tx, y: ty, a: ta, s: ts }); else { if (react === "turn") { let t = ta; while (t - m.a > Math.PI / 2) t -= Math.PI; while (t - m.a < -Math.PI / 2) t += Math.PI; ta = t; } sp("x", "vx", tx); sp("y", "vy", ty); sp("a", "va", ta); sp("s", "vs", ts); } glyph(m.x, m.y, k["mark-size"] * Math.max(.05, m.s), m.a, k["mark-glyph"]);
    }
    if (k.frame) { let R = null; if (frameEl?.isConnected) { const r = frameEl.getBoundingClientRect(), b = box.getBoundingClientRect(), g = k["frame-gap"]; R = [r.left - b.left - g, r.top - b.top - g, r.right - b.left + g, r.bottom - b.top + g]; }
      c.strokeStyle = k["frame-colour"] || k["mark-colour"]; c.lineWidth = Math.max(1.5, k["mark-stroke"]); for (const f of F) { const home = f.i % 2 ? W + 60 : -60, tx = R ? R[f.i % 2 ? 2 : 0] : f.x, ty = R ? R[f.i < 2 ? 1 : 3] : f.y, to = R ? 1 : 0; if (R && f.o < .02) { f.x = (R[0] + R[2]) / 2 + (f.i % 2 ? 1 : -1) * (R[2] - R[0]) * .75; f.y = (R[1] + R[3]) / 2 + (f.i < 2 ? -1 : 1) * (R[3] - R[1]) * .9; f.vx = f.vy = 0; } if (reducedMotion) { f.x = tx; f.y = ty; f.o = to; } else { f.vx += (260 * (tx - f.x) - 22 * f.vx) * dt; f.vy += (260 * (ty - f.y) - 22 * f.vy) * dt; f.x += f.vx * dt; f.y += f.vy * dt; f.o += (to - f.o) * (1 - Math.exp(-dt * 12)); if (f.o > .01 && (to < 1 || Math.abs(f.vx) + Math.abs(f.vy) > 1 || f.o < .99)) busy = true; } if (f.o > .01) { c.globalAlpha = f.o; glyph(f.x, f.y, k["frame-size"], 0, k["mark-glyph"] === "none" ? "plus" : k["mark-glyph"] === "dot" ? "plus" : k["mark-glyph"]); } } }
    if ((busy || Math.hypot(vx, vy) > 8 || frameEl) && seen && !document.hidden) kick();
  }
  const kick = () => { if (!raf && !dead) raf = requestAnimationFrame(step); };
  on(window, "pointermove", e => { const r = box.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top; if (mx > -1e4) { vx += (x - mx) * 4; vy += (y - my) * 4; } mx = x; my = y; if (k.frame) { const t = e.target.closest?.(k.frame); if (t !== frameEl && e.pointerType !== "touch") frameEl = t || null; } if (k.react !== "none" || k["pointer-reactive"] || k.frame) kick(); }); on(document.documentElement, "pointerleave", () => { mx = my = -1e5; frameEl = null; kick(); });
  on(window, "pointerdown", e => { if (k.frame && e.pointerType === "touch") frameEl = e.target.closest?.(k.frame) || null; if (k["click-ripple"] && !reducedMotion) { const r = box.getBoundingClientRect(); ripples.push({ x: e.clientX - r.left, y: e.clientY - r.top, t: 0 }); } kick(); }); on(document, "focusin", e => { if (k.frame && e.target.matches?.(":focus-visible")) { frameEl = e.target.closest(k.frame); kick(); } }); on(document, "focusout", () => { if (k.frame) { frameEl = null; kick(); } }); on(window, "scroll", kick); on(document, "visibilitychange", kick);
  function style() { box.className = "crosshair-mark-field " + ({ "behind-content": "behind-content", "behind-hero-above-field": "behind-hero", "above-field-only": "above", "on-top": "on-top" }[k["layer-order"]] || ""); if (k["field-colour"]) host.style.setProperty("--field", k["field-colour"]); }
  const io = new IntersectionObserver(es => { seen = es[0].isIntersecting; if (seen) kick(); }); io.observe(box); const ro = new ResizeObserver(size); ro.observe(box); style(); size();
  return { update(n) { Object.assign(k, n); style(); place(); kick(); }, state: () => ({ marks: M.length, hidden: !M.length }), frame(el) { frameEl = el; kick(); }, destroy() { dead = true; cancelAnimationFrame(raf); ac.abort(); io.disconnect(); ro.disconnect(); box.remove(); } };
}
