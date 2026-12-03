// library/remakes/noomo/site.js
//
// The remake of Noomo Labs (library/sources/sites/noomo.yaml) from library parts only: the template
// library/templates/fixed-viewport-act-scrub.yaml, its slots filled by feature modules mounted below, the knob
// values in CONFIG, our own copy, our own mark, our own photos and free fonts. No code, text, images, logo or
// 3D asset of the studied site appears here, and no effect code is copied into this page: every module is imported
// from ../../features/<id>/feature.js, so a fix to a feature reaches this page and every other page that mounts it.
import { CDN, photos, asset, MODELS, HDRI, ready, reducedMotion, coarsePointer } from "../../demo-kit/kit.js";

// every dial this design turns, in one place
const CONFIG = {
  // the 3D world the stage lives in (library/features/scene-timeline-scroll-rig)
  world: {
    source: "document", length: 2000, ease: 7, "portrait-pull": 1.25, breathe: 0.012,
    "look-x": 0.1, "look-y": 0.05, "look-ease": 2.4, roll: 0.4,
    environment: "studio", "env-intensity": 0.95, "pixel-ratio-cap": 1.6, adapt: true,
    shadows: false, fog: 0, exposure: 1.02,
    stations: [
      { name: "hero", pos: [0, 0, 8.2], look: [0, 0, 0], fov: 34, background: "#f7faff" },
      { name: "turn", pos: [1.2, 0.2, 8.1], look: [0.15, 0, 0], fov: 34, background: "#f5f9fe" },
      { name: "debris", pos: [0.3, -0.3, 7.6], look: [0, 0, 0], fov: 35, background: "#f1f6fc" },
      { name: "wide", pos: [-1.2, 0.4, 8.6], look: [-0.15, 0.05, 0], fov: 33, background: "#ecf2fa" },
      { name: "out", pos: [0, 0.9, 9.6], look: [0, 0.1, 0], fov: 31, background: "#e6eef9" },
    ],
  },
  // loader slot: the gate in front of the stage
  gate: {
    "word-one": "Enter", "word-two": "the lab", arrow: true,
    "word-size": 104, "word-colour": "#000000",
    "ring-size": 138, "ring-stroke": 1, "ring-colour": "rgba(0, 0, 0, 0.2)", "ring-fill": "#ffffff",
    "ring-label": "start", "ring-label-size": 13,
    "bracket-glyph": "[ ]", "bracket-inset": 20,
    readout: true, "readout-stops": [12, 25, 100], "readout-source": "asset-pipeline", "readout-label": "loading",
    "preview-shape": "sphere", "preview-from": 0.6, "preview-to": 1, "preview-easing": "power2.inOut",
    wipe: "opposite-edges", "wipe-time": 0.9, "stage-fade-time": 0.6,
    "release-on": "auto-when-loaded", "hold-at-100": 0.5,
    "consent-note": ["the room has its own sound", "press the switch in the corner to hear it"],
    "consent-pill": false, "skip-button": true, "min-target": 44,
  },
  // scroll slot: the invisible track, and everything the one number writes
  playhead: {
    "track-length": 10450, acts: 5, "px-per-act": 2000, "scrub-lag": 0,
    "act-easing": "power2.inOut",
    "colour-stops": "#baf6fc", "colour-stops-to": "#fffc41",
    "heading-slide": -3.2,                 // world units: their -15 was in their world scale
    "clip-duration": 25, "live-clip": 0,
    "fixed-layers": [".caption", ".masthead", ".edge-readout", "#ground", "#stage"],
    "cull-out-of-act": true, "cull-pad": 120,
    "snap-to-acts": false, "keyboard-stepping": true, "step-size": 0.06,
    "poster-progress": 0.02, "shared-frame-loop": true, "announce-acts": true,
    "act-names": ["hero", "turn", "debris", "wide", "out"],
  },
  // headline slot: the giant word, set as scene geometry behind the refracting object
  type: {
    face: "Anton", weight: 400, colour: "#000000", tracking: 0.01, "line-height": 1.2,
    // enter "none": the studied word is already-built geometry - the gate wipe, not a letter reveal, shows it
    // a condensed face at a moderate field size puts thin strokes near the field midpoint; 0.4 pushes them
    // solid, and a 150px field keeps the strokes thick enough that the edge stays crisp at 250px on screen
    thickness: 0.4, softness: 0, outline: 0, glow: 0, "enter": "none", "enter-time": 0.85, stagger: 0.008,
    "leave-time": 0.1, "pointer-bend": 0.1, "pointer-reach": 160, "field-size": 150, "always-on-top": false,
      // the studied word does not animate in: it is geometry already there when the gate wipes away
    blocks: [{ text: "PRISM WORKS", as: "h1", at: [0, 0, -4.2], size: 1.8, phone: 1.15, align: "center", colour: "#000000" }],
  },
  // hero-visual slot: the faceted glass object, one saturated subject inside it
  ball: {
    at: [0, 0, 0], shape: "crystal", size: 1.15, points: 40, ragged: 0.26, stretch: 1.0, seed: 7,
    colour: "#e9f0f8", "deep-colour": "#8f9fb8", depth: 1.0, thickness: 1.1, ior: 1.4, split: 4.5,
    roughness: 0.02, frost: 0, "frost-scale": 3, cracks: 0.02, "crack-scale": 2.6, bump: 0.18,
    env: 2.6, "clear-coat": 0.85, edges: 0.7, "edge-colour": "#ffffff",
    inside: asset(MODELS.apple), "inside-size": 0.2, "inside-colour": "#e0298a", "inside-glow": 0,
    "inside-turn": 0.22, "inside-rough": 0.42,
    turn: 0.1, follow: 0.28, bob: 0.04, press: 0.06, click: "none", "enter": true, "enter-time": 1.4,
  },
  // the chrome echoes that sit beside the object on the first two acts (a second, quiet instance)
  echoes: {
    count: 3, model: "box", "auto-spawn": false,
    "spawn-at": [-2.2, 0.9, -0.5], "cluster-scale": 4.4, "base-size": 0.4, seed: 11,
    gravity: [0, 0.02, 0], "linear-damping": 0.25, "angular-damping": 0.2, "solver-iterations": 1,
    mass: 0.2, "self-collide": false, floor: "none", bounds: [-4, -3, -4, 4, 3, 4],
    "contact-sound": "", shadows: false, "half-when-slow": false, "debug-wire": false,
    material: { colour: "#e8edf5", metalness: 0.95, roughness: 0.12 },
  },
  // background slot: registration marks on the printed ground
  marks: {
    "field-colour": null, "mark-colour": "#000000", opacity: 0.5,
    "mark-count": 6, "mark-size": 14, "mark-stroke": 1, "mark-glyph": "plus",
    placement: "seeded-random", seed: "sheet-01", margin: 0.05,
    react: "none", "pointer-reactive": false, "hide-under": 0, "layer-order": "on-top", breathe: 0.4,
  },
  // card slot: the one loud interaction
  charge: {
    "pick-proxy": "sphere", "proxy-radius": 1.5, "proxy-at": [0, 0, 0.6],
    "hold-time": 3, "min-hold": 0.15, "charge-easing": "linear",
    "progress-target": [".progress-bar"], "track-height": 13, "border-width": 2,
    "bar-fill-colour": "#000000", "bar-track-colour": "rgba(0, 0, 0, 0.25)",
    // their 3.4 -> 6.185 is a 1.819x swell; our ball is 1.05 world units, so the same ratio sits on it
    "object-scale-from": 1.0, "object-scale-to": 1.82,
    "drain-on-release": true, "drain-time": 0.6,
    "instruction-text": ["Click", "and hold"], "instruction-style": "cursor-label", "cursor-mode": "hide",
    "success-sound": "", impulse: 1.5, "gravity-fling": [0, 8, -10], "gravity-rest": [0, 2, 0],
    "gravity-ease-time": 3, "drift-time": 15,
    "repeat": "once-per-act", "keyboard-hold": true, "readout-a11y": true, "arm-hint": true,
  },
  // section-reveal slot for the act where the scene comes apart
  swarm: {
    count: 40, model: "box", "auto-spawn": true, "spawn-band": [6800, 10200],
    "spawn-at": [0, 0.4, -0.5], "spawn-offset": 5, "cluster-scale": 7.5, "base-size": 0.5,
    "scale-jitter": [0.95, 0.8, 0.75, 0.6],
    mass: 0.5, "linear-damping": 0.65, "angular-damping": 0.1,
    gravity: [0, 2, 0], "solver-iterations": 5, "quaternion-lerp": 0.4,
    floor: "none", bounds: [-9, -5, -9, 9, 5, 9],
    impulse: 1.5, "self-collide": true,
    "contact-sound": "", "contact-cooldown": 0.12, "max-contacts-per-frame": 3,
    "drift-time": 15, "drift-easing": "sine.inOut",
    shadows: false, "half-when-slow": true, "dispose-offscreen": true, "debug-wire": false, seed: 3,
    material: { colour: "#dfe6f2", metalness: 0.86, roughness: 0.2 },
  },
  // nav slot: the bracketed row, pinned top-right
  nav: {
    blocks: ["wordmark", "control-pair"],
    "chrome-shape": "pinned-panel",
    "panel-labels": [{ label: "[Work]", id: "cases" }, { label: "[Bench]", id: "bench" }, { label: "[Contact]", id: "contact" }],
    "panel-corner": "top-right", "panel-outline": false, "menu-orientation": "row",
    "label-links": "in-page-anchors", "menu-label-size": 13, "active-marker": "none",
    inset: 24, "phone-breakpoint": 700, "phone-panel-mode": "stay-pinned-shrunk",
    "unpin-at": 1, "hit-area": 40,
  },
  // section-reveal on the document rows: the margin codes of a printed sheet
  codes: {
    targets: "[data-index-row]", codes: ["{n}", "{scroll}%", "{iso}"],
    "font-size": 9, tracking: 0.12, case: "upper", figures: "tabular", face: "", weight: 400,
    colour: "#000000", opacity: 0.7, "item-gap": 24, "separator-glyph": "slash",
    "rule-above": false, "rule-below": false, align: "spread-edges",
    "live-figures": "roll", reveal: "rule-then-set", "reveal-seconds": 0.8, "pad-number": 2, "phone-items": 2,
  },
  // media slot: the sound, behind its own consent
  sound: {
    volume: 0.5, "fade-in": 1.6, "fade-out": 0.5,
    mixes: [[0.9, 0.3, 0.18], [0.3, 0.6, 0.7], [0.2, 0.9, 0.5]],
    "wind-tone": 420, "wind-gust": 0.4, "glass-rate": 0.4, echo: 0.4, rush: 0.7, "arrive-note": true,
    "label-on": "Sound: On", "label-off": "Sound: Off", look: "bars",
    position: "bottom left", inset: 28, size: 16, colour: "#ffffff", key: "s", "pause-hidden": false,
  },
  // system slot: the capsule that opens the scene's own parameters
  tune: {
    label: "tune scene", corner: "bottom-right", "pill-height": 34, "panel-width": 320,
    "open-mode": "hover-and-click",
    controls: [
      { name: "thickness", value: 2.2, min: 0, max: 6, step: 0.1, unit: "" },
      { name: "split", value: 3.1, min: 0, max: 12, step: 0.1, unit: "" },
      { name: "roughness", value: 0.08, min: 0, max: 1, step: 0.02, unit: "" },
      { name: "scene colour", kind: "colour", value: "#baf6fc", min: 0, max: 1, step: 1, unit: "colour" },
      { name: "subject", kind: "colour", value: "#e0298a", min: 0, max: 1, step: 1, unit: "colour" },
    ],
    "swatch-count": 4, "swatch-size": 28, "slider-track": "filled",
    "fill-colour": "#000000", "panel-ink": "#000000", "panel-fill": "#ffffff",
    "label-style": "mono-micro", "value-readout": true, "apply-to": "both",
    "focus-ring": true, "reset-button": true, persist: "visit", "idle-collapse": 10,
    "min-target": 44, "clamp-guard": true, "hide-when": "never",
  },
  // hover slot: the named regions of a bench frame
  hotspots: {
    targets: "[data-hotspots]", parts: ["the object", "the ground"],
    details: ["the subject sits inside the glass", "the pale ground carries the dot screen"],
    "part-rects": [[46, 44, 34, 34], [50, 82, 76, 20]],
    "part-radius": 6, links: [],
    "glow-colours": ["#baf6fc", "#fffc41"],
    "glow-size": 1.3, "glow-falloff": 0.4, "glow-strength": 0.7, "glow-follow": 0.3,
    "ramp-in": 0.18, "ramp-out": 0.4, "ramp-easing": "ease-out", "glow-blend": "screen",
    affordance: "outline", label: "chip", "cursor-mode": "pointer", "min-hit-area": 36,
    "focus-ring": "accent-ring",
  },
  // footer slot: the contact index, in bracketed columns
  footer: {
    columns: [
      { label: "Studio", links: ["Prism Works", "Bench 04", "Since 2019"], dot: true },
      { label: "Library", links: ["Templates", "Features", "Assets"], dot: false },
      { label: "Colophon", links: ["Anton", "IBM Plex Mono", "Source Sans 3"], dot: false },
      { label: "Contact", links: ["Studio email", "Riders", "Press kit"], dot: false },
    ],
    "bracket-style": "square", "label-size": 11, "link-size": 14, "label-weight": 500, "link-weight": 400,
    "link-face": "IBM Plex Mono", "case": "as-set", "line-gap": 1.35, gutter: 28, "edge-inset": 0, pad: 0,
    hover: "bracket", "dim-others": 0.4, "label-open": 8, "rule-thickness": 1, "panel-top": "hairline",
    legal: "our own copy, our own mark, all rights ours", reveal: "rise", "reveal-seconds": 0.8,
    phone: "stack",
  },
};

// our own placeholder rows: the case list, same length and rhythm as the studied one
const CASE_TITLES = ["Transmission bench", "Rigid debris study", "Printed ground kit", "Scrub timeline rig"];

const stageEl = document.getElementById("stage");

async function boot() {
  // one Lenis for the page, up before the playhead looks for it
  const Lm = await import(CDN.lenis);
  const lenis = new (Lm.Lenis || Lm.default || Lm)({ duration: 0.9, autoRaf: true, touchesUsingGestures: true });
  window.lenis = lenis;

  // 1. the world: one fixed canvas, one camera, one frame loop everybody joins
  const rigM = await import("../../features/scene-timeline-scroll-rig/feature.js");
  const rig = await rigM.mount(stageEl, { ...CONFIG.world });
  if (!rig.ok) console.warn("stage: no WebGL in this browser - the playhead falls back to its poster");

  // 2. the gate goes up over everything while the stage decodes
  const gateM = await import("../../features/ring-gauge-gate-screen/feature.js");
  const gate = await gateM.mount(document.body, { ...CONFIG.gate });
  gate.report(0.12, "loading");

  // 3. the printed ground's marks, then the word, then the object that refracts it
  const marksM = await import("../../features/crosshair-mark-field/feature.js");
  const marks = await marksM.mount(document.body, { ...CONFIG.marks });
  const typeM = await import("../../features/msdf-scene-type/feature.js");
  const type = await typeM.mount(null, { ...CONFIG.type, rig });
  const ballM = await import("../../features/ice-transmission-material/feature.js");
  const ball = await ballM.mount(null, { ...CONFIG.ball, rig });
  gate.report(0.25, "loading");

  // 4. the spine: pin the furniture, lay the track, own the one number
  const playM = await import("../../features/fixed-stage-scrub-playhead/feature.js");
  const play = await playM.mount(document.body, { ...CONFIG.playhead, rig });

  // the word slides on its act, off the same number; the copy under the stage takes over at the tail
  // heading-slide is a travel amount, not an absolute place: apply it as the difference between one write and
  // the next, so the block keeps whatever position its own feature built (centred, in our case) and only slides.
  const word = type.blocks?.[0]?.m;
  let headPrev = 0;
  if (word) play.actor({ onState: (S) => { word.position.x += S.heading - headPrev; headPrev = S.heading; } });
  play.actor({ onState: (S) => {
    const out = S.p > 0.84;
    if (out !== document.body.classList.contains("stage-out")) document.body.classList.toggle("stage-out", out);
    document.documentElement.style.setProperty("--scene-live", `rgb(${S.colour.map((x) => Math.round(x * 255)).join(" ")})`);
  }});

  // 5. the gesture, then the act it releases
  const chargeM = await import("../../features/hold-charge-timeline/feature.js");
  const charge = await chargeM.mount(document.body, { ...CONFIG.charge, rig, target: ball.group });
  const swarmM = await import("../../features/rigid-body-collision-swarm/feature.js");
  const echoes = await swarmM.mount(null, { ...CONFIG.echoes, rig });
  const swarm = await swarmM.mount(null, { ...CONFIG.swarm, rig });
  charge.onFire((f) => {
    swarm.spawn(CONFIG.swarm.count);
    swarm.impulse(f.impulse);
    swarm.gravityTo(f.gravity, 1.2, f.rest);
    swarm.drift();
  });

  // 6. the furniture: bracketed nav row, margin codes, the sound switch, the tuning capsule, the hotspots
  const navM = await import("../../features/pinned-corner-chrome/feature.js");
  const nav = await navM.mount(null, { ...CONFIG.nav });
  const codesM = await import("../../features/index-code-rule-strip/feature.js");
  const codes = await codesM.mount(document.body, { ...CONFIG.codes });
  const soundM = await import("../../features/muted-ambient-scroll-audio/feature.js");
  const sound = await soundM.mount(document.body, { ...CONFIG.sound, progress: () => (window.scrollY / (document.body.scrollHeight - innerHeight)) * 2 });
  // the capsule writes the same material the code does: every control goes through the feature's own update()
  const WRITE = {
    "thickness": (v) => ball.update({ thickness: v }),
    "split": (v) => ball.update({ split: v }),
    "roughness": (v) => ball.update({ roughness: v }),
    "scene colour": (v, c) => ball.update({ "deep-colour": v }),
    "subject": (v, c) => ball.update({ "inside-colour": v }),
  };
  CONFIG.tune.controls.forEach((c) => { c.set = WRITE[c.name]; if (c.name === "scene colour") c.cssVar = "--scene-live"; });
  const tuneM = await import("../../features/on-page-tuning-pill/feature.js");
  const tune = await tuneM.mount(document.body, { ...CONFIG.tune });
  const glowM = await import("../../features/render-hotspot-glow/feature.js");
  const glow = await glowM.mount(document.body, { ...CONFIG.hotspots });

  // 7. the photographs, picked from the kit's tagged catalogue
  const [figure] = await photos({ n: 1, category: "object", tone: "light", w: 1000, h: 667, seed: 9 });
  const fig = document.querySelector(".case-figure img");
  if (fig && figure) { fig.src = figure.src; fig.alt = figure.subject ? `${figure.subject} - bench frame` : "Bench frame"; }

  // 8. the footer index, in bracketed columns
  const footM = await import("../../features/bracketed-label-columns/feature.js");
  const foot = await footM.mount(document.getElementById("index-cols"), { ...CONFIG.footer });

  // 9. the gate reports what the pipeline really did; the scene is up, so the gate is let go now
  gate.report(1, "loading");
  gate.release("loaded");            // the studied release was a click; ours is the page saying the stage is ready
  gate.onRelease(() => { gsapEntrance(); });
  if (coarsePointer) setTimeout(() => gate.release("auto"), 1200);

  async function gsapEntrance() {
    const G = await import(CDN.gsap), gsap = G.gsap || G.default || G;
    gsap.to([".masthead", ".caption", ".edge-readout"], { autoAlpha: 1, duration: 0.4, ease: "power2.out" });
  }

  ready();
  return { rig, gate, play, type, ball, charge, swarm, echoes, marks, nav, codes, sound, tune, glow, foot, lenis };
}

boot().then((r) => { window.__remake = r; })
  .catch((e) => { console.error("remake did not finish mounting:", (e && e.stack) || e); window.__demoReady = true; });
