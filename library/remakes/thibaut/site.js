// library/remakes/thibaut/site.js
// One template (black-hardware-render-bands) filled with library feature modules and knob values tuned against
// workspace/probe/thibaut/. Everything on the page - copy, photographs, clips, fonts - is ours; the studied
// portfolio's name, text, artwork and code are not used, and no feature code is bundled here.
import { asset, clips, cutouts, ready } from "../../demo-kit/kit.js";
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
    discs: 1, "disc-colour": "#0be369", "colour-roles": ["#0be369", "#d17d00", "#63e3ff"], "disc-size": 60, "disc-offset-y": 0,
    "peak-alpha": 0.6, "mid-stop": 0.4, shape: "radial-gradient", "grow-from": 0.2, "grow-duration": 1.4, "grow-easing": "expo-out",
    breathe: 0.04, "breathe-seconds": 7, parallax: 0.08, "pointer-lean": 18, grain: true, "grain-strength": 0.2,
  },
  appear: { preset: "lift-up", "perspective-distance": 1200, lift: 150, "phone-lift": 60, tilt: -24, "appear-duration": 1, "appear-easing": "expo-out", stagger: 80 },
  headline: { "size-hero": "clamp(3.4rem, 9.4vw, 11rem)", "size-band": "clamp(2.2rem, 4.6vw, 5rem)", "line-height": 0.98, tracking: -0.025, alignment: "left", arrival: "mask-rise", "arrival-seconds": 1.1, "line-stagger": 90, "tail-delay": 160, "hover-lean": 8 },
  // ---- the screens that stay alive, laid in by their four corners (read off our own renders)
  screen: { fit: "cover", "clip-blend": "screen", brightness: 1.15, scanlines: "horizontal-lines", "scanline-strength": 0.3, vignette: 0.4, "glow-spill": true, "glow-colour": "from-clip", "glow-strength": 0.35, "glow-size": 1.9, "power-on": "crt" },
  hot: {
    parts: ["Shutter dial", "Rangefinder window", "Lens"], details: ["One thousandth, if it is in the mood.", "Two ghosts of everything, until they agree.", "Fifty millimetres and a fingerprint."],
    "glow-colours": ["#d17d00", "#63e3ff", "#0be369"], affordance: "glow-disc", "glow-size": 1.7, "glow-falloff": 0.3, "glow-blend": "plus-lighter", "glow-follow": 0.3, label: "leader", "label-length": 60, "cursor-mode": "crosshair", "hint-part": "pulse-in-turn", "hint-seconds": 2.4, "focus-ring": "accent-ring",
  },
  bank: {
    legends: ["Write to us", "Work", "Film", "Notes", "Call", "Hire", "About", "Home"], targets: ["mailto:hello@motion-desk.test", "#work-1", "#work-2", "#work-3", "tel:+440000000", "mailto:hire@motion-desk.test", "#about", "#hero"],
    hints: ["One email. One reply.", "Three jobs, in order.", "The shelf of dead machines.", "The bench years.", "Before eleven, please.", "Two weeks free in March.", "What we actually do.", "Back to the tube."],
    spans: [2, 1, 1, 1, 1, 1, 1, 2], columns: 5, "key-height": 96, gap: 10, "cap-colour": "#2a2b2d", "cap-ink": "#f4f4f0", "bed-colour": "#0a0a0a", "tinted-keys": [0, 5], "key-colours": ["#0be369", "#d17d00"], travel: 9, "release-spring": 0.6, "legend-size": 0.18, "status-line": "Available for work", "lamp-colour": "#0be369",
  },
};

const $ = (sel, root = document) => root.querySelector(sel);

async function main() {
  // our own renders and cut-outs, on the black ground with no frame around them
  const stills = await (await fetch(asset("stills/manifest.json"))).json(), still = (id) => stills.find((x) => x.id === id);
  const tv = still("tv_wood_cut"), lap = still("laptop_beige_cut"), [camera, video, box] = await cutouts({ ids: ["camera_01", "vintage_video_camera", "boombox"] });
  const loops = await clips({ ids: ["screen_scope", "screen_roll"] });
  const put = (sel, src) => { const i = $(sel); i.src = src; return i.decode().catch(() => {}); };
  await Promise.all([put(".hero .frame img", asset(tv.file)), put("#work-1 .frame img", asset(lap.file)), put("#work-2 .frame img", camera.src), put("#work-3 .frame img", video.src), put(".about .frame img", box.src)]);

  const lenis = await scrollFx.mount(document.body, CONFIG.scroll);
  const nav = await chrome.mount(document.body, CONFIG.chrome);
  const wash = await bloom.mount(document.body, CONFIG.bloom);
  const screens = await screenLoop.mount(document.body, { ...CONFIG.screen, aperture: [tv.screen, lap.screen], clips: loops.map((c) => ({ mp4: c.mp4 })), poster: loops.map((c) => c.poster) });
  const hot = await hotspots.mount($("#work-2 .frame"), { ...CONFIG.hot, "part-rects": [[78, 9, 10, 12], [27, 20, 10, 10], [66, 40, 25, 36]] });
  const bank = await keybank.mount($("#contact"), CONFIG.bank);
  const heroType = await headline.mount(document.body, { ...CONFIG.headline, targets: '[data-headline="hero"]', "italic-on": "last-word" });
  const bandType = await headline.mount(document.body, { ...CONFIG.headline, targets: '[data-headline="band"]', "italic-on": "tail-phrase", "tail-words": 2 });
  const reveal = await appear.mount(document.body, { ...CONFIG.appear, targets: "[data-appear]:not([data-headline])" });

  ready();
  return { lenis, nav, wash, screens, hot, bank, heroType, bandType, reveal };
}

const page = await main();
