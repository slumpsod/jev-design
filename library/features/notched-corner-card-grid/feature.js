// library/features/notched-corner-card-grid/feature.js
// Our own hairline archive grid: the scroll-driven grid wiring follows codrops/ScrollAnimationsGrid and codrops/
// ElasticGridScroll (MIT, (c) Codrops); the notch geometry (an SVG hairline plus a matching clip-path on the plate)
// and the single accent-bordered card are ours. No imagery or copy from any studied site is used.
import { CDN, reducedMotion, coarsePointer } from "../../demo-kit/kit.js";

export const defaults = {
  columns: 4,
  "rows-overflow": true,              // the grid deliberately runs off the section's top and bottom edges
  "card-ratio": 1.25,                 // width:height of a card
  gap: 12,
  "hairline-colour": "#4a4a4c",
  "hairline-width": 1,
  "notch-size": 46,
  "notch-corner": "bottom-right-step",// | bottom-left-step | top-right-step | none
  "caption-name": "Fixture",          // the name half of the caption (the page supplies the year per card)
  "caption-year-accent": true,
  "caption-size": 11,
  "active-by": "pointer-hover",       // | keyboard-focus | scroll-position | tap
  "active-border-colour": "#d2ff00",
  "active-border-width": 1.5,
  "card-fill": "page-colour",         // | transparent | tinted-plate
  "image-fit": "cover",               // | contain-padded | duotone
  "hover-lift": 0,
  "column-shift": 0,                  // percent of a card every second column is set down by
  "image-count-per-column": 3,
  "caption-on-hairline-only": true,
  items: [],                          // [{src, name, year}] - the page supplies these; the grid builds around them
};

const SVGNS = "http://www.w3.org/2000/svg";

// the hairline outline with one corner stepped: the step is a strip `n` tall and `sw` wide where the caption
// lives, entered by a 45-degree ramp, every corner softened by radius r (a quadratic bend at each turn)
function notchPath(w, h, n, corner, sw = n, r = 6) {
  const q = (x, y, x2, y2) => `Q${x} ${y} ${x2} ${y2}`;
  if (corner === "none" || n <= 0)
    return `M${r} 0 H${w - r} ${q(w, 0, w, r)} V${h - r} ${q(w, h, w - r, h)} H${r} ${q(0, h, 0, h - r)} V${r} ${q(0, 0, r, 0)} Z`;
  const c = Math.min(r, n / 3);
  if (corner === "bottom-right-step") {
    const x0 = w - sw, x1 = x0 - n;                    // ramp from (x1, h) up to (x0, h - n)
    return `M${c} 0 H${w - c} ${q(w, 0, w, c)} V${h - n - c} ${q(w, h - n, w - c, h - n)} H${x0 + c}`
      + ` ${q(x0, h - n, x0 - c * .7, h - n + c * .7)} L${x1 + c * .7} ${h - c * .7} ${q(x1, h, x1 - c, h)}`
      + ` H${c} ${q(0, h, 0, h - c)} V${c} ${q(0, 0, c, 0)} Z`;
  }
  if (corner === "bottom-left-step") {
    const x0 = sw, x1 = x0 + n;
    return `M${c} 0 H${w - c} ${q(w, 0, w, c)} V${h - c} ${q(w, h, w - c, h)} H${x1 + c}`
      + ` ${q(x1, h, x1 - c * .7, h - c * .7)} L${x0 + c * .7} ${h - n + c * .7} ${q(x0, h - n, x0 - c, h - n)}`
      + ` H${c} ${q(0, h - n, 0, h - n - c)} V${c} ${q(0, 0, c, 0)} Z`;
  }
  const x0 = w - sw, x1 = x0 - n;                      // top-right: ramp from (x1, 0) down to (x0, n)
  return `M${c} 0 H${x1 - c} ${q(x1, 0, x1 + c * .7, c * .7)} L${x0 - c * .7} ${n - c * .7} ${q(x0, n, x0 + c, n)}`
    + ` H${w - c} ${q(w, n, w, n + c)} V${h - c} ${q(w, h, w - c, h)} H${c} ${q(0, h, 0, h - c)} V${c} ${q(0, 0, c, 0)} Z`;
}

// custom properties must go through setProperty: Object.assign on a style object drops them silently
const cornerOf = (k) => k["caption-on-hairline-only"] ? k["notch-corner"] : "none";
const setVars = (el, vars) => { for (const [n, v] of Object.entries(vars)) el.style.setProperty(n, String(v)); };

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const host = (root && root.nodeType === 1) ? root : document.body;
  const grid = document.createElement("div");
  grid.className = "notched-corner-card-grid";
  if (k["rows-overflow"]) grid.dataset.overflow = "1";
  grid.dataset.fit = k["image-fit"]; grid.dataset.fill = k["card-fill"]; grid.dataset.corner = cornerOf(k);
  grid.classList.toggle("muted", !k["caption-year-accent"]);
  setVars(grid, {
    "--cols": k.columns, "--gap": k.gap + "px", "--hairline": k["hairline-width"] + "px",
    "--hairline-colour": k["hairline-colour"], "--active-border": k["active-border-colour"],
    "--active-width": k["active-border-width"] + "px", "--caption-size": k["caption-size"] + "px",
    "--card-ratio": k["card-ratio"], "--notch": k["notch-size"] + "px", "--lift": k["hover-lift"] + "px",
  });

  const items = k.items.length ? k.items
    : Array.from({ length: k.columns * k["image-count-per-column"] }, (_, i) => ({ name: k["caption-name"], year: 2020 + (i % 5) }));
  let active = -1, cards = [];

  const cardHTML = (it, i) => {
    const img = it.src ? `<img src="${it.src}" alt="${it.name} ${it.year}" loading="lazy" decoding="async">` : "";
    return `<div class="card" data-i="${i}" tabindex="0">${img}
      <svg class="hairline" preserveAspectRatio="none" aria-hidden="true"></svg>
      <span class="caption"><span class="name">${it.name || k["caption-name"]}</span><span class="year">${it.year}</span></span></div>`;
  };
  grid.innerHTML = items.map((it, i) => cardHTML(it, i)).join("");
  host.appendChild(grid);
  const shift = () => { const c = innerWidth <= 700 ? 2 : k.columns; grid.querySelectorAll(".card").forEach((el, i) => { el.style.translate = i % c % 2 && k["column-shift"] ? `0 ${k["column-shift"]}%` : ""; }); };
  shift(); addEventListener("resize", shift);

  const drawHairlines = () => {
    for (const card of grid.querySelectorAll(".card")) {
      const i = +card.dataset.i;
      const svg = card.querySelector("svg.hairline");
      const w = card.clientWidth, h = card.clientHeight;
      if (!w || !h) continue;
      const n = Math.min(k["notch-size"], w * 0.45, h * 0.45);
      // the strip the caption sits in: as wide as the caption needs, at least a third of the card
      const cap = card.querySelector(".caption");
      const sw = Math.min(w * 0.78, Math.max(w * 0.34, (cap ? cap.offsetWidth : 0) + 22));
      const nh = Math.min(n, h * 0.3);
      const swFit = Math.min(sw, w - nh - 14);       // the ramp must land inside the card, past the corner's bend
      svg.setAttribute("viewBox", `-1 -1 ${w + 2} ${h + 2}`);
      svg.replaceChildren();
      const path = document.createElementNS(SVGNS, "path");
      path.setAttribute("d", notchPath(w, h, nh, cornerOf(k), swFit));
      // presentation attributes cannot read CSS variables, so the paint goes on as style
      path.style.fill = k["card-fill"] === "page-colour" ? "var(--ground, transparent)"
        : k["card-fill"] === "tinted-plate" ? "var(--plate, transparent)" : "none";
      path.style.stroke = isActive(i) ? "var(--active-border)" : "var(--hairline-colour)";
      path.style.strokeWidth = isActive(i) ? "var(--active-width)" : "var(--hairline)";
      path.setAttribute("vector-effect", "non-scaling-stroke");
      svg.appendChild(path);
      card.style.setProperty("--notch-h", nh + "px");
      card.style.setProperty("--notch-w", swFit + "px");
      card.style.clipPath = "none";            // the outline is the shape now; the caption sits in the step
    }
  };
  const isActive = (i) => i === active;
  drawHairlines();

  const setActive = (i) => {
    if (active === i) return;
    for (const c of cards) c.classList.toggle("active", +c.dataset.i === i);
    active = i; drawHairlines();
  };
  cards = [...grid.querySelectorAll(".card")];
  const listeners = [];
  const on = (el, type, fn, opts) => { el.addEventListener(type, fn, opts); listeners.push([el, type, fn, opts]); };

  let wired = [];
  const wire = async () => {
    wired.forEach(([el, type, fn, opts]) => { if (el === null) fn.kill?.(); else el.removeEventListener(type, fn, opts); });
    wired = []; listeners.length = 0;
    if (k["active-by"] === "pointer-hover") cards.forEach(c => {
      on(c, "pointerenter", () => setActive(+c.dataset.i));
    });
    if (k["active-by"] === "keyboard-focus") cards.forEach(c => on(c, "focus", () => setActive(+c.dataset.i)));
    if (k["active-by"] === "tap" || coarsePointer) cards.forEach(c => on(c, "pointerdown", () => setActive(+c.dataset.i),
      { passive: true }));
    if (k["active-by"] === "scroll-position") {
      const G = await import(CDN.gsap), gsap = G.gsap || G.default;
      const _st = await import(CDN.gsapPlugin("ScrollTrigger")), ScrollTrigger = _st.ScrollTrigger || _st.default;
      gsap.registerPlugin(ScrollTrigger);
      const st = ScrollTrigger.create({ trigger: grid, onUpdate: (self) => {
        const mid = innerHeight / 2;
        let best = 0, bd = Infinity;
        cards.forEach((c) => { const r = c.getBoundingClientRect(); const d = Math.abs(r.top + r.height / 2 - mid);
          if (d < bd) { bd = d; best = +c.dataset.i; } });
        setActive(best);
      }});
      listeners.push([null, "st", st]);
    }
    cards.forEach(c => on(c, "pointerenter", () => { if (k["hover-lift"]) c.style.transform = `translateY(${-k["hover-lift"]}px)`; }));
    cards.forEach(c => on(c, "pointerleave", () => { c.style.transform = ""; }));
    wired = listeners.slice();
  };
  await wire();

  const ro = new ResizeObserver(() => drawHairlines());
  ro.observe(grid);
  const onResize = () => drawHairlines();
  addEventListener("resize", onResize);
  if (!reducedMotion) { /* hairlines are static; nothing to animate here beyond the lift above */ }

  return {
    grid, cards,
    setActive,
    update(next) {
      Object.assign(k, next);
      setVars(grid, {
        "--cols": k.columns, "--gap": k.gap + "px", "--hairline": k["hairline-width"] + "px",
        "--hairline-colour": k["hairline-colour"], "--active-border": k["active-border-colour"],
        "--active-width": k["active-border-width"] + "px", "--caption-size": k["caption-size"] + "px",
        "--card-ratio": k["card-ratio"], "--notch": k["notch-size"] + "px", "--lift": k["hover-lift"] + "px",
      });
      grid.dataset.fit = k["image-fit"]; grid.dataset.fill = k["card-fill"]; grid.dataset.corner = cornerOf(k);
      grid.dataset.overflow = k["rows-overflow"] ? "1" : "";
      grid.classList.toggle("muted", !k["caption-year-accent"]);
      if ("caption-name" in next) grid.querySelectorAll(".card").forEach((c) => {
        const it = items[+c.dataset.i]; c.querySelector(".name").textContent = it.name || k["caption-name"]; });
      if ("active-by" in next) { setActive(-1); wire(); }
      drawHairlines();
    },
    destroy() {
      ro.disconnect(); removeEventListener("resize", onResize); removeEventListener("resize", shift);
      wired.forEach(([el, type, fn, opts]) => { if (el === null) fn.kill?.(); else el.removeEventListener(type, fn, opts); });
      grid.remove();
    },
  };
}
