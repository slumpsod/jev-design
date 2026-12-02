// library/features/smooth-scroll-lerp/feature.js
// Adapted from darkroomengineering/lenis (MIT, (c) darkroom engineering) - we drive the kit's pinned Lenis build
// and add the page plumbing the library relies on: one rAF loop, a published scroll velocity for marquees and
// parallax, and ScrollTrigger sync on the same frame.
import { CDN, reducedMotion } from "../../demo-kit/kit.js";

export const defaults = {
  multiplier: 0.1,                 // fraction of the remaining gap closed per frame (the studied page's feel)
  "duration-variant": 0,           // extra seconds added when the target jump is large (0 = pure lerp)
  easing: "lerp",                   // | expo.out | power3.out | cubic-bezier(...)
  "wheel-speed": 1,                // wheelMultiplier: how hard the wheel pushes the target
  "touch-enabled": true,           // touch devices get smoothing too (touchMultiplier)
  snapping: "none",                // | near-anchors | always
  "snap-anchors": [],              // px positions the scroll settles onto
  "snap-duration": 1.1,
  offset: 0,                       // px the published scroll position is shifted by (sticky layers, safe areas)
  "velocity-output": true,         // publish window.jevScroll / window.jevScrollVelocity
  "sync-observers": true,          // ScrollTrigger.update() on the same frame as the raf
  "anchor-jump-bypass": true,      // [data-anchor-jump] links and #hash nav jump unsmoothed
};

function cubicBezier(spec) {   // "cubic-bezier(.25,.9,.3,1)" -> easing function
  const n = (spec.match(/[-\d.]+/g) || [0, 0, 1, 1]).map(Number);
  const bez = (a, b, t) => { const u = 1 - t; return 3 * u * u * t * a + 3 * u * t * t * b + t * t * t; };
  return (t) => { let lo = 0, hi = 1, m = t; for (let i = 0; i < 24; i++) { m = (lo + hi) / 2; (bez(n[0], n[2], m) < t) ? lo = m : hi = m; }
    return bez(n[1], n[3], m); };
}

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const mod = await import(CDN.lenis);
  const Lenis = mod.default || mod.Lenis;
  if (!Lenis) return { update() {}, destroy() {}, lenis: null };   // defensive: module shape changed upstream

  const easing = k.easing === "lerp" ? undefined
    : k.easing === "expo.out" ? (t) => 1 - Math.pow(1 - t, 5)
    : k.easing === "power3.out" ? (t) => 1 - Math.pow(1 - t, 4)
    : k.easing.startsWith("cubic") ? cubicBezier(k.easing)                     // author-supplied curve
    : undefined;
  const opts = {
    autoRaf: false,
    multiplier: reducedMotion ? 0 : k.multiplier,
    wheelMultiplier: k["wheel-speed"],
    touchMultiplier: k["touch-enabled"] ? 1.2 : 0,
    easing,
    duration: k["duration-variant"] ? undefined : 0,          // duration variant only when the knob asks for it
  };
  if (k["duration-variant"]) { delete opts.multiplier; opts.duration = (d) => 220 + Math.min(900, Math.abs(d) * k["duration-variant"]); }
  if (k.snapping !== "none" && k["snap-anchors"].length) {
    opts.snapping = { enabled: true, lerp: k.multiplier, duration: k["snap-duration"],
      anchors: k.snapping === "always" ? undefined : k["snap-anchors"] };
  }
  const lenis = new Lenis(opts);
  window.lenis = lenis;
  let raf = 0, last = lenis.scroll, vel = 0;
  const st = k["sync-observers"] ? (window.ScrollTrigger || null) : null;

  const loop = (t) => {
    raf = requestAnimationFrame(loop);
    lenis.raf(t);
    const d = lenis.scroll - last;
    if (k["velocity-output"]) {
      window.jevScroll = lenis.scroll + k.offset;
      window.jevScrollVelocity = d;                    // px/frame; the marquee reads the sign of this
      window.jevScrollProgress = lenis.progress ?? (lenis.scroll / Math.max(1, lenis.limit));
    }
    if (d) vel = vel * 0.82 + d * 0.18;                // smoothed velocity for consumers that want it eased
    if (k["velocity-output"]) window.jevScrollEased = vel;
    last = lenis.scroll;
    if (st) st.update();
  };
  raf = requestAnimationFrame(loop);

  const jumps = [];
  if (k["anchor-jump-bypass"]) {
    const bypass = (e) => {
      const t = e.target && (e.target.dataset?.anchorJump !== undefined || /^#/.test(e.target.hash || "")) ? e.target : null;
      if (!t) return;
      const y = t.id ? document.getElementById(t.id.slice(1))?.offsetTop : null;
      if (y != null) { lenis.scrollTo(y, { immediate: true }); }
    };
    document.addEventListener("click", bypass); jumps.push(["click", bypass]);
  }

  return {
    update(next) {
      Object.assign(k, next);
      if (lenis.multiplier !== undefined) lenis.multiplier = reducedMotion ? 0 : k.multiplier;
      if (lenis.wheelMultiplier !== undefined) lenis.wheelMultiplier = k["wheel-speed"];
      if (lenis.touchMultiplier !== undefined) lenis.touchMultiplier = k["touch-enabled"] ? 1.2 : 0;
    },
    destroy() {
      cancelAnimationFrame(raf);
      jumps.forEach(([type, fn]) => document.removeEventListener(type, fn));
      lenis.destroy();
      if (window.lenis === lenis) delete window.lenis;
    },
    lenis,
    get velocity() { return vel; },
  };
}
