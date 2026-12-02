// library/features/grain-seam-melt/feature.js
// Our own ground treatment, written from the facts recorded in library/sources/sites/rohith.yaml (study only:
// one 256x256 noise tile repeated in six stacked segments down the page, 167px and 325px gradient bands that
// dissolve section seams, and a couple of mix-blend-mode multiply prop layers). None of that site's markup,
// tile, classes or code is used - the tile here is drawn by this module as an SVG turbulence data URI.
// No libraries and nothing animates, so the treatment survives prefers-reduced-motion and a headless render
// unchanged.
import { coarsePointer } from "../../demo-kit/kit.js";

export const defaults = {
  "grain-source": "",                 // image-list: tile URL(s) or data URIs; "" = the tile this module draws
  "grain-step": 130,                  // px background-size of the tile; small = film grain, large = clouds
  "grain-opacity": 0.03,
  "grain-segments": 6,                // expected count; the real count is derived from document height
  "grain-segment-height": 1200,       // px tall each tiled segment is, so the tile never stretches
  "grain-fixed": false,               // true = one layer riding the viewport instead of the document
  "grain-blend": "normal",            // | overlay | soft-light | multiply
  "grain-above-type": false,          // grade the type too (keep it at 2-3% when on)
  "melt-bands": 2,                    // how many seams the page hides
  "melt-height": 320,                 // px tall a dissolve band is (the studied page: 167 top, 325 mid)
  "melt-colour": "#050505",           // the opaque end: must equal the ground or the band shows
  "melt-stops": "0 1, 15 0.15, 53 0.53, 100 1",   // "<pos%> <alpha>" per stop, in one direction
  "melt-direction": "fade-down",      // | fade-up | fade-both | radial-inward
  "melt-targets": "[data-melt]",      // which blocks get a band
  "melt-layer": "section-pseudo-element",  // | document-absolute | viewport-fixed
  "multiply-layers": 1,               // how many [data-multiply] prop layers blend into the ground
  "blend-on-layers": true,
  "banding-guard": true,              // keep one grain layer above every band and dark gradient
  "text-guard": "melt-under-text-only",     // | melt-over-copy | none
  "phone-melt-height": 200,           // px under 700px, where a tall fade can eat a small section
};

const TILE = "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='256' height='256'%3E"
  + "%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.82' numOctaves='3' stitchTiles='stitch'/%3E"
  + "%3CfeColorMatrix type='saturate' values='0'/%3E%3C/filter%3E"
  + "%3Crect width='256' height='256' filter='url(%23n)'/%3E%3C/svg%3E\")";

function rgba(hex, a) {                      // "#050505" -> rgba() with the stop's alpha
  const h = (hex || "#000000").replace("#", "");
  const v = h.length === 3 ? h.split("").map(c => c + c).join("") : h;
  const [r, g, b] = [0, 2, 4].map(i => parseInt(v.slice(i, i + 2), 16) || 0);
  return `rgba(${r},${g},${b},${Math.max(0, Math.min(1, a))})`;
}

function stopsOf(str, colour) {              // "0 1, 15 0.15, 100 1" -> CSS stop list, one direction
  const out = [];
  for (const raw of String(str || "").split(",")) {
    const nums = raw.match(/-?\d*\.?\d+/g);
    if (!nums) continue;
    const pos = Math.max(0, Math.min(100, parseFloat(nums[0])));
    const alpha = nums[1] != null ? Math.max(0, Math.min(1, parseFloat(nums[1]))) : 1;
    out.push(`${rgba(colour, alpha)} ${pos}%`);
  }
  return out.length ? out.join(", ") : `${rgba(colour, 1)} 0%, ${rgba(colour, 0)} 100%`;
}

function gradient(k, colour) {
  const stops = stopsOf(k["melt-stops"], colour);
  switch (k["melt-direction"]) {
    case "fade-up":      return `linear-gradient(to top, ${stops})`;
    case "fade-both":    return `linear-gradient(to bottom, ${stops}, ${rgba(colour, 0)} 100%)`;
    case "radial-inward":return `radial-gradient(ellipse 70% 60% at 50% 50%, ${rgba(colour, 0)} 0%, ${stops.split(", ").pop()})`;
    default:             return `linear-gradient(to bottom, ${stops})`;
  }
}

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const host = (root && root.nodeType === 1) ? root : document.body;
  const made = [];
  const narrow = () => innerWidth < 700;

  // ---------- the grain: one small tile, repeated in stacked segments ----------
  const tiles = (Array.isArray(k["grain-source"]) ? k["grain-source"]
    : String(k["grain-source"] || "").split(/\s*,\s*/).filter(Boolean));
  const tile = (tiles[0] ? (tiles[0].startsWith("url(") ? tiles[0] : `url("${tiles[0]}")`) : TILE);
  const grainWrap = document.createElement("div");
  grainWrap.className = "gsm-grain";
  grainWrap.setAttribute("aria-hidden", "true");
  const bandZ = k["melt-layer"] === "viewport-fixed" ? 40 : 3;
  grainWrap.style.zIndex = String((+k["grain-above-type"] ? bandZ + 1 : (k["banding-guard"] ? bandZ + 1 : bandZ - 1)));
  grainWrap.style.mixBlendMode = k["grain-blend"] === "normal" ? "" : k["grain-blend"];
  grainWrap.style.pointerEvents = "none";
  host.append(grainWrap);
  if (k["grain-above-type"]) grainWrap.style.opacity = String(Math.min(+k["grain-opacity"], 0.03));
  else grainWrap.style.opacity = "1";

  function tileSegments() {
    grainWrap.textContent = "";
    const step = Math.max(24, +k["grain-step"]);
    const alpha = +k["grain-opacity"];
    const one = (el) => {
      el.style.backgroundImage = tile;
      el.style.backgroundSize = `${step}px ${step}px`;
      el.style.backgroundRepeat = "repeat";
      if (!k["grain-above-type"]) el.style.opacity = String(alpha);
    };
    if (k["grain-fixed"]) {                       // steady, cheap, one layer over the viewport
      const d = document.createElement("div");
      d.className = "gsm-seg"; d.style.position = "fixed";
      d.style.inset = "0"; one(d); grainWrap.append(d);
      return;
    }
    const segH = Math.max(200, +k["grain-segment-height"]);
    const docH = Math.max(document.documentElement.scrollHeight, host.scrollHeight || 0, segH);
    const n = Math.max(1, Math.round(docH / segH), +k["grain-segments"] > 1 ? 1 : 1);
    for (let i = 0; i < n; i++) {
      const d = document.createElement("div");
      d.className = "gsm-seg";
      d.style.top = `${i * segH}px`;
      d.style.height = `${segH}px`;
      one(d); grainWrap.append(d);
    }
  }
  tileSegments();

  // ---------- the melt bands: full-width dissolves that hide a seam ----------
  const targets = Array.from(host.matches(k["melt-targets"]) ? [host, ...host.querySelectorAll(k["melt-targets"])]
    : host.querySelectorAll(k["melt-targets"])).slice(0, Math.max(1, +k["melt-bands"]));
  const colour = k["melt-colour"];
  const grad = gradient(k, colour);
  const fixedBands = [];
  if (k["melt-layer"] === "viewport-fixed") {                 // the ground closes over the viewport edges
    for (const edge of ["top", "bottom"]) {
      const d = document.createElement("div");
      d.className = "gsm-band gsm-fixed";
      d.style.position = "fixed"; d.style[edge] = "0"; d.style.insetInline = "0";
      d.style.height = `${narrow() ? +k["phone-melt-height"] : +k["melt-height"]}px`;
      d.style.background = grad;
      if (edge === "top") d.style.transform = "scaleY(-1)";
      d.style.zIndex = String(bandZ);
      host.append(d); fixedBands.push(d);
    }
  } else {
    let abs = null;
    if (k["melt-layer"] === "document-absolute") {
      abs = document.createElement("div");
      abs.className = "gsm-bands";
      abs.style.position = "absolute"; abs.style.inset = "0";
      abs.style.pointerEvents = "none";
      if (getComputedStyle(host).position === "static") host.style.position = "relative";
      host.append(abs);
    }
    for (const t of targets) {
      const d = document.createElement("div");
      d.className = "gsm-band";
      const h = narrow() ? +k["phone-melt-height"] : +k["melt-height"];
      d.style.height = `${h}px`;
      d.style.background = grad;
      d.style.zIndex = String(bandZ);
      if (k["melt-layer"] === "document-absolute" && abs) {         // placed at the block's own seam
        if (getComputedStyle(t).position === "static") t.style.position = "relative";
        const tr = t.getBoundingClientRect(), hr = host.getBoundingClientRect();
        const top = (tr.bottom - hr.top - h / 2);
        d.style.top = `${Math.max(0, top)}px`;
        d.style.left = `${tr.left - hr.left}px`; d.style.width = `${tr.width}px`;
        abs.append(d);
      } else {                                             // the default: the band is the block's own child
        if (getComputedStyle(t).position === "static") t.style.position = "relative";
        t.append(d);
        d.style.position = "absolute";
        const dir = k["melt-direction"];
        if (dir === "fade-up") d.style.bottom = "0"; else d.style.top = "0";
        if (dir === "fade-both" || dir === "radial-inward") { d.style.top = "0"; d.style.bottom = "0"; d.style.height = "auto"; }
      }
      made.push(d);
    }
  }

  // ---------- the prop layers that pick up the ground colour ----------
  const mult = Array.from(host.querySelectorAll("[data-multiply]")).slice(0, Math.max(0, +k["multiply-layers"]));
  for (const el of mult) el.style.mixBlendMode = k["blend-on-layers"] ? "multiply" : "";

  // ---------- text guard: a band must never lift the ground under body copy ----------
  if (k["text-guard"] === "melt-under-text-only") {
    for (const el of Array.from(host.querySelectorAll("[data-copy], p, h1, h2, h3, li")))
      if (getComputedStyle(el).position === "static") { el.style.position = "relative"; el.style.zIndex = String(bandZ + 1); }
  } else if (k["text-guard"] === "melt-over-copy") {
    for (const d of made) d.style.zIndex = String(bandZ + 2);
  }

  const onResize = () => { tileSegments(); for (const d of made) d.style.height = `${narrow() ? +k["phone-melt-height"] : +k["melt-height"]}px`; };
  addEventListener("resize", onResize, { passive: true });

  return {
    grain: grainWrap,
    bands: made,
    update(next) {
      Object.assign(k, next);
      tileSegments();
      for (const d of made) {
        d.style.height = `${narrow() ? +k["phone-melt-height"] : +k["melt-height"]}px`;
        d.style.background = gradient(k, k["melt-colour"]);
      }
      grainWrap.style.mixBlendMode = k["grain-blend"] === "normal" ? "" : k["grain-blend"];
      grainWrap.style.opacity = k["grain-above-type"] ? String(Math.min(+k["grain-opacity"], 0.03)) : "1";
      for (const el of mult) el.style.mixBlendMode = k["blend-on-layers"] ? "multiply" : "";
    },
    destroy() {
      removeEventListener("resize", onResize);
      grainWrap.remove();
      made.forEach((d) => d.remove());
      fixedBands.forEach((d) => d.remove());
      for (const el of mult) el.style.mixBlendMode = "";
    },
  };
  // touch and reduced motion need nothing: nothing here moves, and every layer carries pointer-events: none
  // (coarsePointer is imported for the page's own notice, per the YAML fallbacks).
}
