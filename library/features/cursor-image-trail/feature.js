// library/features/cursor-image-trail/feature.js
// Adapted from codrops/MotionTrailAnimations (MIT, (c) Codrops) - js/trail.js (the pointer-follow lerp and the
// distance-thresholded stamping) and js/image.js (the per-tile in/out timeline). Our own DOM; GSAP from the kit.
import { CDN, reducedMotion, coarsePointer } from "../../demo-kit/kit.js";

export const defaults = {
  images: [],                     // srcs the trail stamps, in sequence (the design's photographs)
  "image-count": 12,             // how many of `images` take turns, wrapped
  spacing: 84,                   // px of pointer travel between stamps (below tile-size the stamps overlap into one ribbon)
  "pool-size": 32,               // tile divs available; more slots than pictures = none is reused while still showing
  "tile-size": 150,              // px square of each tile
  "visible-for": 900,            // ms a stamp lives; the out phase starts (visible-for - out-duration) in
  "out-duration": 400,           // ms of the fade / deflate / blur out
  "out-scale": 0.8,              // scale the tile leaves at, and springs up from
  lag: 0.1,                      // share of the gap to the pointer each 60fps frame closes
  blur: 4,                       // px the tile blurs to as it fades
  tilt: 7,                       // deg of rotation, scaled by the pointer's speed at the stamp
  grain: 1,                      // coarseness of the printed halftone screen over each tile (0 = off)
  "hide-cursor": true,           // cursor:none over the region, with a drawn crosshair instead
  "trail-region": "one-layer",   // whole-page | one-layer | layer-minus-chrome
  "park-when-offscreen": true,   // resize + intersection observers stop the loop when the host layer leaves the viewport
  "hard-cap": 10,                // seconds after which a live tile is released even if its tween stalled
  "z-climb": true,               // every stamp stacks above the last
  "tile-assets": "baked-grain-images",   // | clean-images-plus-overlay | svg-shapes
};

/* One shared way of getting spring weight: sample a damped spring (the way the studied build sampled its
   spring physics into CSS linear() keyframes) into a lookup table and hand GSAP the result as an ease. */
function springEase(stiffness, damping, mass = 1) {
  const k = Math.max(1, stiffness), b = Math.max(1, damping), m = Math.max(0.01, mass);
  const r1 = (-b / (2 * m) + Math.sqrt(Math.max(0, b * b - 4 * k * m)) / (2 * m));
  const r2 = (-b / (2 * m) - Math.sqrt(Math.max(0, b * b - 4 * k * m)) / (2 * m));
  const denom = (r1 - r2) || 1e-6;
  const x = (t) => (-r2 * Math.exp(r1 * t) + r1 * Math.exp(r2 * t)) / denom;   // displacement from rest, x(0)=1
  let T = 0.1;
  while (T < 8 && Math.abs(x(T)) > 1e-3) T += 0.01;
  const n = 64, table = Float64Array.from({ length: n + 1 }, (_, i) => 1 - x(i / n * T));
  return (u) => table[Math.min(n, Math.max(0, Math.round(u * n)))];
}

/* A sampler for a CSS cubic-bezier() curve, so the out phase uses the studied cubic-bezier(.84,0,.24,1) exactly. */
function cubicEase(x1, y1, x2, y2) {
  const bx = t => 3 * (1 - t) * t * t * x1 + 3 * (1 - t) * (1 - t) * t * x2 + t * t * t;
  const by = t => 3 * (1 - t) * t * t * y1 + 3 * (1 - t) * (1 - t) * t * y2 + t * t * t;
  return (x) => { let lo = 0, hi = 1, t = x;
    for (let i = 0; i < 24; i++) { const b = bx(t); if (b < x) lo = t; else hi = t; t = (lo + hi) / 2; }
    return by(t); };
}
const EASE_OUT = cubicEase(0.84, 0, 0.24, 1);     /* the studied tile-out curve, sampled exactly */

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const gs = await import(CDN.gsap); const gsap = gs.gsap || gs.default;
  const EASE_IN = springEase(239, 49);
  const host = (root && root.dataset) ? root : document.body;
  const reduced = reducedMotion;

  /* ---- the layer, the crosshair and the tile pool ---- */
  const layer = document.createElement("div"); layer.className = "cit-layer";
  const mark = document.createElement("div"); mark.className = "cit-crosshair";
  mark.innerHTML = '<i class="h"></i><i class="v"></i><i class="d"></i>';
  layer.appendChild(mark);
  const svgMode = k["tile-assets"] === "svg-shapes";
  const tiles = [];
  for (let i = 0; i < k["pool-size"]; i++) {
    const t = document.createElement("div"); t.className = "cit-tile";
    t.style.setProperty("--tile", k["tile-size"] + "px");
    t.style.setProperty("--grain-cell", (2 + k.grain * 0.7).toFixed(1) + "px");
    t.style.setProperty("--grain-a", (Math.min(1, k.grain / 6)).toFixed(2));
    if (svgMode) t.innerHTML = '<svg viewBox="0 0 100 100" aria-hidden="true"><path d="M6 62C28 12 68 92 94 42"/><path d="M6 82C34 44 66 98 94 60"/><circle cx="50" cy="50" r="9"/></svg>';
    else { const img = document.createElement("img"); img.alt = ""; img.decoding = "async"; img.draggable = false; t.appendChild(img); }
    if (k["tile-assets"] === "clean-images-plus-overlay") t.classList.add("cit-grain");
    if (k["tile-assets"] === "baked-grain-images") t.classList.add("cit-tone");
    layer.appendChild(t); tiles.push({ el: t, img: t.querySelector("img"), born: -1, tl: null });
  }
  const pics = Array.isArray(k.images) ? k.images : (k.images ? String(k.images).split(",") : []);
  const srcOf = (i) => { const n = Math.max(1, Math.min(k["image-count"], pics.length || 1));
    const s = pics[((i % n) + n) % n]; return typeof s === "string" ? s : (s && (s.src || s.url)) || ""; };

  /* ---- the engine: a trailing position, stamps earned by distance walked (codrops trail.js) ---- */
  let pointer = null, trailing = null, last = null, offset = { x: 0, y: 0 };
  let z = 1, count = 0, taken = 0, inView = true, running = !reduced, chromeBottom = 0;
  const rect = () => host.getBoundingClientRect();
  const measure = () => { const r = rect(); offset = { x: r.left, y: r.top };
    const c = document.querySelector("[data-chrome]");
    chromeBottom = c ? c.getBoundingClientRect().bottom - r.top : 0; };
  measure();

  const reset = (x, y) => { pointer = trailing = last = { x, y }; };
  const move = (x, y) => { if (!pointer) return reset(x, y); pointer = { x, y }; };

  function stamp(at) {
    const t = tiles[taken % tiles.length]; taken++;
    t.tl?.kill();
    const speed = Math.min(1, Math.hypot(pointer.x - trailing.x, pointer.y - trailing.y) / 24);
    const rot = k.tilt * speed * (pointer.x < trailing.x ? -1 : 1);
    const s = srcOf(count);
    if (t.img && t.img.getAttribute("src") !== s) t.img.setAttribute("src", s);
    const life = Math.max(0.2, k["visible-for"] / 1000), out = Math.max(0.08, k["out-duration"] / 1000);
    const tl = gsap.timeline({ onComplete: () => gsap.set(t.el, { opacity: 0 }) });
    tl.set(t.el, { x: at.x - offset.x - k["tile-size"] / 2, y: at.y - offset.y - k["tile-size"] / 2,
      zIndex: k["z-climb"] ? z++ : 1, scale: k["out-scale"], rotation: rot, filter: "blur(0px)", opacity: 0 }, 0)
      .to(t.el, { duration: Math.min(0.45, life * 0.45), ease: EASE_IN, scale: 1, opacity: 1 }, 0)
      .to(t.el, { duration: out, ease: EASE_OUT, scale: k["out-scale"], opacity: 0, filter: `blur(${k.blur}px)` },
        Math.max(0, life - out));
    t.tl = tl; t.born = performance.now(); count++;
  }

  function spawn() {
    const dx = pointer.x - last.x, dy = pointer.y - last.y, d = Math.hypot(dx, dy);
    if (d < k.spacing) return;
    if (d > k.spacing * 4) { last = { ...pointer }; return; }   // a jump that far: catch up instead of clumping stamps
    const ux = dx / d, uy = dy / d;
    for (let n = 0; n * k.spacing + k.spacing <= d && n < 4; n++) {
      last = { x: last.x + ux * k.spacing, y: last.y + uy * k.spacing };
      if (k["trail-region"] === "layer-minus-chrome" && last.y - offset.y < chromeBottom) continue;
      stamp(last);
    }
  }

  let raf = 0, prev = performance.now();
  function tick(now) {
    raf = requestAnimationFrame(tick);
    const dt = Math.min(4, (now - prev) / (1000 / 60)); prev = now;   // this frame as a share of a 60 fps frame
    if (!inView || document.hidden) return;
    if (pointer) {
      const f = 1 - Math.pow(1 - k.lag, dt);
      trailing.x += (pointer.x - trailing.x) * f; trailing.y += (pointer.y - trailing.y) * f;
      if (running) spawn(); else last = { ...pointer };
      mark.style.transform = `translate3d(${pointer.x - offset.x}px, ${pointer.y - offset.y}px, 0)`;
      mark.style.opacity = running ? 1 : 0;
    }
    const cap = k["hard-cap"] * 1000;
    for (const t of tiles) if (t.born >= 0 && now - t.born > cap) { t.tl?.kill(); gsap.set(t.el, { opacity: 0 }); t.born = -1; }
  }

  const listeners = [];
  const on = (el, type, fn, opts) => { el.addEventListener(type, fn, opts); listeners.push([el, type, fn, opts]); };
  const inside = (p) => { const r = rect(); return p.x >= r.left && p.x <= r.right && p.y >= r.top && p.y <= r.bottom; };

  if (k["trail-region"] === "whole-page") { document.documentElement.appendChild(layer); document.documentElement.classList.add("cit-host"); }
  else { host.appendChild(layer); host.classList.add("cit-host"); }
  if (k["hide-cursor"] && !reduced) (k["trail-region"] === "whole-page" ? document.documentElement : host).classList.add("cit-cursor");

  let io = null, ro = null;
  if (!reduced) {
    on(window, "pointermove", (ev) => { if (inside({ x: ev.clientX, y: ev.clientY })) move(ev.clientX, ev.clientY); });
    on(window, "pointerdown", (ev) => reset(ev.clientX, ev.clientY));
    on(document.documentElement, "pointerenter", (ev) => reset(ev.clientX, ev.clientY));
    on(window, "resize", () => measure());
    if (k["park-when-offscreen"]) {
      io = new IntersectionObserver((es) => { inView = es.some(e => e.isIntersecting);
        layer.style.visibility = inView ? "visible" : "hidden"; });
      io.observe(host); ro = new ResizeObserver(measure); ro.observe(host);
    }
    raf = requestAnimationFrame(tick);
  } else { layer.classList.add("cit-off"); mark.style.opacity = 0; }

  return {
    update(next) {
      Object.assign(k, next);
      for (const t of tiles) {
        t.el.style.setProperty("--tile", k["tile-size"] + "px");
        t.el.style.setProperty("--grain-cell", (2 + k.grain * 0.7).toFixed(1) + "px");
        t.el.style.setProperty("--grain-a", (Math.min(1, k.grain / 6)).toFixed(2));
      }
      for (const t of tiles) t.el.style.width = t.el.style.height = "";
      running = !reducedMotion;
    },
    destroy() {
      listeners.forEach(([el, type, fn, opts]) => el.removeEventListener(type, fn, opts));
      cancelAnimationFrame(raf); io?.disconnect(); ro?.disconnect();
      tiles.forEach(t => t.tl?.kill()); layer.remove();
      document.documentElement.classList.remove("cit-host", "cit-cursor"); host.classList.remove("cit-host", "cit-cursor");
    },
    // live handles, so a page can script one pointer pass (demos) or read what the trail is doing
    setPointer(x, y) { reset(x, y); },
    get stamps() { return count; },
    get live() { return tiles.filter(t => t.born >= 0).length; },
    get position() { return pointer ? { x: pointer.x, y: pointer.y } : null; },
  };
}
