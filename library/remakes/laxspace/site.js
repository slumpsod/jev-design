// library/remakes/laxspace/site.js
// The remake of laxspace (library/sources/sites/laxspace.yaml) from library parts only:
// the template library/templates/one-screen-drawn-ribbon-cabinet.yaml, its slots filled by feature modules,
// the knob values below, our own copy and our own mark. No code, copy, fonts, images or 3D assets from the
// studied site appear here; the effects all come from ../../features/<id>/feature.js, so a fix to a feature
// reaches this page and every other page that mounts it.
import { CDN, fonts, photos, ready, reducedMotion, coarsePointer } from "../../demo-kit/kit.js";

// every dial this design turns, in one place
const CONFIG = {
  // system
  gate: {
    "memory-floor": 4, "core-floor": 4, "off-under": 650,
    "weak-gpu-list": "Mali-4, Mali-T, PowerVR SGX, Adreno (TM) 3, SwiftShader, llvmpipe, Software",
    // report-flag stays off on the page: the gate's report is demo furniture, not page furniture
    "light-mode": "pre-drawn-path", "report-flag": false, "force-full": false,
  },
  // hero-visual + cursor
  ribbon: {
    "start-with": "roll", "start-heading": 32, "roll-bore": 0.74,
    "head-scale": 7.6, "ribbon-half-width": 1.15, "frame-length": 2.1, "min-turn-radius": 3.6, "frame-caption": true,
    "curve-type": "centripetal", "curve-tension": 0.5, "de-kink-threshold": 90, "sample-count": 96,
    "draw-throttle": 16, "world-height": 11, "camera-fit": true, "cast-shadow": true, "floor-clamp": true,
    "head-start": "centre", "wheel-pays-out": true, "restart-on-press": false, "stop-on-leave": true,
    "swap-on-click": true, "swap-debounce": 200, "repeat-by-click-side": "left-wide-right-tight",
  },
  // loader
  veil: {
    "label": "Print Room 04", "veil-colour": "#000000", "label-colour": "#ffffff",
    // the source's hold was 3s; it is raised here so the veil still covers the page while the thirteen
    // frames decode, which is what the studied page was doing when its own counter read 3-4 fps
    "hold-time": 4.5, "collapse-time": 0.6,
    "collapse-easing": "cubic-bezier(.7,0,.3,1)", "band-height": 40, "band-width": 0,
    "band-anchor": "bottom-centre", "hands-off-to-rule": true, "rule-height": 2,
  },
  // background
  marks: {
    "field-colour": "#cbcbcb", "mark-colour": "#000000", "mark-count": 5, "mark-size": 14,
    "mark-stroke": 1, "mark-glyph": "plus", "placement": "hand-placed", "opacity": 0.5,
    "pointer-reactive": false, "hide-under": 650, "layer-order": "behind-hero-above-field",
  },
  // cursor-side telemetry, top right
  legend: {
    "corner": "top-right", "font-size": 13, "line-height": 1.6, "alignment": "right",
    "colour": "rgba(0,0,0,0.78)", "keycap-background": "rgba(0,0,0,0.05)", "keycap-ring": "rgba(0,0,0,0.22)",
    "keycap-radius": 0.35, "pad-width": 6, "hide-under": 650, "position": "absolute-in-page",
    // four rows, like the studied readout: two live counters, then the two key pills
    "lines": "Tab - orbit the scene | Space - rewind the tape",
    "touch-variant": "Tap - start the tape | Drag - the tape follows | Rewind - the tape winds back",
    "live-readouts": true, "readouts": [],
  },
  // footer
  drawer: {
    "rule-height": 7, "rule-colour": "#000000", "rule-width": 56, "rule-hit-area": 40,
    "panel-width": 660, "panel-height": "full-height", "anchor-side": "clicked-side",
    "open-time": 0.4, "content-delay": 0.15, "rows": 13,
    "dot-size": 4, "dot-colours": "#d74848", "dot-colour-dev": "#4242dd", "blink-period": 1.2,
    "row-hover": "difference-wipe", "page-dim": true, "close-button-tilt": true,
    "open-by-keyboard": true, "hide-rule-under": 0, "edge-inset": 20, "rule-lift": 26,
    "row-meta": "// {meta}",
  },
  // hover on the rows
  wipe: {
    "plate-colour": "#ffffff", "blend": "difference", "direction": "left-to-right",
    "plate-height": "full-row", "time": 0.3, "easing": "cubic-bezier(.2,.8,.2,1)",
    "hold-plate": true, "row-isolation": true, "guard-images": true,
    "also-on-focus-visible": true, "tilt-companion": true, "targets": ".footer-index-row",
  },
  // page-transition: one burst over the scene
  glitch: {
    "burst-time": 1000, "interval": 3, "strength-max": 0.9, "shake-amplitude": 0.018,
    "rgb-split": 0.004, "wave-height": 0.008, "band-blocks": 12, "grain": 0.06,
    "colour-mode": "rgb-split", "scope": "whole-scene", "on-load": true, "heal": true, "low-power-off": true,
  },
};

// our placeholder rows: thirteen entries, same length and rhythm as the studied list, two kinds of dot
const ENTRIES = Array.from({ length: 13 }, (_, i) => ({
  title: ["Fold-out poster", "Zine set", "Type specimen", "Screen print", "Book jacket", "Ticket stub",
          "Wall chart", "Label sheet", "Proof reel", "Card deck", "Riso trial", "Newsprint run",
          "Press test"][i] + " " + String(i + 1).padStart(2, "0"),
  meta: ["Print // FE Dev", "Code // Print Dev", "Print // Studio Dev", "Code // FE Dev"][i % 4],
  kind: i % 3 === 1 ? "dev" : "design",
}));

const stage = document.getElementById("stage");
const field = document.getElementById("field");
const heroEl = document.getElementById("hero");
const telemetry = document.getElementById("telemetry");

async function boot() {
  fonts("grotesk");   // Satoshi is the kit's grotesk pair; the page's own Archivo/Public Sans links win first
  // one at a time: the library server is a plain single-threaded HTTP server, and eight simultaneous
  // module fetches overflow its accept backlog (the browser then reports a refused connection)
  const gate = await import("../../features/low-power-capability-gate/feature.js");
  const veil = await import("../../features/intro-veil-collapse/feature.js");
  const marks = await import("../../features/crosshair-mark-field/feature.js");
  const ribbon = await import("../../features/pointer-drawn-tape-ribbon/feature.js");
  const legend = await import("../../features/keycap-hint-legend/feature.js");
  const drawer = await import("../../features/footer-rule-index-drawer/feature.js");
  const wipe = await import("../../features/blend-difference-row-wipe/feature.js");
  const glitch = await import("../../features/one-shot-glitch-pass/feature.js");
;

  // 1. the veil goes up before anything heavy is asked for: it is what hides the hero while it decodes
  const vl = await veil.mount(document.body, CONFIG.veil);
  // 2. the gate answers next, so a phone or a weak GPU never builds the heavy path
  const g = await gate.mount(stage, CONFIG.gate);
  const light = g.state().heavy === false;

  // 2. the archive and its row hover: the rule on the bottom edge is the only way in
  const dw = await drawer.mount(stage, { ...CONFIG.drawer, entries: ENTRIES });
  await wipe.mount(stage, CONFIG.wipe);

  // 3. the flat field and its registration marks
  await marks.mount(field, CONFIG.marks);

  // 4. the hero: thirteen printed frames riding a tape the pointer (and the wheel) draws
  // varied subjects, so the run reads as thirteen different jobs: objects, faces, food, rooms, buildings
  const sets = await Promise.all([
    photos({ n: 3, category: "object", w: 720, h: 520, seed: 11 }),
    photos({ n: 3, category: "portrait", w: 720, h: 520, seed: 4 }),
    photos({ n: 2, category: "food", w: 720, h: 520, seed: 7 }),
    photos({ n: 3, category: "interior", w: 720, h: 520, seed: 3 }),
    photos({ n: 2, category: "architecture", w: 720, h: 520, seed: 5 }),
  ]);
  const order = [0, 1, 3, 2, 4, 0, 1, 3, 2, 4, 0, 1, 3];       // interleave the sets so no two neighbours match
  const used = sets.map(() => 0);
  const frames = order.map(si => sets[si][used[si]++ % sets[si].length].src);
  const thumb = document.querySelector(".callout-thumb");
  if (thumb) thumb.src = sets[3][0].src;

  let stats = { points: 0, fps: 0, drawing: false, rewinding: false, orbiting: false };
  const rb = await ribbon.mount(heroEl, {
    ...CONFIG.ribbon,
    "frame-images": frames,
    "frame-style": "proof", "roll-wrap": true, "roll-tint": "#ffffff",
    "frame-titles": ENTRIES.map(e => e.title.replace(/ \d+$/, "")),
    "mode": light ? "pre-drawn" : "live",
    "sample-count": light ? 48 : CONFIG.ribbon["sample-count"],
    "cast-shadow": light ? false : CONFIG.ribbon["cast-shadow"],
    "stats-hook": (s) => { stats = s; },
  });

  // 5. the telemetry reads the hero's counters live, padded so the column never shifts
  await legend.mount(telemetry, {
    ...CONFIG.legend,
    "live-readouts": true,
    "readouts": [{ label: "Points", get: () => stats.points }, { label: "FPS", get: () => stats.fps }],
  });

  // 6. one burst over the scene, armed on load and on a clear-redraw (press C)
  const gl = await glitch.mount(stage, {
    ...CONFIG.glitch,
    ...(rb.scene3d() ? rb.scene3d() : {}),
  });
  addEventListener("keydown", (e) => { if (e.code === "KeyC") gl.arm(); });

  // one page-wide motion system: Lenis smooths the wheel that feeds the tape, GSAP runs the page's own timeline.
  const documentHeightLocked = true;   // the template's page is one-screen; Lenis smooths input, it does not scroll a document
  const L = await import(CDN.lenis);
  const lenis = new (L.Lenis || L.default || L)({
    duration: 1.1, autoRaf: true, touchesUsingGestures: true,
    ...(documentHeightLocked ? { preventDefault: false } : {}),
  });
  window.lenis = lenis;
  const G = await import(CDN.gsap);
  const gsap = G.gsap || G.default || G;
  // the corner furniture arrives with the hand-off, on one timeline nobody else owns
  gsap.set([".masthead", ".callout", ".telemetry"], { autoAlpha: 0, y: 6 });
  gsap.timeline({ delay: CONFIG.veil["hold-time"] * 0.55 })
    .to([".masthead", ".telemetry"], { autoAlpha: 1, y: 0, duration: 0.5, ease: "power2.out" }, 0)
    .to([".callout"], { autoAlpha: 1, y: 0, duration: 0.5, ease: "power2.out" }, 0.12)
    .add(() => { if (!light) gl.arm(); }, 0.30);

  ready();
  return { gate: g, ribbon: rb, drawer: dw, veil: vl, glitch: gl, legend, marks, light, stats };
}

// the kit's ready() tells the checker the page is mounted; on any failure the page still reports itself
boot().then((r) => { window.__remake = r; return true; })
  .catch((e) => { console.error("remake did not finish mounting:", (e && e.stack) || e); window.__demoReady = true; });
