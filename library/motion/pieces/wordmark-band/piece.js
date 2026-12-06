// Wordmark band: one word (a name) set exactly as wide as the frame, its letters rising from behind a line one after
// another, with small print above and below it; then the letters drop away. From the website library's
// full-width-wordmark-band and svg-fit-line-wordmark.
//   await build(film, { word: "HALDEN", above: "Coffee roasters", below: "Antwerp · since 2014" }, { at: 0.5 });
import { css, readTime } from "../../core/motion.js";

export const defaults = {
  word: "HALDEN",
  above: "",                    // small print above, left and right halves split at " | " (e.g. "Coffee | No. 01")
  below: "",                    // small print below, the same way
  width: 100,                   // % of the safe width the word fills
  y: "center",                  // center | bottom (the band sits on the bottom margin) | top
  accent: false,                // the word in the accent colour
  rule: true,                   // hairlines above and below the word
  stagger: 0.05,
  hold: "auto",
};

css("wordmark-band", `
.wb{position:absolute;left:calc(var(--safe-x)*1.6);right:calc(var(--safe-x)*1.6);display:flex;flex-direction:column;gap:calc(16*var(--u))}
.wb-print{display:flex;justify-content:space-between;font:500 calc(32*var(--u))/1 var(--font-body);letter-spacing:.12em;text-transform:uppercase;color:var(--muted)}
.wb-word{font:700 100px/.8 var(--font-display);letter-spacing:-.03em;white-space:nowrap;margin:0;padding:.04em 0}
.wb-word.a{color:var(--accent)}
.wb-rule{height:2px;background:var(--ink);transform-origin:0 50%}`);

export async function build(film, knobs = {}, { at = film.tl.end, parent = film.stage } = {}) {
  const k = { ...defaults, ...knobs }, tl = film.tl, u = film.h / 1080;
  const halves = s => s ? (s.includes("|") ? s.split("|").map(x => x.trim()) : [s, ""]) : null;
  const A = halves(k.above), B = halves(k.below);
  const pos = k.y === "bottom" ? "bottom:calc(var(--safe-y)*1.6)" : k.y === "top" ? "top:calc(var(--safe-y)*1.6)" : "top:50%;transform:translateY(-50%)";
  const box = film.add(`<div class="wb" style="${pos}">
    ${A ? `<div class="wb-print"><span></span><span></span></div>` : ""}${k.rule ? `<div class="wb-rule"></div>` : ""}
    <h1 class="wb-word ${k.accent ? "a" : ""}"></h1>${k.rule ? `<div class="wb-rule"></div>` : ""}
    ${B ? `<div class="wb-print"><span></span><span></span></div>` : ""}</div>`, parent);
  const word = box.querySelector(".wb-word"), prints = [...box.querySelectorAll(".wb-print")], rules = [...box.querySelectorAll(".wb-rule")];
  word.textContent = k.word;
  // fit: measured at 100px, scaled to the width (and never taller than 45% of the frame)
  word.style.width = "max-content";                     // measure the word itself, not the line it sits on
  const target = box.offsetWidth * k.width / 100, fs = Math.min(100 * target / word.offsetWidth, film.h * 0.45);
  word.style.width = "";
  word.style.fontSize = fs.toFixed(2) + "px";
  [A, B].filter(Boolean).forEach((h, i) => { const sp = prints[i].children; sp[0].textContent = h[0]; sp[1].textContent = h[1]; });
  const chars = film.split(word, "chars", { mask: true });
  film.show(box, at);
  if (rules.length) tl.to(rules, { scaleX: [0, 1] }, { at, dur: 0.8, stagger: 0.1, ease: "inOutCubic" });
  const shown = tl.to(chars, { y: [fs * 1.1, 0] }, { at: at + 0.2, dur: 0.9, stagger: k.stagger, ease: "outExpo" });
  if (prints.length) tl.to(prints, { opacity: [0, 1], y: [10 * u, 0] }, { at: at + 0.5, dur: 0.6, stagger: 0.12 });
  if (k.hold == null) return { end: shown, shown, el: box };
  const words = [k.word, k.above, k.below].join(" ").replace(/\|/g, " ").split(/\s+/).filter(Boolean).length;
  const out = shown + (k.hold === "auto" ? readTime(words) : k.hold);
  let end = tl.to(chars, { y: -fs * 1.1 }, { at: out, dur: 0.5, stagger: k.stagger * 0.6, ease: "inCubic" });
  if (prints.length) tl.to(prints, { opacity: 0 }, { at: out, dur: 0.3 });
  if (rules.length) end = Math.max(end, tl.to(rules, { scaleX: 0 }, { at: out + 0.15, dur: 0.45, ease: "inCubic" }));
  return { end, shown, el: box };
}
