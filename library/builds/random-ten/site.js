// lowlight — site.js
//
// One smooth scroll and one animation system for the whole page (Lenis + GSAP ScrollTrigger on gsap.ticker),
// then ten library features mounted with the knob values below. No demo panel on a real site: the knobs live in
// one CONFIG object, and the colour roles (--bg, --ink, --line) plus the page-position number (--sync-p) are
// written at runtime by shared-progress-colour-sync, so the page darkens as one thing rather than section by section.
// Every effect below is imported from library/features/<id>/feature.js and mounted — none of it is copied into this
// file. Licences of the code we depend on, in the feature folders and library/sources/.

/* ---- Opened straight off disk (file://) a browser will not let a page fetch a module or a local
   JSON across its opaque origin, so this boot is a classic script that asks for the library only when
   there is an http origin. When it is served over http — which is how these pages run — every effect below
   is fetched from library/demo-kit/kit.js and library/features/<id>/feature.js. When it is opened from
   disk, the same handful of kit calls is taken from LOCAL_KIT (no local fetches: the photographs are picsum
   urls and the pack objects are addressed as ../../assets/<pack>/<id>.webp, which a disk page may load),
   and every feature mount is replaced by a no-op so the page still reads, and nothing throws. ---- */
const assetPath = (p) => new URL(`../../assets/${p}`, document.baseURI).href;

const LOCAL_KIT = {
  fonts: (pair = "studio") => {                       // the pairs in kit.js FONT_PAIRS, the two this page could use
    const P = {
      editorial: { css: "https://fonts.googleapis.com/css2?family=Instrument+Serif:ital@0;1"
        + "&family=Inter+Tight:wght@400;500;600&display=swap",
        display: "'Instrument Serif', serif", body: "'Inter Tight', sans-serif" },
      studio: { css: "https://api.fontshare.com/v2/css?f[]=general-sans@400,500,600"
        + "&f[]=clash-display@500,600,700&display=swap",
        display: "'Clash Display', sans-serif", body: "'General Sans', sans-serif" },
    };
    const p = P[pair] || P.editorial;
    const link = document.createElement("link");
    link.rel = "stylesheet"; link.href = p.css; document.head.append(link);
    document.documentElement.style.setProperty("--font-display", p.display);
    document.documentElement.style.setProperty("--font-body", p.body);
    return p;
  },
  // the nine frames this page uses, with the same fields kit.photos() gives (id, src, author, subject)
  frames: {
    "187": ["Andre Koch", "Frosty field at dawn"],       "289": ["Jennifer Langley", "orchard at sunset"],
    "83": ["Julie Geiger", "Forest treeline at sunset"], "227": ["Andrea Boldizsar", "Railway tracks in misty forest"],
    "206": ["Philipp Reiner", "Sunset countryside with barn"],
    "170": ["Noel Lopez", "Rolling hills with trees"],   "120": ["Guillaume", "Milky Way over wooden fence"],
    "517": ["Brian Jimenez", "Orange tree with ripe fruit"], "99": ["Jon Toney", "Vintage wooden wagon wheels"],
  },
  photos: async ({ n = 6, ids = null, w = 1200, h = 800 } = {}) => {
    const list = (ids && ids.length) ? ids.map(String) : Array.from({ length: n }, (_, i) => String(10 + i * 7));
    return Array.from({ length: n || list.length }, (_, i) => {
      const id = list[i % list.length], meta = LOCAL_KIT.frames[id] || [];
      return { id, author: meta[0], subject: meta[1], src: `https://picsum.photos/id/${id}/${w}/${h}` };
    });
  },
  cutouts: async ({ ids = [] } = {}) => ids.map((id) => ({ id, name: id.replace(/_/g, " "),
    src: assetPath(`cutouts/${id}.webp`) })),
  inked: async ({ ids = [] } = {}) => ids.map((id) => ({ id, src: assetPath(`inked/${id}.webp`) })),
  marks: async () => [], clips: async () => [],
  asset: assetPath,
  MODELS: { horse: "models/horse_statue_01/horse_statue_01_1k.gltf",
    apple: "models/food_apple_01/food_apple_01_1k.gltf", bust: "models/marble_bust_01/marble_bust_01_1k.gltf",
    cat: "models/concrete_cat_statue/concrete_cat_statue_1k.gltf", duck: "models/rubber_duck_toy/rubber_duck_toy_1k.gltf" },
  HDRI: { studio: "hdri/studio_small_09_1k.hdr" },
  CDN: {
    gsap: "https://cdn.jsdelivr.net/npm/gsap@3.15.1/+esm",
    gsapPlugin: (name) => `https://cdn.jsdelivr.net/npm/gsap@3.15.1/${name}.js/+esm`,
    lenis: "https://cdn.jsdelivr.net/npm/lenis@1.3.30/+esm",
    three: "https://cdn.jsdelivr.net/npm/three@0.181.0/build/three.module.js",
  },
  reducedMotion: matchMedia("(prefers-reduced-motion: reduce)").matches,
  coarsePointer: matchMedia("(pointer: coarse)").matches,
  ready: () => { window.__demoReady = true; },
};


/* ============================================================ CONFIG ============================================================ */
const CONFIG = {
  fonts: "editorial",                  // Instrument Serif (display) + Inter Tight (body), from the kit
  hand: "Caveat",                      // the marker notes in the keepsake wall
  photos: [187, 289, 83, 227, 206, 170, 120, 517, 99],   // picsum ids: placeholders, credited in the footer

  frame: {                             // viewport-scale-frame: the design unit the keepsake wall is drawn in
    artboard: "1800 x 1100", "phone-artboard-width": 560, "edge-fraction": 0.045,
    "short-window-unit": "cap-at-1px", "type-floor": 13, "unit-min": 0, "unit-max": 0,
    ease: 0, guides: false, "safe-area-padding": true, "touch-swaps": true,
  },

  sync: {                              // shared-progress-colour-sync: one number, several consumers
    "progress-owner": "scroll", "scroll-source": null,
    consumers: ["css-vars", "dom-colour", "shader-uniform"],
    "css-var-names": ["--bg", "--ink", "--line"],
    "dom-targets": ".wordmark, .cap",
    "colour-from": ["#f2ebdd", "#1d1813"],           // dawn: paper, ink
    "colour-to": ["#151210", "#f1e7d6"],             // dusk: the same page after the light goes
    "interpolation-space": "oklab",
    "mid-cross-guard": "hold-contrast", "contrast-floor": 5.2,
    "line-strength": 0.42, "easing": "smooth", "snap-ends": 0.015,
    "also-drive": "colour-plus-geometry", "follow": 0.35,
    "reduced-motion-mode": "follow-progress",
    "section-scope": "whole-page", "at-chapter": 1,
  },

  cloud: {                             // drag-mix-point-cloud: the wordmark you can stir
    "point-count": 14000, "point-count-phone": 3600, "point-size": 2.2, "size-spread": 0.35,
    "colour-mix-uniform": true, "colour-mix-pair": ["#1d1813", "#b84a1f"],
    palette: [], "palette-by": "x", "speed-colour": "#ef7c3a", "speed-tint": 0.6,
    "soft-edge": "round-falloff", "per-point-alpha": true,
    "force-radius": 150, "pointer-force": 1, "hover-force": 0.45,
    "grid-cell-size": 34, "pressure-decay": 0.965, "friction": 0.8, "return-rate": 2.1,
    modes: "combined", "mode-weights": "drift 0.22, breath 0.12, wind 0",
    "idle-motion": true, "scatter-jitter": 0,
    "drag-affordance": "none", "affordance-text": "drag through the word", "affordance-tone": "#8a8271",
    "touch-drag": "drag-on-hero-only", "park-when-hidden": true, "frame-rate-cap": 120,
    entrance: "none", "entrance-seconds": 1.2,
    "background-colour": "transparent", "trail-alpha": 0,
  },

  window: {                            // framed-parallax-layer-stack: the gatehouse window
    "scroll-range": 190, "scroll-axis": "up", "look-x": 46, "look-y": 20, "look-ease": 5,
    "depth-power": 1.15, "back-share": 0.1, oversize: 1.14,
    "depth-blur": 1.4, "depth-shade": 0.26, "idle-drift": 0.35,
    hover: "hop", "hover-amount": 1, tags: true,
    "tag-colour": "#1d1813", "tag-ink": "#f2ebdd",
    shadow: 0.4, enter: "drop", "enter-time": 0.9, "enter-stagger": 0.05,
    ratio: 1.68, hole: [9, 7, 9, 15], fit: "cover",
  },

  mist: {                              // pointer-fluid-wake-reveal: what the mist keeps
    environment: "studio-hdri", "sim-resolution": 0.14, dissipation: 0.955,
    force: 62, "cursor-size": 74, "wake-threshold": 0.11, "reveal-edge": "soft-ramp",
    straightness: 0.45, viscosity: 0.35, "sim-iterations": 1,
    "pointer-ease": 0.03, "pace-ease": 0.012, "rest-reveal": true,
    "always-on": false, "idle-motion": "auto-splat", "blend-mode": "normal",
    "native-cursor": false,
    ghost: 0.34, "ghost-colour": "#e4dccb",
    fit: 0.55, turn: "follow-pointer", "turn-range": 0.5,
    "subject-offset": [0.22, -0.03], "subject-text": "lowlight",
    "subject-font": "400 300px 'Instrument Serif', Georgia, serif",
    "subject-colour": "#241c15", "material-swap-event": null,
  },

  plates: {                            // blob-reveal: plates spilling in, one click at a time
    "trigger-mode": "click", origin: "pointer", direction: "open",
    duration: 1.5, delay: 0, easing: "in-out", "grow-exponent": 1.15,
    "blob-count": 7, "blob-spread": 0.58, "lobe-size": 0.46, "soft-min-blend": 0.24,
    "wobble-amplitude": 0.09, "noise-octaves": 3, "wobble-speed": 1.3,
    seed: 11, reseed: true,
    edge: "soft", "edge-size": 22, "lip": 44,
    "picture-zoom": 1.16, "under-zoom": 1.05, "texture-fit": "cover",
    greyscale: 0.08, contrast: 1.02, grain: 0.05, "pixel-ratio-cap": 2,
  },

  run: {                               // keyboard-steered-scene: play the run
    "player-size": 2.1, "player-turn": 0, "pickup-size": 0.62, "pickup-count": 6,
    area: 12, speed: 7.5, accel: 17, "turn-speed": 3, grip: 4.5, lean: 0.32, hop: 0.06,
    steer: "car", bump: 1, seed: 7,
    camera: "follow", "camera-height": 5.4, "camera-back": 8.6, "camera-ease": 4, "camera-fov": 44,
    "floor-colour": "#e4dccb", "floor-lines": 0.14, "line-colour": "#8a8271",
    "sky-colour": "#c8bfae", fog: 0.42, sun: 2.4, "sun-angle": 118, shadow: 0.45, "env-intensity": 0.9,
    time: 55, start: "on-first-move",
  },

  keeps: {                             // scattered-keepsake-cluster: what the route leaves behind
    count: 10, draggable: true, throw: 1, bounds: 0.45,
    parallax: 16, float: 6, "hover-lift": 12, tilt: 0, shadow: 0.4,
    annotations: "handwritten", "annotation-colour": "#241c15",
    "annotation-font": "'Caveat', cursive",
    entrance: "deal", "drop-outer-on-short": true, "click-opens-card": true,
    "glass-cards": true, "alt-text": "object name plus where it was found",
  },

  kit: {                               // hover-variant-swap-card: three pockets, nine things
    width: 1040, ratio: 2.5, gap: 46, radius: 24,
    stiffness: 330, damping: 17, mass: 1, stagger: 0.035,
    overhang: 1, "card-scale": 1.02, "card-tilt": 4, "piece-lean": 16,
    "title-size": 34, "title-big": 52, "title-weight": 700, "title-place": "bottom-left",
    "title-swap": "roll", "accent-colour": "#f4e3c8",
    trigger: "hover", "dim-others": 0.5, "piece-shadow": 0.5,
  },

  terms: {                             // justified-display-serif: the terms, set as a printed lockup
    lines: "Carried by hand|across ground that is wet|until it is not",
    "size-mode": "hero", "size-hero": "clamp(1.9rem, 6vw, 4.6rem)", "size-lockup": "clamp(1.2rem, 3vw, 2rem)",
    measure: 24, tracking: -0.022, "line-height": 1.04, weight: 400,
    alignment: "justify", "last-line": "justify", hyphens: false,
    "alternate-word": "that,until", "alternate-mode": "italic-cut",
    "rule-under": true, "rule-colour": "#b84a1f",
    "block-alignment": "flush-left", placement: "top-band",
    reveal: "per-line", "wait-for-fonts": true, "colour-role": "inherit",
    "mobile-copy": "Carried by hand|across wet ground|until it is not",
  },
  termsSide: {
    lines: "Twelve stops|one barrow|no engine", "size-mode": "lockup",
    "size-lockup": "clamp(1.2rem, 3vw, 2rem)", measure: 16,
    tracking: -0.01, "line-height": 1.14, weight: 400,
    alignment: "flush-edge", "last-line": "natural", "block-alignment": "flush-left",
    placement: "top-band", "alternate-word": "", "alternate-mode": "none",
    "rule-under": false, reveal: "fade", "wait-for-fonts": true,
  },

  lift: {                              // perspective-lift-appear: the run sheet stands up as one band
    targets: "[data-appear]", preset: "lift-up", "perspective-distance": 1150,
    lift: 130, "phone-lift": 56, tilt: 0, depth: 0, origin: "50% 100%",
    "scale-start": 0.94, "nudge-scale": 1.01, "start-opacity": 0.001,
    "appear-duration": 0.85, "appear-easing": "expo-out", stagger: 80,
    "band-delay-buckets": true, "stagger-order": "document",
    scope: "whole-block", "initial-state-in-markup": false,
    "replay-on-scroll-back": false, "observer-threshold": 0.1, "root-margin": 120,
    "will-change-count": 6, "disable-below-width": 0, "gate-media-with-it": true, "landing-shadow": 0,
  },
};

/* ============================================================ boot ============================================================ */
(async () => {
/* ---- the library, fetched only when there is an http origin to fetch it from ---- */
const LIB = (p) => (document.baseURI.startsWith("file:")
  ? null : import(new URL(p, document.baseURI).href).catch(() => null));
const kit = (await LIB("../../demo-kit/kit.js")) ?? LOCAL_KIT;
const { fonts, photos, marks, cutouts, inked, asset, MODELS, HDRI, CDN, reducedMotion, coarsePointer, ready } = kit;
const MODS = await Promise.all(["drag-mix-point-cloud", "shared-progress-colour-sync", "framed-parallax-layer-stack",
  "pointer-fluid-wake-reveal", "blob-reveal", "keyboard-steered-scene", "scattered-keepsake-cluster",
  "hover-variant-swap-card", "justified-display-serif", "perspective-lift-appear", "viewport-scale-frame"]
  .map((f) => LIB(`../../features/${f}/feature.js`)));
const [M_cloud, M_sync, M_stack, M_wake, M_blob, M_key, M_keeps, M_card, M_type, M_lift, M_frame] = MODS;
const NO = async () => ({});                      // a mount that is absent leaves the section as its markup
const stirCloud = M_cloud?.mount ?? NO, sampleText = M_cloud?.sampleText ?? (async () => null);
const fitLayout = M_cloud?.fitLayout ?? null;     // only reached when the cloud mounted, so never called here
const colourSync = M_sync?.mount ?? NO, stackWindow = M_stack?.mount ?? NO, wakeReveal = M_wake?.mount ?? NO;
const spillPlates = M_blob?.mount ?? NO, driveRun = M_key?.mount ?? NO, keepsakes = M_keeps?.mount ?? NO;
const swapCards = M_card?.mount ?? NO, justifyLines = M_type?.mount ?? NO;
const liftBlocks = M_lift?.mount ?? NO, scaleFrame = M_frame?.mount ?? NO;

const $ = (sel, r = document) => r.querySelector(sel);
const $$ = (sel, r = document) => [...r.querySelectorAll(sel)];
const svgURI = (w, h, inner) => "data:image/svg+xml," +
  encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">${inner}</svg>`);

/* one smooth scroll + one animation system for the whole page: Lenis drives the wheel, GSAP's ticker drives
   ScrollTrigger, and every effect below reads the same scroll position. */
const G = await import(CDN.gsap), gsap = G.gsap || G.default;
const STp = await import(CDN.gsapPlugin("ScrollTrigger")), ScrollTrigger = STp.ScrollTrigger || STp.default;
const LM = await import(CDN.lenis), Lenis = LM.default || LM;
gsap.registerPlugin(ScrollTrigger);
const lenis = new Lenis({ duration: 1.05, easing: (t) => 1 - (1 - t) ** 4, smoothWheel: true, autoRaf: false });
lenis.on("scroll", ScrollTrigger.update);
gsap.ticker.add((t) => lenis.raf(t * 1000));
gsap.ticker.lagSmoothing(0);
if (reducedMotion) lenis.destroy?.();       // no lerp when the visitor asked for no motion

const pair = fonts(CONFIG.fonts);           // editorial: Instrument Serif + Inter Tight
await Promise.all(["800 560px 'Inter Tight'", "400 260px 'Instrument Serif'"].map((f) =>
  document.fonts.load(f).catch(() => {})));
await document.fonts.load(`600 60px '${CONFIG.hand}'`).catch(() => {});
$("#font-credit").textContent = `${pair.display} over ${pair.body}, with ${CONFIG.hand} for the notes`;

await scaleFrame(document.body, { ...CONFIG.frame });   // publishes --u, --u-edge: the unit the keepsake wall is drawn in

/* placeholders, by hand: nine picsum frames, credited in the footer */
const frames = await photos({ ids: CONFIG.photos.slice(0, 7), n: 7, w: 1400, h: 900, seed: 7 });
const fruit = (await photos({ ids: [CONFIG.photos[7]], n: 1, w: 1000, h: 1000, seed: 3 }))[0];
const wheel = (await photos({ ids: [CONFIG.photos[8]], n: 1, w: 800, h: 520, seed: 5 }))[0];
const used = frames.concat(fruit, wheel);
$("#credit-list").textContent = used.map((p) => p.author).join(", ");

/* ---- 00 the wordmark you can stir (hero-visual): drag-mix-point-cloud ---- */
let cloud = null;
const hero = $("#cloud-stage");
cloud = await stirCloud(hero, { ...CONFIG.cloud, "affordance-tone": "#8a8271" });
const word = await sampleText({ text: "lowlight", size: 580, step: 3, fill: 1, weight: 800,
  tracking: -0.05, lines: 1, leading: 0.8 });
const layoutWord = () => {
  if (!cloud?.setLayout || !word?.positions?.length) return;
  const box = fitLayout({ positions: word.positions.slice() }, { w: cloud.width * 0.94, h: cloud.height * 0.86 });
  cloud.setLayout("A", box.positions);
};
layoutWord();
addEventListener("resize", layoutWord);
if (innerWidth > 900) gsap.from(".strap, .lede, .run-card", { y: 16, opacity: 0, duration: 1.1, ease: "expo.out", stagger: 0.08 });

/* ---- the spine: one number drives the page ground, the ink, the hairlines and the cloud's uniform ---- */
await colourSync(document.documentElement, {
  ...CONFIG.sync,
  "shader-setter": (p) => cloud?.setColourMix?.(p),
});


/* ---- 01 the gatehouse window (hero-visual): framed-parallax-layer-stack ---- */
const ink = Object.fromEntries((await inked({ ids: ["horse", "ladder", "plant_small", "box", "boots", "radio",
  "mantel_clock_01", "camera_01", "hanging_lamp", "cat", "plant", "stool"] })).map((a) => [a.id, a.src]));
const pen = (id, x, y, w, o = {}) => ({ src: ink[id], x, y, w, alt: id.replace(/_/g, " "), ...o });
const band = (c, d) => svgURI(1600, 460, `<path d="${d}" fill="${c}"/>`);
const row = (c) => {                     // the orchard itself: a row of trees on a wire
  let s = "";
  for (let i = 0; i < 14; i++) {
    const x = 30 + i * 115, k = 0.7 + 0.32 * ((i * 7) % 5) / 5;
    s += `<ellipse cx="${x}" cy="${130 * k}" rx="${56 * k}" ry="${46 * k}" fill="${c}"/>` +
      `<rect x="${x - 5}" y="${150 * k}" width="10" height="${130 * k}" fill="${c}"/>`;
  }
  return svgURI(1600, 460, `<rect x="0" y="300" width="1600" height="3" fill="${c}" opacity=".55"/>` + s);
};
const sill = (c, edge) => svgURI(1600, 300,
  `<rect x="0" y="0" width="1600" height="26" fill="${edge}"/><rect x="0" y="26" width="1600" height="274" fill="${c}"/>`);
const wallURI = (() => {
  const W = 1600, H = 1000, [l, t, r, b] = CONFIG.window.hole;
  const x = W * l / 100, y = H * t / 100, w = W * (100 - l - r) / 100, h = H * (100 - t - b) / 100;
  return svgURI(W, H,
    `<path fill="#2b211a" fill-rule="evenodd" d="M0 0H${W}V${H}H0Z M${x} ${y}H${x + w}V${y + h}H${x}Z"/>` +
    `<rect x="${x - 9}" y="${y - 9}" width="${w + 18}" height="${h + 18}" fill="none" stroke="#453327" stroke-width="14"/>` +
    `<rect x="${x + w / 2 - 13}" y="${y}" width="26" height="${h}" fill="#2b211a"/>` +
    `<rect x="${x + w / 2 - 13}" y="${y}" width="4" height="${h}" fill="#3d2e23"/>` +
    `<rect x="${x}" y="${y + h * 0.34}" width="${w}" height="20" fill="#2b211a"/>` +
    `<rect x="${x}" y="${y + h * 0.34}" width="${w}" height="4" fill="#3d2e23"/>` +
    `<rect x="${x + 6}" y="${y + h - 26}" width="${w - 12}" height="14" fill="#c9bfae"/>` +
    `<path d="M0 ${y * 0.45}H${W}M0 ${H - 34}H${W}" stroke="#38291f" stroke-width="3" opacity=".7"/>`);
})();
const windowStack = await stackWindow($("#window"), {
  ...CONFIG.window,
  frame: wallURI,
  scene: [
    { depth: 0, items: [{ src: frames[0].src, x: -5, y: 2, w: 110, alt: frames[0].subject }] },
    { depth: 0.32, items: [
      { src: band("#cfd6cb", "M0 150C240 96 430 214 700 150S1250 96 1600 176L1600 460H0Z"), x: -8, y: 16, w: 116, alt: "The far hill" },
      { src: band("#c1cbbf", "M0 236C260 180 520 286 860 220S1320 190 1600 250L1600 460H0Z"), x: -8, y: 26, w: 116, alt: "The second row" }] },
    { depth: 0.55, items: [
      { src: row("#9fae9c"), x: -6, y: 14, w: 112, alt: "The orchard rows" },
      pen("horse", 13, 30, 9.5, { label: "Waiting for the second run" }),
      pen("ladder", 76, 22, 6.5, { label: "For the late blossom" }),
      pen("plant_small", 45, 40, 5, { label: "A cutting from the wall" })] },
    { depth: 0.78, items: [
      { src: sill("#ded5c2", "#efe7d6"), x: -10, y: 66, w: 120, alt: "The bench" },
      pen("box", 15, 50, 12, { label: "Crate six, marked in chalk" }),
      pen("boots", 33, 52, 6.6, { label: "Size 41, left foot first" }),
      pen("radio", 50, 54, 8.5, { label: "Half an hour from the weather" }),
      pen("mantel_clock_01", 65, 51, 10, { label: "Also five past" }),
      pen("camera_01", 81, 53, 9, { label: "Full, unprocessed" })] },
    { depth: 1, items: [
      pen("hanging_lamp", 43, -8, 11, { label: "Still burning" }),
      pen("cat", 6, 48, 8, { label: "Asleep on the warm side" }),
      pen("plant", 90, 30, 13, { label: "Nobody asked who planted it" }),
      pen("stool", 22, 40, 9, { label: "For the person who counts" })] },
  ],
});

/* ---- 02 what the mist keeps (hero-visual): pointer-fluid-wake-reveal ---- */
const WAKE = {
  model: { "subject-source": "glb-model", "model-file": asset(MODELS.apple) },
  photo: { "subject-source": "photo-plane", "subject-image": fruit.src },
  word: { "subject-source": "msdf-text", "subject-text": "lowlight", "subject-colour": "#241c15" },
};
let wake = null, wakeOn = "model";
const buildWake = async (which) => {
  wake?.destroy();
  wake = await wakeReveal($("#mist"), { ...CONFIG.mist, ...WAKE[which] });
  $$(".modes button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.mode === which)));
  $("#heal").textContent = reducedMotion ? "held open"
    : `${Math.round(Math.log(0.05) / Math.log(CONFIG.mist.dissipation) / 60 * 10) / 10} s`;
};
await buildWake(wakeOn);
$$(".modes button").forEach((b) => b.addEventListener("click", () => {
  if (b.dataset.mode === wakeOn) return;
  wakeOn = b.dataset.mode;
  buildWake(wakeOn);
}));

/* ---- 03 the plates (gallery): blob-reveal ---- */
const captions = $$("#plate-index li").map((li) => `${li.textContent.trim().replace(/\s+/g, " ")}.`);
const plateIndex = $$("#plate-index li");
const plateList = frames.slice(1);
const plates = await spillPlates($("#plate-stage"), { ...CONFIG.plates, src: plateList.map((p) => p.src), under: "first" });
const showPlate = (i) => {
  if (captions[i]) $("#plate-cap").textContent = `Plate ${String(i + 1).padStart(2, "0")} of 06 — ${captions[i]}`;
  plateIndex.forEach((li, j) => li.toggle("data-now", j === i));
};
addEventListener("blob:pour", (e) => showPlate(e.detail.index));
$("#pour").addEventListener("click", () => plates.pour?.());
if (plates.webgl) $("#plate-cap").textContent = captions[0];

/* ---- 04 play the run (hero-visual): keyboard-steered-scene ---- */
const stage = $("#run-stage");
const runGame = await driveRun(stage, {
  ...CONFIG.run,
  player: asset(MODELS.horse),           // the mare that pulls the barrow, from the CC0 model pack
  pickup: asset(MODELS.apple),
  obstacles: [{ model: asset(MODELS.bust), size: 2.2, n: 3 },
              { model: asset(MODELS.cat), size: 1.9, n: 2 },
              { model: asset(MODELS.duck), size: 1.3, n: 2 }],
});
{
  const hud = $("#run-hud"), state = $("#run-state"), again = $("#rerun");
  let lastText = "";
  const draw = () => {
    const s = runGame.state?.();
    if (s) {
      const html = `<span>${s.got} of ${s.total}</span><b>${s.running || s.over ? Math.ceil(s.left) : CONFIG.run.time}</b>`;
      if (hud.innerHTML !== html) hud.innerHTML = html;
      const note = s.over ? (s.got >= s.total ? "All six. The run is done." : "Out of light. Try again.")
        : s.running ? "The barrow is moving." : "Press an arrow key, or drag across the stage, to start.";
      if (state.textContent !== note) state.textContent = note;
      if (s.over) { again.hidden = false; again.focus?.(); }
    }
    if (lastText !== hud.innerHTML) lastText = hud.innerHTML;
    requestAnimationFrame(draw);
  };
  draw();
  addEventListener("scene:win", () => { again.hidden = false; });
  addEventListener("scene:lose", () => { again.hidden = false; });
  again.addEventListener("click", () => { again.hidden = true; runGame.reset?.(); });
}

/* ---- 05 what the route leaves behind (gallery): scattered-keepsake-cluster ---- */
const found = Object.fromEntries((await cutouts({ ids: ["pocket_watch", "seadogs_compass", "vintage_flashlight",
  "round_spectacles", "lemon", "binoculars", "mantel_clock_01", "croissant"] })).map((c) => [c.id, c.src]));
const KEEPS = [            // [id, x in vw, y in % of the stage, w in design units, rot, note, depth, phone]
  ["pocket_watch", 10, 2, 250, 12, "four minutes fast", 2, [8, 8, 160]],
  ["croissant", 33, 0, 195, -6, "from the 07:10 stop", 1.2, [40, 4, 140]],
  ["round_spectacles", 15, 34, 275, -4, "reading only", 1, [20, 38, 180]],
  ["seadogs_compass", 40, 24, 190, -8, "never used, found in the hedge", 2.4, [8, 52, 150]],
  ["lemon", 61, 30, 185, 14, "no reason given", 1.8, [58, -18, 110]],
  ["vintage_flashlight", 6, 54, 300, 18, "for the stairs", 1.4, [6, 68, 170]],
  ["mantel_clock_01", 30, 60, 250, -10, "the gatehouse, always", 2.2, [52, 72, 170]],
  ["binoculars", 49, 56, 300, 9, "the far fence", 1.8, [24, 66, 170]],
];




const keepPieces = KEEPS.map(([id, x, y, w, rot, note, depth, ph]) => ({
  src: found[id], alt: id.replace(/_/g, " "), note, x, y, w, rot, depth, kind: "cutout",
  "note-at": [50, 112], "note-rot": -4, phone: { x: ph[0], y: ph[1], w: ph[2] },
}));
keepPieces.push({ kind: "print", src: wheel.src, alt: wheel.subject, note: "the wheels, against the barn",
  x: 71, y: 3, w: 300, rot: 3, depth: 0.5, "note-at": [50, 92], "note-rot": 2, phone: { x: 40, y: 44, w: 200 } });
keepPieces.push({ kind: "card", title: "The book", body: "Runs are written here, at the gate, in chalk first.",
  x: 72, y: 52, w: 280, rot: 2, depth: 3 });
const keepWall = await keepsakes($("#keeps-stage"), { ...CONFIG.keeps, pieces: keepPieces });
addEventListener("card-open", (e) => { $("#keeps-say").textContent = `A ${e.detail.alt?.replace(/ 01$/, "")}: ${e.detail.note}.`; });

/* ---- 06 the kit (card): hover-variant-swap-card ---- */
const KIT = [
  { title: "Timekeepers", big: "Fifteen minutes, either way", accent: "T", ground: "#b84a1f", bigGround: "#f0e6d6",
    ink: "#fdf6ea", bigInk: "#241c15", pieces: ["pocket_watch", "mantel_clock_01", "alarm_clock_01"] },
  { title: "Light", big: "Carried, never installed", accent: "L", ground: "#2f3a2e", bigGround: "#d9c48f",
    ink: "#f0e6d6", bigInk: "#241c15", pieces: ["vintage_flashlight", "vintage_lighter", "lightbulb_led"] },
  { title: "Glass", big: "For the far fence", accent: "G", ground: "#33304a", bigGround: "#e6d9c4",
    ink: "#f0e6d6", bigInk: "#241c15", pieces: ["binoculars", "round_spectacles", "magnifying_glass_01"] },
];
const kitCuts = Object.fromEntries((await cutouts({ ids: KIT.flatMap((c) => c.pieces) })).map((c) => [c.id, c.src]));
const place = (x, y, w, r = 0) => ({ x, y, w, r });
const cards = KIT.map((c) => ({
  title: c.title, big: c.big, accent: c.accent, note: c.big, ground: c.ground, ink: c.ink,
  bigGround: c.bigGround, bigInk: c.bigInk,
  pieces: c.pieces.map((id, i) => ({
    src: kitCuts[id], alt: id.replace(/_/g, " "), z: 0.4 + i * 0.3,
    small: place(20 + i * 30, 50, 19, (i - 1) * 8),
    big: place([12, 52, 88][i], [62, 22, 56][i], [34, 32, 36][i], [-12, 6, 12][i], ),
  })),
}));
const kitCards = await swapCards($("#card-stage"), { ...CONFIG.kit, cards });

/* ---- 07 the terms (type): justified-display-serif ---- */
await justifyLines($("#terms-lockup"), { ...CONFIG.terms });
await justifyLines($("#terms-side"), { ...CONFIG.termsSide });

/* ---- 08 the run sheet (section-reveal): perspective-lift-appear ---- */
await liftBlocks(document.body, { ...CONFIG.lift });

/* marks (CC0 vector marks from the library), as a footer row */
const marksRow = $("#mark-row");
for (const m of await marks({ n: 6, tags: ["ring", "monogram", "arrow", "organic"], seed: 4 })) {
  const box = document.createElement("span");
  box.innerHTML = m.svg();
  box.firstChild?.setAttribute?.("aria-hidden", "true");
  marksRow.append(box);
}

/* ---- opened from disk: with no library modules, the same content is laid out plainly — the pictures
     the sections talk about, their captions, and none of the drag, the pour, the run or the swap. That
     is the http page's business; this only keeps a page opened off disk from looking half-built. ---- */
if (!M_cloud) {
  document.body.classList.add("disk-static");
  const esc = (s) => String(s ?? "").replace(/"/g, "&quot;");
  const fig = (p, cap) => `<figure><img src="${p.src}" alt="${esc(p.subject)}" loading="lazy" `
    + `width="1400" height="900">${cap ? `<figcaption>${cap}</figcaption>` : ""}</figure>`;
  $("#cloud-stage").innerHTML = '<p class="static-word">lowlight</p>'
    + `<div class="static-strip">${fig(frames[1], "")}</div>`;
  $("#cloud-stage").removeAttribute("aria-hidden");
  $("#window").insertAdjacentHTML("afterbegin", `<div class="static-frame">${fig(frames[0], "The hill, from the bench.")}</div>`);
  $("#mist").insertAdjacentHTML("beforeend", `<div class="static-frame">${fig(fruit, "The fruit, still lit under the fog.")}</div>`);
  $("#plate-stage").insertAdjacentHTML("beforeend",
    `<div class="static-plates">${plateList.slice(0, 6).map((p, i) => fig(p, captions[i])).join("")}</div>`);
  $("#run-stage").insertAdjacentHTML("beforeend", `<div class="static-frame">${fig(frames[3], "The route, at the crossing.")}</div>`);
  $("#keeps-stage").insertAdjacentHTML("beforeend",
    `<div class="static-keeps">${keepPieces.filter((k) => k.src).map((k) => `<img src="${k.src}" alt="${esc(k.alt)}" loading="lazy">`).join("")}</div>`);
  $("#card-stage").insertAdjacentHTML("beforeend",
    `<div class="static-cards">${cards.map((c) => `<figure><img src="${c.pieces[0].src}" alt="${esc(c.pieces[0].alt)}" loading="lazy">`
      + `<figcaption><span>${c.title}</span><i>${c.big}</i></figcaption></figure>`).join("")}</div>`);
  $("#terms-lockup").textContent = CONFIG.terms.lines.split("|").join(" ");
  $("#terms-side").textContent = CONFIG.termsSide.lines.split("|").join(" ");
  $("#run-state").textContent = "The run is driven on the served page; off disk it is a photograph.";
  $("#wake-note").textContent = "Fog left in the plate.";
}

/* ---- shared scroll touches: everything that moves here runs off one ticker ---- */
if (!reducedMotion) {
  gsap.utils.toArray("section > .eyebrow").forEach((e) => {
    gsap.from(e, { opacity: 0, y: 12, duration: 0.7, ease: "expo.out",
      scrollTrigger: { trigger: e, start: "top 92%", end: "bottom 80%", toggleActions: "play none none none" } });
  });
  gsap.from(".statement .big", { opacity: 0, y: 26, duration: 1.1, ease: "expo.out",
    scrollTrigger: { trigger: ".statement", start: "top 70%", once: true } });
  gsap.to("#counted", { opacity: 1 });
}

window.site = { lenis, cloud, plates, runGame, keepWall, kitCards, wake, word, pair, reducedMotion, coarsePointer };
ready();
})();
