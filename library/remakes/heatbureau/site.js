// library/remakes/heatbureau/site.js
// One Lenis + one GSAP for the page, every effect mounted from its feature module, every value tuned in CONFIG
// against workspace/probe/heatbureau/. No effect code here: a fix to a feature reaches this page the moment it
// lands in the feature.
import { fonts, photos, ready, reducedMotion, coarsePointer } from "../../demo-kit/kit.js";
import * as chrome from "../../features/pinned-corner-chrome/feature.js";
import * as stageSystem from "../../features/sticky-stage-slide-over/feature.js";
import * as trail from "../../features/cursor-image-trail/feature.js";
import * as scroll from "../../features/smooth-scroll-lerp/feature.js";
import * as blob from "../../features/blob-reveal/feature.js";
import * as scrub from "../../features/scroll-scrub-spring-scale/feature.js";
import * as caption from "../../features/split-accent-caption/feature.js";
import * as footer from "../../features/bracketed-label-columns/feature.js";

/* ---- CONFIG: the knob values that match the studied page (see recipe.yaml for the same table) ------------- */
const CONFIG = {
  palette: { bg: "#202020", ink: "#eeede4", accent: "#f54304", "accent-alt": "#6ed4fb", muted: "#535353" },
  chrome: {
    "chrome-shape": "full-width-bar", "bar-height": 64, "bar-wordmark": "KILN STUDIO",
    "trademark-mark": true, "bar-links": ["Projects", "Editions", "Studio"],
    "corner-statement": "\u00a9 2026", "bar-link-tone": "ink", "bar-wordmark-face": "micro", "invert-with-section": false,
    inset: 24, "clear-band": 96, "hit-area": 36,
  },
  scroll: { multiplier: 0.1, "wheel-speed": 1, "touch-enabled": false, easing: "lerp", offset: 0,
    "anchor-jump-bypass": true, "velocity-output": true },
  stage: { "band-count": 3, "stage-height": "100vh", "band-height": "100vh", "z-stage": 1, "z-bands": 2,
    "appear-delay": 0.4, "appear-duration": 0.8, "appear-from": 0.001, "appear-ease": "cubic-bezier(.44,0,.56,1)",
    "cropped-edges": true, "anchor-padding": true, "band-marker": false, "scroll-length": 4.6 },
  trail: { spacing: 26, "tile-size": 150, "pool-size": 32, "image-count": 12, "visible-for": 620,
    "out-duration": 400, "out-scale": 0.8, lag: 0.1, blur: 4, tilt: 7, grain: 4, "hide-cursor": true,
    "trail-region": "one-layer", "park-when-offscreen": true, "hard-cap": 10, "z-climb": true,
    "tile-assets": "baked-grain-images" },
  reveal: { "blob-count": 6, "blob-spread": 0.42, "lobe-size": 0.5, "wobble-amplitude": 0.18,
    "noise-octaves": 2, "noise-frequencies": [3, 7, 13], "soft-min-blend": 0.08, "grow-exponent": 2.5,
    "max-radius": "half-diagonal", edge: "hard-step", "trigger-mode": "appear-once", direction: "open",
    duration: 2, delay: 0, replay: false, easing: "power2.out", "plane-segments": 128, fov: 35,
    "pixel-ratio-cap": 2, "idle-when-complete": true, "poster-until-visible": true, "texture-fit": "cover",
    "grain-overlay": false, "full-at-end": true },
  scrub: { "from-scale": 0.84, "to-scale": 1.0, "wrapper-scale": { from: 1, to: 1.06 }, "composite-cap": 1.08,
    travel: "full-traverse", "per-item-progress": true, "item-offset": 6, "spring-stiffness": 215,
    "spring-damping": 100, overshoot: 0.06, "curve-samples": 40, "fallback-ease": "cubic-bezier(.44,0,.56,1)",
    "reseed-on-reversal": true, "scroll-source": "native-scrollY", "write-as": "inline-transform",
    "value-axis": "scale", "offscreen-hold": true, "initial-state": "computed-for-position", "motion-blur": 0 },
  caption: { size: "clamp(2.2rem, 6vw, 4.5rem)", "colour-role": "accent", case: "lowercase", tracking: -0.02,
    weight: 600, "middle-gap": 30, baseline: "shared-baseline", "vertical-anchor": "centre",
    "contrast-strategy": "flatten-photo", "photo-tone": "greyscale", "scrim-opacity": 0.28,
    "scrim-shape": "bottom-gradient", "blend-mode": "normal", arrival: "per-half-fade-rise",
    "arrival-delay": 0.16, "arrival-duration": 0.6, "scrub-with-band": false, "edge-inset": 24,
    "overlap-image": 0, "phone-stack": "stack-centred", "section-marker": true, "marker-size": 30,
    "marker-icon": "folder" },
  foot: { columns: 4, labels: ["kiln", "social", "reach", "place"], "bracket-style": "square",
    "links-per-column": 3, "label-size": 13, "link-size": 13, "label-tone": "muted", "link-case": "uppercase",
    "label-tracking": -0.02, "line-gap": 1.8, gutter: 28, "edge-inset": 24, "panel-top": "tonal-band",
    "divider-height": 12, "legal-row": true, "hover-treatment": "underline-grow", "hover-rule-thickness": 1,
    "hit-area": 34, "status-dot": false, "dot-size": 8, "phone-layout": "two-by-two", "panel-colour": "page-bg" },
};

document.body.classList.add("js-on");

/* ---- photographs: the kit's picsum catalogue, chosen in the studied tone (dark, greyscale-ready) ---------- */
const [tiles, backdrops, insets] = await Promise.all([
  photos({ n: 12, category: "people", tone: "dark", w: 300, h: 300, seed: 7 }),
  photos({ n: 3, category: "sky", tone: "light", w: 1800, h: 1000, seed: 31 }),   /* a lighter plate: the frame around the inset must read as a different picture */
  photos({ n: 3, category: "architecture", tone: "dark", w: 1200, h: 1000, seed: 4 }),
]);

/* ---- chrome: one opaque bar pinned for the whole document, mark left, menu centred, statement at the end ---- */
const chromeHandle = await chrome.mount(document.body, CONFIG.chrome);
/* the bar publishes its own height as --chrome-measured and carries [data-chrome] for the other features */

/* ---- scroll: one Lenis for the page; the studied page eased the wheel with damping maths, no Lenis -------- */
const scrollHandle = await scroll.mount(document.body, CONFIG.scroll);

/* ---- the stage system: sticky stage, bands absolutely positioned at their flow point, z above the stage ---- */
const stageHandle = await stageSystem.mount(document.body, CONFIG.stage);

/* ---- the stage's cursor: cursor:none over the stage only, and a ribbon of 150 px photographic tiles ------ */
const stageEl = document.querySelector(".stage");
const trailHandle = await trail.mount(stageEl, { ...CONFIG.trail, images: tiles.map((p) => p.src) });

/* ---- bands: one organic-masked quad per band, one split caption, one scroll-scrubbed scale ---------------- */
const bands = [...document.querySelectorAll(".band")];
const CAPTIONS = [
  { a: "ink remembers", b: "every press.", marker: "pressroom" },
  { a: "paper keeps", b: "its teeth.", marker: "paper" },
  { a: "a studio holds", b: "its hour.", marker: "hours" },
];
const blobs = [], scrubs = [], captions = [];
for (let i = 0; i < bands.length; i++) {              /* reveal, caption and scale all belong to one band */
  bands[i].style.setProperty("--band-back", `url("${backdrops[i].src}")`);
  blobs.push(await blob.mount(bands[i].querySelector(".band-reveal"), { ...CONFIG.reveal, src: insets[i].src }));
  scrubs.push(await scrub.mount(bands[i], { ...CONFIG.scrub, targets: ".band-reveal" }));
}

/* a caption belongs to its band's arrival, so it mounts when the band enters view: the half-beat order is
   band, mask, then the sentence - not three animations competing at load. */
const seen = new Set();
const captionIO = new IntersectionObserver(async (entries) => {
  for (const e of entries) {
    if (!e.isIntersecting) continue;
    const band = e.target, i = bands.indexOf(band);
    if (i < 0 || seen.has(i)) continue;
    seen.add(i);
    captions.push(await caption.mount(band, { ...CONFIG.caption, "line-a": CAPTIONS[i].a, "line-b": CAPTIONS[i].b,
      "marker-label": CAPTIONS[i].marker }));
  }
}, { threshold: 0.01 });
bands.forEach((b) => captionIO.observe(b));

/* ---- foot: the bracketed index panel, the legal row, and the mid-tone band above them ---- */
const footEl = document.querySelector(".foot");
await footer.mount(footEl, { ...CONFIG.foot,
  "link-labels": [
    ["Projects", "Editions", "Journal"],
    ["Mastodon", "Are.na", "Newsletter"],
    ["Book a call", "Email", "Visit"],
    ["Lisbon, Portugal", "Open Fridays", "Studio kit"],
  ],
  "copyright-text": "\u00a9 2026 KILN STUDIO. All rights reserved.",
  "legal-links": ["Terms of service", "Privacy"],
});

/* credits for the photographs the page is served with, in the kit's own convention */
const credit = document.createElement("p");
credit.className = "credits";
credit.textContent = "photographs: " + [...tiles, ...backdrops, ...insets].map((p) => `${p.id} (${p.author})`).join(" \u00b7 ");
footEl.appendChild(credit);

/* one handle object the page (and a worker checking it) can read without scraping the DOM */
window.jevRemake = { chrome: chromeHandle, scroll: scrollHandle, stage: stageHandle, trail: trailHandle,
  blobs, scrubs, captions, photos: { tiles, backdrops, insets } };
ready();
