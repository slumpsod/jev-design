// library/remakes/rolfjensen/site.js
//
// The remake: the template's structure (nav strip -> oversized object -> click states -> keyed wordmark ->
// caption line -> colophon -> playable excursion), filled with the library's feature modules and nothing else.
// Every knob value that matches the studied page is in the CONFIG below; the code for each effect lives once in
// library/features/<id>/feature.js, so a fix there reaches this page and every other page. Nothing here is the
// studied site's code, copy, name, mark, fonts or 3D: the object is the kit's CC0 marble bust, the photographs
// are the kit's own picks, and the words are ours.
import { CDN, asset, MODELS, photos, ready, reducedMotion, coarsePointer } from "../../demo-kit/kit.js";
import * as gate from "../../features/webfont-text-gate/feature.js";
import * as navStrip from "../../features/mono-nav-dot-strip/feature.js";
import * as heroStage from "../../features/pointer-steered-glb-hero/feature.js";
import * as ripple from "../../features/click-ripple-wobble/feature.js";
import * as chromeMorph from "../../features/material-chrome-morph/feature.js";
import * as sparkBurst from "../../features/spark-arc-burst/feature.js";
import * as keyedClip from "../../features/keyed-alpha-video/feature.js";
import * as trackedLine from "../../features/tracked-line-word-stagger/feature.js";
import * as actionToast from "../../features/full-bleed-action-toast/feature.js";

const COPY = {
  // ---- our own identity and copy (never the studied brand's)
  mark: "Ferrous Studio",
  wordmark: "FORM",
  navItems: "Work*, Studio, Play, Notes",
  centreStatement: "A studio of one",
  endLabel: "contact",
  caption: ["Designing,", "Writing,", "Teaching,"],
  descriptionLine: "One screen, one face: the studio answers in person, not through a feed.",
  colophon: "A one-screen stage: the object is the page.",
  propLabels: ["Vol 04", "Vol 07"],
};

const CONFIG = {
  mark: COPY.mark,
  wordmark: "FORM",
  navItems: "Work*, Studio, Play, Notes",
  centreStatement: "A studio of one",
  endLabel: "contact",
  caption: ["Designing,", "Writing,", "Teaching,"],
  descriptionLine: "One screen, one face: the studio answers in person, not through a feed.",
  colophon: "A one-screen stage: the object is the page.",
  propLabels: ["Vol 04", "Vol 07"],

  // ---- the gate: two faces on the first screen, a 1500 ms cap, one class written once
  gate: {
    "critical-faces": [],
    "gate-targets": "[data-gate]",
    "ready-class": "fonts-ready",
    cap: 1500,
    "gate-mode": "visibility-hidden",
    "preload-as": "font",
    "fetch-priority": "high",
    "fallback-stack": "'IBM Plex Mono', 'Menlo', 'Consolas', ui-monospace, monospace",
    "per-route-faces": false,
    "reveal-after-ready": "own-reveal-features",
  },

  // ---- nav: one hairline of monospace furniture, current page = a brighter dot
  nav: {
    items: COPY.navItems,
    case: "uppercase",
    tracking: 0.08,
    "size-steps": "13px, 14px at md, 15px at lg",
    "label-colour-role": "#DCDEDD",
    "dot-size": 8,
    "dot-offset": 8,
    "dot-colour": "#E8E8E8",
    "dot-rest-opacity": 0.95,
    "active-marker": "dot-brighter",
    "dim-property": "--nav-dim",
    "dim-trigger": "hero-hidden",
    "dim-floor": 0.4,
    "dim-duration": 0.85,
    "stagger-step": 0.08,
    "dim-travel": 6,
    "centre-statement": COPY.centreStatement,
    "centre-statement-breakpoint": "hide-on-phone",
    "end-control": "contact-with-arrow",
    "end-label": "contact",
    "arrow-hover-travel": 0.45,
  },

  // ---- the object: bigger than the window, turned toward the pointer, breathing on its own
  hero: {
    model: asset(MODELS.bust),
    "mobile-model": asset(MODELS.bust),      // the library has one cut of this model; the knob is ready for a lighter one
    "yaw-range": 35,
    "pitch-range": 25,
    "pointer-map": "viewport-fraction",
    "follow-strength": 0.08,
    "frame-normalise": true,
    "idle-frames": 90,
    "idle-spin-rate": 0.04,
    "idle-bob": 0.02,
    "light-drift": true,
    "hero-bleed": "full-bleed",
    "bleed-insets": "left -40%, width 180%, height 215%",
    "container-fade": 900,
    "tilt-steering": true,
    "hide-control": true,
    "model-fit": 0.12,                         // the probe frames read the object at about a sixth of the stage height
    "prop-cards": 2,
    "prop-images": [],                            // filled from the kit's photos() below
    "prop-labels": COPY.propLabels,
    "prop-spread": 1.25,
    "prop-card-scale": 1.35,
    "camera-fov": 32,
    "env-source": "room",
    "background-colour": null,
    "pixel-ratio-cap": 2,
    tint: "#9FA3AC",                        // the probe's object reads mid-grey against the near-black ground
    "aria-label": "a pale stone head, turning with the pointer",
  },

  // ---- the tap answer: a ring across the surface and one shove of the skin
  ripple: {
    origin: "hit-point",
    life: 2.6,
    "ring-speed": 1.2,
    "ring-band-sharpness": 1.6,
    "ring-falloff": 0.8,
    "ring-amplitude": 0.06,
    "ring-decay-exponent": 1.8,
    "wobble-amplitude": 0.05,
    "wobble-frequency": 6,
    "wobble-period": 1.2,
    "shared-uniforms": true,
    "max-rings": 1,
    "patch-targets": "all-standard-materials",
    "shade-crest": true,
  },

  // ---- the state the tap can undo: painted stone into polished metal
  chrome: {
    "state-trigger": "click",
    "in-speed": 0.045,
    "out-speed": 0.09,
    "chrome-metalness": 1,
    "chrome-roughness": 0.05,
    "chrome-env-intensity": 3,
    "chrome-clearcoat": 1,
    "chrome-colour": "#DCDEDD",
    "env-source": "scene-hdri",
    "clear-texture-maps": true,
    "keep-normal-map": false,
    reversible: true,
    "painted-env-intensity": 0.4,
  },

  // ---- and the storm that burns over it: accent colour is allowed here and nowhere else
  sparks: {
    "spark-count": 1300,
    "arc-count": 6,
    "arc-points": 120,
    life: 2.6,
    "arc-ttl": 0.12,
    "burst-radius": 0.42,
    spread: 0.85,
    "curl-frequency": 0.8,
    "buoyant-lift": 0.4,
    "arc-kink-frequency": 24,
    "arc-kink-amplitude": 0.14,
    "point-size-min": 2,
    "point-size-max": 7,
    "core-colour": "#F9F9F9",
    "warm-colour": "#B91C1C",
    "halo-alpha": 0.26,
    additive: true,
    "depth-test": false,
    "streak-scale": 2,
    "rearm-on-tap": true,
    "max-bursts": 1,
  },

  // ---- the keyed wordmark cell: the library ships the keying, not a clip of our own, so this is the still cut
  wordmark: {
    "matte-layout": "color-top-matte-bottom",
    "compositor": "canvas-2d",
    "poster-only-mode": true,
    "poster-until-playing": true,
    "css-fit": "contain",
    "source-sizes": "880x480",
    "pixel-ratio-cap": 1.5,
    "edge-feather": 0.02,
    "key-threshold": 0.5,
    "aria-label": "the studio wordmark, drawn over the object",
  },

  // ---- the caption line: tracked small caps assembling piece by piece
  tracked: {
    words: COPY.caption.join(", "),             // split in the markup too: punctuation stays with its word
    "description-line": COPY.descriptionLine,   // under the tracked line, sentence case
    "split-mode": "word",
    size: 13,
    tracking: 0.3,                          // em -> about 4px of air between the caps
    case: "uppercase",
    "colour-role": "#DCDEDD",
    "line-top": "700px",                    // the template's far end of the stage: the object keeps the middle,
                                            // the line runs under it (the probe's frames are object-only)
    "overlap-hero": true,                     // layered over the scene at line-top (false would put the line in the
                                          // page's own flow instead, losing the placement)
    "reveal-duration": 520,
    "reveal-stagger": 55,
    "reveal-offset": 10,
    "reveal-trigger": "fonts-ready",        // the studied page gates its text on its own faces: so does this line
    "pointer-events": false,
    "keep-on-wrap": true,
    "word-scrim": false,                    // the line runs under the object now, so it needs no ground;
    // keep it true on a page whose caption crosses the model
    "word-scrim-colour": "rgba(12, 12, 12, 0.72)",
  },

  // ---- the feedback plate: one line forced to span the window
  toast: {
    message: "ADDRESS COPIED",
    "message-variants": { copied: "ADDRESS COPIED", saved: "NOTE SAVED", denied: "CLIPBOARD BLOCKED" },
    "plate-colour": "rgba(8, 8, 10, 0.78)",
    "plate-blur": 8,
    "plate-duration": 320,
    "message-duration": 380,
    "start-scale": 0.92,
    easing: "cubic-bezier(0.16, 1, 0.3, 1)",
    hold: 1400,
    stretch: "full-bleed-textlength",
    viewbox: "1000x110",
    "text-size": 96,
    font: "var(--font-mono)",
    tracking: 0.04,
    fill: "#F9F9F9",
    announce: true,
    stacking: "one-at-a-time",
    triggers: "contact copy, save",
  },

  // ---- the excursion: a playable route, gated before anything loads
  play: {
    keys: "wasd-and-arrows",
    speed: 4,
    "turn-style": "strafe",
    "prop-count": 4,
    "camera-fov": 50,
    hud: "timer",
    "hud-time": 60,
    goal: "reach the marked ring before the countdown runs out",
    ambience: "",
    "ambience-volume": 0.4,
    "prewarm-audio": true,
    preloader: "spinner-then-crossfade",
    "gate-portrait": "still-image",
    "gate-coarse-pointer": "still-image",
    "gate-reduced-motion": "still-image",
    legend: true,
  },
};

// ---- the page itself ------------------------------------------------------------------
const stage = document.querySelector(".stage");
const wordmarkHost = document.querySelector(".wordmark");
const navEl = document.querySelector("nav");

// one wordmark still, drawn here in the page's own faces: the library ships the keying path, not a clip of our
// own (see recipe gaps), so the cell carries a poster-only cut.
async function wordmarkPoster(text) {
  await document.fonts.ready;
  const w = 880, h = 480;
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  const g = c.getContext("2d");
  g.clearRect(0, 0, w, h);
  g.fillStyle = "#F9F9F9";
  g.font = "700 168px " + '"Archivo", "Public Sans", sans-serif';
  g.textAlign = "left"; g.textBaseline = "alphabetic";
  const t = text.toUpperCase();
  g.fillText(t, 44, h * 0.62);
  // the tracked hairline under the mark: the same register as the nav furniture
  g.strokeStyle = "rgba(220,221,221,0.55)"; g.lineWidth = 2;
  g.beginPath(); g.moveTo(44, h * 0.70); g.lineTo(w - 44, h * 0.70); g.stroke();
  // the cell is the mark only: the caption line below is another feature's job, and the two must not
  // compete for the same strip of the frame.
  g.fillStyle = "rgba(138, 138, 138, 0.9)";
  g.font = "300 22px " + '"IBM Plex Mono", monospace';
  return c.toDataURL("image/png");
}

const diag = { hero: "", page: "" };
window.jevDiag = diag;
stage.addEventListener("hero:no-webgl", (e) => { diag.hero = "hero fell back: " + e.detail.why; });
if (new URLSearchParams(location.search).get("diag") === "1") {
  diag.taps = 0; diag.hits = -1;
  const cvx = () => stage.querySelector(".pshg-stage canvas");
  setTimeout(() => {
    const cv = cvx();
    if (cv) cv.addEventListener("pointerdown", (e) => {
      diag.taps++;
      const b = cv.getBoundingClientRect();
      const nx = ((e.clientX - b.left) / b.width) * 2 - 1;
      const ny = -((e.clientY - b.top) / b.height) * 2 + 1;
      const T3 = window.jevSteeredHero?.three;
      if (T3 && window.jevSteeredHero.model) {
        const ray = new T3.Raycaster(), nd = new T3.Vector2(nx, ny);
        ray.setFromCamera(nd, window.jevSteeredHero.camera);
        diag.hits = ray.intersectObject(window.jevSteeredHero.model, true).length;
      }
    });
  }, 1500);
  const pre = document.createElement("pre");
  pre.id = "diag";
  pre.style.cssText = "position:fixed;right:1rem;top:4rem;max-width:40vw;color:#B91C1C;font-size:12px;white-space:pre-wrap;z-index:9999";
  document.body.appendChild(pre);
  setInterval(() => {
    const h = window.jevSteeredHero || {};
    diag.info = h.renderer ? { points: h.renderer.info.render.points, lines: h.renderer.info.render.lines,
                                calls: h.renderer.info.render.calls } : null;
    diag.children = h.scene ? h.scene.children.map((c) => c.type) : null;
    diag.mat = h.materials && h.materials[0] ? { metal: h.materials[0].metalness, rough: h.materials[0].roughness,
      env: h.materials[0].envMapIntensity, map: !!h.materials[0].map } : null;
    pre.textContent = JSON.stringify(diag, null, 1);
  }, 900);
}

async function main() {
  document.body.classList.add("js-on");                 // the no-JS line retires once the stage boots
  // 1. the gate first: the copy containers wait for their faces, the cap makes a slow CDN readable
  const g = await gate.mount(document.body, CONFIG.gate);

  // 2. the strip of furniture: labels, dots, the centred statement, the contact control
  const n = await navStrip.mount(navEl, CONFIG.nav);

  // 3. the object: one GLB, one loop, one pointer ref; the props in front of it are the projects
  const shots = await photos({ n: 2, category: "object", tone: "dark", w: 640, h: 800, seed: 11 });
  CONFIG.hero["prop-images"] = shots.map((s) => s.src);
  const h = await heroStage.mount(stage, CONFIG.hero);

  // 4. the tap answer, all three states on the same object in the same buffer
  const r = await ripple.mount(stage, CONFIG.ripple);
  const c = await chromeMorph.mount(stage, CONFIG.chrome);
  const s = await sparkBurst.mount(stage, CONFIG.sparks);

  // 5. the keyed wordmark cell over the scene, and the caption line assembling under it
  const poster = await wordmarkPoster(COPY.wordmark);
  wordmarkHost.dataset.keyedPoster = poster;
  wordmarkHost.dataset.keyedLabel = COPY.wordmark + " - the studio wordmark";
  const w = await keyedClip.mount(wordmarkHost, CONFIG.wordmark);
  const t = await trackedLine.mount(stage, CONFIG.tracked);

  // 6. the feedback plate, armed by the contact control the page authors next to the colophon
  const plate = await actionToast.mount(document.body, CONFIG.toast);
  const contact = document.createElement("button");
  contact.className = "contact-control";
  contact.setAttribute("data-toast-trigger", "");     // the plate arms from this control
  contact.setAttribute("aria-label", "copy the studio address to the clipboard");
  contact.textContent = "Address";
  contact.addEventListener("click", async () => {
    // the plate says something different when the write was refused, and never claims success
    let ok = true;
    try { await navigator.clipboard.writeText("studio@ferrous.example"); } catch { ok = false; }
    document.dispatchEvent(new CustomEvent("jev:action", {
      detail: { outcome: ok ? "copied" : "denied", message: ok ? "ADDRESS COPIED" : "CLIPBOARD BLOCKED" },
    }));
  });
  stage.appendChild(contact);

  // 7. the one scroll system of the page: the template locks the document to one viewport, so Lenis is mounted
  //    and idle - one owner for the wheel, no scroll to smooth.
  let lenis = null;
  try {
    const L = await import(CDN.lenis);
    lenis = new (L.Lenis || L.default || L)({ autoScroll: false, duration: 0.7 });
    window.lenis = lenis;
  } catch { lenis = null; }

  // one GSAP for the page's own timings (the features use CSS transitions; nothing here tweens a feature)
  let gsap = null;
  try {
    const gs = await import(CDN.gsap);
    gsap = gs.gsap || gs.default;
  } catch { gsap = null; }

  // 8. the excursion: one nav item opens the playable route, gated before anything loads
  let playing = null;
  const playItem = [...navEl.querySelectorAll(".jevn-item")].find((el) => /play/i.test(el.textContent));
  const openRoute = async () => {
    if (playing) return playing;
    const ks = await (await import("../../features/keyboard-steered-scene/feature.js")).mount(document.body, CONFIG.play);
    document.documentElement.classList.add("playing");
    playing = { ks, close: () => { document.documentElement.classList.remove("playing"); ks.destroy(); playing = null; } };
    return playing;
  };
  playItem?.addEventListener("click", (e) => { e.preventDefault(); openRoute(); }, false);

  // the hide control is the page's button; the hero module owns its click, so nothing is wired here

  document.dispatchEvent(new CustomEvent("stage:ready", { bubbles: false }));
  ready();
  return { gate: g, nav: n, hero: h, ripple: r, chrome: c, sparks: s, wordmark: w, tracked: t, plate, lenis, gsap, openRoute };
}

main().then((api) => { window.jevPage = api; })
  .catch((err) => {
    window.jevPageError = String(err && err.stack || err);
    diag.taps = 0; diag.hits = -1;
  const cvx = () => stage.querySelector(".pshg-stage canvas");
  setTimeout(() => {
    const cv = cvx();
    if (cv) cv.addEventListener("pointerdown", (e) => {
      diag.taps++;
      const b = cv.getBoundingClientRect();
      const nx = ((e.clientX - b.left) / b.width) * 2 - 1;
      const ny = -((e.clientY - b.top) / b.height) * 2 + 1;
      const T3 = window.jevSteeredHero?.three;
      if (T3 && window.jevSteeredHero.model) {
        const ray = new T3.Raycaster(), nd = new T3.Vector2(nx, ny);
        ray.setFromCamera(nd, window.jevSteeredHero.camera);
        diag.hits = ray.intersectObject(window.jevSteeredHero.model, true).length;
      }
    });
  }, 1500);
  const pre = document.createElement("pre");
    pre.style.cssText = "position:fixed;left:1rem;bottom:1rem;max-width:60vw;color:#B91C1C;font-size:12px;white-space:pre-wrap";
    pre.textContent = "stage failed: " + (err && err.message || err);
    document.body.appendChild(pre);
    ready();                       // the page is still a page: the composition, the copy, the colophon
  });
