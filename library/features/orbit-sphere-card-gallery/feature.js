// library/features/orbit-sphere-card-gallery/feature.js
// Project cards hung on an invisible sphere and turned in CSS 3D: directions from a Fibonacci lattice with per-card
// jitter in distance and size, the whole set slowly spinning, dragged round by the pointer (or wheel), and carried on
// by momentum after a throw. Depth is faked cheaply: cards behind are smaller, paler and less saturated under a fog of
// the page colour, and the deepest can be hidden. Cards arrive from a tight cluster; clicking one that links inside
// the site shrinks the set away before leaving. Cards are real links in DOM order. No library; code ours
// (studied: fr-studiohrse).

export const defaults = {
  cards: [], // [{ src, alt, href, label }]
  "card-width": 200, "card-height": 250, "card-fit": "cover", radius: 320, "radius-jitter": 0.18, "size-jitter": 0.25, seed: 11,
  "spin-speed": 6, "drag-sensitivity": 0.35, "wheel-sensitivity": 0.12, "momentum-damping": 0.9, "pitch-limit": 45, tilt: 14,
  "depth-scale-min": 0.8, "depth-scale-max": 1.15, "fog-intensity": 0.8, "fog-colour": "#f4f4f5", "saturation-min": 0.2, "cull-depth": -0.4,
  "intro-cluster-scale": 0.4, "intro-time": 0.9, "exit-on-internal-link": true, "exit-scale": 0.6, "exit-stagger": 26, "exit-time": 380,
  "hover-lift": 1.06, labels: false, "fit-to-box": true,
};
const D = Math.PI / 180;

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs }, ac = new AbortController(), on = { signal: ac.signal }, reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const css = document.createElement("style"), id = "osc" + Math.random().toString(36).slice(2, 6); document.head.append(css); root.classList.add(id);
  if (getComputedStyle(root).position === "static") root.style.position = "relative";
  const stage = document.createElement("div"); stage.className = "osc-stage"; root.append(stage);
  let rng = k.seed; const rand = () => ((rng = (rng * 16807) % 2147483647) / 2147483647);
  let cards = [];
  function build() {
    rng = k.seed || 1; const n = k.cards.length, ga = Math.PI * (3 - Math.sqrt(5));
    stage.innerHTML = k.cards.map((c, i) => `<a class="osc-card" href="${c.href || "#"}"${c.label ? ` aria-label="${c.label}"` : ""}><img src="${c.src}" alt="${c.alt || ""}" draggable="false" loading="eager"><i class="osc-fog"></i>${k.labels && c.label ? `<span class="osc-l">${c.label}</span>` : ""}</a>`).join("");
    cards = [...stage.children].map((el, i) => { const y = n > 1 ? 1 - (i / (n - 1)) * 2 : 0, r = Math.sqrt(1 - y * y), th = i * ga; return { el, fog: el.querySelector(".osc-fog"), d: [Math.cos(th) * r, y, Math.sin(th) * r], rad: 1 + (rand() - .5) * 2 * k["radius-jitter"], size: 1 + (rand() - .5) * 2 * k["size-jitter"], hover: 1 }; });
    cards.forEach((c) => { c.el.addEventListener("pointerenter", () => (c.hover = k["hover-lift"]), on); c.el.addEventListener("pointerleave", () => (c.hover = 1), on); c.el.addEventListener("focus", () => (c.hover = k["hover-lift"]), on); c.el.addEventListener("blur", () => (c.hover = 1), on); });
  }
  function style() {
    css.textContent = `.${id}{touch-action:pan-y;user-select:none}.${id} .osc-stage{position:absolute;left:50%;top:50%;width:0;height:0;transform-style:preserve-3d}
.${id} .osc-card{position:absolute;left:${-k["card-width"] / 2}px;top:${-k["card-height"] / 2}px;width:${k["card-width"]}px;height:${k["card-height"]}px;display:block;overflow:hidden;cursor:grab;will-change:transform,filter}
.${id} .osc-card img{width:100%;height:100%;object-fit:${k["card-fit"]};display:block;pointer-events:none}.${id} .osc-fog{position:absolute;inset:0;background:${k["fog-colour"]};pointer-events:none}
.${id} .osc-l{position:absolute;left:6px;bottom:6px;font:500 11px/1.2 system-ui;letter-spacing:.04em;text-transform:uppercase;color:#fff;mix-blend-mode:difference}
.${id}.is-drag .osc-card{cursor:grabbing}.${id} .osc-card:focus-visible{outline:2px solid currentColor;outline-offset:3px}`;
  }
  style(); build();
  let yaw = 0, pitch = k.tilt, vy = 0, vp = 0, drag = null, t = 0, last = 0, raf = 0, intro = reduced ? 1 : 0, exit = null, fit = 1;
  const measure = () => { fit = k["fit-to-box"] ? Math.min(1, Math.min(root.clientWidth, root.clientHeight) / (2 * k.radius * (1 + k["radius-jitter"]) + k["card-height"] * 1.2)) : 1; };
  measure();
  function place() {
    const cy = Math.cos(yaw * D), sy = Math.sin(yaw * D), cp = Math.cos(pitch * D), sp = Math.sin(pitch * D), ease = 1 - (1 - intro) ** 3, cl = k["intro-cluster-scale"] + (1 - k["intro-cluster-scale"]) * ease;
    cards.forEach((c, i) => {
      const [x0, y0, z0] = c.d, x1 = cy * x0 + sy * z0, z1 = -sy * x0 + cy * z0, y2 = cp * y0 - sp * z1, z2 = sp * y0 + cp * z1, R = k.radius * c.rad * cl * fit;
      const depth = z2, ds = k["depth-scale-min"] + (k["depth-scale-max"] - k["depth-scale-min"]) * (depth * .5 + .5);
      let s = c.size * ds * c.hover * fit * (.6 + .4 * ease), o = Math.min(1, ease * 1.4);
      if (exit) { const u = Math.max(0, Math.min(1, (performance.now() - exit.t0 - i * k["exit-stagger"]) / k["exit-time"])); s *= 1 - (1 - k["exit-scale"]) * u; o *= 1 - u; }
      c.el.style.transform = `translate3d(${(x1 * R).toFixed(1)}px,${(-y2 * R).toFixed(1)}px,${(z2 * R).toFixed(1)}px) scale(${s.toFixed(3)})`;
      c.el.style.zIndex = String(Math.round(500 + depth * 400)); c.el.style.opacity = depth < k["cull-depth"] ? "0" : o.toFixed(3); c.el.style.visibility = depth < k["cull-depth"] - .1 ? "hidden" : "";
      c.fog.style.opacity = ((1 - (depth * .5 + .5)) * k["fog-intensity"]).toFixed(3); const sat = k["saturation-min"] + (1 - k["saturation-min"]) * (depth * .5 + .5); c.el.style.filter = sat < .99 ? `saturate(${sat.toFixed(2)})` : "";
    });
  }
  function frame(now) {
    raf = 0; const dt = Math.min(.05, (now - (last || now)) / 1000); last = now; t += dt; intro = Math.min(1, intro + dt / Math.max(.05, k["intro-time"]));
    if (!drag && !reduced) { yaw += (k["spin-speed"] * dt) + vy; pitch += vp; const damp = Math.pow(k["momentum-damping"], dt * 60); vy *= damp; vp *= damp; pitch += (k.tilt - pitch) * Math.min(1, dt * .8); }
    pitch = Math.max(-k["pitch-limit"], Math.min(k["pitch-limit"], pitch)); place();
    if (!reduced || exit || intro < 1) raf = requestAnimationFrame(frame);
  }
  const kick = () => { if (!raf) { last = 0; raf = requestAnimationFrame(frame); } };
  root.addEventListener("pointerdown", (e) => { if (e.button) return; drag = { x: e.clientX, y: e.clientY, moved: 0, id: e.pointerId }; vy = vp = 0; kick(); }, on);
  addEventListener("pointermove", (e) => { if (!drag || e.pointerId !== drag.id) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY; drag.moved += Math.abs(dx) + Math.abs(dy); if (drag.moved > 4) root.classList.add("is-drag"); yaw += dx * k["drag-sensitivity"]; pitch -= dy * k["drag-sensitivity"] * .6; vy = dx * k["drag-sensitivity"] * .5; vp = -dy * k["drag-sensitivity"] * .3; kick(); }, on);
  addEventListener("pointerup", () => { if (!drag) return; const moved = drag.moved; drag = null; root.classList.remove("is-drag"); if (moved > 6) { const stop = (e) => { e.preventDefault(); e.stopPropagation(); }; root.addEventListener("click", stop, { capture: true, once: true }); setTimeout(() => root.removeEventListener("click", stop, { capture: true }), 50); } }, on);
  root.addEventListener("wheel", (e) => { vy += -(e.deltaY + e.deltaX) * k["wheel-sensitivity"] * .05; kick(); }, { signal: ac.signal, passive: true });
  root.addEventListener("click", (e) => { const a = e.target.closest(".osc-card"); if (!a || e.defaultPrevented || !k["exit-on-internal-link"] || reduced || e.metaKey || e.ctrlKey || e.shiftKey) return; const u = new URL(a.href, location.href); if (u.origin !== location.origin || (u.pathname === location.pathname && u.hash)) return;
    e.preventDefault(); exit = { t0: performance.now() }; kick(); setTimeout(() => (location.href = u.href), k["exit-time"] + cards.length * k["exit-stagger"]); }, on);
  root.addEventListener("keydown", (e) => { if (e.key === "ArrowLeft") { vy -= 2; kick(); } if (e.key === "ArrowRight") { vy += 2; kick(); } }, on);
  addEventListener("resize", () => { measure(); kick(); }, { signal: ac.signal, passive: true });
  place(); kick();
  return { ok: true, spin(d = 30) { vy += d / 10; kick(); }, update(n) { const re = "cards" in n || "seed" in n || "radius-jitter" in n || "size-jitter" in n; Object.assign(k, n); style(); if (re) build(); measure(); place(); kick(); },
    destroy() { ac.abort(); cancelAnimationFrame(raf); stage.remove(); css.remove(); root.classList.remove(id); } };
}
