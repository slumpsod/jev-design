// library/remakes/wixtransparent/site.js
// One page, one Lenis, one GSAP: every effect on this page is a library feature module mounted with knob values
// tuned to the study in library/sources/sites/wixtransparent.yaml. No effect code is copied into the page - a fix
// to a feature reaches this page and every other page that mounts it.
import { ready } from "../../demo-kit/kit.js";
import * as veil from "../../features/intro-veil-collapse/feature.js";
import * as scroll from "../../features/smooth-scroll-lerp/feature.js";
import * as keyed from "../../features/keyed-alpha-video/feature.js";
import * as pinned from "../../features/grid-stacked-sticky-clip/feature.js";
import * as palette from "../../features/section-palette-scrub/feature.js";
import * as plate from "../../features/hairline-letter-tile-grid/feature.js";
import * as marks from "../../features/crosshair-mark-field/feature.js";
import * as codes from "../../features/index-code-rule-strip/feature.js";
import * as band from "../../features/scroll-direction-marquee/feature.js";
import * as links from "../../features/strike-through-link-hover/feature.js";

const q = (s) => document.querySelector(s);

// one config object, in slot order: the values that make this page read like the study
const CONFIG = {
  loader: { label: "GLAZESTOCK", "label-size": 15, "label-tracking": 0.34, "hold-time": 0.5, "collapse-time": 0.5,
            "band-height": 46, "band-anchor": "bottom-centre", "veil-colour": "#1B1B1B", "label-colour": "#9EFF00",
            "hands-off-to-rule": true, "gate-on-assets": true, "reveal-at": 0.6 },
  scroll: { multiplier: 0.09, "wheel-speed": 1, easing: "expo.out", "touch-enabled": true,
            "velocity-output": true, "stand-down-below": 700, "snapping": "none", "anchor-mode": "eased" },
  heroComp: { "clip-width": 53, "clip-x": 68.5, "clip-max-height": 92, "sticky-at": 51, "clip-aspect": "1 / 1", "section-height": 0,
              "z-order": "mixed", "cue-above": true, "turn-from": 0, "turn-to": 7, "scale-from": 1, "scale-to": 1.04, "drift-x": 0, "drift-y": 2,
              "scrub-lag": 0.25, "shadow": 0.14, "mobile-clip-width": 108, "mobile-clip-x": 54 },
  keyedHero: { "matte-layout": "color-top-matte-bottom", "compositor": "webgl", "key-threshold": 0.5,
               "edge-feather": 0.012, "css-fit": "contain", "source-sizes": "900x900", "pixel-ratio-cap": 2,
               "frame-rate-cap": 30, "max-simultaneous": 2, "pause-offscreen": true, "loop-offset-seconds": 0,
               "poster-until-playing": true, "tint-mode": "none", "soft-start-seconds": 0.4,
               "cross-origin-anonymous": true, "debug-outline": false },
  keyedCard: { "matte-layout": "color-top-matte-bottom", "compositor": "webgl", "key-threshold": 0.55,
                "edge-feather": 0.02, "css-fit": "contain", "source-sizes": "640x640", "pixel-ratio-cap": 2,
                "frame-rate-cap": 24, "max-simultaneous": 6, "pause-offscreen": true, "loop-offset-seconds": 0.6,
                "tint-mode": "none", "poster-until-playing": true, "debug-outline": false },
  plate: { columns: 3, "phone-columns": 2, letters: "ABCDEF", "cell-ratio": "240 / 291", "hairline-width": 1, "fill-pattern": "authored-list",
           "fill-pattern-list": "LDDDDD", "letter-size": 56, "letter-weight": 300, "letter-face": "var(--font-body)", "ink-colour": "#1B1B1B",
           "accent-colour": "#9EFF00", "hairline-colour": "#FFFFFF", "hover-mode": "invert-cell", "crosshair-marks": false, "crosshair-size": 13,
           reveal: "rules-then-glyphs", "reveal-seconds": 1.2 },
  ground: { palettes: [{ ground: "#FFFFFF", line: "#1B1B1B", outline: "#1B1B1B", ink: "#1B1B1B" },
                       { ground: "#1B1B1B", line: "#FFFFFF", outline: "#FFFFFF", ink: "#FFFFFF" }],
            "hard-cut": true, "filter-mix": 0, "section-labels": ["sheet"], scope: "css-vars" },
  marks: { "mark-colour": "#1B1B1B", "mark-count": 4, "mark-size": 13, "mark-stroke": 1, opacity: 0.28,
           "mark-glyph": "plus", placement: "edge-grid", "hide-under": 650, "layer-order": "behind-content",
           "pointer-reactive": false, "invert-with-ground": false },
  codeRows: { "font-size": 13, tracking: 0.08, case: "upper", face: "var(--font-mono)", weight: 400, "rule-above": true,
              "item-gap": 24, "separator-glyph": "square", align: "spread-edges", reveal: "rule-then-set" },
  band: { text: "KEYED ON THE WEB", separator: " ", edge: "in-flow", "band-height": 118, "font-size": 46,
          tracking: 0.06, "case": "uppercase", colour: "#FFFFFF", duplicates: 5, "drive-mode": "own-clock-loop",
          "cycle-seconds": 22, "band-rules": true, "band-rule-style": "solid", "pause-when-offscreen": true,
          "direction-mode": "scroll-sign", "reverse-on-up-scroll": true, "hover-tilt": 0 },
  hover: { mark: "strike-through", thickness: 0.06, "strike-colour": "inherit", targets: ".take a",
           "also-on-current": false, "hover-persist": false, "tap-highlight": true },
};

document.body.classList.add("js-on");
const handles = {};

// the page's one Lenis; features that need scroll position read window.lenis
const sc = await scroll.mount(document.body, CONFIG.scroll);
handles.scroll = sc;

// 1. hero: one cell, the headline and the pinned keyed object sharing it
handles.veil = await veil.mount(document.body, CONFIG.loader);
const heroCell = q(".hero-cell");
handles.hero = await pinned.mount(heroCell, CONFIG.heroComp);
handles.keyedHero = await keyed.mount(heroCell, CONFIG.keyedHero);

// 3. the plate: hairline tiles, keyed glyphs over paper and ink cells, crosshairs at the corners
handles.plate = await plate.mount(q("#plate"), CONFIG.plate);
handles.keyedCard = await keyed.mount(q(".card"), CONFIG.keyedCard);

// 4. print furniture, the ground cut, the band, the hover
handles.codes = await codes.mount(document.body, CONFIG.codeRows);
handles.marks = await marks.mount(document.body, CONFIG.marks);
handles.ground = await palette.mount(document.body, CONFIG.ground);
handles.band = await band.mount(q(".band-host"), CONFIG.band);
handles.links = await links.mount(document.body, CONFIG.hover);

// live state, so the checker (and a designer tuning a knob) can read what is actually running

window.glazestock = handles;
ready();
