// library/features/clip-path-wipe-reveal/feature.js
// Adapted in part from codrops/DoubleImageHoverEffects (MIT, (c) Codrops) - the tweened clip-path polygon/circle
// idiom and its will-change handling. The scroll-scrubbed reveal, the notched ellipse edge and the under-mask scale
// are our own. Shapes are authored here, not taken from any studied site.
import { CDN, reducedMotion, coarsePointer } from "../../demo-kit/kit.js";

export const defaults = {
  shape: "ellipse-from-top",        // | ellipse-from-bottom | iris | diagonal-wedge | silhouette
  "silhouette-path": "",            // an authored clip-path for shape: silhouette
  "progress-source": "scroll-block",// | hover-timeline | load-stagger | in-view-once
  "travel-start": 0, "travel-end": 0.8,
  duration: 0.7,                  // seconds when the progress source is not scrubbed
  easing: "expo.out",              // | power2.out | power1.inOut | cubic-bezier(.16,1,.3,1)
  "image-under-mask": 1.05,         // the plate sits slightly larger under its mask, settling to 1
  "mask-image-shift": 0,            // px the plate is nudged inside the mask
  "restart-on-reenter": true,
  stagger: 60,                    // ms between plates when revealed as a group
  targets: "[data-wipe-reveal]",
  "caption-excluded": true,         // captions beside a plate fade instead of wiping
  "edge-line": false,               // a hairline travelling with the mask edge
};

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const _g = await import(CDN.gsap); const gsap = _g.gsap || _g.default;
  const _st = await import(CDN.gsapPlugin("ScrollTrigger"));
  const ScrollTrigger = _st.ScrollTrigger || _st.default; gsap.registerPlugin(ScrollTrigger);
  const host = (root && root.nodeType === 1) ? root : document.body;
  const items = [...host.querySelectorAll(k.targets)];
  const easings = { "expo.out": "expo.out", "power2.out": "power2.out", "power1.inOut": "power1.inOut" };
  const kills = [];

  const shapeFor = (el, p) => {                 // p: 0 hidden -> 1 fully revealed
    const t = Math.max(0, Math.min(1, p));
    if (k.shape === "iris") return `circle(${(t * 74).toFixed(2)}% at 50% 50%)`;
    if (k.shape === "diagonal-wedge") {
      const a = t * 240 - 20;
      return `polygon(0% 0%, ${Math.min(120, a)}% 0%, ${Math.max(-20, a - 60)}% 100%, 0% 100%)`;
    }
    if (k.shape === "silhouette" && k["silhouette-path"])
      return k["silhouette-path"].replace(/__P__/g, `${(t * 100).toFixed(1)}%`);
    const grow = t * 150;                         // ellipse opening off one edge, like a printed wipe
    return k.shape === "ellipse-from-bottom"
      ? `ellipse(${grow}% ${grow * 1.2}% at 50% 100%)`
      : `ellipse(${grow}% ${grow * 1.2}% at 50% 0%)`;
  };

  for (let i = 0; i < items.length; i++) {
    const el = items[i];
    const plate = el.querySelector("img") || el.querySelector("canvas") || null;
    const apply = (p) => {
      el.style.clipPath = shapeFor(el, p);
      if (plate) {
        const s = 1 + (k["image-under-mask"] - 1) * (1 - p);       // settles onto the plate as the wipe lands
        plate.style.transform = `scale(${s.toFixed(3)}) translateY(${(k["mask-image-shift"] * (1 - p)).toFixed(1)}px)`;
      }
      if (k["edge-line"]) el.style.setProperty("--wipe-edge", p.toFixed(3));
    };
    el.style.willChange = "clip-path";
    if (reducedMotion) { apply(1); el.style.willChange = "auto"; continue; }

    const src = k["progress-source"];
    const span = Math.max(0.05, k["travel-end"] - k["travel-start"]);
    if (src === "scroll-block") {
      const o = { p: 0 };
      const tw = gsap.to(o, {
        p: 1, ease: "none",
        onUpdate: () => apply(Math.max(0, Math.min(1, (o.p - k["travel-start"]) / span))),
        scrollTrigger: { trigger: el, start: "top bottom", end: "top+=90% bottom", scrub: 0.8,
          toggleActions: k["restart-on-reenter"] ? "play none reverse none" : "play none none none" },
      });
      kills.push(tw.scrollTrigger);
    } else if (src === "in-view-once" || src === "load-stagger") {
      const tl = gsap.timeline({ delay: src === "load-stagger" ? (i * k.stagger) / 1000 : undefined,
        scrollTrigger: src === "load-stagger" ? undefined : { trigger: el, start: "top 90%", once: !k["restart-on-reenter"] } });
      const o = { p: 0 };
      tl.to(o, { p: 1, duration: k.duration, ease: easings[k.easing] || k.easing, onUpdate: () => apply(o.p) }, 0);
      if (tl.scrollTrigger) kills.push(tl.scrollTrigger);
    } else if (src === "hover-timeline") {
      const o = { p: 0 };
      const tween = gsap.to(o, { p: 1, duration: k.duration, ease: easings[k.easing] || k.easing,
        onUpdate: () => apply(o.p), paused: true });
      const over = () => tween.play(); const out = () => tween.reverse();
      el.addEventListener("pointerenter", over); el.addEventListener("pointerleave", out);
      if (coarsePointer) {                                  // touch: reveal once on tap, hold, then settle
        el.addEventListener("pointerdown", () => { tween.play(); gsap.delayedCall(k.duration + 0.6, () => tween.reverse()); });
      }
      kills.push(tween);
      apply(0);
    } else apply(0);
    if (k["caption-excluded"]) for (const cap of el.querySelectorAll("[data-caption], .caption"))
      gsap.fromTo(cap, { autoAlpha: 0 }, { autoAlpha: 1, duration: k.duration, ease: "power2.out",
        scrollTrigger: { trigger: el, start: "top 85%", end: "top 60%", scrub: true } });
  }
  kills.forEach(t => t?.kill?.());
  return {
    update(next) { Object.assign(k, next); },
    destroy() { items.forEach(el => { el.style.clipPath = "none"; el.style.willChange = "auto"; });
      kills.forEach(t => t?.kill?.()); },
  };
}
