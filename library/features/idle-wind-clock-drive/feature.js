// library/features/idle-wind-clock-drive/feature.js
// A clock that winds a carousel while nobody touches it. Progress accrues from visible seconds at a fixed item rate,
// eased so each item arrives with a notch (it moves, then rests) rather than a constant crawl; the wheel and a drag add
// on top of the same accumulator, chased with a damping constant so input never jumps. It pauses off screen and in a
// hidden tab, and under reduced motion it jumps straight to its intro value. It drives anything through onValue(v)
// (and a "wind:tick" event when the whole number changes). No library; code ours (studied: fr-theonolan).

export const defaults = {
  "wind-rate": 0.25, speed: 1, "dt-cap-ms": 50, "damping-k": 2.5, "scroll-feed-per-px": 0.006, "drag-feed-per-px": 0.012,
  "feed-source": "wheel", "pause-when-offscreen": true, "pause-when-tab-hidden": true, "root-margin": "0px", "intro-hold": 2.6, // wheel | drag | both | none
  "notch-easing": "push", "wrap-mode": "wrap", "item-count": 0, "tick-event": true, // push | smooth | linear ; wrap | clamp
};
const NOTCH = { linear: (t) => t, smooth: (t) => t * t * (3 - 2 * t), push: (t) => { const u = Math.min(1, t * 1.6); return 1 - (1 - u) ** 3; } };

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs }, ac = new AbortController(), on = { signal: ac.signal, passive: true }, reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const subs = new Set(); let clock = 0, target = 0, fed = 0, raf = 0, last = 0, visible = true, lastInt = null, vel = 0, value = 0, drag = null;
  const wrap = (v) => { const n = k["item-count"]; if (!n) return v; return k["wrap-mode"] === "clamp" ? Math.max(0, Math.min(n - 1, v)) : ((v % n) + n) % n; };
  function emit() {
    const whole = Math.floor(clock * k["wind-rate"] * k.speed), part = clock * k["wind-rate"] * k.speed - whole, wound = whole + NOTCH[k["notch-easing"]](part);
    const v = (reduced ? k["intro-hold"] : wound) + fed; vel = v - value; value = v; const w = wrap(v);
    subs.forEach((f) => f(v, w, vel));
    const i = Math.round(w); if (k["tick-event"] && i !== lastInt) { lastInt = i; root.dispatchEvent(new CustomEvent("wind:tick", { detail: { index: i, value: v } })); }
  }
  function frame(now) {
    raf = 0; const dt = Math.min(k["dt-cap-ms"] / 1000, (now - (last || now)) / 1000); last = now;
    const live = visible && !(k["pause-when-tab-hidden"] && document.hidden);
    if (live && !reduced) clock += dt;
    fed += (target - fed) * (1 - Math.exp(-dt * k["damping-k"])); emit();
    if (live && !reduced) raf = requestAnimationFrame(frame);
  }
  const kick = () => { if (!raf) { last = 0; raf = requestAnimationFrame(frame); } };
  const feeds = (s) => k["feed-source"] === s || k["feed-source"] === "both";
  root.addEventListener("wheel", (e) => { if (!feeds("wheel")) return; target += (e.deltaY + e.deltaX) * k["scroll-feed-per-px"]; kick(); }, on);
  root.addEventListener("pointerdown", (e) => { if (feeds("drag")) drag = { y: e.clientY }; }, on);
  addEventListener("pointermove", (e) => { if (!drag) return; target += (drag.y - e.clientY) * k["drag-feed-per-px"]; drag.y = e.clientY; kick(); }, on);
  addEventListener("pointerup", () => (drag = null), on);
  document.addEventListener("visibilitychange", kick, on);
  let io; if (k["pause-when-offscreen"]) { io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; kick(); }, { rootMargin: k["root-margin"] }); io.observe(root); }
  kick(); emit();
  return { ok: true, onValue(f) { subs.add(f); f(value, wrap(value), vel); return () => subs.delete(f); }, nudge(d = 1) { target += d; kick(); },
    get index() { return value; }, get wrappedIndex() { return wrap(value); }, get velocity() { return vel; },
    update(n) { Object.assign(k, n); kick(); }, destroy() { ac.abort(); io?.disconnect(); cancelAnimationFrame(raf); subs.clear(); } };
}
