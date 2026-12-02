// library/features/svg-line-draw-arrow-labels/feature.js
//
// A hairline connector draws itself between two things on the page, an arrowhead rides the tip turned
// along the line's own tangent, a handful of one-word labels rise beside it, and an optional raster
// lockup cross-fades over the vector at the end - the page pointing at its own content.
//
// Our own build of the technique described in library/sources/sites/newmix.yaml (study only - none of that
//   site's paths, copy or assets are used). The maths that matters: strokeDasharray reset to "0 L" and
//   opened to "L*p L*(1-p)"; the head placed by getTotalLength()/getPointAtLength() and rotated by
//   180*atan2(dy,dx)/PI - 90 between two samples, so it always faces along the drawn curve.
// Reads the inner scroller (window.jevChapters.scroller) when the page pages in chapters, window.scrollY
//   otherwise. No library needed.
import { reducedMotion } from "../../demo-kit/kit.js";

export const defaults = {
  "path-source": "authored-path",       // the page authors the <path data-line-path d="...">
  "endpoints-from-dom": false,          // true: build the path between two element rects
  "line-colour": "#a4a4a4",             // the muted ink, one step below body ink
  "line-weight": 1,
  "line-dash": "dashed",                // | solid
  "dash-pattern": "6 6",
  "draw-source": "scroll-scrub",        // | timeline | hover
  "draw-easing": "none",                // 1-to-1 with the scrollbar
  "draw-duration": 1.1,
  "draw-start": 0.15,
  "draw-end": 0.85,
  "head-shape": "chevron",              // | triangle | none
  "head-size": 10,
  "head-lead": 0,
  "head-steps-behind": 12,
  "head-enters-at": 0.06,
  "labels": ["coffee", "culture", "life", "journeys", "rituals"],  // three to six words of the page's own vocabulary
  "label-order-by-path": true,
  "label-stagger": 0.08,
  "label-rise": 12,
  "label-type": "11px uppercase, 0.08em tracking, muted ink",
  "final-raster-crossfade": false,
  "final-raster-file": null,
  "restart-on-reenter": true,
  "cache-length": true,
  "corner-behaviour": "hard-corner",    // | round
  "phone-path": null,                 // an authored shorter path for narrow screens
  "aria-treatment": "decorative-hidden",
};

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const host = root && root.nodeType === 1 ? root : document.body;
  let path = host.querySelector("[data-line-path]");
  if (!path) {                                     // endpoints-from-dom: build the connector between two marks
    if (!k["endpoints-from-dom"]) return { update: () => {}, destroy: () => {}, state: "no-path" };
    const svg = host.querySelector("svg") || (() => {
      const s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      s.setAttribute("class", "svg-line-draw-arrow-labels-svg"); host.appendChild(s); return s;
    })();
    path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("class", "svg-line-draw-arrow-labels-path");
    path.dataset.linePath = "";
    svg.appendChild(path);
  }
  const NS = "http://www.w3.org/2000/svg";
  path.classList.add("svg-line-draw-arrow-labels-path");
  path.style.stroke = k["line-colour"];
  path.style.strokeWidth = String(k["line-weight"]);
  path.style.fill = "none";
  if (k["line-dash"] === "solid") path.style.strokeDasharray = "none";
  const phone = window.innerWidth < 700;
  if (phone && k["phone-path"]) path.setAttribute("d", k["phone-path"]);
  if (k["aria-treatment"] === "decorative-hidden")
    path.closest("svg")?.setAttribute("aria-hidden", "true");

  let L = 0;
  const measure = () => { try { L = path.getTotalLength(); } catch (e) { L = 0; } };
  measure();
  path.style.strokeDasharray = k["line-dash"] === "dashed" ? `0 ${L || 9999}` : `${L} 0`;

  // ---- the arrowhead: a small polyline group placed and turned from the path itself
  let head = null;
  if (k["head-shape"] !== "none") {
    head = document.createElementNS(NS, "g");
    head.setAttribute("class", "svg-line-draw-arrow-labels-head");
    const s = k["head-size"];
    const d = k["head-shape"] === "triangle"
      ? `M${-s * 0.6} ${-s * 0.5}L${-s * 0.6} ${s * 0.5}L${s * 0.7} 0Z`
      : `M${-s * 0.6} ${-s * 0.55}L0 0L${-s * 0.6} ${s * 0.55}`;
    const p = document.createElementNS(NS, "path");
    p.setAttribute("d", d);
    p.setAttribute("fill", k["head-shape"] === "triangle" ? k["line-colour"] : "none");
    p.setAttribute("stroke", k["line-colour"]);
    p.setAttribute("stroke-width", "1.2");
    head.appendChild(p);
    path.closest("svg")?.appendChild(head);
    head.style.opacity = "0";
  }

  // ---- the labels, rising beside the line in the order the line reaches them
  // the labels ride along the connector in the order the line reaches them: place each one at a point on
  // the path (getPointAtLength) rather than hoping the design has positioned it
  measure();
  const labels = [];
  const words = (k["labels"] || []).slice(0, 6);
  words.forEach((word, i) => {
    const t = document.createElementNS(NS, "text");
    t.setAttribute("class", "svg-line-draw-arrow-labels-label");
    t.textContent = word;
    const f = words.length > 1 ? 0.14 + (0.66 * i) / (words.length - 1) : 0.5;
    let px0 = 0, py0 = 0;
    try { const pt = path.getPointAtLength(L * f); px0 = pt.x; py0 = pt.y; } catch (e) { px0 = 0; py0 = L * f; }
    t.setAttribute("x", String(px0 + 14));
    t.setAttribute("y", String(py0));
    path.closest("svg")?.appendChild(t);
    labels.push({ el: t, word, i });
  });

  const scroller = window.jevChapters?.scroller || null;
  let raf = 0, gone = 0;
  const tick = () => {
    raf = requestAnimationFrame(tick);
    if (!k["cache-length"] || L === 0) measure();
    // where the section sits inside the viewport, read from the inner box when there is one
    const y = scroller ? scroller.scrollTop : window.scrollY;
    const svgEl = path.closest("svg");
    const top = svgEl ? svgEl.getBoundingClientRect().top + y : 0;
    const vh = window.innerHeight;
    let p = clamp((vh * 0.9 - top) / (vh * 0.8), 0, 1);
    p = clamp((p - k["draw-start"]) / Math.max(0.001, k["draw-end"] - k["draw-start"]), 0, 1);
    if (reducedMotion) p = p >= 0.5 ? 1 : 0;
    const drawn = L * p;
    if (k["line-dash"] === "dashed")
      path.style.strokeDasharray = `${drawn} ${Math.max(0, L - drawn)}`;
    if (head && p > k["head-enters-at"]) {
      const at = clamp(p * L + k["head-lead"], 0, L);
      const pt = path.getPointAtLength(at);
      const behind = path.getPointAtLength(Math.max(0, at - Math.max(1, L / k["head-steps-behind"])));
      const ang = (Math.atan2(pt.y - behind.y, pt.x - behind.x) * 180) / Math.PI;
      head.setAttribute("transform", `translate(${pt.x} ${pt.y}) rotate(${ang - 90})`);
      head.style.opacity = clamp((p - k["head-enters-at"]) * 8, 0, 1);
    }
    labels.forEach((lb, i) => {
      const order = k["label-order-by-path"] ? i : labels.length - i;
      const q = clamp((p - 0.1 - order * k["label-stagger"]) / 0.34, 0, 1);
      lb.el.style.opacity = String(q);
      lb.el.setAttribute("transform", `translate(0 ${(1 - q) * k["label-rise"]})`);
    });
    if (k["final-raster-crossfade"] && k["final-raster-file"]) {
      const q = clamp((p - 0.82) / 0.18, 0, 1);
      raster.style.opacity = String(q);
    }
  };
  let raster = null;
  if (k["final-raster-crossfade"] && k["final-raster-file"]) {
    raster = document.createElement("img");
    raster.className = "svg-line-draw-arrow-labels-raster";
    raster.src = k["final-raster-file"];
    raster.alt = "";
    raster.style.opacity = "0";
    host.appendChild(raster);
  }
  raf = requestAnimationFrame(tick);

  const api = {
    state: "ready",
    length: () => L,
    progress: () => 0,
    update(next) {
      Object.assign(k, next);
      path.style.stroke = k["line-colour"];
      path.style.strokeWidth = String(k["line-weight"]);
      measure();
      if (phone && k["phone-path"]) path.setAttribute("d", k["phone-path"]);
    },
    destroy() {
      cancelAnimationFrame(raf);
      raster?.remove();
      labels.forEach((lb) => lb.el.remove());
      head?.remove();
      path.classList.remove("svg-line-draw-arrow-labels-path");
    },
  };
  return api;
}
