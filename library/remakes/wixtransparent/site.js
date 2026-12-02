// library/remakes/wixtransparent/site.js
// One page, one Lenis, one GSAP: every effect on this page is a library feature module mounted with knob values
// tuned to the study in library/sources/sites/wixtransparent.yaml. No effect code is copied into the page - a fix
// to a feature reaches this page and every other page that mounts it.
import { photos, ready } from "../../demo-kit/kit.js";
import * as veil from "../../features/intro-veil-collapse/feature.js";
import * as nav from "../../features/lowercase-nav-strip/feature.js";
import * as scroll from "../../features/smooth-scroll-lerp/feature.js";
import * as keyed from "../../features/keyed-alpha-video/feature.js";
import * as pinned from "../../features/grid-stacked-sticky-clip/feature.js";
import * as wipe from "../../features/clip-path-wipe-reveal/feature.js";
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
  nav: { links: ["the sheet", "keyed clips", "the matte", "our plan", "take it"], wordmark: "glazestock",
         glyph: "split-square", "link-size": 14, "link-tracking": 0.05, "link-gap": 26, "hide-links-under": 0,
         "mode-radio": "none", "anchor-marks": false, "dim-unbuilt": false, "hit-area": 40 },
  scroll: { multiplier: 0.09, "wheel-speed": 1, easing: "lerp", "touch-enabled": true,
            "velocity-output": true, "stand-down-below": 700, "snapping": "none", "anchor-jump-bypass": true },
  heroComp: { "cell-mode": "grid-stacked", "clip-width": 61, "clip-aspect": "820 / 760", "sticky-top": -4.8,
              "sticky-offset-extra": 0, "pin-hold-until": 100, "min-section-height": 200,
              "z-order": "mixed", "accent-cue-above": true, "copy-behind": true, "clear-band-height": 0,
              "lettered-clip": false,   /* the probe shows no second lettered comp: off */ "lettered-clip-aspect": "1200 / 300", "mobile-breakpoint": 750,
              "mobile-clip-width": 177.4, "mobile-bleed-margin": -38.7, "headline-fit": "wrap",
              overlapSide: "left-of-object", "debug-outline": false },
  keyedHero: { "matte-layout": "color-top-matte-bottom", "compositor": "webgl", "key-threshold": 0.5,
               "edge-feather": 0.012, "css-fit": "contain", "source-sizes": "820x760", "pixel-ratio-cap": 1.5,
               "frame-rate-cap": 30, "max-simultaneous": 2, "pause-offscreen": true, "loop-offset-seconds": 0.9,
               "poster-until-playing": true, "tint-mode": "none", "soft-start-seconds": 0.4,
               "cross-origin-anonymous": true, "debug-outline": false },
  keyedCard: { "matte-layout": "color-top-matte-bottom", "compositor": "webgl", "key-threshold": 0.55,
                "edge-feather": 0.02, "css-fit": "contain", "source-sizes": "420x420", "pixel-ratio-cap": 1.25,
                "frame-rate-cap": 24, "max-simultaneous": 6, "pause-offscreen": true, "loop-offset-seconds": 0.6,
                "tint-mode": "matte-fill", "poster-until-playing": true, "debug-outline": false },
  plate: { columns: 3, rows: 2, "cell-ratio": "1 / 1", "hairline-width": 1, "hairline-style": "solid",
           "fill-pattern": "authored-list", "fill-pattern-list": "LDDDDD", letters: "ABCDEF",
           "letter-size": 62, "letter-weight": 400, "letter-face": "var(--font-body)", "card-letter-face": "var(--font-script)", "keyed-mode": "none",
           "keyed-clips": ["assets/letter-A.mp4", "assets/letter-B.mp4", "assets/letter-C.mp4",
                           "assets/letter-D.mp4", "assets/letter-E.mp4", "assets/letter-F.mp4"],
           "crosshair-marks": false, "crosshair-size": 44, "crosshair-corner": "both", "gradient-cells": 0,
           "tint-on-ink": "tint-to-paper", reveal: "cells-stagger", "hover-mode": "none", gap: 0,
           "phone-columns": 2 },
  card: { "clip-aspect": "420 / 420" },
  reveal: { targets: ".card-art", shape: "diagonal-wedge", "travel-start": 0, "travel-end": 0.65,
            duration: 0.7, easing: "expo.out", "image-under-mask": 1.04, "restart-on-reenter": false,
            stagger: 0, "caption-excluded": true, "edge-line": false },
  ground: { palettes: [{ ground: "#FFFFFF", line: "#1B1B1B", outline: "#1B1B1B", ink: "#1B1B1B" },
                       { ground: "#1B1B1B", line: "#FFFFFF", outline: "#FFFFFF", ink: "#FFFFFF" }],
            "hard-cut": true, "palette-count": 2, "drive-dom-css": true, "hairline-inverts": true,
            "accent-carries": true, "filter-mix": 0, "desaturate-amount": 0, "contrast-guard": true,
            "reverse-on-up-scroll": true, "section-labels": ["sheet"], scope: "css-vars" },
  marks: { "mark-colour": "#1B1B1B", "mark-count": 4, "mark-size": 13, "mark-stroke": 1, opacity: 0.28,
           "mark-glyph": "plus", placement: "edge-grid", "hide-under": 650, "layer-order": "behind-content",
           "pointer-reactive": false, "invert-with-ground": false },
  codeRows: { codes: ["001 A", "02DEC2026", "BERN", "2026"], "item-count": 4, "font-size": 13, tracking: 0.1,
              "case": "upper", "mono-figures": true, "rule-above": true, "rule-below": false, "rule-style": "solid",
              "rule-width": 1, "item-gap": 24, "separator-glyph": "square", "accent-item": -1,
              align: "spread-edges", place: "under-heading", "invert-with-ground": false, "clear-from-objects": false,
              reveal: "none" },
  band: { text: "KEYED ON THE WEB", separator: " ", edge: "in-flow", "band-height": 72, "font-size": 30,
          tracking: 0.06, "case": "uppercase", colour: "#FFFFFF", duplicates: 5, "drive-mode": "own-clock-loop",
          "cycle-seconds": 22, "band-rules": true, "band-rule-style": "solid", "pause-when-offscreen": true,
          "direction-mode": "scroll-sign", "reverse-on-up-scroll": true, "hover-tilt": 0 },
  hover: { mark: "strike-through", thickness: 0.06, "strike-colour": "inherit", targets: ".take a",
           "also-on-current": false, "hover-persist": false, "tap-highlight": true },
  photos: { n: 1, category: "texture", tone: "light", w: 900, h: 900, seed: 7 },
};

document.body.classList.add("js-on");
const handles = {};

// the page's one Lenis; features that need scroll position read window.lenis
const sc = await scroll.mount(document.body, CONFIG.scroll);
handles.scroll = sc;

// 1. hero: one cell, the headline and the pinned keyed object sharing it
handles.veil = await veil.mount(document.body, CONFIG.loader);
handles.nav = await nav.mount(document.body, CONFIG.nav);
const heroCell = q(".hero-cell");
handles.hero = await pinned.mount(heroCell, CONFIG.heroComp);
handles.keyedHero = await keyed.mount(heroCell, CONFIG.keyedHero);

// 2. the card's own art (a kit photo, greyed and multiplied) and the wipe that puts it in
const [art] = await photos(CONFIG.photos);
q(".card-art").src = art.src;
handles.wipe = await wipe.mount(document.body, CONFIG.reveal);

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
