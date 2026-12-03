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
    "trademark-mark": true, "bar-links": ["PROJECTS", "EDITIONS", "STUDIO"],
    "corner-statement": "\u00a9 2026", "bar-link-tone": "ink", "link-case": "uppercase", "bar-wordmark-face": "micro", "invert-with-section": false,
    inset: 40, "clear-band": 96, "hit-area": 36,
  },
  scroll: { multiplier: 0.1, "wheel-speed": 1, "touch-enabled": false, easing: "expo.out", offset: 0,
    "anchor-mode": "eased", "velocity-output": true },
  stage: { "stack": true, "band-hold": 0.55, "stage-hold": 0, "stage-exit": "stay-painted", "band-exit": "sink", "exit-amount": 0.35,
    enter: "slide", radius: 0, shadow: 0.5, "z-stage": 1, "z-bands": 2 },
  trail: { spacing: 130, "tile-size": 150, "pool-size": 32, "image-count": 12, "visible-for": 1700,
    "out-duration": 900, "out-scale": 0.8, lag: 0.1, blur: 4, tilt: 7, grain: 4, "hide-cursor": true,
    "trail-region": "one-layer", "park-when-offscreen": true, "hard-cap": 10, "z-climb": true,
    "tile-assets": "baked-grain-images" },
  reveal: { "trigger-mode": "appear-once", "appear-at": 0.02, "blob-count": 6, "blob-spread": 0.8, "lobe-size": 0.62, "soft-min-blend": 0.2,
    "wobble-amplitude": 0.1, "noise-octaves": 3, "grow-exponent": 0.8, duration: 1.3, easing: "in-out", edge: "sharp", lip: 40, greyscale: 1, contrast: 1.08, grain: 0.06 },
  scrub: { travel: "entering", "from-scale": 1, "to-scale": 1.08, "wrapper": "none", "composite-cap": 1.2, "spring-stiffness": 215, "spring-damping": 22 },
  caption: { size: 2.3, "size-min": 26, "size-max": 46, colour: "#ff4a10", weight: 600, tracking: -0.04, split: "edges", vertical: 50, "edge-inset": 2.8, case: "uppercase", travel: 34, "marker-size": 104, "middle-gap": 16,
    "contrast-strategy": "none", arrival: "rise", "arrival-at": 0.4, "arrival-duration": 1, "half-delay": 0.16, "marker-icon": "folder", "marker-colour": "#6ed4fb" },
  foot: { "bracket-style": "square", "label-size": 15, "link-size": 21, "label-fade": 0.7, gutter: 28, "edge-inset": 24, pad: 64, "panel-top": "band", "band-height": 12,
    "band-colour": "#6a6a6a", hover: "bracket", "dim-others": 0.35, reveal: "rise", phone: "two-by-two" },
};

document.body.classList.add("js-on");

/* ---- photographs: the kit's picsum catalogue, chosen in the studied tone (dark, greyscale-ready) ---------- */
const pick = async (ids, w, h) => { const all = await photos({ n: 2000, w, h, seed: 1 }); return ids.map((id) => all.find((p) => p.id === String(id))).filter(Boolean); };
const tiles = await pick([189, 239, 35, 152, 41, 407, 159, 433, 400, 40, 139, 39], 300, 300), insets = await pick([40, 239, 433], 2000, 1250);   // close subjects that fill the frame

await Promise.race([Promise.all(insets.map((p) => { const i = new Image(); i.crossOrigin = "anonymous"; i.src = p.src; return i.decode().catch(() => {}); })), new Promise((r) => setTimeout(r, 2500))]);   // poured the moment a band shows, so fetched first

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

/* ---- bands: a photograph poured through an organic mask, scaled by a spring, one sentence split across it ------- */
const bands = [...document.querySelectorAll(".band")];
const CAPTIONS = [["ink remembers", "every press.", "pressroom"], ["paper keeps", "its teeth.", "paper"], ["a studio holds", "its hour.", "hours"]];
const blobs = [], scrubs = [], captions = [];
for (let i = 0; i < bands.length; i++) {
  blobs.push(await blob.mount(bands[i].querySelector(".band-reveal"), { ...CONFIG.reveal, seed: 3 + i * 5, src: insets[i].src }));
  scrubs.push(await scrub.mount(bands[i], { ...CONFIG.scrub, targets: [bands[i].querySelector(".images-wrapper")] }));
  captions.push(await caption.mount(bands[i], { ...CONFIG.caption, "line-a": CAPTIONS[i][0], "line-b": CAPTIONS[i][1], marker: CAPTIONS[i][2] }));
}
document.querySelectorAll(".slide-mark").forEach((m, i) => { m.id = CAPTIONS[i][2]; });      // what the foot's links land on

/* ---- foot: the bracketed index panel and the legal row ---- */
const footEl = document.querySelector(".foot");
await footer.mount(footEl, { ...CONFIG.foot, legal: "© 2026 Kiln Studio", "legal-links": ["Terms of service", "Privacy"], columns: [
  { label: "kiln", links: [{ text: "Pressroom", href: "#pressroom" }, { text: "Paper", href: "#paper" }, { text: "Hours", href: "#hours" }] },
  { label: "social", links: ["Mastodon", "Are.na", "Newsletter"] },
  { label: "reach", dot: true, links: ["Book a call", "Write to us", "Visit on Friday"] },
  { label: "place", links: [{ text: "Lisbon", href: null }, { text: "Rua do Forno 9", href: null }, "Studio kit"] } ] });

/* credits for the photographs the page is served with, in the kit's own convention */
const credit = document.createElement("p");
credit.className = "credits";
credit.textContent = "Photographs, via picsum: " + [...tiles, ...insets].map((p) => `${p.id} (${p.author})`).join(" \u00b7 ");
footEl.appendChild(credit);

/* one handle object the page (and a worker checking it) can read without scraping the DOM */
window.jevRemake = { chrome: chromeHandle, scroll: scrollHandle, stage: stageHandle, trail: trailHandle,
  blobs, scrubs, captions, photos: { tiles, insets } };
ready();
