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
const cardMod = await import("../../features/object-card-modal/feature.js");

// ------------------------------------------------------------------------------- CONFIG
const CONFIG = {
  palette: { bg: "#A0A5B1", ink: "#3C3C54", "panel-ink": "#2F3346", "seam": "#FFFFFF", ground: "#B3B9C4" },
  inset: "clamp(16px, 3vw, 40px)",
  shell: { "page-shell": "one canvas, fixed body height, overflow hidden", "wheel-on": "canvas" },
  chrome: {
    blocks: ["wordmark"], corners: { wordmark: "top-left" },
    wordmark: ["Northyard", "Works", "\u002F\u002F Copyright \u0028c\u0029 2026 Northyard Works \u002F All rights reserved"],
    "wordmark-lines": 3, "wordmark-size": 34, "wordmark-tone": "ink",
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
    "copy-ink": "#3C3C54", "panel-copy-ink": "#2F3346",
    "block-intro-fade": 0.9, "crisp-at-dpr": true,
    "scene-aria": "One grey WebGL scene: an assembled block dome, two transmissive ice exhibits holding soft shapes, and a segmented stone rim emblem, each measured with hairline callouts.",
    "dom-mirror": true, "mirror-root": "#mirror", "mirror-focusable": true, "noscript-summary": true,
  },
  objects: {
    "block-count": 46, "block-jitter": 0.06, "block-roundness": 0.34,
    transmission: 0.86, roughness: 0.46, thickness: 1.35, "index-of-refraction": 1.42,
    "attenuation-colour": "#C9D2DD",
    environment: "procedural-cold", "environment-intensity": 1.1,
    "transmission-pass-resolution": 2, "patched-transmission-pass": true,
    "seam-emissive-colour": "#FFFFFF", "seam-width": 0.03, "seam-strength": 1.35,
    "inner-mesh": true, "inner-mesh-scale": 0.5,
    "material-variant-per-exhibit": ["ice", "ice", "ice", "stone"],
    "stone-roughness": 0.86, "ground-plane": true,
    "fog-colour": "#A0A5B1", "fog-density": 0.0125,
    "key-light-intensity": 1.15, "cast-shadows": false,
    "cheap-skin-on-weak-devices": true, "scratch-map": true,
  },
  tour: {
    exhibits: 2, "poses-per-exhibit": 3,
    "band-start": 0.18, "band-end": 0.78, "hold-centre": 0.495,
    smoothing: 0.1, "wheel-sensitivity": 900, "touch-drag-sensitivity": 1.4,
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
    "readout-count": 5, "anchor-source": "piece-centroids", "link-rule": "nearest-neighbour",
    "links-per-anchor": 1, "digits-per-readout": 2, "decimal-readouts": true, "signed-pair": true,
    "unit-label": "TEMP", "label-currency": "every-frame",
    "mark-size": 12, "mark-shape": "plus", "line-width": 1, "line-push-out": 0.22,
    "label-offset": "44 to 96 px", "label-case": "upper", "label-size": 13,
    "identity-block-lines": 2, "identity-prefix": "PROJECT", "identity-rule": true,
    "date-stamp": "D 02.12.2026", "invitation-text": "Click to explore",
    "assemble-per-label": 0.16, "assemble-time": 0.9,
    "visible-band": "0 to 1 of each exhibit's band",
    "avoid-bands": "keep labels out of a 12vw box at the frame centre and the pinned chrome bands",
    "overlay-colour": "#FFFFFF", "overlay-opacity": 0.9,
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
    "bloom-threshold": 0.7, "bloom-intensity": 0.7, "bloom-radius": 0.62, "bloom-by-scene": [0.7, 1.05, 1.2, 1.5],
    focusDistance: "on-subject", "focus-range": 6, "far-copy-blur": 1, "max-blur": 2.2,
    "aa-mode": "FXAA", "adaptive-pixel-ratio": true, "pixel-ratio-floor": 0.8,
    "linear-workspace": true, "keep-depth-buffer": true, "pass-off-order": ["bloom", "dof", "aa"],
    "bloom-on-text": false, vignette: 0.12, grain: 0.02,
    "post-profile-per-exhibit": [{ bloom: 0.7, focus: 14, range: 8 }, { bloom: 1.05, focus: 10, range: 5 },
                                 { bloom: 1.2, focus: 9, range: 4.5 }, { bloom: 1.5, focus: 8, range: 3.4 }],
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
  card: {
    scrim: "rgba(40, 42, 60, 0.42)", "scrim-blur": 2, "card-width": 640, "card-height": 620,
    "corner-radius": 0, "rise-time": 0.5, "rise-easing": "cubic-bezier(.2,.9,.25,1.08)",
    "art-aspect": "16 / 10", "filed-under-row": true, "credit-line": true, "keyword-row": true,
    "close-button": 40, "focus-ring-inside": true, "close-on-escape": true, "fold-layout": false,
    "open-multiple": false, "card-fill": "#A0A5B1", "card-ink": "#23263A", "auto-open-events": false,
  },
  // the authored tour: one band per exhibit, an intro pose and a short pose timeline each
  bands: [
    { id: "entrance", kind: "assembled-blocks", at: [0, 0, 0], scale: 1.15,
      band: [0, 0.18],
      intro: { pos: [1.0, 5.6, 17.4], look: [0, 2.3, 0], fov: 41 },
      timeline: [{ pos: [0.8, 5.1, 16.2], look: [0, 2.3, 0], fov: 40 },
                 { pos: [0.5, 4.6, 14.8], look: [0, 2.3, 0], fov: 39 }],
      code: "STAGE_NY_00", name: "Assembled block dome", radius: 3.1 },
    { id: "drift", kind: "faceted-shell", at: [-4.2, 2.6, -19], scale: 1.15, spin: 0.05,
      band: [0.18, 0.48],
      intro: { pos: [-3.2, 4.4, -10.5], look: [-4.2, 2.6, -19], fov: 44 },
      timeline: [{ pos: [-3.6, 4.0, -13.4], look: [-4.2, 2.6, -19], fov: 42 },
                 { pos: [-3.9, 3.6, -15.4], look: [-4.2, 2.6, -19], fov: 40 }],
      code: "PROJECT_NY_01", name: "Drift meristem", radius: 2.4 },
    { id: "field", kind: "faceted-shell", at: [5.4, 2.4, -37], scale: 1, spin: -0.04,
      band: [0.48, 0.78],
      intro: { pos: [4.6, 4.2, -28.5], look: [5.4, 2.4, -37], fov: 44 },
      timeline: [{ pos: [5.0, 3.9, -31.2], look: [5.4, 2.4, -37], fov: 42 },
                 { pos: [5.2, 3.5, -33.4], look: [5.4, 2.4, -37], fov: 40 }],
      code: "PROJECT_NY_02", name: "Glass field", radius: 2.2 },
    { id: "closing", kind: "ring-and-emblem", at: [0.4, 3.4, -55], scale: 1.1,
      band: [0.78, 1],
      intro: { pos: [0.4, 3.4, -47.6], look: [0.4, 3.4, -55], fov: 44 },
      timeline: [{ pos: [0.4, 3.3, -50.2], look: [0.4, 3.4, -55], fov: 42 },
                 { pos: [0.4, 3.2, -51.6], look: [0.4, 3.4, -55], fov: 41 }],
      code: null, name: null, radius: 3.2 },
  ],
  copy: {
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
    "weak-gpu-list": "Mali, PowerVR, Adreno, Intel UHD, integrated, SwiftShader, Open GL, OpenGL",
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
  scene.background = new THREE.Color("#A0A5B1");   // the canvas is opaque: the mark field prints over it, low alpha
  const camera = new THREE.PerspectiveCamera(38, innerWidth / innerHeight, 0.1, 300);
  const world = { scene, camera, renderer };
  // internal resolution falls with the device, per the template's responsive note: AA, not the pixel count,
  // holds the hairlines. The capture environment is a software renderer, so it gets 0.75 rather than 1.
  renderer.setPixelRatio(light ? 0.75 : Math.min(devicePixelRatio || 1, 2));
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
    THREE, world, text: type, pieces: ice.pieces || [],
    exhibits: CONFIG.bands.filter((b) => b.code).map((b) => ({ id: b.id, at: b.at, radius: b.radius, code: b.code, name: b.name, kind: b.kind })),
    state: rig.state,
    "overlay-ink": CONFIG.palette.ink, "identity-ink": CONFIG.palette.ink,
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
  const card = await cardMod.mount(document.body, { ...CONFIG.card });

  // 11. the copy that is not a readout: statement block, instruction, scroll hint, panel columns
  const pinned = [];
  const rightInset = 34, topInset = 34;
  pinned.push(type.text({ text: CONFIG.copy.statement, size: 13, align: "right", anchorBelow: false,
    role: "h2", ink: CONFIG.palette.ink, tracking: 0.05, rule: true,
    clip: { left: innerWidth * 0.55, right: innerWidth - rightInset, top: innerHeight, bottom: 0 } }));
  pinned[pinned.length - 1].setScreen(innerWidth - rightInset, innerHeight - topInset - 150);
  pinned.push(type.text({ text: CONFIG.copy.instruction, size: 13, role: "p", ink: CONFIG.palette.ink,
    tracking: 0.05, rule: true }));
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

  // the click-to-explore route: the exhibit under the tour opens its panel; Escape and a scrub out close it
  let openedFor = null;
  canvas.addEventListener("click", async () => {
    const b = CONFIG.bands[rig.state.exhibit];
    if (!b || !b.code) return;
    const src = (await photos({ n: 1, category: "landscape", tone: "light", tags: ["misty", "mountains", "snow"],
      w: 900, h: 560, seed: 3 + rig.state.exhibit }))[0];
    card.open({ title: b.code, credit: CONFIG.copy.panel[b.id]?.join(" "), tag: b.name, src: src?.src,
      alt: "cold study frame for " + b.name, keywords: [b.name, "measured", "bench"], folder: src?.src });
    openedFor = b.id;
  });
  canvas.addEventListener("keydown", (e) => { if (e.key === "Escape") { card.close(); openedFor = null; } });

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
      const on = st.exhibit === CONFIG.bands.findIndex((b) => b.id === id) && !openedFor;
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
    for (const id in panels) panels[id].setScreen(innerWidth * 0.63, innerHeight * 0.66);
  });
  return { gate, marks, ice, world, type, rig, call, glow, post, chrome, sound, card, cap };
}

boot().then((r) => { window.__remake = r; return true; })
  .catch((e) => { console.error("remake did not finish mounting:", (e && e.stack) || e); ready(); });
