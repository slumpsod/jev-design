// Word cloud: short words burst out of the centre to scattered places at different sizes, drift while they are
// read, then are pulled back into the centre (from the website library's centre-out-word-cloud).
//   await build(film, { words: ["Roasting", "Brewing", "Training", "Wholesale"], title: "What we do" }, { at: 1 });
import { css, readTime, rand } from "../../core/motion.js";

export const defaults = {
  words: ["Brand", "Web", "Motion", "Type", "Print", "3D", "Sound", "Strategy"],
  title: "",                    // a line in the middle the words burst out of ("" for none)
  sizes: [52, 116],              // smallest and biggest word, px at 1080p
  accent: 1,                    // how many words (the biggest) take the accent colour
  spread: 0.8,                  // how far out they go, 0..1 of the frame
  hold: "auto",                 // s held ("auto" = time to read them all; null keeps them)
  seed: 6,
};

css("word-cloud", `
.wc{position:absolute;inset:0}
.wc-word{position:absolute;left:50%;top:50%;white-space:nowrap;font:600 calc(var(--s)*var(--u))/1 var(--font-display);letter-spacing:-.01em}
.wc-word.a{color:var(--accent)}
.wc-word.m{color:var(--muted)}
.wc-title{position:absolute;left:50%;top:50%;white-space:nowrap;font:600 calc(120*var(--u))/1 var(--font-display);letter-spacing:-.02em}`);

export async function build(film, knobs = {}, { at = film.tl.end, parent = film.stage } = {}) {
  const k = { ...defaults, ...knobs }, tl = film.tl, u = film.h / 1080, r = rand(k.seed);
  const n = k.words.length;
  const order = k.words.map((w, i) => [r(), i]).sort((a, b) => a[0] - b[0]).map(x => x[1]);
  const size = i => k.sizes[0] + (k.sizes[1] - k.sizes[0]) * (1 - order.indexOf(i) / Math.max(1, n - 1));
  const big = [...k.words.keys()].sort((a, b) => size(b) - size(a)).slice(0, k.accent);
  const box = film.add(`<div class="wc">${k.title ? `<div class="wc-title"></div>` : ""}
    ${k.words.map((w, i) => `<div class="wc-word ${big.includes(i) ? "a" : size(i) < (k.sizes[0] + k.sizes[1]) / 2 ? "m" : ""}" style="--s:${size(i).toFixed(0)}"></div>`).join("")}</div>`, parent);
  const title = box.querySelector(".wc-title"), els = [...box.querySelectorAll(".wc-word")];
  els.forEach((e, i) => e.textContent = k.words[i]);
  if (title) title.textContent = k.title;
  // place them: a spiral out from a random angle until a word's box hits nothing placed (and stays in the frame)
  const sx = film.w * 0.05 * 1.6, sy = film.h * 0.05 * 1.6, placed = [];
  if (title) { const w = title.offsetWidth, h = title.offsetHeight; placed.push([-w / 2 - 30 * u, -h / 2 - 20 * u, w / 2 + 30 * u, h / 2 + 20 * u]); }
  const pos = els.map(e => {
    const w = e.offsetWidth, h = e.offsetHeight, a0 = r() * Math.PI * 2;
    for (let s = 0; s < 4000; s++) {
      const rad = s * 1.2 * u, a = a0 + s * 0.31;
      const x = Math.cos(a) * rad * k.spread * 1.7, y = Math.sin(a) * rad * k.spread;
      const b = [x - w / 2 - 18 * u, y - h / 2 - 10 * u, x + w / 2 + 18 * u, y + h / 2 + 10 * u];
      if (b[0] < -film.w / 2 + sx || b[2] > film.w / 2 - sx || b[1] < -film.h / 2 + sy || b[3] > film.h / 2 - sy) continue;
      if (placed.some(p => b[0] < p[2] && b[2] > p[0] && b[1] < p[3] && b[3] > p[1])) continue;
      placed.push(b);
      return [x - w / 2, y - h / 2];
    }
    console.warn(`word-cloud: no room for "${e.textContent}" (fewer or smaller words)`);
    return [-w / 2, -h / 2];
  });
  film.show(box, at);
  let t = at;
  if (title) {
    tl.to(title, { x: [-title.offsetWidth / 2, -title.offsetWidth / 2], y: [-title.offsetHeight / 2 + 40 * u, -title.offsetHeight / 2], opacity: [0, 1] }, { at, dur: 0.6 });
    t += 0.35;
  }
  els.forEach((e, i) => {
    const [x, y] = pos[i], w = e.offsetWidth, h = e.offsetHeight, d = 0.08 * i;
    tl.to(e, { x: [-w / 2, x], y: [-h / 2, y], scale: [0.2, 1], opacity: [0, 1] }, { at: t + d, dur: 0.9, ease: "outExpo" });
  });
  const shown = t + 0.08 * (n - 1) + 0.9;
  const drift = (e, i, until) => tl.to(e, { x: pos[i][0] + (r() - 0.5) * 30 * u, y: pos[i][1] + (r() - 0.5) * 20 * u }, { at: shown, dur: until - shown, ease: "inOutQuad" });
  if (k.hold == null) { els.forEach((e, i) => drift(e, i, shown + 6)); return { end: shown, shown, el: box }; }
  const out = shown + (k.hold === "auto" ? readTime(n + (k.title ? k.title.split(/\s+/).length : 0)) : k.hold);
  els.forEach((e, i) => drift(e, i, out));
  let end = out;
  els.forEach((e, i) => {
    end = Math.max(end, tl.to(e, { x: -e.offsetWidth / 2, y: -e.offsetHeight / 2, scale: 0.2, opacity: 0 }, { at: out + 0.03 * (n - 1 - i), dur: 0.5, ease: "inCubic" }));
  });
  if (title) end = Math.max(end, tl.to(title, { opacity: 0, scale: 0.9 }, { at: out + 0.25, dur: 0.35, ease: "inCubic" }));
  return { end, shown, el: box };
}
