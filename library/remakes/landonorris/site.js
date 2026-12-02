// library/remakes/landonorris/site.js
// One template (corner-pinned-contour-drive) filled with library features and knob values. All copy, photographs,
// fonts, 3D and marks are ours; the studied site's name, text, images, logo, 3D and code are not used.
import { photos, asset, MODELS, reducedMotion, coarsePointer, ready } from "../../demo-kit/kit.js";
import * as contourField from "../../features/topographic-contour-field/feature.js";
import * as paletteScrub from "../../features/section-palette-scrub/feature.js";
import * as smoothScroll from "../../features/smooth-scroll-lerp/feature.js";
import * as renderGate from "../../features/scroll-visibility-render-gate/feature.js";
import * as pinnedChrome from "../../features/pinned-corner-chrome/feature.js";
import * as hoverBridge from "../../features/dom-hover-uniform-bridge/feature.js";
import * as wakeReveal from "../../features/pointer-fluid-wake-reveal/feature.js";
import * as wipeReveal from "../../features/clip-path-wipe-reveal/feature.js";
import * as cardGrid from "../../features/notched-corner-card-grid/feature.js";
import * as marquee from "../../features/scroll-direction-marquee/feature.js";
import * as vectorBoard from "../../features/scroll-scrubbed-vector-artboard/feature.js";
import * as modelMorph from "../../features/scroll-scrub-model-morph/feature.js";
import * as veil from "../../features/intro-veil-collapse/feature.js";
import * as radioCard from "../../features/live-radio-player-card/feature.js";

const CONFIG = {
  // template knobs
  "mood-count": "three",
  "accent-uses": 3,                       // the store pill, the signature, the year in card captions
  "hero-reveal": "fluid-wake",            // always-on below the fold on phones, still elsewhere
  "chrome-blocks": "all-four",
  "archive-density": 12,
  notch: "bottom-right-step",
  ticker: "bottom-band",
  "quote-count": "one",
  "diagram-mode": "vector-scrub",
  stream: "audio-card",
  density: "airy",
  "error-page": "none",

  // feature knob values, tuned against workspace/probe/landonorris/
  scroll: { multiplier: 0.1, "wheel-speed": 1, easing: "lerp", "velocity-output": true },
  ground: {
    "ground-colour": "#f4f4ed", "line-colour": "#c9c9b6", "outline-colour": "#cbcbb9",
    "line-threshold": 0.000005, "line-weight-px": 1, "contour-frequency": 0.8,
    density: "sparse", "blob-fill": false, "blob-threshold": 0.9,
    parallax: 0.06, "reveal-wipe": true, "reveal-size": 0.35, "contrast-guard": true,
  },
  palettes: [
    { name: "cream",   ground: "#f4f4ed", line: "#c9c9b6", outline: "#cbcbb9", ink: "#111112" },
    { name: "olive",   ground: "#282c20", line: "#363b25", outline: "#474d38", ink: "#f4f4ed" },
    { name: "black",   ground: "#111112", line: "#22241d", outline: "#2b2d26", ink: "#f4f4ed" },
  ],
  chrome: {
    inset: 24, "wordmark": ["Vesa", "Korn"], "wordmark-size": 46,
    "pill-labels": { primary: "Store", secondary: "Menu" },
    "card-lines": { title: "Next Fixture", lines: ["Kestrel Line", "Since 2019"] },
    "wordmark-tone": "muted",
    "card-width": 210, "card-notch-size": 18, "card-rules": 2, "hit-area": 40, "clear-band": 140,
    "accent-on-card": false, "unpin-at": 1,
  },
  hero: {
    "model-file": asset(MODELS.bust), environment: "studio-hdri",
    "sim-resolution": 0.12, dissipation: 0.96, force: 74, "cursor-size": 30,
    "wake-threshold": 0.38, "reveal-edge": "soft-ramp", straightness: 0.5, viscosity: 0.45,
    "pointer-ease": 0.025, "pace-ease": 0.01, "idle-motion": "slow-drift",
    "blend-mode": "normal", "native-cursor": false,
  },
  hover: { "fill-threshold": -0.1, "threshold-rise": 1.1, "amount-in-time": 0.5,
    "amount-out-time": 0.6, "colour-lerp-time": 0.25, easing: "power4.inOut",
    "local-element-feedback": "border-step", "on-focus-visible": true },
  wipe: { shape: "ellipse-from-top", "progress-source": "scroll-block", "travel-start": 0,
    "travel-end": 0.75, "image-under-mask": 1.05, "restart-on-reenter": true, stagger: 60 },
  grid: { columns: 4, gap: 12, "card-ratio": 1.25, "notch-size": 46, "notch-corner": "bottom-right-step",
    "hairline-colour": "#4a4a4c", "hairline-width": 1, "caption-size": 11, "active-by": "pointer-hover",
    "active-border-colour": "#d2ff00", "active-border-width": 1.5, "card-fill": "page-colour",
    "rows-overflow": true, "caption-year-accent": true },
  ticker: { text: "Lago Cup 2025", separator: "   /   ", "speed-factor": 0.4, "max-speed": 240,
    "idle-speed": 18, edge: "bottom-band", "font-size": 11, track: 0.12, "band-height": 26, duplicates: 4 },
  board: { "scrub-start": "top 70%", "scrub-end": "bottom 40%", "playhead-mode": "scrubbed",
    "live-weight-input": 1.2, "design-units": 760, "layer-order": "behind-copy",
    "scene-text": "Kestrel Line 2026" },
  morph: { "autorotate-speed": 0.2, "reveal-edge": "curved-cut", "morph-duration": 2, "morph-easing": "power2.inOut",
    "model-file": asset(MODELS.horse), environment: "studio-hdri", "scrub-back": true, "fixed-angle": -21 },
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
    palettes: CONFIG.palettes, "boundary-anchors": 'start "top top+=45vh" end "top+=65vh top"',
    "scrub-bool": true, "tween-duration": 0.8, "tween-easing": "power1.inOut",
    "filter-colour": "#8a9a5b", "filter-mix": 0.4, "desaturate-amount": 0.3,
    "drive-dom-css": true, "section-labels": ["cream", "olive", "black"],
  });

  // 5. our own imagery: portrait plate for the hero, people plates for the log, objects for the archive
  const [heroPlate] = await photos({ n: 1, category: "portrait", tone: "light", w: 1200, h: 1500, seed: 11 });
  const log = await photos({ n: 3, category: "people", tone: "mid", w: 900, h: 1200, seed: 4 });
  const cards = await photos({ n: CONFIG["archive-density"], category: "object", tone: "dark", w: 600, h: 480, seed: 9 });
  $("#hero-plate").src = heroPlate.src;
  for (let i = 0; i < log.length; i++) {
    const fig = document.querySelectorAll(".photo-log figure")[i];
    if (fig) { fig.querySelector("img").src = log[i].src; fig.querySelector("figcaption").ariaLabel = log[i].subject; }
  }
  const names = ["Porcelain", "Graphite", "Mirror", "Static", "Paper", "Camwood", "Glaze", "Cobalt", "Chalk", "Ridge", "Slate", "Varnish"];
  const items = cards.map((c, i) => ({ src: c.src, name: names[i % names.length], year: 2023 + (i % 4) }));

  // 6. the hero: the subject only exists inside the wake the pointer paints
  const hero = $(".hero");
  // the wake is bounded by the plate, not the section: the ground must keep owning the screen
  const wake = await wakeReveal.mount($(".hero .plate"), {
    ...CONFIG.hero, "always-on": coarsePointer || reducedMotion,
  });

  // 7. the archive: a scroll-scrubbed object, then the hairline card grid it documents
  const morph = await modelMorph.mount($(".reveal-block"), CONFIG.morph);
  const grid = await cardGrid.mount($(".grid-slot"), { ...CONFIG.grid, items, "caption-name": "Fixture" });
  // 8. reveals, crawl, diagram, hover bridge, stream card
  const wipe = await wipeReveal.mount(document.body, CONFIG.wipe);
  const crawl = await marquee.mount(document.body, CONFIG.ticker);
  const board = await vectorBoard.mount($(".board"), CONFIG.board);
  document.querySelectorAll('.pill[data-pill="primary"]').forEach(p => p.setAttribute("data-hover-uniform", "#b2c73a"));
  document.querySelectorAll('.pill[data-pill="secondary"], .foot-b').forEach(p => p.setAttribute("data-hover-uniform", "#8a9a5b"));
  const hover = await hoverBridge.mount(document.body, {
    ...CONFIG.hover, targets: "[data-hover-uniform]", "fill-mode": "contour-area", "mask-channel": 1,
  });
  const radio = await radioCard.mount(document.body, CONFIG.radio);
  const rc = $(".radio-card");                       // re-seat the player card in its own section
  if (rc) { rc.style.left = "0"; rc.style.top = "0"; rc.style.position = "relative"; $(".radio-slot").appendChild(rc); }

  // the accent appears exactly three times: the pill, the signature, the year in card captions.
  ready();
  return { scroll, field, gate, intro, chrome, scrub, wake, morph, grid, wipe, crawl, board, hover, radio };
}

const page = await main();
