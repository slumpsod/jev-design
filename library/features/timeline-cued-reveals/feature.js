// library/features/timeline-cued-reveals/feature.js
// One clock that plays a piece of vector art and lets the page's reveals ride on it: marks on the clock switch on the
// header, the wordmark and the hero in turn, the intro plays once and the loop restarts from a later mark. The art here
// is our own: a thick ribbon tied in loops that keeps re-knotting itself. If the clock cannot run (reduced motion, a
// background tab), every cue still fires after a timeout, so nothing waits on the animation. No library. Code ours
// (studied: studioloop, whose clock was a vector animation file).
import { reducedMotion } from "../../demo-kit/kit.js";

export const defaults = {
  art: "ribbon",                       // ribbon | none
  "ribbon-colour": "#fe3d06", "ribbon-width": 110, // px at the art's own scale
  loops: 3, "loop-size": 0.62, wobble: 0.35, // how many loops, their size against the spacing, how much each breathes
  "art-scale": 1,                      // art width as a share of its box
  "cue-marks": "0.4, 0.9, 1.4",        // s on the clock at which cue 1, 2, 3 ... fire
  "cue-targets": "[data-reveal-cue]",  // each element waits with data-reveal-cue="n"; it gets .is-cued
  "intro-seconds": 2.2, "loop-seconds": 9, // the intro draws the ribbon in; the loop re-knots it forever
  "timeout-fallback": 5,               // s after which every cue fires anyway
  "pause-offscreen": true,
};
export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs }, host = root, ns = "http://www.w3.org/2000/svg", subs = new Set();
  const svg = document.createElementNS(ns, "svg"), path = document.createElementNS(ns, "path"); svg.setAttribute("aria-hidden", "true"); svg.classList.add("tcr-art"); svg.append(path); if (k.art !== "none") host.append(svg);
  svg.style.cssText = "position:absolute;left:50%;top:50%;overflow:visible;pointer-events:none"; path.setAttribute("fill", "none"); path.setAttribute("stroke-linecap", "round"); path.setAttribute("stroke-linejoin", "round");
  let t = 0, fired = 0, raf = 0, last = performance.now(), live = true, W = 1000, H = 400;
  const marks = () => String(k["cue-marks"]).split(",").map(Number).filter((x) => !isNaN(x));
  function fire(n) { host.ownerDocument.querySelectorAll(k["cue-targets"]).forEach((el) => { if (+el.dataset.revealCue === n) el.classList.add("is-cued"); }); subs.forEach((f) => f(n)); }
  function ribbon(time) { // a prolate trochoid: a line that ties itself in loops; its loop sizes breathe on the clock
    const n = k.loops, sp = W / (n + .6), pts = [], N = 180;
    for (let i = 0; i <= N; i++) { const u = i / N * (n * Math.PI * 2 + Math.PI), lobe = Math.floor(u / (Math.PI * 2)), br = 1 + k.wobble * Math.sin(time * .9 + lobe * 2.1) * .5, b = sp * k["loop-size"] * br, a = sp / (Math.PI * 2);
      pts.push([a * u - b * Math.sin(u) - W / 2 + sp * .3, -b * Math.cos(u) * (.85 + .15 * Math.sin(time * .7 + lobe)) + Math.sin(u * .5 + time * .4) * H * .06]); }
    return "M" + pts.map((p) => p[0].toFixed(1) + " " + p[1].toFixed(1)).join(" L");
  }
  function size() { const r = host.getBoundingClientRect(); W = Math.max(200, r.width * k["art-scale"]); H = r.height; svg.setAttribute("viewBox", `${-W / 2} ${-H / 2} ${W} ${H}`); svg.style.width = W + "px"; svg.style.height = H + "px"; svg.style.margin = `${-H / 2}px 0 0 ${-W / 2}px`; path.setAttribute("stroke", k["ribbon-colour"]); path.setAttribute("stroke-width", k["ribbon-width"]); }
  function draw() { if (k.art === "none") return; path.setAttribute("d", ribbon(t > k["intro-seconds"] ? t : 0)); const L = path.getTotalLength(), q = reducedMotion ? 1 : Math.min(1, t / k["intro-seconds"]), e = 1 - (1 - q) ** 3; path.style.strokeDasharray = L; path.style.strokeDashoffset = L * (1 - e); }
  function tick(now) {
    raf = requestAnimationFrame(tick); const dt = Math.min(.1, (now - last) / 1000); last = now; if (!live) return; if (!reducedMotion) t += dt;
    const m = marks(); while (fired < m.length && (t >= m[fired] || reducedMotion)) fire(++fired);
    if (t > k["intro-seconds"] + k["loop-seconds"]) t = k["intro-seconds"]; // the loop restarts from the end of the intro
    draw();
  }
  const to = setTimeout(() => { const m = marks(); while (fired < m.length) fire(++fired); }, k["timeout-fallback"] * 1000);
  const io = new IntersectionObserver(([e]) => { live = !k["pause-offscreen"] || e.isIntersecting; }, { rootMargin: "600px 0px" }); io.observe(host);
  const ro = new ResizeObserver(size); ro.observe(host); size(); draw(); raf = requestAnimationFrame(tick);
  return { ok: true, svg, get time() { return t; }, on(f) { subs.add(f); return () => subs.delete(f); }, update(n) { Object.assign(k, n); if (k.art === "none") svg.remove(); else if (!svg.isConnected) host.append(svg); size(); draw(); },
    destroy() { cancelAnimationFrame(raf); clearTimeout(to); io.disconnect(); ro.disconnect(); svg.remove(); } };
}
