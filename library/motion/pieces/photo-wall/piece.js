// Photo wall: columns of pictures sliding past each other, neighbouring columns going opposite ways, the whole wall
// slightly turned; rectangles or tall ovals; an optional headline on a shade over it. From the website library's
// mixed-aspect-media-wall and oval-mask-photo-flow, on the film's clock.
//   await build(film, { tags: ["food"], title: "Made by hand" }, { at: 1, dur: 5 });
import { css, readTime, rand } from "../../core/motion.js";

export const defaults = {
  srcs: [],                     // picture paths; [] picks from the photo catalogue by tags (placeholder only)
  tags: ["architecture"],
  cols: 5,                      // columns across the frame (3-7)
  shape: "rect",                // rect | oval (tall lens shapes)
  gap: 22,                      // px at 1080p
  rotate: -8,                   // deg the wall is turned
  speed: 70,                    // px a second each column travels (at 1080p)
  title: "",                    // over the wall on a shade ("" for none)
  shade: 0.5,                   // how dark the shade under the title is, 0..1
  dur: 5,                       // s on screen
  fadeIn: 0.5, fadeOut: 0.5,
  seed: 5,
};

css("photo-wall", `
.pw{position:absolute;inset:0;overflow:hidden;background:var(--bg)}
.pw-wall{position:absolute;left:-15%;right:-15%;top:-30%;bottom:-30%;display:flex;gap:calc(var(--pw-gap)*var(--u));justify-content:center}
.pw-col{flex:1;display:flex;flex-direction:column;gap:calc(var(--pw-gap)*var(--u))}
.pw-col img{width:100%;display:block;object-fit:cover;border-radius:calc(14*var(--u))}
.pw.oval .pw-col img{border-radius:50%}
.pw-shade{position:absolute;inset:0;background:radial-gradient(ellipse at center,rgba(0,0,0,var(--pw-shade)) 0,rgba(0,0,0,calc(var(--pw-shade)*.6)) 60%,transparent 100%)}
.pw-title{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;text-align:center;padding:0 calc(var(--safe-x)*2);
  font:600 calc(130*var(--u))/1 var(--font-display);letter-spacing:-.02em;color:#fff}`);

export async function build(film, knobs = {}, { at = film.tl.end, dur, parent = film.stage } = {}) {
  const k = { ...defaults, ...knobs, ...(dur != null ? { dur } : {}) }, tl = film.tl, u = film.h / 1080, r = rand(k.seed);
  const per = 5, need = k.cols * per;
  let srcs = k.srcs;
  if (!srcs.length) {
    const { photos } = await import("../../../demo-kit/kit.js");
    srcs = (await photos({ n: Math.min(need, 18), tags: k.tags, w: 600, h: 800, seed: k.seed })).map(p => p.src);
  }
  const ratio = () => k.shape === "oval" ? 1.55 : [0.75, 1.25, 1, 1.4, 0.8][Math.floor(r() * 5)];
  let idx = 0;
  const cols = Array.from({ length: k.cols }, () => Array.from({ length: per }, () =>
    `<img src="${srcs[idx++ % srcs.length]}" alt="" style="aspect-ratio:1/${ratio().toFixed(2)}">`).join(""));
  const box = film.add(`<div class="pw ${k.shape === "oval" ? "oval" : ""}" style="--pw-gap:${k.gap};--pw-shade:${k.shade}">
    <div class="pw-wall" style="transform:rotate(${k.rotate}deg)">${cols.map(c => `<div class="pw-col">${c}</div>`).join("")}</div>
    ${k.title ? `<div class="pw-shade"></div><div class="pw-title"><span></span></div>` : ""}</div>`, parent);
  const colEls = [...box.querySelectorAll(".pw-col")], title = box.querySelector(".pw-title span"),   // a span: split words keep their spaces (a flex box drops them)
    shadeEl = box.querySelector(".pw-shade");
  if (title) title.textContent = k.title;
  film.show(box, at, at + k.dur);
  const travel = k.speed * u * k.dur;
  colEls.forEach((c, i) => {
    const dir = i % 2 ? 1 : -1, off = (r() - 0.5) * 200 * u;
    tl.to(c, { y: [off - dir * travel / 2, off + dir * travel / 2] }, { at, dur: k.dur, ease: "linear" });
  });
  if (k.fadeIn) tl.to(box, { opacity: [0, 1] }, { at, dur: k.fadeIn, ease: "linear" });
  let shown = at + k.fadeIn;
  if (title) {
    tl.to(shadeEl, { opacity: [0, 1] }, { at: at + 0.3, dur: 0.6, ease: "linear" });
    shown = tl.to(film.split(title, "words", { mask: true }), { y: [150 * u, 0] }, { at: at + 0.5, dur: 0.8, stagger: 0.08, ease: "outExpo" });
    const need = readTime(k.title.split(/\s+/).length);
    if (shown + need > at + k.dur - k.fadeOut) console.warn(`photo-wall: "${k.title}" needs about ${need} s to read; give it more dur`);
  }
  if (k.fadeOut) tl.to(box, { opacity: 0 }, { at: at + k.dur - k.fadeOut, dur: k.fadeOut, ease: "linear" });
  return { end: at + k.dur, shown, el: box };
}
