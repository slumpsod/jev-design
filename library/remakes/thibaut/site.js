// library/remakes/thibaut/site.js
// One template (black-hardware-render-bands) filled with library feature modules and knob values tuned against
// workspace/probe/thibaut/. Everything on the page - copy, photographs, clips, fonts - is ours; the studied
// portfolio's name, text, artwork and code are not used, and no feature code is bundled here.
import { photos, ready, reducedMotion } from "../../demo-kit/kit.js";
import * as chrome from "../../features/pinned-corner-chrome/feature.js";
import * as scrollFx from "../../features/smooth-scroll-lerp/feature.js";
import * as bloom from "../../features/bloom-glow-backdrop/feature.js";
import * as appear from "../../features/perspective-lift-appear/feature.js";
import * as headline from "../../features/italic-tail-headline/feature.js";
import * as screenLoop from "../../features/device-screen-loop/feature.js";
import * as hotspots from "../../features/render-hotspot-glow/feature.js";
import * as keybank from "../../features/keycap-link-bank/feature.js";

const CONFIG = {
  // ---- template knobs
  "band-count": 3, "scroll-length": 5.6, "live-screens": "hero + one band",
  "reveal-preset": "lift-up", "accent-count": 3, "bloom-strength": "normal",
  "button-shape": "plate", "contact-bank": "keycap-bank", "chrome-shape": "pinned-panel",
  "headline-treatment": "italic-tail", "density": "normal", "media-weight": "one-fluid-art",

  // ---- scroll: one Lenis for the page (the studied page ships Lenis' classes; the runtime never ran in the probe)
  scroll: { multiplier: 0.1, "wheel-speed": 1, easing: "expo.out", "velocity-output": true,
            "sync-observers": true, "anchor-mode": "eased" },

  // ---- the pinned panel: the only fixed element, its labels are the document's own anchors
  chrome: {
    "chrome-shape": "pinned-panel", "panel-corner": "top-left",
    "panel-labels": [
      { label: "Home", id: "hero" },
      { label: "Work", id: "work-1" },
      { label: "About", id: "about" },
      { label: "Contact", id: "contact" },
    ],
    "inset-above": 22, "inset-side": 22, "menu-label-size": 15, "menu-label-case": "sentence-case",
    "active-marker": "bullet-dot", "active-marker-size": 7, "active-marker-colour": "#0be369",
    "panel-outline": true, "outline-colour": "rgba(255,255,255,0.30)", "outline-radius": 10,
    "active-follows-scroll": true, "active-label-tone": "ink-step", "label-links": "in-page-anchors",
    "panel-over-content": "slide-under", "phone-panel-mode": "stay-pinned-shrunk", "min-hit-area": 36,
  },

  // ---- the wash behind each band: one disc, inflated with the band
  bloom: {
    discs: 1, "disc-colour": "#0be369", "colour-roles": ["#0be369", "#d17d00", "#63e3ff"],
    "disc-size": 76, "disc-offset-y": 0, "peak-alpha": 0.5, "mid-stop": 0.34, "edge-stop": 1.3,
    shape: "radial-gradient", blend: "screen",
    "grow-from": 0.2, "grow-duration": 0.7, "grow-easing": "expo-out",
    grain: true, "grain-strength": 0.02, "grain-size": 180,
    parallax: 0.05, "ride-fixed": "per-band-absolute", "text-guard": "reserve-column",
  },

  // ---- the shared appear cue, in the served markup
  appear: {
    "preset": "lift-up", "perspective-distance": 1200, lift: 150, "phone-lift": 60,
    "scale-start": 0.2, "start-opacity": 0.001,
    "appear-duration": 0.55, "appear-easing": "expo-out", stagger: 80,
    "band-delay-buckets": true, scope: "whole-block", "initial-state-in-markup": true,
    "replay-on-scroll-back": false, "will-change-count": 6, "gate-media-with-it": true,
    "root-margin": 120,
  },

  // ---- type: one oversized serif, roman except the tail phrase
  headlineHero: {
    targets: ".hero [data-headline]", face: "EB Garamond",
    "size-hero": "clamp(2.4rem, 8vw, 5.6rem)", "size-band": "clamp(1.9rem, 5vw, 3.4rem)",
    "line-height": 1.08, tracking: -0.018, "italic-on": "last-word", "tail-words": 1,
    alignment: "centred", "line-stagger": 80, "colour-role": "ink", hyphenation: false,
  },
  headlineBand: {
    targets: "section.work [data-headline], section.about [data-headline]", face: "EB Garamond",
    "size-hero": "clamp(2.4rem, 8vw, 5.6rem)", "size-band": "clamp(1.9rem, 5vw, 3.4rem)",
    "line-height": 1.12, tracking: -0.015, "italic-on": "tail-phrase", "tail-words": 2,
    alignment: "left", "line-stagger": 0, "colour-role": "ink", hyphenation: false,
  },

  // ---- the screens that stay alive: percent apertures read off our own photographs
  screen: {
    "request-mode": "in-view-src", "pause-offscreen": true, fit: "cover", "playback-rate": 1,
    "aperture-inset": 7, "corner-radius": 7,
    aperture: [[50, 14, 72, 22], [35, 44, 26, 40]],
    "aperture-mobile": [[50, 16, 66, 22], [38, 42, 38, 40]],
    "screen-tint": "#0be369", "tint-blend": "screen", "tint-alpha": 0.06,
    scanlines: "crt-grid", "scanline-size": 3,
    "glow-spill": true, "breakpoint-variants": true, "click-to-play": false,
    clips: [
      { webm: "assets/matrix.webm", mp4: "assets/matrix.mp4" },
      { webm: "assets/lap.webm", mp4: "assets/lap.mp4" },
    ],
  },

  // ---- hotspot regions over a render: three named parts, one glow each
  hotHero: {
    parts: ["the monitor", "the dial", "the keys"],
    "part-rects": [[50, 15, 74, 24], [72, 66, 24, 20], [28, 88, 38, 16]],
    links: ["#work-1", "#about", "#contact"],
    "glow-colours": ["#0be369", "#63e3ff", "#d17d00"],
    "part-tilt": -2, "glow-size": 1.5, "glow-falloff": 0.5,
    "ramp-in": 0.18, "ramp-out": 0.4, "ramp-easing": "ease-out", "glow-blend": "screen",
    "cursor-swap": true, "cursor-mode": "css-cursor-url", "min-hit-area": 36,
    "focus-ring": "accent-ring", "hint-part": "none", "tap-mode": "glow-then-navigate",
  },
  hotWork: {
    parts: ["the left body", "the lens plate", "the folding bellows"],
    "part-rects": [[21, 60, 34, 50], [45, 42, 30, 44], [78, 46, 34, 60]],
    links: ["#work-1", "#work-3", "#about"],
    "glow-colours": ["#d17d00", "#0be369", "#63e3ff"],
    "part-tilt": -4, "glow-size": 1.45, "glow-falloff": 0.55,
    "ramp-in": 0.18, "ramp-out": 0.4, "ramp-easing": "ease-out", "glow-blend": "screen",
    "cursor-swap": true, "cursor-mode": "css-cursor-url", "min-hit-area": 36,
    "focus-ring": "accent-ring", "hint-part": "first-part-lit", "tap-mode": "glow-then-navigate",
  },

  // ---- the contact band: links painted onto the device, legends in the pixel face
  bank: {
    legends: ["home", "work", "cv", "film", "@", "hire me", "call me", "print", "notes"],
    "key-grid": "3x3", "key-size": 8,
    "key-anchors": [[20, 46], [33, 46], [46, 46], [20, 62], [33, 62], [46, 62], [20, 78], [33, 78], [46, 78]],
    "key-anchors-phone": [[16, 42], [30, 42], [44, 42], [16, 56], [30, 56], [44, 56], [16, 70], [30, 70], [44, 70]],
    targets: ["#hero", "#work-1", "#about", "#work-2",
              "mailto:hello@motion-desk.test", "mailto:hire@motion-desk.test",
              "mailto:call@motion-desk.test", "#work-3", "#about"],
    "legend-face": "Silkscreen", "legend-size": 0.7,
    "key-colours": ["#ffffff", "#63e3ff", "#d17d00", "#e369a8", "#63a0e3"],
    "tinted-keys": [1, 5],
    "press-feedback": "colour-step",
    "status-line": "Available for work", "status-face": "Silkscreen", "status-at": [40, 10],
    "indicator-lamp": true, "lamp-blink-period": 2,
    "led-strip": [{ webm: "assets/strip.webm", mp4: "assets/strip.mp4" }],
    "strip-at": [40, 17, 22, 2.6],
    "min-hit-area": 42, "focus-ring-colour": "#0be369",
    "bloom-below": false, "per-breakpoint-keys": true,
    "container-selector": "[data-keybank]",
  },
};

const $ = (sel, root = document) => root.querySelector(sel);

async function main() {
  // our own photographs, picked from the kit's catalogue by tag and tone
  const [hero] = await photos({ n: 1, tags: ["monitor"], tone: "dark", w: 1400, h: 780, seed: 1 });
  const [desk] = await photos({ n: 1, tags: ["laptop"], tone: "dark", w: 1200, h: 900, seed: 1 });
  const [cams] = await photos({ n: 1, tags: ["vintage cameras"], tone: "dark", w: 1200, h: 900, seed: 1 });
  const [bench] = await photos({ n: 1, tags: ["piano keys"], tone: "dark", w: 1200, h: 860, seed: 1 });
  const [keys] = await photos({ n: 1, tags: ["typewriter"], tone: "dark", w: 1400, h: 900, seed: 1 });
  const printed = await photos({ n: 1, tags: ["hand tools"], tone: "dark", w: 1200, h: 900, seed: 1 });

  document.querySelectorAll(".band.hero .frame img").forEach((i) => (i.alt = "a dark desk flat-lay: a monitor, a dial and a keyboard"));
  // the page owns its picture slots; the modules measure against them
  $(".hero .frame img").src = hero.src;
  $("#work-1 .frame img").src = desk.src;
  $("#work-2 .frame img").src = cams.src;
  $("#work-3 .frame img").src = printed[0].src;
  $(".about .frame img").src = bench.src;
  $(".contact .device img").src = keys.src;

  // 1. one Lenis for the whole document
  const lenis = await scrollFx.mount(document.body, CONFIG.scroll);
  // 2. the pinned panel, above everything, marking where the reader is
  const nav = await chrome.mount(document.body, CONFIG.chrome);
  // 3. one colour disc per band, inflated as the band arrives
  const wash = await bloom.mount(document.body, CONFIG.bloom);
  // 4. the live screens, requested only once their band is in view
  const screens = await screenLoop.mount(document.body, {
    ...CONFIG.screen,
    render: [
      { src: hero.src, alt: "a dark desk flat-lay: a monitor whose screen is quietly running" },
      { src: desk.src, alt: "an open laptop on a wooden table, its screen quietly running" },
    ],
  });
  // 5. hotspot regions: two renders, three named parts each
  const hotA = await hotspots.mount($(".hero .frame"), CONFIG.hotHero);
  const hotB = await hotspots.mount($("#work-2 .frame"), CONFIG.hotWork);
  // 6. the contact band's keycap bank
  const bank = await keybank.mount($("#contact"), CONFIG.bank);
  // 7. the type treatment: hero line, band headings
  const heroType = await headline.mount(document.body, CONFIG.headlineHero);
  const bandType = await headline.mount(document.body, CONFIG.headlineBand);
  // 8. last: the shared appear cue, so nothing lands before its parked state is in place
  const reveal = await appear.mount(document.body, CONFIG.appear);

  ready();
  return { lenis, nav, wash, screens, hotA, hotB, bank, heroType, bandType, reveal };
}

const page = await main();
