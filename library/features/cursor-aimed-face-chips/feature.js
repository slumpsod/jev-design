// library/features/cursor-aimed-face-chips/feature.js
// Built from the technique recorded in library/sources/sites/twomuch.yaml (study only - none of that site's code,
// copy or images are used here). CSS 3D in the DOM with one hand-written damped spring, so it survives a build
// with no WebGL - on the studied page these chips are the only 3D that is not drawn on a canvas.
//
// Each chip is a small preserve-3d plate with its picture standing `face-depth` in front of it. One loop takes
// atan2(pointer - chip centre) and springs rotateX/rotateY to tilt*cos / -tilt*sin of that angle, so every chip
// aims at the cursor; while nobody is near, an interval keeps re-rolling a random tilt (the studied idle fidget).
// The page owns the clock: call step(dtSeconds) from its single rAF, next to the physics and the camera.
import { placeholders } from "../../demo-kit/kit.js";

export const defaults = {
  "chip-count": 2,
  "chip-size": 18,                 // px; fixed, so the chips stay readable on a phone
  "chip-images": null,             // [{src}] or [url]; null = the kit's placeholder tiles
  "chip-shape": "oval",            // | round | square | notched
  "face-depth": 9,                 // px the picture sits in front of its plate
  "tilt-amplitude": 30,            // deg; the personality of the swing
  "spring-stiffness": 500,
  "spring-damping": 50,            // the studied pairing: 500 over 50
  "pointer-tracking": true,
  "idle-reroll": true,
  "idle-interval": 2000,           // ms
  "idle-range": 30,                // deg a random tilt may land (studied 60 * sin(rand*PI) - 30)
  "track-when-scrolling": true,
  "hover-lift": 0,
  "active-tilt": "[0, 0, 0]",      // the posture a chip holds while its link is the current one
  gap: 8,
  "min-hit-area": 32,              // the invisible target around a chip that looks 18 px
  "pause-offscreen": true,
  "debug-outline": false,
  // wiring, not design knobs:
  "mount-point": null,               // element to add the chips to (root is searched for [data-chips] first)
  "self-loop": false,                // true = own a rAF (a demo); pages call step() from their own clock
};

// One damped spring, solved per frame by Euler integration of the physical equation
// a = (-k*x - c*v)/m: `spring-stiffness` is the restoring force, `spring-damping` the drag. 500 over 50
// arrives fast with at most one small overshoot, which is the studied feel; nothing sleeps while at target.
class Spring {
  constructor(k, c) { this.k = k; this.c = c; this.x = 0; this.v = 0; }
  step(dt, target) {                                     // dt in seconds
    const h = 1 / 120, n = Math.max(1, Math.min(8, Math.round(dt / h) || 1));
    for (let i = 0; i < n; i++) {
      const a = -this.k * this.x - this.c * this.v;
      this.v += a * h; this.x += this.v * h;
    }
    return target - this.x;                                // absolute angle in deg
  }
}

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const host = k["mount-point"] || (root && (root.querySelector("[data-chips]") || root)) || document.body;

  let imgs = k["chip-images"] || [];
  if (!imgs.length) { const t = placeholders(Math.max(1, k["chip-count"] | 0), { w: 64, h: 64, palette: ["#f7f7f7", "#e2ff70", "#68340e", "#0a0a0a", "#cbcbcb"] }); imgs = t.map(u => ({ src: u })); }
  else imgs = imgs.map(o => typeof o === "string" ? { src: o } : o);

  const wrap = document.createElement("div");
  wrap.className = "caf-chips";
  wrap.setAttribute("aria-hidden", "true");
  host.appendChild(wrap);

  const css = document.createElement("style");
  css.id = "caf-css";
  css.textContent = `
  .caf-chips{display:flex;align-items:center;gap:${k.gap}px;perspective:340px}
  .caf-chip{position:relative;width:${k["chip-size"]}px;height:${k["chip-size"]}px;transform-style:preserve-3d;
    flex:0 0 auto;pointer-events:auto;touch-action:none}
  .caf-hit{position:absolute;left:50%;top:50%;width:${Math.max(k["min-hit-area"], k["chip-size"])}px;height:${Math.max(k["min-hit-area"], k["chip-size"])}px;transform:translate(-50%,-50%);border-radius:50%}
  .caf-plate,.caf-face,.caf-side{position:absolute;inset:0;transform-style:preserve-3d}
  .caf-plate{background:#ffffff;box-shadow:0 1px 2px rgba(10,10,10,.22),0 0 0 1px rgba(10,10,10,.06)}
  .caf-face{transform:translateZ(${k["face-depth"]}px)}
  .caf-face img{width:100%;height:100%;display:block;object-fit:cover;backface-visibility:hidden}
  .caf-side{background:rgba(10,10,10,.10);opacity:0}
  .caf-chip[data-shape="oval"] .caf-plate,.caf-chip[data-shape="oval"] .caf-face,.caf-chip[data-shape="oval"] .caf-side{border-radius:999px}
  .caf-chip[data-shape="round"] .caf-plate,.caf-chip[data-shape="round"] .caf-face,.caf-chip[data-shape="round"] .caf-side{border-radius:50%}
  .caf-chip[data-shape="square"] .caf-plate,.caf-chip[data-shape="square"] .caf-face,.caf-chip[data-shape="square"] .caf-side{border-radius:2px}
  .caf-chip[data-shape="notched"] .caf-plate,.caf-chip[data-shape="notched"] .caf-face,.caf-chip[data-shape="notched"] .caf-side{clip-path:polygon(0 0,100% 0,100% 72%,72% 100%,0 100%);border-radius:2px}
  .caf-chip:hover{filter:brightness(1.04)}
  .caf-chip.is-debug .caf-side{opacity:1}
  .caf-chip.is-debug .caf-plate{outline:1px solid #fc53ff;outline-offset:1px}
  @media (prefers-reduced-motion:reduce){.caf-chip{transition:none}}`;
  document.head.appendChild(css);

  const chips = [];
  for (let i = 0; i < Math.max(0, k["chip-count"] | 0); i++) {
    const el = document.createElement("div");
    el.className = "caf-chip";
    el.dataset.shape = k["chip-shape"];
    el.style.setProperty("--caf-lift", `${k["hover-lift"]}px`);
    const hit = document.createElement("div"); hit.className = "caf-hit";
    const plate = document.createElement("div"); plate.className = "caf-plate";
    const face = document.createElement("div"); face.className = "caf-face";
    const img = new Image();
    const im = imgs[i % imgs.length];
    img.src = im.src; img.alt = "";
    face.appendChild(img);
    const sides = [];
    for (const t of ["x", "-x", "y", "-y"]) {
      const s = document.createElement("div"); s.className = "caf-side";
      s.dataset.side = t; plate.appendChild(s); sides.push(s);
    }
    el.append(hit, plate, face);   // the face has to hang in the chip's 3D chain, not beside it
    wrap.appendChild(el);
    chips.push({ el, plate, face, sides, img,
      sx: new Spring(k["spring-stiffness"], k["spring-damping"]),
      sy: new Spring(k["spring-stiffness"], k["spring-damping"]),
      tx: 0, ty: 0, hovered: false, off: false });
  }

  let px = 0, py = 0, have = false, idleAt = 0, raf = 0;
  addEventListener("mousemove", (e) => { px = e.clientX; py = e.clientY; have = true; }, { passive: true });
  addEventListener("touchmove", (e) => { px = e.touches[0].clientX; py = e.touches[0].clientY; have = true; }, { passive: true });
  for (const c of chips) {
    c.el.addEventListener("mouseenter", () => { c.hovered = true; }, { passive: true });
    c.el.addEventListener("mouseleave", () => { c.hovered = false; }, { passive: true });
  }

  function rollIdle() {                       // the unattended fidget, kept separate from pointer tracking
    const r = k["idle-range"] / 30;
    for (const c of chips) {
      c.tx = (60 * Math.sin(Math.random() * Math.PI) - 30) * r;
      c.ty = (60 * Math.sin(Math.random() * Math.PI) - 30) * r;
    }
  }

  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let flatOnce = false;
  function step(dt) {
    if (!wrap.isConnected) return false;
    if (reduced) {                                    // flat plates, the picture still forward; no idle loop
      if (flatOnce) return false;
      for (const c of chips) c.el.style.transform = c.hovered ? "rotateX(-2deg) rotateY(2deg)" : "";
      flatOnce = true; return true;
    }
    if (k["pause-offscreen"]) {                       // nothing visible to write: skip the transform work
      const box = wrap.getBoundingClientRect();
      if (!box.height || !box.width || box.bottom < 0 || box.top > innerHeight) return false;
    }
    const scrolling = !!document.documentElement.dataset.scrolling;
    if (k["idle-reroll"] && performance.now() - idleAt > k["idle-interval"]) { idleAt = performance.now(); rollIdle(); }
    const A = k["tilt-amplitude"];
    for (const c of chips) {
      if (c.el.classList.contains("is-active")) {                 // a current link keeps its own posture
        const m = JSON.parse(c.el.dataset.activeTilt || k["active-tilt"] || "[0,0,0]");
        c.tx = m[0]; c.ty = m[1];
      } else if (k["pointer-tracking"] && have && (!scrolling || k["track-when-scrolling"])) {
        const b = c.el.getBoundingClientRect();
        const dx = px - (b.left + b.width / 2), dy = py - (b.top + b.height / 2);
        const a = Math.atan2(dy, dx);
        c.ty = A * Math.cos(a); c.tx = -A * Math.sin(a);
      }
      const rx = c.sx.step(dt, c.tx), ry = c.sy.step(dt, c.ty);
      const lift = c.hovered ? -k["hover-lift"] : 0;
      c.el.style.transform = `translateY(${lift}px) rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg)`;
      // the side faces read the box's depth; they only show with debug-outline
      for (const s of c.sides) s.style.transform = `rotateY(${s.dataset.side === "y" ? 90 : s.dataset.side === "-y" ? -90 : 0}deg) translateZ(${k["face-depth"] / 2}px)`;
    }
    return true;
  }

  function applyShape() {
    for (const c of chips) {
      c.el.dataset.shape = k["chip-shape"];
      // an oval needs a box wider than tall or it just looks like a circle
      c.el.style.width = (k["chip-shape"] === "oval" ? Math.round(k["chip-size"] * 1.18) : k["chip-size"]) + "px";
      c.el.style.height = k["chip-size"] + "px";
    }
  }
  applyShape();
  for (const c of chips) c.el.classList.toggle("is-debug", !!k["debug-outline"]);

  if (k["self-loop"]) {
    let last = performance.now();
    const loop = () => { raf = requestAnimationFrame(loop); const t = performance.now(); step((t - last) / 1000); last = t; };
    loop();
  }

  return {
    update(next) {
      Object.assign(k, next);
      applyShape();
      for (const c of chips) { c.sx.k = c.sy.k = k["spring-stiffness"]; c.sx.c = c.sy.c = k["spring-damping"]; }
      for (const c of chips) c.el.classList.toggle("is-debug", !!k["debug-outline"]);
      for (const c of chips) c.el.style.setProperty("--caf-lift", `${k["hover-lift"]}px`);
      if (k["chip-images"]) { const list = k["chip-images"].map(o => typeof o === "string" ? { src: o } : o);
        chips.forEach((c, i) => c.img.src = (list[i % list.length]).src); }
    },
    step,
    chips: () => chips.map(c => c.el),
    destroy() {
      cancelAnimationFrame(raf);
      wrap.remove(); css.remove();
    },
  };
}
