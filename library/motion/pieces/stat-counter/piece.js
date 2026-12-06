// Stat counter: a big number counts up to its value with a label, and a bar fills alongside. Use one for a single
// fact, or several side by side (place them in your own row: pass `parent`).
//   await build(film, { value: 1240, suffix: "+", label: "sites built with the library" }, { at: 1 });
import { css, readTime } from "../../core/motion.js";

export const defaults = {
  value: 98,                    // the number it lands on
  from: 0,
  decimals: 0,
  prefix: "", suffix: "%",      // e.g. "$" / "k+" / "%"
  label: "of visitors stay past the first screen",
  bar: true,                    // a bar under the number that fills to value / max
  max: 100,                     // what a full bar means
  size: 220,                    // number size in px at 1080p
  place: "center",
  dur: 1.6,                     // s the count takes
  hold: "auto",
};

css("stat-counter", `
.sc{display:flex;flex-direction:column;gap:calc(18*var(--u));align-items:inherit;min-width:calc(var(--sc-size)*2.4*var(--u))}
.sc-num{font:600 calc(var(--sc-size)*var(--u))/.9 var(--font-display);letter-spacing:-.03em;font-variant-numeric:tabular-nums}
.sc-label{font:500 calc(46*var(--u))/1.25 var(--font-body);color:var(--muted);max-width:calc(820*var(--u))}
.sc-track{height:calc(10*var(--u));width:100%;background:var(--line);border-radius:99px;overflow:hidden}
.sc-fill{height:100%;background:var(--accent);transform-origin:0 50%;border-radius:99px}`);

export async function build(film, knobs = {}, { at = film.tl.end, parent } = {}) {
  const k = { ...defaults, ...knobs }, tl = film.tl, u = film.h / 1080;
  const host = parent || film.layer(k.place);
  const box = film.add(`<div class="sc" style="--sc-size:${k.size}"><div class="sc-num film-count"></div>
    ${k.bar ? `<div class="sc-track"><div class="sc-fill"></div></div>` : ""}<div class="sc-label"></div></div>`, host);
  film.show(box, at);
  const num = box.querySelector(".sc-num"), fill = box.querySelector(".sc-fill"), label = box.querySelector(".sc-label");
  label.textContent = k.label;
  tl.to(box, { opacity: [0, 1], y: [40 * u, 0] }, { at, dur: 0.6 });
  const fmt = { decimals: k.decimals, prefix: k.prefix, suffix: k.suffix };
  let shown = tl.to(num, { count: [k.from, k.value] }, { at: at + 0.1, dur: k.dur, ease: "outQuart", format: fmt });
  if (fill) tl.to(fill, { scaleX: [0, Math.min(1, k.value / k.max)] }, { at: at + 0.1, dur: k.dur, ease: "outQuart" });
  tl.to(label, { opacity: [0, 1], y: [20 * u, 0] }, { at: at + 0.4, dur: 0.6 });
  if (k.hold == null) return { end: shown, shown, el: box };
  const out = shown + (k.hold === "auto" ? readTime(k.label.split(/\s+/).length + 1) : k.hold);
  const end = tl.to(box, { opacity: 0, y: -30 * u }, { at: out, dur: 0.4, ease: "inCubic" });
  return { end, shown, el: box };
}
