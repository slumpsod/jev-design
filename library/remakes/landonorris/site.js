// library/remakes/landonorris/site.js
// One template (corner-pinned-contour-drive) filled with library features and knob values. All copy, photographs,
// fonts, 3D and marks are ours; the studied site's name, text, images, logo, 3D and code are not used.
import { photos, cutouts, asset, MODELS, reducedMotion, coarsePointer, ready } from "../../demo-kit/kit.js";
import * as contourField from "../../features/topographic-contour-field/feature.js";
import * as paletteScrub from "../../features/section-palette-scrub/feature.js";
import * as smoothScroll from "../../features/smooth-scroll-lerp/feature.js";
import * as renderGate from "../../features/scroll-visibility-render-gate/feature.js";
import * as pinnedChrome from "../../features/pinned-corner-chrome/feature.js";
import * as hoverBridge from "../../features/dom-hover-uniform-bridge/feature.js";
import * as wakeReveal from "../../features/pointer-fluid-wake-reveal/feature.js";
import * as wipeReveal from "../../features/clip-path-wipe-reveal/feature.js";
import * as cardGrid from "../../features/notched-corner-card-grid/feature.js";
import * as vectorBoard from "../../features/scroll-scrubbed-vector-artboard/feature.js";
import * as modelMorph from "../../features/scroll-scrub-model-morph/feature.js";
import * as veil from "../../features/intro-veil-collapse/feature.js";
import * as radioCard from "../../features/live-radio-player-card/feature.js";
import { synthStations } from "../../features/live-radio-player-card/stations-synth.js";

const CONFIG = {
  // template knobs
  "mood-count": "three",
  "accent-uses": 3,                       // the store pill, the signature, the year in card captions
  "hero-reveal": "fluid-wake",            // always-on below the fold on phones, still elsewhere
  "chrome-blocks": "all-four",
  "archive-density": 24,
  notch: "bottom-right-step",
  "quote-count": "one",
  "diagram-mode": "vector-scrub",
  stream: "audio-card",
  density: "airy",
  "error-page": "none",

  // feature knob values, tuned against workspace/probe/landonorris/
  scroll: { multiplier: 0.1, "wheel-speed": 1, easing: "expo.out", "velocity-output": true },
  ground: {
    "ground-colour": "#fcfcfa", "line-colour": "#e3e3da", "outline-colour": "#d6d6ca",
    "line-threshold": 0.000005, "line-weight-px": 1, "contour-frequency": 0.8,
    "noise-source": "runtime-simplex", smoothness: 0.85,      // long hand-drawn loops, float precision
    density: "sparse", "blob-fill": false, "blob-threshold": 0.9,
    parallax: 0.06, "reveal-wipe": true, "reveal-size": 0.35, "contrast-guard": false,   // faint on purpose
  },
  palettes: [
    { name: "cream",   ground: "#fcfcfa", line: "#e3e3da", outline: "#d6d6ca", ink: "#111112" },
    { name: "olive",   ground: "#282c20", line: "#363b25", outline: "#474d38", ink: "#f4f4ed" },
    { name: "black",   ground: "#111112", line: "#1f201b", outline: "#2b2d26", ink: "#f4f4ed" },
  ],
  chrome: {
    inset: 17, "wordmark": ["Vesa", "Korn"], "wordmark-size": 46,   // 40: what the page showed while the feature ignored this knob
    "pill-labels": { primary: "Store", secondary: "Menu" },
    "card-lines": { title: "Next Run", lines: ["Kestrel Line", "Since 2019"] },
    "card-shape": "tab", "card-mark": "../../assets/marks/wave.svg", "card-emblem": "../../assets/marks/tulip.svg",   // CC0 marks of ours
    "wordmark-tone": "ink",
    "card-width": 124, "card-notch-size": 16, "card-rules": 1, "hit-area": 44, "pill-height": 58, "clear-band": 140,
    "accent-on-card": false, "unpin-at": 1,
  },
  hero: {                        // a helmet-class object (CC0 Khronos SciFiHelmet), a pale cast until swept
    "model-file": asset(MODELS.helmet), environment: "hdri",
    "sim-resolution": 0.14, dissipation: 0.982, force: 60, "cursor-size": 210, "rest-reveal": false,
    "wake-threshold": 0.3, "reveal-edge": "hard-step", straightness: 0.5, viscosity: 0.5,
    "pointer-ease": 0.03, "pace-ease": 0.02, "idle-motion": "slow-drift",
    "blend-mode": "normal", "native-cursor": true,
    "base-model": asset(MODELS.bust), "base-fit": 1.42, "base-offset": [0, -0.33], "subject-offset": [0, 0.03],
    ghost: 0.1, "ghost-colour": "#d9d8cc", fit: 1.3, turn: "follow-pointer", "turn-range": 0.45,
  },
  hover: { "fill-threshold": -0.1, "threshold-rise": 1.1, "amount-in-time": 0.5,
    "amount-out-time": 0.6, "colour-lerp-time": 0.25, easing: "power4.inOut",
    "local-element-feedback": "border-step", "on-focus-visible": true },
  wipe: { shape: "ellipse-from-top", "progress-source": "scroll-block", "travel-start": 0,
    "travel-end": 0.75, "image-under-mask": 1.05, "restart-on-reenter": true, stagger: 60 },
  grid: { columns: 4, gap: 17, "column-shift": 37, "card-ratio": 1, "notch-size": 46, "notch-corner": "bottom-right-step",
    "hairline-colour": "#4a4a4c", "hairline-width": 1, "caption-size": 14, "active-by": "pointer-hover",
    "active-border-colour": "#d2ff00", "active-border-width": 1.5, "card-fill": "transparent",
    "rows-overflow": true, "caption-year-accent": true, "image-fit": "contain-padded" },
  board: { "scrub-start": "top 70%", "scrub-end": "bottom 40%", "playhead-mode": "scrubbed",
    "live-weight-input": 1.2, "design-units": 760, "layer-order": "behind-copy",
    "scene-text": "Kestrel Line 2026" },
  morph: { "autorotate-speed": 0.2, "reveal-edge": "curved-cut", "morph-duration": 2, "morph-easing": "power2.inOut",
    "model-file": asset(MODELS.helmet), environment: "studio-hdri", "scrub-back": true, "fixed-angle": -21 },
  veil: { label: "Open Drive", "veil-colour": "#111112", "label-colour": "#f4f4ed",
    "hold-time": 0.5, "collapse-time": 0.55, "band-height": 2, "band-anchor": "bottom-centre",
    "hands-off-to-rule": true, "label-tracking": 0.34, "label-size": 12 },
  radio: { title: "Cold Lap Radio", subtitle: "studio feed, one channel", autoplay: false,
    width: 320, height: 172, "live-dot-colour": "#d2ff00", "card-blur": 0,
    "card-fill": "rgba(244,244,237,0.06)", "card-ring": "#4a4a4c", "transport-glyphs": "play-only" },
};

const $ = (s, r = document) => r.querySelector(s);

async function main() {
  // 1. one scroll system for the page
  const scroll = await smoothScroll.mount(document.body, CONFIG.scroll);
  // 2. the ground, before anything that wants its uniforms
  const field = await contourField.mount(document.body, CONFIG.ground);
  // 3. scenes stop drawing when they are off screen
  const gate = await renderGate.mount(document.body, {
    "pad-viewport": 0.5, "shared-loop": true, "sticky-hero": "none",
    "pause-when-hidden": true, "frame-throttle": 60, "debug-badge": false,
  });
  // 4. the veil, the chrome, then the colour story
  const intro = await veil.mount(document.body, CONFIG.veil);
  const chrome = await pinnedChrome.mount(document.body, CONFIG.chrome);
  const scrub = await paletteScrub.mount(document.body, {
    palettes: CONFIG.palettes, "start-at": 72, "end-at": 28,
    "scrub-bool": true, "tween-duration": 0.8, "tween-easing": "power1.inOut",
    "filter-colour": "#8a9a5b", "filter-mix": 0.12, "desaturate-amount": 0.15,
    "drive-dom-css": true, "section-labels": ["cream", "olive", "black"],
  });

  // 5. our own imagery: people plates for the olive chapter, cut-out objects for the archive cards
  const log = await photos({ n: 5, category: "people", w: 1100, h: 1300, seed: 4 });
  document.querySelectorAll(".olive .ph").forEach((fig, i) => {
    const im = fig.querySelector("img"), ph = log[i % log.length];
    im.src = ph.src; im.alt = ph.subject || "";
  });
  const objs = await cutouts({ n: CONFIG["archive-density"], seed: 5 });
  const items = [...objs, ...objs.slice(7), ...objs.slice(0, 7)].slice(0, 28).map((c, i) => ({ src: c.src, name: c.name.replace(/\s+\d+$/, ""), year: 2023 + (i % 4) }));

  // 6. the hero: a full-bleed stage; the helmet is a pale cast of itself until the pointer sweeps it
  const wake = await wakeReveal.mount($(".hero-stage"), {...CONFIG.hero});

  // 7. the archive: a scroll-scrubbed object, then the hairline card grid it documents
  const morph = await modelMorph.mount($(".reveal-block"), CONFIG.morph);
  const grid = await cardGrid.mount($(".grid-slot"), { ...CONFIG.grid, items, "caption-name": "Fixture" });
  // 8. reveals, crawl, diagram, hover bridge, stream card
  const wipe = await wipeReveal.mount(document.body, CONFIG.wipe);
  const board = await vectorBoard.mount($(".board"), CONFIG.board);
  document.querySelectorAll('.pill[data-pill="primary"]').forEach(p => p.setAttribute("data-hover-uniform", "#b2c73a"));
  document.querySelectorAll('.pill[data-pill="secondary"], .foot-b').forEach(p => p.setAttribute("data-hover-uniform", "#8a9a5b"));
  const hover = await hoverBridge.mount(document.body, {
    ...CONFIG.hover, targets: "[data-hover-uniform]", "fill-mode": "contour-areas", "mask-channel": 1,
  });
  const radio = await radioCard.mount(document.body, { ...CONFIG.radio, "art-images": [log[3].src],
    stations: synthStations(["Pit wall feed"]).slice(0, 1) });   // a generated channel: nothing to stream from
  const rc = $(".radio-card");                       // re-seat the player card in its own section
  if (rc) { rc.style.left = "0"; rc.style.top = "0"; rc.style.position = "relative"; $(".radio-slot").appendChild(rc); }

  // the accent appears exactly three times: the pill, the signature, the year in card captions.
  ready();
  return { scroll, field, gate, intro, chrome, scrub, wake, morph, grid, wipe, board, hover, radio };
}

const page = await main();
