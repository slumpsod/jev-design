// library/features/clip-path-wipe-reveal/feature.js
// Pictures are inked in under a shaped mask: an ellipse pinned to one edge, an iris, a slanted band, a growing
// rectangle, one travelling inset edge, or an authored silhouette. Adapted in part from codrops/
// DoubleImageHoverEffects (MIT, (c) Codrops): the tweened clip-path idiom and its will-change handling. The shape
// maths, the scroll scrub, the travelling edge line and the under-mask settle are ours. GSAP + ScrollTrigger from
// the kit's pinned CDN (GreenSock standard no-charge licence).
import { CDN, reducedMotion, coarsePointer } from "../../demo-kit/kit.js";

export const defaults = {
  shape: "ellipse-from-top",          // | ellipse-from-bottom | iris | diagonal-wedge | rectangle-grow | hero-inset-wipe | silhouette
  "silhouette-path": "18% 30%, 34% 22%, 66% 22%, 82% 30%, 86% 46%, 74% 60%, 58% 64%, 50% 58%, 42% 64%, 26% 60%, 14% 46%",
                                      // silhouette: polygon points (or a whole clip-path with __P__ where 0..100% goes)
  "inset-edge": "right",              // hero-inset-wipe: the edge that travels: right | left | bottom | top
  "progress-source": "scroll-block",  // | in-view-once | load-stagger | hover-timeline
  "travel-start": 0,                  // share of the block's entry where the wipe begins ...
  "travel-end": 0.8,                  // ... and where it is fully open
  "scrub-smoothing": 0.6,             // s the scrubbed wipe takes to catch up with the scrollbar (0 = locked to it)
  duration: 0.7,                      // s, when the wipe is not scrubbed
  easing: "expo.out",                 // any GSAP ease, or a cubic-bezier(a,b,c,d)
  "image-under-mask": 1.05,           // the picture sits this much larger under its mask, settling to 1
  "mask-image-shift": 0,              // px the picture is nudged inside the mask, settling to 0
  "restart-on-reenter": true,         // in-view-once: close again when the block leaves downwards
  stagger: 60,                        // ms between plates that enter together
  targets: "[data-wipe-reveal]",
  "caption-excluded": true,           // captions stay outside the mask and fade instead
  "edge-line": false,                 // a hairline along the mask's edge while it travels
  "edge-colour": "#ffffff",
  "edge-width": 2,
};

function cubic(str) {
  const m = /cubic-bezier\(([^)]+)\)/.exec(str || "");
  if (!m) return str;
  const [x1, y1, x2, y2] = m[1].split(",").map(Number);
  const f = (t, a, b) => 3 * (1 - t) * (1 - t) * t * a + 3 * (1 - t) * t * t * b + t * t * t;
  return (x) => { let lo = 0, hi = 1, t = x; for (let i = 0; i < 24; i++) { t = (lo + hi) / 2; f(t, x1, x2) < x ? lo = t : hi = t; } return f(t, y1, y2); };
}
const lerp = (a, b, t) => a + (b - a) * t;
const pct = (v) => v.toFixed(2) + "%";

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const G = await import(CDN.gsap), gsap = G.gsap || G.default;
  const S = await import(CDN.gsapPlugin("ScrollTrigger")), ScrollTrigger = S.ScrollTrigger || S.default;
  gsap.registerPlugin(ScrollTrigger);
  const host = (root && root.nodeType === 1) ? root : document.body;

  // p: 0 hidden .. 1 fully open. At 1 the mask is removed, so nothing is ever clipped by a rounding error.
  function shapeFor(p) {
    const t = Math.max(0, Math.min(1, p));
    switch (k.shape) {
      case "iris": return `circle(${pct(t * 75)} at 50% 50%)`;
      case "rectangle-grow": { const i = 50 * (1 - t); return `inset(${pct(i)} ${pct(i)})`; }
      case "hero-inset-wipe": {
        const v = pct(100 * (1 - t)), e = k["inset-edge"];
        return `inset(${e === "top" ? v : 0} ${e === "right" ? v : 0} ${e === "bottom" ? v : 0} ${e === "left" ? v : 0})`;
      }
      case "diagonal-wedge": { const a = t * 140; return `polygon(0% 0%, ${pct(a)} 0%, ${pct(a - 40)} 100%, 0% 100%)`; }
      case "silhouette": {
        const raw = String(k["silhouette-path"] || defaults["silhouette-path"]);
        if (raw.includes("__P__")) return raw.replace(/__P__/g, pct(t * 100));
        const pts = raw.split(",").map(q => q.trim().split(/\s+/).map(parseFloat)).filter(q => q.length === 2 && q.every(isFinite));
        const cx = pts.reduce((s, q) => s + q[0], 0) / pts.length, cy = pts.reduce((s, q) => s + q[1], 0) / pts.length;
        // the silhouette opens to its drawn size first, holds a beat, then swells past the frame
        const s = t < 0.45 ? lerp(0, 1, 1 - Math.pow(1 - t / 0.45, 3)) : t < 0.58 ? 1 : lerp(1, 9, Math.pow((t - 0.58) / 0.42, 2));
        return `polygon(${pts.map(([x, y]) => `${pct(lerp(cx, 50, Math.max(0, t - .58)) + (x - cx) * s)} ${pct(lerp(cy, 50, Math.max(0, t - .58)) + (y - cy) * s)}`).join(", ")})`;
      }
      case "ellipse-from-bottom": return `ellipse(${pct(t * 85)} ${pct(t * 125)} at 50% 100%)`;
      default: return `ellipse(${pct(t * 85)} ${pct(t * 125)} at 50% 0%)`;
    }
  }

  // each target gets one mask box inside it, so captions (and the box's own shadow or border) stay outside the mask
  const plates = [...host.querySelectorAll(k.targets)].map(el => {
    if (el.tagName === "IMG" || el.tagName === "CANVAS" || el.tagName === "VIDEO") return { el, mask: el, media: null, frame: null, made: null, caps: [] };
    let mask = el.querySelector("[data-wipe-mask]"), media = el.querySelector("img, canvas, video"), made = null;
    if (!mask && media) {
      mask = made = document.createElement("div");
      made.style.cssText = "position:relative;width:100%;height:100%;overflow:hidden";
      media.replaceWith(made); made.append(media);
    }
    mask = mask || el;
    return { el, mask, media, made, frame: mask === el ? null : mask.parentElement, caps: [...el.querySelectorAll("figcaption, [data-caption], .caption")] };
  });

  function apply(pl, p) {
    pl.p = p;
    const open = p >= 0.999;
    pl.mask.style.clipPath = open ? "" : shapeFor(p);
    pl.mask.style.willChange = p > 0 && !open ? "clip-path" : "";
    if (pl.media) {                                   // scale and translate, not transform: a page's own hover transform keeps working
      const q = 1 - p;
      pl.media.style.scale = open ? "" : (1 + (k["image-under-mask"] - 1) * q).toFixed(4);
      pl.media.style.translate = open || !k["mask-image-shift"] ? "" : `0 ${(k["mask-image-shift"] * q).toFixed(1)}px`;
    }
    if (pl.frame) {
      const w = k["edge-width"], c = k["edge-colour"];
      pl.frame.style.filter = k["edge-line"] && p > 0 && !open
        ? `drop-shadow(${w}px 0 0 ${c}) drop-shadow(0 ${w}px 0 ${c}) drop-shadow(0 -${w}px 0 ${c})` : "";
    }
    if (k["caption-excluded"]) for (const c of pl.caps) c.style.opacity = Math.max(0, Math.min(1, (p - 0.35) / 0.5)).toFixed(3);
  }

  let ctx = [];                                        // what the current mode owns: triggers, tweens, listeners
  const tweenTo = (pl, to, delay = 0) => {
    pl.tween?.kill(); const o = { p: pl.p ?? 0 };
    pl.tween = gsap.to(o, { p: to, delay, duration: k.duration * (to ? 1 : 0.7), ease: cubic(k.easing), onUpdate: () => apply(pl, o.p) });
  };
  function clear() {
    ctx.forEach(f => f()); ctx = [];
    plates.forEach(pl => { pl.tween?.kill(); pl.caps.forEach(c => { c.style.opacity = ""; }); });
  }
  function build() {
    clear();
    if (reducedMotion) { plates.forEach(pl => apply(pl, 1)); return; }
    const src = k["progress-source"], span = Math.max(0.05, k["travel-end"] - k["travel-start"]);
    if (src === "scroll-block") {
      plates.forEach(pl => {
        const run = (pr) => apply(pl, Math.max(0, Math.min(1, (pr - k["travel-start"]) / span)));
        const o = { p: 0 };
        const tw = gsap.to(o, { p: 1, ease: "none", onUpdate: () => run(o.p),
          scrollTrigger: { trigger: pl.el, start: "top bottom", end: "bottom 80%", scrub: k["scrub-smoothing"] || true } });
        // a plate taller than the window must still finish: its end is capped at one window of travel
        run(tw.scrollTrigger.progress); o.p = tw.scrollTrigger.progress;
        ctx.push(() => { tw.scrollTrigger?.kill(); tw.kill(); });
      });
    } else if (src === "hover-timeline") {
      plates.forEach(pl => {
        apply(pl, 0);
        let hold = 0;
        const on = () => tweenTo(pl, 1), offf = () => tweenTo(pl, 0);
        const tap = (e) => { if (e.pointerType !== "touch") return; on(); clearTimeout(hold); hold = setTimeout(offf, k.duration * 1000 + 1600); };
        const add = (ev, f) => { pl.el.addEventListener(ev, f); ctx.push(() => pl.el.removeEventListener(ev, f)); };
        if (!coarsePointer) { add("pointerenter", on); add("pointerleave", offf); }
        add("pointerdown", tap); add("focusin", on); add("focusout", offf);
        ctx.push(() => clearTimeout(hold));
      });
    } else if (src === "load-stagger") {
      plates.forEach((pl, i) => { apply(pl, 0); tweenTo(pl, 1, (i * k.stagger) / 1000); });
    } else {                                            // in-view-once: plates that enter together follow each other
      let batch = 0, at = 0;
      const io = new IntersectionObserver(es => es.forEach(e => {
        const pl = plates.find(q => q.el === e.target);
        if (e.isIntersecting) {
          const now = performance.now(); batch = now - at < 80 ? batch + 1 : 0; at = now;
          if ((pl.p ?? 0) < 1 && !pl.going) { pl.going = true; tweenTo(pl, 1, (batch * k.stagger) / 1000); }
          if (!k["restart-on-reenter"]) io.unobserve(e.target);
        } else if (k["restart-on-reenter"] && e.boundingClientRect.top > innerHeight * 0.5) { pl.going = false; tweenTo(pl, 0); }
      }), { rootMargin: "0px 0px -12% 0px" });
      plates.forEach(pl => { pl.going = false; apply(pl, 0); io.observe(pl.el); });
      ctx.push(() => io.disconnect());
    }
  }
  build();
  const refresh = () => ScrollTrigger.refresh();
  plates.forEach(pl => { if (pl.media?.tagName === "IMG" && !pl.media.complete) pl.media.addEventListener("load", refresh, { once: true }); });

  const LIVE = new Set(["shape", "silhouette-path", "inset-edge", "image-under-mask", "mask-image-shift", "edge-line", "edge-colour", "edge-width", "caption-excluded"]);
  return {
    plates,
    replay() { plates.forEach((pl, i) => { pl.tween?.kill(); apply(pl, 0); tweenTo(pl, 1, (i * k.stagger) / 1000); }); },
    update(next) {
      const keys = Object.keys(next).filter(n => next[n] !== k[n]);
      Object.assign(k, next);
      if (keys.some(n => !LIVE.has(n))) build();
      else plates.forEach(pl => apply(pl, reducedMotion ? 1 : pl.p ?? 0));
      if (keys.length && k["progress-source"] !== "scroll-block" && k["progress-source"] !== "hover-timeline" && !reducedMotion && keys.every(n => LIVE.has(n))) this.replay();
    },
    destroy() {
      clear();
      plates.forEach(pl => {
        pl.mask.style.clipPath = pl.mask.style.willChange = "";
        if (pl.frame) pl.frame.style.filter = "";
        if (pl.media) { pl.media.style.scale = pl.media.style.translate = ""; if (pl.made) pl.made.replaceWith(pl.media); }
      });
    },
  };
}
