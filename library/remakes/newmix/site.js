// library/remakes/newmix/site.js
//
// The remake: the template's structure (black stage -> one chapter handoff -> printed column -> black
// chapters -> closing plate), filled with the library's feature modules and nothing else. One GSAP system
// (every feature imports the same pinned CDN module, so the browser hands them one instance), the inner
// scrollbox as the page's scroll system, and every knob value in the CONFIG below.
// The studied page's name, copy, photographs, mark and code are not used anywhere: the words, the photos and
// the type here are ours.
import { photos, ready, reducedMotion, CDN } from "../../demo-kit/kit.js";

const CONFIG = {
  // ---- copy and type (ours)
  mark: "grindworks",
  heroLines: ["brew", "with", "grit"],      // three stepped words the hero cloud holds (our own)
  heroIndent: [-0.3, -0.12, 0.4],            // em each row steps aside
  morphWord: "objects",                          // what it becomes at the handoff
  tracking: -0.03,
  // ---- the pinned bar
  chrome: { "chrome-shape": "full-width-bar", "bar-height": 72, "bar-wordmark": "grindworks",
    "bar-links": ["Catalogue", "Projects", "Stores", "Contact", "Studio"],
    "locale-codes": ["ENG"], "locale-active": 0,
    "bar-invert": "fixed-dark", "bar-link-tone": "muted", inset: 80, "clear-band": 96 },
  // ---- the hero cloud
  cloud: { "point-count": 60000, "point-count-phone": 20000, "point-size": 1.5, "size-spread": 0.3, "force-radius": 62,
    "pointer-force": 0.75, "grid-cell-size": 24, "pressure-decay": 0.975, "friction": 0.7,
    "return-rate": 1.2, modes: "combined", "mode-weights": "drift 0.25, breath 0.2",
    "soft-edge": "round-falloff", 
    "per-point-alpha": true, "colour-mix-pair": ["#ffffff", "#1a1a1a"], "point-colour": "#ffffff",
    "drag-affordance": "none", "affordance-text": "pull to blend", "affordance-tone": "#8f8f8f",
    "entrance": "fade-in", "background-colour": "#000000", "frame-rate-cap": 60,
    "park-when-hidden": true, "scatter-jitter": 0.1, "trail-alpha": 0 },
  // ---- the morph at the handoff
  morph: { "word-text": "objects", "word-width": 58, "sample-step": 3, "fill-density": 0.6, "sample-mode": "outline-plus-fill",
    "progress-source": "chapter-tween", "per-particle-lag": 0.3, "travel-arc": "bow", "travel-spread": 60,
    "travel-stagger-order": "left-to-right", "point-count-share": 0.86, "at-chapter": 1,
    "alt-text": "the words brew with grit drawn in a cloud of points, becoming the word objects as you scroll" },
  // ---- chapters
  chapters: { "chapter-count": 5, "scroller-inset-top": 72, "handoff-duration": 0.9,
    "handoff-easing": "power3.out", "panel-enter": "slide-up", "hero-wipe": "wipe-from-left",
    "hero-wipe-edge": 66, "wheel-sensitivity": 1.15, "busy-lock": true, "reverse-on-up": true,
    "chevron-affordance": true, "chevron-hit-area": 56, "hide-until-ready": true,
    "announce-chapter": true, "deep-link": true, "park-other-scenes": false, "preload-next": true,
    "chapter-fit": "one-viewport", "phone-chapter-fit": "allow-overflow" },
  // ---- the ground inversion
  sync: { consumers: ["css-vars", "shader-uniform"], "css-var-names": ["--bg", "--ink", "--line"],
    "colour-from": ["#000000", "#ffffff"], "colour-to": ["#f5f5f5", "#1a1a1a"],
    "interpolation-space": "perceptual", "mid-cross-guard": "hold-contrast", "at-chapter": 1,
    "snap-ends": 0.03, "apply-per-frame": true, "dom-targets": null, "also-drive": "colour-plus-geometry" },
  // ---- the printed column
  gallery: { "item-count": 20, "column-width": 1080, "item-width": 60, "frame-aspect": "4/3",
    "resting-offset-min": -7, "resting-offset-max": 9, "offset-pattern": "authored-per-item",
    "max-drift": 8, "drift-direction": "alternate", "overlap-previous-section": 0, "gap": 0,
    "reveal": "fade-up", "drift-jitter-absorb": 0.35, "phone-count": 10,
    "group-breaks": "none", "scrub-range": [0, 1], "scrub-easing": "none",
    "will-change-all": true },
  // ---- the connector
  connector: { "line-colour": "#8b8b8b", "line-weight": 1, "line-dash": "dashed", "dash-pattern": "6 6",
    "draw-source": "scroll-scrub", "draw-start": 0, "draw-end": 0.3,
    "head-shape": "chevron", "head-size": 9, "head-steps-behind": 10, "head-enters-at": 0.05,
    "labels": [], "label-stagger": 0.09,
    "label-rise": 12, "restart-on-reenter": true },
  // ---- the running rows
  ticker: { text: "catalogue", separator: " / ", "speed-factor": 0.3, "idle-speed": 34,
    "max-speed": 190, "direction-mode": "always-one-way", "edge": "bottom-band",
    "band-height": 44, "font-size": 13, track: 0.09, case: "lowercase" },
  // ---- hover, links, closing plate
  wipe: { "plate-colour": "#ffffff", blend: "difference", direction: "left-to-right",
    "plate-height": "text-height", time: 0.3, "targets": ".link-list", "also-on-focus-visible": true,
    "tilt-companion": false },
  links: { mark: "strike-through", thickness: 0.06, "targets": ".strip-link", "hover-persist": false },
  foot: { "loop-mode": "poster-only", "poster-breathe": true, "poster-breathe-seconds": 22,
    "bleed-colour": "#000000", height: 100, fit: "cover", captions: "decorative-hidden",
    "pause-offscreen": true },
  // ---- photographs: dark, monochrome, hands and objects - the studied column's tone
  // hand-picked from the kit catalogue so every frame is on subject (pour-over, cups, beans, the bar, hands);
  // the column prints them in monochrome, so their colour casts do not matter
  // the first 19 are the column, then the people plate (people round a bar table), then the closing still (beans)
  photos: { ids: [1060, 431, 425, 42, 882, 113, 755, 513, 63, 192, 691, 856, 30, 365, 490, 225, 4, 504, 366, 7, 766],
    w: 1100, h: 620 },
  captions: ["hands on the bar", "the second cup", "a counter detail", "grinder, mid-shift",
    "paper and card", "the tray rail", "two hands, one pour", "shelf of samples",
    "the window over the bar", "grounds in the hopper"],
};

const K = async (path) => {
  try { return await import(`../../features/${path}/feature.js`); }
  catch (e) { throw new Error(`${path}: ${e && e.message || e} @ ${e && e.stack || ""}`); }
};

const main = async () => {
  const chrome = await K("pinned-corner-chrome");
  const drag = await K("drag-mix-point-cloud");
  const chapters = await K("inner-scroller-chapters");
  const morph = await K("glyph-cloud-morph-scrub");
  const sync = await K("shared-progress-colour-sync");
  const gallery = await K("photo-column-lateral-parallax");
  const line = await K("svg-line-draw-arrow-labels");
  const loop = await K("footer-loop-video");
  const ticker = await K("scroll-direction-marquee");
  const wipe = await K("blend-difference-row-wipe");
  const strike = await K("strike-through-link-hover");

  const hero = document.querySelector(".hero");
  const track = document.querySelector(".photo-column-lateral-parallax-track");
  const foot = document.querySelector('.chapter[data-chapter-name="now"]');

  // 1. the bar, then the cloud the drag belongs to
  const bar = await chrome.mount(document.body, CONFIG.chrome);

  // the arrival arrangement is the page's own words: sample them, hand them to the cloud
  const cloud = await drag.mount(hero, innerWidth < 700 ? { ...CONFIG.cloud, "point-size": 1.1, "scatter-jitter": 0.1 } : CONFIG.cloud);
  const arrival = await drag.sampleText({
    text: CONFIG.heroLines, lines: 3, indent: CONFIG.heroIndent, leading: 0.9, tracking: CONFIG.tracking, step: 1, fill: 1,
    size: Math.round(Math.min(window.innerHeight * 0.9, window.innerWidth * 1.2)),
  });
  const scaleTo = Math.min(window.innerWidth * 0.8, window.innerHeight * 0.6, 900);
  {
    let min = Infinity, max = -Infinity;
    for (let i = 0; i < arrival.positions.length; i += 2) { min = Math.min(min, arrival.positions[i]); max = Math.max(max, arrival.positions[i]); }
    const s = scaleTo / Math.max(1, max - min);
    for (let i = 0; i < arrival.positions.length; i += 2) {
      arrival.positions[i] = (arrival.positions[i] - (min + max) / 2) * s;
      arrival.positions[i + 1] *= s;
    }
  }
  cloud.setLayout("A", arrival.positions);

  // 2. the chapter machine: the sticky hero wipes, the next screen rises, one ratio drives the rest
  const paging = await chapters.mount(document.body, CONFIG.chapters);

  // 3. the same ratio, read as colour and as the second arrangement of the cloud
  const colourSync = await sync.mount(document.body, CONFIG.sync);
  const cloudMorph = await morph.mount(hero, CONFIG.morph);

  // 4. the photographs and the connector that points at them
  const shots = await photos({ ...CONFIG.photos, n: CONFIG.photos.ids.length });
  document.querySelectorAll(".gallery-item").forEach((fig, i) => {
    const shot = shots[i % shots.length];
    const img = document.createElement("img");
    img.src = shot.src;
    img.alt = CONFIG.captions[i % CONFIG.captions.length];
    img.decoding = "async";
    img.loading = i < 4 ? "eager" : "lazy";
    fig.appendChild(img);
  });
  const column = await gallery.mount(track, CONFIG.gallery);
  const drawn = await line.mount(document.querySelector(".editorial"), CONFIG.connector);

  // 5. the running rows, the hover states, the closing plate
  const crawl = await ticker.mount(document.querySelector(".ticker-band"), CONFIG.ticker);
  const plate = await wipe.mount(document.body, CONFIG.wipe);
  const struck = await strike.mount(document.body, CONFIG.links);

  const paperPlate = document.querySelector(".paper-plate");
  if (paperPlate) paperPlate.style.backgroundImage = `url("${shots[shots.length - 1]?.src}")`;

  const people = document.querySelector(".plate");
  if (people) {
    const img = document.createElement("img");
    img.src = shots[shots.length - 2]?.src;           // people around a bar table
    img.alt = "the pour, from the side";
    people.appendChild(img);
  }
  const closing = await loop.mount(foot, {
    ...CONFIG.foot,
    poster: shots[shots.length - 1]?.src,
  });

  ready();
  return { bar, cloud, paging, colourSync, cloudMorph, column, drawn, crawl, plate, struck, closing };
};

main().then((api) => {
  window.jevPage = api;
}).catch((err) => {
  window.jevPageError = String(err && err.stack || err);
  const pre = document.createElement("pre");
  pre.style.cssText = "position:fixed;left:8px;top:80px;color:#f66;font:11px monospace;white-space:pre";
  pre.textContent = String(err && err.stack || err).slice(0, 900);
  document.body.appendChild(pre);
  ready();
});
