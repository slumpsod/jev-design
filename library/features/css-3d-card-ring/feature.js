// library/features/css-3d-card-ring/feature.js
// Pictures standing on a circle that turns past the viewer, in CSS 3D: one perspective wrapper, one preserve-3d ring,
// N cards each placed rotateY(i * step) translateZ(radius). One rAF pass turns the ring, fades cards by how far they
// face away (they stop taking clicks past the threshold) and names the front card in a readout. Drag (or swipe) flings
// the ring; it settles back to its idle speed. A small 4-card version is the "rotor" that lies across a seam.
// Pauses off screen and under reduced motion. Layout "arc" (studied: fr-theonolan) keeps the cards flat on a vertical
// circle whose plane is turned away from the viewer, so they run up or down an arc and only its near half shows; a
// hovered card turns to face you. Every frame it sends "ring:turn" { pos, front, title } so a readout can follow.
// spin-period 0 stops the idle spin (drive it with spinTo). No library; code ours (studied: fr-mondragon).

export const defaults = {
  cards: [], // [{ src, title, href }]
  "card-count": 12, "repeat-to-fill": true, "card-width": 240, "card-height": 160, "corner-roundness": 0.04,
  "ring-radius": 0, "ring-gap": 1.08, perspective: 1400, "ring-tilt": -14, "ring-tip": 0, "ring-roll": 0, // radius 0 = from card width and count
  "spin-period": 35, direction: 1, "drag-degrees-per-100px": 18, "drag-damping": 4, "edge-fade": 0.25, "click-through-opacity": 0.35,
  "front-label": true, "image-fit": "cover", "card-shadow": "soft", "back-face-hidden": false, "wobble-amplitude": 0, "wobble-period": 3,
  "pause-offscreen": true, "grab-affordance": true, layout: "ring", "paddle-offset": 0, // ring (cards on a cylinder) | paddle (cards fanned round one shared axis) | arc
  "arc-yaw": -24, "arc-pitch": 6, "hover-face": true, // arc: deg the circle's plane is turned and tipped; a hovered card faces the viewer
};

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs }, css = document.createElement("style"), id = "ring" + Math.random().toString(36).slice(2, 6), ac = new AbortController();
  document.head.append(css); root.classList.add(id); if (getComputedStyle(root).position === "static") root.style.position = "relative";
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const stage = document.createElement("div"), ring = document.createElement("div"), label = document.createElement("p");
  stage.className = "cr-stage"; ring.className = "cr-ring"; label.className = "cr-label"; label.setAttribute("aria-live", "polite");
  stage.append(ring); root.append(stage); if (k["front-label"]) root.append(label);
  let cards = [], ang = 0, vel = 0, raf = 0, last = performance.now(), visible = true, front = -1, drag = null;
  function build() {
    const src = k.cards.length ? k.cards : [{ src: "", title: "" }], n = k["repeat-to-fill"] ? Math.max(k["card-count"], src.length) : src.length;
    ring.innerHTML = Array.from({ length: n }, (_, i) => { const c = src[i % src.length]; return `<a class="cr-card" href="${c.href || "#"}" draggable="false" aria-label="${c.title || "Card " + (i + 1)}">${c.src ? `<img src="${c.src}" alt="" draggable="false" loading="lazy">` : ""}</a>`; }).join("");
    cards = [...ring.children].map((el, i) => ({ el, title: src[i % src.length].title || "", h: 0, ht: 0 }));
    cards.forEach((c) => { c.el.addEventListener("pointerenter", (e) => { if (e.pointerType === "mouse") { c.ht = 1; kick(); } }); c.el.addEventListener("pointerleave", () => { c.ht = 0; kick(); }); });
  }
  const R = () => (k.layout === "paddle" ? 0 : k["ring-radius"] || (k["card-width"] * k["ring-gap"] * cards.length) / (2 * Math.PI));
  function style() {
    css.textContent = `.${id} .cr-stage{position:absolute;inset:0;perspective:${k.perspective}px;${k["grab-affordance"] ? "cursor:grab;" : ""}touch-action:pan-y;user-select:none}.${id}.is-drag .cr-stage{cursor:grabbing}
.${id} .cr-ring{position:absolute;left:50%;top:50%;width:0;height:0;transform-style:preserve-3d}
.${id} .cr-card{position:absolute;left:${-k["card-width"] / 2}px;top:${-k["card-height"] / 2}px;width:${k["card-width"]}px;height:${k["card-height"]}px;border-radius:${k["corner-roundness"] * k["card-width"]}px;overflow:hidden;background:#ddd;${k["back-face-hidden"] ? "backface-visibility:hidden;" : ""}${k["card-shadow"] === "soft" ? "box-shadow:0 12px 30px rgba(0,0,0,.18);" : k["card-shadow"] === "hairline" ? "box-shadow:0 0 0 1px rgba(0,0,0,.12);" : ""}}
.${id} .cr-card img{width:100%;height:100%;object-fit:${k["image-fit"]};display:block;pointer-events:none}
.${id} .cr-card:focus-visible{outline:3px solid currentColor;outline-offset:3px}
.${id} .cr-label{position:absolute;left:0;right:0;bottom:0;margin:0;text-align:center;font:500 12px/1.2 var(--mono,ui-monospace,monospace);text-transform:uppercase;letter-spacing:.04em;pointer-events:none}`;
  }
  function place() {
    const n = cards.length, step = 360 / n, r = R(), now = performance.now(), wob = k["wobble-amplitude"] * Math.sin(now / 1000 / k["wobble-period"] * 2 * Math.PI);
    if (k.layout === "arc") return placeArc(n, step, r);
    ring.style.transform = `translateZ(${k.layout === "paddle" ? 0 : -r}px) rotateZ(${k["ring-roll"]}deg) rotateX(${k["ring-tilt"] + wob}deg) rotateZ(${k["ring-tip"]}deg) rotateY(${ang}deg)`;
    let best = -2, bi = 0;
    cards.forEach((c, i) => {
      const a = i * step, f = Math.cos(((a + ang) * Math.PI) / 180); // 1 = facing the viewer
      c.el.style.transform = k.layout === "paddle" ? `rotateY(${a}deg) translateX(${k["paddle-offset"] * k["card-width"]}px)` : `rotateY(${a}deg) translateZ(${r}px)`;
      const o = Math.max(k["edge-fade"], Math.min(1, (f + .15) / .45)); c.el.style.opacity = o.toFixed(3);
      const live = o >= k["click-through-opacity"]; c.el.style.pointerEvents = live ? "" : "none"; c.el.tabIndex = live ? 0 : -1;
      if (f > best) { best = f; bi = i; }
    });
    if (bi !== front) { front = bi; label.textContent = cards[bi]?.title || ""; }
    root.dispatchEvent(new CustomEvent("ring:turn", { detail: { pos: -ang / step, front, title: cards[front]?.title || "", count: n } }));
  }
  function placeArc(n, step, r) {
    ring.style.transform = `rotateY(${k["arc-yaw"]}deg) rotateX(${k["arc-pitch"]}deg) rotateZ(${k["ring-roll"]}deg)`; let best = -2, bi = 0;
    cards.forEach((c, i) => {
      const a = ((i * step + ang) * Math.PI) / 180, f = Math.cos(a), x = (f - 1) * r, y = Math.sin(a) * r; c.h += (c.ht - c.h) * .18;
      const face = k["hover-face"] && c.h > .001 ? ` rotateZ(${-k["ring-roll"] * c.h}deg) rotateX(${-k["arc-pitch"] * c.h}deg) rotateY(${-k["arc-yaw"] * c.h}deg)` : "";
      c.el.style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,${(c.h * 30).toFixed(1)}px)${face}`; c.el.style.zIndex = String(1000 + Math.round(f * 500) + (c.ht ? 2000 : 0));
      const o = Math.max(0, Math.min(1, (f + .15) / .45)); c.el.style.opacity = o.toFixed(3); const live = o >= k["click-through-opacity"]; c.el.style.pointerEvents = live ? "" : "none"; c.el.tabIndex = live ? 0 : -1;
      if (f > best) { best = f; bi = i; }
    });
    if (bi !== front) { front = bi; label.textContent = cards[bi]?.title || ""; }
    root.dispatchEvent(new CustomEvent("ring:turn", { detail: { pos: -ang / step, front, title: cards[front]?.title || "", count: n } }));
  }
  function frame(now) {
    raf = 0; const dt = Math.min(.05, (now - last) / 1000); last = now;
    const idle = k["spin-period"] ? (360 / k["spin-period"]) * k.direction : 0;
    if (!drag) { vel += (idle - vel) * Math.min(1, k["drag-damping"] * dt); ang += vel * dt; }
    place(); if (visible && !reduced) raf = requestAnimationFrame(frame);
  }
  const kick = () => { if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); } };
  stage.addEventListener("pointerdown", (e) => { if (e.button) return; drag = { x: e.clientX, t: performance.now(), moved: 0 }; root.classList.add("is-drag"); stage.setPointerCapture(e.pointerId); }, { signal: ac.signal });
  stage.addEventListener("pointermove", (e) => { if (!drag) return; const dx = k.layout === "arc" ? -(e.clientY - (drag.y ?? e.clientY)) : e.clientX - drag.x; drag.y = e.clientY; const dt = Math.max(1, performance.now() - drag.t) / 1000, d = (dx / 100) * k["drag-degrees-per-100px"]; ang += d; vel = d / dt; drag.x = e.clientX; drag.t = performance.now(); drag.moved += Math.abs(dx); if (reduced) place(); }, { signal: ac.signal });
  const end = () => { if (drag) { root.classList.remove("is-drag"); drag = drag.moved > 12 ? (stage.addEventListener("click", (e) => e.preventDefault(), { once: true, capture: true }), null) : null; kick(); } };
  stage.addEventListener("pointerup", end, { signal: ac.signal }); stage.addEventListener("pointercancel", end, { signal: ac.signal });
  let io; if (k["pause-offscreen"]) { io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) kick(); }); io.observe(root); }
  build(); style(); vel = k["spin-period"] ? (360 / k["spin-period"]) * k.direction : 0; place(); kick();
  return { ok: true, el: stage, get front() { return front; }, get angle() { return ang; }, spinTo(a) { ang = a; vel = 0; place(); }, update(n) { const re = "cards" in n || "card-count" in n || "repeat-to-fill" in n; Object.assign(k, n); if (re) build(); style(); place(); kick(); }, destroy() { ac.abort(); io?.disconnect(); cancelAnimationFrame(raf); stage.remove(); label.remove(); css.remove(); root.classList.remove(id); } };
}
