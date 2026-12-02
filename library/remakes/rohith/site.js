// library/remakes/rohith/site.js
// One Lenis (mounted through smooth-scroll-lerp) and one GSAP for the whole page; every effect comes from its
// feature module and is tuned in CONFIG against workspace/probe/rohith/ (see recipe.yaml for the same table).
// The room, the ticker line, the card art and the signal are page content handed to modules as knobs - no effect
// code is duplicated here, so a fix to a feature reaches this page the moment it lands in the feature.
import { photos, ready, reducedMotion, coarsePointer } from "../../demo-kit/kit.js";
import * as scroll from "../../features/smooth-scroll-lerp/feature.js";
import * as parallax from "../../features/framed-parallax-layer-stack/feature.js";
import * as ground from "../../features/grain-seam-melt/feature.js";
import * as tickerMod from "../../features/scroll-direction-marquee/feature.js";
import * as appear from "../../features/perspective-lift-appear/feature.js";
import * as cardMod from "../../features/hover-variant-swap-card/feature.js";
import * as hotspots from "../../features/render-hotspot-glow/feature.js";
import * as bloom from "../../features/bloom-glow-backdrop/feature.js";
import * as chrome from "../../features/lowercase-nav-strip/feature.js";

const q = (s) => document.querySelector(s);

/* ---------------------------------------------------------------------------
   CONFIG: the knob values that match the studied page.
   Measured off the probe at a 1440-wide window: brick course 0-26 px, wall panel to x 118, cream reveal 7 px,
   aperture x 118 -> 1316 and y 26 -> 686 (the studied window reads about 1198 x 668), layer speeds 30 / 35 / 45
   / 70 / 95, the ticker at about 90 px per second, card block 769 x 299 with the big state out 113 px right
   and 143 px up, titles 26 -> 30 px at -0.04em with one letter in #d62222.
--------------------------------------------------------------------------- */
const CONFIG = {
  palette: { bg: "#050505", ink: "#e3e3e3", muted: "#ababab", accent: "#d62222",
             frame: "#d5cebc", "art-line": "#3fa394", wall: "#26262b" },
  scroll:  { multiplier: 0.085, easing: "lerp", "wheel-speed": 1, "touch-enabled": false,
             "anchor-jump-bypass": true, "velocity-output": true },
  chrome:  { links: ["about", "contact"], wordmark: "", glyph: "none", "mode-radio": "none",
             "menu-icon": "none", "search-icon": "none", "link-size": 22, "link-tracking": 0.02, "link-gap": 40,
             "hide-links-under": 0, "hit-area": 44, "icon-size": 22, "anchor-marks": false,
             "current-section-mark": "underline", "dim-unbuilt": false },
  room:    { "layer-count": 11, "speed-back": 30, "speed-front": 95, "speed-unit": 900,
             "speed-ramp": "authored-per-layer", "oversize-x": 3.2, "oversize-y": 2.4,
             "travel-axis": "vertical", "aperture-inset": [10, 118, 214, 118],
             "aperture-inset-phone": [10, 26, 196, 26],  // the bottom band clears the pinned nav row "phone-breakpoint": 899, "aperture-style": "mask-cutout",
             "frame-static": true, "edge-duplicate": false, "pixel-snap": true,
             "back-layer-softness": 0.35, "hover-speed-factor": 1, "idle-drift": 0,
             "enter-preset": "scale-steps", "enter-stagger-ms": 90, "scroll-anchor": "section-top",
             "will-change-count": 4, "phone-layer-drop": 3, "phone-speed-scale": 0.55,
             "image-width-max": 2048, "alpha-format": "webp-alpha", "multiply-layers": 1,
             "scene-labels": false },
  ticker:  { text: "what the hands know before the head does", separator: "      x      ",
             edge: "in-flow", "drive-mode": "own-clock-loop", "cycle-seconds": 16,
             "direction-mode": "always-one-way", duplicates: 4, "font-size": 31, "band-height": 46,
             track: 0.02, case: "none", "pause-when-offscreen": true, colour: "#e3e3e3" },
  reveal:  { preset: "scale-up-soft", "scale-start": 1.06, "appear-duration": 0.7,
             "appear-easing": "ease-out", "perspective-distance": 1100, lift: 40, stagger: 110,
             "observer-threshold": 0.35 },
  cards:   { variants: 2, "card-width": 769, "card-height": 299, "overhang-x": -110, "overhang-y": -143,
             "swap-spring": "mass 1, stiffness 500, damping 60", "nudge-spring": "mass 1, stiffness 400, damping 30",
             "nudge-scale": 1.02, "swap-trigger": "pointerenter", "title-size-small": 26, "title-size-big": 30,
             "title-tracking": -0.04, "accent-letter": "one-letter", "accent-colour": "#d62222",
             "hit-area": 44, "persist-after-tap": true, "keyboard-parity": true,
             "inactive-display": "none", "reveal-with": "none" },
  signal:  { parts: ["the room", "the pieces", "the contact"],
             "part-rects": [[42, 17, 17, 7], [42, 35.4, 17, 7], [42, 53.8, 17, 7]],
             "part-tilt": 0, "glow-colours": ["#c23b3b", "#c9a13c", "#3fa394"],
             "glow-size": 2.1, "glow-falloff": 0.5, "ramp-in": 0.18, "ramp-out": 0.4,
             "ramp-easing": "ease-out", "glow-blend": "screen", "cursor-swap": true,
             "cursor-mode": "css-cursor-url", "min-hit-area": 48, "focus-ring": "accent-ring",
             "hint-part": "none", "tap-mode": "glow-then-navigate", "glow-hold": false,
             // the lenses link into the page itself: each target is a real section id
             links: ["#room", "#pieces", "#contact"] },
  washes:  { discs: 1, "colour-roles": ["#e04c5b", "#32ad38", "#ffffff"], "disc-size": 74,
             "disc-offset-y": -4, "peak-alpha": 0.05, "mid-stop": 0.45, "edge-stop": 1,
             "grow-from": 0.6, "grow-duration": 0.7, blend: "normal", grain: false, parallax: 0.04,
             "ride-fixed": "per-band-absolute", "band-overrides": [{ target: "[data-bloom]", discs: 2,
               "disc-offset-y": 12, "peak-alpha": 0.045 }] },
  melt:    { "grain-step": 130, "grain-opacity": 0.032, "grain-segment-height": 1200, "grain-blend": "normal",
             "grain-above-type": false, "grain-fixed": false, "melt-bands": 4, "melt-height": 320,
             "melt-colour": "#050505", "melt-stops": "0 1, 15 0.15, 53 0.53, 100 1",
             "melt-direction": "fade-down", "melt-targets": "[data-melt]", "melt-layer": "section-pseudo-element",
             "multiply-layers": 1, "blend-on-layers": true, "banding-guard": true,
             "text-guard": "melt-under-text-only", "phone-melt-height": 200 },
};

/* ---------- the room: our own line art, authored on one oversized canvas ----------------
   4608 x 1913 is the composition canvas (3.2 x the aperture width, 2.4 x its height); every layer is the
   same canvas so the stack stays registered, and the aperture crops it. The scene is a studio corner: wall
   dressing and props at the back, furniture in the middle, figures at the front, a sticker plate nearest. */
const W = 4608, H = 2160, GROUND = 1408;   // 4608x2160 matches the 3.2 x 2.4 layer box at 1440x900 (the studied page's 4614x2133)
const LINE = "#141418";
const PAL = { wall: "#cfc7b6", wall2: "#c2b9a6", floor: "#b3aa98", cream: "#e8e1d2", olive: "#7b8060",
  denim: "#5a6d84", brick: "#9c5148", mustard: "#bd9a3c", pink: "#b57f7f", grey: "#8b8b92",
  teal: "#4a8478", dark: "#2a2a2e", paper: "#efe8db" };   /* muted about a third: the studied scene is painted
  and desaturated, not flat primaries; the page's own #3fa394 stays only on the drawn signal at the foot */

const shape = (d, f, sw = 6) => `<path d="${d}" fill="${f}" stroke="${LINE}" stroke-width="${sw}" stroke-linejoin="round"/>`;
const rect = (x, y, w, h, f, sw = 6, rx = 8) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${f}" stroke="${LINE}" stroke-width="${sw}"/>`;
const disc = (x, y, r, f, sw = 6) =>
  `<circle cx="${x}" cy="${y}" r="${r}" fill="${f}" stroke="${LINE}" stroke-width="${sw}"/>`;
const line = (d, sw = 6, col = LINE) => `<path d="${d}" fill="none" stroke="${col}" stroke-width="${sw}" stroke-linecap="round"/>`;
const stroke4 = (d, f, sw = 4) => shape(d, f, sw);

// a flat cartoon figure built from primitives: (x = centre, y = feet, h = height)
function figure(x, y, h, cloth, skin = "#d8a884", opts = {}) {
  // one human, drawn as a costume of flat shapes with a shade side - head, hair or hood,
  // a face (glasses and/or beard), a torso with a collar and a darker side panel, arms, legs, feet.
  const hw = h * 0.13, hy = y - h * 0.78, hr = h * 0.105;
  const dark = (c) => c === PAL.olive ? "#5f6348" : c === PAL.denim ? "#465367"
    : c === PAL.brick ? "#7c3f38" : "#3a3a44";
  const head = disc(x, y - h * 0.86, hr, skin, 5);
  const hair = opts.hair
    ? shape(`M${x - hr * 1.02} ${y - h * 0.88} q ${hr * 0.2} -${hr * 1.5} ${hr * 2.05} -${hr * 0.2}
      q -${hr * 0.5} ${hr * 0.55} -${hr * 2.05} ${hr * 0.2} z`, opts.hair, 4) : "";
  const hood = opts.cap
    ? line(`M${x - hr * 1.3} ${y - h * 0.9} q ${hr * 1.3} -${hr * 1.6} ${hr * 2.6} 0`, h * 0.03, cloth)
      + rect(x - hr * 1.1, y - h * 0.94, hr * 2.2, hr * 0.6, cloth, 4) : "";
  const face = (opts.eyes ? line(`M${x - hr * 0.55} ${y - h * 0.865} h ${hr * 0.34}
      M${x + hr * 0.22} ${y - h * 0.865} h ${hr * 0.34}`, Math.max(2, h * 0.012), PAL.dark)
      + disc(x - hr * 0.38, y - h * 0.865, hr * 0.3, "none", Math.max(2, h * 0.012), PAL.dark)
      + disc(x + hr * 0.39, y - h * 0.865, hr * 0.3, "none", Math.max(2, h * 0.012), PAL.dark) : "")
    + (opts.beard ? shape(`M${x - hr * 0.72} ${y - h * 0.83} q ${hr * 0.72} ${hr * 1.05} ${hr * 1.44} 0
      q -${hr * 0.3} ${hr * 0.3} -${hr * 1.44} 0 z`, opts.beard, 3) : "");
  const torso = shape(`M${x - hw} ${hy} h ${hw * 2} v ${h * 0.42} h ${-hw * 2} z`, cloth, 5)
    + shape(`M${x + hw * 0.34} ${hy + h * 0.02} h ${hw * 0.66} v ${h * 0.4} h ${-hw * 0.66} z`, dark(cloth), 0);
  const collar = line(`M${x - hw * 0.42} ${hy + h * 0.012} q ${hw * 0.42} ${h * 0.05} ${hw * 0.84} 0`,
    Math.max(2, h * 0.014), dark(cloth));
  const legs = rect(x - hw * 0.9, y - h * 0.36, hw * 0.8, h * 0.36, opts.tone || PAL.denim, 5, 6)
    + rect(x + hw * 0.1, y - h * 0.36, hw * 0.8, h * 0.36, opts.tone || PAL.denim, 5, 6);
  const feet = rect(x - hw * 1.05, y - h * 0.02, hw * 0.95, h * 0.035, PAL.dark, 4, 3)
    + rect(x + hw * 0.05, y - h * 0.02, hw * 1.0, h * 0.035, PAL.dark, 4, 3);
  const arms = line(`M${x - hw} ${hy + h * 0.05} l -${h * 0.1} ${h * 0.24}`, h * 0.055, skin)
    + line(`M${x + hw} ${hy + h * 0.05} l ${h * 0.11} ${h * 0.2}`, h * 0.055, skin)
    + line(`M${x - hw} ${hy + h * 0.05} l -${h * 0.04} ${h * 0.1}`, h * 0.07, cloth)
    + line(`M${x + hw} ${hy + h * 0.05} l ${h * 0.045} ${h * 0.08}`, h * 0.07, cloth);
  return `<g>${hood}${hair}${head}${face}${collar}${torso}${legs}${feet}${arms}</g>`;
}

function svgLayer(inner) {   // one transparent layer of the scene, all authored on the same canvas
  // preserveAspectRatio="none": the module maps the pack 1:1 onto the layer box, as the studied page's
  // fit:fill exports do, so every layer stays registered and no letterbox band can appear
  return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" preserveAspectRatio="none">` +
    `<g stroke="${LINE}" stroke-width="6" stroke-linejoin="round" stroke-linecap="round">` + inner + `</g></svg>`);
}
const NOST = (inner) => `<g stroke="none">${inner}</g>`;

// 1 - the far wall, its skirting and the two big posters: the plane that anchors the room. The wall and the
//     floor run the whole canvas so the aperture can never show the page ground through them.
const L1 = svgLayer(
  NOST(`<defs><linearGradient id="g1" x1="0" y1="0" x2="0" y2="1">` +
       `<stop offset="0" stop-color="#d8ceba"/><stop offset=".62" stop-color="#cfc7b6"/>` +
       `<stop offset="1" stop-color="#bdb4a2"/></linearGradient></defs>`) +
  NOST(rect(0, 0, W, 1560, "url(#g1)", 0)) +
  NOST(rect(0, 1560, W, H - 1560, PAL.wall2, 0)) +
  rect(0, 1408, W, 200, PAL.floor, 6) +
  line("M0 1408 h4608", 6) +
  NOST(shape("M1400 1620 q900 -70 1900 0 q-900 110 -1900 0 z", "#00000014", 0)) +
  NOST(`<ellipse cx="1180" cy="1420" rx="220" ry="34" fill="#00000010"/><ellipse cx="3500" cy="1418" rx="240" ry="30" fill="#00000010"/>`) +
  rect(1160, 420, 260, 340, PAL.paper, 6) + rect(1192, 462, 196, 130, PAL.brick, 4) +
  line("M1230 630 h130 M1230 680 h130", 5) +
  rect(1490, 500, 200, 260, PAL.pink, 6) + disc(1590, 620, 44, PAL.paper, 5) +
  disc(3190, 430, 92, PAL.cream, 6) + line("M3190 430 l0 -50 M3190 430 l38 20", 6) +
  rect(3330, 640, 210, 290, PAL.wall2, 5, 4) +
  line("M980 250 h560 M980 300 h470 M980 350 h380", 12, PAL.grey));

// 2 - wall dressing: plank and brackets, a post-it cluster, a painted sign (glyphs, no lettering), a hanging
//     jacket, a record, a shelf with two sneakers and a dropped cord
const L2 = svgLayer(
  rect(2440, 700, 660, 26, PAL.cream, 6) + line("M2520 726 v42 M3020 726 v42", 6) +
  rect(2470, 540, 130, 150, PAL.paper, 5, 2) + rect(2640, 520, 116, 170, PAL.mustard, 5, 2) +
  rect(2800, 566, 104, 122, PAL.cream, 5, 2) + rect(2960, 505, 100, 110, PAL.teal, 5, 2) +
  rect(3100, 570, 96, 100, PAL.olive, 5, 2) +
  rect(2100, 280, 330, 220, PAL.teal, 6, 12) + disc(2215, 390, 48, PAL.paper, 5) +
  line("M2290 390 h118 M2372 362 l32 28 l-32 28", 8) +
  rect(2440, 1180, 420, 26, PAL.cream, 5) +
  shape("M2500 1180 q40 -130 150 -140 q-30 90 -60 140 z", PAL.denim, 5) +
  line("M2560 1050 q40 -34 70 -30", 6) +
  disc(3480, 1060, 74, PAL.dark, 5) + disc(3480, 1060, 20, PAL.cream, 4) +
  shape("M3560 1300 q60 -60 130 -46 q-40 70 -130 46 z", PAL.cream, 5) +
  shape("M3690 1320 q60 -50 120 -40 q-40 60 -120 40 z", PAL.cream, 5) +
  line("M1960 110 v200 q0 34 30 40", 6, PAL.dark) +
  rect(1180, 190, 300, 210, PAL.denim, 6, 4) + line("M1210 250 h240 M1210 310 h240", 5) +
  rect(1560, 150, 220, 300, PAL.mustard, 6, 4) +
  shape("M1880 200 q120 60 90 190 q-120 -40 -90 -190 z", PAL.paper, 5) +
  rect(2700, 170, 260, 190, PAL.paper, 6, 4) + disc(2830, 265, 46, PAL.brick, 5) +
  line("M3060 210 h420", 8, PAL.grey) +
  shape("M3110 218 q40 150 10 230 q-60 -90 -10 -230 z", PAL.denim, 5) +
  shape("M3240 220 q34 140 6 216 q-52 -80 -6 -216 z", PAL.pink, 5) +
  shape("M3360 222 q30 130 4 204 q-46 -74 -4 -204 z", PAL.olive, 5) +
  line("M1700 950 l210 -120", 12, PAL.mustard) + disc(1930, 820, 34, PAL.mustard, 6) +
  rect(2380, 430, 260, 30, PAL.cream, 5) +
  shape("M2420 430 q40 -70 100 -60 q-30 40 -100 60 z", PAL.cream, 4) +
  shape("M2540 430 q40 -70 100 -60 q-30 40 -100 60 z", PAL.paper, 4));

// 3 - pegboard and the clutter that hangs off it: tools, a radio, records in a crate, a bin of paper
const L3 = svgLayer(
  rect(1040, 760, 560, 420, PAL.wall2, 6, 6) + NOST(
    [0, 1, 2, 3, 4, 5].map((r) => [0, 1, 2, 3, 4, 5, 6].map((c) =>
      `<circle cx="${1092 + c * 82}" cy="${812 + r * 68}" r="7" fill="#9c9585"/>`).join("")).join("")) +
  rect(1110, 830, 62, 200, PAL.dark, 5, 6) + rect(1240, 812, 140, 42, PAL.mustard, 5, 8) +
  disc(1440, 900, 46, PAL.grey, 5) + line("M1440 946 v70", 6) +
  rect(1180, 1030, 240, 90, PAL.paper, 5, 4) +
  rect(3280, 1170, 320, 230, PAL.grey, 6, 10) + line("M3280 1250 h320", 5) +
  disc(3360, 1130, 46, PAL.dark, 4) + disc(3450, 1120, 46, PAL.dark, 4) + disc(3540, 1135, 46, PAL.dark, 4) +
  rect(3330, 1040, 230, 110, PAL.paper, 5, 3) + rect(3350, 990, 190, 46, PAL.paper, 5, 3) +
  rect(1760, 640, 240, 130, "#3a3a44", 6, 10) + disc(1840, 705, 34, PAL.cream, 4) +
  line("M1930 670 h50 M1930 700 h50", 6));

// 4 - furniture and the tall storage: a leaning ladder, a stool, two crates, a book stack, a basket
const L4 = svgLayer(
  line("M1330 1400 l90 -660 M1500 1400 l90 -660", 12, LINE) +
  line("M1362 1250 h152 M1384 1100 h152 M1406 950 h152 M1428 800 h152", 9, LINE) +
  rect(2260, 1230, 320, 34, PAL.cream, 6, 8) + line("M2300 1264 l-32 145 M2540 1264 l32 145", 9) +
  rect(2680, 1180, 310, 232, PAL.mustard, 6, 6) + line("M2680 1180 l310 232 M2990 1180 l-310 232", 6) +
  rect(3010, 1262, 240, 150, PAL.brick, 6, 6) + line("M3010 1338 h240", 5) +
  [0, 1, 2, 3].map((i) => rect(1900 + i * 16, 1300 - i * 46, 200, 40,
    [PAL.brick, PAL.denim, PAL.olive, PAL.mustard][i], 5, 4)).join("") +
  rect(2080, 1320, 190, 90, PAL.paper, 5, 8) + line("M2080 1360 h190", 4) +
  shape("M3700 1400 q-20 -180 30 -250 q60 70 30 250 z", PAL.grey, 6) +
  figure(2600, 1408, 560, PAL.pink, "#c98f6d", { tone: PAL.grey }) +
  figure(1300, 1408, 470, PAL.denim, "#d8a884", { cap: true, tone: PAL.olive }) +
  disc(2760, 1010, 88, PAL.paper, 5) + disc(2760, 1010, 34, PAL.denim, 4) +
  line("M2672 1010 h176 M2760 922 v176", 4));

// 5 - the desk: one long slab the whole scene works around, plus a chair and a drafting table
const L5 = svgLayer(
  rect(1560, 1150, 1780, 64, PAL.cream, 6, 10) +
  rect(1620, 1214, 62, 196, PAL.wall2, 6, 4) + rect(3220, 1214, 62, 196, PAL.wall2, 6, 4) +
  rect(1760, 1240, 1420, 122, PAL.wall2, 5, 8) +
  rect(2340, 960, 320, 200, PAL.denim, 6, 12) + line("M2362 992 h276 M2362 1044 h276", 4) +
  shape("M1200 1240 l300 -110 l300 110 z", PAL.cream, 6) +
  line("M1240 1240 v170 M1760 1240 v170", 9));

// 6 - what sits on the desk: a laptop under its badge pile, a mug, a pencil jar, a camera, a keyboard,
//     tape, a spray can and a stack of sketches
const L6 = svgLayer(
  shape("M2050 1150 l60 -235 h470 l60 235 z", PAL.dark, 6) +
  rect(2150, 950, 340, 182, "#3a3a44", 6, 8) +
  disc(2230, 1030, 31, PAL.mustard, 4) + rect(2300, 1000, 122, 48, PAL.brick, 4, 4) +
  rect(2430, 1040, 62, 62, PAL.cream, 4, 31) +
  rect(2640, 1080, 112, 72, PAL.cream, 6, 8) + line("M2752 1096 q42 22 0 46", 6) +
  rect(2830, 1020, 92, 132, PAL.teal, 6, 6) + line("M2852 1020 v-62 M2878 1020 v-76 M2904 1020 v-58", 8, PAL.mustard) +
  rect(1880, 1080, 152, 76, PAL.grey, 6, 8) + disc(1956, 1118, 25, "#22222a", 4) +
  rect(2560, 1100, 250, 52, "#3a3a44", 5, 6) + NOST([0, 1, 2, 3, 4, 5, 6, 7].map((i) =>
    `<rect x="${2574 + i * 30}" y="1112" width="16" height="14" rx="3" fill="#8f8f96"/>`).join("")) +
  rect(3010, 1092, 90, 60, PAL.cream, 5, 6) + disc(3050, 1122, 18, PAL.paper, 4) +
  shape("M3160 1152 h70 l-8 -120 h-54 z", PAL.brick, 5) + rect(3168, 1010, 54, 24, PAL.grey, 4, 4) +
  [0, 1, 2].map((i) => rect(3290 + i * 26, 1116 - i * 12, 170, 28, PAL.paper, 4, 3)).join(""));

// 7 - the two figures and a hanging lamp: the human scale of the room, drawn large like the studied page's
//     central figure (about half the window height)
const L7 = svgLayer(
  line("M3120 110 v250", 6, PAL.dark) +
  shape("M3055 360 h130 l44 96 h-218 z", PAL.mustard, 6) +
  figure(1850, 1408, 1000, PAL.olive, "#d8a884", { cap: true, tone: PAL.denim, eyes: true, beard: "#4a3b30", hair: "#3b2f26" }) +
  figure(3450, 1408, 760, PAL.brick, "#c98f6d", { tone: PAL.grey, eyes: true, hair: "#2a2a2e" }) +
  figure(2880, 1408, 640, PAL.denim, "#d8a884", { tone: PAL.wall2, cap: true, hair: "#5a4632" }));

// 8 - what the figures hold and wear: a clipboard with ruled paper, a pen, a tablet, headphones, a satchel
const L8 = svgLayer(
  rect(1690, 1120, 220, 280, PAL.paper, 6, 8) + rect(1742, 1094, 116, 36, PAL.grey, 5, 6) +
  line("M1722 1182 h152 M1722 1234 h152 M1722 1286 h112", 5) +
  line("M1940 1182 l72 -62", 10, PAL.brick) +
  rect(3330, 1170, 180, 128, "#3a3a44", 6, 10) + disc(3420, 1234, 27, PAL.teal, 4) +
  line("M1790 790 q44 -76 96 -6 M1886 784 q44 -76 96 -6", 10, PAL.dark) +
  disc(1790, 810, 24, PAL.grey, 5) + disc(1886, 804, 24, PAL.grey, 5) +
  shape("M2320 1180 h180 v230 h-180 z", PAL.mustard, 6) + line("M2340 1180 q70 -110 140 0", 8) +
  rect(3060, 1200, 130, 74, PAL.paper, 5, 4));

// 9 - the floor the room is stored in: a wheel, a paper roll, a potted plant, a hoop and a ball, a board,
//     a stack of parcels
const L9 = svgLayer(
  disc(1180, 1260, 152, PAL.wall2, 8) + disc(1180, 1260, 48, PAL.cream, 6) +
  line("M1040 1200 l280 120 M1040 1320 l280 -120 M1180 1108 v304", 5) +
  rect(2600, 1300, 250, 110, PAL.paper, 6, 8) + line("M2600 1355 h250", 5) +
  shape("M3700 1408 l-44 -140 h190 l-42 140 z", PAL.brick, 6) +
  shape("M3770 1268 q-95 -120 -22 -205 q66 66 22 205 z", PAL.olive, 6) +
  shape("M3790 1280 q126 -76 190 -44 q-96 76 -190 44 z", PAL.olive, 6) +
  line("M2180 640 h170 v60", 10, PAL.brick) + disc(2265, 760, 62, PAL.brick, 6) +
  line("M2265 700 v-60 M2205 830 q60 40 120 0", 6, PAL.cream) +
  disc(2540, 1330, 66, PAL.brick, 6) + line("M2474 1330 q66 -40 132 0 M2540 1264 v132", 5) +
  shape("M1560 1408 l60 -300 h170 l60 300 z", PAL.grey, 6, 12) +
  [0, 1, 2].map((i) => rect(3290 + i * 22, 1240 - i * 90, 210, 84,
    [PAL.mustard, PAL.paper, PAL.denim][i], 5, 6)).join(""));

// 10 - nearest floor: cuttings, a paint tube and brush, and the sticker plate carrying the studio mark
const L10 = svgLayer(
  shape("M1240 1560 h320 l-32 -124 h-256 z", PAL.mustard, 6) +
  rect(1282, 1408, 232, 42, PAL.paper, 5, 6) +
  shape("M1760 1500 q110 -34 230 -6 q-44 52 -230 6 z", PAL.brick, 5) +
  line("M1840 1482 h120", 5, PAL.cream) +
  rect(2260, 1420, 380, 200, PAL.cream, 8, 26) +
  NOST(shape("M2390 1570 l64 -120 l64 120 z", PAL.brick, 0)) +
  NOST(`<circle cx="2540" cy="1505" r="50" fill="none" stroke="${PAL.brick}" stroke-width="16"/>`) +
  shape("M2980 1560 q60 -20 130 -8 q-20 30 -130 8 z", PAL.teal, 5) +
  line("M3120 1552 l60 -10 l6 26 l-60 12 z", PAL.paper, 5));

// 11 - the nearest plane: the back of a chair, a dropped cable, a tote edge and a leaf that overhangs the sill
const L11 = svgLayer(
  rect(3060, 1330, 660, 460, PAL.denim, 8, 20) + line("M3100 1430 h580 M3100 1540 h580", 6) +
  line("M960 110 q170 240 60 430 q-110 170 40 320", 10, PAL.dark) +
  shape("M900 1640 h300 v-300 h-300 z", PAL.paper, 6) + line("M960 1340 q90 -70 180 0", 8) +
  shape("M1250 1760 q120 -190 330 -210 q-140 210 -330 210 z", PAL.olive, 6));


// 6 - the clutter that makes a studio read as lived-in: a low shelf of parts, a leaning print,
//     cables, boxes, a plant, a stool, a box tower, scattered paper - all small, all overlapping
const L12 = svgLayer(
  // a long low shelf of small parts
  rect(1560, 1240, 620, 16, PAL.dark, 5) + rect(1580, 1160, 40, 76, PAL.denim, 4) + rect(1628, 1176, 30, 60, PAL.mustard, 4)
  + rect(1666, 1152, 22, 84, PAL.brick, 4) + rect(1696, 1188, 44, 48, PAL.teal, 4) + rect(1748, 1166, 36, 70, PAL.grey, 4)
  + disc(1806, 1206, 30, PAL.dark, 5) + disc(1806, 1206, 12, PAL.cream, 3) + rect(1848, 1196, 70, 40, PAL.wood, 4)
  + rect(1930, 1210, 52, 26, PAL.pink, 4)
  + line("M1560 1256 l-26 138 M2180 1256 l30 138", 6, PAL.dark)
  // a print leaning against the wall, a plant, a stool
  + shape("M2300 1380 l-40 -240 l120 -14 l30 254 z", PAL.paper, 5) + shape("M2318 1360 l-24 -180 l72 -10 l20 190 z", PAL.olive, 4)
  + rect(2470, 1230, 110, 90, PAL.wood, 6)
  + shape("M2525 1230 q-46 -70 -18 -116 q34 -46 78 -30 q-16 60 -22 146 z", PAL.teal, 5)
  + line("M2525 1230 q-30 -50 -10 -100 M2556 1224 q6 -60 30 -96", 5, PAL.dark)
  + line("M2640 1176 l-52 190 M2720 1188 l46 178 M2646 1188 h72", 8, PAL.dark)
  + rect(2648, 1060, 54, 54, PAL.mustard, 5) + line("M2648 1088 h54", 4, PAL.dark)
  // a box tower and a stack of flat paper
  + rect(2960, 1180, 150, 90, PAL.wood, 6) + rect(2978, 1090, 116, 88, PAL.card, 6)
  + line("M2978 1134 h116 M2960 1224 h150", 4, PAL.dark)
  + rect(3120, 1260, 130, 16, PAL.paper, 4) + rect(3134, 1244, 104, 14, PAL.cream, 4)
  // a cable snaking along the floor, a mug, a tape roll, a brush
  + line("M1500 1394 q140 26 300 -6 q180 -30 340 10 q160 34 340 -14", 6, PAL.dark)
  + shape("M2244 1330 h56 l-8 52 h-40 z", PAL.cream, 5) + line("M2300 1342 q26 6 20 28 q-14 10 -22 4", 5, PAL.cream)
  + disc(2372, 1362, 26, PAL.brick, 5) + disc(2372, 1362, 10, PAL.dark, 3)
  + line("M2860 1370 l58 -34", 12, PAL.mustard) + line("M2918 1336 l18 -26", 6, PAL.dark)
  // a few marks so the floor is not bare
  + shape("M1740 1388 q56 -18 112 -6 q-20 24 -92 22 z", PAL.grey, 0)
  + shape("M2060 1398 q62 -16 128 -2 q-30 20 -110 16 z", PAL.grey, 0)
);

const ROOM = [
  { src: L1, speed: 30 }, { src: L2, speed: 30 },
  { src: L3, speed: 35 }, { src: L4, speed: 35 },
  { src: L5, speed: 45 }, { src: L6, speed: 45 },
  { src: L7, speed: 70 }, { src: L8, speed: 70 }, { src: L9, speed: 70 },
  { src: L10, speed: 95 }, { src: L11, speed: 95 },
  { src: L12, speed: 60 },
];

/* ---------- the card photographs: picked by category / tags / tone from the kit catalogue,
   each card showing the same picture twice, re-cropped for its loud state ------------------ */
const pics = [
  ...(await photos({ n: 1, category: "texture", tags: ["brick", "wall"], tone: "mid", w: 900, h: 700, seed: 3 })),
  ...(await photos({ n: 1, category: "city", tone: "mid", w: 900, h: 700, seed: 5 })),
  ...(await photos({ n: 1, category: "interior", tone: "dark", w: 900, h: 700, seed: 2 })),
];
const picSrc = (p, w, h) => `https://picsum.photos/id/${p.id}/${w}/${h}`;
const STATE_IMAGES = pics.flatMap((p) => [picSrc(p, 780, 304), picSrc(p, 1040, 470)]);

/* ---------- one Lenis, one GSAP, then every effect mounted from its module ---------------- */
document.documentElement.classList.add("js-on");
document.body.id = "top";

const scroller = await scroll.mount(document.body, {
  ...CONFIG.scroll, "sync-observers": true, snapping: "none",
});

// ground first: the grain and the seam bands are page furniture, and the bands must sit under the
// loud card states the card module will add later
const melt = await ground.mount(document.body, {
  ...CONFIG.melt, "grain-source": "",
  "melt-targets": "[data-melt]", "multiply-layers": 0,
});

const room = await parallax.mount(document.querySelector(".hero"), {
  ...CONFIG.room, layers: ROOM,
});

const tickerLine = await tickerMod.mount(document.querySelector(".ticker-band"), { ...CONFIG.ticker });

// one reveal system for the whole page; the cards keep their own hover swap apart from it
const reveals = await appear.mount(document.body, {
  ...CONFIG.reveal, targets: "[data-appear]",
});

const cards = await cardMod.mount(document.querySelector(".works"), {
  ...CONFIG.cards,
  "variant-names": ["small", "big"],
  "state-images": STATE_IMAGES,
  "title-text": ["Wall Rats", "Bus Shelter", "Night Shift"],
  "reveal-with": "none",                        // the page's own reveal owns the arrival
});

const lights = await hotspots.mount(document.querySelector(".prop"), {
  ...CONFIG.signal, targets: "[data-hotspots]",
});

const washes = await bloom.mount(document.body, {
  ...CONFIG.washes, targets: "[data-bloom]",
});

const nav = await chrome.mount(document.body, {
  ...CONFIG.chrome, "hide-links-under": 0, "pill-style": "none",
});

// touch: no hover, so the first tap shows the loud state and keeps it until the link is followed
if (coarsePointer) cards.update({ "swap-trigger": "first-tap", "persist-after-tap": true });
if (reducedMotion) {
  // the room parks at its authored offsets, the ticker stops, the card swap is instant: every module
  // reads the same media query, so the page reads as a printed document instead of stopping half-way
  room.update({ ...CONFIG.room, "idle-drift": 0, "enter-preset": "none", "speed-back": 0, "speed-front": 0 });
  cards.update({ "swap-spring": "none" });
}

ready();
export const handles = { scroller, melt, room, tickerLine, reveals, cards, lights, washes, nav };
