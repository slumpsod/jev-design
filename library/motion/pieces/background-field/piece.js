// Background field: a full-frame background that is always gently moving, behind everything else, so no hold
// ever looks frozen. Soft colour blobs drifting, a fine grid panning, or rings breathing. Build it first.
//   await build(film, { style: "blobs" });
import { css, rand } from "../../core/motion.js";

export const defaults = {
  style: "blobs",               // blobs: soft colour light drifting | grid: a fine line grid panning | rings: circles breathing out from the centre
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
  if (k.style === "grid") {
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
