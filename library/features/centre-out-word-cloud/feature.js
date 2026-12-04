// library/features/centre-out-word-cloud/feature.js
// A short list that will not sit in a row: every word starts stacked on the dead centre of its box and a spring
// pushes them apart into a scattered cloud at mixed sizes when the box scrolls in. Places are seeded (even disc, ring
// or spiral) with a light collision pass, so the cloud is the same on every visit. The cluster can be dragged a little
// inside its box (or nudged with the arrow keys) and springs home. The words stay real text in a list.
// No library; code ours (studied: fr-mondragon).

export const defaults = {
  targets: ":scope > li", "scale-min": 0.6, "scale-max": 1.9, "radius-max": 260, "radius-y": 0.55, "radius-falloff": "even-disc", // even-disc | ring | spiral
  seed: 1, jitter: 6, reveal: "spring-out", "spring-stiffness": 180, "spring-damping": 14, stagger: 24, // spring-out | fade-in-place | none
  "collision-avoid": true, "accent-item": -1, "accent-colour": "#E51B1C", pannable: true, "pan-limit": 40, "pan-damping": 8, "keyboard-pan": true, "replay-on-enter": false,
};
function rnd(a) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs }, ac = new AbortController(), reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const items = [...root.querySelectorAll(k.targets)];
  root.style.position = root.style.position || "relative"; root.style.overflow = "hidden"; if (k.pannable) { root.style.cursor = "grab"; root.style.touchAction = "pan-y"; }
  if (k["keyboard-pan"] && k.pannable && !root.hasAttribute("tabindex")) root.tabIndex = 0;
  const inner = document.createElement("div"); inner.style.cssText = "position:absolute;inset:0"; root.append(inner); items.forEach((li) => inner.append(li));
  let targets = [], pan = { x: 0, y: 0, vx: 0, vy: 0 }, raf = 0, shown = false;
  function layout() {
    const r = rnd(k.seed), n = items.length, R = Math.min(k["radius-max"], root.clientWidth * .46), Ry = Math.min(R * k["radius-y"], root.clientHeight * .42), boxes = [];
    targets = items.map((li, i) => {
      const s = k["scale-min"] + (k["scale-max"] - k["scale-min"]) * r();
      let best = null;
      for (let t = 0; t < (k["collision-avoid"] ? 30 : 1); t++) {
        let u, a; if (k["radius-falloff"] === "ring") { u = .7 + r() * .3; a = r() * 6.283; } else if (k["radius-falloff"] === "spiral") { u = Math.sqrt((i + .5) / n); a = i * 2.39996 + r() * .3; } else { u = Math.sqrt(r()); a = r() * 6.283; }
        const x = Math.cos(a) * u * R + (r() - .5) * k.jitter, y = Math.sin(a) * u * Ry + (r() - .5) * k.jitter, w = li.offsetWidth * s / 2 + 6, h = li.offsetHeight * s / 2 + 4;
        const hit = boxes.reduce((m, b) => m + (Math.abs(b.x - x) < b.w + w && Math.abs(b.y - y) < b.h + h ? 1 : 0), 0);
        if (!best || hit < best.hit) best = { x, y, w, h, hit, s }; if (!hit) break;
      }
      boxes.push(best); return best;
    });
    items.forEach((li, i) => { li.style.color = i === k["accent-item"] ? k["accent-colour"] : ""; });
  }
  function put(p) { items.forEach((li, i) => { const t = targets[i], e = p[i]; li.style.transform = `translate(-50%,-50%) translate(${(t.x * e + pan.x).toFixed(1)}px,${(t.y * e + pan.y).toFixed(1)}px) scale(${(.2 + (t.s - .2) * Math.min(1, e)).toFixed(3)})`; li.style.opacity = Math.min(1, e * 3).toFixed(2); }); }
  items.forEach((li) => { li.style.position = "absolute"; li.style.left = "50%"; li.style.top = "50%"; li.style.whiteSpace = "nowrap"; li.style.transformOrigin = "50% 50%"; });
  layout();
  function reveal() {
    if (k.reveal === "none" || reduced) return put(items.map(() => 1));
    if (k.reveal === "fade-in-place") { put(items.map(() => 1)); items.forEach((li, i) => li.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 500, delay: i * k.stagger, fill: "backwards" })); return; }
    const st = items.map(() => ({ p: 0, v: 0 })), t0 = performance.now(); let lastT = t0;
    const step = (now) => { const dt = Math.min(.033, (now - lastT) / 1000); lastT = now; let busy = false; st.forEach((s, i) => { if (now - t0 < i * k.stagger) { busy = true; return; } const h = .002; for (let t = 0; t < dt; t += h) { s.v += (-k["spring-stiffness"] * (s.p - 1) - k["spring-damping"] * s.v) * h; s.p += s.v * h; } if (Math.abs(s.p - 1) + Math.abs(s.v) > .002) busy = true; }); put(st.map((s) => s.p)); if (busy) requestAnimationFrame(step); else put(items.map(() => 1)); };
    put(items.map(() => 0)); requestAnimationFrame(step);
  }
  const io = new IntersectionObserver(([e]) => { if (e.isIntersecting && (!shown || k["replay-on-enter"])) { shown = true; reveal(); } }, { threshold: .3 }); io.observe(root);
  put(items.map(() => 0));
  // pan with a spring home
  let drag = null;
  const home = () => { if (raf) return; const step = () => { raf = 0; if (drag) return; pan.vx += (-pan.x * 60 - pan.vx * k["pan-damping"]) / 60; pan.vy += (-pan.y * 60 - pan.vy * k["pan-damping"]) / 60; pan.x += pan.vx / 60; pan.y += pan.vy / 60; put(items.map(() => 1)); if (Math.abs(pan.x) + Math.abs(pan.y) + Math.abs(pan.vx) + Math.abs(pan.vy) > .05) raf = requestAnimationFrame(step); }; raf = requestAnimationFrame(step); };
  const clamp = (v) => Math.max(-k["pan-limit"], Math.min(k["pan-limit"], v));
  if (k.pannable) {
    root.addEventListener("pointerdown", (e) => { drag = { x: e.clientX - pan.x, y: e.clientY - pan.y }; root.style.cursor = "grabbing"; root.setPointerCapture(e.pointerId); }, { signal: ac.signal });
    root.addEventListener("pointermove", (e) => { if (!drag) return; pan.x = clamp(e.clientX - drag.x); pan.y = clamp(e.clientY - drag.y); put(items.map(() => 1)); }, { signal: ac.signal });
    const up = () => { if (!drag) return; drag = null; root.style.cursor = "grab"; home(); }; root.addEventListener("pointerup", up, { signal: ac.signal }); root.addEventListener("pointercancel", up, { signal: ac.signal });
    if (k["keyboard-pan"]) root.addEventListener("keydown", (e) => { const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (!d) return; e.preventDefault(); pan.x = clamp(pan.x + d[0] * 12); pan.y = clamp(pan.y + d[1] * 12); put(items.map(() => 1)); home(); }, { signal: ac.signal });
  }
  return { ok: true, items, replay() { shown = true; reveal(); }, update(n) { Object.assign(k, n); layout(); reveal(); }, destroy() { ac.abort(); io.disconnect(); cancelAnimationFrame(raf); } };
}
