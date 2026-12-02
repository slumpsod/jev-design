// library/features/dom-hover-uniform-bridge/feature.js
// Our own bridge from a DOM control to a background shader uniform, after reading the idea in the study entry
// (library/sources/sites/landonorris.yaml - study only: none of its code, copy or assets are used). GSAP from the
// kit's pinned CDN (GreenSock standard no-charge licence).
import { CDN, reducedMotion, coarsePointer } from "../../demo-kit/kit.js";

export const defaults = {
  targets: "[data-hover-uniform], [data-gl-hover]",
  "hover-colour": null,               // null = each element names its own colour in data-hover-uniform
  "fill-threshold": -0.1,             // where the fill starts in the mask channel
  "threshold-rise": 1.1,              // how far the threshold climbs while hovered
  "amount-in-time": 0.5,
  "amount-out-time": 0.6,
  "colour-lerp-time": 0.25,
  easing: "power4.inOut",             // | power2.out | expo.out | linear
  "mask-channel": 1,                  // which channel of the field's texture gates the fill (1 = G)
  "fill-mode": "contour-area",        // | whole-field | soft-circle-under-cursor
  "secondary-target": "none",         // | 3d-model | photo-plane
  "edge-curve": 0.2,
  "local-element-feedback": "border-step",   // | underline | alpha-step | none
  "on-focus-visible": true,
  "tap-duration": 0.6,
  blend: "normal",                   // | overlay | hard-light
  "ripple-origin": "element-centre",  // | pointer | page-centre
};

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const _g = await import(CDN.gsap); const gsap = _g.gsap || _g.default;
  const host = (root && root.nodeType === 1) ? root : document.body;
  const field = window.topographicContourField || null;   // the last-mounted contour field
  const targets = [...host.querySelectorAll(k.targets)];
  const kills = [];
  const soft = document.createElement("div");            // the soft-circle fallback layer
  soft.className = "dom-hover-uniform-bridge-soft";
  soft.style.display = k["fill-mode"] === "soft-circle-under-cursor" ? "block" : "none";
  if (k["fill-mode"] === "soft-circle-under-cursor") host.appendChild(soft);

  const state = { hover: 0 };
  const hex = (h) => { const n = parseInt(String(h).replace("#", ""), 16);
    return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; };
  const mixHex = (a, b, t) => { const A = hex(a), B = hex(b);
    return "#" + A.map((v, i) => Math.round((v + (B[i] - v) * t) * 255).toString(16).padStart(2, "0")).join(""); };

  for (const el of targets) {
    const colour = el.dataset.hoverUniform || el.dataset.glHover || k["hover-colour"] || "#8a9a5b";
    const enter = () => {
      el.classList.add("hoval");
      if (field?.setHover) {
        field.setHover(0, colour, k["fill-threshold"], k["threshold-rise"], k["mask-channel"]);
        const t = gsap.to(state, { hover: 1, duration: k["amount-in-time"], ease: k.easing, overwrite: true,
          onUpdate: (self) => field?.setHover(self.targets()[0].hover) });
        gsap.to(field.uniforms.uHoverColour.value, { r: hex(colour)[0], g: hex(colour)[1], b: hex(colour)[2],
          duration: k["colour-lerp-time"], ease: "power2.out" });
        gsap.delayedCall(k["amount-in-time"], () => field.setHover(1));
        kills.push(t);
      } else {
        // no WebGL field: honour the intent on the element itself
        el.style.setProperty("--hover-fill", colour);
      }
      if (k["fill-mode"] === "soft-circle-under-cursor") {
        const r = el.getBoundingClientRect();
        const [x, y] = k["ripple-origin"] === "page-centre" ? [innerWidth / 2, innerHeight / 2]
          : k["ripple-origin"] === "pointer" ? [r.left + r.width / 2, r.top + r.height / 2]
          : [r.left + r.width / 2, r.top + r.height / 2];
        soft.style.setProperty("--hx", x + "px"); soft.style.setProperty("--hy", y + "px");
        const t = gsap.to(state, { hover: 1, duration: k["amount-in-time"], ease: k.easing, overwrite: true,
          onUpdate: () => soft.style.setProperty("--hover-o", state.hover.toFixed(3)) });
        kills.push(t);
      }
    };
    const leave = () => {
      el.classList.remove("hoval");
      if (field?.setHover) {
        const t = gsap.to(state, { hover: 0, duration: k["amount-out-time"], ease: k.easing, overwrite: true,
          onUpdate: (self) => field.setHover(self.targets()[0].hover) });
        kills.push(t);
      }
      if (k["fill-mode"] === "soft-circle-under-cursor") kills.push(gsap.to(state, { hover: 0,
        duration: k["amount-out-time"], ease: k.easing, overwrite: true }));
    };
    const listeners = [];
    const on = (type, fn) => { el.addEventListener(type, fn); listeners.push([type, fn]); };
    if (!coarsePointer) { on("pointerenter", enter); on("pointerleave", leave); }
    else {
      on("pointerdown", () => { enter(); gsap.delayedCall(k["tap-duration"], leave); });   // touch: flash the fill, then heal
    }
    if (k["on-focus-visible"]) { on("focus", enter); on("blur", leave); }
    if (reducedMotion) {                                       // no tween: step the fill on and off
      listeners.forEach(([type, fn]) => el.removeEventListener(type, fn));
      const stepIn = () => { el.classList.add("hoval"); field?.setHover?.(1, colour, k["fill-threshold"], k["threshold-rise"], k["mask-channel"]); };
      const stepOut = () => { el.classList.remove("hoval"); field?.setHover?.(0); };
      on("pointerenter", stepIn); on("pointerleave", stepOut); on("focus", stepIn); on("blur", stepOut);
    }
    kills.push({ kill: () => listeners.forEach(([type, fn]) => el.removeEventListener(type, fn)) });
  }

  return {
    update(next) {
      Object.assign(k, next);
      field?.setHover?.(state.hover, k["hover-colour"] || undefined, k["fill-threshold"], k["threshold-rise"], k["mask-channel"]);
    },
    destroy() { kills.forEach(t => t?.kill?.()); targets.forEach(el => el.classList.remove("hoval")); soft.remove(); },
  };
}
