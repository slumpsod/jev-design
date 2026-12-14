// Pantheon motion core: films (rendered videos) written as an HTML page whose every frame is a pure function of
// time. Nothing in a film runs on its own clock: the page draws whatever moment it is asked for (film.seek(t)), so
// tools/render_motion.py can step through the frames one by one and hand them to ffmpeg, and a slow machine renders
// the same video as a fast one. Opened in a browser normally, the same page plays with a scrubber (space, arrows).
//
//   import { Film } from "/motion/core/motion.js";
//   const film = await Film.create({ scheme: "ember-stage", fonts: "studio" });   // 1920x1080, 30 fps
//   const h = film.add(`<h1 class="title">Make it move</h1>`);
//   film.tl.to(film.split(h, "chars"), { y: [80, 0], opacity: [0, 1] }, { at: 0.3, dur: 0.7, stagger: 0.03 });
//   film.ready();          // duration = the last tween's end + 1.5 s hold, unless you gave { duration }
//
// Props a tween can move (each value [from, to], or just `to` to carry on from the last tween of that prop):
//   x, y (px), scale, scaleX, scaleY, rotate, skewX (deg), opacity, blur (px), draw (0..1, SVG strokes),
//   inset ([top, right, bottom, left] in %, a clip-path wipe), circle (radius %, a round reveal; origin: "50% 50%"),
//   count (a number written as the element's text; format: { decimals, prefix, suffix, sep }),
//   colours (color, background, fill, stroke, borderColor: "#hex" or "rgb()"), and any other CSS property or
//   --custom-property ("12px", "40%" or plain numbers are interpolated, keeping the unit).
//
// Music: `await film.music("bright-118", { drop: 12 })` lays a track from library/music/ under the film with its drop
// on 12 s, and film.beat(n) / film.bar(n, beat) give the times of its beats. With sync on (the default) ready()
// nudges the film's cuts and sound hits onto the beat by playing the stretches between them up to 12% slower or 8%
// faster (library/motion/core/beat.js); film.syncReport says what moved and what couldn't.

import { placeGrid, makeWarp, solveSync } from "./beat.js";

export const EASE = {
  linear: p => p,
  inQuad: p => p * p, outQuad: p => 1 - (1 - p) * (1 - p), inOutQuad: p => p < .5 ? 2 * p * p : 1 - (-2 * p + 2) ** 2 / 2,
  inCubic: p => p ** 3, outCubic: p => 1 - (1 - p) ** 3, inOutCubic: p => p < .5 ? 4 * p ** 3 : 1 - (-2 * p + 2) ** 3 / 2,
  inQuart: p => p ** 4, outQuart: p => 1 - (1 - p) ** 4, inOutQuart: p => p < .5 ? 8 * p ** 4 : 1 - (-2 * p + 2) ** 4 / 2,
  inExpo: p => p === 0 ? 0 : 2 ** (10 * p - 10), outExpo: p => p === 1 ? 1 : 1 - 2 ** (-10 * p),
  inOutExpo: p => p === 0 ? 0 : p === 1 ? 1 : p < .5 ? 2 ** (20 * p - 10) / 2 : (2 - 2 ** (-20 * p + 10)) / 2,
  outBack: p => 1 + 2.70158 * (p - 1) ** 3 + 1.70158 * (p - 1) ** 2,
  inBack: p => 2.70158 * p ** 3 - 1.70158 * p * p,
  outElastic: p => p === 0 || p === 1 ? p : 2 ** (-10 * p) * Math.sin((p * 10 - .75) * (2 * Math.PI / 3)) + 1,
  // a damped spring that settles by p = 1 (a little overshoot, then still)
  spring: p => 1 - Math.exp(-6 * p) * Math.cos(9 * p) * (1 - p ** 6),
  inOutSine: p => (1 - Math.cos(Math.PI * p)) / 2,
  // Manim's rate functions, named for what they do (ManimCommunity/manim, MIT): smooth (smootherstep), there and back
  // (out and home again: a pulse, a nudge), double smooth (eases into the middle and out again), rush into / from
  smooth: p => p * p * p * (p * (p * 6 - 15) + 10),
  thereAndBack: p => { const q = p < 0.5 ? 2 * p : 2 * (1 - p); return q * q * q * (q * (q * 6 - 15) + 10); },
  doubleSmooth: p => { const sm = q => q * q * q * (q * (q * 6 - 15) + 10); return p < 0.5 ? 0.5 * sm(2 * p) : 0.5 * (1 + sm(2 * p - 1)); },
  rushInto: p => { const q = p / 2, s = q * q * q * (q * (q * 6 - 15) + 10); return 2 * s; },
  rushFrom: p => { const q = p / 2 + 0.5, s = q * q * q * (q * (q * 6 - 15) + 10); return 2 * s - 1; },
};
const easeOf = e => typeof e === "function" ? e : EASE[e] || (() => { throw new Error(`unknown ease "${e}": one of ${Object.keys(EASE).join(", ")}`); })();

const TRANSFORM = { x: 0, y: 0, scale: 1, scaleX: 1, scaleY: 1, rotate: 0, skewX: 0 };
const DEFAULTS = { ...TRANSFORM, opacity: 1, blur: 0, draw: 1, inset: [0, 0, 0, 0], circle: 150 };
const COLOUR_PROPS = new Set(["color", "background", "backgroundColor", "fill", "stroke", "borderColor"]);

function parseColour(c) {
  c = String(c).trim();
  let m = c.match(/^#([0-9a-f]{3,8})$/i);
  if (m) {
    let h = m[1];
    if (h.length <= 4) h = [...h].map(x => x + x).join("");
    return [0, 2, 4, 6].map(i => i < h.length ? parseInt(h.slice(i, i + 2), 16) : 255).map((v, i) => i === 3 ? v / 255 : v);
  }
  m = c.match(/^rgba?\(([^)]+)\)$/i);
  if (m) { const v = m[1].split(/[\s,/]+/).filter(Boolean).map(Number); return [v[0], v[1], v[2], v[3] ?? 1]; }
  if (c.startsWith("var(")) {                  // a scheme role: read it off the stage
    return parseColour(getComputedStyle(document.querySelector(".film-stage") || document.body).getPropertyValue(c.slice(4, -1)).trim());
  }
  throw new Error(`can't read colour "${c}" (use #hex, rgb() or var(--role))`);
}
const lerp = (a, b, p) => a + (b - a) * p;
function mix(key, a, b, p) {
  if (COLOUR_PROPS.has(key)) {
    const x = parseColour(a), y = parseColour(b);
    return `rgba(${x.slice(0, 3).map((v, i) => Math.round(lerp(v, y[i], p))).join(",")},${lerp(x[3], y[3], p).toFixed(3)})`;
  }
  if (Array.isArray(a)) return a.map((v, i) => lerp(v, b[i], p));
  if (typeof a === "number") return lerp(a, b, p);
  const ma = String(a).match(/^(-?[\d.]+)(\D*)$/), mb = String(b).match(/^(-?[\d.]+)(\D*)$/);
  if (ma && mb) return lerp(+ma[1], +mb[1], p) + (mb[2] || ma[2]);
  return p < 1 ? a : b;                          // not interpolable (a keyword): switch at the end
}

function fmtCount(v, f = {}) {
  const d = f.decimals ?? 0;
  let s = v.toFixed(d);
  if (f.sep !== "" ) {
    const [i, frac] = s.split(".");
    s = i.replace(/\B(?=(\d{3})+(?!\d))/g, f.sep ?? ",") + (frac ? "." + frac : "");
  }
  return (f.prefix || "") + s + (f.suffix || "");
}

// What one element looks like at a moment: transform parts are combined in a fixed order.
function apply(el, vals, opts) {
  const s = el.style;
  let tf = null;
  for (const [k, v] of Object.entries(vals)) {
    if (k in TRANSFORM) { (tf ??= {})[k] = v; continue; }
    if (k === "opacity") s.opacity = v;
    else if (k === "blur") s.filter = v > 0.01 ? `blur(${v}px)` : "";
    else if (k === "draw") { el.setAttribute("pathLength", "1"); s.strokeDasharray = "1 1"; s.strokeDashoffset = String(1 - v); }
    else if (k === "inset") s.clipPath = `inset(${v.map(x => x.toFixed(3) + "%").join(" ")})`;
    else if (k === "circle") s.clipPath = `circle(${v.toFixed(3)}% at ${opts[k]?.origin || "50% 50%"})`;
    else if (k === "count") el.textContent = fmtCount(v, opts.count?.format);
    else if (k.startsWith("--")) s.setProperty(k, typeof v === "number" ? String(v) : v);
    else s[k] = typeof v === "number" && !/opacity|zIndex|fontWeight|lineHeight/.test(k) ? v + "px" : v;
  }
  if (tf) {
    const t = { ...TRANSFORM, ...el.__tf, ...tf };
    el.__tf = t;
    s.transform = `translate(${t.x}px, ${t.y}px) rotate(${t.rotate}deg) skewX(${t.skewX}deg) scale(${t.scale * t.scaleX}, ${t.scale * t.scaleY})`;
  }
}

export class Timeline {
  // instants: the times something jumps instead of moving (a tl.set, a show); the renderer's motion blur never
  // spans one, so a cut stays a clean cut
  constructor(root) { this.root = root; this.tracks = new Map(); this.fns = []; this.end = 0; this.instants = new Set(); }

  _targets(t) {
    if (typeof t === "string") return [...this.root.querySelectorAll(t)];
    if (t instanceof Element) return [t];
    return [...t];
  }

  // Move props of one or more elements. at: start (s), dur: length (s), ease, stagger: delay between targets (s),
  // order: "start" | "end" | "center" | "random" (which target goes first). Returns the time the last one ends.
  // grow: false keeps it from making the film longer (a background drift that runs on to the end).
  to(targets, props, { at = this.end, dur = 0.6, ease = "outCubic", stagger = 0, order = "start", grow = true, ...opts } = {}) {
    const els = this._targets(targets);
    if (!els.length) throw new Error(`tl.to: no elements for ${targets}`);
    const n = els.length, rank = i => order === "end" ? n - 1 - i : order === "center" ? Math.abs(i - (n - 1) / 2)
      : order === "random" ? ((i * 7919) % n) : i;
    let last = at;
    els.forEach((el, i) => {
      const start = at + rank(i) * stagger;
      for (const [k, v] of Object.entries(props)) {
        const key = el; if (!this.tracks.has(key)) this.tracks.set(key, { opts: {}, props: {} });
        const tr = this.tracks.get(key);
        const list = (tr.props[k] ??= []);
        let from, to;
        if (Array.isArray(v) && (k !== "inset" || Array.isArray(v[0]))) [from, to] = v;
        else { to = v; from = list.length ? list[list.length - 1].to : DEFAULTS[k]; }
        if (from === undefined) throw new Error(`tl.to: give "${k}" as [from, to] the first time (no default for it)`);
        list.push({ from, to, at: start, dur: Math.max(dur, 1e-6), ease: easeOf(ease) });
        if (dur <= 1e-3 && start > 0) this.instants.add(+start.toFixed(6));
        list.sort((a, b) => a.at - b.at);
        if (k === "count" && opts.format) tr.opts.count = { format: opts.format };
        if (k === "circle" && opts.origin) tr.opts.circle = { origin: opts.origin };
      }
      last = Math.max(last, start + dur);
    });
    if (grow) this.end = Math.max(this.end, last);
    return last;
  }

  // Jump props to values at a time (no motion).
  set(targets, props, { at = this.end } = {}) {
    const els = this._targets(targets);
    for (const el of els) for (const [k, v] of Object.entries(props)) {
      const tr = this.tracks.get(el), list = tr?.props[k];
      const prev = list?.length ? list[list.length - 1].to : DEFAULTS[k] ?? v;
      this.to(el, { [k]: [at === 0 ? v : prev, v] }, { at, dur: 1e-6, ease: "linear" });
    }
    return at;
  }

  // Your own drawing for a stretch of time (canvas, three.js, anything): cb(p, t) is called on every seek with the
  // eased progress p (0 before `at`, 1 after the end) and the film time t. It must draw from p and t alone.
  // dur: Infinity (with grow: false) runs it for the whole film, p then stays 0: use t.
  fn(cb, { at = this.end, dur = 1, ease = "linear", grow = true } = {}) {
    this.fns.push({ cb, at, dur: Math.max(dur, 1e-6), ease: easeOf(ease) });
    this.fns.sort((a, b) => a.at - b.at);
    if (grow && isFinite(dur)) this.end = Math.max(this.end, at + dur);
    return at + dur;
  }

  seek(t) {
    for (const [el, tr] of this.tracks) {
      const vals = {};
      for (const [k, list] of Object.entries(tr.props)) {
        let cur = null;
        for (const tw of list) if (tw.at <= t) cur = tw;
        // a jump (a set, dur 1e-6) is already done at its own moment: a cut at 2.1 s shows on the frame at 2.1 s
        vals[k] = cur ? mix(k, cur.from, cur.to, cur.dur <= 1e-6 ? 1 : cur.ease(Math.min(1, (t - cur.at) / cur.dur))) : list[0].from;
      }
      apply(el, vals, tr.opts);
    }
    for (const f of this.fns) f.cb(f.ease(Math.min(1, Math.max(0, (t - f.at) / f.dur))), t);
  }
}

// Split an element's text into spans to animate one by one. by: "chars" | "words" | "lines".
// mask: true wraps each piece in an overflow-hidden box, for the "rise from behind a line" reveal.
// Words stay whole (a word's letters never wrap apart). Call after fonts are loaded (Film.create waits for them).
export function split(el, by = "chars", { mask = false } = {}) {
  const text = el.textContent;
  el.textContent = "";
  el.setAttribute("aria-label", text);
  const out = [], words = [];
  const wrap = (inner, cls) => {
    if (!mask) return inner;
    const m = document.createElement("span");
    m.className = "film-mask " + cls + "-mask";
    m.style.cssText = "display:inline-block;overflow:hidden;vertical-align:top;padding-bottom:.08em;margin-bottom:-.08em";
    m.appendChild(inner);
    return m;
  };
  text.split(/(\s+)/).forEach(part => {
    if (!part) return;
    if (/^\s+$/.test(part)) { el.appendChild(document.createTextNode(" ")); return; }
    const w = document.createElement("span");
    w.className = "film-word";
    w.style.display = "inline-block";
    w.style.whiteSpace = "nowrap";
    if (by === "chars") {
      for (const ch of part) {
        const c = document.createElement("span");
        c.className = "film-char";
        c.style.display = "inline-block";
        c.textContent = ch;
        w.appendChild(wrap(c, "film-char"));
        out.push(c);
      }
      el.appendChild(w);
    } else {
      w.textContent = part;
      el.appendChild(by === "words" ? wrap(w, "film-word") : w);
      if (by === "words") out.push(w);
    }
    words.push(w);
  });
  if (by !== "lines") return out;
  // lines: group the words by where they landed, then wrap each line
  const lines = [];
  for (const w of words) {
    const top = Math.round(w.offsetTop);
    if (!lines.length || Math.abs(lines[lines.length - 1].top - top) > 2) lines.push({ top, words: [] });
    lines[lines.length - 1].words.push(w);
  }
  el.textContent = "";
  for (const ln of lines) {
    const l = document.createElement("span");
    l.className = "film-line";
    l.style.display = "inline-block";
    l.style.whiteSpace = "nowrap";             // a measured line must never wrap again (it would show two rows in one mask)
    l.textContent = ln.words.map(w => w.textContent).join(" ");
    const box = mask ? wrap(l, "film-line") : l;
    box.style.display = "block";
    el.appendChild(box);
    out.push(l);
  }
  return out;
}

// A seeded random number source (the same film gives the same numbers every time): const r = rand(7); r() -> 0..1
export function rand(seed = 1) {
  let a = (seed * 2654435761) >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// A colour a canvas can use: "var(--accent)" read off the stage, anything else as it is.
export function cssColour(c) {
  c = String(c).trim();
  if (!c.startsWith("var(")) return c;
  return getComputedStyle(document.querySelector(".film-stage") || document.body).getPropertyValue(c.slice(4, -1).split(",")[0].trim()).trim() || "#888";
}

// A number 0..1 from integers, the same every time (for per-frame noise: hash(i, frame, seed)).
export function hash(a = 0, b = 0, c = 0) {
  let h = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) + Math.imul(c | 0, 1442695041)) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

// How far to push text down so a mask hides all of it: its font size times 1.3 (line height plus descenders).
export const below = el => parseFloat(getComputedStyle(el).fontSize) * 1.3;

// Seconds a viewer needs to read `words` words once: what the checker holds text to (about 3 words a second).
export const readTime = words => +(0.6 + words * 0.3).toFixed(2);

const PLACE = {
  center: ["center", "center"], left: ["center", "flex-start"], right: ["center", "flex-end"],
  top: ["flex-start", "center"], bottom: ["flex-end", "center"],
  "top-left": ["flex-start", "flex-start"], "top-right": ["flex-start", "flex-end"],
  "bottom-left": ["flex-end", "flex-start"], "bottom-right": ["flex-end", "flex-end"],
};

// Inject a piece's stylesheet once.
const _css = new Set();
export function css(id, text) {
  if (_css.has(id)) return;
  _css.add(id);
  const s = document.createElement("style");
  s.textContent = text;
  document.head.appendChild(s);
}

// Wait for the font stylesheets, then load every face they declare (every weight). A weight is otherwise only
// fetched when text first uses it: text measured before then (a piece's widths and line breaks) is measured in a
// fallback font, and frames rendered before then show it.
async function loadAllFonts() {
  await Promise.all([...document.querySelectorAll('link[rel="stylesheet"]')].map(l => l.sheet ? null
    : new Promise(r => { l.addEventListener("load", r, { once: true }); l.addEventListener("error", r, { once: true }); setTimeout(r, 15000); })));
  await Promise.all([...document.fonts].map(f => f.load().catch(() => {})));
  await document.fonts.ready;
}

let _schemes;
async function loadScheme(id) {
  _schemes ??= await (await fetch(new URL("../../schemes.json", import.meta.url))).json();
  const s = _schemes.find(x => x.id === id);
  if (!s) throw new Error(`no scheme "${id}" in library/schemes.json`);
  return s;
}

export class Film {
  // Film.create({ w, h, fps, duration, scheme, fonts, bg }): sets up the stage, loads the scheme's colours (as
  // --bg --surface --ink --muted --line --accent --on-accent) and the font pair (--font-display, --font-body), and
  // waits for the fonts. Then add elements, put tweens on film.tl, and call film.ready().
  static async create(o = {}) {
    const f = new Film(o);
    let pair = o.fonts;
    if (o.scheme) {
      const s = await loadScheme(o.scheme);
      for (const [k, v] of Object.entries(s.roles)) f.stage.style.setProperty("--" + k, v);
      pair ??= s.fonts;
    }
    if (o.bg) f.stage.style.setProperty("--bg", o.bg);
    if (pair !== false) {
      const { fonts } = await import("../../demo-kit/kit.js");
      fonts(pair || "studio");
    }
    await loadAllFonts();     // before anything is built: pieces measure text (widths, line breaks) as they build
    return f;
  }

  constructor({ w = 1920, h = 1080, fps = 30, duration, grade, sounds = [], shutter } = {}) {
    Object.assign(this, { w, h, fps, duration, grade });   // grade: a look the renderer puts on the video (library/grades/)
    this.sounds = [...sounds];                              // sound cues the renderer mixes in (library/sounds/, tools/sound.py)
    // shutter: motion blur, as a fraction of a frame the shutter is open (0.5, a film camera's 180 degrees, is the
    // renderer's default); false or 0 for none (a film of UI that must stay crisp). The renderer's --shutter wins.
    this.shutter = shutter;
    this.cuts = new Set();                                  // hard cuts the motion blur must not cross (film.cut)
    this.warnings = [];                                     // what a piece or a helper wants the check to say (film.warn)
    this.blurCuts = new Set();                              // the same, but left out of the beat sync (film.cut(t, { sync: false }))
    this.track = null;                                      // the music (film.music)
    this.warp = makeWarp();                                 // author time -> film time (the beat sync)
    this.render = new URLSearchParams(location.search).has("render");
    const css = document.createElement("style");
    css.textContent = `
      html,body{margin:0;background:#0b0b0b;overflow:hidden}
      .film-stage{position:relative;overflow:hidden;isolation:isolate;width:${w}px;height:${h}px;background:var(--bg,#111);color:var(--ink,#eee);
        font-family:var(--font-body,system-ui);transform-origin:0 0;--safe-x:${Math.round(w * .05)}px;--safe-y:${Math.round(h * .05)}px;
        --u:${h / 1080}px}
      .film-stage *{box-sizing:border-box}
      .film-bar{position:fixed;left:0;right:0;bottom:0;display:flex;gap:12px;align-items:center;padding:8px 14px;
        background:rgba(0,0,0,.72);color:#ddd;font:13px/1 system-ui;z-index:9}
      .film-bar input{flex:1}.film-bar button{background:#333;color:#eee;border:0;border-radius:4px;padding:6px 10px;cursor:pointer}`;
    document.head.appendChild(css);
    this.stage = document.createElement("div");
    this.stage.className = "film-stage";
    document.body.appendChild(this.stage);
    this.tl = new Timeline(this.stage);
    this.waits = [];
    this.pending = [];      // work a seek started and the frame must wait for (a 3D stage rebuilding: stage3d.js)
  }

  // Add elements from an HTML string (into the stage, or into `parent`); returns the first one.
  add(html, parent = this.stage) {
    const t = document.createElement("template");
    t.innerHTML = html.trim();
    const first = t.content.firstElementChild;
    for (const img of t.content.querySelectorAll("img")) this.waits.push(img.decode?.().catch(() => {}));
    parent.appendChild(t.content);
    return first;
  }

  split(el, by, o) { return split(el, by, o); }

  // A full-frame box to lay a scene or piece out in, inside the safe margins when `safe`. place: where its content
  // sits ("center", "left", "right", "top", "bottom", "top-left", "bottom-left", "bottom-right", "top-right").
  layer(place = "center", { safe = true, cls = "", parent = this.stage } = {}) {
    const [v, h] = PLACE[place] || PLACE.center;
    return this.add(`<div class="film-layer ${cls}" style="position:absolute;inset:0;display:flex;flex-direction:column;
      justify-content:${v};align-items:${h};text-align:${h === "center" ? "center" : h === "flex-end" ? "right" : "left"};
      padding:${safe ? "calc(var(--safe-y) * 1.6) calc(var(--safe-x) * 1.6)" : "0"}"></div>`, parent);
  }

  // Show an element only from `from` to `to` (seconds): a hard cut in and out. Leave `to` out to keep it.
  // Shown means the element's own opacity (a 0.6 scrim stays 0.6), not 1.
  show(el, from, to) {
    const own = el.isConnected ? (parseFloat(getComputedStyle(el).opacity) || 1) : 1;
    this.tl.set(el, { opacity: from > 0 ? 0 : own }, { at: 0 });
    if (from > 0) this.tl.set(el, { opacity: own }, { at: from });
    if (to != null) this.tl.set(el, { opacity: 0 }, { at: to });
  }

  // A sound effect from library/sounds/ on a moment: `at` is when the moment happens (the move's fastest point, the
  // landing, the reveal), not when the sound starts; the renderer lines up the sound's sync point with it.
  // o: { gain_db, rate, free }. Find sounds with `python tools/sound.py find "what happens"`. With music, the beat
  // sync moves the moment onto a beat; free: true leaves it out of that (an ambience, a sound under a long move).
  sound(id, at, o = {}) { this.sounds.push({ sound: id, at: +(+at).toFixed(3), ...o }); return this; }

  // A hard cut at a moment: the motion blur keeps each frame's samples on its own side of it. Every tl.set and
  // film.show is one already; call this for a cut drawn by your own code (a tl.fn canvas that switches scenes).
  // { sync: false }: a cut only for the motion blur (a fast swap of letters or frames), not a moment for the beat sync.
  // A note for the film's check (render_motion --check lists it under "piece"): something that will look or sound
  // wrong though nothing failed, e.g. a cut "on a snare" with no snare near it. at: the film time it is about.
  warn(text, at = null) {
    this.warnings.push({ text: String(text), at: at == null ? null : +at });
    console.warn(`film: ${text}`);
    return this;
  }
  cut(at, o = {}) { (o.sync === false ? this.blurCuts : this.cuts).add(+(+at).toFixed(6)); return this; }

  // A music bed under the whole film: a track from library/music/ by id (list them: python tools/music.py list), or
  // a file beside the film ("song.mp3", with song.grid.json beside it from `python tools/beats.py song.mp3`).
  // o: { at: when it starts (s, default 0), from: where in the track (s), drop: the film time its drop should land on
  // (sets at/from so it does; or section: "lift", on: 9 for a section's start), gain_db, fade_out (s, default 1.5), duck (dip under the sound effects, default true),
  // sync (move cuts and hits onto the beat, default true), stretch / shrink (how much slower / faster a stretch of the
  // film may play to get there: 0.12 / 0.08) }. Await it before film.beat / film.bar.
  async music(track, o = {}) {
    // a library track by id; or a file: "song.mp3" beside the film (the renderer serves the film's folder as /film/),
    // or a path from the library root ("/music/calm-84/track.ogg")
    const own = track.includes(".");
    const file = !own ? `/music/${track}/track.ogg` : track.startsWith("/") ? track : `/film/${track}`;
    const href = !own ? new URL(`../../music/${track}/track.ogg`, import.meta.url).href : new URL(track, location.href).href;
    const gridUrl = !own ? new URL(`../../music/${track}/grid.json`, import.meta.url)
      : new URL(track.replace(/\.[^./]+$/, "") + ".grid.json", location.href);
    const res = await fetch(gridUrl);
    if (!res.ok) throw new Error(`no beat grid at ${gridUrl.pathname}` + (own ? " (make one: python tools/beats.py <the track>)" : ""));
    const g = await res.json();
    let at = o.at ?? 0, from = o.from ?? 0, pin = null;
    const drop = g.drops?.[0]?.at;
    // a moment of the track on a film time: its drop ({ drop: 12 }), or where a section starts ({ section: "lift", on: 9 })
    let mark = null;
    if (o.drop != null) {
      if (drop == null) throw new Error(`${track} has no drop to line up (its grid lists none): use { section, on } or { at, from }`);
      mark = [drop, +o.drop];
    } else if (o.section != null) {
      const sec = (g.sections || []).find(s => s.label === o.section);
      if (!sec) throw new Error(`${track} has no "${o.section}" section (it has ${(g.sections || []).map(s => s.label).join(", ")})`);
      mark = [sec.start, +(o.on ?? 0)];
    }
    if (mark) {
      // start the track late, or start partway into it
      at = mark[1] - (mark[0] - from);
      if (at < 0) { from += -at; at = 0; }
      pin = mark[1];
    }
    this.track = {
      track, file, href, at: +at.toFixed(4), from: +from.toFixed(4), gain_db: o.gain_db ?? 0, fade_out: o.fade_out ?? 1.5,
      fade_in: from > 0 ? o.fade_in ?? 0.4 : o.fade_in ?? 0, duck: o.duck ?? true, sync: o.sync ?? true,
      stretch: o.stretch ?? 0.12, shrink: o.shrink ?? 0.08, length: g.duration ?? null,
      dropAt: drop != null ? +(at - from + drop).toFixed(4) : null, pin,
    };
    this.grid = placeGrid(g, at - from);
    return this.grid;
  }

  // The time of beat n of the music (0 is the first downbeat; fractions for off-beats), and of bar n (1-based, as
  // a musician counts) at a beat within it: film.bar(9) is the downbeat of bar 9, film.bar(9, 2) its third beat.
  beat(n) { return this._grid().beat(n); }
  bar(n, beat = 0) { return this._grid().bar(n, beat); }
  // The beat (or half / quarter beat, division 2 / 4) nearest a time.
  onBeat(t, division = 1) { return this._grid().nearest(t, division); }
  // The music's hits in film time, [{ at, kind, strength }]: kind "kick" (put an impact or a slam on it), "snare"
  // (a swap, a flash cut, a change of layout), "hat" (how busy small movements may be), "tom", "drop", "end".
  // o: { kind (one or a list), from, to (film s), min (strength 0..1), every (s: no two closer than this, the
  // strongest kept) }. A library bed lists every drum it plays; a client's track, what tools/beats.py heard.
  hits(o = {}) {
    const kinds = o.kind == null ? null : [].concat(o.kind);
    let hs = this._grid().hits.filter(h => (!kinds || kinds.includes(h.kind)) && h.at >= (o.from ?? 0)
      && h.at <= (o.to ?? Infinity) && (h.strength ?? 1) >= (o.min ?? 0));
    if (o.every) {
      const keep = [];
      for (const h of [...hs].sort((a, b) => (b.strength ?? 1) - (a.strength ?? 1)))
        if (keep.every(k => Math.abs(k.at - h.at) >= o.every)) keep.push(h);
      hs = keep;
    }
    if (!hs.length && kinds && (o.from != null || o.to != null) && !o.quiet) {
      const any = this._grid().hits.filter(h => kinds.includes(h.kind));
      this.warn(`hits: no ${kinds.join("/")} between ${(+(o.from ?? 0)).toFixed(2)} and ${o.to == null ? "the end" : (+o.to).toFixed(2) + " s"}`
        + (any.length ? ` (the music's ${kinds.join("/")} hits run ${any[0].at.toFixed(2)}-${any[any.length - 1].at.toFixed(2)} s)` : ` (the music has none)`)
        + `: a move put "on" one there is on nothing. film.hitNear(t, { kind }) snaps to the nearest hit and says what it used`, o.from);
    }
    return hs.sort((a, b) => a.at - b.at);
  }
  // The hit to put a move on near time t: the nearest of `kind` within `within` s; if there is none, the nearest
  // hit of any kind, then the nearest beat, and the film's check says which it used (a cut "on the snare" that
  // isn't on one is worse than one honestly on the beat). Returns { at, kind, exact } (kind "beat" for a beat).
  hitNear(t, o = {}) {
    const kinds = o.kind == null ? null : [].concat(o.kind), within = o.within ?? 0.3;
    const near = list => list.reduce((b, h) => (!b || Math.abs(h.at - t) < Math.abs(b.at - t) ? h : b), null);
    const all = this._grid().hits.filter(h => h.kind !== "end");
    const mine = near(all.filter(h => !kinds || kinds.includes(h.kind)));
    if (mine && Math.abs(mine.at - t) <= within) return { at: mine.at, kind: mine.kind, exact: true };
    const want = kinds ? kinds.join("/") : "hit";
    const other = near(all);
    if (other && Math.abs(other.at - t) <= within) {
      this.warn(`hits: no ${want} within ${within} s of ${(+t).toFixed(2)} s: used the ${other.kind} at ${other.at.toFixed(2)} s`, t);
      return { at: other.at, kind: other.kind, exact: false };
    }
    const b = this.onBeat(t);
    this.warn(`hits: no ${want} or other drum within ${within} s of ${(+t).toFixed(2)} s: used the beat at ${b.toFixed(2)} s`
      + (mine ? ` (the nearest ${want} is at ${mine.at.toFixed(2)} s)` : ""), t);
    return { at: b, kind: "beat", exact: false };
  }
  _grid() { if (!this.grid) throw new Error("film.beat / film.bar need the music first: await film.music(...)"); return this.grid; }

  seek(t) { this.tl.seek(this.warp.inv(t)); }

  // The beat sync: the warp that puts this film's cuts and sound hits on the music's beats (see beat.js).
  _sync(duration) {
    const m = this.track;
    if (!m?.sync) return;
    const near = (a, b) => Math.abs(a - b) < 0.005;
    const anchors = [
      ...[...this.cuts, ...this.tl.instants].map(t => ({ t, weight: 1.5 })),
      // a sound counts for less the quieter it is: a -12 dB tick hardly matters, a hit at full level does
      ...this.sounds.filter(s => !s.free).map(s => ({ t: s.at, weight: 0.8 * 10 ** (Math.min(0, s.gain_db ?? 0) / 20) })),
    ].filter(a => a.t > 0 && a.t < duration);
    // a moment already on a beat (put there with film.beat) stays exactly where it is, and so does the drop (or the
    // section start the track was placed by)
    for (const a of anchors) if (near(a.t, this.grid.nearest(a.t, 2))) a.pin = a.t;
    if (m.pin != null && m.pin > 0 && m.pin < duration) anchors.push({ t: m.pin, weight: 2, pin: m.pin });
    const { knots, report } = solveSync(anchors, this.grid, { stretch: m.stretch, shrink: m.shrink, end: duration });
    this.warp = makeWarp(knots);
    this.syncReport = report;
  }

  // Call once everything is on the timeline. Hands the film to the renderer, or starts the preview player.
  async ready() {
    await Promise.all(this.waits);
    // Every font face the page declared, every weight: a weight is otherwise fetched the first time some text uses
    // it, and the frames rendered before it arrives show a fallback font.
    await loadAllFonts();     // again: a film may have added fonts of its own
    const failed = [...document.fonts].filter(f => f.status !== "loaded").map(f => `${f.family} ${f.weight}`);
    if (failed.length) console.error(`fonts that did not load (the video would use a fallback): ${failed.join(", ")}`);
    const authored = this.duration ?? +(this.tl.end + 1.5).toFixed(3);
    this._sync(authored);
    const w = this.warp, fwd = t => +w.fwd(t).toFixed(4);
    const duration = fwd(authored);
    this.duration = duration;
    this.seek(0);
    const m = this.track, g = this.grid;
    window.__motion = {
      w: this.w, h: this.h, fps: this.fps, duration, lastMove: fwd(this.tl.end), poster: this.poster == null ? null : fwd(this.poster), grade: this.grade || null,
      sounds: this.sounds.map(s => ({ ...s, at: fwd(s.at) })), shutter: this.shutter ?? null,
      warnings: this.warnings.map(x => ({ text: x.text, at: x.at == null ? null : fwd(x.at) })),
      cuts: [...new Set([...this.cuts, ...this.blurCuts, ...this.tl.instants].map(fwd))].filter(c => c > 0 && c < duration).sort((a, b) => a - b),
      beatCuts: [...new Set([...this.cuts, ...this.tl.instants].map(fwd))].filter(c => c > 0 && c < duration).sort((a, b) => a - b),
      music: m && {
        track: m.track, file: m.file, at: m.at, from: m.from, gain_db: m.gain_db, fade_out: m.fade_out,
        fade_in: m.fade_in, duck: m.duck, bpm: g.bpm, beats_per_bar: g.bpb, first_downbeat: +g.b0.toFixed(4),
        drop: m.dropAt, length: m.length, warp: w.knots.slice(1), sync: this.syncReport || null,
      },
      seek: async t => {
        this.seek(t);
        while (this.pending.length) { await Promise.all(this.pending.splice(0)); this.seek(t); }
        await new Promise(r => requestAnimationFrame(() => r()));
      },
    };
    window.__motionReady = true;
    if (!this.render) this._player();
  }

  _player() {
    const bar = document.createElement("div");
    bar.className = "film-bar";
    bar.innerHTML = `<button>❚❚</button><input type="range" min="0" max="${this.duration}" step="${1 / this.fps}" value="0"><span>0.00 s</span>`;
    document.body.appendChild(bar);
    const [btn, range, label] = bar.children;
    const fit = () => {
      const k = Math.min(innerWidth / this.w, (innerHeight - 40) / this.h);
      this.stage.style.transform = `scale(${k})`;
      this.stage.style.margin = `0 ${Math.max(0, (innerWidth - this.w * k) / 2)}px`;
    };
    fit(); addEventListener("resize", fit);
    let playing = true, t = 0, last = performance.now();
    const show = () => { this.seek(t); if (this.pending.length) Promise.all(this.pending.splice(0)).then(() => this.seek(t)); range.value = t; label.textContent = `${t.toFixed(2)} / ${this.duration} s`; };
    const toggle = () => { playing = !playing; btn.textContent = playing ? "❚❚" : "▶"; last = performance.now(); };
    // the music plays along (the sound effects are only in the render); a browser lets it start after a click or a key
    const m = this.track, audio = m && new Audio(m.href);
    let asking = false, blocked = false;
    for (const ev of ["pointerdown", "keydown"]) addEventListener(ev, () => { blocked = false; }, true);
    const follow = () => {
      if (!audio) return;
      const want = t - m.at + m.from;
      if (!playing || want < 0 || (m.length && want > m.length)) { if (!audio.paused) audio.pause(); return; }
      if (Math.abs(audio.currentTime - want) > 0.12) audio.currentTime = want;
      if (audio.paused && !asking && !blocked) {
        asking = true;
        audio.play().catch(() => { blocked = true; }).finally(() => { asking = false; });
      }
    };
    btn.onclick = toggle;
    range.oninput = () => { t = +range.value; if (playing) toggle(); show(); };
    addEventListener("keydown", e => {
      if (e.code === "Space") { e.preventDefault(); toggle(); }
      if (e.code === "ArrowRight" || e.code === "ArrowLeft") {
        if (playing) toggle();
        t = Math.min(this.duration, Math.max(0, t + (e.code === "ArrowRight" ? 1 : -1) * (e.shiftKey ? 1 : 1 / this.fps)));
        show();
      }
    });
    const q = new URLSearchParams(location.search);
    if (q.has("t")) { t = +q.get("t"); toggle(); show(); }
    const loop = now => {
      if (playing) { t += (now - last) / 1000; if (t > this.duration) t = 0; show(); }
      follow();
      last = now;
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }
}
