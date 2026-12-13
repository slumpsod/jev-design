// Shape morph: a scene change with no dissolve. The outgoing scene's key object (a logo disc, a card, a badge, a
// button) gives a small squash, then a shape grows out of it to fill the frame in the next scene's colour; the next
// scene eases in from 93% to full size on top of that colour. The eye never leaves the spot it was looking at.
//   const m = await build(film, { from: badge, colour: "var(--accent)", next: sceneB }, { at: 5.2 });
//   film.show(sceneA, 0, m.cover); film.show(sceneB, m.cover);      // or build scene B after this, starting at m.cover
// Start the next scene's first thing AT m.cover (it arrives on the growing shape): a scene that only starts rising
// after the fill leaves a flat empty frame. Grow it from a real object, in a colour that differs from the frame's.
import { css } from "../../core/motion.js";

export const defaults = {
  from: [50, 50],               // where it grows from: an element (its middle and size), or [x%, y%] of the frame
  shape: "circle",              // circle | rounded (a rounded square, corners easing square as it grows) | square
  size: 160,                    // px at 1080p it starts at, when from is a point (an element gives its own size)
  colour: "var(--bg)",          // the next scene's background: the frame fills with it
  next: null,                   // the next scene's element: it eases in from 93% at the cover (and is kept above the fill)
  squash: 0.08,                 // the anticipation before it grows (0 = none)
  dur: 0.8,                     // s from the start of the growth to the frame being covered
  plate: true,                  // the fill stays as the next scene's background (false: it goes at the cover)
};

css("shape-morph", `.sm{position:absolute;inset:0;pointer-events:none;overflow:hidden}
.sm-s{position:absolute;left:0;top:0;transform-origin:50% 50%;will-change:transform}`);

function measure(film, from, size) {
  if (Array.isArray(from)) {
    const s = size * film.h / 1080;
    return { x: film.w * from[0] / 100, y: film.h * from[1] / 100, w: s, h: s };
  }
  const r = from.getBoundingClientRect(), st = film.stage.getBoundingClientRect(), k = film.w / st.width;
  return { x: (r.left + r.width / 2 - st.left) * k, y: (r.top + r.height / 2 - st.top) * k, w: r.width * k, h: r.height * k };
}

export async function build(film, knobs = {}, { at = film.tl.end, parent = film.stage } = {}) {
  const k = { ...defaults, ...knobs }, tl = film.tl;
  const m = measure(film, k.from, k.size), d = Math.max(m.w, m.h, 8);
  const box = film.add(`<div class="sm"><div class="sm-s"></div></div>`, parent);
  const s = box.firstElementChild;
  const r0 = k.shape === "circle" ? "50%" : k.shape === "rounded" ? `${d * 0.22}px` : "0";
  Object.assign(s.style, { width: d + "px", height: d + "px", left: m.x - d / 2 + "px", top: m.y - d / 2 + "px",
    background: k.colour, borderRadius: r0 });
  // big enough to cover the frame from that point: twice the distance to the farthest corner
  const far = Math.max(...[[0, 0], [film.w, 0], [0, film.h], [film.w, film.h]].map(([x, y]) => Math.hypot(x - m.x, y - m.y)));
  const big = (2 * far * (k.shape === "circle" ? 1.02 : 1.45)) / d;
  // cover: the moment to start the next scene. It comes while the shape is still growing (three quarters through), so
  // the next scene rides in on the fill instead of after a beat of flat colour; the fill drops behind it then.
  const pre = k.squash ? 0.16 : 0, grow = at + pre, full = grow + k.dur, cover = grow + k.dur * 0.7;
  if (k.plate) film.show(box, at); else film.show(box, at, full + 0.05);
  tl.set(s, { scaleX: 0.6, scaleY: 0.6 }, { at: 0 });
  if (k.squash) {             // one pose of squash on the spot, then it springs out
    tl.to(s, { scaleX: [0.6, 1 + k.squash * 0.5], scaleY: [0.6, 1 - k.squash] }, { at, dur: pre, ease: "outCubic" });
  }
  tl.to(s, { scaleX: [k.squash ? 1 + k.squash * 0.5 : 0.6, big], scaleY: [k.squash ? 1 - k.squash : 0.6, big] },
    { at: grow, dur: k.dur, ease: "inOutQuart" });
  if (k.shape === "rounded") tl.to(s, { borderRadius: [`${d * 0.22}px`, "0px"] }, { at: grow + k.dur * 0.4, dur: k.dur * 0.6, ease: "inCubic" });
  // the fill is the top layer while it grows, then the next scene's background
  tl.fn((_, t) => { box.style.zIndex = t < cover ? 60 : 0; }, { at: 0, dur: Infinity, grow: false });
  if (k.next) {
    tl.fn((_, t) => { k.next.style.zIndex = t >= cover ? 61 : ""; }, { at: 0, dur: Infinity, grow: false });
    tl.to(k.next, { scale: [0.93, 1], opacity: [0, 1] }, { at: cover, dur: 0.6, ease: "outCubic" });
  }
  return { cover, full, end: Math.max(full, cover + (k.next ? 0.6 : 0)), el: box };
}
