
// library/features/crosshair-mark-field/feature.js
// Our own build of the hairline registration-mark field recorded in library/sources/sites/laxspace.yaml (study
// only - no code, copy or assets of that site are used). One SVG layer, one colour at partial alpha: the marks are
// furniture, not decoration, and they never add a hue. No third-party code, matching the YAML's empty `needs:`.
export const defaults = {
  "field-colour": null,                 // written to the page's own --field if set; the field stays the page's
  "mark-colour": "#000000",
  "mark-count": 5,                     // 0 = the layer is empty
  "mark-size": 14,                     // px, the plus arm length is half this
  "mark-stroke": 1,                    // px
  "placement": "hand-placed",          // | edge-grid | seeded-random
  "placement-units": "viewport-percent",   // | design-units | fixed-px
  "mark-glyph": "plus",               // | tick | dot | bracket | diagonal | none
  "seed": "sheet-04",                 // string; hashed for seeded-random
  "opacity": 0.5,
  "pointer-reactive": false,
  "pointer-reactive-reach": 320,      // px
  "hide-under": 650,                  // viewport width under which the layer is dropped
  "layer-order": "behind-content",    // | behind-hero-above-field | above-field-only
};

// the hand-placed default: marks that sit where a printed sheet's registration crosses would fall
const HAND = [[8, 14], [26, 8], [50, 92], [72, 12], [92, 26], [14, 68], [63, 7], [86, 74], [38, 22], [8, 92],
              [46, 55], [94, 55], [30, 46], [68, 34], [57, 78], [20, 32], [80, 46], [11, 44], [35, 78], [62, 20],
              [88, 10], [44, 12], [74, 88], [52, 34]];

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const host = (root && root.nodeType === 1) ? root : document.body;
  let svg = null, marks = [], raf = 0, move = null, ro = null;
  const box = document.createElement("div");
  box.className = "crosshair-mark-field";
  const rebuild = () => {
    if (svg) svg.remove();
    if (innerWidth < k["hide-under"] || k["mark-count"] <= 0 || k["mark-glyph"] === "none") { box.textContent = ""; return; }
    const n = Math.max(0, Math.min(HAND.length * 3, Math.round(k["mark-count"])));
    const w = Math.max(1, box.clientWidth || innerWidth), h = Math.max(1, box.clientHeight || innerHeight);
    const pts = place(n);
    svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    // the viewBox is the layer in pixels, so mark-size and mark-stroke mean px on any screen: a stretched
    // 0-100 viewBox would scale a 1 px rule into a band
    svg.setAttribute("viewBox", `0 0 ${w} ${h}`);
    svg.setAttribute("aria-hidden", "true");
    const s = k["mark-size"];
    marks = pts.map(([x, y], i) => {
      const g = document.createElementNS("http://www.w3.org/2000/svg", "g");
      g.setAttribute("class", "mark" + (k["mark-glyph"] === "dot" ? " mark--dot" : ""));
      g.setAttribute("transform", `translate(${x / 100 * w} ${y / 100 * h})`);
      g.appendChild(glyph(k["mark-glyph"], s));
      return { g, x: x / 100 * w, y: y / 100 * h };
    });
    marks.forEach(m => svg.appendChild(m.g));
    box.appendChild(svg);
  };
  function glyph(kind, s) {
    const p = document.createElementNS("http://www.w3.org/2000/svg", "path");
    const h = s / 2;
    p.setAttribute("stroke-width", k["mark-stroke"]);
    if (kind === "plus") p.setAttribute("d", `M${-h} 0 H${h} M0 ${-h} V${h}`);
    else if (kind === "tick") p.setAttribute("d", `M0 ${-h} V${h}`);
    else if (kind === "diagonal") p.setAttribute("d", `M${-h} ${h} L${h} ${-h}`);
    else if (kind === "bracket") p.setAttribute("d", `M${-h} ${-h} h${h} M${-h} ${-h} v${h}`);
    else if (kind === "dot") { const c = document.createElementNS("http://www.w3.org/2000/svg", "circle");
      c.setAttribute("r", h * .5); return c; }
    else p.setAttribute("d", "");
    return p;
  }
  function place(n) {
    if (k["placement"] === "edge-grid") {
      const out = [], cols = Math.max(2, Math.ceil(Math.sqrt(n * (box.clientWidth / box.height || 1.6))));
      const rows = Math.ceil(n / cols);
      for (let i = 0; i < n; i++) out.push([(i % cols + .5) / cols * 100, (Math.floor(i / cols) + .5) / rows * 100]);
      return out;
    }
    if (k["placement"] === "seeded-random") {
      let h = 0; for (const c of String(k["seed"])) h = (h * 131 + c.charCodeAt(0)) % 1e6;
      const r = () => (h = (h * 9301 + 49297) % 233280) / 233280;
      return Array.from({ length: n }, () => [4 + r() * 92, 4 + r() * 92]);
    }
    return HAND.slice(0, n);                     // hand-placed
  }
  const apply = () => {
    box.style.setProperty("--mark", k["mark-colour"]);
    box.style.setProperty("--mark-opacity", k["opacity"]);
    box.style.strokeWidth = k["mark-stroke"] + "px";
    box.classList.toggle("behind-hero", k["layer-order"] === "behind-hero-above-field");
    box.classList.toggle("above", k["layer-order"] === "above-field-only");
  };
  const listen = [];
  function reactive() {
    if (!k["pointer-reactive"]) return;
    move = (e) => {
      const r = box.getBoundingClientRect(), reach = k["pointer-reactive-reach"];
      marks.forEach((m) => {
        const px = r.left + m.x, py = r.top + m.y;
        const d = Math.hypot(e.clientX - px, e.clientY - py);
        const near = Math.max(0, 1 - d / Math.max(1, reach));
        m.g.setAttribute("transform", `translate(${m.x} ${m.y}) scale(${1 + near * .6}) rotate(${near * 45})`);
        m.g.style.opacity = String(Math.min(1, 0.6 + near * 0.6));
      });
    };
    window.addEventListener("pointermove", move);
    listen.push(() => window.removeEventListener("pointermove", move));
  }
  const ro2 = new ResizeObserver(() => rebuild());
  function start() {
    box.className = "crosshair-mark-field";
    if (k["layer-order"] === "behind-content") box.classList.add("behind-content");
    apply(); rebuild(); reactive();
    ro2.observe(box || host);
    host.appendChild(box);
  }
  start();
  return {
    update(next) { Object.assign(k, next); apply(); rebuild(); },
    state() { return { marks: marks.length, hidden: innerWidth < k["hide-under"] }; },
    destroy() { listen.forEach(f => f()); ro2.disconnect(); box.remove(); },
  };
}
