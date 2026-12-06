// Scramble text: a headline that decodes itself out of random glyphs, letter by letter, holds, then scrambles away.
// From the website library's scramble-decode-headline, put on the film's clock. Each letter keeps the width of its
// real letter while it is scrambled, so the line never jumps.
//   const s = await build(film, { text: "Signal over noise", kicker: "Halden audio" }, { at: 0.5 });
import { css, readTime, hash } from "../../core/motion.js";

export const defaults = {
  text: "Signal over noise",
  kicker: "",                   // a small line above, fades in ("" for none)
  size: 140,                    // px at 1080p
  font: "display",              // display | mono (a monospace face reads more like a terminal)
  order: "left",                // which letters resolve first: left | centre | random
  dur: 1.3,                     // s the decode takes
  glyphs: "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789#%&*+=/<>",
  resample: 0.07,               // s between changes of the filler glyphs (smaller = busier)
  colour: "var(--accent)",      // the scrambled letters' colour (settled letters are ink)
  place: "center",
  hold: "auto",                 // s fully readable ("auto" = time to read; null keeps it)
  exit: "scramble",             // scramble: it decodes backwards and vanishes | fade | none
  seed: 4,
};

css("scramble-text", `
.st{display:flex;flex-direction:column;gap:calc(22*var(--u));align-items:inherit;max-width:min(calc(1600*var(--u)),100%)}
.st-kicker{font:600 calc(34*var(--u))/1 var(--font-body);letter-spacing:.14em;text-transform:uppercase;color:var(--muted)}
.st-line{font:600 calc(var(--st-size)*var(--u))/1 var(--font-display);letter-spacing:-.01em;margin:0}
.st-line.mono{font-family:ui-monospace,"Cascadia Mono",Consolas,Menlo,monospace;letter-spacing:0}
.st-line .film-char{text-align:center}`);

export async function build(film, knobs = {}, { at = film.tl.end, parent } = {}) {
  const k = { ...defaults, ...knobs }, tl = film.tl;
  const layer = film.layer(k.place, { parent });
  film.show(layer, at);
  const box = film.add(`<div class="st">${k.kicker ? `<div class="st-kicker"></div>` : ""}
    <h1 class="st-line ${k.font === "mono" ? "mono" : ""}" style="--st-size:${k.size}"></h1></div>`, layer);
  const kick = box.querySelector(".st-kicker"), line = box.querySelector(".st-line");
  if (kick) kick.textContent = k.kicker;
  line.textContent = k.text;
  const chars = film.split(line, "chars");
  const real = chars.map(c => c.textContent);
  for (const c of chars) c.style.width = c.getBoundingClientRect().width + "px";   // lock each slot to its letter
  const n = chars.length;
  const rank = chars.map((_, i) => k.order === "centre" ? Math.abs(i - (n - 1) / 2) / Math.max(1, (n - 1) / 2)
    : k.order === "random" ? hash(i, 7, k.seed) : i / Math.max(1, n - 1));
  const G = k.glyphs, filler = (i, t) => G[Math.floor(hash(i, Math.floor(t / k.resample), k.seed) * G.length)];

  if (kick) tl.to(kick, { opacity: [0, 1], y: [20, 0] }, { at, dur: 0.5 });
  const start = at + (kick ? 0.2 : 0), shown = start + k.dur;
  const words = (k.kicker + " " + k.text).trim().split(/\s+/).length;
  const out = k.hold == null || k.exit === "none" ? Infinity : shown + (k.hold === "auto" ? readTime(words) : k.hold);
  const outDur = 0.7;
  // state of letter i at time t: 0 hidden, 1 scrambled, 2 settled
  const state = (i, t) => {
    const r = rank[i];
    if (t >= out && k.exit === "scramble") {
      const q = (t - out) / outDur;
      return q >= 0.45 + r * 0.55 ? 0 : q >= r * 0.5 ? 1 : 2;
    }
    const p = (t - start) / k.dur;
    if (p < r * 0.45) return 0;
    return p >= 0.35 + r * 0.65 ? 2 : 1;
  };
  const ink = getComputedStyle(line).color;
  tl.fn((p, t) => chars.forEach((c, i) => {
    if (/\s/.test(real[i])) return;
    const s = state(i, t);
    c.style.opacity = s ? "1" : "0";
    c.textContent = s === 1 ? filler(i, t) : real[i];
    c.style.color = s === 1 ? k.colour : ink;
  }), { at: start, dur: (isFinite(out) ? out + (k.exit === "scramble" ? outDur : 0) : shown) - start });
  if (!isFinite(out)) return { end: shown, shown, el: box, layer };
  let end = out + outDur;
  if (k.exit === "fade") end = tl.to(box, { opacity: 0 }, { at: out, dur: 0.4, ease: "inCubic" });
  if (kick) end = Math.max(end, tl.to(kick, { opacity: 0 }, { at: out, dur: 0.35, ease: "inCubic" }));
  return { end, shown, el: box, layer };
}
