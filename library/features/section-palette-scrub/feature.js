// library/features/section-palette-scrub/feature.js
// Our own wiring of the "one ground recolours itself per section" idea read in library/sources/sites/landonorris.yaml
// (study only - no code, copy or assets of that site are used). GSAP + ScrollTrigger from the kit's pinned CDN
// (GreenSock standard no-charge licence).
import { CDN, reducedMotion } from "../../demo-kit/kit.js";

export const defaults = {
  palettes: [],                      // ordered [{name, ground, line, outline, ink}] - the page's colour story
  "boundary-anchors": 'start "top top+=45vh" end "top+=65vh top"',
  "scrub-bool": true,                // true: the handoff is scrubbed with the scrollbar; false: fires on enter
  "tween-duration": 0.8,
  "tween-easing": "power1.inOut",    // | linear | power2.out | expo.out
  "filter-colour": "#8a9a5b",        // the colour the field passes through mid-handoff
  "filter-mix": 0.5,
  "desaturate-amount": 0.35,
  "blend-mode": "hard-light",        // | normal | overlay | screen
  "drive-dom-css": true,             // mirror the same values into --ground/--line/--outline/--ink
  "contrast-guard": true,
  "hard-cut": false,                 // a step change instead of a tween
  "reverse-on-up-scroll": true,
  "section-labels": [],
  scope: "both",                    // | shader-uniforms | css-vars
};

const hexToRgb = (h) => { const n = parseInt(String(h).replace("#", ""), 16);
  return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; };
const toHex = (c) => "#" + c.map(v => Math.round(Math.max(0, Math.min(1, v)) * 255)
  .toString(16).padStart(2, "0")).join("");
const mixC = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const lum = (c) => 0.212 * c[0] + 0.715 * c[1] + 0.072 * c[2];
const desat = (c, a) => { const l = lum(c); return c.map((v, i) => v + (l - v) * a); };
const hardLight = (x, y) => (y < 0.5 ? 2 * x * y : 1 - 2 * (1 - x) * (1 - y));
const blend = (a, b, mode, amt) => {                 // a = base colour, b = the filter colour
  if (mode === "normal") return mixC(a, b, amt);
  if (mode === "screen") return a.map((v, i) => 1 - (1 - v) * (1 - b[i]) * (1 - amt * 0.5));
  if (mode === "overlay") return a.map((v, i) => (v < 0.5 ? 2 * v * b[i] : 1 - 2 * (1 - v) * (1 - b[i])));
  return a.map((v, i) => mixC([v], [hardLight(v, b[i])], amt)[0]);
};

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const _g = await import(CDN.gsap); const gsap = _g.gsap || _g.default;
  const _st = await import(CDN.gsapPlugin("ScrollTrigger"));
  const ScrollTrigger = _st.ScrollTrigger || _st.default; gsap.registerPlugin(ScrollTrigger);
  const field = window.topographicContourField || null;      // the last-mounted contour field
  const palettes = k.palettes.length ? k.palettes : [
    { ground: "#f4f4ed", line: "#c9c9b6", outline: "#cbcbb9", ink: "#111112" },
    { ground: "#282c20", line: "#363b25", outline: "#474d38", ink: "#f4f4ed" },
  ];
  const boundaries = [...(root?.querySelectorAll?.("[data-palette-boundary]") || [])];
  const anchors = /start\s+"([^"]+)"\s+end\s+"([^"]+)"/.exec(k["boundary-anchors"]) || [];
  const START = anchors[1] || "top top+=45vh", END = anchors[2] || "top+=65vh top";
  const host = document.documentElement;
  const triggers = [];
  let current = 0;

  const apply = (from, to, p, excursion) => {
    const fc = hexToRgb(k["filter-colour"]);
    const t = Math.max(0, Math.min(1, p));
    const e = (excursion > 0 ? Math.sin(t * Math.PI) : 0);      // the filter colour sits mid-handoff only
    const out = {};
    for (const role of ["ground", "line", "outline", "ink"]) {
      const a = hexToRgb(from[role] || "#000000"), b = hexToRgb(to[role] || "#000000");
      let c = mixC(a, b, t);
      if (k["filter-mix"] > 0 && e > 0.001) {
        c = blend(c, fc, k["blend-mode"], k["filter-mix"] * e);
        c = desat(c, k["desaturate-amount"] * e);
      }
      out[role] = toHex(c);
    }
    if (k["contrast-guard"] && Math.abs(lum(hexToRgb(out.ink)) - lum(hexToRgb(out.ground))) < 0.28)
      out.ink = lum(hexToRgb(out.ink)) > 0.5 ? "#ffffff" : "#101012";
    if (field && k.scope !== "css-vars") field.setPalette({ ground: out.ground, line: out.line, outline: out.outline });
    if (k["drive-dom-css"] && k.scope !== "shader-uniforms")
      for (const [role, v] of Object.entries(out)) host.style.setProperty("--" + role, v);
    handle.current = out; handle.p = t; handle.index = current;
  };

  const handle = {
    current: palettes[0], p: 0, index: 0,
    goTo(nameOrIndex) {
      const list = k["section-labels"];
      const i = typeof nameOrIndex === "number" ? nameOrIndex
        : list.indexOf(nameOrIndex) >= 0 ? list.indexOf(nameOrIndex) : 0;
      const pal = palettes[Math.min(i, palettes.length - 1)];
      current = i; apply(pal, pal, 1, 0);
    },
    update(next) { Object.assign(k, next); },
    destroy() { triggers.forEach(t => t?.kill?.()); },
  };

  // Boundaries are read as a chain: the page's state is the highest boundary that has any progress. A boundary
  // that has not begun never writes a colour, so a page opens in palette 0 however many handoffs it has below.
  const prog = boundaries.map(() => 0);
  const commit = () => {
    let j = -1;
    for (let i = 0; i < prog.length; i++) if (prog[i] > 0) j = i;
    current = Math.max(0, j + 1 > 0 ? (j >= 0 && prog[j] > 0.5 ? j + 1 : j) : 0);
    for (let i = prog.length - 1; i > (j < 0 ? -1 : j); i--) prog[i] = 0;
    const from = palettes[Math.max(0, j + 1 > 0 ? j : 0)] || palettes[0];
    const to = palettes[Math.min(Math.max(0, j + 1), palettes.length - 1)] || palettes[0];
    const p = j < 0 ? 1 : Math.max(0, Math.min(1, prog[j]));
    apply(j < 0 ? palettes[0] : from, to, p, j < 0 ? 0 : 1);
  };

  apply(palettes[0], palettes[0], 1, 0);          // the page opens in palette 0

  for (let i = 0; i < Math.max(1, boundaries.length); i++) {
    const from = palettes[i], to = palettes[Math.min(i + 1, palettes.length - 1)];
    const el = boundaries[i] || null;
    if (reducedMotion || k["hard-cut"]) {         // no tween: the palette simply changes at the boundary
      const st = ScrollTrigger.create({
        trigger: el, start: "top bottom", end: "top top",
        onEnter: () => { prog[i] = 1; commit(); },
        onEnterBack: () => { prog[i] = 0.001; commit(); },
      });
      triggers.push(st);
      continue;
    }
    const obj = { p: 0 };
    const tw = gsap.fromTo(obj, { p: 0 }, {
      p: 1, ease: k["tween-easing"], duration: k["tween-duration"],
      scrollTrigger: { trigger: el, start: START, end: END,
        scrub: k["scrub-bool"] ? 1.2 : false,
        toggleActions: k["scrub-bool"] ? undefined : "play none reverse none" },
      onUpdate: () => {
        prog[i] = Math.max(0, Math.min(1, obj.p));
        commit();
      },
    });
    triggers.push(tw.scrollTrigger);
  }
  handle.commit = commit;
  return handle;
}
