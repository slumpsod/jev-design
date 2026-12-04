// library/features/sticky-clip-device-stage/feature.js
// A device pinned in the middle of the window while a long page scrolls past it, so the whole site plays inside its
// screen. The section is made as tall as its phases (a held lead, open, the screen's own scroll, close, outro) plus
// one window; a sticky child holds the stage. Scroll is split into those phases, each 0..1, eased toward the raw value
// with a frame-rate-normalised lerp, and the screen's stack ([data-stack] inside [data-screen]) is moved by transform
// so a tall run of panels slides through the clipped aperture. Other modules read the phases through onProgress or
// the --open / --close custom properties. A [data-unfold-hint] button scrolls to the end of the opening.
// No library; code ours (studied: fr-foldfolio).

export const defaults = {
  "stage-height": 100, "lead-px": 300, "unfold-px": 900, "inner-px": 0, "close-px": 900, "outro-px": 400, // vh ; inner 0 = the stack's height less the screen's
  smoothing: 0.12, "frame-rate-normalise": true, "pause-offscreen": true, "offset-property": "transform", // transform | top
  "panel-fit": true, "hint-scroll-behavior": "smooth", // panels ([data-panel]) take the screen's height
};

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs }, ac = new AbortController(), on = { signal: ac.signal, passive: true }, reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const stage = root.querySelector("[data-stage]") || root.firstElementChild, screen = root.querySelector("[data-screen]"), stack = root.querySelector("[data-stack]");
  Object.assign(stage.style, { position: "sticky", top: "0", height: k["stage-height"] + "vh", overflow: "hidden" });
  const subs = new Set(); let L = {}, top = 0, raw = 0, cur = 0, raf = 0, last = 0, visible = true;
  function measure() {
    if (k["panel-fit"] && screen) root.querySelectorAll("[data-panel]").forEach((p) => (p.style.height = screen.clientHeight + "px"));
    const inner = k["inner-px"] || Math.max(0, (stack?.scrollHeight || 0) - (screen?.clientHeight || 0));
    L = { lead: k["lead-px"], open: k["unfold-px"], inner, close: k["close-px"], outro: k["outro-px"] };
    root.style.height = `calc(${k["stage-height"]}vh + ${L.lead + L.open + L.inner + L.close + L.outro}px)`;
    top = root.getBoundingClientRect().top + scrollY;
  }
  const clamp = (v) => Math.max(0, Math.min(1, v));
  function phases(x) { let s = x - L.lead; const open = clamp(s / L.open); s -= L.open; const innerPx = Math.max(0, Math.min(L.inner, s)); s -= L.inner; const close = clamp(s / L.close); s -= L.close; const outro = clamp(s / Math.max(1, L.outro));
    return { raw: x, open, innerPx, inner: L.inner ? innerPx / L.inner : 0, close, outro, lengths: L }; }
  function apply() {
    const p = phases(cur); if (stack) { if (k["offset-property"] === "top") stack.style.top = -p.innerPx + "px"; else stack.style.transform = `translate3d(0,${-p.innerPx.toFixed(1)}px,0)`; }
    root.style.setProperty("--open", p.open.toFixed(4)); root.style.setProperty("--close", p.close.toFixed(4)); subs.forEach((f) => f(p));
  }
  function frame(now) {
    raf = 0; const dt = Math.min(.05, (now - (last || now)) / 1000); last = now; raw = Math.max(0, scrollY - top);
    const a = reduced ? 1 : k["frame-rate-normalise"] ? 1 - Math.pow(1 - k.smoothing, dt * 60) : k.smoothing; cur += (raw - cur) * a; if (Math.abs(raw - cur) < .3) cur = raw;
    apply(); if (cur !== raw && visible) raf = requestAnimationFrame(frame);
  }
  const kick = () => { if (!raf) { last = 0; raf = requestAnimationFrame(frame); } };
  addEventListener("scroll", kick, on); addEventListener("resize", () => { measure(); kick(); }, on);
  let io; if (k["pause-offscreen"]) { io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) kick(); }); io.observe(root); }
  root.querySelectorAll("[data-unfold-hint]").forEach((b) => b.addEventListener("click", (e) => { e.preventDefault(); scrollTo({ top: top + L.lead + L.open, behavior: reduced ? "auto" : k["hint-scroll-behavior"] }); }, { signal: ac.signal }));
  if (stack) { stack.style.willChange = "transform"; if (k["offset-property"] === "top") stack.style.position = "relative"; }
  measure(); cur = raw = Math.max(0, scrollY - top); apply();
  if (document.fonts) document.fonts.ready.then(() => { measure(); kick(); });
  return { ok: true, onProgress(f) { subs.add(f); f(phases(cur)); return () => subs.delete(f); }, get progress() { return phases(cur); }, measure() { measure(); kick(); },
    scrollToPhase(name, at = 0) { const o = { lead: 0, open: L.lead, inner: L.lead + L.open, close: L.lead + L.open + L.inner, outro: L.lead + L.open + L.inner + L.close }[name] ?? 0; scrollTo({ top: top + o + at * (L[name] || 0), behavior: "auto" }); },
    update(n) { Object.assign(k, n); measure(); kick(); }, destroy() { ac.abort(); io?.disconnect(); cancelAnimationFrame(raf); } };
}
