// Callout: points at something in the frame (a part of a photo, a product, a screen). A dot lands on the spot and
// pulses, a line draws out from it, and a label slides out at the end of the line. Build one per thing to point at.
//   await build(film, { x: 62, y: 40, label: "Roasted on site", side: "right" }, { at: p.shown + 0.5 });
import { css, readTime } from "../../core/motion.js";

export const defaults = {
  x: 50, y: 50,                 // the spot, in % of the frame
  label: "Hand-roasted",
  side: "right",                // which way the line goes: right | left | up | down
  length: 220,                  // line length in px at 1080p
  plate: true,                  // the label on a plate (for photos); false = bare text
  hold: "auto",                 // s shown ("auto" = time to read; null keeps it)
};

css("callout", `
.co{position:absolute;inset:0;pointer-events:none;z-index:5}
.co-dot{position:absolute;width:calc(26*var(--u));height:calc(26*var(--u));margin:calc(-13*var(--u)) 0 0 calc(-13*var(--u));border-radius:50%;
  background:var(--accent);box-shadow:0 0 0 calc(6*var(--u)) rgba(255,255,255,.85)}
.co-ring{position:absolute;width:calc(26*var(--u));height:calc(26*var(--u));margin:calc(-13*var(--u)) 0 0 calc(-13*var(--u));border-radius:50%;
  border:calc(3*var(--u)) solid var(--accent)}
.co-line{position:absolute;background:#fff;box-shadow:0 0 calc(6*var(--u)) rgba(0,0,0,.35)}
.co-label{position:absolute;white-space:nowrap;font:600 calc(40*var(--u))/1 var(--font-body);padding:calc(16*var(--u)) calc(24*var(--u));overflow:hidden}
.co-label.plate{background:var(--bg);color:var(--ink);border-radius:calc(8*var(--u))}
.co-label span{display:inline-block}`);

export async function build(film, knobs = {}, { at = film.tl.end, parent = film.stage } = {}) {
  const k = { ...defaults, ...knobs }, tl = film.tl, u = film.h / 1080;
  const X = film.w * k.x / 100, Y = film.h * k.y / 100, L = k.length * u, th = 3 * u;
  const horiz = k.side === "right" || k.side === "left", sgn = k.side === "right" || k.side === "down" ? 1 : -1;
  const box = film.add(`<div class="co" data-check-on-solid><div class="co-ring"></div><div class="co-line"></div><div class="co-dot"></div>
    <div class="co-label ${k.plate ? "plate" : ""}"><span></span></div></div>`, parent);
  film.show(box, at);
  const [ring, line, dot, label] = box.children;
  label.querySelector("span").textContent = k.label;
  for (const e of [ring, dot]) Object.assign(e.style, { left: X + "px", top: Y + "px" });
  Object.assign(line.style, horiz ? { top: Y - th / 2 + "px", height: th + "px", width: L + "px", left: (sgn > 0 ? X : X - L) + "px",
    transformOrigin: sgn > 0 ? "0 50%" : "100% 50%" } : { left: X - th / 2 + "px", width: th + "px", height: L + "px",
    top: (sgn > 0 ? Y : Y - L) + "px", transformOrigin: sgn > 0 ? "50% 0" : "50% 100%" });
  const lw = label.getBoundingClientRect().width / (film.stage.getBoundingClientRect().width / film.w), lh = label.offsetHeight;
  const ex = horiz ? X + sgn * L : X, ey = horiz ? Y : Y + sgn * L;
  Object.assign(label.style, {
    left: (horiz ? (sgn > 0 ? ex : ex - lw) : ex - lw / 2) + "px",
    top: (horiz ? ey - lh / 2 : (sgn > 0 ? ey : ey - lh)) + "px" });
  tl.to(dot, { scale: [0, 1] }, { at, dur: 0.5, ease: "outBack" });
  tl.fn((p, t) => { const q = t < at ? 0 : ((t - at) / 1.6) % 1; ring.style.transform = `scale(${1 + q * 2.4})`; ring.style.opacity = t < at ? 0 : 1 - q; },
    { at, dur: Infinity, grow: false });
  tl.to(line, { [horiz ? "scaleX" : "scaleY"]: [0, 1] }, { at: at + 0.3, dur: 0.5, ease: "inOutCubic" });
  const from = horiz ? [sgn > 0 ? 100 : 0, sgn > 0 ? 0 : 100] : [0, 0];
  tl.to(label, { inset: [[0, from[0], 0, from[1]], [0, 0, 0, 0]], opacity: [0, 1] }, { at: at + 0.7, dur: 0.5, ease: "outExpo" });
  const shown = at + 1.2;
  if (k.hold == null) return { end: shown, shown, el: box };
  const out = shown + (k.hold === "auto" ? Math.max(1.6, readTime(k.label.split(/\s+/).length)) : k.hold);
  const end = tl.to(box, { opacity: 0 }, { at: out, dur: 0.35, ease: "inCubic" });
  return { end, shown, el: box };
}
