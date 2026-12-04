// library/features/blend-difference-dot-cursor/feature.js
// A small white disc that inverts whatever it passes over, so it is always the loudest colour for that ground, and
// opens into a hollow ring over anything that can be pressed. No library. Described in library/sources/sites/k95.yaml.
export const defaults = {
  "dot-size": 15, "ring-size": 45, "ring-border": 1, "dot-colour": "#ffffff", "blend": "difference", // difference | exclusion | screen | multiply | normal
  "follow-ease": 1, "state-time": 200, "hover-targets": "a, button, input, select, label, [role=button], [data-cursor]", "hover-class": "is-over-card", // a class on <html> that also means "over something"
  "hide-native-cursor": false, "click-pulse": true, "idle-hide": 0,
};
export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs }, ac = new AbortController(), o = { signal: ac.signal, passive: true }, el = document.createElement("i"), st = document.createElement("style"), fine = matchMedia("(hover: hover) and (pointer: fine)").matches; el.setAttribute("aria-hidden", "true"); document.body.append(el); document.head.append(st);
  let x = -99, y = -99, cx = x, cy = y, raf = 0, shown = false, over = false, downAt = false, timer = 0;
  function draw() { const ring = over || document.documentElement.classList.contains(k["hover-class"]), s = ring ? k["ring-size"] : k["dot-size"]; el.style.width = el.style.height = s + "px"; el.style.background = ring ? "transparent" : k["dot-colour"]; el.style.boxShadow = ring ? `inset 0 0 0 ${k["ring-border"]}px ${k["dot-colour"]}` : "none"; }
  function style() { el.style.cssText = `position:fixed;left:0;top:0;z-index:2147483647;pointer-events:none;border-radius:50%;translate:-50% -50%;mix-blend-mode:${k.blend};transition:width ${k["state-time"]}ms ease-out,height ${k["state-time"]}ms ease-out,background ${k["state-time"]}ms,box-shadow ${k["state-time"]}ms,opacity .2s,scale .18s;opacity:${shown && fine ? 1 : 0}`; st.textContent = k["hide-native-cursor"] && fine ? "*, *::before { cursor: none !important; }" : ""; draw(); move(); }
  const move = () => { el.style.transform = `translate3d(${cx}px,${cy}px,0)`; };
  const step = () => { raf = 0; const e = k["follow-ease"]; cx += (x - cx) * e; cy += (y - cy) * e; move(); draw(); if (Math.abs(x - cx) + Math.abs(y - cy) > .1) kick(); }, kick = () => { if (!raf) raf = requestAnimationFrame(step); };
  addEventListener("pointermove", (e) => { if (e.pointerType === "touch") return; x = e.clientX; y = e.clientY; if (!shown) { shown = true; cx = x; cy = y; } el.style.opacity = fine ? 1 : 0; over = !!e.target.closest?.(k["hover-targets"]); kick(); if (k["idle-hide"]) { clearTimeout(timer); timer = setTimeout(() => { el.style.opacity = 0; }, k["idle-hide"]); } }, o);
  addEventListener("pointerdown", () => { if (k["click-pulse"]) el.style.scale = .7; }, o); addEventListener("pointerup", () => { el.style.scale = 1; }, o); document.addEventListener("pointerleave", () => { el.style.opacity = 0; }, o);
  const mo = new MutationObserver(draw); mo.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] }); style();
  return { ok: fine, el, update(n) { Object.assign(k, n); style(); }, destroy() { cancelAnimationFrame(raf); ac.abort(); mo.disconnect(); el.remove(); st.remove(); } };
}
