// library/features/seam-tile-drift/feature.js
// Edges that walk sideways forever without a jump: one tile (a scallop, a wave, a zigzag, a drawn rule) is repeated in
// a path and the strip moves by exactly one tile width, so the loop is seamless. The same maths runs a marquee of any
// children (a quiet row of client marks): the track is doubled and moves by half its length. No library. Code ours
// (studied: studioloop).
import { reducedMotion } from "../../demo-kit/kit.js";

export const defaults = {
  mode: "seam",                       // seam | marquee
  "seam-shape": "scallop",            // scallop | wave | zigzag | rule
  "tile-width": 85, "seam-height": 135, "tile-depth": 0.5, // px, px, share of the height the shape bites
  "fill-colour": "#f7f6f0", "line-colour": "",  // the next section's ground; a line colour draws the edge as a line instead
  "line-width": 4,
  "drift-seconds": 5, direction: "left", // seconds per tile (seam) or per track (marquee); left | right
  "item-opacity": 0.38, "item-gap": 48, // marquee only
  "pause-offscreen": true,
};
export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs }, host = root; let strip = null, kids = [], io = null, anim = null;
  function path(w, h, n) {
    const d = h * k["tile-depth"]; let p = `M0 ${h} L0 ${d}`;
    for (let i = 0; i < n; i++) { const a = i * w, b = a + w;
      if (k["seam-shape"] === "scallop") p += ` Q${a + w / 2} ${-d * .9} ${b} ${d}`;
      else if (k["seam-shape"] === "wave") p += ` C${a + w * .35} ${-d * .2} ${a + w * .65} ${d * 2.2} ${b} ${d}`;
      else if (k["seam-shape"] === "zigzag") p += ` L${a + w / 2} 0 L${b} ${d}`;
      else p += ` C${a + w * .3} ${d - 2} ${a + w * .7} ${d + 2} ${b} ${d}`; }
    return p + ` L${n * w} ${h} Z`;
  }
  function build() {
    anim?.cancel(); strip?.remove(); kids.forEach((c) => c.remove()); kids = [];
    const dir = k.direction === "right" ? 1 : -1;
    if (k.mode === "marquee") {
      const items = [...host.children]; strip = document.createElement("div"); strip.className = "std-track"; strip.style.cssText = `display:flex;width:max-content;gap:${k["item-gap"]}px;padding-right:${k["item-gap"]}px;align-items:center`;
      const half = document.createElement("div"); half.style.cssText = `display:flex;gap:${k["item-gap"]}px;align-items:center`; items.forEach((c) => { c.style.opacity = k["item-opacity"]; half.append(c); });
      const twin = half.cloneNode(true); twin.setAttribute("aria-hidden", "true"); twin.querySelectorAll("a").forEach((a) => a.tabIndex = -1); strip.append(half, twin); host.style.overflow = "hidden"; host.append(strip); kids = [];
      anim = strip.animate([{ transform: `translateX(${dir < 0 ? 0 : -50}%)` }, { transform: `translateX(${dir < 0 ? -50 : 0}%)` }], { duration: k["drift-seconds"] * 1000, iterations: Infinity });
      strip._restore = () => { items.forEach((c) => { c.style.opacity = ""; host.append(c); }); };
    } else {
      const w = k["tile-width"], h = k["seam-height"], n = Math.ceil((Math.max(screen.width, innerWidth) + w * 2) / w) + 1, ns = "http://www.w3.org/2000/svg";
      strip = document.createElementNS(ns, "svg"); strip.setAttribute("viewBox", `0 0 ${n * w} ${h}`); strip.setAttribute("aria-hidden", "true"); strip.setAttribute("preserveAspectRatio", "xMinYMin slice");
      strip.style.cssText = `display:block;width:${n * w}px;height:${h}px;margin-left:${-w}px`;
      const p = document.createElementNS(ns, "path"); p.setAttribute("d", path(w, h, n));
      if (k["line-colour"]) { p.setAttribute("d", path(w, h, n).replace(/ L\d+(\.\d+)? \d+(\.\d+)? Z$/, "").replace(/^M0 \S+ L/, "M")); p.setAttribute("fill", "none"); p.setAttribute("stroke", k["line-colour"]); p.setAttribute("stroke-width", k["line-width"]); p.setAttribute("stroke-linecap", "round"); } else p.setAttribute("fill", k["fill-colour"]);
      strip.append(p); host.style.overflow = "hidden"; host.append(strip);
      anim = strip.animate([{ transform: "translateX(0)" }, { transform: `translateX(${dir * w}px)` }], { duration: k["drift-seconds"] * 1000, iterations: Infinity });
    }
    if (reducedMotion) anim.pause();
  }
  build();
  io = new IntersectionObserver(([e]) => { if (!k["pause-offscreen"] || reducedMotion) return; e.isIntersecting ? anim?.play() : anim?.pause(); }); io.observe(host);
  return { ok: true, get strip() { return strip; }, update(n) { strip?._restore?.(); Object.assign(k, n); build(); }, destroy() { io.disconnect(); anim?.cancel(); strip?._restore?.(); strip?.remove(); } };
}
