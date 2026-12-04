// library/features/svg-fit-line-wordmark/feature.js
// One line of type that always spans the page: the words are measured once in the live font, an SVG viewBox is cut to
// the measured advance and one em tall, and the SVG scales to the box's width, so the line is a metre tall on a wall
// and a thumb tall on a phone, and its descenders run under the frame and are cut. Optionally it rises into place
// when it scrolls in. The words stay real text for readers and search. No library; code ours (studied: fr-justin).
import { reducedMotion } from "../../demo-kit/kit.js";

export const defaults = {
  line: "",                          // empty = the element's own text
  weight: 600, tracking: -0.02,      // em
  "viewbox-height-em": 0.86,         // the box is this many em tall; under 1 crops the descenders
  baseline: 0.82,                    // where the baseline sits in the box, in em from the top
  colour: "currentColor", "min-pixel-size": 44,
  rise: 400, "rise-time": 1.1, animate: true, // px the line rises from as it scrolls in
};

export async function mount(el, knobs = {}) {
  const k = { ...defaults, ...knobs }, text = k.line || el.textContent.trim(), ns = "http://www.w3.org/2000/svg";
  await document.fonts?.ready;
  const svg = document.createElementNS(ns, "svg"), t = document.createElementNS(ns, "text"); svg.append(t); svg.setAttribute("role", "img"); svg.setAttribute("aria-label", text);
  el.replaceChildren(svg); el.style.display = "block"; el.style.overflow = "clip"; svg.style.cssText = "display:block;width:100%;height:auto;overflow:visible";
  function build() {
    const fam = getComputedStyle(el).fontFamily, S = 200; t.textContent = text; t.setAttribute("font-family", fam); t.setAttribute("font-weight", k.weight); t.setAttribute("font-size", S); t.setAttribute("letter-spacing", k.tracking * S); t.setAttribute("fill", k.colour); t.setAttribute("x", 0); t.setAttribute("y", k.baseline * S);
    const c = document.createElement("canvas").getContext("2d"); c.font = `${k.weight} ${S}px ${fam}`; let w = c.measureText(text).width + k.tracking * S * (text.length - 1);
    try { const bb = t.getBBox(); if (bb.width) w = bb.width; } catch {}
    const lead = (() => { try { return Math.min(0, t.getBBox().x); } catch { return 0; } })();
    svg.setAttribute("viewBox", `${lead} 0 ${w} ${k["viewbox-height-em"] * S}`); svg.setAttribute("preserveAspectRatio", "xMinYMin meet"); el.style.minHeight = k["min-pixel-size"] * k["viewbox-height-em"] + "px";
  }
  build();
  let io = null; if (k.animate && !reducedMotion) { svg.style.transform = `translateY(${k.rise}px)`; svg.style.transition = `transform ${k["rise-time"]}s cubic-bezier(.12,.23,.17,.99)`; io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { svg.style.transform = "none"; io.disconnect(); } }, { rootMargin: "0px 0px -5% 0px" }); io.observe(el); }
  return { ok: true, svg, update(n) { Object.assign(k, n); build(); if (!k.animate) svg.style.transform = "none"; }, destroy() { io?.disconnect(); el.textContent = text; } };
}
