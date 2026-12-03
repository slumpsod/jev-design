// library/features/cursor-aimed-face-chips/feature.js
// Small faces that tip towards the pointer on a spring, and look about on their own when nobody is moving. Each one is
// a disc in CSS 3D: a plate, and the face standing in front of it. No library. Described in
// library/sources/sites/twomuch.yaml (study only); code and drawings ours.
import { reducedMotion } from "../../demo-kit/kit.js";
export const defaults = {
  "chip-count": 2, "chip-size": 20, "chip-images": [], // urls; empty = the faces drawn here
  "chip-shape": "round",                  // round | oval | square
  "chip-colour": "#ffffff", "face-colour": "#0a0a0a", "mood": "mixed", // mixed | calm | wow | grump | wink
  "face-depth": 5, "tilt-amplitude": 30, "look": 0.1, // look: how far the features slide across the face, as a share of its size
  "spring-stiffness": 500, "spring-damping": 22, "pointer-tracking": true, "reach": 0, // reach px; 0 = the whole window
  "idle-reroll": true, "idle-interval": 2000, "idle-range": 30, "hover-lift": 2, "gap": 8, "blink": true, "bevel": true,
};
const FACE = { calm: '<circle cx="34" cy="44" r="6"/><circle cx="66" cy="44" r="6"/><path d="M40 62q10 9 20 0"/>', wow: '<circle cx="33" cy="40" r="6"/><circle cx="67" cy="40" r="6"/><ellipse cx="50" cy="64" rx="7" ry="9"/>', grump: '<path d="M25 33l15 7M75 33l-15 7"/><circle cx="34" cy="47" r="6"/><circle cx="66" cy="47" r="6"/><path d="M40 67q10-8 20 0"/>', wink: '<path d="M26 45q8-8 16 0"/><circle cx="66" cy="44" r="6"/><path d="M38 60q12 12 25 0"/>' };
export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs }, host = root?.nodeType === 1 ? root : document.body, ac = new AbortController(), wrap = document.createElement("span"); wrap.className = "face-chips"; wrap.setAttribute("aria-hidden", "true"); host.append(wrap);
  let chips = [], raf = 0, last = 0, seen = true, px = 0, py = 0, moved = 0, idleAt = 0; const moods = Object.keys(FACE);
  function build() {
    wrap.replaceChildren(); wrap.style.cssText = `display:inline-flex;gap:${k.gap}px;align-items:center;vertical-align:middle`; const s = k["chip-size"], rad = k["chip-shape"] === "square" ? "18%" : "50%";
    chips = Array.from({ length: k["chip-count"] }, (_, i) => {
      const el = document.createElement("span"), img = k["chip-images"][i], w = k["chip-shape"] === "oval" ? s * 1.3 : s; el.style.cssText = `position:relative;width:${w}px;height:${s}px;transform-style:preserve-3d;flex:none;will-change:transform`;
      const bev = k.bevel ? `inset ${-s * .04}px ${-s * .07}px ${s * .16}px rgba(0,0,0,.26), inset ${s * .03}px ${s * .04}px ${s * .08}px rgba(255,255,255,.8)` : "none";
      el.innerHTML = `<i style="position:absolute;inset:0;border-radius:${rad};background:${k["chip-colour"]};box-shadow:${bev}"></i><i style="position:absolute;inset:0;border-radius:${rad};overflow:hidden;transform:translateZ(${k["face-depth"] * s / 20}px)">${img ? `<img alt="" src="${img}" style="width:100%;height:100%;object-fit:cover">` : `<svg viewBox="0 0 100 100" style="width:100%;height:100%;display:block;overflow:visible"><g fill="${k["face-colour"]}" stroke="${k["face-colour"]}" stroke-width="${s < 34 ? 7 : 4.5}" stroke-linecap="round">${FACE[k.mood === "mixed" ? moods[i % 4] : k.mood].replace(/<path /g, '<path fill="none" ')}</g></svg>`}</i>`;
      wrap.append(el); const c = { el, g: el.querySelector("g"), x: 0, y: 0, vx: 0, vy: 0, tx: 0, ty: 0, hot: false, lift: 0, blinkAt: performance.now() + 900 + i * 1700 }; el.addEventListener("pointerenter", () => { c.hot = true; kick(); }); el.addEventListener("pointerleave", () => { c.hot = false; }); return c;
    });
  }
  function step(now) {
    raf = 0; const dt = Math.min(.04, (now - last) / 1000 || .016); last = now; const idle = now - moved > 1400, A = k["tilt-amplitude"];
    if (idle && k["idle-reroll"] && now > idleAt) { idleAt = now + k["idle-interval"]; for (const c of chips) { c.tx = (Math.random() * 2 - 1) * k["idle-range"]; c.ty = (Math.random() * 2 - 1) * k["idle-range"]; } }
    for (const c of chips) {
      const r = c.el.getBoundingClientRect(), dx = px - (r.left + r.width / 2), dy = py - (r.top + r.height / 2);
      if (!idle && k["pointer-tracking"] && (!k.reach || Math.hypot(dx, dy) < k.reach)) { const a = Math.atan2(dy, dx), near = Math.min(1, Math.hypot(dx, dy) / r.width); c.tx = -Math.sin(a) * A * near; c.ty = Math.cos(a) * A * near; }
      for (let i = 0; i < 3; i++) { const h = dt / 3; c.vx += (k["spring-stiffness"] * (c.tx - c.x) - k["spring-damping"] * c.vx) * h; c.vy += (k["spring-stiffness"] * (c.ty - c.y) - k["spring-damping"] * c.vy) * h; c.x += c.vx * h; c.y += c.vy * h; }
      c.lift += ((c.hot ? k["hover-lift"] * k["chip-size"] / 20 : 0) - c.lift) * Math.min(1, dt * 12); c.el.style.transform = `perspective(${k["chip-size"] * 5}px) translateY(${-c.lift}px) rotateX(${c.x}deg) rotateY(${c.y}deg)`;
      if (c.g) { const b = k.blink && now > c.blinkAt ? (now - c.blinkAt < 130 ? .12 : (c.blinkAt = now + 1800 + Math.random() * 4200, 1)) : 1; c.g.setAttribute("transform", `translate(${c.y / 30 * k.look * 100} ${-c.x / 30 * k.look * 100 + 50 * (1 - b)}) scale(1 ${b})`); }
    }
    if (seen && !document.hidden && !reducedMotion) kick();
  }
  const kick = () => { if (!raf) { last = performance.now(); raf = requestAnimationFrame(step); } };
  addEventListener("pointermove", (e) => { px = e.clientX; py = e.clientY; moved = performance.now(); if (!reducedMotion) kick(); }, { passive: true, signal: ac.signal }); document.addEventListener("visibilitychange", kick, { signal: ac.signal });
  const io = new IntersectionObserver((e) => { seen = e[0].isIntersecting; kick(); }); io.observe(wrap); build(); kick();
  return { ok: true, el: wrap, get chips() { return chips.map((c) => c.el); }, update(n) { Object.assign(k, n); build(); kick(); }, destroy() { cancelAnimationFrame(raf); ac.abort(); io.disconnect(); wrap.remove(); } };
}
