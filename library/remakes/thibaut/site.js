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
    discs: 1, "disc-colour": "#0be369", "colour-roles": ["#00906a", "#b06a10", "#5b5bd0"], "disc-size": 60, "disc-offset-y": 0,
    "peak-alpha": 0.6, "mid-stop": 0.4, shape: "radial-gradient", "grow-from": 0.2, "grow-duration": 1.4, "grow-easing": "expo-out",
    breathe: 0.04, "breathe-seconds": 7, parallax: 0.08, "pointer-lean": 18, grain: true, "grain-strength": 0.2,
  },
  appear: { preset: "lift-up", "perspective-distance": 1200, lift: 150, "phone-lift": 60, tilt: -24, "appear-duration": 1, "appear-easing": "expo-out", stagger: 80 },
  headline: { "size-hero": "clamp(3.2rem, 8.2vw, 9.5rem)", "size-band": "clamp(2.2rem, 4vw, 4.6rem)", "line-height": 1.06, tracking: -0.01, alignment: "centred", arrival: "mask-rise", "arrival-seconds": 1.1, "line-stagger": 90, "tail-delay": 160, "hover-lean": 8 },
  // ---- the screens that stay alive, laid in by their four corners (read off our own renders)
  screen: { fit: "cover", "clip-blend": "screen", brightness: 1.15, scanlines: "horizontal-lines", "scanline-strength": 0.3, vignette: 0.4, "glow-spill": true, "glow-colour": "from-clip", "glow-strength": 0.35, "glow-size": 1.35, "power-on": "crt" },
  hot: {
    parts: ["Shutter dial", "Rangefinder window", "Lens"], details: ["One thousandth, if it is in the mood.", "Two ghosts of everything, until they agree.", "Fifty millimetres and a fingerprint."],
    "glow-colours": ["#d17d00", "#63e3ff", "#0be369"], affordance: "glow-disc", "glow-size": 1.7, "glow-falloff": 0.3, "glow-blend": "plus-lighter", "glow-follow": 0.3, label: "chip", "cursor-mode": "crosshair", "hint-part": "pulse-in-turn", "hint-seconds": 2.4, "focus-ring": "accent-ring",
  },
  bank: {
    legends: ["HOME", "FS", "REEL", "@", "HIRE US", "TOP", "CALL US", "NB", "WK"], targets: ["#hero", "#work-2", "#work-1", "mailto:hello@motion-desk.test", "mailto:hire@motion-desk.test", "#hero", "tel:+440000000", "#about", "#work-3"],
    hints: ["Back to the tube", "The film shelf", "The motion kit", "One email, one reply", "Two weeks free in March", "Back to the tube", "Before eleven, please", "What we actually do", "The bench years"],
    spans: [2, 1, 1, 1, 2, 1, 2, 1, 1], columns: 4, "key-height": 78, gap: 5, "cap-colour": "#232327", "cap-ink": "#f4f4f0", "bed-colour": "#08080a", "tinted-keys": [1, 2, 3, 7, 8], "key-colours": ["#9fcdf0", "#e0345f", "#cdb186", "#e79bd3", "#2f4bf0"], "legend-align": "centre", travel: 12, "cap-taper": 9, "release-spring": 0.6, "legend-size": 0.28, "status-line": "Available for work", "lamp-colour": "#0be369", "show-codes": false,
  },
};

const $ = (sel, root = document) => root.querySelector(sel);

async function main() {
  // our own renders and cut-outs, on the black ground with no frame around them
  const stills = await (await fetch(asset("stills/manifest.json"))).json(), still = (id) => stills.find((x) => x.id === id);
  const tv = still("desk_monitor_cut"), lap = { ...still("shelf_laptop_cut"), screen: [[30.9, 3.9], [63.8, 4.3], [63.6, 31.3], [31.4, 31.4]] }, [camera, video, box] = await cutouts({ ids: ["camera_01", "vintage_video_camera", "boombox"] });
  const loops = await clips({ ids: ["screen_scope", "screen_roll"] });
  const put = (sel, src) => { const i = $(sel); i.src = src; return i.decode().catch(() => {}); };
  await Promise.all([put(".hero .frame img", asset(tv.file)), put("#work-1 .frame img", asset(lap.file)), put("#work-2 .frame img", camera.src), put("#work-3 .frame img", video.src), put(".about .frame img", box.src)]);

  const lenis = await scrollFx.mount(document.body, CONFIG.scroll);
  const nav = await chrome.mount(document.body, CONFIG.chrome);
  const wash = await bloom.mount(document.body, CONFIG.bloom);
  const screens = await screenLoop.mount(document.body, { ...CONFIG.screen, aperture: [tv.screen, lap.screen], clips: loops.map((c) => ({ mp4: c.mp4 })), poster: loops.map((c) => c.poster) });
  const hot = await hotspots.mount($("#work-2 .frame"), { ...CONFIG.hot, "part-rects": [[73, 13, 9, 11], [27, 20, 10, 10], [66, 40, 25, 36]] });
  const bank = await keybank.mount($("#contact"), CONFIG.bank); scope($(".scope canvas"));
  const heroType = await headline.mount(document.body, { ...CONFIG.headline, targets: '[data-headline="hero"]', "italic-on": "last-word" });
  const bandType = await headline.mount(document.body, { ...CONFIG.headline, targets: '[data-headline="band"]', alignment: "left", "italic-on": "none" });
  const reveal = await appear.mount(document.body, { ...CONFIG.appear, targets: "[data-appear]:not([data-headline])" });

  ready();
  return { lenis, nav, wash, screens, hot, bank, heroType, bandType, reveal };
}

// the round tube: one beam that draws our mark over and over, with the phosphor's fade
function scope(cv) {
  const c = cv.getContext("2d"), W = cv.width, H = cv.height, P = [[.1, .5], [.26, .5], [.32, .74], [.36, .26], [.5, .62], [.64, .26], [.68, .74], [.74, .5], [.9, .5]].map(([x, y]) => [x * W, y * H]), L = P.slice(1).map((p, i) => Math.hypot(p[0] - P[i][0], p[1] - P[i][1])), all = L.reduce((a, b) => a + b);
  const at = (d) => { for (let i = 0; i < L.length; i++) { if (d <= L[i]) return [P[i][0] + (P[i + 1][0] - P[i][0]) * d / L[i], P[i][1] + (P[i + 1][1] - P[i][1]) * d / L[i]]; d -= L[i]; } return P.at(-1); };
  let d = 0, seen = false, on = 0; const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const line = (from, to) => { c.strokeStyle = "#7dff5a"; c.lineWidth = 4; c.lineCap = c.lineJoin = "round"; c.shadowColor = "#4dff3a"; c.shadowBlur = 18; c.beginPath(); for (let x = from; x <= to; x += 3) { const q = at(x); x === from ? c.moveTo(...q) : c.lineTo(...q); } c.stroke(); };
  if (still) { line(0, all); return; }
  new IntersectionObserver((e) => { const was = seen; seen = e[0].isIntersecting; if (seen && !was) { on = performance.now(); requestAnimationFrame(tick); } }).observe(cv);
  function tick(t) { if (!seen) return; const dt = Math.max(0, Math.min(50, t - on)); on = t; c.shadowBlur = 0; c.globalCompositeOperation = "destination-out"; c.fillStyle = `rgba(0,0,0,${dt * .0011})`; c.fillRect(0, 0, W, H); c.globalCompositeOperation = "source-over"; const n = d + dt * .9; line(d, Math.min(n, all)); d = n > all + 250 ? 0 : n; requestAnimationFrame(tick); }
}

const page = await main();
