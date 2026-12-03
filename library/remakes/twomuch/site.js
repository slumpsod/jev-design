// Hardcopy.Lab - the twomuch remake, assembled from Jev Design library parts only.
// One template (one-screen-zero-g-cabinet) + its slots filled with feature modules + knob values.
// No effect code lives in this file: the modules are imported over http, so a fix to a feature
// reaches every page. Licence: our own composition after studying twomuch.studio (study only) -
// none of its code, copy, images, models, fonts or marks are used here. Libraries come from the kit's
// pinned CDN: three.js (MIT), cannon-es (MIT), GSAP (free, Webflow), Lenis (MIT), plus CC0 Poly Haven
// assets from library/assets/.

import { ready, reducedMotion, coarsePointer, asset, MODELS, CDN, cutouts } from "../../demo-kit/kit.js";
import * as field from "../../features/zero-g-physics-collage/feature.js";
import * as chrome from "../../features/shared-chrome-env-material/feature.js";
import * as orbit from "../../features/gesture-orbit-camera/feature.js";
import * as shove from "../../features/pointer-shove-bodies/feature.js";
import * as chips from "../../features/cursor-aimed-face-chips/feature.js";
import * as governor from "../../features/frame-time-pixel-ratio-governor/feature.js";

const G = await import(CDN.gsap);
const gsap = G.gsap || G.default || G;                     // one GSAP for the page
const L = await import(CDN.lenis);
const Lenis = L.Lenis || L.default || L;                   // one Lenis for the page

/* -------------------------------------------------------------------------------------------- CONFIG */
const CONFIG = {
  template: "one-screen-zero-g-cabinet",
  // template-level knobs
  "theme-row": "chartreuse-brown-magenta",
  "field-density": "studied 20",
  "object-mix": "mixed",
  interaction: "full",
  orbit: "endless",
  "works-index-mode": "hidden-until-hover",
  screens: "off",                       // the studied use of the screen models was only partly read
  "pill-plate": "solid-white",
  "pill-behind-shape": "pale-matte-mark",
  "type-register": "legible",           // 16-17 px, leading 1.4, tracking -0.02/-0.03em
  entrance: "both",
  density: "normal",

  // slots
  background: { feature: "shared-chrome-env-material", knobs: {
    metalness: 1, roughness: 0.2, "env-image": "hdri/studio_small_09_1k.hdr",
    "env-resolution": 1024, "env-intensity": 1, "env-intensity-per-object": { mark: 0.4 },
    lights: 4, "light-intensity": 0.1, "light-arrangement": "around-origin",
    "matte-exception": true, "matte-metalness": 0, "matte-roughness": 0.3, "matte-env-intensity": 0.4,
    "face-camera": "match-camera-x", exposure: 1, anisotropy: 4, shadows: false,
  }},
  "hero-visual": { feature: "zero-g-physics-collage", knobs: {
    "body-count": 20, "cutout-count": 17, "model-count": 3,
    "cutout-tags": ["retro", "music", "watch", "camera", "tech", "optics", "tool", "office", "toy"],
    "cutout-height": 460, "cutout-weights": [1, 0.85, 0.72],   // a tight size spread: no one object dominates a quadrant   // one height for all, width follows the picture; the studied frame crowds the edges
    "spawn-radius": 6.5, "ring-radius": 10, "ring-planes": 20, "side-planes": 2,
    "force-amplitude": 0.02, "force-period": 10, "force-point-orbit": 1,
    gravity: [0, 0, 0], "contact-stiffness": 1000000, friction: 0,
    "linear-damping": 0.5, "angular-damping": 0.5, "solver-iterations": 5, "max-substeps": 1,
    "collider-kind": "box", mass: 1, "spin-on-spawn": 0, "keep-alive": true,
    "entrance-impulse": true, "pointer-shove": false,   // pointer-shove-bodies owns that gesture as its own module
    "phone-body-count": 12, seed: 0, "self-frame-loop": false,
    // measured on the probe: the centre band is NOT empty (97% of a 380x130 box around the pill differs
    // from the ground in 1_load and 4_scroll), so the band is the pill's own plate, not the template's
    // one-pill-width-by-two-lines space - the plate and its shadow carry the legibility, as in the study
    "clear-centre-px": [300, 60],            // world units kept free at spawn: the pill's band (the template keeps one)
    "model-urls": [],                                   // filled in below from the kit's CC0 models
    "background-silhouette": null,
  }},
  cursor: { feature: "pointer-shove-bodies", knobs: {
    "shove-strength": 1, "throw-magnitude": 15, "throw-axes": "random-all",
    "press-target": "all-bodies", "nearest-n": 3, "inside-radius": 2,
    "axis-mapping": "camera-mapped", "throw-on": "mouseup", "press-threshold": 4,
    "throw-cooldown": 400, seed: 0, "cursor-affordance": "crosshair-mark",
    "shove-while-idle": false, "skip-thin-bodies": false, sound: "off", "touch-invert": true,
  }},
  scroll: { feature: "gesture-orbit-camera", knobs: {
    "sensitivity-divisor": 800, "axis-weight": 0.75, "power-clamp": 0.5, "coast-damping": 0.98,
    "orbit-radius": 10, "vertical-rate": 0.628, bank: true, "bank-max": 60,
    "zoom-divisor": 4.5, "clamp-range": "none", invert: false, "debounce-ms": 500,
    "view-aim": "centre",
    "listen-on": "window", "touch-map": "vertical-drag", "touch-sensitivity-divisor": 600,
    "keyboard-keys": "arrows", "reset-on-load": true, "document-hold": true,
    "debug-readout": false, "design-viewport": [1440, 900],
  }},
  system: { feature: "frame-time-pixel-ratio-governor", knobs: {
    "buffer-size": 60, "trim-edges": 2, "slow-bound-ms": 20, "fast-bound-ms": 10,
    step: 0.2, "min-ratio": 0.8, "max-ratio": 2, "govern-targets": "main-only",
    "skip-first-frames": 30, cooldown: 60, "recompute-resolution-constants": true,
    "hud-attribute": true, "css-size-holds": true,
  }},
  hover: { feature: "cursor-aimed-face-chips", knobs: {
    "chip-count": 2, "chip-size": 18, "chip-shape": "oval", "face-depth": 9,
    "tilt-amplitude": 30, "spring-stiffness": 500, "spring-damping": 50,
    "pointer-tracking": true, "idle-reroll": true, "idle-interval": 2000, "idle-range": 30,
    "track-when-scrolling": true, "hover-lift": 2, "active-tilt": "[0, 0, 0]",
    gap: 8, "min-hit-area": 32, "pause-offscreen": true, "debug-outline": false,
    "chip-images": [],                                  // filled in below from the kit's CC0 cut-outs
  }},
  nav: null,          // gap: no library part for a centre-pinned multi-cell pill (see recipe.yaml)
  "section-reveal": null,  // gap: inner-scroller-chapters is a full-screen chapter machine, not a pill-hung list
  media: null,        // the screens block is off by default in this composition
};

/* -------------------------------------------------------------------- the page's own furniture */
const html = document.documentElement;
const arena = document.querySelector("#arena");
const pill = document.querySelector("#pill");
const panel = document.querySelector("#index");

// the studied page wrote one CSS unit equal to 1 percent of the inner height on resize; the fixed
// furniture is positioned with it (the template applies viewport-scale-frame through its grid fields)
function writeVH() { html.style.setProperty("--vh", `${innerHeight / 100}px`); }
writeVH();
addEventListener("resize", writeVH);

// the numeral cell: a day-of-year value computed at load. The studied page's own use for it is a
// guess in the entry, which is why the template makes the cell a knob; we show the day number.
const dayOfYear = Math.floor((Date.now() - Date.UTC(new Date().getUTCFullYear(), 0, 0)) / 864e5);
pill.querySelector(".numeral").textContent = String(dayOfYear).padStart(3, "0");

// our own works index: one line per entry, name plus year, same rhythm as the studied 52-row list
const WORKS = ("Cut Type Riso|2016|Poster Pair|2016|Monument Study|2017|Card Deck|2017|Specimen Sheet|2017|" +
  "Retail Fit|2018|Signage Set|2018|Record Sleeve|2018|Cassette Label|2018|Ticket Roll|2019|Sticker Sheet|2019|" +
  "Wayfinding|2019|Menu Block|2019|Exhibition Wall|2020|Catalogue|2020|Poster Calendar|2020|Screen Print|2020|" +
  "Book Jacket|2021|Type Revival|2021|Photo Zine|2021|Packaging Trio|2021|Motion Idents|2022|Title Sequence|2022|" +
  "Widget Kit|2022|Shop Fixtures|2022|Bus Wrap|2023|Stamp Series|2023|Coin Set|2023|Map Print|2023|" +
  "Annual|2024|Report Cover|2024|Concert Bill|2024|Label Pair|2024|Toy Packaging|2025|Mascot Set|2025|" +
  "Game Cards|2025|Archive Reprint|2025|Studio Marks|2026|Window Decal|2026|Note Series|2026|Tile Pattern|2026").split("|");

const rows = panel.querySelector(".rows");
for (let i = 0; i < WORKS.length; i += 2) {
  const li = document.createElement("li");
  li.innerHTML = `<b>${WORKS[i]}</b><i>${WORKS[i + 1]}</i>`;
  rows.appendChild(li);
}
const ENTRY_COUNT = WORKS.length / 2;

// the pill and its panel are one hover surface: opening the panel is a spring, closing it is the same one
let opened = false, hoverNow = false;
addEventListener("pointermove", (e) => {
  const pb = pill.getBoundingClientRect();
  const qb = panel.getBoundingClientRect();
  const in1 = e.clientX > pb.left - 8 && e.clientX < pb.right + 8 && e.clientY > pb.top - 8 && e.clientY < pb.bottom + 8;
  const in2 = opened && e.clientX > qb.left - 8 && e.clientX < qb.right + 8 && e.clientY > qb.top - 8 && e.clientY < qb.bottom + 8;
  const next = in1 || in2;
  if (next !== hoverNow) { hoverNow = next; setPanel(next); }
}, { passive: true });

let panelProxy = { h: 0 };
function setPanel(open) {
  opened = open;
  const full = Math.min(panel.scrollHeight || 320, Math.round(innerHeight * (coarsePointer ? 0.7 : 0.46)));
  gsap.killTweensOf(panelProxy);
  gsap.to(panelProxy, { h: open ? full : 0, duration: open ? 0.62 : 0.4,
    ease: open ? springEase(500, 50) : "power2.in",
    onUpdate: () => html.style.setProperty("--panel-h", `${panelProxy.h}px`),
  });
  panel.setAttribute("aria-hidden", open ? "false" : "true");
}

// one hand-written damped spring (stiffness 500 over damping 50, the studied pairing) used as a GSAP ease,
// so the pill's arrival and the panel's open share the motion signature of the physics field
function springEase(k, d) {
  const table = [];
  let x = 1, v = 0;
  const h = 1 / 240;
  for (let i = 0; i < 720; i++) {
    const a = -k * x - d * v;
    v += a * h; x += v * h;
    table.push(1 - x);
    if (Math.abs(x) < 1e-4 && Math.abs(v) < 1e-4) break;
  }
  return (t) => {
    const i = Math.min(table.length - 1, Math.floor(t * (table.length - 1)));
    return table[i] ?? 1;
  };
}

/* ---------------------------------------------------------------------------------- mount the parts */
const parts = [];
// the arena first: it owns the renderer, the scene and the camera, and the rest wire onto its handle
const fieldPart = await field.mount(arena, {
  ...CONFIG["hero-visual"].knobs,
  "model-urls": [asset(MODELS.bust), asset(MODELS.helmet), asset(MODELS.camera), asset(MODELS.horse)]
    .slice(0, CONFIG["hero-visual"].knobs["model-count"]),
  host: arena,
});
parts.push(fieldPart);

const chromePart = await chrome.mount(document.body, { ...CONFIG.background.knobs,
  scene: fieldPart.scene, renderer: fieldPart.renderer });
parts.push(chromePart);
fieldPart.update({ materials: chromePart });      // every part shares one chrome material and one env map

const orbitPart = await orbit.mount(arena, { ...CONFIG.scroll.knobs, camera: fieldPart.camera });
parts.push(orbitPart);

const shovePart = await shove.mount(arena, { ...CONFIG.cursor.knobs,
  field: { world: fieldPart.world, bodies: fieldPart.bodies, camera: fieldPart.camera } });
parts.push(shovePart);

const chipPart = await chips.mount(pill, { ...CONFIG.hover.knobs,
  "chip-images": (await cutouts({ ids: ["seadogs_compass", "round_spectacles"] })).map(c => ({ src: c.src })) });
parts.push(chipPart);

const govPart = await governor.mount(arena, { ...CONFIG.system.knobs,
  renderer: fieldPart.renderer,
  // the honest cost of a resolution move: hairlines and the small marks are recomputed from the live ratio
  onRatioChange: (r) => html.style.setProperty("--hair", `${(1 / r).toFixed(2)}px`),
});
parts.push(govPart);

// one Lenis + GSAP system for the page. There is no document scroll on this composition (the wheel orbits the
// camera), so Lenis is mounted with autoScroll off: the page's clock owns the raf, and any part that needs
// a scroll number reads window.lenis.
const lenis = new Lenis({ autoRaf: false, duration: 1.1, preventDefault: false,
  easing: (t) => Math.min(1, 1.001 - Math.pow(1 - t, 5)) });
window.lenis = lenis;

// the entrance: the pill springs down from 2rem into its centred rest, the field gets one opening impulse
if (!reducedMotion && CONFIG.entrance === "both") {
  // the rest position is written in the window-derived unit; the entrance is one spring from 2rem down
  const drop = { y: 32 };
  gsap.to(drop, { y: 0, duration: 1.15, ease: springEase(500, 50),
    onUpdate: () => { pill.style.transform = `translate(-50%, calc(-50% + ${drop.y.toFixed(2)}px))`; } });
} else {
  pill.style.transform = "translate(-50%, -50%)";
}

// one clock for the whole page: the solver, the camera, the chips and the resolution governor
let last = performance.now(), running = true;
function clock(t) {
  if (!running) return;
  const raf = requestAnimationFrame(clock);
  const dt = Math.min(64, t - last); last = t;
  fieldPart.step?.(dt);
  orbitPart.step?.(dt);
  shovePart.step?.();
  govPart.step?.(dt);                     // sharpness gives, the frame rate does not
  chipPart.step?.(dt / 1000);
  lenis.raf(t);
  clock.step = () => raf;
}
requestAnimationFrame(clock);

// the hint states what the pointer and the wheel do, because a hidden press is invisible; on a phone the
// gesture is a drag, and with no WebGL the field is a flat scatter - the copy says which build you are in
const hint = document.querySelector("#hint");
if (coarsePointer) hint.textContent = "Drag to shove the field, lift to throw it, swipe to orbit.";
if (fieldPart.fallback) hint.textContent = "No WebGL on this device: the work is laid out flat, and the index opens on tap.";
if (reducedMotion) hint.textContent = "Motion is reduced: the field is still. The index opens on click.";

// a debug readout, so a test or a design can see what the parts actually built
function readout() {
  const st = fieldPart.state?.() ?? {};
  html.dataset.bodies = String((st.bodies ?? fieldPart.bodies ?? []).length);
  html.dataset.ratio = String(govPart.state?.().ratio ?? "");
  html.dataset.panel = opened ? "open" : "closed";
  html.dataset.entered = reducedMotion ? "static" : "spring";
}
if (new URLSearchParams(location.search).has("debug")) {
  readout(); setInterval(readout, 500);
  // what a test needs to see: where the camera is, and where every body is in world units
  window.__dbg = () => ({
    zoom: fieldPart.camera.zoom, fov: fieldPart.camera.fov,
    pos: [fieldPart.camera.position.x, fieldPart.camera.position.y, fieldPart.camera.position.z],
    rot: [fieldPart.camera.rotation.x, fieldPart.camera.rotation.y, fieldPart.camera.rotation.z],
    ratio: govPart.state?.().ratio,
    bodies: fieldPart.bounds().map(b => [Math.round(b.x * 100) / 100, Math.round(b.y * 100) / 100, Math.round(b.z * 100) / 100]),
  });
}

ready();     // the checker waits for this
