// library/features/scroll-scrub-spring-scale/feature.js
//
// Things grow as they cross the window, but the scrollbar does not hold them directly: each one hangs off its own
// spring, so it lags, overshoots and settles with weight, and a reversal carries the speed it already had. A wrapper
// can swell along with what it holds, the product of the two is capped, and the same spring can also lean, lift and
// blur. No library; the spring is integrated here. The idea (a scroll range mapped to scale through a spring) is
// described in library/sources/sites/heatbureau.yaml (study only).
import { reducedMotion } from "../../demo-kit/kit.js";

export const defaults = {
  targets: null,                 // selector inside root, or a list of elements
  "wrapper": "none",             // none | parent (its box swells too) | a selector for closest()
  "from-scale": 0.8, "to-scale": 1.3,
  "wrapper-scale": { from: 1, to: 1.06 },
  "composite-cap": 1.6,          // wrapper x item never goes past this
  travel: "full-traverse",       // full-traverse (bottom edge to top edge) | entering (done at the middle) | peak (largest in the middle, small again at the top)
  "peak-width": 0.5,             // how long it stays large in peak
  "item-offset": 0,              // percent of travel each later item lags by
  "spring-stiffness": 160, "spring-damping": 16, "spring-mass": 1,
  "rotate": 0,                   // degrees from entering to leaving
  "lift": 0,                     // px it rises over the travel
  "velocity-lean": 0,            // degrees it leans at a hard throw
  "motion-blur": 0,              // px of blur at speed
  "origin": "50% 50%",
  "write-as": "transform",       // transform | css-variable (--scrub-scale, --scrub-p and nothing else)
};

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs }, host = root && root.nodeType === 1 ? root : document.body;
  const els = typeof k.targets === "string" ? [...host.querySelectorAll(k.targets)] : k.targets ? [].concat(k.targets) : [...host.querySelectorAll("[data-scrub-target]")];
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), smooth = t => t * t * (3 - 2 * t);
  const body = el => ({ el, v: 0, vel: 0, set: false, anchor: null }), items = els.map(body);
  let wraps = new Map(), raf = 0, last = 0, near = new Set(), lastY = scrollY, speed = 0;
  // the box is read from an unscaled stand-in: the parent's place plus the element's own layout offset, so a scaled
  // element never feeds its own scale back into its travel
  function place(el) { let y = 0, n = el; const h = el.offsetHeight; while (n && n !== document.body) { y += n.offsetTop; const par = n.offsetParent; if (!par || getComputedStyle(par).position === "fixed") break; n = par; } return { top: y, h }; }
  const boxes = new Map(); function measure() { const add = el => { const par = el.offsetParent || document.body, stuck = el.closest("[data-scrub-live]"); boxes.set(el, stuck ? null : place(el)); }; items.forEach(i => add(i.el)); wraps = new Map(); if (k.wrapper !== "none") for (const i of items) { const w = k.wrapper === "parent" ? i.el.parentElement : i.el.closest(k.wrapper); if (w) { if (!wraps.has(w)) { wraps.set(w, body(w)); add(w); } i.wrap = wraps.get(w); } } else items.forEach(i => { i.wrap = null; }); }
  function travel(el, i) { const b = boxes.get(el), vh = innerHeight; let top, h; if (b) { top = b.top - scrollY; h = b.h; } else { const r = el.getBoundingClientRect(); top = r.top; h = r.height; } let p = (vh - top) / (vh + h); const off = k["item-offset"] / 100 * i; p = clamp((p - off) / Math.max(.05, 1 - off), 0, 1); return p; }
  const ramp = p => k.travel === "entering" ? smooth(clamp(p * 2, 0, 1)) : k.travel === "peak" ? smooth(clamp((1 - Math.abs(p * 2 - 1)) / Math.max(.05, 1 - k["peak-width"]), 0, 1)) : p;
  function spring(s, to, dt) { if (!s.set || reducedMotion) { s.v = to; s.vel = 0; s.set = true; return; } const n = Math.max(1, Math.ceil(dt / .008)), h = dt / n; for (let i = 0; i < n; i++) { s.vel += (k["spring-stiffness"] * (to - s.v) - k["spring-damping"] * s.vel) / Math.max(.1, k["spring-mass"]) * h; s.v += s.vel * h; } }
  function tick(now) {
    raf = requestAnimationFrame(tick); const dt = Math.min(.05, (now - last) / 1000 || .016); last = now; const inst = (scrollY - lastY) / Math.max(.001, dt) / innerHeight; lastY = scrollY; speed += (clamp(inst, -6, 6) - speed) * (1 - Math.exp(-dt * 9));
    wraps.forEach((w, el) => { const a = k["wrapper-scale"]; spring(w, a.from + (a.to - a.from) * (reducedMotion ? 1 : ramp(travel(el, 0))), dt); el.style.transformOrigin = k.origin; if (k["write-as"] === "css-variable") el.style.setProperty("--scrub-wrap", w.v.toFixed(4)); else el.style.scale = w.v.toFixed(4); });
    items.forEach((s, i) => {
      if (s.set && !near.has(s.el)) return; const p = travel(s.el, i), r = reducedMotion ? 1 : ramp(p), to = k["from-scale"] + (k["to-scale"] - k["from-scale"]) * r; spring(s, to, dt); const cap = k["composite-cap"] / (s.wrap?.v || 1), v = clamp(s.v, 0, cap), st = s.el.style; st.setProperty("--scrub-p", p.toFixed(4));
      if (k["write-as"] === "css-variable") { st.setProperty("--scrub-scale", v.toFixed(4)); return; }
      st.transformOrigin = k.origin; st.scale = v.toFixed(4); const lean = reducedMotion ? 0 : speed * k["velocity-lean"] / 3, rot = k.rotate ? (p - .5) * k.rotate * (reducedMotion ? 0 : 1) : 0; st.rotate = k.rotate || k["velocity-lean"] ? (rot + lean).toFixed(2) + "deg" : ""; st.translate = k.lift ? `0 ${((.5 - p) * k.lift * (reducedMotion ? 0 : 1)).toFixed(1)}px` : ""; const bl = k["motion-blur"] * Math.min(1, Math.abs(speed) / 3 + Math.abs(s.vel) / 6); st.filter = k["motion-blur"] && bl > .3 && !reducedMotion ? `blur(${bl.toFixed(1)}px)` : "";
    });
  }
  const io = new IntersectionObserver(es => es.forEach(e => e.isIntersecting ? near.add(e.target) : near.delete(e.target)), { rootMargin: "40% 0px" }); items.forEach(s => io.observe(s.el));
  measure(); const ro = new ResizeObserver(measure); ro.observe(document.body); items.forEach(s => ro.observe(s.el)); addEventListener("load", measure); raf = requestAnimationFrame(tick);
  return { get values() { return items.map(s => +s.v.toFixed(4)); }, refresh: measure, update(n) { const w = k.wrapper; Object.assign(k, n); if (w !== k.wrapper) { wraps.forEach((_, el) => { el.style.scale = ""; }); } measure(); }, destroy() { cancelAnimationFrame(raf); io.disconnect(); ro.disconnect(); removeEventListener("load", measure); [...items.map(s => s.el), ...wraps.keys()].forEach(el => ["scale", "rotate", "translate", "filter", "transform-origin", "--scrub-scale", "--scrub-p", "--scrub-wrap"].forEach(q => el.style.removeProperty(q))); } };
}
