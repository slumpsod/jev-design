// library/features/velocity-lean-cursor-sticker/feature.js
// A die-cut sticker that chases the pointer on a spring and leans into its own speed, so it tilts like a thing being
// carried rather than lagging like a shadow. It pops in on the first move and stays out of the way of clicks. Desktop
// pointers only. No library. Code ours (studied: studioloop).
import { reducedMotion, coarsePointer } from "../../demo-kit/kit.js";

export const defaults = {
  prop: "",                         // an image url, an SVG string, or an element
  size: 120,                        // px wide
  follow: 0.26, damping: 0.6,       // spring pull per frame and how much speed it keeps
  "lead-x": 12, "lead-y": 12,       // px the target sits off the pointer
  "max-rotation": 40, "lean-gain": 1.3, // deg, and deg per px a frame of speed
  enter: "scale-pop", "enter-time": 700, // scale-pop | fade | none
  "min-pointer-width": 1024,        // px of window under which it is not shown
  "idle-fade": 0,                   // ms still before it fades; 0 = never
  "hide-native-cursor": false,
  scope: null,                      // element the sticker is shown over; null = the whole window
};
export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs }, ac = new AbortController(), o = { signal: ac.signal };
  if (coarsePointer) return { ok: false, el: null, update() {}, destroy() {} };
  const el = document.createElement("div"), inner = document.createElement("div"); el.className = "vls"; el.setAttribute("aria-hidden", "true"); el.append(inner); document.body.append(el);
  el.style.cssText = "position:fixed;left:0;top:0;z-index:60;pointer-events:none;will-change:transform"; inner.style.cssText = "transform:scale(0);transform-origin:50% 50%";
  let x = -500, y = -500, vx = 0, vy = 0, tx = x, ty = y, seen = false, inside = true, still = 0, raf = 0, last = performance.now();
  function fill() { inner.replaceChildren(); const p = k.prop; if (p instanceof Element) inner.append(p); else if (/^\s*</.test(p || "")) inner.innerHTML = p; else if (p) { const i = new Image(); i.src = p; i.alt = ""; i.style.width = "100%"; inner.append(i); } el.style.width = k.size + "px"; inner.style.transition = k.enter === "none" ? "none" : `transform ${k["enter-time"]}ms cubic-bezier(0.1, 0.9, 0.2, 1), opacity 300ms`; document.documentElement.style.cursor = k["hide-native-cursor"] ? "none" : ""; }
  const show = (v) => { const w = innerWidth >= k["min-pointer-width"]; inner.style.transform = v && w ? "scale(1)" : "scale(0)"; inner.style.opacity = v && w ? 1 : 0; };
  addEventListener("pointermove", (e) => { if (e.pointerType === "touch") return; tx = e.clientX + k["lead-x"]; ty = e.clientY + k["lead-y"]; inside = !k.scope || k.scope.contains(e.target); if (!seen) { x = tx; y = ty; seen = true; } still = 0; show(inside); }, o);
  document.addEventListener("pointerleave", () => show(false), o);
  function tick(now) {
    const dt = now - last; last = now; raf = requestAnimationFrame(tick); if (!seen) return; still += dt; if (k["idle-fade"] && still > k["idle-fade"]) show(false);
    const f = reducedMotion ? 1 : k.follow, d = reducedMotion ? 0 : k.damping, s = Math.min(3, dt / 16.7);
    vx = (vx + (tx - x) * f) * d; vy = (vy + (ty - y) * f) * d; x += vx * s; y += vy * s; if (reducedMotion) { x = tx; y = ty; }
    const r = Math.max(-k["max-rotation"], Math.min(k["max-rotation"], (vx + vy) * k["lean-gain"]));
    el.style.transform = `translate(${x - k.size / 2}px, ${y - k.size / 2}px) rotate(${reducedMotion ? 0 : r}deg)`;
  }
  fill(); raf = requestAnimationFrame(tick);
  return { ok: true, el, update(n) { Object.assign(k, n); fill(); show(seen && inside); }, destroy() { cancelAnimationFrame(raf); ac.abort(); el.remove(); document.documentElement.style.cursor = ""; } };
}
