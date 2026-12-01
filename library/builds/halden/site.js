// Halden — site.js
// One smooth-scroll and one animation system for the whole page: Lenis + GSAP ScrollTrigger, both riding
// gsap.ticker, so every effect shares a single requestAnimationFrame loop.
// No demo panel here: the knob values live in CONFIG, and every one of them is written to a CSS custom property
// or a runtime setting, so the whole site can be re-tuned from this one object.
//
// The boot is an async function rather than a module, and the imports are dynamic: a module *script*
// cannot be loaded at all from a file:// page (the origin is opaque), and this is how a page like this one
// gets opened straight off disk. The library kit is still loaded from its shared path whenever the page is
// served over http; opened from disk it falls back to the same handful of kit calls inline, so nothing errors.

(async () => {

const LOCAL_KIT = {
  // the pair this site uses, copied from FONT_PAIRS.luxe in library/demo-kit/kit.js
  fonts: (pair = "studio") => {
    const p = { css: "https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,400;0,500;1,400" +
      "&family=Manrope:wght@400;500;600&display=swap",
      display: "'Cormorant Garamond', serif", body: "'Manrope', sans-serif" };
    const l = document.createElement("link"); l.rel = "stylesheet"; l.href = p.css; document.head.appendChild(l);
    document.documentElement.style.setProperty("--font-display", p.display);
    document.documentElement.style.setProperty("--font-body", p.body);
    return p;
  },
  photos: ({ n = 6, seed = 1 } = {}) =>
    Array.from({ length: n }, (_, i) => ({ id: String(10 + i * 7) })),   // kit.js's own placeholder sequence
  CDN: {
    gsap: "https://cdn.jsdelivr.net/npm/gsap@3.15.1/+esm",
    gsapPlugin: (name) => `https://cdn.jsdelivr.net/npm/gsap@3.15.1/${name}.js/+esm`,
    lenis: "https://cdn.jsdelivr.net/npm/lenis@1.3.30/+esm",
  },
  ready: () => { window.__demoReady = true; },
  reducedMotion: matchMedia("(prefers-reduced-motion: reduce)").matches,
  coarsePointer: matchMedia("(pointer: coarse)").matches,
};

let kit;
{
  const url = new URL("../../demo-kit/kit.js", document.baseURI).href;
  try { kit = url.startsWith("file:") ? LOCAL_KIT : await import(url); }
  catch (e) { kit = LOCAL_KIT; }
}
const { fonts, photos, ready, reducedMotion, coarsePointer, CDN } = kit;

const G  = await import(CDN.gsap);            const gsap = G.gsap || G.default;   // GSAP 3.15 (Webflow, free incl. plugins)
const ST = await import(CDN.gsapPlugin("ScrollTrigger"));
const LM = await import(CDN.lenis);           const Lenis = LM.default || LM;     // Lenis 1.3.30, MIT (darkroomengineering)
const ScrollTrigger = ST.ScrollTrigger || ST.default;
gsap.registerPlugin(ScrollTrigger);

/* ============================================================ CONFIG ============================================================ */
const CONFIG = {
  fonts: "luxe",                                   // Cormorant Garamond (display) + Manrope (body)
  palette: { paper: "#f2ebe2", "paper-2": "#e8dfd2", ink: "#1d1a17", clay: "#8f4526", glaze: "#6f7b74" },
  photo:   { filter: "grayscale(.82) sepia(.35) saturate(1.25) contrast(1.14) brightness(1.0)",
             tint:   "rgba(143,69,38,.07)" },

  loader: {                                        // feature: intro-veil-collapse
    label: "Hand-thrown in Copenhagen", "label-size": 12, "label-tracking": .32,
    "hold-time": 550, "collapse-time": 550, "collapse-easing": "cubic-bezier(.7,0,.3,1)",
    "band-height": 40, "band-anchor": "bottom-centre", "hands-off-to-rule": true, "once-per-visit": true
  },
  headline: {                                     // adapted from workspace/vendor/codrops-text-character-animations
    lead: .14, reveal: .95, stagger: .06, travel: 150, "max-height": .30,
    words: ["cups", "bowls", "jugs"], "swap-hold": 2.6, "swap-leave": .5, "swap-reveal": .6
  },
  cursor: {                                       // feature: cursor-image-trail
    "image-count": 10, spacing: 96, "pool-size": 26, "tile-size": 168,
    "visible-for": 950, "out-duration": 420, "out-scale": .82, lag: .1, blur: 5, tilt: 6,
    grain: 0, "hide-cursor": true, "stage-scope": true, "in-stiffness": 380, "in-damping": 32
  },
  gallery: {                                      // adapted from workspace/vendor/codrops-scroll-animations-grid demo7
    pieces: 10, perspective: 1000, "tilt-in": 70, "scale-in": .72, scrub: .9,
    start: "top bottom", end: "bottom top"
  },
  index: {                                        // feature: blend-difference-row-wipe
    "plate-colour": "#f2ebe2", blend: "difference", direction: "left-to-right",
    "plate-height": "full-row", time: .34, easing: "cubic-bezier(.2,.8,.2,1)",
    "intro-cascade": true, "hold-plate": true, "row-isolation": true, "guard-images": true
  },
  hover:  { mark: "strike-through", thickness: .06 },   // feature: strike-through-link-hover
  scroll: { lerp: .1, wheel: true, smooth: true }
};

/* ============================================================ palette + knobs → CSS properties ============ */
const root = document.documentElement, body = document.body;
function applyConfig() {
  const s = root.style;
  for (const [k, v] of Object.entries(CONFIG.palette)) s.setProperty("--" + k, v);
  s.setProperty("--veil", CONFIG.palette.ink);
  s.setProperty("--veil-ink", CONFIG.palette.paper);
  s.setProperty("--photo-filter", CONFIG.photo.filter);
  s.setProperty("--photo-tint", CONFIG.photo.tint);
  s.setProperty("--hold", CONFIG.loader["hold-time"] / 1000 + "s");
  s.setProperty("--collapse", CONFIG.loader["collapse-time"] / 1000 + "s");
  s.setProperty("--collapse-ease", CONFIG.loader["collapse-easing"]);
  s.setProperty("--band", CONFIG.loader["band-height"] + "px");
  s.setProperty("--veil-size", CONFIG.loader["label-size"] + "px");
  s.setProperty("--veil-track", CONFIG.loader["label-tracking"] + "em");
  s.setProperty("--plate", CONFIG.index["plate-colour"]);
  s.setProperty("--blend", CONFIG.index.blend);
  s.setProperty("--t", CONFIG.index.time + "s");
  s.setProperty("--ease", CONFIG.index.easing);
  s.setProperty("--row-pad", (innerWidth < 640 ? 9 : CONFIG.index["row-pad"]) + "px");
  s.setProperty("--strike", CONFIG.hover.thickness + "em");
  root.dataset.dir = CONFIG.index.direction;
  root.dataset.fh = CONFIG.index["plate-height"];
  root.dataset.hold = CONFIG.index["hold-plate"] ? "on" : "off";
  root.dataset.iso = CONFIG.index["row-isolation"] ? "on" : "off";
  root.dataset.fx = "on";
}
applyConfig();
fonts(CONFIG.fonts);
document.querySelector("#veil .veil-line").textContent = CONFIG.loader.label;
// measure the hero after the type has actually arrived, or the giant word is sized against a fallback face
await document.fonts.ready;

/* ============================================================ photographs (kit: Unsplash through picsum) ============ */
const NARROW = innerWidth < 640;
const OFFLINE_META = [
  { id: 17,  author: "Paul Jarvis",              unsplash: "https://unsplash.com/photos/Ven2CV8IJ5A" },
  { id: 24,  author: "Alejandro Escamilla",      unsplash: "https://unsplash.com/photos/cZhUxIQjILg" },
  { id: 52,  author: "Cierra",                   unsplash: "https://unsplash.com/photos/57vHdjeZ0yg" },
  { id: 59,  author: "Art Wave",                 unsplash: "https://unsplash.com/photos/algEQavPY4M" },
  { id: 73,  author: "Jon Eckert",               unsplash: "https://unsplash.com/photos/umLpP7uCZs0" },
  { id: 87,  author: "Barcelona",                unsplash: "https://unsplash.com/photos/o697BgRH_-M" },
  { id: 101, author: "Christian Bardenhorst",    unsplash: "https://unsplash.com/photos/8lMhzUjD1Wk" },
  { id: 143, author: "Steve Richey",             unsplash: "https://unsplash.com/photos/6xqAK6oAeHA" },
  { id: 157, author: "koichi nakajima",          unsplash: "https://unsplash.com/photos/HFbRnCjWHsk" },
  { id: 206, author: "Philipp Reiner",           unsplash: "https://unsplash.com/photos/qPJ6eRAMmCM" },
  { id: 213, author: "Kelly Sikkema",            unsplash: "https://unsplash.com/photos/X7dy114KWs4" },
  { id: 248, author: "Oliver Pacas",             unsplash: "https://unsplash.com/photos/tZrrWkQT9MM" },
  { id: 255, author: "Jon Ottosson",             unsplash: "https://unsplash.com/photos/Xg1e5bR_bL4" },
];
const meta = new Map();
{
  // the shared list carries every picsum frame's author and Unsplash link; a page opened straight from
  // disk (file:) cannot fetch local JSON across an opaque origin, so the frames this site uses carry their
  // own credit line instead
  const url = new URL("../../assets/photos/picsum-list.json", document.baseURI).href;
  if (!url.startsWith("file:")) {
    try { for (const e of await (await fetch(url)).json()) meta.set(Number(e.id), e); } catch (e) { meta.clear(); }
  }
  if (!meta.size) for (const e of OFFLINE_META) meta.set(Number(e.id), e);
}

// library/assets/photos/catalog.json is still being tagged, so photos() can only hand back its placeholder
// sequence; the frames used here were chosen by eye from that sequence for tone (pale, warm, quiet).
const ALL = await photos({ n: 60, seed: 4 });
const KEEP = [157, 143, 59, 24, 52, 255, 248, 17, 213, 206, 73];
let pool = ALL.filter(p => KEEP.includes(Number(p.id)));
if (pool.length < 6) pool = KEEP.map(id => ({ id: String(id) }));   // ids move if the catalog gets tagged: keep these
const photo = (id, w, h) => {
  const m = meta.get(Number(id)) || {};
  return { id: Number(id), src: `https://picsum.photos/id/${id}/${w}/${h}`, author: m.author, link: m.unsplash };
};
const GRID_PHOTOS = KEEP.slice(0, CONFIG.gallery.pieces).map(id => photo(id, 760, 950));
const STUDIO_PHOTOS = [photo(73, 760, 1010), photo(24, 900, 700)];
const HERO_STILL_PHOTOS = [photo(87, 760, 1010), photo(157, 900, 700)];
const NAMED = { hands: 73, bench: 24, hero: 87 };
const TRAIL_PHOTOS = [255, 52, 143, 59, 24, 157, 213, 206, 248, 101].map(id => photo(id, 340, 340));

const ALL_USED = [...new Set([...GRID_PHOTOS, ...STUDIO_PHOTOS, ...HERO_STILL_PHOTOS, ...TRAIL_PHOTOS].map(p => p.id))];
await Promise.all([...GRID_PHOTOS, ...STUDIO_PHOTOS, ...HERO_STILL_PHOTOS, ...TRAIL_PHOTOS].map(p => {
  const i = new Image(); i.decoding = "async"; i.src = p.src; return i.decode().catch(() => {});
}));

function measureChrome() { root.style.setProperty("--head-h", document.querySelector("header").offsetHeight + "px"); }
measureChrome();

/* ============================================================ the gate: the veil collapses only onto a real page ==== */
body.classList.add("ready");
const veilTotal = (CONFIG.loader["hold-time"] + CONFIG.loader["collapse-time"] * 1.6) / 1000;
setTimeout(() => body.classList.add("veil-gone"), reducedMotion ? 300 : veilTotal * 1000);

function photoFor(el, list) {
  const raw = el.dataset.photo;
  let i = Number(raw);
  if (Number.isNaN(i)) i = list.findIndex(p => p.id === NAMED[raw]);
  const p = list[((i % list.length) + list.length) % list.length];
  if (p) el.querySelector("img").src = p.src;
  return p;
}
const figures = [...document.querySelectorAll("#grid .piece")];
figures.forEach(el => photoFor(el, GRID_PHOTOS));
[...document.querySelectorAll(".study")].forEach(el => photoFor(el, STUDIO_PHOTOS));
document.querySelectorAll(".hero-still").forEach(el => photoFor(el, HERO_STILL_PHOTOS));

/* ============================================================ photo credits, in the footer ============ */
{
  const list = document.getElementById("credit-list");
  ALL_USED.forEach((id, i) => {
    const m = meta.get(Number(id)) || {};
    if (i) list.append(" · ");
    const a = document.createElement("a");
    a.textContent = m.author || ("picsum id " + id);
    a.href = m.unsplash || "#"; a.rel = "noopener"; a.target = "_blank";
    list.append(a);
  });
}

/* ============================================================ easing: sampled curves, not approximations ============ */
function cubicEase(x1, y1, x2, y2) {
  const bx = t => 3*(1-t)*t*t*x1 + 3*(1-t)*(1-t)*t*x2 + t*t*t;
  const by = t => 3*(1-t)*t*t*y1 + 3*(1-t)*(1-t)*t*y2 + t*t*t;
  return x => {
    let lo = 0, hi = 1, t = x;
    for (let i = 0; i < 26; i++) { const b = bx(t); if (Math.abs(b-x) < 1e-4) break; if (b < x) lo = t; else hi = t; t = (lo+hi)/2; }
    return by(t);
  };
}
const EASE_OUT = cubicEase(.84, 0, .24, 1);
const SPRINGS = new Map();
function springEase(k, d, mass = 1) {                  // sampled like Framer samples springs into CSS linear()
  const key = `${k}|${d}`;
  if (SPRINGS.has(key)) return SPRINGS.get(key);
  const dt = 1/120, samples = [0];
  let p = 0, v = 0;
  for (let i = 0; i < 420; i++) {
    const F = (-k*(p-1) - d*v)/mass;
    v += F*dt; p += v*dt; samples.push(p);
    if (Math.abs(p-1) < 5e-4 && Math.abs(v) < 5e-3) break;
  }
  const n = samples.length - 1;
  const ease = t => { const i = Math.min(n-1, Math.max(0, Math.floor(t*n))), f = t*n - i; return samples[i] + (samples[i+1]-samples[i])*f; };
  SPRINGS.set(key, { ease, duration: n*dt });
  return SPRINGS.get(key);
}

/* ============================================================ headline: letters rise out of a mask, nouns swap in it
   Adapted from workspace/vendor/codrops-text-character-animations (MIT, (c) Codrops) — js/hero.js:
   one masked line, letters parked below it in yPercent, expo.out upward with a stagger, and a stacked
   ending that slides out of the mask while the next one rises into the same cell. ============ */
const HERO = CONFIG.headline;
const heroWord = document.getElementById("hero-word");
const letterBox = heroWord.querySelector(".hero-letters");
const swapBox = document.querySelector(".swap");

function lettersOf(word, cls) {
  const out = [];
  for (const ch of word) {
    const s = document.createElement("span");
    s.className = cls;
    s.textContent = ch === " " ? "\u00A0" : ch;
    out.push(s);
  }
  return out;
}
const HERO_LETTERS = lettersOf("Halden", "hero-letter");
letterBox.append(...HERO_LETTERS);

const SWAP_WORDS = HERO.words.map(word => {
  const cell = document.createElement("span");
  cell.className = "swap-word";
  const chars = lettersOf(word + ".", "swap-letter");
  cell.append(...chars);
  swapBox.append(cell);
  return { cell, chars };
});

const MAX_BY_SCREEN = () => innerWidth < 640 ? .16 : (innerWidth < 1000 ? .22 : HERO["max-height"]);
const WIDTH_FILL = () => innerWidth < 640 ? .9 : .94;
function fitHero() {                        // size the word so it fills its column, capped by its height on screen
  const probe = document.createElement("span");
  probe.className = "hero-probe";
  probe.textContent = heroWord.getAttribute("aria-label") || "Halden";
  heroWord.append(probe);
  const w = probe.getBoundingClientRect().width;
  probe.remove();
  const byWidth = (100 * heroWord.clientWidth * WIDTH_FILL()) / (w + 2);          // a hair inside the column, never clipped
  const byHeight = (innerHeight * MAX_BY_SCREEN()) / 0.72;               // caps stand ~.72 of the font size
  heroWord.style.fontSize = Math.round(Math.min(byWidth, byHeight)) + "px";
  heroWord.classList.add("is-fitted");
}
fitHero();

if (reducedMotion) {
  gsap.set([...HERO_LETTERS, ...SWAP_WORDS[0].chars], { yPercent: 0, autoAlpha: 1 });
  SWAP_WORDS.slice(1).forEach(w => gsap.set(w.chars, { yPercent: HERO.travel, autoAlpha: 0 }));
} else {
  gsap.set(HERO_LETTERS, { yPercent: HERO.travel, autoAlpha: 1 });
  // letters fade with the rise, so a mid-flight swap never leaves floating fragments in the mask
  SWAP_WORDS.forEach(w => gsap.set(w.chars, { yPercent: HERO.travel, autoAlpha: 0 }));
  gsap.timeline()
    .to(HERO_LETTERS, { yPercent: 0, duration: HERO.reveal, ease: "expo.out", stagger: HERO.stagger }, HERO.lead)
    .to(SWAP_WORDS[0].chars, { yPercent: 0, autoAlpha: 1, duration: HERO["swap-reveal"], ease: "expo.out", stagger: HERO.stagger * .5 },
        HERO.lead + HERO.reveal * .45)
    // then the season's nouns trade places in the same mask, forever: one out, one in, a held pause between
    .add(gsap.timeline({ repeat: -1, repeatDelay: HERO["swap-hold"] })
      .to(SWAP_WORDS[0].chars, { yPercent: -HERO.travel, duration: HERO["swap-leave"], ease: "power3.in", stagger: HERO.stagger * .6 })
      .to(SWAP_WORDS[1].chars, { yPercent: 0, duration: HERO.reveal * .8, ease: "expo.out", stagger: HERO.stagger }, `>-${HERO["swap-leave"] * .45}`)
      .to({}, { duration: HERO["swap-hold"] })
      .to(SWAP_WORDS[1].chars, { yPercent: -HERO.travel, duration: HERO["swap-leave"], ease: "power3.in", stagger: HERO.stagger * .6 })
      .to(SWAP_WORDS[2].chars, { yPercent: 0, duration: HERO.reveal * .8, ease: "expo.out", stagger: HERO.stagger }, `>-${HERO["swap-leave"] * .45}`)
      .to({}, { duration: HERO["swap-hold"] })
      .to(SWAP_WORDS[2].chars, { yPercent: -HERO.travel, duration: HERO["swap-leave"], ease: "power3.in", stagger: HERO.stagger * .6 })
      .to(SWAP_WORDS[0].chars, { yPercent: 0, duration: HERO.reveal * .8, ease: "expo.out", stagger: HERO.stagger }, `>-${HERO["swap-leave"] * .45}`)
      .to({}, { duration: HERO["swap-hold"] }),
    HERO.lead + HERO.reveal + HERO["swap-hold"] * .35);
}

/* ============================================================ cursor: a trail of photographs behind the pointer
   Lifted from library/features/cursor-image-trail/demo.html — itself an adaptation of
   workspace/vendor/codrops-motion-trail (MIT, (c) Codrops): DOM <img> tiles, distance-throttled stamping,
   a sampled damped spring in, deflate-and-blur out. ============ */
class Tile {
  constructor() {
    this.el = document.createElement("div");
    this.el.className = "tile";
    this.img = document.createElement("img");
    this.img.alt = "";
    this.el.appendChild(this.img);
    gsap.set(this.el, { xPercent: -50, yPercent: -50, opacity: 0 });   // centred on its own x/y: no measuring
  }
  stamp(s, k) {
    gsap.killTweensOf(this.el);
    const spring = springEase(k["in-stiffness"], k["in-damping"]);
    const outDur = Math.max(.08, k["out-duration"] / 1000);
    // the proof must stand long enough for its own spring to settle before it deflates, or the in-phase
    // (which ends at opacity 1) would outlast the out-phase and the tile would never leave
    const life = Math.min(10, Math.max(outDur, k["visible-for"] / 1000, spring.duration + outDur));
    this.timeline = gsap.timeline()
      .set(this.el, { x: s.x, y: s.y, zIndex: s.z, filter: "blur(0px)", rotation: s.rot }, 0)
      .fromTo(this.el, { x: s.fromX, y: s.fromY, opacity: 0, scale: k["out-scale"] },
        { x: s.x, y: s.y, opacity: 1, scale: 1, duration: spring.duration, ease: spring.ease }, 0)
      .to(this.el, { duration: outDur, ease: EASE_OUT, opacity: 0, scale: k["out-scale"], rotation: s.rot * .4 },
        Math.max(0, life - outDur))
      .to(this.el, { duration: outDur * .5, ease: EASE_OUT, filter: `blur(${k.blur}px)` },
        Math.max(0, life - outDur * .5));
    return this.timeline;
  }
  fade(x, y, z, life = 1.6) {              // reduced motion: one proof, plain opacity in and out
    gsap.killTweensOf(this.el);
    gsap.set(this.el, { clearProps: "transform,filter" });
    return gsap.timeline()
      .set(this.el, { x, y, zIndex: z, rotation: 0, scale: 1, filter: "blur(0px)" }, 0)
      .fromTo(this.el, { opacity: 0 }, { duration: .36, ease: "power1.out", opacity: 1 }, 0)
      .to(this.el, { duration: .6, ease: "power1.in", opacity: 0 }, Math.max(.4, life - .6));
  }
}

const K = CONFIG.cursor;
const layer = document.getElementById("trail");
const mark = document.getElementById("mark");
const mRing = mark.querySelector(".mark-ring");
let tiles = [], taken = 0, idleTween = null;

function buildPool(n) {
  while (tiles.length < n) { const t = new Tile(); layer.appendChild(t.el); tiles.push(t); }
  while (tiles.length > n) { const t = tiles.pop(); t.el.remove(); }
}
function applySize() {
  root.style.setProperty("--tile", Math.round(K["tile-size"] * (NARROW ? .72 : 1)) + "px");
  root.style.setProperty("--grain-cell", (K.grain > 0 ? Math.round(2 + K.grain) : 0) + "px");
  root.style.setProperty("--grain-a", K.grain > 0 ? 1 : 0);
  trail.lag = K.lag;
  trail.threshold = K.spacing * (NARROW ? .8 : 1);
}

class Trail {
  constructor({ onImage, onFrame }) {
    this.pointer = this.trailing = this.last = this.previous = null;
    this.threshold = K.spacing; this.lag = K.lag; this.maxPerFrame = 4; this.spawning = !reducedMotion;
    this.count = 0; this.zIndex = 1; this.lastInput = 0;
    this.onImage = onImage; this.onFrame = onFrame;
    window.addEventListener("pointermove", e => this.move(e));
    window.addEventListener("pointerdown", e => this.reset(e));
    document.documentElement.addEventListener("pointerenter", e => this.reset(e));
    gsap.ticker.add(this.tick);
  }
  move(e) { if (!this.pointer) return this.reset(e); this.pointer = { x: e.clientX, y: e.clientY }; this.lastInput = performance.now(); }
  reset(e) {
    const p = { x: e.clientX, y: e.clientY };
    this.pointer = { ...p }; this.trailing = { ...p }; this.last = { ...p }; this.previous = { ...p };
    this.lastInput = performance.now();
    if (e.pointerType === "touch" && !reducedMotion) this.stampAt(p, true);   // a tap never covers `spacing` px: stamp at once
    if (reducedMotion) this.fadeAt(p);
  }
  nextTile() { const t = tiles[taken++ % tiles.length], pic = TRAIL_PHOTOS[this.count++ % Math.min(K["image-count"], TRAIL_PHOTOS.length)]; t.img.setAttribute("src", pic.src); return t; }
  stampAt(p, long = false) {   // a tap's proof stands a little longer than one dropped on the ribbon
    this.nextTile().stamp({ x: p.x, y: p.y, z: ++this.zIndex, fromX: p.x, fromY: p.y, rot: 0 },
      long ? { ...K, "visible-for": K["visible-for"] * 2.4 } : K);
  }
  fadeAt(p) { this.nextTile().fade(p.x, p.y, ++this.zIndex); }
  tick = () => {
    if (document.hidden) return;
    this.gate?.();
    const dt = gsap.ticker.deltaRatio(60);
    let movement = { x: 0, y: 0 };
    if (this.pointer) {
      movement = { x: (this.pointer.x - this.previous.x) / dt, y: (this.pointer.y - this.previous.y) / dt };
      this.previous = { ...this.pointer };
      const follow = 1 - Math.pow(1 - this.lag, dt);
      this.trailing.x += (this.pointer.x - this.trailing.x) * follow;
      this.trailing.y += (this.pointer.y - this.trailing.y) * follow;
      if (this.spawning) this.spawn(); else this.last = { ...this.pointer };
    }
    this.onFrame?.({ dt, movement, moved: !!this.pointer });
  }
  spawn() {
    const dx = this.pointer.x - this.last.x, dy = this.pointer.y - this.last.y;
    let distance = Math.hypot(dx, dy);
    if (distance < this.threshold) return;
    const step = { x: dx / distance * this.threshold, y: dy / distance * this.threshold };
    for (let n = 0; distance >= this.threshold && n < this.maxPerFrame; ++n) {
      this.last = { x: this.last.x + step.x, y: this.last.y + step.y };
      distance -= this.threshold;
      const lead = { x: this.pointer.x - this.trailing.x, y: this.pointer.y - this.trailing.y };
      const ll = Math.hypot(lead.x, lead.y) || 1, cl = Math.min(1, 80 / ll);   // keep the slide-in short on a hard flick
      this.onImage?.({ index: this.count++, zIndex: ++this.zIndex,
        to: { ...this.last }, from: { x: this.last.x - lead.x * cl, y: this.last.y - lead.y * cl }, lead, at: { ...this.last } });
    }
    if (distance >= this.threshold) this.last = { ...this.pointer };   // too far to fill in
  }
}

let heroBottom = innerHeight, inStage = true;
const heroEl = document.getElementById("hero");
function measureHero() { heroBottom = heroEl.getBoundingClientRect().bottom; }
measureHero();

const trail = new Trail({
  onImage: s => {
    const t = tiles[taken++ % tiles.length];
    const count = Math.min(K["image-count"], TRAIL_PHOTOS.length);
    t.img.setAttribute("src", TRAIL_PHOTOS[s.index % count].src);
    const dir = gsap.utils.clamp(-1, 1, (s.lead.x + s.lead.y * .5) / 26);
    t.stamp({ x: s.to.x, y: s.to.y, z: s.zIndex, fromX: s.from.x, fromY: s.from.y, rot: dir * K.tilt }, K);
  },
  onFrame: f => {
    const outside = trail.pointer && K["stage-scope"] && trail.pointer.y >= heroBottom - 4;
    if (!trail.pointer || outside) {
      gsap.set(mark, { opacity: 0 });
      body.classList.toggle("hero-out", !!outside);
      return;
    }
    body.classList.toggle("hero-out", false);
    if (!reducedMotion && K["hide-cursor"]) {
      gsap.set(mark, { x: trail.trailing.x, y: trail.trailing.y, opacity: 1 });
      gsap.to(mRing, { scale: .5 + gsap.utils.clamp(0, .55, Math.hypot(f.movement.x, f.movement.y) / 900),
        duration: .5, ease: "power2.out", overwrite: true });
    }
    if (coarsePointer && performance.now() - trail.lastInput > 1500 && !idleTween?.isActive()) startIdle();
  }
});
trail.gate = () => {                                       // the instrument belongs to the hero, not to the page
  const inside = !!trail.pointer && (!K["stage-scope"] || trail.pointer.y < heroBottom - 4);
  trail.spawning = inside && !reducedMotion;
  if (inStage && !inside) tiles.forEach(t => t.timeline?.progress(1));   // the ribbon dries off below the fold
  inStage = inside;
};
buildPool(K["pool-size"]);
applySize();
if (!reducedMotion && K["hide-cursor"]) body.classList.add("trail-live");

function startIdle() {                                     // coarse pointer, no input: run the ribbon on a slow path
  const w = innerWidth, h = Math.min(heroBottom, innerHeight), o = { p: 0 };
  idleTween = gsap.fromTo(o, { p: 0 }, { p: 1, duration: 8, ease: "none",
    onUpdate: () => { trail.pointer = { x: w * (.16 + .66 * o.p + .05 * Math.sin(o.p * 12)),
      y: h * (.35 + .3 * Math.sin(o.p * 6.4)) }; trail.lastInput = performance.now(); } });
}

/* ============================================================ scroll: one Lenis for the page, then the work grid
   Adapted from workspace/vendor/codrops-scroll-animations-grid (MIT, (c) Codrops) — js/demo7/index.js:
   Lenis on gsap.ticker, ScrollTrigger updated on its scroll event, the grid's perspective origin tracking the
   middle of the screen, each piece tipped from rotationX in as it crosses the viewport. Reduced motion gets
   the same demo's plain fade instead. ============ */
const lenis = (CONFIG.scroll.smooth && !reducedMotion) ? new Lenis({ lerp: CONFIG.scroll.lerp, wheel: CONFIG.scroll.wheel }) : null;
if (lenis) {
  lenis.on("scroll", ScrollTrigger.update);
  gsap.ticker.add((time) => lenis.raf(time * 1000));
  gsap.ticker.lagSmoothing(0);
}

const workEl = document.getElementById("work");
const gridEl = document.getElementById("grid");
gsap.set(workEl, { perspective: CONFIG.gallery.perspective });
let gridTop = 0;
function setPerspectiveOrigin() {
  gsap.set(workEl, { perspectiveOrigin: `50% ${innerHeight / 2 + (lenis ? lenis.scroll : window.scrollY) - gridTop}px` });
}
function measureGrid() { gridTop = gridEl.getBoundingClientRect().top + window.scrollY; setPerspectiveOrigin(); }
measureGrid();
addEventListener("resize", () => { applySize(); measureChrome(); fitHero(); measureHero(); measureGrid(); ScrollTrigger.refresh(); });
function expireTiles() { tiles.forEach(t => t.timeline?.progress(1)); gsap.set(mark, { opacity: 0 }); }
addEventListener("scroll", () => {
  measureHero();
  // the ribbon belongs to the hero: once the hero has scrolled away, the proofs dry off instead of
  // floating over the work band
  if (window.scrollY > heroEl.offsetHeight * .45) { trail.spawning = false; expireTiles(); }
}, { passive: true });
if (lenis) lenis.on("scroll", measureHero);

const mm = gsap.matchMedia();
mm.add("(prefers-reduced-motion: reduce)", () => {
  gsap.set([figures, document.querySelectorAll("h2")], { clearProps: "transform,opacity" });
  gsap.fromTo(figures, { autoAlpha: 0 }, { autoAlpha: 1, duration: .5, ease: "power1.out", stagger: .04,
    scrollTrigger: { trigger: gridEl, start: "top bottom", end: "top 30%", once: true } });
  return () => {};
});
mm.add("(prefers-reduced-motion: no-preference)", () => {
  if (lenis) lenis.on("scroll", setPerspectiveOrigin);
  figures.forEach((item) => {
    gsap.fromTo(item, { rotationX: CONFIG.gallery["tilt-in"], scale: CONFIG.gallery["scale-in"] },
      { rotationX: -CONFIG.gallery["tilt-in"], scale: 1, ease: "none", duration: 1,
        scrollTrigger: { trigger: item, start: CONFIG.gallery.start, end: CONFIG.gallery.end, scrub: CONFIG.gallery.scrub } });
  });
  document.querySelectorAll(".section-head h2").forEach((h) => {
    gsap.fromTo(h, { yPercent: 12, autoAlpha: 0 }, { yPercent: 0, autoAlpha: 1, duration: .9, ease: "expo.out",
      scrollTrigger: { trigger: h, start: "top 92%", end: "top 62%", once: true } });
  });
  return () => { if (lenis) lenis.removeListener("scroll", setPerspectiveOrigin); };
});

/* ============================================================ collection index: the difference plate (CSS) and its
   behaviour. The plate itself lives in site.css, from library/features/blend-difference-row-wipe. ============ */
const rows = [...document.querySelectorAll(".row")];
function markRow(r) { for (const o of rows) o.classList.toggle("marked", o === r); }
for (const r of rows) {
  // a real row links to its own piece page; this one links to itself, so a click must not move the page
  r.addEventListener("click", (e) => { if (e.target === r || e.target.closest(".row") === r) e.preventDefault(); });
  r.addEventListener("pointerenter", () => {
    if (coarsePointer) return;
    if (CONFIG.index["hold-plate"] === false && !reducedMotion) {   // plate sweeps straight through and leaves
      r.classList.remove("pass"); r.getBoundingClientRect(); r.classList.add("pass");
    }
  });
  r.addEventListener("pointerleave", () => { if (coarsePointer) return; r.classList.remove("pass"); });
  r.addEventListener("pointerdown", () => { if (coarsePointer) markRow(r); });
}
function introCascade() {
  if (!CONFIG.index["intro-cascade"]) return;
  rows.forEach((r, i) => { r.style.setProperty("--d", (i * .055).toFixed(3) + "s"); r.classList.add("intro"); });
  setTimeout(() => rows.forEach((r, i) => { r.style.setProperty("--d", (i * .03).toFixed(3) + "s"); r.classList.remove("intro"); }), 1200);
  setTimeout(() => rows.forEach(r => r.style.removeProperty("--d")), 2600);
}
if (coarsePointer || reducedMotion) markRow(rows[0]);
else introCascade();

ready();
})();
