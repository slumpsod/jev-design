// Photo push: a full-frame (or framed) photo that slowly pushes in and pans (the "Ken Burns" move), with an
// optional caption. Pictures: your own (src: "/film/assets/x.jpg") or the library's photos() catalogue (placeholder
// only: a real project uses the client's photos).
//   const p = await build(film, { tags: ["architecture"], caption: "Built to last", dur: 5 }, { at: 0 });
import { css, readTime } from "../../core/motion.js";

export const defaults = {
  src: "",                      // a picture path; "" picks from the photo catalogue by tags
  tags: ["architecture"],       // photos() tags when there is no src
  seed: 1,
  frame: "full",                // full: the whole frame | inset: a framed picture with margins
  push: 0.12,                   // how far it zooms in over its time (0.12 = 12%)
  pan: "left",                  // left | right | up | down | none: the way the picture drifts
  dur: 5,                       // s on screen
  caption: "",                  // "" for none
  shade: 0.35,                  // a dark gradient under the caption, 0..1
  fadeIn: 0.6, fadeOut: 0.6,    // s (0 for a hard cut)
};

css("photo-push", `
.pp{position:absolute;inset:0;overflow:hidden}
.pp.inset{inset:calc(var(--safe-y)*1.6) calc(var(--safe-x)*1.6);border-radius:calc(18*var(--u))}
.pp img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.pp-shade{position:absolute;inset:0;background:linear-gradient(to top,rgba(0,0,0,var(--pp-shade)),transparent 55%)}
.pp-cap{position:absolute;left:calc(var(--safe-x)*1.6);right:calc(var(--safe-x)*1.6);bottom:calc(var(--safe-y)*1.6);
  font:600 calc(76*var(--u))/1.05 var(--font-display);color:#fff;letter-spacing:-.01em;max-width:calc(1200*var(--u))}`);

export async function build(film, knobs = {}, { at = film.tl.end, parent = film.stage } = {}) {
  const k = { ...defaults, ...knobs }, tl = film.tl, u = film.h / 1080;
  let src = k.src;
  if (!src) {
    const { photos } = await import("../../../demo-kit/kit.js");
    src = (await photos({ n: 1, tags: k.tags, orientation: "landscape", w: film.w, h: film.h, seed: k.seed }))[0]?.src;
  }
  const box = film.add(`<div class="pp ${k.frame === "inset" ? "inset" : ""}" style="--pp-shade:${k.shade}">
    <img src="${src}" alt="">${k.caption ? `<div class="pp-shade"></div><div class="pp-cap"></div>` : ""}</div>`, parent);
  const img = box.querySelector("img"), cap = box.querySelector(".pp-cap");
  if (cap) cap.textContent = k.caption;
  const d = 40 * u, P = { left: [d, -d, 0, 0], right: [-d, d, 0, 0], up: [0, 0, d, -d], down: [0, 0, -d, d], none: [0, 0, 0, 0] }[k.pan];
  film.show(box, at, at + k.dur);
  tl.to(img, { scale: [1.04, 1.04 + k.push], x: [P[0], P[1]], y: [P[2], P[3]] }, { at, dur: k.dur, ease: "linear" });
  if (k.fadeIn) tl.to(box, { opacity: [0, 1] }, { at, dur: k.fadeIn, ease: "linear" });
  if (cap) tl.to(cap, { opacity: [0, 1], y: [40 * u, 0] }, { at: at + 0.4, dur: 0.7, ease: "outExpo" });
  if (k.fadeOut) tl.to(box, { opacity: 0 }, { at: at + k.dur - k.fadeOut, dur: k.fadeOut, ease: "linear" });
  if (cap && readTime(k.caption.split(/\s+/).length) > k.dur - 1.2)
    console.warn(`photo-push: "${k.caption}" needs about ${readTime(k.caption.split(/\s+/).length)} s to read; dur is ${k.dur}`);
  return { end: at + k.dur, shown: at + 1.1, el: box };
}
