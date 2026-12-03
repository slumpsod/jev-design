// library/features/smooth-scroll-lerp/feature.js
// One eased scroll for the page: the document chases the wheel, anchors land below the pinned bar, ScrollTrigger and
// every observer see the same frame, and the velocity is published for marquees and parallax. It stands down on narrow
// windows, on pages that lock their own overflow, and under reduced motion.
// Drives the kit's pinned Lenis (darkroomengineering/lenis, MIT, (c) darkroom engineering).
import { CDN, reducedMotion } from "../../demo-kit/kit.js";

export const defaults = {
  multiplier: 0.1,                 // the share of the remaining gap closed per 60 Hz frame
  "duration-variant": 0,           // seconds; above 0 a timed ease replaces the lerp
  easing: "expo.out",              // | power3.out | sine.inout | cubic-bezier(...) - for the timed variant, anchors and snaps
  "wheel-speed": 1,
  "touch-enabled": false,          // smooth touch flings too
  snapping: "none",                // | near-anchors | always
  "snap-anchors": [],              // ids, selectors or px; empty = every [data-snap]
  "snap-threshold": 0.28,          // share of the window near-anchors reaches
  "snap-duration": 1.1,
  offset: 0,                       // px down the page the visit starts at (hero-first pages)
  "velocity-output": true,         // window.jevScroll, jevScrollVelocity, jevScrollEased, jevScrollProgress, and --scroll-velocity on <html>
  "sync-observers": true,          // ScrollTrigger.update on the same frame
  "anchor-mode": "eased",          // | immediate | native
  "anchor-seconds": 1.2,
  "smoothed-target": "document",   // or a selector / element that scrolls on its own
  "stand-down-below": 0,           // px
  "stand-down-when-clipped": true,
  "escape-hatch": "data-native-scroll",
};
function bezier(spec) {
  const [x1, y1, x2, y2] = (spec.match(/-?[\d.]+/g) || [.2, .8, .2, 1]).map(Number), b = (a, c, t) => 3 * a * t * (1 - t) ** 2 + 3 * c * t * t * (1 - t) + t ** 3;
  return t => { let lo = 0, hi = 1, m = t; for (let i = 0; i < 20; i++) { m = (lo + hi) / 2; b(x1, x2, m) < t ? lo = m : hi = m; } return b(y1, y2, m); };
}
const ease = n => n === "power3.out" ? t => 1 - (1 - t) ** 4 : n === "sine.inout" ? t => .5 - Math.cos(Math.PI * t) / 2 : /^cubic/.test(n) ? bezier(n) : t => t >= 1 ? 1 : 1 - 2 ** (-10 * t);

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const { default: Lenis } = await import(CDN.lenis);
  const host = root?.nodeType === 1 ? root : document.body;
  let lenis = null, raf = 0, vel = 0, snapTimer = 0, snapping = false, moved = false, last = performance.now(), inertPrev = 0;
  const box = () => { const t = k["smoothed-target"]; return t === "document" ? null : t?.nodeType ? t : document.querySelector(t); };
  const clipped = () => k["stand-down-when-clipped"] && !box() && [document.documentElement, document.body].some(e => ["hidden", "clip"].includes(getComputedStyle(e).overflowY));
  const off = () => reducedMotion || innerWidth < k["stand-down-below"] || clipped() || (k["escape-hatch"] && (host.hasAttribute(k["escape-hatch"]) || document.documentElement.hasAttribute(k["escape-hatch"])));
  const chrome = () => parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--chrome-measured")) || 0;
  const pos = () => lenis ? lenis.scroll : box() ? box().scrollTop : scrollY;

  function start() {
    lenis?.destroy(); lenis = null; if (window.lenis?.__jev) delete window.lenis;
    document.documentElement.classList.toggle("smooth-scroll-off", off());
    if (off()) return;
    const b = box(), timed = k["duration-variant"] > 0;
    lenis = new Lenis({ ...(b && { wrapper: b, content: b.firstElementChild || b }), autoRaf: false, lerp: timed ? 0 : k.multiplier, ...(timed && { duration: k["duration-variant"], easing: ease(k.easing) }),
      wheelMultiplier: k["wheel-speed"], syncTouch: k["touch-enabled"], syncTouchLerp: k.multiplier, touchMultiplier: 1.2 });
    lenis.__jev = true; if (!b) window.lenis = lenis;
    if (!moved && k.offset && pos() < 1) { lenis.scrollTo(k.offset, { immediate: true }); } moved = true;
    lenis.on("scroll", () => { if (k.snapping !== "none" && !snapping) { clearTimeout(snapTimer); snapTimer = setTimeout(snap, 140); } });
  }
  function anchors() {
    const list = k["snap-anchors"]?.length ? k["snap-anchors"] : [...document.querySelectorAll("[data-snap]")];
    return list.map(a => { if (typeof a === "number") return a; const e = a.nodeType ? a : document.getElementById(a) || document.querySelector(a); return e ? e.getBoundingClientRect().top + pos() - chrome() : null; }).filter(n => n != null);
  }
  function snap() {
    const y = pos(), near = anchors().reduce((m, a) => Math.abs(a - y) < Math.abs(m - y) ? a : m, Infinity), gap = Math.abs(near - y);
    if (!lenis || !isFinite(near) || gap < 2 || (k.snapping === "near-anchors" && gap > innerHeight * k["snap-threshold"])) return;
    snapping = true; lenis.scrollTo(near, { duration: k["snap-duration"], easing: ease(k.easing), onComplete: () => { snapping = false; } });
    setTimeout(() => { snapping = false; }, k["snap-duration"] * 1000 + 100);
  }
  const loop = t => {
    raf = requestAnimationFrame(loop);
    const dt = Math.min(.1, (t - last) / 1000) || .016; last = t;
    lenis?.raf(t);
    const y = pos(), v = (y - inertPrev) / (dt * 60); inertPrev = y; vel += (v - vel) * (1 - Math.exp(-dt * 11));
    if (Math.abs(vel) < .005) vel = 0;
    if (k["velocity-output"]) {
      window.jevScroll = y; window.jevScrollVelocity = v; window.jevScrollEased = vel;
      const lim = lenis?.limit ?? document.documentElement.scrollHeight - innerHeight; window.jevScrollProgress = lim > 0 ? y / lim : 0;
      document.documentElement.style.setProperty("--scroll-velocity", vel.toFixed(2));
    }
    if (k["sync-observers"] && v) window.ScrollTrigger?.update();
  };
  const onClick = e => {
    if (e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || k["anchor-mode"] === "native") return;
    const a = e.target.closest?.("a[href*='#'], [data-anchor-jump]"); if (!a) return;
    const hash = a.dataset.anchorJump ? "#" + a.dataset.anchorJump.replace(/^#/, "") : a.hash; if (!a.dataset.anchorJump && a.pathname !== location.pathname) return;
    const el = hash && hash.length > 1 && document.getElementById(decodeURIComponent(hash.slice(1))); if (!el) return;
    e.preventDefault(); history.pushState(null, "", hash);
    const y = Math.max(0, el.getBoundingClientRect().top + pos() - chrome());
    if (lenis && k["anchor-mode"] === "eased") lenis.scrollTo(y, { duration: k["anchor-seconds"], easing: ease(k.easing) }); else if (lenis) lenis.scrollTo(y, { immediate: true, force: true }); else (box() || window).scrollTo({ top: y });
    if (!el.hasAttribute("tabindex")) el.tabIndex = -1; el.focus({ preventScroll: true });
  };
  document.addEventListener("click", onClick);
  const onSize = () => { if (!!lenis === off()) start(); }; addEventListener("resize", onSize);
  start(); raf = requestAnimationFrame(loop);
  return {
    get lenis() { return lenis; }, get velocity() { return vel; }, get target() { return lenis ? lenis.targetScroll : pos(); }, get position() { return pos(); },
    scrollTo(y, o = {}) { lenis ? lenis.scrollTo(y, { duration: k["anchor-seconds"], easing: ease(k.easing), ...o }) : (box() || window).scrollTo(typeof y === "number" ? { top: y } : {}); },
    update(next = {}) {
      Object.assign(k, next);
      if (["duration-variant", "easing", "touch-enabled", "smoothed-target", "stand-down-below", "stand-down-when-clipped", "escape-hatch"].some(n => n in next) || !lenis) return start();
      if (!(k["duration-variant"] > 0)) lenis.options.lerp = k.multiplier; lenis.options.wheelMultiplier = k["wheel-speed"];
    },
    destroy() { cancelAnimationFrame(raf); clearTimeout(snapTimer); document.removeEventListener("click", onClick); removeEventListener("resize", onSize); lenis?.destroy(); if (window.lenis === lenis) delete window.lenis; document.documentElement.style.removeProperty("--scroll-velocity"); },
  };
}
