// Typewriter: a line types itself out behind a caret; optionally its last word is deleted and retyped through a list
// (from the website library's typewriter-word-rotator, on the film's clock).
//   const w = await build(film, { text: "Hello, we are", words: ["Halden", "roasters", "neighbours"] }, { at: 0.5 });
import { css, readTime } from "../../core/motion.js";

export const defaults = {
  text: "Hello, we are",        // typed first, and stays
  words: ["Halden"],            // typed after it, one at a time: each but the last is deleted again ([] for none)
  size: 110,                    // px at 1080p
  font: "display",              // display | mono
  cps: 14,                      // letters typed a second (deleting is 2.5x faster)
  accent: true,                 // the rotating words in the accent colour
  caret: "bar",                 // bar | block | none
  place: "center",
  each: "auto",                 // s each word holds before it is deleted ("auto" = time to read the line)
  hold: "auto",                 // s the last word holds before it leaves ("auto"; null keeps it)
};

css("typewriter", `
.tw{font:600 calc(var(--tw-size)*var(--u))/1.1 var(--font-display);letter-spacing:-.01em;text-align:left;white-space:pre-wrap;
  max-width:min(calc(1650*var(--u)),100%)}
.tw.mono{font-family:ui-monospace,"Cascadia Mono",Consolas,Menlo,monospace;letter-spacing:0}
.tw-word{color:var(--accent)}
.tw-caret{display:inline-block;width:.07em;height:.95em;background:var(--ink);vertical-align:-.1em;margin-left:.04em}
.tw-caret.block{width:.55em;opacity:.85}`);

export async function build(film, knobs = {}, { at = film.tl.end, parent } = {}) {
  const k = { ...defaults, ...knobs }, tl = film.tl;
  const layer = film.layer(k.place, { parent });
  film.show(layer, at);
  const box = film.add(`<div class="tw ${k.font === "mono" ? "mono" : ""}" style="--tw-size:${k.size}"><span class="tw-text"></span><span
    class="${k.accent ? "tw-word" : ""}"></span>${k.caret !== "none" ? `<span class="tw-caret ${k.caret}"></span>` : ""}</div>`, layer);
  const [textEl, wordEl] = box.children, caret = box.querySelector(".tw-caret");
  const sep = k.words.length && !/\s$/.test(k.text) ? " " : "";
  // reserve the widest the line gets, so a centred line doesn't slide as it types
  let widest = 0;
  for (const w of k.words.length ? k.words : [""]) {
    textEl.textContent = k.text + sep; wordEl.textContent = w;
    widest = Math.max(widest, box.getBoundingClientRect().width);
  }
  box.style.minWidth = Math.ceil(widest + 4) + "px";

  // the script: [start, end, word index or -1 for the text, typing forward?]
  const ty = n => n / k.cps, del = n => n / (k.cps * 2.5);
  const steps = [];
  let t = at + 0.3;
  steps.push({ from: t, to: t + ty(k.text.length), who: -1, dir: 1 }); t += ty(k.text.length);
  const readLine = w => readTime((k.text + " " + w).trim().split(/\s+/).length);
  let shown = t;
  k.words.forEach((w, i) => {
    t += 0.15;
    steps.push({ from: t, to: t + ty(w.length), who: i, dir: 1 }); t += ty(w.length);
    if (i === 0) shown = t;
    if (i < k.words.length - 1) {
      t += k.each === "auto" ? (i === 0 ? readLine(w) : 1 + w.length * 0.03) : k.each;
      steps.push({ from: t, to: t + del(w.length), who: i, dir: -1 }); t += del(w.length);
    }
  });
  const typedTo = t;
  tl.fn((p, now) => {
    let text = "", word = "", busy = false;
    for (const s of steps) {
      if (now < s.from) break;
      const q = Math.min(1, (now - s.from) / (s.to - s.from));
      if (q < 1) busy = true;
      if (s.who < 0) text = k.text.slice(0, Math.round(q * k.text.length));
      else {
        const w = k.words[s.who], n = s.dir > 0 ? Math.round(q * w.length) : Math.round((1 - q) * w.length);
        word = w.slice(0, n);
      }
    }
    textEl.textContent = text + (text.length === k.text.length ? sep : "");
    wordEl.textContent = word;
    if (caret) caret.style.opacity = busy || Math.floor((now - at) / 0.53) % 2 === 0 ? "" : "0";
  }, { at, dur: typedTo - at });
  if (k.hold == null) return { end: typedTo, shown, el: box, layer };
  const last = k.words[k.words.length - 1] || "";
  const out = typedTo + (k.hold === "auto" ? readLine(last) : k.hold);
  const end = tl.to(box, { opacity: [1, 0], y: [0, -30 * film.h / 1080] }, { at: out, dur: 0.4, ease: "inCubic" });
  return { end, shown, el: box, layer };
}
