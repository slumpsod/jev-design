// library/remakes/igloo/site.js
// The single-canvas exhibit corridor, assembled from library parts only: one WebGL scene on a cold grey field,
// an assembled block object at the entrance, a corridor of transmissive exhibits and a closing stone emblem,
// travelled by a wheel that never scrolls a document. Every look value lives in CONFIG below; every effect comes
// from its feature module; one Lenis smooths the wheel the rig reads and one GSAP runs the page's own fades.
import { CDN, photos, ready, reducedMotion, coarsePointer } from "../../demo-kit/kit.js";
import * as THREE from "three";

const gateMod = await import("../../features/low-power-capability-gate/feature.js");
const markField = await import("../../features/crosshair-mark-field/feature.js");
const sceneType = await import("../../features/msdf-scene-type/feature.js");
const iceMat = await import("../../features/ice-transmission-material/feature.js");
const scrollRig = await import("../../features/scene-timeline-scroll-rig/feature.js");
const callouts = await import("../../features/geometry-readout-callouts/feature.js");
const pointerGlow = await import("../../features/pointer-proximity-surface-glow/feature.js");
const postChain = await import("../../features/bloom-dof-post-chain/feature.js");
const ambient = await import("../../features/muted-ambient-scroll-audio/feature.js");
const chromeMod = await import("../../features/pinned-corner-chrome/feature.js");

// ------------------------------------------------------------------------------- CONFIG
const CONFIG = {
  palette: { bg: "#A0A5B1", ink: "#FFFFFF", "panel-ink": "#F2F5F9", seam: "#FFFFFF", ground: "#A7ACB6", glow: 10 },
  inset: "clamp(16px, 3vw, 40px)",
  shell: { "page-shell": "one canvas, fixed body height, overflow hidden", "wheel-on": "canvas" },
  chrome: {
    blocks: ["wordmark"], corners: { wordmark: "top-left" },
    // one line, about 100 px wide at 30 px mono: the legal lines live in the scene type layer under it
    wordmark: ["Sledge"], "wordmark-lines": 1, "wordmark-size": 30, "wordmark-tone": "ink",
    "text-glow": 9,
    "control-pair": "none", "pill-labels": {}, "card-notch-size": 0, "card-lines": { title: "", lines: [] },
    "invert-with-section": true, "unpin-at": 1, "hit-area": 40, "clear-band": 120, "chrome-shape": "corner-blocks",
    inset: 34,
  },
  marks: {
    "mark-colour": "#FFFFFF", "mark-count": 26, "mark-size": 12, "mark-stroke": 1,
    placement: "seeded-random", seed: "bench-07", opacity: 0.5, "hide-under": 520,
    "pointer-reactive": false, "layer-order": "behind-content",
  },
  type: {
    face: "'JetBrains Mono', ui-monospace, monospace", weights: "400 700",
    "type-size": 13, "line-height": 1.45, tracking: 0.05, "case": "upper",
    "copy-ink": "#FFFFFF", "panel-copy-ink": "#F2F5F9",
    "text-glow": 7, "glow-colour": "#FFFFFF", "glow-strength": 1.1,
    "block-intro-fade": 0.9, "crisp-at-dpr": true,
    "scene-aria": "One grey WebGL scene: an assembled block dome, two transmissive ice exhibits holding soft shapes, and a segmented stone rim emblem, each measured with hairline callouts.",
    "dom-mirror": true, "mirror-root": "#mirror", "mirror-focusable": true, "noscript-summary": true,
  },
  objects: {
    // the entrance dome: rounded rough blocks in staggered courses, closed top, arched entrance at the right
    "block-count": 92, "block-courses": 8, "block-course-stagger": 0.5,
    "block-jitter": 0.05, "block-roundness": 0.22, "dome-radius": 3.4, "block-height": 0.42, "dome-sweep": 1.3, "dome-wall": 0.24,
    "block-gap": 0.02, "block-lap": 0.06,
    "light-pool": true, "light-pool-scale": 2.1, "light-pool-opacity": 0.42,
    "block-skin": "matte", "block-colour": "#8B929C", "block-roughness": 0.92, "block-metalness": 0.03,
    "block-bump-strength": 0.85,
    "entrance-arch": "right", "arch-width": 1.6, "arch-height": 1.5, "arch-depth": 2.3,
    "interior-light-colour": "#FFFFFF", "interior-light-intensity": 26, "interior-light-radius": 4.6,
    "interior-core": true, "core-scale": 0.2, "core-intensity": 0.9,
    "seam-emissive-colour": "#FFFFFF", "seam-width": 0.10, "seam-strength": 1.4,
    // the corridor shells: transmissive ice with a soft shape sealed inside
    transmission: 0.7, roughness: 0.34, thickness: 1.5, "index-of-refraction": 1.35,
    "attenuation-colour": "#BFCADB", "attenuation-distance": 3.2,
    "shell-facet-detail": 1, "shell-stretch": 1.28,
    "inner-mesh": true, "inner-mesh-scale": 0.78, "inner-mesh-softness": 0.85, "inner-mesh-colour": "#C6CDD6",
    "stone-colour": "#868C96", "stone-roughness": 0.9,
    "material-variant-per-exhibit": ["matte", "ice", "ice", "stone"],
    "piece-displacement": true, "displacement-1": 0.16, "displacement-2": 0.08, "displacement-bounce": 0.03,
    // the ground, the ranges behind it, and the fog that dissolves them
    "ground-plane": true, "terrain": "rocky-ranges",
    "terrain-size": 340, "terrain-segments": 176, "terrain-relief": 1.15,
    "terrain-noise-scale": 0.1, "terrain-rock-size": 3.4, "terrain-foreground-extra": 1.45, "terrain-colour": "#AAB1BB", "terrain-flat-shading": "faceted",
    "mountain-ranges": 4, "mountain-height": 10.5, "mountain-distance": 34, "mountain-step": 1.15, "mountain-spread": 1.1,
    "mountain-base": -7,
    "mountain-tone-near": "#7C8592", "mountain-tone-far": "#A4ABB6", "mountain-fog-blend": 0.6,
    "fog-colour": "#A0A5B1", "fog-mode": "linear", "fog-near": 14, "fog-far": 110,
    // light: a lit scene, not a blown-out white one
    "key-light-intensity": 2.1, "sky-intensity": 1.15, "fill-light-intensity": 0.42,
    "key-light-colour": "#FFFFFF", "sky-colour": "#E9EDF3", "ground-bounce": 0x8B929E,
    "cast-shadows": false, "cheap-skin-on-weak-devices": true, "scratch-map": true,
    environment: "procedural-cold", "environment-intensity": 0.8,
    "transmission-pass-resolution": 2, "patched-transmission-pass": true,
  },
  tour: {
    exhibits: 2, "poses-per-exhibit": 3,
    "band-start": 0.16, "band-end": 0.8, "hold-centre": 0.495,
    smoothing: 0.1, "wheel-sensitivity": 2400, "touch-drag-sensitivity": 1.4,
    "intro-takeover": true, "clamp-at-ends": true,
    "camera-ease": "lerp", "look-at-ease": 0.12, "fov-range": "34 to 46 degrees",
    "inner-panel-scroll": true, "panel-scroll-max": 1.6, "panel-scroll-margin": 0.18, "panel-copy-lines": 14,
    "piece-displacement": true, "displacement-1": 0.26, "displacement-2": 0.14, "displacement-bounce": 0.06,
    "scroll-hint-text": "Scroll down\nto explore", "hint-arrows": 2,
    "deep-links": ["#entrance", "#drift", "#field", "#closing"],
    "keyboard-stepping": "ArrowDown / ArrowUp step one exhibit; Space nudges one pose",
    "reduced-motion-jump": "progress tracks instantly and steps band to band",
  },
  readouts: {
    "readout-count": 5, "anchor-source": "piece-centroids",
    "link-rule": "nearest-neighbour", "links-per-anchor": 1,
    "decimal-readouts": true, "digits-per-readout": 2, "signed-pair": true, "unit-label": null,
    "mark-size": 0, "mark-shape": "dot",
    "line-width": 1, "line-push-out": 0.22,
    "label-offset": "26 to 46 px", "label-case": "none", "label-size": 12,
    "identity-block-lines": 2, "identity-prefix": "PROJECT", "identity-rule": false,
    "date-stamp": "D 02.12.2026", "invitation-text": "Click to explore", "invitation-rule": false,
    "assemble-per-label": 0.16, "assemble-time": 0.9,
    "visible-band": "0.05 to 1 of each exhibit's band",
    "avoid-bands": "keep labels out of a 12vw box at the frame centre and the pinned chrome bands",
    "overlay-colour": "#FFFFFF", "overlay-opacity": 1,
  },
  cursor: {
    "glow-radius": 4.4, "glow-colour": "#7FA6E6", "glow-strength": 0.9,
    "centre-attenuation": true, "height-fade": true, "interpolate-in": true, "pointer-ease": 0.18,
    "strength-on-press": 1.4, "off-pointer-fade": 0.6,
    "nearest-piece-highlight": true, "piece-highlight-colour": "#FFFFFF",
    "idle-strength": 0.1, "native-cursor": "keep",
    "strength-by-tour": [1, 0.5, 0.4, 0.25], "idle-breathe": true, "cost-guard": 40, "dom-fallback": true,
  },
  post: {
    passes: ["render", "bloom", "dof", "aa"],
    // bloom is the least of it here: the seams and the core are already white, so the pass only gilds them
    "bloom-threshold": 0.8, "bloom-intensity": 0.5, "bloom-radius": 0.5,
    "bloom-by-scene": [0.3, 0.4, 0.42, 0.5],
    focusDistance: "on-subject", "focus-range": 8, "far-copy-blur": 0.7, "max-blur": 1.4,
    "aa-mode": "FXAA", "adaptive-pixel-ratio": true, "pixel-ratio-floor": 1,
    "linear-workspace": true, "keep-depth-buffer": true,
    "tone-mapping": "none", exposure: 1.0,
    "pass-off-order": ["bloom", "dof", "aa"],
    "bloom-on-text": false, vignette: 0.06, grain: 0.015,
    "post-profile-per-exhibit": [{ bloom: 0.3, focus: 14, range: 11 }, { bloom: 0.4, focus: 11, range: 6 },
                                 { bloom: 0.42, focus: 11, range: 6 }, { bloom: 0.5, focus: 9, range: 4.5 }],
  },
  audio: {
    tracks: 3, "default-muted": true, "master-volume": 0.5,
    "toggle-glyph": "speaker", "toggle-label": "Sound: Off", "toggle-position": "bottom-left",
    "toggle-hit-area": 36, "ramp-per-track": [[0, 0.5, 1], [0, 0.35, 0.8, 1], [0.1, 0.6, 1]],
    "scroll-linked": true, "gain-tween-time": 0.35, "crossfade-on-fast-scrub": 1.2,
    "event-on-crossing": true, "loop-points-matched": true, "decode-in-worker": true,
    preload: "on-toggle", "pause-when-hidden": true, "state-announced": true,
    "keyboard-toggle": "s", "spatial-panning": 0, "idle-fade": 6,
  },
  // no card slot on this page: see the notes in recipe.yaml (gaps)
  card: {
    "not-mounted": true,
    scrim: "rgba(40, 42, 60, 0.42)", "scrim-blur": 2, "card-width": 640, "card-height": 620,
    "corner-radius": 0, "rise-time": 0.5, "rise-easing": "cubic-bezier(.2,.9,.25,1.08)",
    "art-aspect": "16 / 10", "filed-under-row": true, "credit-line": true, "keyword-row": true,
    "close-button": 40, "focus-ring-inside": true, "close-on-escape": true, "fold-layout": false,
    "open-multiple": false, "card-fill": "#A0A5B1", "card-ink": "#23263A", "auto-open-events": false,
  },
  // the authored tour: one band per exhibit, an intro pose and a short pose timeline each
  bands: [
    { id: "entrance", kind: "assembled-blocks", at: [0, 0, 0], scale: 1.22, openable: false,
      band: [0, 0.16],
      intro: { pos: [2.0, 3.3, 14.6], look: [0, 2.0, 0], fov: 40 },
      timeline: [{ pos: [2.0, 3.3, 14.8], look: [0, 2.2, 0], fov: 37 },
                 { pos: [1.8, 3.2, 14.2], look: [0, 2.2, 0], fov: 36 }],
      code: null, name: null, radius: 3.2 },   // the entrance carries readouts only: no identity block, no invitation
    { id: "drift", kind: "faceted-shell", at: [0.8, 3.3, -17], scale: 1.5, spin: 0.045,
      band: [0.16, 0.52],
      intro: { pos: [0.8, 3.7, -4.6], look: [0.8, 3.3, -17], fov: 39 },
      timeline: [{ pos: [0.8, 3.6, -5.8], look: [0.8, 3.3, -17], fov: 38 },
                 { pos: [0.8, 3.5, -5.2], look: [0.8, 3.3, -17], fov: 37 }],
      code: "PROJECT_NY_01", name: "Drift meristem", radius: 2.9 },
    { id: "field", kind: "faceted-shell", at: [-1.4, 3.2, -36], scale: 1.3, spin: -0.035,
      band: [0.52, 0.8],
      intro: { pos: [-1.2, 3.6, -25.2], look: [-1.4, 3.2, -36], fov: 40 },
      timeline: [{ pos: [-1.3, 3.5, -26.8], look: [-1.4, 3.2, -36], fov: 39 },
                 { pos: [-1.35, 3.5, -27.8], look: [-1.4, 3.2, -36], fov: 38 }],
      code: "PROJECT_NY_02", name: "Glass field", radius: 2.6 },
    { id: "closing", kind: "ring-and-emblem", at: [0.6, 4.0, -54], scale: 1.0,
      band: [0.8, 1],
      intro: { pos: [0.6, 4.0, -45.4], look: [0.6, 4.0, -54], fov: 40 },
      timeline: [{ pos: [0.6, 3.9, -47.4], look: [0.6, 4.0, -54], fov: 39 },
                 { pos: [0.6, 3.9, -48.8], look: [0.6, 4.0, -54], fov: 38 }],
      code: null, name: null, radius: 3.2 },
  ],
  copy: {
    legal: ["// Copyright (c) 2026 Sledge Works", "// All rights reserved"],
    statement: ["////// Statement", "We make objects that keep", "their measurements on the",
      "outside, so the work can be", "read before it is opened.", "Nothing here is finished", "until it has been visited."],
    instruction: ["Scroll to travel", "the bench, one exhibit at a time"],
    panel: {
      "drift": ["Every block is measured before it is placed,", "so the readouts you see are the",
        "objects' own numbers, not a caption written later.", "The shell holds one soft shape at its",
        "centre and lets the seams carry the light.", "Open it to read the work: the copy scrolls",
        "inside the panel while the camera holds still.", "The bench keeps no gallery and no index,", "because the tour is the index.", "Press Escape, or scrub back out of the band,", "to close the panel again."],
      field: ["A second shell, tuned to a colder attenuation.", "Its inner shape stays unreadable on purpose:", "the frame is about the measurement,", "not the specimen.", "The rim light you can see is the seam glow,", "not a lamp in the scene.", "Two hairline rules close this panel,", "and one row carries the outbound link.", "The date stamp is the day this bench was set.", "Deep links land inside one band without a tween.", "Nothing about the tour is animated twice."],
    },
  },
};

async function boot() {
  const stage = document.getElementById("stage");
  const canvas = document.getElementById("scene");
  const mirrorEl = document.getElementById("mirror");

  // 1. capability first: the studied page cost 101 requests and 1.4 MiB of JS, so the gate decides the mode
  const gate = await gateMod.mount(document.body, {
    "force-full": false, "off-under": 640,
    // the software renderer the capture runs on is a weak device: it gets the light build, honestly
    // the capture runs on a real GPU now (d3d11 + --enable-gpu), so the probe is trusted, not forced down
    "weak-gpu-list": "Mali, PowerVR, Adreno, Intel UHD, integrated, SwiftShader",
  });
  const cap = gate.state ? gate.state() : { heavy: true, verdict: "full" };
  const light = cap.heavy === false || reducedMotion;

  // 2. renderer, scene, camera: one canvas, no background (the field under it is the page ground)
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true,
    powerPreference: "high-performance" });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.transmissionResolutionScale = 0.5;   // the ice pass renders at half res; the fog hides the rest
  renderer.autoClear = true;
  renderer.localClippingEnabled = true;
  const scene = new THREE.Scene();
  // the field is not one flat value on the studied page: the sky hazes brighter above the horizon,
  // so the canvas gets a vertical gradient and the fog colour stays the mid tone.
  {
    const bgc = document.createElement("canvas"); bgc.width = 4; bgc.height = 256;
    const bg = bgc.getContext("2d");
    const lg = bg.createLinearGradient(0, 0, 0, 256);
    lg.addColorStop(0, "#C6CBD4"); lg.addColorStop(0.62, "#B3B9C3"); lg.addColorStop(1, "#9CA3AF");
    bg.fillStyle = lg; bg.fillRect(0, 0, 4, 256);
    const tex = new THREE.CanvasTexture(bgc);
    tex.colorSpace = THREE.SRGBColorSpace;
    scene.background = tex;
  }
  const camera = new THREE.PerspectiveCamera(38, innerWidth / innerHeight, 0.1, 300);
  const world = { scene, camera, renderer };
  // internal resolution falls with the device, per the template's responsive note: AA, not the pixel count,
  // holds the hairlines. The capture environment is a software renderer, so it gets 0.75 rather than 1.
  renderer.setPixelRatio(light ? 1 : Math.min(devicePixelRatio || 1, 2));
  // the canvas is the viewport: size it in px so no unit or ratio can shrink it, then match the buffer to it
  canvas.style.width = innerWidth + "px";
  canvas.style.height = innerHeight + "px";
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();

  // 3. the mark field: the page's only background, hairline plus marks on the flat ground
  const fieldHost = document.createElement("div");
  fieldHost.className = "field-host";
  stage.appendChild(fieldHost);
  const marks = await markField.mount(fieldHost, {
    ...CONFIG.marks, "field-colour": null,
    "mark-count": light ? 14 : CONFIG.marks["mark-count"],
  });

  // 4. objects: one InstancedMesh family, seam glow and the scroll displacement patched into the skin
  const ice = await iceMat.mount(stage, {
    THREE, world,
    ...CONFIG.objects,
    // the light build drops the transmission pass rather than the objects: an alpha ice skin instead
    "block-count": light ? 26 : CONFIG.objects["block-count"],
    transmission: light ? 0 : CONFIG.objects.transmission,
    "transmission-pass-resolution": light ? 1 : CONFIG.objects["transmission-pass-resolution"],
    exhibits: CONFIG.bands.map((b) => ({ id: b.id, kind: b.kind, at: b.at, scale: b.scale, spin: b.spin })),
  });
  if (ice.buildEnv) ice.buildEnv(renderer);

  // 4b. the soft shape sealed inside each shell: our own photo stand-in for the studied page's inner logo mesh,
  //     picked from the kit catalogue by category/tone/tag so it stays cold and pale under the ice
  let photoSet = await photos({ n: 6, category: "landscape", tone: "light",
    tags: ["misty", "mountains", "snow"], w: 512, h: 512, seed: 22 });
  const cold = (p) => /(snow|glacier|ice|misty lake|mountain landscape|foggy)/i.test(p.subject)
    && !/stadium|pier|balloon|building|road|city|person|bridge/i.test(p.subject);
  photoSet = photoSet.filter(cold).concat(photoSet.filter((p) => !cold(p)));   // cold subjects first
  window.__photos = photoSet.map((x) => ({ id: x.id, author: x.author, subject: x.subject }));
  const texLoader = new THREE.TextureLoader();
  texLoader.setCrossOrigin("anonymous");
  for (let i = 0; i < CONFIG.bands.length; i++) {
    const mat = ice.innerMaterials && ice.innerMaterials[CONFIG.bands[i].id];
    if (!mat || !photoSet[i]) continue;
    try {
      const img = await texLoader.loadAsync(photoSet[i].src);
      // the scene is one cold grey field: the inclusion is drawn back into it (desaturated, lifted)
      // instead of arriving as a coloured photograph.
      const pc = document.createElement("canvas"); pc.width = pc.height = 512;
      const pg2 = pc.getContext("2d");
      pg2.filter = "grayscale(1) contrast(0.82) brightness(1.16)";
      pg2.drawImage(img, 0, 0, 512, 512);
      const tex = new THREE.CanvasTexture(pc);
      tex.colorSpace = THREE.SRGBColorSpace;
      mat.map = tex; mat.emissiveMap = tex;
      mat.emissive = new THREE.Color(0x222834); mat.emissiveIntensity = 0.5;
      mat.needsUpdate = true;
    } catch { /* the picture is optional; the sealed shape survives without it */ }
  }
  if (ice.objects) for (const o of ice.objects) if (o.mesh && o.mesh.material) o.mesh.material.needsUpdate = true;
  const meshTargets = [];
  if (ice.objects) ice.objects.forEach((o) => {
    o.group.traverse((n) => { if (n.isMesh && !n.material.isLineBasicMaterial) meshTargets.push(n); });
  });

  // 5. the scene text layer: every word the page shows, plus the hidden mirror of it
  const type = await sceneType.mount(stage, {
    THREE, renderer, camera, world,
    ...CONFIG.type, "mirror-root": mirrorEl,
  });

  // 6. the tour: a wheel on the canvas feeds one normalised number that walks the camera
  const rig = await scrollRig.mount(canvas, {
    ...CONFIG.tour, camera, poses: CONFIG.bands, world,
  });

  // 7. the instrument overlay: hairline leader lines and readouts measured off the geometry
  const overlay = Object.assign({}, CONFIG.readouts);
  const call = await callouts.mount(stage, {
    ...overlay, ...CONFIG.readouts,
    THREE, world, text: type, pieces: ice.pieces || [],
    exhibits: CONFIG.bands.map((b) => ({ id: b.id, at: b.at, radius: b.radius, code: b.code, name: b.name,
      kind: b.kind, openable: b.openable !== false })),
    state: rig.state,
  });

  // 8. the pointer as a world position on the surfaces
  const glow = await pointerGlow.mount(canvas, {
    THREE, canvas, world, uniforms: ice.uniforms, pieces: ice.pieces || [],
    "target-meshes": meshTargets, ...CONFIG.cursor,
  });

  // 9. the post chain, with the type layer drawn after it so labels stay sharp
  const subjects = [];
  if (ice.objects) ice.objects.forEach((o) => subjects.push(o.group.getWorldPosition(new THREE.Vector3())));
  const post = await postChain.mount(document.body, {
    THREE, renderer, world, overlay: type.layer, subjects,
    ...CONFIG.post,
    passes: light ? ["render", "bloom", "aa"] : CONFIG.post.passes,
    "aa-mode": light ? "FXAA" : CONFIG.post["aa-mode"],
    "post-profile-per-exhibit": light ? CONFIG.post["post-profile-per-exhibit"].map((p) => ({ ...p, bloom: p.bloom * 0.5 }))
      : CONFIG.post["post-profile-per-exhibit"],
  });

  // 10. chrome, the honest audio switch, and the panel the exhibits open into
  const chrome = await chromeMod.mount(document.getElementById("chrome"), { ...CONFIG.chrome });
  const sound = await ambient.mount(document.body, { ...CONFIG.audio, "toggle-root": document.body });

  // 11. the copy that is not a readout: statement block, instruction, scroll hint, panel columns
  const pinned = [];
  const rightInset = 34, topInset = 34;
  pinned.push(type.text({ text: CONFIG.copy.statement, size: 12, align: "right", anchorBelow: false,
    role: "h2", ink: CONFIG.palette.ink, tracking: 0.05, rule: false, glow: 9,
    clip: { left: innerWidth * 0.55, right: innerWidth - rightInset, top: innerHeight, bottom: 0 } }));
  pinned[pinned.length - 1].setScreen(innerWidth - rightInset, innerHeight - topInset - 150);
  const legal = type.text({ text: CONFIG.copy.legal, size: 11, role: "p", ink: CONFIG.palette.ink,
    tracking: 0.06, lh: 1.5 });
  legal.setScreen(34, innerHeight - 34 - 58);
  pinned.push(type.text({ text: CONFIG.copy.instruction, size: 12, role: "p", ink: CONFIG.palette.ink,
    tracking: 0.05, rule: false }));
  pinned[pinned.length - 1].setScreen(34, 34 + 78);

  const hintLines = type.text({ text: CONFIG.tour["scroll-hint-text"].split("\n"), size: 13, role: "p",
    ink: CONFIG.palette.ink, align: "center" });
  hintLines.setScreen(innerWidth / 2, 46);
  const arrows = type.text({ text: Array(Math.max(1, CONFIG.tour["hint-arrows"])).fill("^").join(" "), size: 13,
    role: "p", ink: CONFIG.palette.ink, align: "center" });
  arrows.setScreen(innerWidth / 2, 26);

  // the interior copy column of each corridor exhibit: 11-13 px, never wider than 26ch, own bounded travel
  const panels = {};
  for (const b of CONFIG.bands) {
    if (!CONFIG.copy.panel[b.id]) continue;
    panels[b.id] = type.panel({ text: CONFIG.copy.panel[b.id], size: 12, role: "p", body: true,
      ink: CONFIG.palette["panel-ink"], tracking: 0.02, lh: 1.45,
      clip: { left: innerWidth * 0.62, right: innerWidth - 34, top: innerHeight * 0.72, bottom: innerHeight * 0.2 } });
    panels[b.id].setScreen(innerWidth * 0.63, innerHeight * 0.66);
    panels[b.id].setOpacity(0);
  }

  // the click-to-explore route is deliberately inert on this page: the library's photo modal is a
  // different design's furniture, and the reviewer's note for this remake is that a click must not
  // open one. The invitation line stays as the studied page shows it; the route that closes a panel is
  // the tour itself - scrub out of the band and the exhibit returns to its shell.
  // 12. one motion system: Lenis smooths the wheel the rig reads, GSAP runs the page's own fades
  const L = await import(CDN.lenis);
  const lenis = reducedMotion ? null : new (L.Lenis || L.default || L)({
    duration: 1.1, autoRaf: true, wheel: { easing: (t) => t }, preventDefault: false,
  });
  window.lenis = lenis;
  const G = await import(CDN.gsap);
  const gsap = G.gsap || G.default || G;
  gsap.set([".chrome", ".mirror"], { autoAlpha: 0 });
  const tl = gsap.timeline({ delay: 0.35 });
  tl.to([".chrome"], { autoAlpha: 1, duration: 0.6, ease: "power2.out" }, 0);
  tl.to([".mirror"], { autoAlpha: 1, duration: 0.6, ease: "power1.inOut" }, 0.1);

  // 13. the loop: one chase on the tour value, everything else reads it
  let tPrev = performance.now();
  let first = true;
  function frame(now) {
    window.__frames = (window.__frames || 0) + 1;
    const dt = Math.min(0.05, (now - tPrev) / 1000);
    tPrev = now;
    rig.updateLive(dt);
    const st = rig.state;
    if (ice.setProgress) ice.setProgress(st.progress);
    if (ice.spin) ice.spin(dt);
    if (glow.updateLive) glow.updateLive(dt, st);
    if (call.updateLive) call.updateLive(dt, st);
    if (sound.updateLive) sound.updateLive(dt, st);
    // the scroll hint rides the rig: present mid-band, gone at the ends and on the closing object
    const want = st.hintVisible ? 1 : 0;
    hintLines.__state.want += (want - hintLines.__state.want) * 0.12;
    hintLines.setOpacity(hintLines.__state.want);
    arrows.setOpacity(hintLines.__state.want);
    arrows.setScreen(innerWidth / 2, 26 + Math.sin(now / 1000 * 2) * 3);
    // the interior copy column: bounded travel inside its own frame while the camera holds still
    for (const id in panels) {
      const on = st.exhibit === CONFIG.bands.findIndex((b) => b.id === id);
      panels[id].setOpacity(on ? 1 : 0);
      panels[id].setScroll(st.panelScroll * 120);
    }
    if (post.render) post.render(dt, st);
    else { renderer.render(scene, camera); type.render(); }
    if (first) { first = false; ready(); }
  }
  const tick = (now) => { frame(now); requestAnimationFrame(tick); };
  requestAnimationFrame(tick);

  // 14. resize: the canvas is the viewport, and the pinned copy relayouts with it
  addEventListener("resize", () => {
    canvas.style.width = innerWidth + "px";
    canvas.style.height = innerHeight + "px";
    renderer.setSize(innerWidth, innerHeight, false);
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    for (const h of pinned) h.place();
    hintLines.setScreen(innerWidth / 2, 46);
    legal.setScreen(34, innerHeight - 34 - 58);
    for (const id in panels) panels[id].setScreen(innerWidth * 0.63, innerHeight * 0.66);
  });
  return { gate, marks, ice, world, type, rig, call, glow, post, chrome, sound, cap };
}

boot().then((r) => { window.__remake = r; return true; })
  .catch((e) => { console.error("remake did not finish mounting:", (e && e.stack) || e); ready(); });
