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
  "image-count-per-column": 3,
  "caption-on-hairline-only": true,
  items: [],                          // [{src, name, year}] - the page supplies these; the grid builds around them
};

const SVGNS = "http://www.w3.org/2000/svg";

function notchPath(w, h, n, corner) {   // the hairline polygon with one corner stepped
  if (corner === "none" || n <= 0) return `M0 0 H${w} V${h} H0 Z`;
  const step = corner === "bottom-right-step"
    ? `M0 0 H${w} V${h - n} H${w - n} V${h} H0 Z`
    : corner === "bottom-left-step"
      ? `M0 0 H${w} V${h} H${n} V${h - n} H0 Z`
      : `M0 ${n} H${w - n} V0 H${w} V${h} H0 Z`;
  return step;
}

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const host = (root && root.nodeType === 1) ? root : document.body;
  const grid = document.createElement("div");
  grid.className = "notched-corner-card-grid";
  if (k["rows-overflow"]) grid.dataset.overflow = "1";
  Object.assign(grid.style, {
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
      <span class="caption"><span class="name">${it.name}</span><span class="year">${it.year}</span></span></div>`;
  };
  grid.innerHTML = items.map((it, i) => cardHTML(it, i)).join("");
  host.appendChild(grid);

  const drawHairlines = () => {
    for (const card of grid.querySelectorAll(".card")) {
      const i = +card.dataset.i;
      const svg = card.querySelector("svg.hairline");
      const w = card.clientWidth, h = card.clientHeight;
      if (!w || !h) continue;
      const n = Math.min(k["notch-size"], w * 0.45, h * 0.45);
      svg.setAttribute("viewBox", `0 0 ${w} ${h}`);
      svg.replaceChildren();
      const path = document.createElementNS(SVGNS, "path");
      path.setAttribute("d", notchPath(w, h, n, k["notch-corner"]));
      path.setAttribute("fill", k["card-fill"] === "page-colour" ? "var(--ground, transparent)"
        : k["card-fill"] === "tinted-plate" ? "var(--plate, transparent)" : "none");
      path.setAttribute("stroke", isActive(i) ? "var(--active-border)" : "var(--hairline-colour)");
      path.setAttribute("stroke-width", isActive(i) ? "var(--active-width)" : "var(--hairline)");
      path.setAttribute("vector-effect", "non-scaling-stroke");
      svg.appendChild(path);
      card.style.clipPath = k["notch-corner"] === "none" ? "none" : `polygon(${
        k["notch-corner"] === "bottom-right-step"
          ? `0 0, 100% 0, 100% calc(100% - ${n}px), calc(100% - ${n}px) calc(100% - ${n}px), calc(100% - ${n}px) 100%, 0 100%`
          : k["notch-corner"] === "bottom-left-step"
            ? `0 0, 100% 0, 100% 100%, ${n}px 100%, ${n}px calc(100% - ${n}px), 0 calc(100% - ${n}px)`
            : `0 ${n}px, ${w - n}px ${n}px, ${w - n}px 0, 100% 0, 100% 100%, 0 100%`})`;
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

  if (k["active-by"] === "pointer-hover") cards.forEach(c => {
    on(c, "pointerenter", () => setActive(+c.dataset.i));
  });
  if (k["active-by"] === "keyboard-focus") cards.forEach(c => on(c, "focus", () => setActive(+c.dataset.i)));
  if (k["active-by"] === "tap" || coarsePointer) cards.forEach(c => on(c, "pointerdown", () => setActive(+c.dataset.i),
    { passive: true }));
  if (k["active-by"] === "scroll-position") {
    const { ScrollTrigger } = await import(CDN.gsapPlugin("ScrollTrigger"));
    const st = ScrollTrigger.create({ trigger: grid, onUpdate: (self) => {
      const mid = innerHeight / 2;
      let best = 0, bd = Infinity;
      cards.forEach((c) => { const r = c.getBoundingClientRect(); const d = Math.abs(r.top + r.height / 2 - mid);
        if (d < bd) { bd = d; best = +c.dataset.i; } });
      setActive(best);
    }});
    listeners.push([null, "st", st]);
  }
  if (k["hover-lift"]) cards.forEach(c => on(c, "pointerenter", () => { c.style.transform = `translateY(${-k["hover-lift"]}px)`; }));
  cards.forEach(c => on(c, "pointerleave", () => { c.style.transform = ""; }));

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
      Object.assign(grid.style, {
        "--cols": k.columns, "--gap": k.gap + "px", "--hairline": k["hairline-width"] + "px",
        "--hairline-colour": k["hairline-colour"], "--active-border": k["active-border-colour"],
        "--active-width": k["active-border-width"] + "px", "--caption-size": k["caption-size"] + "px",
        "--card-ratio": k["card-ratio"], "--notch": k["notch-size"] + "px", "--lift": k["hover-lift"] + "px",
      });
      grid.dataset.fit = k["image-fit"]; grid.dataset.fill = k["card-fill"];
      cards.forEach(c => c.classList.toggle("muted", !k["caption-year-accent"]));
      drawHairlines();
    },
    destroy() {
      ro.disconnect(); removeEventListener("resize", onResize);
      listeners.forEach(([el, type, fn, opts]) => { if (el === null) fn.kill?.(); else el.removeEventListener(type, fn, opts); });
      grid.remove();
    },
  };
}
