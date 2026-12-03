// keeps - site.js: the remake of `found` (library/remakes/found/recipe.yaml).
// Every effect is a library feature module, imported from library/features/<id>/feature.js and mounted with the
// knob values in CONFIG, on the template one-screen-wordmark-cabinet. One Lenis + GSAP system for the page.
// Served over http (tools/check_demo.py, or the library server on :8770): modules don't load from file://.
import { CDN, photos, cutouts, ready, reducedMotion } from "../../demo-kit/kit.js";
import * as M_viewport_scale_frame from "../../features/viewport-scale-frame/feature.js";
import * as M_split_wordmark_canvas_weave from "../../features/split-wordmark-canvas-weave/feature.js";
import * as M_scattered_keepsake_cluster from "../../features/scattered-keepsake-cluster/feature.js";
import * as M_inertia_drag_archive_grid from "../../features/inertia-drag-archive-grid/feature.js";
import * as M_lowercase_nav_strip from "../../features/lowercase-nav-strip/feature.js";
import * as M_strike_through_link_hover from "../../features/strike-through-link-hover/feature.js";
import * as M_keycap_hint_legend from "../../features/keycap-hint-legend/feature.js";
import * as M_live_radio_player_card from "../../features/live-radio-player-card/feature.js";
import * as M_object_card_modal from "../../features/object-card-modal/feature.js";
import * as M_spider_silk_weaver from "../../features/spider-silk-weaver/feature.js";

const stage = document.getElementById("stage");

const G = await import(CDN.gsap);                 const gsap = G.gsap || G.default;   // GSAP 3.15 (Webflow, free)
const LM = await import(CDN.lenis);               const Lenis = LM.default || LM;     // Lenis 1.3.30 (MIT)
const SM = await import(CDN.gsapPlugin("ScrollTrigger")); const ScrollTrigger = SM.ScrollTrigger || SM;

// =========================================================================== CONFIG: the recipe's knob values
const CONFIG = {
  scale: {                       // features/viewport-scale-frame - one unit for the whole composition
    artboard: "2000 x 1125", fit: "contain", "phone-artboard-width": 560,
    "short-window-unit": "cap-at-1px", "type-floor": 13, "edge-inset": 16,
    "icon-scale-min": 0.6, "icon-scale-max": 1.25, "safe-area-padding": true,
  },
  word: {                        // features/split-wordmark-canvas-weave, on the wordmark slot
    word: "keeps", "weave-letters": [2], "weave-mode": "one-letter",
    "font-size": 350, "line-height": 240, tracking: -0.1, indent: -0.1,
    weight: 500, nowrap: true, "ghost-colour": "transparent", "upper-layer-colour": "#ffffff",
    "layer-order": "weave", "pointer-events": false, "aria-hidden-upper": true, "anchor-word": true,
    "fit-width": 0.9,              // a phone: the word shrinks to the window instead of running off both edges
  },
  cursor: {                      // features/spider-silk-weaver, on the cursor slot (the silk mode of the pill)
    "anchor-every": 120, "snap-distance": 70, "max-threads": 140, "thread-life": 90,
    "silk-colour": "#eef0ff", "silk-alpha": 0.85, "silk-thickness": 1, slack: 1.7,
    "spider-size": matchMedia("(max-aspect-ratio: 1/1)").matches ? 2 : 2.75, lace: true, "lace-every": 46, "spider-speed": 760,
    "collision": "glyph-and-photo-masks", "show-web": true, "jump-on-click": true,
    "clear-on-delete": true, "sleep-after": 8, "nudge-images": false, "catch-fly": false,
    "intro-delay": 0, "intro-tie": "nearest", "hang-to-edge": true,
  },
  keepsakes: {                   // features/scattered-keepsake-cluster, on the hero-visual slot
    count: 4, tilt: 0, width: 280, "gap-band": 30, parallax: 14,
    "annotations": "handwritten", "annotation-colour": "#16130f", "glass-cards": true,
    "annotation-font": 'Caveat, "Segoe Script", cursive', shadow: 0.42, "hover-lift": 10, float: 4,
    "drop-outer-on-short": true, "nudge-on-touch": false, "click-opens-card": true,
    // cut-out objects (kit cutouts(): CC0 Poly Haven photoscans) placed where the studied page puts its four
    // keepsakes, at its sizes in design units; notes written on the objects
    pieces: [
      { id: "lightbulb_led", x: 12.2, y: 27.5, w: 150, rot: -16, kind: "cutout",
        note: "bright idea, never used", "note-at": [50, 36], "note-rot": -8,
        phone: { x: 5, y: 13, w: 150, rot: -12 } },
      { id: "classic_laptop", x: 76.2, y: 29.5, w: 280, rot: 7, kind: "cutout", glass: [50, 54, 9],
        note: "the first one that was mine", "note-at": [44, 30], "note-rot": -9, dark: true,
        phone: { x: 47, y: 11.5, w: 290, rot: 6 } },
      { id: "portable_cassette_player", x: 67.8, y: 61.2, w: 255, rot: -11, kind: "cutout", glass: [44, 58, -5],
        note: "side b only", "note-at": [36, 22], "note-rot": -4, dark: true,
        phone: { hide: true } },
      { id: "baseball_01", x: 45.6, y: 86.5, w: 165, rot: 8, kind: "cutout",
        note: "home run, '98", "note-at": [50, 42], "note-rot": -12,
        phone: { x: 66, y: 77, w: 150, rot: 10 } },
    ],
  },
  lens: {                        // features/glass-dom-magnifier, the pill's second mode
    "lens-radius": 120, magnification: 1.55, ior: 1.22, thickness: 1.1, "chromatic-aberration": 0.01,
    "temporal-distortion": true, samples: 6, "camera-fov": 15, environment: new URLSearchParams(location.search).get("env") || "pmrem-studio",
    "glass-tint": "#eef1ff", "follow-lag": 0.12, "snapshot-scope": "page", "redraw-on-top": "",
    "lazy-decode": true, "show-hint-pill": false,   // the keycap legend names the keys instead
  },
  grid: {                        // features/inertia-drag-archive-grid, on the gallery slot
    columns: "333fr 338fr 333fr 330fr 333fr 333fr 333fr 333fr", rows: 5,
    oversize: [1.34, 1.67], "hairline-colour": "#5e6eeb", "cell-fill": "#1129e2",
    "hairline-width": 1, "settle-time": 0.8, "settle-easing": "cubic-bezier(.2,.8,.2,1)",
    "drag-clamp": 0.25, "parallax-opposite-pointer": false, crossfade: 1,
    lift: 50, "reveal-rotate": 8, "scale-bump": 1.06, "decoy-cells": true, "page-mode": "drift",
    "keyboard-access": true,
    captions: ["station prints", "street finds", "paper goods", "cold tools", "garden bits",
      "press offcuts", "the dial", "kitchen"],
  },
  radio: {                       // features/live-radio-player-card, on the media slot
    title: "keep the dial warm", subtitle: "two streams, one at a time",
    stations: [
      { name: "somafm metal", url: "https://ice1.somafm.com/metal-128-mp3" },
      { name: "somafm reggae", url: "https://ice1.somafm.com/reggae-128-mp3" },
    ],
    "default-station": 0, width: 291, height: 172, x: 7, y: 45.2,
    "card-blur": 12, "bar-height": 4, "idle-bar-fill": 46, "live-dot-colour": "#ff5a5a",
    "pulse-time": 1.6, "flow-time": 2.4, "transport-glyphs": "full", autoplay: false,
  },
  nav: {                         // features/lowercase-nav-strip + strike-through-link-hover
    wordmark: "keeps", glyph: "folder",
    links: ["home", "collection", "objects", "field notes", "the shelf", "stories", "colophon"],
    "link-size": 22, "link-tracking": -0.08, "link-gap": 32,
    "current-section-mark": "strike-through", "strike-thickness": 0.06, "dim-unbuilt": false,
    "mode-radio": "two-options", "mode-labels": ["silk", "lens"], "menu-icon": "full-screen-panel",
    "hide-links-under": 1100, "icon-size": 24, "hit-area": 40, "anchor-marks": true,
    hover: { mark: "strike-through", thickness: 0.06, "strike-colour": "inherit",
      "button-time": 0.15, "also-on-current": true, "tap-highlight": true, "hover-persist": false },
  },
  legend: {                      // features/keycap-hint-legend, on the footer slot - only real modes
    corner: "bottom-right", "font-size": 15, "line-height": 1.7, "colour": "rgba(255,255,255,0.7)",
    "keycap-background": "rgba(255,255,255,0.12)", "keycap-ring": "rgba(255,255,255,0.25)",
    "keycap-radius": 0.4, alignment: "right", "safe-area": true, "show-after": 0.8,
    "hide-under": 700, "live-readouts": false, "pad-width": 3,
    lines: [
      { keys: ["Del", "Backspace"], text: "clear the silk" },
      { keys: ["Click"], text: "the spider pounces" },
      { keys: ["the shelf"], text: "opens the drawer" },
    ],
    touch: [{ keys: ["tap"], text: "the spider ties on" }, { keys: ["drag"], text: "the grid drifts" }],
  },
  modal: {                       // features/object-card-modal, on the card slot
    scrim: "rgba(4,6,31,0.6)", "scrim-blur": 6, "card-width": 1360, "card-height": 840,
    "corner-radius": 20, "rise-time": 0.5, "rise-easing": "cubic-bezier(.2,.9,.25,1.1)",
    "art-aspect": "600 / 444", "filed-under-row": true, "credit-line": true,
    "keyword-row": false, "close-button": 48, "close-on-escape": true, "fold-layout": true,
    "open-multiple": false,
  },
};

const mods = {};

// ---------------------------------------------------------------- scale frame first: everything else measures --u
mods.scale = await M_viewport_scale_frame.mount(stage, CONFIG.scale);

// ---------------------------------------------------------------- our own photos, picked from the kit catalogue
const cellPics = await photos({ n: 16, category: "object", seed: 9, w: 520, h: 520 });
const cardArt  = await photos({ n: 4,  category: "object", seed: 15, w: 520, h: 385 });

const objects = await cutouts({ ids: CONFIG.keepsakes.pieces.map(p => p.id) });
CONFIG.keepsakes.pieces.forEach((p) => {
  const c = objects.find(o => o.id === p.id);
  if (c) { p.src = c.src; p.alt = c.name; }
});

CONFIG.radio["art-images"] = cardArt.map(a => a.src);

const cells = [];
CONFIG.grid.captions.forEach((cap, i) => {
  const a = cellPics[i], b = cellPics[i + 8];
  cells.push({ folder: a && a.src, object: b ? b.src : (a && a.src), alt: (b || a) && (b || a).subject,
    caption: cap, tag: `filed ${String(i + 1).padStart(2, "0")}` });
});
CONFIG.grid.cells = cells;

// ---------------------------------------------------------------- the word, split so silk can pass through it
mods.word = await M_split_wordmark_canvas_weave.mount(stage, CONFIG.word);

// ---------------------------------------------------------------- the keepsakes around it
mods.keepsakes = await M_scattered_keepsake_cluster.mount(stage, CONFIG.keepsakes);

// ---------------------------------------------------------------- the archive grid, behind everything
mods.grid = await M_inertia_drag_archive_grid.mount(stage, CONFIG.grid);

// ---------------------------------------------------------------- the header, its hover, the legend, the card
mods.nav = await M_lowercase_nav_strip.mount(stage, {
  ...CONFIG.nav, "safe-area": true, "focus-ring": "2px solid ink, offset 4px, radius 4px",
});
mods.hover = await M_strike_through_link_hover.mount(document, CONFIG.nav.hover);
mods.legend = await M_keycap_hint_legend.mount(stage, {
  ...CONFIG.legend, lines: CONFIG.legend.lines, "touch-variant": CONFIG.legend.touch,
});
mods.radio = await M_live_radio_player_card.mount(stage, CONFIG.radio);
mods.modal = await M_object_card_modal.mount(stage, CONFIG.modal);

// ---------------------------------------------------------------- the cursor: silk between the page's own words
mods.spider = await M_spider_silk_weaver.mount(stage, CONFIG.cursor);

// the pill in the header switches the cursor between the studied page's two modes: silk (the spider) and
// lens (glass-dom-magnifier: the page photographs itself and a three.js loupe refracts it). The lens and its
// libraries (three, html2canvas) are fetched only when it is picked, as on the studied build.
let lens = null, switching = Promise.resolve();
const legendFor = (mode) => mode === "lens"
  ? [{ keys: ["+", "−"], text: "a bigger or smaller lens" }, { keys: ["drag"], text: "the glass follows" },
     { keys: ["the shelf"], text: "opens the drawer" }]
  : CONFIG.legend.lines;
mods.nav.setMode(0);
mods.nav.el.addEventListener("mode-change", (e) => {
  const mode = e.detail.mode;
  switching = switching.then(async () => {
    if (mode === "lens" && !lens) {
      mods.spider.destroy(); mods.spider = null;
      const M = await import("../../features/glass-dom-magnifier/feature.js");
      lens = await M.mount(stage, CONFIG.lens);
    } else if (mode !== "lens" && lens) {
      lens.destroy(); lens = null;
      mods.spider = await M_spider_silk_weaver.mount(stage, CONFIG.cursor);
    }
    mods.legend.update({ lines: legendFor(mode) });
  }).catch((err) => console.warn("cursor mode", err));
});
window.__mode = (m) => mods.nav.setMode(m);           // for the checker and the bench

// "the shelf" opens the archive drawer over the field (Esc, or "home", closes it)
const FRONT = ".keepsake-cluster, .radio-card, .pitch, .wcv-frame, .wcv-over-wrap, .scroll-nudge";
let drawerOpen = false;
const setDrawer = (open) => {
  if (open === drawerOpen) return;
  drawerOpen = open;
  stage.classList.toggle("drawer-open", open);
  mods.nav.state.links.forEach((a) => a.toggleAttribute("data-current", a.textContent === (open ? "the shelf" : "home")));
  const d = reducedMotion ? 0 : 0.7;
  gsap.to(".archive-grid", { autoAlpha: open ? 1 : 0, duration: d, ease: "expo.out" });
  gsap.to(FRONT, { autoAlpha: open ? 0 : 1, y: open ? -10 : 0, duration: d * 0.8, ease: "expo.out", stagger: open ? 0 : 0.03 });
};
mods.nav.el.addEventListener("click", (e) => {
  const a = e.target.closest && e.target.closest(".strip-link");
  if (!a) return;
  e.preventDefault();
  setDrawer(a.textContent === "the shelf");
});
addEventListener("keydown", (e) => { if (e.key === "Escape") setDrawer(false); });

// the legend lists keys only, as on the studied page (no live counters)

// =========================================================== one scroll system, then the entrance
const lenis = (!reducedMotion) ? new Lenis({ lerp: 0.12, wheel: { easing: (t) => t }, duration: 1.1 }) : null;
window.lenis = lenis;
if (lenis) {
  lenis.on("scroll", ScrollTrigger.update);
  gsap.ticker.add((time) => lenis.raf(time * 1000));
  gsap.ticker.lagSmoothing(0);
}
gsap.set(".keepsake", { opacity: 0 });
gsap.to(".keepsake", { opacity: 1, duration: 0.7, stagger: 0.08, ease: "power3.out", delay: 0.15 });
gsap.from(".pitch-heading, .pitch-line", { y: 18, opacity: 0, duration: 0.9, ease: "power3.out", stagger: 0.1 });
gsap.from(".wcv-over-wrap", { opacity: 0, duration: 0.6, delay: 0.5 });
if (reducedMotion) gsap.set(".keepsake", { opacity: 1 });

// the header's search/menu icons and the radio card are off-limits for the spider: the attributes are
// already on them (nav sets them), so nothing extra is wired here.

ready();
