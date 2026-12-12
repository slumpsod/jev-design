// Pantheon demo kit: what every feature demo shares, so demos look and behave the same.
//
//   import { knobs, placeholders, ready } from "../../demo-kit/kit.js";
//
//   const k = knobs("Cursor image trail", {
//     spacing:  { value: 80, min: 20, max: 300, step: 1, unit: "px" },
//     colour:   { value: "#ff5a5a", type: "color" },
//     shape:    { value: "circle", options: ["circle", "square"] },
//     enabled:  { value: true },
//     label:    { value: "found" },
//   }, (values, changed) => { /* re-apply; `changed` is the knob name */ });
//   k.values.spacing   // current value
//   ready();           // call once the effect is running (the checker waits for it)
//
// Knob names and defaults must match the feature's YAML `knobs`. The panel lists every knob with its unit, and has
// a Reset button and a Copy button (copies the current values as JSON, for a template or a design to reuse).
// URL query parameters override defaults (?spacing=120&colour=%2300ff00), which is how the checker tries other values.
import GUI from "https://cdn.jsdelivr.net/npm/lil-gui@0.21.0/+esm";

export function knobs(title, defs, onChange = () => {}) {
  const q = new URLSearchParams(location.search);
  const values = {};
  for (const [name, d] of Object.entries(defs)) {
    let v = d.value;
    if (q.has(name)) {
      const raw = q.get(name);
      v = typeof d.value === "number" ? Number(raw) : typeof d.value === "boolean" ? raw === "true" : raw;
    }
    values[name] = v;
  }
  const gui = new GUI({ title });
  gui.domElement.style.zIndex = 10000;
  for (const [name, d] of Object.entries(defs)) {
    let c;
    if (d.type === "color") c = gui.addColor(values, name);
    else if (d.options) c = gui.add(values, name, d.options);
    else if (typeof d.value === "number") c = gui.add(values, name, d.min ?? 0, d.max ?? Math.max(1, d.value * 4), d.step);
    else c = gui.add(values, name);
    c.name(d.unit ? `${name} (${d.unit})` : name);
    c.onChange(() => onChange(values, name));
  }
  gui.add({ reset: () => { gui.reset(); onChange(values, "*"); } }, "reset").name("Reset");
  gui.add({ copy: () => navigator.clipboard?.writeText(JSON.stringify(values, null, 1)) }, "copy").name("Copy values");
  if (q.get("panel") === "closed" || window.innerWidth < 600) gui.close();
  window.__knobs = values;
  return { values, gui };
}

// Placeholder pictures made on the fly (no stock photos stored): soft gradient tiles with a number, in a palette.
export function placeholders(n = 8, { w = 640, h = 800, palette = ["#1129e2", "#ff5a5a", "#eeede4", "#202020", "#cbcbcb", "#d4ff00"] } = {}) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    const g = c.getContext("2d");
    const a = palette[i % palette.length], b = palette[(i * 3 + 1) % palette.length];
    const grad = g.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, a); grad.addColorStop(1, b);
    g.fillStyle = grad; g.fillRect(0, 0, w, h);
    g.fillStyle = "rgba(255,255,255,0.18)";
    g.beginPath(); g.arc(w * (0.3 + 0.4 * ((i * 37) % 10) / 10), h * 0.45, Math.min(w, h) * 0.28, 0, Math.PI * 2); g.fill();
    g.fillStyle = "rgba(0,0,0,0.55)";
    g.font = `600 ${Math.round(w / 9)}px system-ui, sans-serif`;
    g.fillText(String(i + 1).padStart(2, "0"), w * 0.07, h * 0.93);
    out.push(c.toDataURL("image/jpeg", 0.85));
  }
  return out;
}

// Photo policy: the picsum catalogue below is for PLACEHOLDERS (library demos, remakes, studies) only. A real project
// uses photos the client brings, or images generated in ComfyUI (not wired in yet), so don't ship a picsum URL.
// Real photos (Unsplash, served by picsum.photos; never stored in the repo). Picks from the tagged catalog
// (library/assets/photos/catalog.json) by category / tags / tone / orientation; deterministic for a given `seed`.
//   const imgs = await photos({ n: 8, category: "architecture", tone: "dark", w: 1200, h: 1500 });
//   imgs[0] -> { src, id, author, unsplash, subject, colours, match }
// The catalogue is ~1000 generic Unsplash photos with no known place: ask by what is IN the picture (tags: "sea",
// "boat", "coast", "pastry"), not by the client's town. `match` is how many asked-for tags a photo carries; 0 means it
// was padded in off-subject because too few matched. strict: true repeats on-subject ones instead of padding.
let _catalog;
export async function photos({ n = 6, category, tags = [], tone, orientation, w = 1200, h = 800, seed = 1,
  ids = null, strict = false } = {}) {
  if (!_catalog) {
    try { _catalog = await (await fetch(new URL("../assets/photos/catalog.json", import.meta.url))).json(); }
    catch { _catalog = []; }
  }
  const src = (p) => ({ ...p, src: `https://picsum.photos/id/${p.id}/${w}/${h}` });
  if (ids && ids.length) {                       // hand-picked frames, in the order given (cycled to n)
    const byId = new Map(_catalog.map(p => [String(p.id), p]));
    const list = ids.map(id => byId.get(String(id)) || { id: String(id) });
    return Array.from({ length: n || list.length }, (_, i) => src(list[i % list.length]));
  }
  const tagset = new Set(tags.map(t => t.toLowerCase()));
  // score by how many asked-for tags (or subject words) a photo carries, so the best matches come first
  const score = (p) => {
    if (!tagset.size) return 1;
    const words = new Set([...(p.tags || []).map(t => String(t).toLowerCase()),
      ...String(p.subject || "").toLowerCase().split(/\W+/)]);
    let sc = 0; for (const t of tagset) if (words.has(t)) sc++;
    return sc;
  };
  let s = seed * 9301 + 49297;
  const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  // strict: a photo of a particular place (a skyline, a street, a landmark, a sign; "place" in the catalogue) only
  // when its subject names what was asked for (a tram for "tram"), so a site never shows another town by chance
  const named = (p) => { const sub = new Set(String(p.subject || "").toLowerCase().split(/\W+/));
    for (const t of tagset) if (sub.has(t)) return true; return false; };
  const ok = (p) => (!category || p.category === category) && (!tone || p.tone === tone) &&
    (!orientation || p.orientation === orientation) && !(strict && p.place && !named(p));
  let pool = _catalog.filter(ok).map(p => [score(p), rnd(), p]).filter(x => x[0] > 0)
    .sort((a, b) => b[0] - a[0] || a[1] - b[1]).map(x => ({ ...x[2], match: tagset.size ? x[0] : null }));
  if (pool.length < n) {
    if (strict && pool.length) pool = Array.from({ length: n }, (_, i) => pool[i % pool.length]);   // repeat, never off-subject
    else {
      const taken = new Set(pool.map(p => p.id));
      pool = pool.concat(_catalog.filter(p => !taken.has(p.id)).map(p => [rnd(), p])
        .sort((a, b) => a[0] - b[0]).map(x => ({ ...x[1], match: tagset.size ? 0 : null })));   // widen rather than fail
    }
  }
  const pick = pool.length ? pool.slice(0, n) : Array.from({ length: n }, (_, i) => ({ id: String(10 + i * 7) }));
  return pick.map(src);
}

// Abstract vector marks (library/assets/marks/catalog.json): CC0, none is a real brand's logo. Filter by tags (any match:
// round, angular, monogram, organic, letter, ring, star, arrow ...) or by ids; deterministic for a given `seed`.
//   const ms = await marks({ n: 6, tags: ["monogram"] });
//   ms[0] -> { id, name, tags, src (svg url), d (path data, 64x64, evenodd), viewBox, svg() -> inline markup }
let _marks;
export async function marks({ n = 12, tags = [], ids = [], seed = 1 } = {}) {
  if (!_marks) {
    try { _marks = await (await fetch(new URL("../assets/marks/catalog.json", import.meta.url))).json(); }
    catch { _marks = []; }
  }
  const tagset = new Set(tags.map(t => t.toLowerCase()));
  let pool = _marks.filter(m => (!ids.length || ids.includes(m.id)) && (!tagset.size || m.tags.some(t => tagset.has(t))));
  let s = seed * 9301 + 49297;
  const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  if (!ids.length) pool = pool.map(m => [rnd(), m]).sort((a, b) => a[0] - b[0]).map(x => x[1]);
  return pool.slice(0, n).map(m => ({
    ...m, src: new URL(`../assets/marks/${m.file}`, import.meta.url).href,
    svg: () => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${m.viewBox}" fill="currentColor"><path fill-rule="evenodd" d="${m.d}"/></svg>`,
  }));
}

// Pinned CDN builds (ES modules) of the libraries premium sites are built with. Licences in library/sources/.
export const CDN = {
  gsap: "https://cdn.jsdelivr.net/npm/gsap@3.15.1/+esm",                 // + /ScrollTrigger, /SplitText, /Flip, /Observer ...
  gsapPlugin: name => `https://cdn.jsdelivr.net/npm/gsap@3.15.1/${name}.js/+esm`,
  lenis: "https://cdn.jsdelivr.net/npm/lenis@1.3.30/+esm",
  three: "https://cdn.jsdelivr.net/npm/three@0.181.0/build/three.module.js",
  threeAddons: path => `https://cdn.jsdelivr.net/npm/three@0.181.0/examples/jsm/${path}`,   // e.g. "loaders/GLTFLoader.js"
  ogl: "https://cdn.jsdelivr.net/npm/ogl@1.0.11/+esm",
  postprocessing: "https://cdn.jsdelivr.net/npm/postprocessing@6.39.6/+esm",
};
// three.js addons import "three" by name: put this in the page's <head> before any module script:
// <script type="importmap">{"imports":{"three":"https://cdn.jsdelivr.net/npm/three@0.181.0/build/three.module.js","three/addons/":"https://cdn.jsdelivr.net/npm/three@0.181.0/examples/jsm/"}}</script>

// Vendored CC0 assets (Poly Haven): library/assets/{hdri,models}/manifest.json
// Load HDRIs with three's "loaders/HDRLoader.js" (RGBELoader is deprecated since r180), models with "loaders/GLTFLoader.js".
export const asset = path => new URL(`../assets/${path}`, import.meta.url).href;
export const HDRI = {
  studio: "hdri/studio_small_09_1k.hdr", studioWarm: "hdri/brown_photostudio_02_1k.hdr",
  sky: "hdri/kloofendal_48d_partly_cloudy_puresky_1k.hdr", night: "hdri/moonless_golf_1k.hdr",
  sunset: "hdri/the_sky_is_on_fire_1k.hdr",
};
export const MODELS = {
  bust: "models/marble_bust_01/marble_bust_01_1k.gltf", camera: "models/Camera_01/Camera_01_1k.gltf",
  cat: "models/concrete_cat_statue/concrete_cat_statue_1k.gltf", duck: "models/rubber_duck_toy/rubber_duck_toy_1k.gltf",
  horse: "models/horse_statue_01/horse_statue_01_1k.gltf", apple: "models/food_apple_01/food_apple_01_1k.gltf",
  tape: "models/medical_tape/medical_tape_1k.gltf",
  helmet: "models/scifi_helmet/scifi_helmet_1k.gltf",     // CC0, Khronos glTF-Sample-Assets SciFiHelmet
};

// Cut-out objects (transparent WebP renders of CC0 Poly Haven photoscans, library/assets/cutouts/manifest.json,
// made by tools/render_cutouts.py). Pick by tag; deterministic for a seed. -> [{ src, id, name, tags, w, h, source }]
//   const [laptop] = await cutouts({ tags: ["laptop"] });
const _packs = {};
async function pack(name, { ids = [], n = ids.length || 6, tags = [], seed = 1 } = {}) {
  if (!_packs[name]) {
    try { _packs[name] = await (await fetch(new URL(`../assets/${name}/manifest.json`, import.meta.url))).json(); }
    catch { _packs[name] = []; }
  }
  const all = _packs[name], want = new Set(tags.map(t => t.toLowerCase()));
  let pool = ids.length ? ids.map(id => all.find(c => c.id === id)).filter(Boolean)
    : all.filter(c => !want.size || c.tags.some(t => want.has(t)));
  if (!ids.length) {
    let s = seed * 9301 + 49297;
    const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
    pool = pool.map(c => [rnd(), c]).sort((a, b) => a[0] - b[0]).map(x => x[1]);
  }
  return pool.slice(0, n).map(c => ({ ...c, src: asset(c.file) }));
}
export const cutouts = o => pack("cutouts", o);
// The same kind of objects as hand-inked drawings with brush outlines, plus scene_* pieces (brick wall with a window
// hole, room, desk, shelves, street signal): library/assets/inked/manifest.json, tools/ink_cutouts.py + ink_scene.py. CC0.
export const inked = o => pack("inked", o);

// Our own silent loops (library/assets/clips, made by tools/render_clips.py from the CC0 models): plain mp4s, stacked
// colour-over-matte, a chroma field, a webm with real alpha. -> { id, mp4 | webm, poster, w, h, seconds, layout }
let _clips;
export async function clips({ ids = [], tags = [] } = {}) {
  _clips ??= await (await fetch(new URL("../assets/clips/manifest.json", import.meta.url))).json().catch(() => []);
  const url = c => ({ ...c, ...(c.mp4 && { mp4: asset(c.mp4) }), ...(c.webm && { webm: asset(c.webm) }), poster: asset(c.poster) });
  return (ids.length ? ids.map(i => _clips.find(c => c.id === i)).filter(Boolean) : _clips.filter(c => !tags.length || c.tags.some(t => tags.includes(t)))).map(url);
}

// Type pairings that read as premium. Fontshare (free for commercial use, loaded from their CDN) and Google Fonts.
// fonts("editorial") adds the <link> and returns { display, body } font-family strings.
// one request per Fontshare family: a combined ?f[]=a&f[]=b answers with the first family only, or not, by its cache
const FS = f => `https://api.fontshare.com/v2/css?f[]=${f}&display=swap`;
export const FONT_PAIRS = {
  studio:    { css: [FS("general-sans@400,500,600"), FS("clash-display@500,600,700")],
               display: "'Clash Display', sans-serif", body: "'General Sans', sans-serif" },
  grotesk:   { css: "https://api.fontshare.com/v2/css?f[]=satoshi@400,500,700,900&display=swap",
               display: "'Satoshi', sans-serif", body: "'Satoshi', sans-serif" },
  editorial: { css: "https://fonts.googleapis.com/css2?family=Instrument+Serif:ital@0;1&family=Inter+Tight:wght@400;500;600&display=swap",
               display: "'Instrument Serif', serif", body: "'Inter Tight', sans-serif" },
  brutal:    { css: [FS("cabinet-grotesk@400,500,800,900"), FS("jet-brains-mono@400")],
               display: "'Cabinet Grotesk', sans-serif", body: "'Cabinet Grotesk', sans-serif" },
  luxe:      { css: "https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,400;0,500;1,400&family=Manrope:wght@400;500;600&display=swap",
               display: "'Cormorant Garamond', serif", body: "'Manrope', sans-serif" },
  tech:      { css: [FS("switzer@400,500,600"), FS("supreme@400,500,800")],
               display: "'Supreme', sans-serif", body: "'Switzer', sans-serif" },
};
export function fonts(pair = "studio") {
  const p = FONT_PAIRS[pair] || FONT_PAIRS.studio;
  for (const href of [].concat(p.css)) { const l = document.createElement("link"); l.rel = "stylesheet"; l.href = href; document.head.appendChild(l); }
  document.documentElement.style.setProperty("--font-display", p.display);
  document.documentElement.style.setProperty("--font-body", p.body);
  return p;
}

export function ready() { window.__demoReady = true; }

export const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
export const coarsePointer = matchMedia("(pointer: coarse)").matches;
