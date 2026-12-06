// Highlight sweep: a sentence where one phrase gets a marker swept behind it (or an underline, or a box drawn
// round it) after the sentence lands, to point at the word that matters.
//   await build(film, { text: "Most sites lose people in the first five seconds", mark: "first five seconds" }, { at: 1 });
import { css, readTime } from "../../core/motion.js";

export const defaults = {
  text: "Good motion shows people where to look",
  mark: "where to look",        // the phrase to highlight (must be in text)
  style: "marker",              // marker: a block of accent colour behind | underline | circle: a hand-drawn loop
  size: 96,                     // px at 1080p
  place: "center",
  hold: "auto",                 // s after the highlight ("auto" = time to read; null keeps it)
};

css("highlight-sweep", `
.hs{font:600 calc(var(--hs-size)*var(--u))/1.12 var(--font-display);letter-spacing:-.02em;max-width:calc(1500*var(--u));margin:0}
.hs-mark{position:relative;display:inline-block;white-space:nowrap}
.hs-bg{position:absolute;left:-.12em;right:-.12em;top:.12em;bottom:.02em;background:var(--accent);transform-origin:0 50%;z-index:-1}
.hs-mark.on-marker{color:var(--on-accent)}
.hs-line{position:absolute;left:0;right:0;bottom:-.08em;height:.09em;background:var(--accent);transform-origin:0 50%}
.hs-loop{position:absolute;left:-12%;top:-28%;width:124%;height:156%;overflow:visible}
.hs-loop path{fill:none;stroke:var(--accent);stroke-width:5;stroke-linecap:round;vector-effect:non-scaling-stroke}`);

export async function build(film, knobs = {}, { at = film.tl.end, parent } = {}) {
  const k = { ...defaults, ...knobs }, tl = film.tl, u = film.h / 1080;
  const layer = film.layer(k.place, { parent });
  film.show(layer, at);                 // nothing of it shows before it starts
  const i = k.text.indexOf(k.mark);
  if (i < 0) throw new Error(`highlight-sweep: "${k.mark}" is not in "${k.text}"`);
  const box = film.add(`<h2 class="hs" style="--hs-size:${k.size};isolation:isolate"><span class="hs-a"></span><span class="hs-mark">
    ${k.style === "marker" ? `<span class="hs-bg"></span>` : k.style === "underline" ? `<span class="hs-line"></span>`
      : `<svg class="hs-loop" viewBox="0 0 100 40" preserveAspectRatio="none"><path d="M8 22 C 6 6, 92 2, 95 18 C 98 34, 20 40, 6 26 C 2 18, 30 8, 60 9"/></svg>`}
    <span class="hs-m"></span></span><span class="hs-b"></span></h2>`, layer);
  box.querySelector(".hs-a").textContent = k.text.slice(0, i);
  box.querySelector(".hs-m").textContent = k.mark;
  box.querySelector(".hs-b").textContent = k.text.slice(i + k.mark.length);
  tl.to(box, { opacity: [0, 1], y: [50 * u, 0] }, { at, dur: 0.7, ease: "outExpo" });
  const t = at + 0.8, m = box.querySelector(".hs-mark");
  let shown;
  if (k.style === "marker") {
    shown = tl.to(box.querySelector(".hs-bg"), { scaleX: [0, 1] }, { at: t, dur: 0.5, ease: "inOutCubic" });
    tl.to(box.querySelector(".hs-m"), { color: ["var(--ink)", "var(--on-accent)"] }, { at: t + 0.2, dur: 0.25 });
  } else if (k.style === "underline") shown = tl.to(box.querySelector(".hs-line"), { scaleX: [0, 1] }, { at: t, dur: 0.5, ease: "inOutCubic" });
  else shown = tl.to(box.querySelector(".hs-loop path"), { draw: [0, 1] }, { at: t, dur: 0.8, ease: "inOutCubic" });
  tl.to(box, { scale: [1, 1.03] }, { at, dur: shown - at + 3, ease: "linear", grow: false });
  if (k.hold == null) return { end: shown, shown, el: box, layer };
  const out = shown + (k.hold === "auto" ? readTime(k.text.split(/\s+/).length) : k.hold);
  const end = tl.to(box, { opacity: 0, y: -30 * u }, { at: out, dur: 0.4, ease: "inCubic" });
  return { end, shown, el: box, layer };
}
