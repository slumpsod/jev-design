// library/features/cursor-image-trail/feature.js
// A trail of photographs stamped behind the pointer by distance travelled, each springing in from the trailing
// position and deflating out. Adapted from codrops/MotionTrailAnimations (MIT, (c) Codrops): js/image.js,
// js/demo1/imageTrail.js and js/trail.js (the pool, killTweensOf before reuse, the trailing follow and the
// distance-stamped spawn). The spring sampler, the regions, parking and the tile treatments are ours.
import { CDN, reducedMotion, coarsePointer } from "../../demo-kit/kit.js";

export const defaults = {
  images: [],                         // [{src}] or hrefs: the pictures the trail stamps, in sequence
  "image-count": 12,                  // how many of them the sequence cycles through
  spacing: 84,                        // px of pointer travel between stamps (below tile-size: a continuous ribbon)
  "pool-size": 32,                    // tiles parked and reused
  "tile-size": 150,                   // px (0.72x under 620px wide)
  "visible-for": 900,                 // ms a stamp stays before it deflates
  "out-duration": 400,                // ms of the deflate
  "out-scale": 0.8,                   // the scale a tile springs in from and deflates to
  lag: 0.1,                           // share of the gap the trailing point closes per 60 Hz frame
  blur: 4,                            // px of blur a tile develops as it leaves
  tilt: 7,                            // deg of tilt toward the direction of travel
  grain: 1,                           // 0..10: the printed screen over each tile (0 is off)
  "in-stiffness": 380,                // the spring a stamp arrives on: stiffness ...
  "in-damping": 32,                   // ... and damping (380 / 32: a quick arrival with one small overshoot)
  "hide-cursor": true,                // the native cursor is off inside the region (the page may draw its own)
  "trail-region": "one-layer",        // whole-page | one-layer (the root only) | layer-minus-chrome ([data-trail-chrome] excluded)
  "park-when-offscreen": true,        // stop the loop and hide the pool while the root is off screen
  "hard-cap": 10,                     // s: the backstop that releases a tile however its tween went
  "z-climb": true,                    // each stamp crosses in front of the last
  "tile-assets": "baked-grain-images",// | clean-images-plus-overlay | svg-shapes | cutouts (transparent objects, no frame)
  onStamp: null,                      // (stamp) => {} : index, x, y, picture, for page chrome (a counter, a label)
};

// a damped spring sampled into a table, handed to GSAP as an ease (the studied build sampled its spring into
// CSS linear() keyframes the same way)
const SPRINGS = new Map();
export function springEase(k, d, mass = 1) {
  const key = `${k}|${d}`;
  if (SPRINGS.has(key)) return SPRINGS.get(key);
  const dt = 1 / 120, samples = [0];
  let p = 0, v = 0;
  for (let i = 0; i < 480; i++) {
    const F = (-k * (p - 1) - d * v) / mass;
    v += F * dt; p += v * dt; samples.push(p);
    if (Math.abs(p - 1) < 5e-4 && Math.abs(v) < 5e-3) break;
  }
  const n = samples.length - 1;
  const ease = t => { const i = Math.min(n - 1, Math.max(0, Math.floor(t * n))), f = t * n - i;
    return samples[i] + (samples[i + 1] - samples[i]) * f; };
  const built = { ease, duration: n * dt };
  SPRINGS.set(key, built);
  return built;
}
// the CSS cubic-bezier(.84, 0, .24, 1) the out phase uses, sampled exactly rather than approximated
function cubicEase(x1, y1, x2, y2) {
  const bx = t => 3 * (1 - t) * t * t * x1 + 3 * (1 - t) * (1 - t) * t * x2 + t * t * t;
  const by = t => 3 * (1 - t) * t * t * y1 + 3 * (1 - t) * (1 - t) * t * y2 + t * t * t;
  return x => { let lo = 0, hi = 1, t = x;
    for (let i = 0; i < 26; i++) { const b = bx(t); if (Math.abs(b - x) < 1e-4) break; if (b < x) lo = t; else hi = t; t = (lo + hi) / 2; }
    return by(t); };
}
const EASE_OUT = cubicEase(.84, 0, .24, 1);

// svg-shapes: a small set of flat printed marks, no photographs
const SHAPES = [
  '<circle cx="50" cy="50" r="42"/>', '<rect x="10" y="10" width="80" height="80" rx="4"/>',
  '<path d="M50 6 94 92H6Z"/>', '<path d="M50 4 61 39 98 39 68 61 79 96 50 74 21 96 32 61 2 39 39 39Z"/>',
  '<path d="M10 50a40 40 0 0 1 80 0Z"/>', '<path d="M6 30h88v40H6z"/>',
];
const INKS = ["#e94f2c", "#1f4fd1", "#f2c230", "#141414", "#3f8f5b", "#d7d2c4"];

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const host = (root && root.nodeType === 1) ? root : document.body;
  const G = await import(CDN.gsap); const gsap = G.gsap || G.default;

  const layer = document.createElement("div");
  layer.className = "cursor-image-trail-layer";
  document.body.appendChild(layer);                     // viewport space: a stamp never needs measuring
  host.classList.add("cursor-image-trail-region");

  const pics = () => {
    const list = (k.images || []).map(x => typeof x === "string" ? { src: x } : x);
    return list.slice(0, Math.max(1, Math.min(k["image-count"], list.length || 1)));
  };

  // ---- tiles ----
  const tiles = [];
  let taken = 0;
  const makeTile = () => {
    const el = document.createElement("div"); el.className = "cit-tile";
    const img = document.createElement("img"); img.alt = ""; img.decoding = "async"; el.appendChild(img);
    gsap.set(el, { xPercent: -50, yPercent: -50, opacity: 0 });
    layer.appendChild(el);
    return { el, img, tl: null, born: 0 };
  };
  const pool = (n) => {
    while (tiles.length < n) tiles.push(makeTile());
    while (tiles.length > n) { const t = tiles.pop(); gsap.killTweensOf(t.el); t.el.remove(); }
  };
  const paint = (t, index) => {
    if (k["tile-assets"] === "svg-shapes") {
      const ink = INKS[index % INKS.length];
      t.el.dataset.shape = "1";
      t.el.style.setProperty("--ink", ink);
      t.el.innerHTML = `<svg viewBox="0 0 100 100" aria-hidden="true">${SHAPES[index % SHAPES.length]}</svg>`;
      t.img = null;
      return;
    }
    if (!t.img || !t.el.contains(t.img)) { t.el.innerHTML = ""; t.img = document.createElement("img"); t.img.alt = ""; t.el.appendChild(t.img); }
    delete t.el.dataset.shape;
    const list = pics();
    if (list.length) t.img.src = list[index % list.length].src;
  };
  const style = () => {
    const narrow = innerWidth < 620;
    layer.style.setProperty("--tile", Math.round(k["tile-size"] * (narrow ? 0.72 : 1)) + "px");
    layer.style.setProperty("--grain-cell", (k.grain > 0 ? Math.round(2 + k.grain) : 0) + "px");
    layer.style.setProperty("--grain-a", k.grain > 0 ? 1 : 0);
    layer.dataset.assets = k["tile-assets"];
    host.classList.toggle("cit-hide-cursor", !!k["hide-cursor"] && !reducedMotion && !coarsePointer);
    document.documentElement.classList.toggle("cit-hide-cursor-all", !!k["hide-cursor"] && k["trail-region"] === "whole-page" && !reducedMotion && !coarsePointer);
  };
  pool(k["pool-size"]); style();

  let z = 1;
  const stamp = (s) => {
    const t = tiles[taken++ % tiles.length];
    gsap.killTweensOf(t.el);
    paint(t, s.index);
    const spring = springEase(k["in-stiffness"], k["in-damping"]);
    const outDur = Math.max(0.08, k["out-duration"] / 1000);
    const life = Math.min(k["hard-cap"], Math.max(outDur, k["visible-for"] / 1000));
    const zi = k["z-climb"] ? ++z : 1;
    t.born = performance.now();
    t.tl = gsap.timeline()
      .set(t.el, { x: s.x, y: s.y, zIndex: zi, filter: "blur(0px)", rotation: s.rot }, 0)
      .fromTo(t.el, { x: s.fromX, y: s.fromY, opacity: 0, scale: k["out-scale"] },
        { x: s.x, y: s.y, opacity: 1, scale: 1, duration: spring.duration, ease: spring.ease }, 0)
      .to(t.el, { duration: outDur, ease: EASE_OUT, opacity: 0, scale: k["out-scale"], rotation: s.rot * 0.4 }, Math.max(0, life - outDur))
      // the blur only develops in the last stretch, so each picture stays legible longer
      .to(t.el, { duration: outDur * 0.5, ease: EASE_OUT, filter: `blur(${k.blur}px)` }, Math.max(0, life - outDur * 0.5));
    k.onStamp?.({ index: s.index, x: s.x, y: s.y, picture: pics()[s.index % Math.max(1, pics().length)] });
  };
  const fadeAt = (x, y) => {                            // reduced motion: one picture fades in and out, nothing travels
    const t = tiles[taken++ % tiles.length];
    gsap.killTweensOf(t.el); paint(t, taken);
    gsap.set(t.el, { clearProps: "filter", x, y, zIndex: ++z, rotation: 0, scale: 1 });
    gsap.timeline().fromTo(t.el, { opacity: 0 }, { duration: 0.36, ease: "power1.out", opacity: 1 })
      .to(t.el, { duration: 0.6, ease: "power1.in", opacity: 0 }, 0.9);
    k.onStamp?.({ index: taken, x, y });
  };

  // ---- the trail: a trailing point closes a refresh-rate-proof share of the gap; a stamp every `spacing` px ----
  const tr = { pointer: null, trailing: null, last: null, previous: null, count: 0, lastInput: 0, spawning: true, idle: null };
  const reset = (x, y) => {
    const p = { x, y };
    tr.pointer = { ...p }; tr.trailing = { ...p }; tr.last = { ...p }; tr.previous = { ...p };
    tr.lastInput = performance.now();
  };
  const inRegion = (x, y, target) => {
    if (k["trail-region"] === "whole-page") return true;
    const r = host.getBoundingClientRect();
    if (x < r.left || x > r.right || y < r.top || y > r.bottom) return false;
    if (target?.nodeType === 1 && !host.contains(target) && !target.contains(host) && !target.closest?.("[data-chrome], [data-trail-chrome]")) return false;   // something slid over the region
    if (k["trail-region"] === "layer-minus-chrome" && target?.closest?.("[data-trail-chrome], [data-chrome]")) return false;
    return true;
  };
  let lastTarget = null;
  const move = (e) => {
    lastTarget = e.target;
    if (!tr.pointer) return reset(e.clientX, e.clientY);
    tr.pointer = { x: e.clientX, y: e.clientY }; tr.lastInput = performance.now();
    tr.idle?.kill(); tr.idle = null;
  };
  const down = (e) => {
    lastTarget = e.target;
    if (!inRegion(e.clientX, e.clientY, e.target)) return;
    if (reducedMotion) return fadeAt(e.clientX, e.clientY);
    if (e.pointerType === "touch") {                    // a tap never covers `spacing` px: stamp at once
      reset(e.clientX, e.clientY);
      stamp({ index: tr.count++, x: e.clientX, y: e.clientY, fromX: e.clientX, fromY: e.clientY, rot: 0 });
    } else reset(e.clientX, e.clientY);
  };
  addEventListener("pointermove", move, { passive: true });
  addEventListener("pointerdown", down, { passive: true });

  let onScreen = true, parked = false;
  const spawn = () => {
    const step = k.spacing * (innerWidth < 620 ? 0.8 : 1);
    const dx = tr.pointer.x - tr.last.x, dy = tr.pointer.y - tr.last.y;
    let distance = Math.hypot(dx, dy);
    if (distance < step) return;
    const u = { x: dx / distance * step, y: dy / distance * step };
    for (let n = 0; distance >= step && n < 4; ++n) {
      tr.last = { x: tr.last.x + u.x, y: tr.last.y + u.y };
      distance -= step;
      const lead = { x: tr.pointer.x - tr.trailing.x, y: tr.pointer.y - tr.trailing.y };
      // a short slide-in however hard the pointer was flicked, or a fast drag turns pictures into streaks
      const ll = Math.hypot(lead.x, lead.y) || 1, cl = Math.min(1, 80 / ll);
      const dir = Math.max(-1, Math.min(1, (lead.x + lead.y * 0.5) / 26));
      stamp({ index: tr.count++, x: tr.last.x, y: tr.last.y, fromX: tr.last.x - lead.x * cl, fromY: tr.last.y - lead.y * cl, rot: dir * k.tilt });
    }
    if (distance >= step) tr.last = { ...tr.pointer };  // too far to fill in
  };
  const idlePath = () => {                              // touch with no input: a slow automatic pass over the region
    const r = host.getBoundingClientRect(), o = { p: 0 };
    reset(r.left + r.width * 0.16, r.top + r.height * 0.45);
    tr.idle = gsap.fromTo(o, { p: 0 }, { p: 1, duration: 8, ease: "none", onUpdate: () => {
      tr.pointer = { x: r.left + r.width * (0.16 + 0.66 * o.p + 0.05 * Math.sin(o.p * 12)),
        y: r.top + r.height * (0.45 + 0.18 * Math.sin(o.p * 6.4)) };
      tr.lastInput = performance.now(); } });
  };
  const tick = () => {
    if (document.hidden || parked || !tr.pointer) return;
    const dt = gsap.ticker.deltaRatio(60);
    tr.previous = { ...tr.pointer };
    const follow = 1 - Math.pow(1 - k.lag, dt);
    tr.trailing.x += (tr.pointer.x - tr.trailing.x) * follow;
    tr.trailing.y += (tr.pointer.y - tr.trailing.y) * follow;
    const inside = inRegion(tr.pointer.x, tr.pointer.y, tr.idle ? null : lastTarget);
    if (tr.spawning && inside && !reducedMotion) spawn(); else tr.last = { ...tr.pointer };
    host.classList.toggle("cit-outside", !inside);
    if (coarsePointer && !reducedMotion && !tr.idle && performance.now() - tr.lastInput > 1800) idlePath();
    // the backstop: anything still showing past hard-cap is released, whatever its tween did
    const now = performance.now();
    for (const t of tiles) if (t.born && now - t.born > k["hard-cap"] * 1000) { t.tl?.progress(1); t.born = 0; }
  };
  gsap.ticker.add(tick);
  if (coarsePointer && !reducedMotion) idlePath();

  let io = null;
  if (k["park-when-offscreen"] && k["trail-region"] !== "whole-page") {
    io = new IntersectionObserver(([e]) => {
      onScreen = e.isIntersecting; parked = !onScreen;
      layer.style.visibility = parked ? "hidden" : "";
      if (parked) tiles.forEach(t => t.tl?.progress(1));
    });
    io.observe(host);
  }
  const onResize = () => style();
  addEventListener("resize", onResize);

  return {
    layer, tiles, state: tr,
    get stamps() { return tr.count; }, get live() { return tiles.filter(t => t.tl?.isActive()).length; }, get position() { return tr.pointer; },
    // drive the trail from code (an intro sweep, a test): place or move the pointer the trail follows
    setPointer(x, y) { if (!tr.pointer) reset(x, y); else { tr.pointer = { x, y }; tr.lastInput = performance.now(); } lastTarget = null; },
    reset(x, y) { reset(x, y); },
    pause(on = true) { tr.spawning = !on; },
    update(next) {
      Object.assign(k, next);
      if ("pool-size" in next) pool(k["pool-size"]);
      if ("tile-assets" in next) tiles.forEach(t => { t.el.innerHTML = ""; t.img = null; });
      style();
    },
    destroy() {
      gsap.ticker.remove(tick); tr.idle?.kill();
      removeEventListener("pointermove", move); removeEventListener("pointerdown", down); removeEventListener("resize", onResize);
      io?.disconnect();
      tiles.forEach(t => gsap.killTweensOf(t.el));
      layer.remove();
      host.classList.remove("cursor-image-trail-region", "cit-hide-cursor", "cit-outside");
      document.documentElement.classList.remove("cit-hide-cursor-all");
    },
  };
}
