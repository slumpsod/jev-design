// library/remakes/noomo/site.js
//
// The remake of Noomo Labs (library/sources/sites/noomo.yaml) from library parts only: the template
// library/templates/fixed-viewport-act-scrub.yaml, its slots filled by feature modules mounted below, the knob
// values in CONFIG, our own copy, our own mark, our own photos and free fonts. No code, text, images, logo or
// 3D asset of the studied site appears here, and no effect code is copied into this page: every module is imported
// from ../../features/<id>/feature.js, so a fix to a feature reaches this page and every other page that mounts it.
import { CDN, photos, ready, reducedMotion, coarsePointer } from "../../demo-kit/kit.js";

// every dial this design turns, in one place
const CONFIG = {
  // the 3D world the stage lives in (library/features/scene-timeline-scroll-rig)
  world: {
    source: "document", length: 2000, ease: 7, "portrait-pull": 1.1, breathe: 0.008,
    "look-x": 0.09, "look-y": 0.05, "look-ease": 2.4, roll: 0.4,
    environment: "studio", "env-intensity": 0.95, "pixel-ratio-cap": 1.5, adapt: true,
    shadows: false, fog: 0, exposure: 1.02,
    stations: [
      { name: "hero", pos: [0, 0, 8.2], look: [0, 0, 0], fov: 34, hold: 0.5, background: "#dcd8e3" },
      { name: "turn", pos: [0.9, 0.35, 7.4], look: [0.1, 0.1, 0], fov: 34, background: "#dcd8e3" },
      { name: "inside", pos: [-0.2, 0.5, 4.6], look: [0, 0.35, 0], fov: 36, background: "#dcd8e3" },
      { name: "debris", pos: [-1.3, 0.1, 7.8], look: [0, 0, 0], fov: 34, background: "#dcd8e3" },
      { name: "out", pos: [0, 0, 8.6], look: [0, 0, 0], fov: 34, background: "#dcd8e3" },
    ],
  },
  // loader slot: the gate in front of the stage
  gate: {
    "word-one": "Enter", "word-two": "the lab", arrow: true, "word-size": 118, "word-colour": "#000000",
    "ring-size": 138, "ring-stroke": 1, "ring-colour": "rgba(0, 0, 0, 0.2)", "ring-fill": "#ffffff",
    "ring-label": "start", "ring-label-size": 14, "bracket-glyph": "[ ]", "bracket-inset": 20,
    readout: true, "readout-stops": [], "readout-source": "asset-pipeline", "readout-label": "loading",
    "preview-shape": "none", wipe: "opposite-edges", "wipe-time": 0.9, "stage-fade-time": 0.8,
    "release-on": "ring-click", "consent-note": ["the room has its own sound.", "press the switch in the corner to hear it"],
    "consent-pill": false, "skip-button": false, "min-target": 44, ground: "linear-gradient(#f7faff, #b4cbf5)",
  },
  // scroll slot: the invisible track, and everything the one number writes
  playhead: {
    "track-length": 10450, acts: 5, "px-per-act": 2000, "scrub-lag": 0,
    "act-easing": "power2.inOut",
    "colour-stops": "#baf6fc", "colour-stops-to": "#fffc41",
    "heading-slide": -1.1,                 // world units an act
    "clip-duration": 25, "live-clip": 0,
    "fixed-layers": [],
    "cull-out-of-act": true, "cull-pad": 120,
    "snap-to-acts": false, "keyboard-stepping": true, "step-size": 0.06,
    "poster-progress": 0.02, "shared-frame-loop": true, "announce-acts": true,
    "act-names": ["hero", "turn", "inside", "debris", "out"],
  },
  // headline slot: the giant word, flat and black, standing in the world behind the ball
  type: {
    face: "Anton", weight: 400, colour: "#000000", tracking: -0.005, "line-height": 1.2,
    thickness: 0, softness: 0, outline: 0, glow: 0, enter: "none", "pointer-bend": 0, "field-size": 300, "always-on-top": false,
    blocks: [{ text: "PRISM LAB", as: "p", at: [0, 2.6, -2.4], size: 2.32, align: "center", colour: "#000000" }],
  },
  // hero-visual slot: the ball of glass tiles, and what swims inside it
  ball: { at: [0, 0, 0], radius: 1.64, rows: 11, seed: 5 },
  jelly: { at: [0.02, 0.86, 0], size: 0.46, "arm-length": 3, "thread-length": 4.4 },
  ground: {},
  // card slot: the one loud interaction
  charge: {
    "pick-proxy": "sphere", "proxy-radius": 1.7, "proxy-at": [0, 0, 0],
    "hold-time": 3, "min-hold": 0.15, "charge-easing": "linear",
    "progress-target": [".progress-bar"], "track-height": 13, "border-width": 2,
    "bar-fill-colour": "#000000", "bar-track-colour": "#000000",
    "drain-on-release": true, "drain-time": 0.6,
    "instruction-text": ["Press", "and hold"], "instruction-style": "disc", "cursor-mode": "hide",
    "success-sound": "", impulse: 1.5, "gravity-fling": [0, 8, -10], "gravity-rest": [0, 2, 0],
    "gravity-ease-time": 3, "drift-time": 15,
    "repeat": "always", "keyboard-hold": true, "readout-a11y": true, "arm-hint": true,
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
    material: { color: "#dfe6f2", metalness: 0.86, roughness: 0.2 },
  },
  // nav slot: the bracketed row, pinned top-right
  nav: {
    blocks: ["wordmark", "control-pair"],
    "chrome-shape": "pinned-panel",
    "panel-labels": [{ label: "[WORK]", id: "cases" }, { label: "[BENCH]", id: "bench" }, { label: "[CONTACT]", id: "contact" }],
    "panel-corner": "top-right", "panel-outline": false, "menu-orientation": "row",
    "label-links": "in-page-anchors", "menu-label-size": 14, "active-marker": "none", "active-label-tone": "same",
    inset: 20, "phone-breakpoint": 700, "phone-panel-mode": "stay-pinned-shrunk",
    "unpin-at": 1, "hit-area": 40,
  },
  // media slot: the sound, behind its own consent
  sound: {
    volume: 0.5, "fade-in": 1.6, "fade-out": 0.5,
    mixes: [[0.9, 0.3, 0.18], [0.3, 0.6, 0.7], [0.2, 0.9, 0.5]],
    "wind-tone": 420, "wind-gust": 0.4, "glass-rate": 0.4, echo: 0.4, rush: 0.7, "arrive-note": true,
    "label-on": "ON", "label-off": "OFF", look: "bars",
    position: "bottom left", inset: 13, size: 14, colour: "#ffffff", key: "s", "pause-hidden": false,
  },
  // system slot: the capsule that opens the scene's own parameters
  tune: {
    label: "tune the scene", mark: "jelly", corner: "bottom-right", "pill-height": 36, "panel-width": 320,
    "open-mode": "hover-and-click",
    controls: [
      { name: "bend", value: 0.44, min: 0, max: 1.5, step: 0.02, unit: "" },
      { name: "colour split", value: 0.02, min: 0, max: 0.2, step: 0.005, unit: "" },
      { name: "haze", value: 0, min: 0, max: 0.7, step: 0.02, unit: "" },
      { name: "shine", value: 0.9, min: 0, max: 2, step: 0.05, unit: "" },
      { name: "subject", kind: "colour", value: "#c46fd6", min: 0, max: 1, step: 1, unit: "colour" },
      { name: "wash", kind: "colour", value: "#c3d0e6", min: 0, max: 1, step: 1, unit: "colour" },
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
      { label: "Studio", links: ["Prism Lab", "Bench 04", "Since 2019"], dot: true },
      { label: "Library", links: ["Templates", "Features", "Assets"], dot: false },
      { label: "Colophon", links: ["Anton", "IBM Plex Mono", "Source Sans 3"], dot: false },
      { label: "Contact", links: ["Studio email", "Riders", "Press kit"], dot: false },
    ],
    "bracket-style": "square", "label-size": 14, "link-size": 16, "label-weight": 500, "link-weight": 400,
    "link-face": "IBM Plex Mono", "case": "as-set", "line-gap": 1.35, gutter: 28, "edge-inset": 0, pad: 0,
    hover: "bracket", "dim-others": 0.4, "label-open": 8, "rule-thickness": 1, "panel-top": "hairline",
    legal: "our own copy, our own mark, all rights ours", reveal: "rise", "reveal-seconds": 0.8,
    phone: "stack",
  },
};


// one line for each act, over the bar
const LINES = ["Pull the light apart and watch it return", "Every tile carries its own strip of the word", "Something alive in the middle of it", "Four pieces from the bench", "Now read the rest"];

const $ = (s) => document.querySelector(s);
const stageEl = $("#stage");
const F = (id) => import(`../../features/${id}/feature.js`);

async function boot() {
  const Lm = await import(CDN.lenis);
  const lenis = new (Lm.Lenis || Lm.default || Lm)({ duration: 0.9, autoRaf: true, anchors: true });
  window.lenis = lenis;

  // 1. the gate goes up first, and says what is really loaded
  const gate = await (await F("ring-gauge-gate-screen")).mount(document.body, CONFIG.gate);
  gate.report(0.12, "loading");

  // 2. the world: the printed ground, the word, what swims, and the ball in front of all three
  const rig = await (await F("scene-timeline-scroll-rig")).mount(stageEl, CONFIG.world);
  const ground = await (await F("dot-dome-ground")).mount(stageEl, { ...CONFIG.ground, rig });
  const type = await (await F("msdf-scene-type")).mount(null, { ...CONFIG.type, rig });
  gate.report(0.4, "loading");
  const jelly = await (await F("drifting-jellyfish")).mount(null, { ...CONFIG.jelly, rig });
  const ball = await (await F("glass-tile-ball")).mount(null, { ...CONFIG.ball, rig });
  gate.report(0.7, "loading");
  // a tall window is narrower than the word: the world shrinks to it
  if (rig.ok) rig.onSize((w, h) => { const word = type.blocks?.[0]; if (!word) return; const s = Math.min(1, (w / h) / 1.45); word.m.scale.set(2.16 * s, -2.32 * s, 2.32); word.m.position.x = -word.L.w * 1.08 * s; word.m.position.y = 0.28 + 1.34 * s + heading0; const b = Math.min(1, (w / h) / 0.95); ball.group && ball.update({ radius: 1.64 * b }); jelly.update({ size: 0.46 * b, at: [0.02, 0.86 * b, 0] }); });

  // 3. the spine: one number off the scroll, and everything that reads it
  const play = await (await F("fixed-stage-scrub-playhead")).mount($("#track"), { ...CONFIG.playhead, rig });
  const word = type.blocks?.[0]?.m, line = $(".caption-line"), hots = [...document.querySelectorAll(".hot")];
  let slid = 0, shown = 0;
  const V = rig.ok ? hots.map((h, i) => new rig.T.Vector3([-1.15, 1.1, -0.95, 1.2][i], [0.95, 0.6, -0.55, -0.75][i], 0.6)) : [];
  play.actor({ onState: (S) => {
    if (word) { const x = -Math.sin(Math.min(1, S.p * 1.2) * Math.PI) * -CONFIG.playhead["heading-slide"]; word.position.x += x - slid; slid = x; }
    const q = S.p * 5, open = q < 1.2 ? 0 : q < 2.6 ? (q - 1.2) / 1.4 : q < 3.8 ? 1 : Math.max(0, 1 - (q - 3.8) / 1.0);
    ball.open?.(open * 0.95);
    if (S.act !== shown) { shown = S.act; line.textContent = LINES[S.act]; }
    document.body.classList.toggle("at-cases", q > 2.7 && q < 4);
  } });
  if (rig.ok) rig.afterFrame(() => { hots.forEach((h, i) => { const p = rig.project(V[i]); h.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px)`; }); });

  // 4. the gesture: the stage stays shut until it has been held, or someone asks for the scroll instead
  const charge = await (await F("hold-charge-timeline")).mount(document.body, { ...CONFIG.charge, rig });
  const swarm = await (await F("rigid-body-collision-swarm")).mount(null, { ...CONFIG.swarm, rig });
  const enter = () => { document.body.classList.remove("is-shut"); lenis.resize(); lenis.start(); };
  charge.onCharge((p) => ball.swell(p));
  charge.onFire(() => { ball.burst(); jelly.beat(); enter(); });
  if (!reducedMotion && !coarsePointer && rig.ok) { document.body.classList.add("is-shut"); lenis.stop(); }
  $(".enter-plain").addEventListener("click", () => { enter(); lenis.scrollTo(innerHeight * 1.4, { duration: 2 }); });
  document.addEventListener("click", (e) => { const a = e.target.closest('a[href^="#"]'); if (!a) return; e.preventDefault(); e.stopPropagation(); enter(); lenis.scrollTo(a.getAttribute("href"), { duration: 1.6 }); }, true);
  new IntersectionObserver((es) => { const on = es[0].isIntersecting; document.body.classList.toggle("is-reading", on); charge.enabled = !on; }, { rootMargin: "0px 0px -45% 0px" }).observe($("#document"));

  // 5. the furniture
  const nav = await (await F("pinned-corner-chrome")).mount(null, CONFIG.nav);
  const sound = await (await F("muted-ambient-scroll-audio")).mount(document.body, { ...CONFIG.sound, progress: () => (scrollY / Math.max(1, document.documentElement.scrollHeight - innerHeight)) * 2 });
  const WRITE = { bend: (v) => ball.update({ bend: +v }), "colour split": (v) => ball.update({ split: +v }), haze: (v) => ball.update({ haze: +v }), shine: (v) => ball.update({ shine: +v }), subject: (v) => jelly.update({ colour: v }), wash: (v) => ground.update({ "wash-a": v }) };
  CONFIG.tune.controls.forEach((c) => { c.set = WRITE[c.name]; });
  const tune = await (await F("on-page-tuning-pill")).mount(document.body, CONFIG.tune);
  const glow = await (await F("render-hotspot-glow")).mount(document.body, CONFIG.hotspots);
  const pics = await photos({ n: 4, category: "object", tone: "light", w: 1000, h: 667, seed: 9 });
  document.querySelectorAll(".case img").forEach((im, i) => { const p = pics[i % pics.length]; im.src = p.src; im.alt = p.subject || "Bench photograph"; });
  const foot = await (await F("bracketed-label-columns")).mount($("#index-cols"), CONFIG.footer);

  // 6. in: the gate has said what it had to, the words part and the ball assembles
  lenis.resize();
  gate.report(1, "ready");
  gate.onRelease(() => document.body.classList.add("is-in"));
  ball.replay?.();
  setTimeout(() => { ball.replay?.(); gate.release("loaded"); }, reducedMotion ? 0 : 900);
  await new Promise((r) => setTimeout(r, reducedMotion ? 1500 : 3600));
  ready();
  return { rig, gate, play, type, ball, jelly, ground, charge, swarm, nav, sound, tune, glow, foot, lenis };
}
const heading0 = 0;

boot().then((r) => { window.__remake = r; })
  .catch((e) => { console.error("remake did not finish mounting:", (e && e.stack) || e); window.__demoReady = true; });
