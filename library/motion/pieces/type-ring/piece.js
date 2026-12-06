// Type ring: a line of text set round a circle that turns slowly, with a mark, a word or a picture in the middle
// (from the website library's kinetic-globe-ring-type, flattened to a ring). A badge-like sting or an end-card extra.
//   await build(film, { text: "ROASTED IN ANTWERP · SINCE 2014 · ", centre: "H" }, { at: 1, dur: 5 });
import { css, readTime } from "../../core/motion.js";

export const defaults = {
  text: "MOTION · TITLES · STINGS · EXPLAINERS · ",   // wraps once round the ring: end it with a separator
  centre: "",                   // a short word or letter in the middle ("" for none)
  src: "",                      // or a picture in the middle (a logo or a cut-out path)
  radius: 300,                  // px at 1080p
  size: 46,                     // letter size, px at 1080p
  turns: 0.15,                  // turns over its time on screen (negative = anticlockwise)
  ring: true,                   // a hairline circle inside the text
  place: "center",              // center | left | right (where the ring stands)
  dur: 5,                       // s on screen
};

css("type-ring", `
.tr{position:absolute;inset:0;display:flex;align-items:center;padding:0 calc(var(--safe-x)*1.6)}
.tr-wrap{position:relative;width:calc(var(--tr-r)*2.4*var(--u));aspect-ratio:1}
.tr-wrap svg{position:absolute;inset:0;width:100%;height:100%;overflow:visible}
.tr-wrap text{font:600 calc(var(--tr-s)*1px)/1 var(--font-body);letter-spacing:.12em;fill:var(--ink)}
.tr-mid{position:absolute;inset:0;display:flex;align-items:center;justify-content:center}
.tr-mid span{font:600 calc(var(--tr-r)*.62*var(--u))/1 var(--font-display);color:var(--accent);letter-spacing:-.03em}
.tr-mid img{width:55%;height:55%;object-fit:contain}`);

let n = 0;
export async function build(film, knobs = {}, { at = film.tl.end, dur, parent = film.stage } = {}) {
  const k = { ...defaults, ...knobs, ...(dur != null ? { dur } : {}) }, tl = film.tl, u = film.h / 1080;
  const id = `tr-path-${++n}`, R = Math.min(k.radius, film.w * 0.38 / u), V = R * 1.2, len = 2 * Math.PI * R;
  const just = { center: "center", left: "flex-start", right: "flex-end" }[k.place] || "center";
  const box = film.add(`<div class="tr" style="justify-content:${just};--tr-r:${R};--tr-s:${k.size}">
    <div class="tr-wrap"><svg viewBox="${-V} ${-V} ${V * 2} ${V * 2}">
      <path id="${id}" d="M ${-R} 0 A ${R} ${R} 0 1 1 ${R} 0 A ${R} ${R} 0 1 1 ${-R} 0" fill="none"/>
      ${k.ring ? `<circle r="${R - k.size * 0.9}" fill="none" stroke="var(--line)" stroke-width="2"/>` : ""}
      <g class="tr-spin"><text><textPath href="#${id}" textLength="${len.toFixed(1)}" lengthAdjust="spacing"></textPath></text></g></svg>
      <div class="tr-mid">${k.src ? `<img src="${k.src}" alt="">` : k.centre ? `<span></span>` : ""}</div></div></div>`, parent);
  box.querySelector("textPath").textContent = k.text;
  const mid = box.querySelector(".tr-mid span"); if (mid) mid.textContent = k.centre;
  const wrap = box.querySelector(".tr-wrap"), spin = box.querySelector(".tr-spin"), circle = box.querySelector("circle"), midEl = box.querySelector(".tr-mid > *");
  film.show(box, at, at + k.dur);
  const out = 0.5;
  tl.fn((p, t) => {
    const s = Math.max(0, t - at), e = 1 - (1 - Math.min(1, s / 1.1)) ** 4;
    spin.setAttribute("transform", `rotate(${(-90 * (1 - e) + 360 * k.turns * (s / k.dur)).toFixed(3)})`);
  }, { at, dur: k.dur });
  tl.to(wrap, { scale: [0.7, 1], opacity: [0, 1] }, { at, dur: 1.1, ease: "outExpo" });
  if (circle) tl.to(circle, { draw: [0, 1] }, { at: at + 0.2, dur: 1, ease: "inOutCubic" });
  if (midEl) tl.to(midEl, { scale: [0.5, 1], opacity: [0, 1] }, { at: at + 0.4, dur: 0.8, ease: "outBack" });
  tl.to(wrap, { scale: 1.08, opacity: 0 }, { at: at + k.dur - out, dur: out, ease: "inCubic" });
  if (readTime(k.text.split(/\s+/).length / 2) > k.dur - 1.6) console.warn("type-ring: the ring's words need more dur to be read");
  return { end: at + k.dur, shown: at + 1.2, el: box };
}
