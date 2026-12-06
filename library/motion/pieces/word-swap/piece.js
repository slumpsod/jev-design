// Word swap: a sentence where one word rolls through a list ("We make sites / films / brands"), each held long
// enough to read, the gap resizing to fit each word. The last word stays.
//   await build(film, { before: "We make", words: ["websites", "films", "brands"], after: "" }, { at: 1 });
import { css, readTime } from "../../core/motion.js";

export const defaults = {
  before: "We make",            // the text before the swapping word
  words: ["websites", "films", "brands"],
  after: "",                    // the text after it ("" for none)
  size: 130,                    // px at 1080p (shrinks to fit the frame if the longest word wouldn't)
  place: "center",
  accent: true,                 // the swapping word in the accent colour
  each: "auto",                 // s each word holds ("auto" = time to read the sentence, then 1 s a word)
  roll: 0.55,                   // s each roll takes
  hold: "auto",                 // s the last word holds before it leaves ("auto"; null keeps it)
};

css("word-swap", `
.ws{font:600 calc(var(--ws-size)*var(--u))/1.1 var(--font-display);letter-spacing:-.02em;margin:0;white-space:nowrap;display:flex;
  align-items:flex-start;gap:.25em}
.ws-slot{position:relative;display:inline-block;overflow:hidden;height:1.1em;vertical-align:bottom;padding:0 .02em}
.ws-slot.accent{color:var(--accent)}
.ws-word{position:absolute;left:0;top:0;white-space:nowrap}
.ws-sizer{visibility:hidden;white-space:nowrap}`);

export async function build(film, knobs = {}, { at = film.tl.end, parent } = {}) {
  const k = { ...defaults, ...knobs }, tl = film.tl, u = film.h / 1080;
  const layer = film.layer(k.place, { parent });
  film.show(layer, at);                 // nothing of it shows before it starts
  const box = film.add(`<h2 class="ws" style="--ws-size:${k.size}">${k.before ? `<span class="ws-a"></span>` : ""}
    <span class="ws-slot ${k.accent ? "accent" : ""}">${k.words.map(() => `<span class="ws-word"></span>`).join("")}</span>
    ${k.after ? `<span class="ws-b"></span>` : ""}</h2>`, layer);
  if (k.before) box.querySelector(".ws-a").textContent = k.before;
  if (k.after) box.querySelector(".ws-b").textContent = k.after;
  const slot = box.querySelector(".ws-slot"), words = [...slot.children];
  words.forEach((w, i) => w.textContent = k.words[i]);
  const scale = film.stage.getBoundingClientRect().width / film.w;
  let widths = words.map(w => w.getBoundingClientRect().width / scale);
  // too wide for the frame with its longest word? shrink the type until it fits inside the safe margins
  const room = film.w - parseFloat(getComputedStyle(film.stage).getPropertyValue("--safe-x")) * 3.4;
  box.querySelector(".ws-slot").style.width = Math.max(...widths) + "px";
  const need = box.scrollWidth;
  if (need > room) {
    box.style.setProperty("--ws-size", (k.size * room / need).toFixed(1));
    widths = words.map(w => w.getBoundingClientRect().width / scale);
  }
  const H = parseFloat(getComputedStyle(box).fontSize) * 1.1;
  tl.set(slot, { width: widths[0] + "px" }, { at: 0 });
  words.forEach((w, i) => tl.set(w, { y: i ? H : 0 }, { at: 0 }));
  tl.to(box, { opacity: [0, 1], y: [40 * u, 0] }, { at, dur: 0.7, ease: "outExpo" });
  const sentence = [k.before, k.words[0], k.after].join(" ").trim().split(/\s+/).length;
  let t = at + 0.7 + (k.each === "auto" ? readTime(sentence) : k.each);
  for (let i = 1; i < words.length; i++) {
    tl.to(words[i - 1], { y: -H }, { at: t, dur: k.roll, ease: "inOutCubic" });
    tl.to(words[i], { y: [H, 0] }, { at: t, dur: k.roll, ease: "inOutCubic" });
    tl.to(slot, { width: [widths[i - 1] + "px", widths[i] + "px"] }, { at: t, dur: k.roll, ease: "inOutCubic" });
    t += k.roll + (i < words.length - 1 ? (k.each === "auto" ? 1.0 : k.each) : 0);
  }
  const shown = t;
  tl.to(box, { scale: [1, 1.03] }, { at, dur: shown - at + 3, ease: "linear", grow: false });
  if (k.hold == null) return { end: shown, shown, el: box, layer };
  const out = shown + (k.hold === "auto" ? readTime(sentence) * 0.8 : k.hold);
  const end = tl.to(box, { opacity: 0, y: -30 * u }, { at: out, dur: 0.4, ease: "inCubic" });
  return { end, shown, el: box, layer };
}
