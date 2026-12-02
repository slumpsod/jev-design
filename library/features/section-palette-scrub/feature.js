// library/features/section-palette-scrub/feature.js
// One ground that recolours itself per section. The palettes form a chain; each [data-palette-boundary] advances the
// page one link as it crosses a band of the window, scrubbed by the scrollbar, with an optional filter colour passed
// through on the way. Drives the contour field, the page's CSS variables, or both.
// Our own wiring of the idea read in library/sources/sites/landonorris.yaml (study only). No library.
import { reducedMotion } from "../../demo-kit/kit.js";

export const defaults = {
  palettes: [],                      // ordered [{ name, ground, line, outline, ink, ...any other role }]
  boundaries: "[data-palette-boundary]", // the elements whose top edge hands over to the next palette
  "start-at": 72, "end-at": 28,      // percent of the window height where a handoff starts and finishes
  "scrub-bool": true,                // false: the handoff plays by itself once the boundary passes the middle of the band
  "scrub-lag": 0.35,                 // seconds the colour trails the scrollbar
  "tween-duration": 0.8, "tween-easing": "power1.inOut", // | linear | power2.out | expo.out
  "filter-colour": "#8a9a5b", "filter-mix": 0.5, "desaturate-amount": 0.35, // what it passes through mid-handoff
  "blend-mode": "hard-light",        // | normal | overlay | screen
  "drive-dom-css": true,             // writes every role to --<role> on the root element
  "contrast-guard": true, "guard-ratio": 4.5, // ink is replaced while it cannot be read on the ground
  "hard-cut": false,
  "reverse-on-up-scroll": true,
  "section-labels": [],
  scope: "both",                     // | shader-uniforms | css-vars
};
const EASE = { linear: t => t, "power1.inOut": t => t < .5 ? 2 * t * t : 1 - 2 * (1 - t) ** 2, "power2.out": t => 1 - (1 - t) ** 3, "expo.out": t => t >= 1 ? 1 : 1 - 2 ** (-10 * t) };
const rgb = h => { const n = parseInt(String(h).replace("#", ""), 16); return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; };
const hex = c => "#" + c.map(v => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, "0")).join("");
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const lin = v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4, lum = c => .2126 * lin(c[0]) + .7152 * lin(c[1]) + .0722 * lin(c[2]);
const ratio = (a, b) => { const x = lum(a) + .05, y = lum(b) + .05; return x > y ? x / y : y / x; };
const MODES = { normal: (a, b) => b, screen: (a, b) => 1 - (1 - a) * (1 - b), overlay: (a, b) => a < .5 ? 2 * a * b : 1 - 2 * (1 - a) * (1 - b), "hard-light": (a, b) => b < .5 ? 2 * a * b : 1 - 2 * (1 - a) * (1 - b) };

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs }, host = root?.nodeType === 1 ? root : document.body, html = document.documentElement;
  const DEF = [{ ground: "#f4f4ed", line: "#c9c9b6", outline: "#cbcbb9", ink: "#111112" }, { ground: "#282c20", line: "#363b25", outline: "#474d38", ink: "#f4f4ed" }];
  const pals = () => k.palettes.length ? k.palettes : DEF, marks = () => [...host.querySelectorAll(k.boundaries)];
  let pos = 0, goal = 0, raf = 0, last = 0, forced = null, tw = null, shown = -1, dead = false; const written = new Set();
  const handle = {
    current: {}, p: 0, index: 0,
    goTo(n) { const i = typeof n === "number" ? n : k["section-labels"].indexOf(n); forced = i < 0 ? null : Math.min(i, pals().length - 1); wake(); },
    release() { forced = null; wake(); },
    update(next = {}) { Object.assign(k, next); shown = -1; wake(); },
    destroy() { dead = true; cancelAnimationFrame(raf); removeEventListener("scroll", wake); removeEventListener("resize", wake); written.forEach(r => html.style.removeProperty("--" + r)); },
  };
  function target() {
    if (forced != null) return forced;
    const vh = innerHeight, a = k["start-at"] / 100 * vh, b = Math.min(k["end-at"] / 100 * vh, a - 1), atEnd = scrollY + vh >= html.scrollHeight - 2;
    return Math.min(pals().length - 1, marks().reduce((s, m) => { const t = m.getBoundingClientRect().top; let p = Math.max(0, Math.min(1, (a - t) / (a - b))); if (atEnd && t < vh) p = 1; if (!k["scrub-bool"] || k["hard-cut"] || reducedMotion) p = p >= .5 ? 1 : 0; return s + p; }, 0));
  }
  function paint() {
    const P = pals(), i = Math.max(0, Math.min(P.length - 1, Math.floor(pos))), raw = pos - i, a = P[i], b = P[Math.min(i + 1, P.length - 1)], t = k["scrub-bool"] && !tw ? (EASE[k["tween-easing"]] || EASE.linear)(raw) : raw, e = Math.sin(Math.max(0, Math.min(1, raw)) * Math.PI), f = rgb(k["filter-colour"]), out = {};
    for (const role of Object.keys(a)) {
      if (!/^#[0-9a-f]{6}$/i.test(a[role])) continue; let c = mix(rgb(a[role]), rgb(b[role] || a[role]), t);
      if (role !== "ink" && e > .001) { const m = MODES[k["blend-mode"]] || MODES.normal; c = mix(c, c.map((v, j) => m(v, f[j])), k["filter-mix"] * e); const l = lum(c) ** (1 / 2.2); c = mix(c, [l, l, l], k["desaturate-amount"] * e); }
      out[role] = c;
    }
    if (k["contrast-guard"] && out.ink && out.ground && ratio(out.ink, out.ground) < k["guard-ratio"]) { const dark = mix(rgb("#101012"), out.ground, .04), light = mix([1, 1, 1], out.ground, .04); out.ink = ratio(dark, out.ground) > ratio(light, out.ground) ? dark : light; }
    for (const r in out) out[r] = hex(out[r]);
    if (k.scope !== "css-vars") for (const fl of window.topographicContourFields || []) fl.setPalette({ ground: out.ground, line: out.line, outline: out.outline });
    if (k["drive-dom-css"] && k.scope !== "shader-uniforms") for (const r in out) { html.style.setProperty("--" + r, out[r]); written.add(r); }
    else { written.forEach(r => html.style.removeProperty("--" + r)); written.clear(); }
    const n = Math.min(P.length - 1, Math.round(pos)); if (n !== handle.index || shown < 0) { html.dataset.palette = P[n].name || n; document.dispatchEvent(new CustomEvent("palette:change", { detail: { index: n, name: P[n].name } })); }
    handle.current = out; handle.p = raw; handle.index = n; shown = pos;
  }
  function frame(now) {
    raf = 0; if (dead) return; const dt = Math.min(.05, (now - last) / 1000 || .016); last = now;
    let g = target(); if (!k["reverse-on-up-scroll"]) g = Math.max(g, goal);
    if (k["hard-cut"] || reducedMotion) { tw = null; pos = g; }
    else if (k["scrub-bool"] && forced == null) { tw = null; const q = k["scrub-lag"] > 0 ? 1 - Math.exp(-dt / k["scrub-lag"] * 2.5) : 1; pos += (g - pos) * q; if (Math.abs(g - pos) < .0006) pos = g; }
    else { if (!tw || tw.to !== g) tw = { from: pos, to: g, t: 0 }; tw.t = Math.min(1, tw.t + dt / Math.max(.01, k["tween-duration"])); pos = tw.from + (tw.to - tw.from) * (EASE[k["tween-easing"]] || EASE.linear)(tw.t); if (tw.t >= 1) { pos = tw.to; tw = null; } }
    goal = g; if (pos !== shown) paint();
    if (pos !== g) wake();
  }
  function wake() { if (!raf && !dead) { raf = requestAnimationFrame(frame); } }
  addEventListener("scroll", wake, { passive: true }); addEventListener("resize", wake);
  pos = goal = target(); paint();
  return handle;
}
