// library/remakes/petrillo/site.js
// One template (live-clock-chaptered-stage) mounted from library feature modules: the clock, the skin flip, the
// chapter scroller, the fall, the sounds. The page owns its copy, its lattice and the case mock.
import { photos, ready, reducedMotion, CDN } from "../../demo-kit/kit.js";
const F = (id) => import(`../../features/${id}/feature.js`);
const $ = (s) => document.querySelector(s), $$ = (s) => [...document.querySelectorAll(s)];

const U = Math.min(innerWidth / 1440, innerHeight / 900), phone = innerWidth < 760;
const CONFIG = {
  unit: { artboard: "1440 x 900", fit: "contain", "edge-inset": 24, "type-floor": 14 },
  veil: { label: "", "veil-colour": "#ff0000", "label-colour": "#000000", "hold-time": 0.35, "collapse-time": 0.5, "gate-on-assets": false, "max-hold": 1 },
  clock: { unit: phone ? innerWidth / 390 * 10 : 22 * U, "clock-source": "local-time", "second-sweep": "smooth", "hour-format": "24h", "dial-hours": 12,
    "numeral-set": ["hour", "minute", "month", "day"], "numeral-size": phone ? 9.6 : 12.3, "numeral-pad": true, "hand-count": 3,
    "hand-lengths": [0.48, 0.63, 0.82], "dial-radius": 13.4, "marker-count": 0, "face-disc": "soft-disc", "face-blur": 4, "sweep-in": true,
    "sweep-duration": 1.5, "sweep-delay": 0.3, "hand-stroke": 0.13, "tick-sound": true, "drag-hands": true, "numeral-crop": "hug-edge" },
  skin: { "open-radius": 165, "open-blur": 14, duration: 0.68, easing: "cubic-bezier(0.3,0.85,0.15,1)", origin: "pointer", "clip-shape": "circle",
    "trigger-selectors": "[data-see-work]", "flip-persists": "forever", "chrome-follows-skin": true,
    "skin-a-ground": "#ff0000", "skin-a-ink": "#000000", "skin-b-ground": "#000000", "skin-b-ink": "#ffffff", accent: "#ff0000" },
  tilt: { input: "pointer", planes: "[data-tilt-plane]", "max-shift": 8, "pointer-ease": 0.12, oversize: 1, "will-change-planes": 1 },
  "page-mode": "chapters",     // | ordinary-scroll (the reduced-motion build uses it)
  chapters: { "chapter-count": 4, "scroller-inset-top": 0, "wheel-sensitivity": 0.6, "handoff-duration": 0.9, "handoff-easing": "power3.out",
    "panel-enter": "fade-only", "hero-wipe": "wipe-from-bottom", "hero-wipe-edge": 70, "chevron-affordance": true, "chevron-hit-area": 56, "chapter-fit": "per-chapter" },
  gravity: { trigger: "escape-key", "body-set": "[data-gravity-body]", "body-count": 12, gravity: 0.9, "floor-line": "bottom-edge", bounce: 0.36,
    friction: 0.985, spin: 26, "spawn-velocity-source": "random-spread", "auto-shrink-after": 6, "rebuild-duration": 0.7, "allow-retrigger": true },
  sfx: { voices: ["tick", "impact", "lock", "ui-click"], "oscillator-type": "sine", "volume-knob": true, "knob-size": 37, "state-label": false,
    "keyboard-slider": true, "default-muted": true },
  fallback: { "label-text": "alt-plus-code", "label-size": 14, "box-fill": "tonal-flat", "min-hit-box": 48 },
  photos: { ids: [1011, 1015, 1016, 1018, 1021, 1036, 1043, 1050], w: 1400, h: 900 },     // harbours, coasts, boats
};

const MODE = reducedMotion ? "ordinary-scroll" : CONFIG["page-mode"];
document.body.dataset.pageMode = MODE === "chapters" ? "chapters" : "scroll";
const { gsap: g0, default: g1 } = await import(CDN.gsap); const gsap = g0 || g1;

await (await F("viewport-scale-frame")).mount(document.documentElement, CONFIG.unit);
await (await F("intro-veil-collapse")).mount(document.body, CONFIG.veil);
const skin = await (await F("cursor-origin-skin-flip")).mount(document.body, CONFIG.skin);
const hero = $("[data-chapter-hero]");
await document.fonts.load('900 100px "Archivo"').catch(() => {});
const clock = await (await F("live-clock-dial")).mount($(".hero-dial"), CONFIG.clock);
$(".hero-dial").append($(".hero .lattice"));
await (await F("tilt-parallax-planes")).mount(document.body, CONFIG.tilt);
let paging = null;
if (MODE === "chapters") paging = await (await F("inner-scroller-chapters")).mount(document.body, CONFIG.chapters);

const shots = await photos({ ...CONFIG.photos, n: CONFIG.photos.ids.length });
$$("img[data-ph]").forEach((im) => { im.src = shots[+im.dataset.ph % shots.length].src; im.loading = "lazy"; });
await (await F("image-fallback-label")).mount(document.body, CONFIG.fallback);

$$(".live-clock-dial-corner, .live-clock-dial-hand").forEach((e) => e.setAttribute("data-gravity-body", ""));
const gravity = await (await F("dom-gravity-collapse")).mount(hero, CONFIG.gravity);
const sfx = await (await F("synth-oscillator-sfx")).mount(document.body, CONFIG.sfx);

// a chapter landing raises the other skin and brings its own accent
document.addEventListener("jev:chapter", (e) => {
  const i = e.detail.index; i > 0 ? skin.flip() : skin.unflip();
  document.documentElement.style.setProperty("--accent", $$(".chapter")[i]?.dataset.accent || "#ff0000");
});
const go = (i) => (e) => { e.preventDefault(); paging ? window.jevChapters?.goTo(i) : $$(".chapter")[i].scrollIntoView(); };
$(".bar-home").onclick = go(0); $(".bar-work").onclick = go(1); $(".hello").onclick = go(3);
const help = $(".tool.help"), card = $(".help-card");
help.onclick = () => { card.hidden = !card.hidden; help.setAttribute("aria-expanded", String(!card.hidden)); if (!card.hidden) gsap.from(card, { autoAlpha: 0, x: -10, duration: 0.4, ease: "power3.out" }); };
$(".tool.again").onclick = () => { sfx.play?.("ui-click", 0.3); gravity?.collapse?.(); };
if (MODE !== "chapters") document.addEventListener("scroll", () => (scrollY > innerHeight * .6 ? skin.flip() : skin.unflip()), { passive: true });

ready();
