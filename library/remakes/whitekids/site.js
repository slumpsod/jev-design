// library/remakes/whitekids/site.js
// One black stage, one photoreal book, the whole read inside it: swipe sideways and its pages turn.
// Everything here is library parts - the one-screen-object-page-reader template, the feature modules it names,
// knob values tuned against workspace/probe/whitekids/, our own copy and our own printed plates. One GSAP
// system drives the page (the read's paused timeline and the fades); this page does not scroll by design.
import { CDN, photos, ready, reducedMotion, coarsePointer } from "../../demo-kit/kit.js";

const gate = await import("../../features/low-power-capability-gate/feature.js");
const glow = await import("../../features/bloom-glow-backdrop/feature.js");
const reader = await import("../../features/drag-scrub-page-turn/feature.js");
const bounds = await import("../../features/object-bounds-css-sync/feature.js");
const plates = await import("../../features/layered-print-parallax/feature.js");
const lockup = await import("../../features/justified-display-serif/feature.js");
const index = await import("../../features/serif-chapter-index/feature.js");
const captions = await import("../../features/progress-synced-captions/feature.js");
const cta = await import("../../features/oval-cta-hover-lift/feature.js");
const chrome = await import("../../features/pinned-corner-chrome/feature.js");

// ------------------------------------------------------------------------------- CONFIG
const CH = {
  // our campaign, in the studied page's rhythm: two short lockup lines, six chapter names of two to four words,
  // a caption per page (a heading and one short line), a two-word imperative, a two-line dedication.
  "lockup-lines": ["Talking With Kids", "About Fairness"],
  "lockup-mobile": ["Talking With Kids", "About Fairness"],
  "alternate-word": "with",
  chapters: ["Where They Ask", "Name the Thing", "Share the Load", "Keep the Door", "Say It Again"],
  captions: [
    "Where They Ask / Begin with the question they already asked you, not the one you were dreading.",
    "Name the Thing / Say out loud what you both notice, then say what you did about it.",
    "Share the Load / Fair is not the same as equal; show the difference with the dishes.",
    "Keep the Door / Answer twice as long as they asked, and leave the last sentence open.",
    "Say It Again / The second telling is for the child who could not hear the first.",
  ],
  cta: "open it",
  dedication: "For the families who would rather practise than lecture.",
  "credit-maker": "Fair-Start Guide, by the Common Kitchen Project",
  "credit-links": [{ label: "Share this", href: "#" }, { label: "Field notes", href: "#" },
                   { label: "Sign the pledge", href: "#" }, { label: "Typeface: Newsreader", href: "#" },
                   { label: "Open licence", href: "#" }],
};

const CONFIG = {
  palette: { bg: "#000000", "bg-sampled": "#070708", ink: "#FFFFFF", muted: "#8F8F8F",
             ground: "#141010", warm: "#B56845", cool: "#152F55" },
  gate: { "off-under": 700, "memory-floor": 4, "core-floor": 4, "light-mode": "still-image",
          "report-flag": false, "heavy-features": "3d hero, per-frame morphs, ground sheen",
          "window-shape-rules": "short landscape band (960x540) drops the camera parallax" },
  glow: { discs: 1, "disc-colour": "#5b6572", "disc-size": 48, "disc-offset-y": -4, "peak-alpha": 0.13,
          "mid-stop": 0.4, "edge-stop": 1, shape: "radial-gradient", blend: "screen", grain: true,
          "grain-strength": 0.035, "grain-size": 200, parallax: 0, "ride-fixed": "page-fixed",
          "text-guard": "none", "grow-from": 0.6, "grow-duration": 1.1, targets: ".stage" },
  object: {
    "page-count": CH.chapters.length, "page-art": [], "cover-art": [],
    "object-width-fraction": 0.30, "object-ratio": 1.55, "object-thickness": 0.062,
    "object-roll": -0.22, "object-yaw": 0.14,
    "camera-elevation": 40, "camera-fov": 36,
    "cover-colour": "#232326", "page-colour": "#efece4", "ground-colour": "#12100f",
    "env-intensity": 0.1, "ground-size": 26, "ground-fade": 0.075,
    "page-edge-warm": "#B56845", "page-edge-cool": "#152F55",
    "flip-duration": 0.5, "timeline-ease": "none", "cover-open-rotation": 3.1416, "assembly-slide": 0.5,
    "drag-surface-width": 400, snap: "nearest", "throw-momentum": true, "drag-axis": "horizontal",
    "click-zones": true, "click-zone-min-hit": 44, "keyboard-step": true,
    "jump-duration": 1.5, "jump-ease": "power3.inOut", "progress-smoothing": 1,
    "ground-plane": true, "ground-tile-repeat": 30, "ground-roughness": 0.34, "ground-metalness": 0.7,
    "pixel-ratio-cap": 2, "renderer-antialias": false, "clear-colour": "#070708",
    // the print is charcoal and paper, not grey plastic: a soft top light, a cool fill, a rim, low exposure
    "key-intensity": 1.45, "fill-intensity": 0.3, "rim-intensity": 0.38, "exposure": 0.9,
    "pointer-parallax": 0.2, "light-parallax": 0.2, "pointer-edge-dead-zone": 0.1,
    "ambient-drift": true, "ambient-drift-speed": 8,
    "ignore-input-on": ".dspt-interactive,.cta-oval,.sc-btn,a,button",
    "end-slide-off": true,
  },
  art: { layers: 6, amplitude: 0.02, "move-factors": ".25,.25 .5,.5 2,1 1,1 1.5,.1 3,.1",
         "rotation-credit": 0.1, "ambient-drift": true, "ambient-drift-speed": 8,
         "blend-mode": "alpha-mix", "layer-order": "back-to-front", "parallax-axes": "both",
         "edge-dead-zone": 0.1, "texture-wrap": "clamp", "keep-material-maps": true, lighting: "standard",
         "dom-fallback": true, "premultiplied-alpha": false },
  lockup: { "lines": CH["lockup-lines"].join("|"), "mobile-copy": CH["lockup-mobile"].join("|"),
           "size-mode": "lockup",
           // the frames hold the lockup to about a fifth of the stage width; the studied CSS asked for a huge
           // justified line, so the template offers both and this page takes the smaller plate
           "size-lockup": "clamp(1.15rem, 1.45vw, 1.55rem)", "size-hero": "clamp(2.5rem, 9vw, 7rem)",
           measure: 21, tracking: -0.015, "line-height": 1.12, alignment: "justify", "last-line": "justify",
           hyphens: false, "alternate-word": CH["alternate-word"], "alternate-mode": "italic-cut",
           "feature-settings": '"dlig" 1', "block-alignment": "centred-axis", placement: "top-band", "rule-under": true,
           "colour-role": "inherit", weight: 400, "wait-for-fonts": true, reveal: "fade" },
  index: { chapters: CH.chapters.join("|"), numbers: "superscript", "number-style": "two digits, tabular",
           size: "clamp(24px, 3.4vw, 52px)", tracking: -0.012, "line-height": 1.06, alignment: "justify",
           "last-line": "natural", hyphens: false, "italic-active": true, "italic-source": "own-italic-cut",
           "inactive-dim": 0.55, "active-marker": "italic-and-number", rule: true, "rule-thickness": 1,
           "rule-colour": "#8f8f8f", "rule-blend": "darken", placement: "right-edge", "column-width": 19,
           inset: 24, "link-to-page": true, "hover-state": "dim-up", "min-hit-area": 44,
           "current-announce": true, "mobile-mode": "horizontal-strip", reveal: "fade-in" },
  captions: { captions: CH.captions.map(c => c.split(" / ").join(" / ")).join(" | "),
              "appear-point": 0.5, "clear-point": 1.25, dwell: 0.25, "peak-opacity": 1,
              "rise-offset": 8, "blur-out": 0, placement: "upper-band", "offset-from-object": 0.55,
              measure: 26, "heading-size": 21, "body-size": 16, "colour-role": "ink",
              scrim: false, "pointer-events": false, announce: true, "scrub-back": true,
              "reveal-only-once": false, "page-number-mark": false },
  cta: { label: CH.cta, "oval-height": 48, "oval-width-mode": "fixed", "border-width": 1,
         fill: "transparent", "hover-fill": "transparent", "focus-ring": "1px",
         "icon-frames": 3, "icon-size": 21, "icon-cycle": 500, "icon-timing": "steps", "icon-loops": "infinite",
         "hover-target": "cover", "lift-angle": 0.098, "lift-duration": 750, "lift-ease": "power4.out",
         "breath-nudges": 2, "breath-angle": 0.075, "breath-delay": 2, "breath-repeat-delay": 4,
         "breath-while-idle": false, "restart-on-hover": true, "intro-fly-in": true,
         "intro-camera-distance": 10, "intro-duration": 1.8, "intro-ground-roughness": 0.34,
         "intro-ground-metalness": 0.7, "intro-object-drop": 0.6, "arm-once": true,
         // 0.57143 is the studied ratio; at our object's measured height it lands the oval at 0.71 of the stage
         placement: "below-object", "placement-offset": 0.98, "min-hit-area": 44, cursor: "pointer" },
  chrome: { blocks: [], corners: {}, inset: 24, "control-pair": "none", "wordmark-lines": 1,
            "wordmark-size": 0, "card-lines": { title: "", lines: [] }, "chrome-shape": "corner-blocks",
            "credit-lines": { left: CH["credit-maker"], right: CH["credit-links"] },
            "credit-tone-alpha": 0.5, "credit-links": true, "clear-from-object": 0 },
  sync: { props: "--object-width, --object-height, --object-bottom, --object-top, --window-height, --ui-offset, --object-centre-x, --object-centre-y",
          "measure-mode": "bbox-corners", "include-children": true, pad: 0,
          "ratio-height-over-width": 0.57143, "write-target": "root", debounce: 120,
          "re-measure-on": "resize-load-font-turn", "stage-height-prop": true,
          "min-object-width": 120, "type-floor": 13, "static-fallback": "33vw" },
};

// ----------------------------------------------------------------------------- the stage
const stage = document.getElementById("stage");
const cap = await gate.mount(stage, CONFIG.gate);
const light = cap.state().heavy === false;      // a phone or a weak GPU gets the stills instead of the scene

// our own printed plates: dark kit photos as the ink wash, our blocks on top, six transparent layers
const platesFor = async (n) => {
  // dark still lifes from the kit's catalogue as the ink wash under each plate
  let shots = await photos({ n, category: "object", tone: "dark", w: 512, h: 512, seed: 11 });
  if (shots.length < n) shots = shots.concat(await photos({ n, category: "texture", tone: "dark", w: 512, h: 512, seed: 11 }));
  const out = [];
  for (let i = 0; i < n; i++) {
    const c = document.createElement("canvas"); c.width = c.height = 512;
    const g = c.getContext("2d");
    const img = new Image();
    img.src = (shots[i % shots.length] || {}).src || "";
    await img.decode().catch(() => {});
    g.globalAlpha = 0.16 + 0.05 * (i % 3);
    if (img.width) g.drawImage(img, 0, 0, 512, 512);
    // the plate's own printed marks: every layer carries part of one picture
    g.globalAlpha = 0.85;
    g.strokeStyle = ["#efece4", "#d8c9b4", "#b56845", "#152f55", "#efece4", "#8f8f8f"][i % 6];
    g.lineWidth = 1 + i;
    for (let r = 0; r < 3 + i; r++) {
      const y = 90 + r * 62 + i * 9;
      g.beginPath(); g.moveTo(60, y);
      g.quadraticCurveTo(256, y - 34 - 12 * ((r + i) % 3), 452, y + 8 * ((r * i) % 3));
      g.stroke();
    }
    out.push(c);
  }
  return out;
};
const artPlates = await platesFor(CONFIG.art.layers);   // the transparent plates, on a kit photo wash
const leafArt = Array.from({ length: CONFIG.object["page-count"] }, (_, i) => leafPlate(i));

// the cover plate: a dark hardcover carrying a centred block of our own title, typeset after the webfonts land
async function coverPlate() {
  const c = document.createElement("canvas");
  c.width = 768; c.height = Math.round(768 * CONFIG.object["object-ratio"]);
  const g = c.getContext("2d");
  g.fillStyle = CONFIG.palette["cover-colour"] || CONFIG.object["cover-colour"];
  g.fillRect(0, 0, c.width, c.height);
  const grd = g.createLinearGradient(0, 0, c.width * 0.9, c.height * 0.35);
  grd.addColorStop(0, "rgba(255,255,255,0.13)"); grd.addColorStop(0.5, "rgba(255,255,255,0.03)");
  grd.addColorStop(1, "rgba(0,0,0,0.4)");
  g.fillStyle = grd; g.fillRect(0, 0, c.width, c.height);
  for (let i = 0; i < 2600; i++) {
    g.fillStyle = `rgba(255,255,255,${Math.random() * 0.05})`;
    g.fillRect(Math.random() * c.width, Math.random() * c.height, 1, 1);
  }
  g.textAlign = "center";
  const lines = CH["lockup-lines"];
  g.fillStyle = "rgba(239,236,228,0.94)";
  lines.forEach((line, i) => {
    // one connective word set in true italic inside the printed block, the way the cover reads
    const parts = line.split(/(with)/i);
    const px = i === 0 ? 66 : 54;
    let width = 0;
    parts.forEach((w, j) => {
      g.font = `${j % 2 ? "italic 400 " : "500 "}${px}px "Playfair Display", Georgia, serif`;
      width += g.measureText(w).width;
    });
    let x = (c.width - width) / 2;
    parts.forEach((w, j) => {
      g.font = `${j % 2 ? "italic 400 " : "500 "}${px}px "Playfair Display", Georgia, serif`;
      g.fillText(w, x, c.height * (0.33 + i * 0.075));
      x += g.measureText(w).width;
    });
  });
  // printed marks: a wavy rule under the block, and a small arrow at its right edge
  g.strokeStyle = "rgba(239,236,228,0.55)"; g.lineWidth = 2; g.lineCap = "round";
  g.beginPath();
  for (let x = c.width * 0.36; x <= c.width * 0.64; x += 7) g.lineTo(x, c.height * 0.47 + Math.sin(x / 9) * 4);
  g.stroke();
  g.beginPath();
  g.moveTo(c.width * 0.70, c.height * 0.35); g.lineTo(c.width * 0.78, c.height * 0.35);
  g.lineTo(c.width * 0.755, c.height * 0.33); g.moveTo(c.width * 0.78, c.height * 0.35);
  g.lineTo(c.width * 0.755, c.height * 0.37); g.stroke();
  g.fillStyle = "rgba(181,104,69,0.9)";                 // the note of colour, printed on the object
  g.fillRect(c.width * 0.42, c.height * 0.53, c.width * 0.16, 3);
  g.fillStyle = "rgba(239,236,228,0.55)";
  g.font = '400 22px "Newsreader", Georgia, serif';
  g.fillText("a guide for the kitchen table", c.width / 2, c.height * 0.60);
  return c;
}

// the printed leaf faces: paper, a heading block, rules and a plate - six pages, our own copy
function leafPlate(i) {
  const c = document.createElement("canvas");
  c.width = 512; c.height = Math.round(512 * CONFIG.object["object-ratio"]);
  const g = c.getContext("2d");
  g.fillStyle = CONFIG.object["page-colour"]; g.fillRect(0, 0, c.width, c.height);
  for (let n = 0; n < 700; n++) { g.fillStyle = `rgba(30,25,20,${Math.random() * 0.03})`;
    g.fillRect(Math.random() * c.width, Math.random() * c.height, 1, 1); }
  const pad = c.width * 0.13;
  g.fillStyle = "rgba(21,21,23,0.9)";
  g.font = '400 34px "Playfair Display", Georgia, serif';
  g.textAlign = "left";
  g.fillText(CH.captions[i] ? CH.captions[i].split(" / ")[0] : "", pad, c.height * 0.13);
  g.fillStyle = "rgba(21,21,23,0.10)";
  g.fillRect(pad, c.height * 0.18, c.width - pad * 2, c.height * 0.24);
  g.fillStyle = "#b56845"; g.fillRect(pad, c.height * 0.45, c.width * 0.14, 2);
  g.fillStyle = "rgba(21,21,23,0.62)";
  g.font = '400 19px "Newsreader", Georgia, serif';
  const body = CH.captions[i] ? CH.captions[i].split(" / ")[1] : "";
  const words = body.split(" ");
  let lineY = c.height * 0.52, cur = "";
  words.forEach((w) => {
    if (g.measureText(cur + " " + w).width > c.width - pad * 2) {
      g.fillText(cur, pad, lineY); lineY += c.height * 0.035; cur = w;
    } else cur = (cur ? cur + " " : "") + w;
  });
  g.fillText(cur, pad, lineY);
  g.fillStyle = "rgba(21,21,23,0.5)";
  g.font = '400 16px "Newsreader", Georgia, serif';
  g.fillText(String(i + 1).padStart(2, "0"), c.width - pad - 18, c.height * 0.93);
  return c;
}

// ------------------------------------------------------------------------------- mount the parts
const glowHandle = await glow.mount(stage, CONFIG.glow);

const read = await reader.mount(stage, {
  ...CONFIG.object,
  "page-art": leafArt,
  "cover-art": [await coverPlate()],
  "still-fallback": light ? [await coverPlate(), ...leafArt.map((c) => c.toDataURL("image/jpeg", 0.8))] : [],
});
const H = read.handles;

const sync = await bounds.mount(stage, { ...CONFIG.sync, from: H });
const art = await plates.mount(stage, { ...CONFIG.art, "layer-images": artPlates, materials: H.leafMaterials(), from: H });

const wordmark = await lockup.mount(stage, CONFIG.lockup);
const chapters = await index.mount(stage, {
  ...CONFIG.index,
  "on-jump": (i) => H.goTo(i + 1),           // the index jumps the reader with the reader's own jump ease
  "page-read": () => Math.max(0, H.page() - 1),
});
const cap2 = await captions.mount(stage, { ...CONFIG.captions, from: H });
const invitation = await cta.mount(stage, {
  ...CONFIG.cta, from: H,
  // the click hands the read over: the fly-in has run, page one is offered
  "on-enter": () => { if (H.page() < 1) H.goTo(1); },
});
const chromeHandle = await chrome.mount(stage, CONFIG.chrome);

// the dedication rides the measured object: --ui-offset and --object-width come from the sync module
function placeDedication() {
  const d = document.getElementById("dedication");
  if (d) d.style.setProperty("--ui-offset", getComputedStyle(document.documentElement).getPropertyValue("--ui-offset"));
}
placeDedication();
addEventListener("resize", placeDedication, { passive: true });

// a keyboard hint: the read answers ArrowLeft / ArrowRight, and nothing here is announced in caps
const hint = document.createElement("p");
hint.className = "key-hint";
hint.setAttribute("aria-hidden", "true");
hint.textContent = "\u2144 \u2145";   // an arrow glyph pair, no caps
stage.appendChild(hint);

ready();
