// library/features/gesture-orbit-camera/feature.js
// The wheel never moves the page: it gives the camera a push round the scene, and the push coasts out. Works on any
// handle with { camera, canvas, onFrame, wake? } (zero-g-physics-collage, or a scene of your own).
// Described in library/sources/sites/twomuch.yaml (study only); code ours.
import { reducedMotion } from "../../demo-kit/kit.js";
export const defaults = {
  "world": null,
  "sensitivity-divisor": 800, "axis-weight": 0.75, "power-clamp": 0.5, "coast-damping": 0.98, "turn-rate": 0.06, // radians added per frame at full power
  "orbit-radius": 10, "axis": "x",        // x: up and over, y: round the side
  "bank": 0,                              // degrees of roll while turning
  "clamp-range": 0,                       // radians either way; 0 = endless
  "invert": false, "debounce-ms": 500, "touch-sensitivity-divisor": 600, "keyboard": true, "start-angle": 0,
  "drag": false,                          // true: a mouse drag turns it too
};
export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs }, w = k.world, ac = new AbortController(), html = document.documentElement;
  if (!w?.camera) return { ok: false, angle: 0, update() {}, destroy() {}, push() {}, reset() {} };
  let a = k["start-angle"], power = 0, timer = 0, drag = null, goal = null, spin = 0; const subs = new Set(), el = root?.nodeType === 1 ? root : w.canvas;
  const busy = () => { if (!api.scrolling) { api.scrolling = true; html.classList.add("is-orbiting"); } clearTimeout(timer); timer = setTimeout(() => { api.scrolling = false; html.classList.remove("is-orbiting"); }, k["debounce-ms"]); };
  function push(dx, dy, div = k["sensitivity-divisor"]) { const d = Math.abs(dy) >= Math.abs(dx) * k["axis-weight"] ? dy : dx * k["axis-weight"]; power = Math.max(-k["power-clamp"], Math.min(k["power-clamp"], power + d / div * (k.invert ? -1 : 1))); goal = null; busy(); w.wake?.(2); }
  el.addEventListener("wheel", (e) => { if (e.target.closest?.("[data-scroll-inside]")) return; e.preventDefault(); const m = e.deltaMode ? 30 : 1; push(e.deltaX * m, e.deltaY * m); }, { passive: false, signal: ac.signal });
  el.addEventListener("pointerdown", (e) => { if ((e.pointerType === "touch" || k.drag) && !e.target.closest?.("a,button,input")) drag = { id: e.pointerId, x: e.clientX, y: e.clientY }; }, { signal: ac.signal });
  addEventListener("pointermove", (e) => { if (drag?.id !== e.pointerId) return; push(drag.x - e.clientX, drag.y - e.clientY, k["touch-sensitivity-divisor"]); drag.x = e.clientX; drag.y = e.clientY; }, { signal: ac.signal });
  for (const n of ["pointerup", "pointercancel"]) addEventListener(n, () => { drag = null; }, { signal: ac.signal });
  addEventListener("keydown", (e) => { if (!k.keyboard || /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName) || e.target.closest?.("[data-scroll-inside]")) return; const d = { ArrowDown: 1, ArrowRight: 1, PageDown: 2.4, ArrowUp: -1, ArrowLeft: -1, PageUp: -2.4 }[e.key]; if (d) { e.preventDefault(); push(0, d * 150); } if (e.key === "Home") reset(); }, { signal: ac.signal });
  function reset() { goal = Math.round(a / (Math.PI * 2)) * Math.PI * 2 + k["start-angle"]; power = 0; }
  const off = w.onFrame((dt) => {
    const f = dt * 60; spin = power * k["turn-rate"] * f; a += spin; power *= reducedMotion ? 0 : Math.pow(k["coast-damping"], f);
    if (goal !== null) a += (goal - a) * (1 - Math.exp(-dt * 4));
    const c = k["clamp-range"]; if (c > 0 && Math.abs(a) > c) { a += (Math.sign(a) * c - a) * (1 - Math.exp(-dt * 8)); power *= .8; }
    const r = k["orbit-radius"], s = Math.sin(a), co = Math.cos(a);
    if (k.axis === "y") { w.camera.position.set(s * r, 0, co * r); w.camera.rotation.set(0, a, 0); } else { w.camera.position.set(0, s * r, co * r); w.camera.rotation.set(-a, 0, 0); }
    if (k.bank) w.camera.rotateZ(spin * k.bank); api.angle = a; api.power = power; subs.forEach((g) => g(a, power));
  });
  const api = { ok: true, angle: a, power: 0, scrolling: false, push, reset, go(v) { goal = v; power = 0; w.wake?.(2); }, onTurn(f) { subs.add(f); return () => subs.delete(f); }, update(n) { Object.assign(k, n); }, destroy() { off(); ac.abort(); clearTimeout(timer); html.classList.remove("is-orbiting"); } };
  return api;
}
