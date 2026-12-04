// library/features/pointer-magnet-stop-motion/feature.js
// Props that are knocked by the pointer's speed as it passes (stronger when close, gone past a reach) and swing back on
// a soft spring, while on their own they twitch in stop-motion beats: held angles that jump with no tween between
// them, like an animation shot a frame at a time. No library. Code ours (studied: studioloop).
import { reducedMotion } from "../../demo-kit/kit.js";

export const defaults = {
  targets: "[data-stopmotion-prop]",
  reach: 260, force: 8, "falloff-exponent": 3, // px; push per px a frame of pointer speed; how fast it fades with distance
  "settle-in": 0.035, "settle-out": 0.8, // spring pull back home, and how much speed it keeps
  "rotation-factor": 0.15, "max-offset": 60, // deg per px of offset; px
  "stop-motion": true, "beat-duration": 1.2, // s per held pose
  "jog-angles": "6, -8, -4, 0",       // deg, the poses a prop jumps between
  "beat-offset": 0.35,                 // s each next prop is out of step with the last
};
export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs }, scope = root?.nodeType === 1 ? root : document, ac = new AbortController(); let list = [], px = -1e4, py = -1e4, pvx = 0, pvy = 0, lx = null, ly = 0, raf = 0, t = 0, last = performance.now();
  function collect() { list.forEach((p) => { p.el.style.transform = ""; }); list = [...scope.querySelectorAll(k.targets)].map((el, i) => ({ el, i, x: 0, y: 0, vx: 0, vy: 0, fx: 0, fy: 0 })); }
  addEventListener("pointermove", (e) => { if (e.pointerType === "touch") return; px = e.clientX; py = e.clientY; if (lx !== null) { pvx = px - lx; pvy = py - ly; } lx = px; ly = py; }, { signal: ac.signal });
  function tick(now) {
    raf = requestAnimationFrame(tick); const dt = Math.min(.05, (now - last) / 1000); last = now; t += dt; const ang = String(k["jog-angles"]).split(",").map(Number);
    for (const p of list) {
      const r = p.el.getBoundingClientRect(); if (r.bottom < -200 || r.top > innerHeight + 200) continue;
      const cx = r.left + r.width / 2 - p.x, cy = r.top + r.height / 2 - p.y, d = Math.hypot(px - cx, py - cy);
      if (!reducedMotion && d < k.reach) { const w = (1 - d / k.reach) ** k["falloff-exponent"]; p.fx += k.force * pvx * w * dt * 6; p.fy += k.force * pvy * w * dt * 6; }
      p.fx *= .9; p.fy *= .9; const m = k["max-offset"]; p.fx = Math.max(-m, Math.min(m, p.fx)); p.fy = Math.max(-m, Math.min(m, p.fy));
      p.vx = (p.vx + (p.fx - p.x) * k["settle-in"]) * k["settle-out"]; p.vy = (p.vy + (p.fy - p.y) * k["settle-in"]) * k["settle-out"]; p.x += p.vx; p.y += p.vy;
      const beat = k["stop-motion"] && !reducedMotion && ang.length ? ang[Math.floor((t + p.i * k["beat-offset"]) / k["beat-duration"]) % ang.length] : 0;
      p.el.style.transform = `translate(${p.x.toFixed(2)}px, ${p.y.toFixed(2)}px) rotate(${(beat + p.x * k["rotation-factor"]).toFixed(2)}deg)`;
    }
    pvx *= .8; pvy *= .8;
  }
  collect(); raf = requestAnimationFrame(tick);
  return { ok: true, get props() { return list; }, refresh: collect, update(n) { Object.assign(k, n); collect(); }, destroy() { cancelAnimationFrame(raf); ac.abort(); list.forEach((p) => { p.el.style.transform = ""; }); } };
}
