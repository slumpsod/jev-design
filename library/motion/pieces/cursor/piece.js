// Cursor: a pointer that acts on the screen the way a person would. It glides in on an eased arc, hovers, clicks
// (it dips and a ring ripples out), and drags things (the thing lifts with a shadow, follows, and settles where it is
// dropped). Seeing the press before the change is what makes a screen feel used rather than shown. It returns when
// each action happens, so the screen's change, a line or a sound can land on it.
//   const c = await build(film, { steps: [{ to: btn, do: "click" }, { to: [70, 40], do: "hover" }] }, { at: 2 });
//   film.tl.to(panel, { opacity: [0, 1] }, { at: c.acts[0], dur: 0.3 });   // the click opens the panel
import { css } from "../../core/motion.js";

export const defaults = {
  steps: [{ to: [50, 50], do: "click" }],   // in order. to: [x%, y%] of the frame, or an element (its middle) on screen
                                            // do: click | hover | drag (drag also needs drop: [x%, y%] or an element,
                                            // and moves `to`'s element, or `grab`, with it) ; wait: s to pause after
  from: [108, 104],             // where it comes in from, in % (off the frame: bottom right)
  style: "arrow",               // arrow | hand | dot (a touch: a soft dot, for a phone)
  size: 1,                      // 1 = a desktop pointer at 1080p
  speed: 1,                     // >1 moves faster
  sound: true,                  // a soft click on each click, a pop when a drag is dropped
  leave: true,                  // it glides back off the frame after the last step
};

css("cursor", `
.cu{position:absolute;left:0;top:0;width:0;height:0;pointer-events:none;z-index:40}
.cu-p{position:absolute;left:0;top:0;transform-origin:0 0;filter:drop-shadow(0 calc(3*var(--u)) calc(5*var(--u)) rgba(0,0,0,.35))}
.cu-r{position:absolute;left:0;top:0;width:calc(60*var(--u));height:calc(60*var(--u));margin:calc(-30*var(--u)) 0 0 calc(-30*var(--u));
  border-radius:50%;border:calc(4*var(--u)) solid var(--accent);opacity:0}
.cu-dot{width:calc(54*var(--u));height:calc(54*var(--u));margin:calc(-27*var(--u)) 0 0 calc(-27*var(--u));border-radius:50%;
  background:rgba(255,255,255,.55);border:calc(3*var(--u)) solid rgba(255,255,255,.9)}`);

const SHAPES = {
  arrow: `<svg viewBox="0 0 24 34" style="width:calc(34*var(--u))"><path d="M2 2 L2 27 L8.5 21 L13 31.5 L17.5 29.5 L13 19.5 L21.5 19.5 Z"
    fill="#fff" stroke="#111" stroke-width="2" stroke-linejoin="round"/></svg>`,
  hand: `<svg viewBox="0 0 28 32" style="width:calc(38*var(--u));margin:calc(-2*var(--u)) 0 0 calc(-11*var(--u))"><path d="M10 2.5c1.6 0 2.7 1.2 2.7 2.8v8.2l1-.2c1.6-.3 3 .7 3.3 2.1l.9-.1c1.6-.2 2.9.8 3.1 2.2l.7-.1c1.6-.1 2.8 1.1 2.8 2.6v4.6c0 4-3.2 7.4-7.3 7.4h-3.3c-2.3 0-4.4-1.1-5.8-3l-5.2-7c-.9-1.2-.6-2.9.6-3.7 1.1-.8 2.6-.6 3.5.4l1.1 1.3V5.3c0-1.6 1.1-2.8 2.6-2.8z"
    fill="#fff" stroke="#111" stroke-width="1.8" stroke-linejoin="round"/></svg>`,
  dot: `<div class="cu-dot"></div>`,
};

// a point in frame px: [x%, y%], or an element's middle (where it will be at time t: it is measured now, so place
// the element before building the cursor)
function point(film, to) {
  if (Array.isArray(to)) return [film.w * to[0] / 100, film.h * to[1] / 100];
  const r = to.getBoundingClientRect(), s = film.stage.getBoundingClientRect(), k = film.w / s.width;
  return [(r.left + r.width / 2 - s.left) * k, (r.top + r.height / 2 - s.top) * k];
}

const ease = p => p < .5 ? 4 * p ** 3 : 1 - (-2 * p + 2) ** 3 / 2;

export async function build(film, knobs = {}, { at = film.tl.end, parent = film.stage } = {}) {
  const k = { ...defaults, ...knobs }, tl = film.tl, u = film.h / 1080;
  const box = film.add(`<div class="cu"><div class="cu-r"></div><div class="cu-p">${SHAPES[k.style] || SHAPES.arrow}</div></div>`, parent);
  const [ring, ptr] = box.children;
  // plan the whole path: legs (move from A to B over [t0, t1]) and actions
  let pos = point(film, k.from), t = at;
  const legs = [], acts = [], presses = [], drags = [];
  for (const s of k.steps) {
    const target = point(film, s.to);
    const dist = Math.hypot(target[0] - pos[0], target[1] - pos[1]) / u;
    const dur = Math.min(1.1, Math.max(0.45, 0.3 + dist / 1800)) / k.speed;
    legs.push({ a: pos, b: target, t0: t, t1: t + dur });
    t += dur + 0.12;
    pos = target;
    if (s.do === "click") {
      presses.push(t); acts.push(t);
      if (k.sound) film.sound("click-mouse-soft", t);
      t += 0.3;
    } else if (s.do === "drag") {
      const el = s.grab || (Array.isArray(s.to) ? null : s.to), end = point(film, s.drop);
      const ddist = Math.hypot(end[0] - pos[0], end[1] - pos[1]) / u;
      const ddur = Math.min(1.3, Math.max(0.6, 0.4 + ddist / 1500)) / k.speed;
      presses.push(t);
      const lift = t + 0.15;
      legs.push({ a: pos, b: end, t0: lift, t1: lift + ddur });
      if (el) drags.push({ el, dx: end[0] - pos[0], dy: end[1] - pos[1], t0: t, lift, t1: lift + ddur });
      t = lift + ddur;
      acts.push(t);
      if (k.sound) film.sound("pop-small-in", t);
      pos = end;
      t += 0.3;
    } else {
      acts.push(t);
      t += 0.35;
    }
    t += s.wait || 0;
  }
  if (k.leave) legs.push({ a: pos, b: [film.w * 1.1, film.h * 1.08], t0: t + 0.2, t1: t + 0.9 / k.speed });
  const end = legs.length ? legs[legs.length - 1].t1 : t;
  film.show(box, at, end);
  // the pointer's place at any time: on a leg, eased, bowed a little to one side (hands don't move in straight lines)
  tl.fn((_, ft) => {
    let x = legs[0].a[0], y = legs[0].a[1];
    for (const L of legs) {
      if (ft < L.t0) break;
      const p = ease(Math.min(1, (ft - L.t0) / (L.t1 - L.t0)));
      const dx = L.b[0] - L.a[0], dy = L.b[1] - L.a[1], bow = Math.sin(Math.PI * p) * 0.12;
      x = L.a[0] + dx * p - dy * bow; y = L.a[1] + dy * p + dx * bow;
    }
    const press = presses.find(q => ft >= q - 0.02 && ft < q + 0.22);
    const dip = press == null ? 1 : 1 - 0.14 * Math.sin(Math.PI * (ft - press + 0.02) / 0.24);
    const held = drags.find(d => ft >= d.t0 && ft <= d.t1) ? 0.9 : 1;
    box.style.transform = `translate(${x}px,${y}px)`;
    ptr.style.transform = `scale(${k.size * dip * held})`;
    const rp = presses.find(q => ft >= q && ft < q + 0.55);
    ring.style.opacity = rp == null ? 0 : 0.9 * (1 - (ft - rp) / 0.55);
    ring.style.transform = rp == null ? "scale(0.2)" : `scale(${0.3 + 1.2 * ease((ft - rp) / 0.55)})`;
  }, { at, dur: Math.max(0.01, end - at) });
  // dragged things: lift (a shadow, a little bigger), follow the pointer, settle with a small bounce
  for (const d of drags) {
    const shadow = q => `0 ${24 * u * q}px ${48 * u * q}px rgba(0,0,0,${(0.28 * q).toFixed(3)})`;
    tl.fn((_, ft) => {
      const q = ft < d.t0 ? 0 : ft < d.lift ? (ft - d.t0) / (d.lift - d.t0) : ft < d.t1 ? 1 : Math.max(0, 1 - (ft - d.t1) / 0.4);
      d.el.style.boxShadow = q ? shadow(q) : "";
    }, { at: d.t0, dur: d.t1 + 0.4 - d.t0 });
    tl.to(d.el, { scale: [1, 1.06] }, { at: d.t0, dur: 0.15, ease: "outCubic" });
    tl.to(d.el, { x: [0, d.dx], y: [0, d.dy] }, { at: d.lift, dur: d.t1 - d.lift, ease: "inOutCubic" });
    tl.to(d.el, { scale: [1.06, 1] }, { at: d.t1, dur: 0.45, ease: "spring" });
  }
  return { end, shown: legs[0] ? legs[0].t1 : at, acts, el: box };
}
