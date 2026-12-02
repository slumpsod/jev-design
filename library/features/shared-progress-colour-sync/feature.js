// library/features/shared-progress-colour-sync/feature.js
//
// One number, several consumers: the same ratio that moves a scene also drives a shader's colour uniform, the page's
// CSS custom properties and the ink of named elements, all in the same frame, so HTML and canvas cross together and
// going back unmixes the page along the same path. Colours travel through OKLab, so the middle of the way stays clean,
// and the ink is never allowed below a contrast floor against the ground it is on.
// No library. Our own build of the technique described in library/sources/sites/newmix.yaml (study only).
//
// api: set(0..1) (owner "manual"), value(), onWrite(fn({ p, bg, ink, line })) for a canvas, destroy()
// window.jevSync = the api, for a scene in another module.
import { reducedMotion } from "../../demo-kit/kit.js";

export const defaults = {
  "progress-owner": "chapter-tween",    // chapter-tween (window.jevChapters) | scroll (a scroller's whole travel) | element (scroll-source passing through the window) | manual (api.set)
  "scroll-source": null,                // selector of the scroller, or of the element that passes through; null = the page
  consumers: ["shader-uniform", "css-vars", "dom-colour"],
  "shader-setter": null,                // fn(p, colours) for your own material; null looks for window.jevCloud.api.setColourMix
  "css-var-names": ["--bg", "--ink", "--line"],
  "dom-targets": null,                  // selector of elements whose colour is written directly
  "colour-from": ["#000000", "#ffffff"],// [ground, ink]
  "colour-to": ["#f5f5f5", "#1a1a1a"],
  "stops": null,                        // more than two: [[ground, ink], ...] evenly spread, or [[ground, ink, at 0..1], ...]
  "interpolation-space": "perceptual",  // perceptual (OKLab) | linear | srgb
  "easing": "none",                     // none | smooth | hold (rests on each stop, then crosses quickly)
  "mid-cross-guard": "hold-contrast",   // hold-contrast (ink is pushed to the floor) | none
  "contrast-floor": 4.5,                // ratio the ink keeps against the ground the whole way
  "line-strength": 0.38,                // how far hairlines sit from the ground toward the ink
  "follow": 0,                          // seconds the colour trails the number
  "snap-ends": 0.02,
  "also-drive": "colour-plus-geometry", // colour-plus-geometry: --sync-p (0..1) and --sync-y are published too | colour-only
  "section-scope": "handoff",           // handoff | whole-page (chapters spread the stops over every chapter)
  "at-chapter": 1,                      // which chapter owns the second colour
  "reduced-motion-mode": "instant-cut", // instant-cut (no in-between colours) | follow-progress
};

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
let probe = null;
const parse = c => { probe ||= document.createElement("canvas").getContext("2d", { willReadFrequently: true }); probe.clearRect(0, 0, 1, 1); probe.fillStyle = "#000"; probe.fillStyle = c; probe.fillRect(0, 0, 1, 1); return [...probe.getImageData(0, 0, 1, 1).data.slice(0, 3)].map(v => v / 255); };
const s2l = v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4, l2s = v => v <= .0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - .055;
const toLab = c => { const [r, g, b] = c.map(s2l), l = Math.cbrt(.4122214708 * r + .5363325363 * g + .0514459929 * b), m = Math.cbrt(.2119034982 * r + .6806995451 * g + .1073969566 * b), s = Math.cbrt(.0883024619 * r + .2817188376 * g + .6299787005 * b); return [.2104542553 * l + .793617785 * m - .0040720468 * s, 1.9779984951 * l - 2.428592205 * m + .4505937099 * s, .0259040371 * l + .7827717662 * m - .808675766 * s]; };
const fromLab = ([L, a, b]) => { const l = (L + .3963377774 * a + .2158037573 * b) ** 3, m = (L - .1055613458 * a - .0638541728 * b) ** 3, s = (L - .0894841775 * a - 1.291485548 * b) ** 3; return [4.0767416621 * l - 3.3077115913 * m + .2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - .3413193965 * s, -.0041960863 * l - .7034186147 * m + 1.707614701 * s].map(v => l2s(clamp(v, 0, 1))); };
const lerp = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
export const mixColour = (a, b, t, space = "perceptual") => space === "srgb" ? lerp(a, b, t) : space === "linear" ? lerp(a.map(s2l), b.map(s2l), t).map(l2s) : fromLab(lerp(toLab(a), toLab(b), t));
const lum = c => { const [r, g, b] = c.map(s2l); return .2126 * r + .7152 * g + .0722 * b; };
export const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
const css = c => `rgb(${c.map(v => Math.round(clamp(v, 0, 1) * 255)).join(" ")})`;

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs }, host = root && root.nodeType === 1 ? root : document.body, hooks = new Set();
  let raf = 0, shown = -1, manual = 0, els = [], stops = [], last = 0, dirty = true;
  function read() {                                  // resolve the colours and targets once per change, not per frame
    const src = k.stops?.length ? k.stops : [k["colour-from"], k["colour-to"]]; stops = src.map((s, i) => ({ bg: parse(s[0]), ink: parse(s[1]), at: s[2] ?? i / Math.max(1, src.length - 1) })).sort((a, b) => a.at - b.at);
    els = k["dom-targets"] ? [...document.querySelectorAll(k["dom-targets"])] : []; dirty = true;
  }
  const guard = (ink, bg) => { // the ink slides toward whichever pole it already leans to, just far enough
    if (k["mid-cross-guard"] === "none" || contrast(ink, bg) >= k["contrast-floor"]) return ink; const white = [1, 1, 1], black = [0, 0, 0], own = lum(ink) >= lum(bg) ? white : black, pole = contrast(own, bg) >= k["contrast-floor"] ? own : contrast(white, bg) > contrast(black, bg) ? white : black; let a = 0, b = 1; for (let i = 0; i < 9; i++) { const m = (a + b) / 2; contrast(lerp(ink, pole, m), bg) >= k["contrast-floor"] ? b = m : a = m; } return lerp(ink, pole, b);
  };
  function at(p) {
    let i = 0; while (i < stops.length - 2 && p > stops[i + 1].at) i++; const A = stops[i], B = stops[Math.min(i + 1, stops.length - 1)]; let t = B.at > A.at ? clamp((p - A.at) / (B.at - A.at), 0, 1) : 0;
    if (k.easing === "smooth") t = t * t * (3 - 2 * t); else if (k.easing === "hold") { t = clamp((t - .32) / .36, 0, 1); t = t * t * (3 - 2 * t); } if (reducedMotion && k["reduced-motion-mode"] === "instant-cut") t = t < .5 ? 0 : 1;
    const sp = k["interpolation-space"], bg = mixColour(A.bg, B.bg, t, sp), ink = guard(mixColour(A.ink, B.ink, t, sp), bg); return { p, bg, ink, line: mixColour(bg, ink, k["line-strength"], sp) };
  }
  function write(p) {
    if (p === shown && !dirty) return; shown = p; dirty = false; const c = at(p), [nBg, nInk, nLine] = k["css-var-names"];
    if (k.consumers.includes("css-vars")) { host.style.setProperty(nBg, css(c.bg)); host.style.setProperty(nInk, css(c.ink)); host.style.setProperty(nLine, css(c.line)); }
    if (k["also-drive"] === "colour-plus-geometry") { host.style.setProperty("--sync-p", p.toFixed(4)); host.style.setProperty("--sync-y", (p * 100 - 100).toFixed(1) + "px"); }
    if (k.consumers.includes("dom-colour")) els.forEach(el => { el.style.color = css(c.ink); });
    if (k.consumers.includes("shader-uniform")) k["shader-setter"] ? k["shader-setter"](p, c) : window.jevCloud?.api?.setColourMix?.(p);
    const out = { p, bg: css(c.bg), ink: css(c.ink), line: css(c.line) }; hooks.forEach(f => f(out));
  }
  function source() {
    if (k["progress-owner"] === "manual") return manual;
    if (k["progress-owner"] === "scroll" || k["progress-owner"] === "element") { const el = k["scroll-source"] ? document.querySelector(k["scroll-source"]) : null; if (k["progress-owner"] === "element" && el) { const r = el.getBoundingClientRect(); return clamp((innerHeight - r.top) / (r.height + innerHeight), 0, 1); } const s = el || document.scrollingElement; return s.scrollHeight > s.clientHeight ? clamp(s.scrollTop / (s.scrollHeight - s.clientHeight), 0, 1) : 0; }
    const j = window.jevChapters; if (!j) return 0; if (k["section-scope"] === "whole-page") return clamp((j.from + (j.to - j.from) * j.progress) / Math.max(1, j.count - 1), 0, 1);
    const a = k["at-chapter"], side = i => i >= a ? 1 : 0; return side(j.from) + (side(j.to) - side(j.from)) * j.progress;
  }
  const snap = p => k["snap-ends"] > 0 && p < k["snap-ends"] ? 0 : k["snap-ends"] > 0 && p > 1 - k["snap-ends"] ? 1 : p;
  function tick(now) { raf = requestAnimationFrame(tick); const dt = Math.min(.05, (now - last) / 1000 || 0); last = now; const want = snap(source()); let p = want; if (k.follow > 0 && shown >= 0 && !reducedMotion) { p = shown + (want - shown) * (1 - Math.exp(-dt * 3 / k.follow)); if (Math.abs(p - want) < .0005) p = want; } write(p); }
  read(); write(snap(source())); raf = requestAnimationFrame(tick);
  const api = { state: "ready", value: () => shown, set(p) { manual = clamp(p, 0, 1); }, onWrite(f) { hooks.add(f); dirty = true; return () => hooks.delete(f); }, update(n) { Object.assign(k, n); read(); }, destroy() { cancelAnimationFrame(raf); [...k["css-var-names"], "--sync-p", "--sync-y"].forEach(n => host.style.removeProperty(n)); els.forEach(el => el.style.removeProperty("color")); hooks.clear(); if (window.jevSync === api) window.jevSync = null; } };
  return window.jevSync = api;
}
