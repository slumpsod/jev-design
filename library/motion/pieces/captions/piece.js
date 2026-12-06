// Captions: words appearing as they would be spoken, a few at a time, the current word picked out (the social-video
// style). Give it the text and a speaking pace; it breaks the text into short screens and times them.
//   const c = await build(film, { text: "We roast in small batches, slowly, by hand." }, { at: 1 });
import { css } from "../../core/motion.js";

export const defaults = {
  text: "Every frame of this film was drawn from time alone, so it renders the same on any machine.",
  wps: 2.6,                     // words per second (2.3-3 is natural speech)
  perScreen: 4,                 // words on screen at once (3-6)
  place: "bottom",              // bottom | center | top
  size: 64,                     // px at 1080p
  style: "pop",                 // pop: the whole screen shows, the word being said scales up in the accent colour | plain: words appear one by one
  plate: true,                  // a dark plate behind (for photos and footage)
};

css("captions", `
.cp{display:flex;justify-content:center;width:100%}
.cp-screen{position:absolute;left:0;right:0;margin:0 auto;width:max-content;display:flex;flex-wrap:wrap;justify-content:center;gap:0 .28em;
  font:700 calc(var(--cp-size)*var(--u))/1.15 var(--font-body);max-width:min(calc(1400*var(--u)),100%);text-align:center}
.cp-screen.plate{background:rgba(0,0,0,.62);color:#fff;padding:calc(14*var(--u)) calc(28*var(--u));border-radius:calc(14*var(--u))}
.cp-w{display:inline-block;transform-origin:50% 70%}`);

export async function build(film, knobs = {}, { at = film.tl.end, parent } = {}) {
  const k = { ...defaults, ...knobs }, tl = film.tl;
  const layer = film.layer(k.place, { parent });
  film.show(layer, at);                 // nothing of it shows before it starts
  const host = film.add(`<div class="cp" style="--cp-size:${k.size};position:relative;height:calc(${k.size * 2.6}*var(--u))"></div>`, layer);
  const words = k.text.split(/\s+/).filter(Boolean);
  const screens = [];
  // a new screen at the end of a sentence or clause (once it has 2 words), or when it is full
  let cur = [];
  for (const w of words) {
    cur.push(w);
    if (cur.length >= k.perScreen || (/[.!?]$/.test(w) && cur.length >= 2) || (/[,;:]$/.test(w) && cur.length >= k.perScreen - 1)) { screens.push(cur); cur = []; }
  }
  if (cur.length) screens.push(cur);
  const step = 1 / k.wps;
  let t = at;
  const pos = k.place === "top" ? "top:0" : k.place === "center" ? "top:50%;margin-top:calc(-0.6em)" : "bottom:0";
  screens.forEach((ws, si) => {
    const scr = film.add(`<div class="cp-screen ${k.plate ? "plate" : ""}" data-check-ignore="timing" style="${pos}">${ws.map(() => `<span class="cp-w"></span>`).join("")}</div>`, host);
    const spans = [...scr.children];
    spans.forEach((s, i) => s.textContent = ws[i]);
    const start = t, end = t + ws.length * step + (si === screens.length - 1 ? 0.8 : 0.25);
    film.show(scr, start, end);
    spans.forEach((s, i) => {
      const wt = start + i * step;
      if (k.style !== "pop") {                // plain: each word appears as it is said
        tl.set(s, { opacity: 0 }, { at: 0 });
        tl.set(s, { opacity: 1 }, { at: wt });
      } else {                                // pop: the screen shows whole, the word being said lights up
        tl.to(s, { scale: [1, 1.12], color: ["#ffffff", "var(--accent)"] }, { at: wt, dur: 0.12, ease: "outCubic" });
        tl.to(s, { scale: 1, color: "#ffffff" }, { at: wt + step, dur: 0.15 });
      }
    });
    t = start + ws.length * step + 0.25;
  });
  return { end: t + 0.55, shown: t, el: host, layer };
}
