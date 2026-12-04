// library/features/scroll-target-linked-fade/feature.js
// A statement that ages out as you approach the block it points at: its opacity and drift are read every frame from
// how far a named target is from the top of the window, not from a timer, so scrolling back brings it whole again.
// No library; code ours (studied: fr-justin).
import { reducedMotion } from "../../demo-kit/kit.js";

export const defaults = {
  driver: "[data-fade-driver]", target: "[data-fade-target]", // the element that fades; the element whose position drives it
  start: 0.9, end: 0.2,               // target top at this share of the window -> fade begins ... ends
  "to-opacity": 0, drift: 40, direction: "up", // px moved by the end; up | down
  blur: 0,                            // px of blur at the end
};

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs }, scope = root?.nodeType === 1 ? root : document, d = scope.querySelector(k.driver), t = scope.querySelector(k.target);
  if (!d || !t) return { ok: false, update() {}, destroy() {} };
  let raf = 0; const ac = new AbortController();
  function paint() { raf = 0; const r = t.getBoundingClientRect(), a = innerHeight * k.start, b = innerHeight * k.end, p = reducedMotion ? 0 : Math.max(0, Math.min(1, (a - r.top) / Math.max(1, a - b))); d.style.opacity = 1 + (k["to-opacity"] - 1) * p; d.style.transform = `translateY(${(k.direction === "up" ? -1 : 1) * k.drift * p}px)`; d.style.filter = k.blur ? `blur(${k.blur * p}px)` : ""; }
  const kick = () => { if (!raf) raf = requestAnimationFrame(paint); };
  addEventListener("scroll", kick, { passive: true, signal: ac.signal }); addEventListener("resize", kick, { signal: ac.signal }); paint();
  return { ok: true, update(n) { Object.assign(k, n); paint(); }, destroy() { ac.abort(); d.style.opacity = d.style.transform = d.style.filter = ""; } };
}
