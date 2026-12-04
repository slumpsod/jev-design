// library/features/cursor-side-clip-switch/feature.js
// Two clips of one subject, and the pointer's side of the frame picks which one plays: left of centre plays the left
// clip, right plays the right one. A dead zone around the centre parks both at their first frame and keeps showing
// whichever was last active, so crossing the middle never snaps a clip back to 0 mid-motion. The switch is a short
// crossfade; with no pointer (touch, keyboard) it can alternate on a timer. No library; code ours (studied:
// motionsites, prompt-hero - a recorded loop of the effect only).
import { reducedMotion } from "../../demo-kit/kit.js";

export const defaults = {
  left: { src: "", poster: "", mirror: false }, right: { src: "", poster: "", mirror: false },
  "dead-zone": 60,                    // px either side of the centre
  "fade-ms": 220, fit: "cover",       // cover | contain
  "rewind-in-dead-zone": true,        // both clips go back to frame 0 while the pointer rests in the middle
  "idle-alternate": 4,                // s between switches when there is no pointer; 0 = never
  "track": "host",                    // host (pointer over the element) | window
  "playback-rate": 1,
};

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs }, host = root, ac = new AbortController(), subs = new Set();
  if (getComputedStyle(host).position === "static") host.style.position = "relative";
  const make = (c, side) => { const v = document.createElement("video"); Object.assign(v, { muted: true, loop: true, playsInline: true, preload: "auto", poster: c.poster || "" }); v.setAttribute("muted", ""); v.src = c.src; v.className = "csc csc-" + side; v.setAttribute("aria-hidden", "true"); host.append(v); return v; };
  const L = make(k.left, "left"), R = make(k.right, "right");
  const css = document.createElement("style"); document.head.append(css);
  const style = () => { css.textContent = `.csc{position:absolute;inset:0;width:100%;height:100%;object-fit:${k.fit};transition:opacity ${k["fade-ms"]}ms;opacity:0}.csc.on{opacity:1}.csc-left{${k.left.mirror ? "transform:scaleX(-1)" : ""}}.csc-right{${k.right.mirror ? "transform:scaleX(-1)" : ""}}`; L.playbackRate = R.playbackRate = k["playback-rate"]; };
  let side = "left", zone = true, last = 0, idle = 0;
  function set(s, dead) {
    if (dead) { if (!zone) { zone = true; if (k["rewind-in-dead-zone"]) { for (const v of [L, R]) { v.pause(); v.currentTime = 0; } } } return; }
    zone = false; if (s === side && !(s === "left" ? L : R).paused) return; side = s; const on = s === "left" ? L : R, off = s === "left" ? R : L;
    on.classList.add("on"); off.classList.remove("on"); off.pause(); if (!reducedMotion) on.play().catch(() => {}); subs.forEach((f) => f(s));
  }
  function move(e) { const r = host.getBoundingClientRect(); if (k.track === "host" && (e.clientY < r.top || e.clientY > r.bottom || e.clientX < r.left || e.clientX > r.right)) return; last = performance.now(); const cx = k.track === "host" ? r.left + r.width / 2 : innerWidth / 2, dx = e.clientX - cx; set(dx < 0 ? "left" : "right", Math.abs(dx) < k["dead-zone"]); }
  addEventListener("pointermove", (e) => { if (e.pointerType === "mouse") move(e); }, { signal: ac.signal, passive: true });
  const arm = () => { clearInterval(idle); idle = setInterval(() => { if (!k["idle-alternate"] || reducedMotion || performance.now() - last < 3000) return; set(side === "left" ? "right" : "left", false); }, Math.max(.5, k["idle-alternate"] || 4) * 1000); }; arm();
  style(); L.classList.add("on"); zone = false; if (!reducedMotion) L.play().catch(() => {});
  return { ok: true, get side() { return side; }, on(f) { subs.add(f); return () => subs.delete(f); }, show(s) { set(s, false); },
    update(n) { Object.assign(k, n); style(); if ("idle-alternate" in n) arm(); }, destroy() { ac.abort(); clearInterval(idle); L.remove(); R.remove(); css.remove(); } };
}
