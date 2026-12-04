// library/features/diode-matrix-marquee/feature.js
// Running text drawn as an LED panel: a grid of round diodes, the unlit ones still visible as dark beads, the lit ones
// sampled from a 1-bit bitmap of the message so letters are cut mid-character at the edges. One column per step, so
// it reads as hardware. Draws into its own canvas: put it in the page, or hand the canvas to a 3D part as a texture
// (onDraw tells you when to refresh it). No library; code ours (studied: odama).
import { reducedMotion } from "../../demo-kit/kit.js";

export const defaults = {
  text: "NOW SHOWING · A SMALL PROJECT · ",
  rows: 7, cols: 0,                          // cols 0 = from the canvas width / pitch
  pitch: 6,                                  // px per diode on the panel canvas
  "dot-size": 0.72,                          // share of the pitch the bead fills
  shape: "round",                            // round | square
  ink: "#f2efe9", ground: "#0a0a0a", "unlit-alpha": 0.12, glow: 0.45,
  "cells-per-second": 10, direction: "left", // left | right
  "font": "ui-monospace, Menlo, monospace", "font-weight": 600,
  "letter-gap": 1,                           // blank columns between characters
  width: 0, height: 0,                       // canvas size; 0 = the host's box (DOM mount)
  "pause-offscreen": true,
};

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs }, host = root?.nodeType === 1 ? root : null, cv = document.createElement("canvas"), cx = cv.getContext("2d"), subs = new Set(), ac = new AbortController();
  if (host) { cv.style.cssText = "display:block;width:100%;height:100%"; cv.setAttribute("role", "img"); host.append(cv); }
  let bits = null, bw = 0, off = 0, raf = 0, last = performance.now(), live = true, boost = 0;
  function raster() { // the message as a 1-bit bitmap, one row of pixels per diode row
    const R = k.rows, s = document.createElement("canvas"), x = s.getContext("2d"), fs = R + 2; x.font = `${k["font-weight"]} ${fs}px ${k.font}`;
    const chars = [...k.text], adv = Math.ceil(x.measureText("M").width) + k["letter-gap"]; bw = Math.max(1, chars.length * adv); s.width = bw; s.height = R;
    x.font = `${k["font-weight"]} ${fs}px ${k.font}`; x.textBaseline = "middle"; x.fillStyle = "#fff"; chars.forEach((c, i) => x.fillText(c, i * adv, R / 2 + .5));
    const d = x.getImageData(0, 0, bw, R).data; bits = new Uint8Array(bw * R); for (let i = 0; i < bw * R; i++) bits[i] = d[i * 4 + 3] > 110 ? 1 : 0;
    if (host) host.setAttribute("aria-label", k.text.trim());
    cv.setAttribute("aria-label", k.text.trim());
  }
  function size() { const r = host?.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1); cv.width = k.width || Math.max(1, Math.round((r?.width || 600) * dpr)); cv.height = k.height || Math.max(1, Math.round((r?.height || 60) * dpr)); }
  function draw() {
    const W = cv.width, H = cv.height, R = k.rows, p = k.cols ? W / k.cols : Math.max(2, H / (R + 1), k.pitch), C = k.cols || Math.floor(W / p), top = (H - R * p) / 2, rad = p * k["dot-size"] / 2;
    cx.fillStyle = k.ground; cx.fillRect(0, 0, W, H); if (!bits) return; const o = Math.floor(off), ink = k.ink;
    for (let pass = 0; pass < 2; pass++) { // unlit beads, then lit ones with a glow
      cx.fillStyle = ink; cx.globalAlpha = pass ? 1 : k["unlit-alpha"]; if (pass) { cx.shadowColor = ink; cx.shadowBlur = rad * 3 * (k.glow + boost); }
      cx.beginPath();
      for (let c = 0; c < C; c++) { const sc = ((c + o) % bw + bw) % bw; for (let r = 0; r < R; r++) { const lit = bits[r * bw + sc]; if (pass !== lit) continue; const x = c * p + p / 2, y = top + r * p + p / 2; if (k.shape === "square") cx.rect(x - rad, y - rad, rad * 2, rad * 2); else { cx.moveTo(x + rad, y); cx.arc(x, y, rad, 0, 6.2832); } } }
      cx.fill(); cx.shadowBlur = 0; }
    cx.globalAlpha = 1; subs.forEach((f) => f(cv));
  }
  function tick(now) { const dt = Math.min(.1, (now - last) / 1000); last = now; raf = requestAnimationFrame(tick); if (!live) return; const before = Math.floor(off); if (!reducedMotion) off += (k.direction === "right" ? -1 : 1) * k["cells-per-second"] * dt; boost *= Math.exp(-dt * 6); if (Math.floor(off) !== before || boost > .01) draw(); }
  if (host) { addEventListener("resize", () => { size(); draw(); }, { signal: ac.signal }); }
  const io = host && k["pause-offscreen"] ? new IntersectionObserver(([e]) => { live = e.isIntersecting; }) : null; io?.observe(host);
  size(); raster(); draw(); raf = requestAnimationFrame(tick);
  return { ok: true, canvas: cv, onDraw(f) { subs.add(f); f(cv); return () => subs.delete(f); },
    setText(s) { if (s === k.text) return; k.text = s; off = 0; raster(); draw(); }, pulse(v = 1) { boost = Math.max(boost, v); },
    setLive(v) { live = v; },
    update(n) { Object.assign(k, n); if (["width", "height"].some((x) => x in n)) size(); raster(); draw(); },
    destroy() { cancelAnimationFrame(raf); ac.abort(); io?.disconnect(); cv.remove(); } };
}
