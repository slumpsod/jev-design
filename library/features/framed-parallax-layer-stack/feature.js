// library/features/framed-parallax-layer-stack/feature.js
// Our own DOM parallax, written from the layer facts recorded in library/sources/sites/rohith.yaml (study only
// - none of that site's images, layer names, markup or code is used; the measured fact we build to is "the wall
// strip at x 0-160 stays pixel-identical while the interior moves by tens of px"). The observe-then-cue pattern
// used by the enter preset is perspective-lift-appear's, which is itself our own module written from codrops/
// ScrollAnimationsGrid (MIT, (c) Codrops); nothing is copied from either.
// No CDN libraries: the effect is stacked CSS backgrounds and one transform per layer, which is why it survives
// a headless render with no GPU work.
import { reducedMotion } from "../../demo-kit/kit.js";
import * as lift from "../perspective-lift-appear/feature.js";

export const defaults = {
  layers: [],                         // image-list, back to front: "src" or {src, speed, name, text}
  "layer-count": 13,                  // cap on the pack; the first knob to cut when bytes get heavy
  "speed-back": 30, "speed-front": 95,
  "speed-unit": 900,                  // px of scroll one speed is measured over (one viewport-height)
  "speed-ramp": "authored-per-layer", // | even-ramp | depth-groups
  "oversize-x": 3.2, "oversize-y": 2.4,
  "travel-axis": "vertical",         // | lateral | both
  "aperture-inset": 140,             // one number or [top,right,bottom,left] px of surround
  "aperture-inset-phone": null,      // same shape, used below phone-breakpoint (null = reuse)
  "phone-breakpoint": 760,           // px width under which the phone inset set applies
  "aperture-style": "mask-cutout",   // | border-frame | border-image | clip-path
  "frame-static": true,
  "edge-duplicate": false,           // emit each layer twice instead of oversizing it (the studied build's trick)
  "pixel-snap": true,
  "back-layer-softness": 0,          // px blur on the two farthest layers
  "hover-speed-factor": 1,           // multiply every speed while the pointer is inside the aperture
  "idle-drift": 0,                   // px/s creep with no scroll at all
  "enter-preset": "scale-steps",     // | clip-wipe | fade-only | none
  "enter-stagger-ms": 100,
  "scroll-anchor": "section-top",    // | viewport-centre | frame-centre
  "will-change-count": 4,
  "phone-layer-drop": 3, "phone-speed-scale": 0.5,
  "image-width-max": 2048,           // the pack is never rendered wider than its export width
  "alpha-format": "webp-alpha",      // build-time hint only: the format to export the pack in
  "multiply-layers": 0,
  "scene-labels": false,             // allow real type inside the aperture, riding the front layer
};

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

function insetOf(k, phone) {
  // a second inset set for narrow windows: the surround is geometry, and a wall that is 118 px
  // thick at 1440 eats a phone screen whole
  const v = phone ? (k["aperture-inset-phone"] ?? k["aperture-inset"]) : k["aperture-inset"];
  if (Array.isArray(v)) { const [t = 0, r = t, b = t, l = r] = v; return [t, r, b, l]; }
  return [v, v, v, v];
}

function speedList(k, n) {                       // one number per layer, back to front
  const back = +k["speed-back"], front = +k["speed-front"], spread = front - back;
  if (k["speed-ramp"] === "even-ramp")
    return Array.from({ length: n }, (_, i) => back + spread * (n < 2 ? 0 : i / (n - 1)));
  if (k["speed-ramp"] === "depth-groups") {      // the studied 30 / 35 / 45 / 70 / 95 clustering
    const bands = [0, 0.10, 0.16, 0.26, 0.42, 0.72, 1];
    return Array.from({ length: n }, (_, i) => back + spread * bands[clamp(Math.round((n < 2 ? 0 : i / (n - 1)) * (bands.length - 1)), 0, bands.length - 1)]);
  }
  return Array.from({ length: n }, (_, i) => back + spread * (n < 2 ? 0 : i / (n - 1)));  // ramp; authored speeds win
}

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const host = (root && root.nodeType === 1) ? root : document.body;
  if (getComputedStyle(host).position === "static") host.style.position = "relative";

  // ---- the pack: layers are content, so they arrive through the knob -------------
  const srcOf = d => (typeof d === "string" ? d : d && (d.src || d.url));
  let pack = (k.layers || []).slice(0, Math.max(1, +k["layer-count"]))
    .map((d, i) => ({ src: srcOf(d), speed: (d && typeof d === "object" && typeof d.speed === "number") ? d.speed : null,
                     text: (d && typeof d === "object" && k["scene-labels"]) ? (d.text || "") : "" }))
    .filter(p => p.src);
  if (!pack.length) return { update() {}, destroy() {} };   // no half-built stage

  const cut = k["aperture-style"];
  let inset = insetOf(k, innerWidth < +k["phone-breakpoint"]);   // recomputed on resize
  const stack = document.createElement("div");
  stack.className = "pls-stack";
  if (cut === "clip-path") stack.style.clipPath = `inset(${inset[0]}px ${inset[1]}px ${inset[2]}px ${inset[3]}px)`;
  stack.style.overflow = (cut === "clip-path" || cut === "border-frame" || cut === "border-image") ? "hidden" : "visible";
  // the surround is page content: [data-pls-frame] inside the section, or the section's own border when
  // aperture-style is border-frame / border-image. It sits above the travelling stack and is never transformed.
  const frame = host.querySelector("[data-pls-frame]");
  if (frame) frame.classList.add("pls-frame");
  if (cut === "mask-cutout" && frame) {
    // the page paints the surround across the whole stage; the module cuts the aperture out of it, so the
    // stack shows through a real hole and the art may overhang the frame without an edge ever appearing
    const m = [`linear-gradient(to bottom, #000 ${inset[0]}px, transparent ${inset[0]}px)`,
               `linear-gradient(to top, #000 ${inset[2]}px, transparent ${inset[2]}px)`,
               `linear-gradient(to right, #000 ${inset[3]}px, transparent ${inset[3]}px)`,
               `linear-gradient(to left, #000 ${inset[1]}px, transparent ${inset[1]}px)`].join(", ");
    frame.style.maskImage = m; frame.style.webkitMaskImage = m;
    frame.style.maskSize = "100% 100%"; frame.style.webkitMaskSize = "100% 100%";
    frame.style.maskRepeat = "no-repeat"; frame.style.webkitMaskRepeat = "no-repeat";
  }
  host.append(stack);

  const art = [];
  pack.forEach((p) => {
    const layer = document.createElement("div"); layer.className = "pls-layer";
    const a = document.createElement("div");
    a.className = "pls-art"; a.dataset.plsArt = "";
    a.style.backgroundImage = `url("${p.src}")`;
    a.style.backgroundRepeat = "no-repeat";
    a.style.backgroundPosition = "50% 100%";
    if (p.text) { const s = document.createElement("span"); s.className = "pls-label"; s.textContent = p.text; a.append(s); }
    layer.append(a); stack.append(layer);
    art.push({ layer, art: a, speed: p.speed, dup: null });
  });
  const N = art.length;
  const authored = art.map(o => o.speed);
  const speeds = () => {                                       // authored-per-layer with ramp fallback
    const ramp = speedList(k, N);
    return art.map((o, i) => (k["speed-ramp"] === "authored-per-layer" && o.speed != null) ? o.speed : ramp[i]);
  };

  // ---- geometry: one canvas for every layer, so the pack stays registered ----
  let geo = { w: 0, h: 0, ah: 0 };
  function size() {
    const aw = Math.max(1, host.clientWidth), ah = Math.max(1, host.clientHeight);
    let w = aw * +k["oversize-x"], h = ah * +k["oversize-y"];
    const cap = +k["image-width-max"];
    if (cap > 0 && w > cap) { const s = cap / w; w *= s; h *= s; }   // uniform: keep the canvas ratio
    geo = { w, h, ah };
    const dup = !!k["edge-duplicate"];
    art.forEach((o) => {
      o.layer.style.position = "absolute";
      o.layer.style.width = `${w}px`; o.layer.style.height = `${h}px`;
      o.layer.style.left = `calc(50% - ${w / 2}px)`;
      o.layer.style.top = `${(ah - h) / 2}px`;
      o.art.style.backgroundSize = `${w}px ${h}px`;
      o.art.style.backgroundRepeat = dup ? "repeat-y" : "no-repeat";
      if (dup && !o.dup) {                     // the second copy of the same canvas, parked one canvas above
        const c = o.art.cloneNode(true); c.dataset.plsDup = ""; o.layer.append(c); o.dup = c;
      } else if (!dup && o.dup) { o.dup.remove(); o.dup = null; }
    });
  }

  // ---- dressing: blur at the back, multiply at the front, promotion on a few ------------
  function dress() {
    const sp = speeds(), soft = +k["back-layer-softness"], mix = +k["multiply-layers"], promote = +k["will-change-count"];
    const order = art.map((o, i) => [i, sp[i]]).sort((a, b) => b[1] - a[1]);   // nearest first
    art.forEach(o => { o.art.style.filter = ""; o.art.style.mixBlendMode = ""; o.layer.style.willChange = ""; });
    for (let i = 0; i < Math.min(mix, N); i++) art[order[i][0]].art.style.mixBlendMode = "multiply";
    for (let i = 0; i < Math.min(promote, N); i++) art[order[i][0]].layer.style.willChange = "transform";
    if (soft > 0) for (const [i] of order.slice(-2)) art[i].art.style.filter = `blur(${soft}px)`;
  }

  // ---- phone: drop the least legible middle of the stack, keep the ratio ----
  function phoneDrop() {
    const n = Math.round(+k["phone-layer-drop"]);
    if (!n || innerWidth >= 900) return new Set();
    const sp = speeds(), med = sp.slice().sort((a, b) => a - b)[Math.floor(N / 2)];
    const order = art.map((o, i) => [i, Math.abs(sp[i] - med)]).sort((a, b) => a[1] - b[1]);
    return new Set(order.slice(0, clamp(n, 0, Math.max(0, N - 3))).map(x => x[0]));
  }
  let dropped = phoneDrop();

  // ---- motion ------------------------------------------------------------
  let anchor = 0, raf = 0, hover = 1, hoverTarget = 1, drift = 0, lastT = 0;
  function anchorOf() {
    const r = host.getBoundingClientRect();
    if (k["scroll-anchor"] === "viewport-centre") return scrollY + r.top - innerHeight / 2;
    if (k["scroll-anchor"] === "frame-centre") return scrollY + r.top + r.height / 2;
    return scrollY + r.top;
  }
  function apply() {
    const sp = speeds(), unit = Math.max(120, +k["speed-unit"]);
    const phone = innerWidth < 900 ? +k["phone-speed-scale"] : 1;
    const local = scrollY - anchor, snap = k["pixel-snap"];
    const lat = k["travel-axis"] === "lateral" ? 1 : k["travel-axis"] === "both" ? 0.35 : 0;
    for (let i = 0; i < N; i++) {
      const o = art[i];
      if (dropped.has(i)) { o.layer.style.display = "none"; continue; }
      o.layer.style.display = "";
      const creep = drift * (+k["idle-drift"]) * (sp[i] / Math.max(1, sp[N - 1]));
      const v = ((local * sp[i] * phone) / unit) * hover + creep;
      let dx = -v * lat, dy = -v;
      if (snap) { dx = Math.round(dx); dy = Math.round(dy); }
      o.layer.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;
      if (o.dup) o.dup.style.transform = `translate3d(${dx}px, ${dy - geo.h}px, 0)`;
    }
  }
  function tick(t) {
    const dt = Math.min(0.05, ((t - lastT) / 1000) || 0); lastT = t;
    if (+k["idle-drift"]) drift += dt;                       // seconds; the creep is proportional to speed
    hover += (hoverTarget - hover) * 0.08;              // the hover factor lerps, never snaps
    apply();
    raf = requestAnimationFrame(tick);
  }
  const onMove = (e) => {
    const r = stack.getBoundingClientRect();
    const inside = e.clientX > r.left + inset[3] && e.clientX < r.right - inset[1]
      && e.clientY > r.top + inset[0] && e.clientY < r.bottom - inset[2];
    hoverTarget = inside ? +k["hover-speed-factor"] : 1;
  };
  const onLeave = () => { hoverTarget = 1; };
  const cutHole = () => {
    if (cut === "clip-path")
      stack.style.clipPath = `inset(${inset[0]}px ${inset[1]}px ${inset[2]}px ${inset[3]}px)`;
    // tell the page where the hole is: a remake paints its own wall from these, so the surround
    // and the module cut can never drift apart on a resize
    host.style.setProperty("--pls-apex", inset[0] + "px");
    host.style.setProperty("--pls-apew", inset[1] + "px");
    host.style.setProperty("--pls-apeb", inset[2] + "px");
    host.style.setProperty("--pls-aplw", inset[3] + "px");
    if (cut !== "mask-cutout" || !frame) return;
    const m = [`linear-gradient(to bottom, #000 ${inset[0]}px, transparent ${inset[0]}px)`,
               `linear-gradient(to top, #000 ${inset[2]}px, transparent ${inset[2]}px)`,
               `linear-gradient(to right, #000 ${inset[3]}px, transparent ${inset[3]}px)`,
               `linear-gradient(to left, #000 ${inset[1]}px, transparent ${inset[1]}px)`].join(", ");
    frame.style.maskImage = m; frame.style.webkitMaskImage = m;
    frame.style.maskSize = "100% 100%"; frame.style.webkitMaskSize = "100% 100%";
    frame.style.maskRepeat = "no-repeat"; frame.style.webkitMaskRepeat = "no-repeat";
  }
  const onResize = () => { inset = insetOf(k, innerWidth < +k["phone-breakpoint"]); size(); cutHole(); dropped = phoneDrop(); anchor = anchorOf(); apply(); };

  size(); dress(); cutHole(); anchor = anchorOf();
  if (reducedMotion) {                       // parked: the depth still reads, nothing travels
    art.forEach(o => { o.layer.style.transform = "translate3d(0,0,0)"; });
  } else {
    addEventListener("pointermove", onMove, { passive: true });
    addEventListener("pointerleave", onLeave);
    addEventListener("resize", onResize, { passive: true });
    raf = requestAnimationFrame(tick);
  }

  // ---- the enter preset: the same group arriving one plane after another ----
  let liftHandle = null;
  if (k["enter-preset"] === "scale-steps")
    liftHandle = await lift.mount(stack, {
      targets: "[data-pls-art]", preset: "scale-up-soft", "scale-start": 1.04,
      stagger: +k["enter-stagger-ms"], "appear-duration": 0.7, "appear-easing": "ease-out",
      "perspective-distance": 1100, lift: 0, "start-opacity": 0.001,
    });
  else if (k["enter-preset"] === "clip-wipe")
    art.forEach((o, i) => { o.art.style.clipPath = "inset(0 0 0 0)";
      o.art.animate([{ clipPath: "inset(0 0 100% 0)" }, { clipPath: "inset(0 0 0 0)" }],
        { duration: 700, delay: i * +k["enter-stagger-ms"], easing: "cubic-bezier(.44,0,.56,1)", fill: "both" }); });
  else if (k["enter-preset"] === "fade-only")
    art.forEach((o, i) => o.art.animate([{ opacity: 0.001 }, { opacity: 1 }],
      { duration: 650, delay: i * +k["enter-stagger-ms"], easing: "cubic-bezier(.44,0,.56,1)", fill: "both" }));

  apply();
  return {
    layers: art.map(o => o.layer),
    stack,
    update(next) {
      Object.assign(k, next);
      size(); dress(); dropped = phoneDrop(); anchor = anchorOf(); apply();
      if (liftHandle) liftHandle.update({ targets: "[data-pls-art]" });
    },
    destroy() {
      cancelAnimationFrame(raf);
      removeEventListener("pointermove", onMove); removeEventListener("pointerleave", onLeave);
      removeEventListener("resize", onResize);
      if (liftHandle) liftHandle.destroy();
      stack.remove();
    },
  };
}
