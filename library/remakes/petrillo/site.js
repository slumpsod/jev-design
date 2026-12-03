// library/remakes/petrillo/site.js
// One template (live-clock-chaptered-stage) mounted from library feature modules. Nothing is inlined here: every
// effect is imported from library/features/<id>/feature.js, so a fix to a feature reaches this page and every other
// page that uses it. One Lenis + GSAP system for the page (the kit's pinned CDN), one CONFIG object, no knob panel.
import { fonts, photos, ready, CDN } from "../../demo-kit/kit.js";

const FEATURES = "../../features/";
const F = async (id) => import(FEATURES + id + "/feature.js");

// --------------------------------------------------------------------------- CONFIG
const CONFIG = {
  unit: { artboard: "1440 x 900", fit: "contain", "edge-inset": 24, "type-floor": 13 },
  palette: { "skin-a-ground": "#ff0000", "skin-a-ink": "#000000", "skin-b-ground": "#0a0a0a", "skin-b-ink": "#ffffff",
            accent: "#ff0000" },
  veil: { label: "Work", "veil-colour": "#ff0000", "label-colour": "#000000", "hold-time": 0.6,
         "collapse-time": 0.6, "hands-off-to-rule": true, "gate-on-assets": false, "max-hold": 1.2 },
  marks: { "mark-glyph": "dot", "mark-count": 55, "mark-size": 7, "mark-stroke": 1, placement: "edge-grid",
           opacity: 0.55, "pointer-reactive": false, "hide-under": 620, "layer-order": "above-field-only" },
  clock: { unit: 22, "clock-source": "local-time", "second-sweep": "smooth", "hour-format": "24h",
           "numeral-set": ["hour", "minute", "month", "day"], "numeral-size": 15, "numeral-pad": true,
           "tabular-figures": true, "hand-count": 3, "dial-radius": 13, "marker-count": 12, "marker-size": 0.55,
           "face-disc": "soft-disc", "face-blur": 30, "sweep-in": true, "sweep-duration": 1.5, "sweep-delay": 0.45,
           "hand-stroke": 0.25, "tick-sound": true, "pause-offscreen": true, "numeral-crop": "let-crop" },
  skinFlip: { "open-radius": 165, "close-radius": 0, "open-blur": 14, duration: 0.68,
              easing: "cubic-bezier(0.3,0.85,0.15,1)", origin: "pointer", "clip-shape": "circle",
              "trigger-selectors": "[data-see-work], .work-link", "flip-persists": "until-next-hover",
              "on-focus-visible": true, "on-tap": true, "guard-photography": true, "chrome-follows-skin": true },
  chrome: { blocks: ["monogram", "wordmark", "control-pair"],
            corners: { monogram: "top-left", wordmark: "top-centre", "control-pair": "top-right" },
            "monogram-mark": "twin-strokes", inset: 24, "wordmark": ["Work"], "wordmark-lines": 1,
            "wordmark-size": 22, "wordmark-tone": "ink", "control-pair": "accent-fill-plus-outline",
            "pill-labels": { primary: "IG", secondary: "BE" }, "clear-band": 96, "hit-area": 40 },
  marquee: { text: "Brand - Product - Systems - Craft", separator: " - ", "font-size": 50, edge: "bottom-band",
             "band-height": 64, colour: "#ff0000", duplicates: 2, "direction-mode": "always-one-way",
             "idle-speed": 46, "max-speed": 70, "speed-factor": 0, track: 0.02, case: "uppercase" },
  tilt: { input: "pointer", planes: "[data-tilt-plane]", "max-shift": 30, "pointer-ease": 0.12,
          "oversize": 1.15, "will-change-planes": 3 },
  "page-mode": "chapters",     // the template knob: | chapters | ordinary-scroll (the reduced-motion build uses it)
  chapters: { "chapter-count": 3, "scroller-inset-top": 64, "handoff-duration": 0.9, "handoff-easing": "power3.out",
              "panel-enter": "slide-up", "hero-wipe": "inset-open", "hero-wipe-edge": 55, "chevron-affordance": true,
              "chevron-hit-area": 56, "deep-link": true, "reverse-on-up": true, "reduced-motion": "instant-swap" },
  clips: { scope: "[data-video-block]", "play-threshold": 4, observe: "chapter-progress", "nudge-interval": 900,
           "nudge-on-pointer": true, "pause-offscreen": true, "max-on-screen": 3, loop: true, fit: "cover",
           "no-source-clip": "canvas", "reduced-motion-playback": "poster-only", "playback-rate": 1,
           "aria-mode": "labelled" },
  indexRow: { codes: ["001 A", "02DEC2026", "RTTD", "2026"], "item-count": 4, "font-size": 11, tracking: 0.12,
              case: "uppercase", "mono-figures": true },
  foot: { columns: 4, labels: ["practice", "places", "contact", "index"], "period-pill-row": true, "pill-radius": 4,
        "period-pills": ["2013-16", "2016-19", "2019-23", "2024-now"],
          "links-per-column": 2, "line-gap": 1.35,
          "link-labels": [["Case 01", "Case 02", "Case 03"], ["Rotterdam", "Antwerp", "The Hague"],
                          ["Studio", "Newsletter", "Archive"], ["001", "002", "003"]],
          "label-size": 11, "link-size": 12, "hit-area": 26, "label-tone": "muted", "hover-treatment": "underline-grow",
          gutter: 28, "edge-inset": 0, "panel-top": "none", "legal-row": false, "phone-layout": "two-by-two" },
  gravity: { trigger: "escape-key", "body-set": "[data-gravity-body]", "body-count": 12, gravity: 1.6,
             "floor-line": "bottom-edge", bounce: 0.36, friction: 0.985, spin: 6,
             "spawn-velocity-source": "random-spread", "impact-sound": true, "squash-on-impact": 0.12,
             "auto-shrink-after": 6, "shrink-factor-per-frame": 0.86, "rebuild-duration": 0.7,
             "idle-home-seconds": 20, "allow-retrigger": true },
  sfx: { voices: ["tick", "impact", "lock", "ui-click"], "oscillator-type": "sine", "pitch-min": 140,
         "pitch-max": 880, attack: 0.004, decay: 0.16, "max-voices": 6, "voice-cooldown": 0.05,
         "velocity-to-sound": true, "random-detune": 6, "volume-knob": true, "knob-size": 44,
         "state-label": true, "keyboard-slider": true, "default-muted": true, "idle-seconds": 5 },
  fallback: { "label-text": "alt-plus-code", "label-size": 10, "box-fill": "tonal-flat", "min-hit-box": 48,
              "reserve-aspect": true, "collect-failures": true },
  photos: { n: 6, category: "object", tone: "dark", w: 900, h: 520, seed: 7 },
};
// --------------------------------------------------------------------------- mount

fonts("studio");                          // Clash Display + General Sans (Fontshare), close to the studied grotesque
const shots = await photos(CONFIG.photos);
const q = (s, r = document) => r.querySelector(s);

// One Lenis + GSAP system for the page. The chapters page never scrolls a document (the studied page keeps its
// height at one viewport), so Lenis is created for the mode that does scroll: the template's page-mode fallback
// (ordinary-scroll), which the reduced-motion build uses. In chapters mode the chapter feature runs its own
// wheel/touch emitter - mounting a live Lenis there swallows the wheel the scroller box needs.
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
const MODE = reduced ? "ordinary-scroll" : CONFIG["page-mode"];
document.body.dataset.pageMode = MODE === "ordinary-scroll" ? "scroll" : "chapters";
let lenis = null;
if (MODE === "ordinary-scroll") {
  const LenisMod = await import(CDN.lenis);
  const Lenis = LenisMod.default || LenisMod.Lenis;
  if (Lenis) { lenis = new Lenis({ autoRaf: true, duration: 1.05, wheelMultiplier: 1.1, touchMultiplier: 1.8 });
    window.lenis = lenis; }
}
const gsapMod = await import(CDN.gsap);
const gsap = gsapMod.gsap || gsapMod.default;

const frame = await F("viewport-scale-frame");
await frame.mount(document.documentElement, CONFIG.unit);

const veil = await F("intro-veil-collapse");
await veil.mount(document.body, CONFIG.veil);

const flip = await F("cursor-origin-skin-flip");
const flipHandle = await flip.mount(document.body, { ...CONFIG.skinFlip, ...CONFIG.palette });

const marks = await F("crosshair-mark-field");
const markLayer = await marks.mount(document.body, CONFIG.marks);

const clock = await F("live-clock-dial");
const hero = q("[data-chapter-hero]");
const dialHandle = await clock.mount(hero, CONFIG.clock);

const chrome = await F("pinned-corner-chrome");
await chrome.mount(document.body, CONFIG.chrome);

const rail = await F("scroll-direction-marquee");
await rail.mount(document.body, CONFIG.marquee);

const tilt = await F("tilt-parallax-planes");
await tilt.mount(document.body, CONFIG.tilt);

let chaptersHandle = null;
if (MODE === "chapters") {
  const chapterMod = await F("inner-scroller-chapters");
  chaptersHandle = await chapterMod.mount(document.body, { ...CONFIG.chapters, lenis });
}

// the clips: a real photo poster for every block, and our own motion over it where the library has no files
const clips = await F("muted-loop-video-block");
[...document.querySelectorAll("[data-video-block]")].forEach((el, i) => {
  el.dataset.poster = shots[i % shots.length].src;
});
const clipHandle = await clips.mount(document.body, CONFIG.clips);

// photo tiles inside the work columns, guarded by the fallback label
[...document.querySelectorAll(".work-col")].forEach((el, i) => {
  const im = document.createElement("img");
  im.src = shots[(i + 3) % shots.length].src;
  im.alt = "work sample " + (i + 1);
  im.loading = "lazy";
  el.insertBefore(im, el.firstChild);
});

const fallback = await F("image-fallback-label");
await fallback.mount(document.body, CONFIG.fallback);

const strip = await F("index-code-rule-strip");
for (const row of document.querySelectorAll("[data-index-row]")) {
  await strip.mount(row, CONFIG.indexRow);
}

const footMod = await F("bracketed-label-columns");
const footEl = q("[data-foot-index]");
await footMod.mount(footEl, CONFIG.foot);

const gravity = await F("dom-gravity-collapse");
q(".live-clock-dial-corner.top-left")?.setAttribute("data-gravity-body", "");
document.querySelectorAll(".live-clock-dial-hand").forEach((h) => h.setAttribute("data-gravity-body", ""));
const gravityHandle = await gravity.mount(document.body, CONFIG.gravity);

const sfx = await F("synth-oscillator-sfx");
const sfxHandle = await sfx.mount(document.body, CONFIG.sfx);

// the chapter landing raises the opposite skin: the chapter feature publishes jev:chapter, the skin feature
// answers it - the template's flip-affordance: on-chapter-change, with the work-link hover kept as the second route
document.addEventListener("jev:chapter", (e) => {
  if (e.detail.index > 0) flipHandle.flip(); else flipHandle.unflip();
});

// the mark layer follows the skin: one MutationObserver, page glue rather than a special case in the feature
const skinTint = () => {
  const dark = document.body.dataset.skin === "b";
  markLayer.update({ "mark-colour": dark ? "#ff0000" : "#000000", opacity: dark ? 0.62 : 0.5 });
};
new MutationObserver(() => skinTint())
  .observe(document.body, { attributes: true, attributeFilter: ["data-skin"] });
skinTint();

// the hover affordance the page promises: a case link raises the flip; Esc drops the clock parts
document.querySelectorAll("[data-see-work], .work-link").forEach((a) => {
  a.addEventListener("pointerdown", () => sfxHandle.play("ui-click", 0.3));
});
addEventListener("keydown", (e) => { if (e.key === "Escape" && gravityHandle) gravityHandle.collapse(); });

// the reveal the template asks for: the arriving chapter's heading and pill enter on the page's shared ease
const EASE = "power2.out";
const enter = (el) => gsap.fromTo(el, { y: 18, autoAlpha: 0 }, { y: 0, autoAlpha: 1, duration: 0.56, ease: EASE });
[...document.querySelectorAll(".chapter")].forEach((c, i) => {
  const t = c.querySelector(".chapter-title"); if (t) enter(t);
  const p = c.querySelector(".pill"); if (p) gsap.fromTo(p, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.4, ease: EASE });
});

ready();
