// Quote card: a testimonial. Big quote marks land, the quote rises line by line, a rule draws and the person's
// name and role follow. Held long enough to read the whole quote.
//   await build(film, { quote: "They made our launch film in a day.", name: "Ana Ruiz", role: "Halden Coffee" }, { at: 2 });
import { css, readTime, below } from "../../core/motion.js";

export const defaults = {
  quote: "The film did in twenty seconds what our site took a page to say.",
  name: "Ana Ruiz",
  role: "Founder, Halden Coffee",   // "" for none
  size: 76,                     // quote size in px at 1080p
  place: "left",
  marks: true,                  // the big quote marks
  hold: "auto",                 // s fully shown ("auto" = time to read it all; null keeps it)
};

css("quote-card", `
.qc{display:flex;flex-direction:column;gap:calc(40*var(--u));max-width:calc(1400*var(--u));text-align:left}
.qc-marks{font:600 calc(260*var(--u))/.6 var(--font-display);color:var(--accent);height:calc(120*var(--u));transform-origin:0 100%}
.qc-quote{font:500 calc(var(--qc-size)*var(--u))/1.18 var(--font-display);letter-spacing:-.01em;margin:0}
.qc-by{display:flex;align-items:center;gap:calc(26*var(--u))}
.qc-rule{width:calc(90*var(--u));height:calc(4*var(--u));background:var(--accent);transform-origin:0 50%}
.qc-name{font:600 calc(42*var(--u))/1.1 var(--font-body)}
.qc-role{font:500 calc(36*var(--u))/1.2 var(--font-body);color:var(--muted)}`);

export async function build(film, knobs = {}, { at = film.tl.end, parent } = {}) {
  const k = { ...defaults, ...knobs }, tl = film.tl, u = film.h / 1080;
  const layer = film.layer(k.place, { parent });
  film.show(layer, at);                 // nothing of it shows before it starts
  const box = film.add(`<figure class="qc" style="--qc-size:${k.size};margin:0">${k.marks ? `<div class="qc-marks">“</div>` : ""}
    <blockquote class="qc-quote" style="margin:0"></blockquote>
    <figcaption class="qc-by"><div class="qc-rule"></div><div><div class="qc-name"></div>${k.role ? `<div class="qc-role"></div>` : ""}</div></figcaption></figure>`, layer);
  const q = box.querySelector(".qc-quote");
  q.textContent = k.quote;
  box.querySelector(".qc-name").textContent = k.name;
  if (k.role) box.querySelector(".qc-role").textContent = k.role;
  const marks = box.querySelector(".qc-marks");
  let t = at;
  if (marks) { tl.to(marks, { scale: [0.3, 1], opacity: [0, 1] }, { at: t, dur: 0.8, ease: "spring" }); t += 0.3; }
  const lines = film.split(q, "lines", { mask: true });
  t = tl.to(lines, { y: [below(q), 0] }, { at: t, dur: 0.8, ease: "outExpo", stagger: 0.1 });
  tl.to(box.querySelector(".qc-rule"), { scaleX: [0, 1] }, { at: t - 0.3, dur: 0.5, ease: "inOutCubic" });
  const by = box.querySelector(".qc-by > div:last-child");
  const shown = tl.to(by, { opacity: [0, 1], x: [-30 * u, 0] }, { at: t - 0.1, dur: 0.6, ease: "outExpo" });
  tl.to(box, { scale: [1, 1.025] }, { at, dur: shown - at + 6, ease: "linear", grow: false });
  if (k.hold == null) return { end: shown, shown, el: box, layer };
  const words = [k.quote, k.name, k.role].join(" ").trim().split(/\s+/).length;
  const out = shown + (k.hold === "auto" ? readTime(words) : k.hold);
  const end = tl.to(box, { opacity: 0, y: -30 * u }, { at: out, dur: 0.45, ease: "inCubic" });
  return { end, shown, el: box, layer };
}
