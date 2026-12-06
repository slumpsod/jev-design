// Before / after: two pictures in one frame with a divider that sweeps across, uncovering the "after" (from the
// website library's clip-split-compare-slider, with the hand on it played by the film's clock).
//   await build(film, { before: "/film/assets/old-site.png", after: "/film/assets/new-site.png" }, { at: 1 });
import { css, readTime } from "../../core/motion.js";

export const defaults = {
  before: "",                   // a picture path; "" = the after picture, greyed and flattened
  after: "",                    // a picture path; "" picks a photo from the catalogue by tags (placeholder only)
  tags: ["interior"],
  labels: ["Before", "After"],  // ["", ""] for none
  stops: [0.5, 1],              // where the divider stops in turn (share of the frame showing "after", from the left)
  each: 1.2,                    // s it rests at each stop
  move: 1.1,                    // s each move takes
  frame: "full",                // full | inset (framed with margins and rounded corners)
  fit: "cover",                 // cover | contain (screenshots you need whole)
  handle: true,                 // the round grip on the divider
  fadeOut: 0.5,
  seed: 2,
};

css("before-after", `
.ba{position:absolute;inset:0;overflow:hidden;background:var(--surface)}
.ba.inset{inset:calc(var(--safe-y)*1.6) calc(var(--safe-x)*1.6);border-radius:calc(18*var(--u))}
.ba img{position:absolute;inset:0;width:100%;height:100%}
.ba-after{position:absolute;inset:0}
.ba-div{position:absolute;top:0;bottom:0;left:0;width:calc(4*var(--u));margin-left:calc(-2*var(--u));background:#fff;
  box-shadow:0 0 calc(18*var(--u)) rgba(0,0,0,.35)}
.ba-grip{position:absolute;top:50%;left:50%;width:calc(84*var(--u));height:calc(84*var(--u));margin:calc(-42*var(--u));border-radius:50%;
  background:#fff;box-shadow:0 calc(6*var(--u)) calc(24*var(--u)) rgba(0,0,0,.3);display:flex;align-items:center;justify-content:center;
  gap:calc(10*var(--u));color:#111;font:700 calc(40*var(--u))/1 var(--font-body)}
.ba-label{position:absolute;top:calc(var(--safe-y)*1.4);font:600 calc(40*var(--u))/1 var(--font-body);letter-spacing:.08em;
  text-transform:uppercase;color:#fff;background:rgba(0,0,0,.45);padding:calc(14*var(--u)) calc(22*var(--u));border-radius:calc(10*var(--u))}
.ba-label.l{left:calc(var(--safe-x)*1.4)}.ba-label.r{right:calc(var(--safe-x)*1.4)}`);

export async function build(film, knobs = {}, { at = film.tl.end, parent = film.stage } = {}) {
  const k = { ...defaults, ...knobs }, tl = film.tl, u = film.h / 1080;
  let after = k.after;
  if (!after) {
    const { photos } = await import("../../../demo-kit/kit.js");
    after = (await photos({ n: 1, tags: k.tags, orientation: "landscape", w: film.w, h: film.h, seed: k.seed }))[0]?.src;
  }
  const before = k.before || after, greyed = !k.before;
  const box = film.add(`<div class="ba ${k.frame === "inset" ? "inset" : ""}">
    <img class="ba-b" src="${before}" alt="" style="object-fit:${k.fit};${greyed ? "filter:grayscale(1) contrast(.75) brightness(.9)" : ""}">
    <div class="ba-after"><img src="${after}" alt="" style="object-fit:${k.fit}"></div>
    ${k.labels[1] ? `<div class="ba-label l"></div>` : ""}${k.labels[0] ? `<div class="ba-label r"></div>` : ""}
    <div class="ba-div">${k.handle ? `<div class="ba-grip" data-check-ignore="all"><span>‹</span><span>›</span></div>` : ""}</div></div>`, parent);
  const aft = box.querySelector(".ba-after"), div = box.querySelector(".ba-div");
  const lA = box.querySelector(".ba-label.l"), lB = box.querySelector(".ba-label.r");
  if (lA) lA.textContent = k.labels[1];
  if (lB) lB.textContent = k.labels[0];
  const w = box.offsetWidth;                                  // unscaled, even in the preview player
  film.show(box, at);
  tl.to(box, { opacity: [0, 1] }, { at, dur: 0.5, ease: "linear" });
  // the divider: share s of the frame showing "after" -> its clip and its x
  tl.set(aft, { inset: [0, 100, 0, 0] }, { at: 0 });
  tl.set(div, { x: 0, opacity: 0 }, { at: 0 });
  if (lA) tl.set(lA, { opacity: 0 }, { at: 0 });
  let t = at + 0.5 + Math.max(0.6, readTime(1));            // the "before" is seen alone first
  if (lB) tl.to(lB, { opacity: [0, 1], y: [-12 * u, 0] }, { at: at + 0.3, dur: 0.5 });
  tl.to(div, { opacity: 1 }, { at: t, dur: 0.25, ease: "linear" });     // as it leaves the edge: never a half grip parked at x = 0
  let shown = t;
  k.stops.forEach((s, i) => {
    tl.to(aft, { inset: [0, (1 - s) * 100, 0, 0] }, { at: t, dur: k.move, ease: "inOutCubic" });
    tl.to(div, { x: s * w }, { at: t, dur: k.move, ease: "inOutCubic" });
    if (i === 0 && lA) tl.to(lA, { opacity: 1 }, { at: t + k.move * 0.4, dur: 0.4 });
    if (s >= 0.999 && lB) tl.to(lB, { opacity: 0 }, { at: t + k.move * 0.5, dur: 0.3 });
    t += k.move;
    if (i === 0) shown = t;
    t += k.each;
  });
  if (k.stops[k.stops.length - 1] >= 0.999) tl.to(div, { opacity: 0 }, { at: t - k.each, dur: 0.2, ease: "linear" });
  const end = k.fadeOut ? tl.to(box, { opacity: 0 }, { at: t, dur: k.fadeOut, ease: "linear" }) : t;
  return { end, shown, el: box };
}
