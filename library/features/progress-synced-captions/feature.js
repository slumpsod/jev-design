// library/features/progress-synced-captions/feature.js
//
// Commentary that shares the turn clock: one chapter line and one short paragraph per page, arriving halfway
// through a page's own turn and clearing before that page lands, so the words read as a gloss on what is being
// turned and not as a caption under it. The band follows the reader backwards as well as forwards, because it is
// driven by the same number the model is scrubbed by - not by a scroll listener.
//
// Timing math, in the host read's units: caption i belongs to page i, appears at i + appear-point and clears at
// i + clear-point (the studied page: 0.5 and 1.25). Opacity is a triangle between those two points with `dwell`
// flat at peak, so scrubbing mid-turn fades it proportionally. Adapted in spirit from GSAP core (free standard
// GreenSock licence): only gsap.utils-style clamp/lerp helpers, no tween is needed since the value is continuous.
// Written from our own reading of library/sources/sites/whitekids.yaml (study only: none of its copy is used).
import { reducedMotion } from "../../demo-kit/kit.js";

export const defaults = {
  captions: "",                    // "heading / line | heading / line | ..." one per page
  "appear-point": 0.5,
  "clear-point": 1.25,
  overlap: false,
  dwell: 0.25,
  "peak-opacity": 1,
  "rise-offset": 0,                // px the band rides up while it fades
  "blur-out": 0,                   // px
  placement: "below-object",       // | left-of-object | right-of-object | upper-band
  "offset-from-object": 0.5,       // fraction of the object's own height
  measure: 34,                     // ch
  "heading-size": 20,              // px
  "body-size": 16,                 // px
  "colour-role": "ink",            // the page's ink, body at ink over ground
  scrim: false,
  "pointer-events": false,
  announce: true,
  "scrub-back": true,
  "reveal-only-once": false,
  "page-number-mark": false,
  "from": null,                    // the host read's handles: { progress: {value}, units: () => n }
  "progress": null,                // or a {value} object directly
};

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const stage = (root && root.nodeType === 1) ? root : document.body;
  const H = k["from"] || {};
  const P = k["progress"] || (typeof H.progress === "object" ? H.progress : null);
  const unitsOf = () => (typeof H.units === "function" ? H.units() : (typeof H.units === "number" ? H.units : 0));
  const items = String(k.captions || "").split("|").map(s => s.trim()).filter(Boolean);
  if (!items.length || !P) return { update() {}, destroy() {} };

  const band = document.createElement("div");
  band.className = "psc-band";
  band.style.setProperty("--psc-measure", k.measure + "ch");
  band.style.setProperty("--psc-heading", k["heading-size"] + "px");
  band.style.setProperty("--psc-body", k["body-size"] + "px");
  band.style.setProperty("--psc-offset", String(k["offset-from-object"]));

  const cards = items.map((raw, i) => {
    const parts = raw.split("/");
    const el = document.createElement("div");
    el.className = "psc-cap";
    const h = document.createElement("h3");
    h.className = "psc-h";
    h.textContent = (parts[0] || "").trim();
    const p = document.createElement("p");
    p.className = "psc-p";
    p.textContent = (parts.slice(1).join(" / ") || "").trim();
    el.appendChild(h); el.appendChild(p);
    if (k["page-number-mark"]) {
      const n = document.createElement("span");
      n.className = "psc-num"; n.setAttribute("aria-hidden", "true");
      n.textContent = String(i + 1).padStart(2, "0");
      el.insertBefore(n, h);
    }
    el.dataset.page = String(i);
    band.appendChild(el);
    return el;
  });
  stage.appendChild(band);

  const status = document.createElement("p");
  status.className = "psc-status";
  status.setAttribute("aria-live", k.announce ? "polite" : "off");
  status.setAttribute("aria-atomic", "true");
  band.appendChild(status);
  if (k.scrim) band.classList.add("psc-scrim");

  let shown = -1;
  function apply(op, i) {
    cards.forEach((el, j) => {
      const o = j === i ? op : 0;
      el.style.opacity = String(o);
      el.style.transform = `translateY(${-k["rise-offset"] * (1 - o)}px) translateY(${(o - 1) * k["rise-offset"]}px)`;
      if (k["blur-out"]) el.style.filter = `blur(${(1 - o) * k["blur-out"]}px)`;
      el.style.visibility = o <= 0.001 ? "hidden" : "visible";
    });
    if (i !== shown && op > 0.55) {
      shown = i;
      if (k.announce) status.textContent = (items[i] || "").replace("/", ":");
    }
  }

  const clamp01 = (v) => Math.max(0, Math.min(1, v));
  let raf = 0;
  function frame() {
    raf = requestAnimationFrame(frame);
    const p = P.value;                       // timeline units, the same number the model scrubs
    const appear = k["appear-point"], clear = k["clear-point"], dwell = k.dwell;
    let best = -1, bestOp = 0;
    for (let i = 0; i < cards.length; i++) {
      const t = p - (i + 0.5);                // caption i belongs to the page that turns on [i, i+1]
      // 0 at appear, 1 at appear + dwell, back to 0 at clear
      let o = 0;
      if (t >= appear && t <= clear) {
        const span = Math.max(0.001, (t - appear) / Math.max(0.001, clear - appear - dwell));
        const down = Math.max(0.001, (clear - t) / Math.max(0.001, clear - appear - dwell));
        o = Math.min(1, span, down);
        if (t > appear && t < clear - dwell) o = 1;
      }
      o = clamp01(o) * k["peak-opacity"];
      if (o > bestOp) { bestOp = o; best = i; }
    }
    if (k["reveal-only-once"]) {
      // once a caption has shown it stays; the last one to show wins
      if (best >= 0 && bestOp > 0) shown = best;
      apply(1, shown);
    } else apply(bestOp, best);
  }
  raf = requestAnimationFrame(frame);

  const place = document.createElement("style");
  place.textContent = `
'.psc-band { position: absolute; z-index: 3; pointer-events: ${k["pointer-events"] ? "auto" : "none"};
  width: var(--psc-measure); max-width: 62vw; margin: 0; }
.psc-cap { position: absolute; left: 0; top: 0; width: 100%; will-change: opacity, transform; }
.psc-h { margin: 0 0 .35em; font-family: var(--font-display); font-weight: 400; color: var(--jds-colour, inherit);
  font-size: var(--psc-heading); letter-spacing: -.01em; line-height: 1.1; }
.psc-p { margin: 0; font-family: var(--font-body); font-size: var(--psc-body); line-height: 1.45;
  color: color-mix(in srgb, var(--jds-colour, #fff) 72%, transparent); }
.psc-num { display: block; font-size: 12px; letter-spacing: .08em; opacity: .6; font-variant-numeric: tabular-nums; }
.psc-scrim { padding: 1rem 1.2rem; background: rgba(0,0,0,.42); backdrop-filter: blur(6px); }
.psc-status { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
${k.placement === "below-object" ? `.psc-band { left: 50%; transform: translateX(-50%); text-align: center;
  top: calc(50% + var(--ui-offset, 0px) + var(--object-height, 0px) * var(--psc-offset) * .5); }` : ""}
${k.placement === "left-of-object" ? `.psc-band { right: calc(50% + var(--object-width, 0px) * .55); top: 50%; transform: translateY(-50%); text-align: right; }` : ""}
${k.placement === "right-of-object" ? `.psc-band { left: calc(50% + var(--object-width, 0px) * .55); top: 50%; transform: translateY(-50%); }` : ""}
${k.placement === "upper-band" ? `.psc-band { left: 50%; transform: translateX(-50%); top: 12vh; text-align: center; }` : ""}
@media (max-width: 700px) { .psc-band { width: min(90vw, 30rem); max-width: min(90vw, 30rem); }
  .psc-h { font-size: 18px; } .psc-p { font-size: 14px; } }
@media (prefers-reduced-motion: reduce) { .psc-cap { filter: none !important; } }
`;
  document.head.appendChild(place);

  return {
    update(next) {
      Object.assign(k, next);
      band.style.setProperty("--psc-measure", k.measure + "ch");
      band.style.setProperty("--psc-heading", k["heading-size"] + "px");
      band.style.setProperty("--psc-body", k["body-size"] + "px");
      band.style.setProperty("--psc-offset", String(k["offset-from-object"]));
    },
    destroy() { cancelAnimationFrame(raf); band.remove(); place.remove(); },
  };
}
