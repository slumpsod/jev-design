// Line draw: hairline connectors draw themselves across the frame, from one point to another (straight, an elbow or
// a soft arc), a small ring landing at the end and a label arriving beside it; one after another. For pointing at
// parts of a picture, a product or a 3D scene, or joining a word to a photo. From the website library's
// svg-line-draw-arrow-labels and geometry-readout-callouts.
//   await build(film, { lines: [{ from: [30, 60], to: [62, 30], label: "Hand-roasted" }] }, { at: 2 });
import { css } from "../../core/motion.js";

export const defaults = {
  lines: [                      // from / to in % of the frame [x, y]; label at the end, note at the start ("" for none)
    { from: [22, 70], to: [46, 34], label: "Hand-roasted", note: "" },
    { from: [78, 72], to: [56, 46], label: "Single origin", note: "" },
  ],
  shape: "elbow",               // elbow | arc | straight
  colour: "var(--ink)",
  width: 2,                     // px at 1080p
  ring: true,                   // a small ring where it lands
  draw: 0.9,                    // s each line takes to draw
  stagger: 0.5,                 // s between lines
  hold: 2.5,                    // s they stay once all have landed (null keeps them)
};

css("line-draw", `
.ld{position:absolute;inset:0;pointer-events:none;z-index:3}
.ld svg{position:absolute;inset:0;width:100%;height:100%;overflow:visible}
.ld-label{position:absolute;font:600 calc(34*var(--u))/1.1 var(--font-body);color:var(--ld-ink);white-space:nowrap;
  padding:calc(6*var(--u)) calc(12*var(--u));background:color-mix(in srgb,var(--bg) 70%,transparent);border-radius:calc(6*var(--u))}
.ld-note{font-weight:400;font-size:calc(26*var(--u));opacity:.8}`);

export async function build(film, knobs = {}, { at = film.tl.end, parent = film.stage } = {}) {
  const k = { ...defaults, ...knobs }, W = film.w, H = film.h, u = H / 1080, tl = film.tl;
  const esc = s => String(s).replace(/[&<>]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
  const el = film.add(`<div class="ld" style="--ld-ink:${k.colour}"><svg viewBox="0 0 ${W} ${H}"></svg></div>`, parent);
  const svg = el.querySelector("svg");
  let last = at;
  k.lines.forEach((ln, i) => {
    const [x1, y1] = [ln.from[0] / 100 * W, ln.from[1] / 100 * H], [x2, y2] = [ln.to[0] / 100 * W, ln.to[1] / 100 * H];
    const d = k.shape === "straight" ? `M${x1},${y1} L${x2},${y2}`
      : k.shape === "arc" ? `M${x1},${y1} Q${(x1 + x2) / 2 + (y2 - y1) * 0.3},${(y1 + y2) / 2 - (x2 - x1) * 0.3} ${x2},${y2}`
      : `M${x1},${y1} L${x1},${y2 + (y1 > y2 ? 1 : -1) * Math.min(40 * u, Math.abs(y2 - y1))} Q${x1},${y2} ${x1 + Math.sign(x2 - x1) * 40 * u},${y2} L${x2},${y2}`;
    svg.insertAdjacentHTML("beforeend", `<path d="${d}" fill="none" stroke="${k.colour}" stroke-width="${k.width * u}" stroke-linecap="round"/>
      <circle cx="${x1}" cy="${y1}" r="${5 * u}" fill="${k.colour}" style="transform-origin:${x1}px ${y1}px"/>
      ${k.ring ? `<circle cx="${x2}" cy="${y2}" r="${14 * u}" fill="none" stroke="${k.colour}" stroke-width="${k.width * u}" style="transform-origin:${x2}px ${y2}px"/>` : ""}`);
    const [path, dot, ring] = [...svg.children].slice(-3 + (k.ring ? 0 : 1));
    const t0 = at + i * k.stagger;
    tl.set(dot, { opacity: 0 }, { at: 0 });
    tl.to(dot, { opacity: [0, 1], scale: [0.2, 1] }, { at: t0, dur: 0.25 });
    const drawn = tl.to(path, { draw: [0, 1] }, { at: t0 + 0.1, dur: k.draw, ease: "inOutCubic" });
    if (k.ring) tl.to(ring, { scale: [0, 1], opacity: [0, 1] }, { at: drawn - 0.1, dur: 0.4, ease: "outBack" });
    if (ln.label || ln.note) {
      const right = x2 >= x1, lab = film.add(`<div class="ld-label">${ln.label ? esc(ln.label) : ""}${ln.note ? `<div class="ld-note">${esc(ln.note)}</div>` : ""}</div>`, el);
      lab.style.left = `${(x2 + (right ? 28 : -28) * u) / W * 100}%`;
      lab.style.top = `${y2 / H * 100}%`;
      lab.style.transform = `translate(${right ? 0 : -100}%, -50%)`;
      const wrap = film.add(`<div style="position:absolute;inset:0"></div>`, el);
      wrap.append(lab);
      last = Math.max(last, tl.to(wrap, { opacity: [0, 1], x: [right ? -16 * u : 16 * u, 0] }, { at: drawn, dur: 0.5 }));
    }
    last = Math.max(last, drawn + 0.3);
  });
  if (k.hold != null) tl.to(el, { opacity: [1, 0] }, { at: last + k.hold, dur: 0.4 });
  return { end: k.hold != null ? last + k.hold + 0.4 : last, shown: last, el };
}
