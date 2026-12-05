// library/features/glow-shadow-display-type/feature.js
//
// A display line that carries its bloom as stacked text-shadows: one all-caps shout on a variable face (width and weight
// axes parked high), three shadows of increasing blur and falling alpha behind crisp ink, and a narrower, lighter subhead
// of the same family under it. No filter, no background-clip: the halo follows each glyph's own paint.
// Ours after the study in library/sources/sites/motionsites-hero.yaml (study only: none of its code, copy or fonts).
// The face is Roboto Flex (OFL, Google Fonts); the page that mounts this loads it, or any face with wdth/wght axes.
// No library: plain DOM and CSS custom properties.

export const defaults = {
  "line": "NEON HOURS", "case": "uppercase", "size": "clamp(2.6rem, 9vw, 7rem)", "leading": 0.95, "tracking": -0.04,
  "weight-axis": 800, "width-axis": 151, "subhead-width-axis": 110, "oblique-axis": 0,
  "bloom-layers": 3,
  "bloom-inner-colour": "rgba(255,42,119,0.9)", "bloom-mid-colour": "rgba(255,42,119,0.55)", "bloom-outer-colour": "rgba(156,11,71,0.6)",
  "bloom-radii": "18px, 42px, 90px", "bloom-blur-cap": 90,
  "ink": "#f5f5f5", "contrast-floor": 4.5,
  "subhead": "Seven rooms, one long night, a lighting rig that never blinks.",
  "pulse": false, "pulse-time": 4, "underlay": "gradient-disc", "small-text-bloom": false,
  "fallback-face": "'Helvetica Neue', Arial, sans-serif",
  "hue-run": "trailing-run", "hue-run-colour": "#ffdbe8", "hue-run-edges": "hard", "run-contrast-floor": 4.5,
  "family": "'Roboto Flex', 'Helvetica Neue', Arial, sans-serif",
};

const lum = (r, g, b) => { const f = (v) => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }; return .2126 * f(r) + .7152 * f(g) + .0722 * f(b); };
const parse = (c) => { const m = String(c).match(/[\d.]+/g)?.map(Number) || [0, 0, 0]; if (String(c).startsWith("#")) { let h = c.slice(1); if (h.length === 3) h = [...h].map((x) => x + x).join(""); return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16), 1]; } return [m[0], m[1], m[2], m[3] ?? 1]; };
const ratio = (a, b) => { const A = lum(...a.slice(0, 3)), B = lum(...b.slice(0, 3)); return (Math.max(A, B) + .05) / (Math.min(A, B) + .05); };

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const host = root && root.nodeType === 1 ? root : document.body;
  const box = document.createElement("div"); box.className = "glow-shadow-display-type";
  const h = document.createElement("h1"); h.className = "glow-shadow-display-type__shout";
  const sub = document.createElement("p"); sub.className = "glow-shadow-display-type__sub";
  const disc = document.createElement("div"); disc.className = "glow-shadow-display-type__underlay"; disc.setAttribute("aria-hidden", "true");
  box.append(disc, h, sub); host.append(box);
  const st = document.createElement("style");
  st.textContent = `
.glow-shadow-display-type { position: relative; isolation: isolate; text-align: center; }
.glow-shadow-display-type__shout { margin: 0; position: relative; font-family: var(--gsdt-family); font-weight: 800; text-wrap: balance;
  color: var(--gsdt-ink); font-size: var(--gsdt-size); line-height: var(--gsdt-leading); letter-spacing: calc(var(--gsdt-tracking) * 1em);
  font-variation-settings: "wdth" var(--gsdt-wdth), "wght" var(--gsdt-wght), "slnt" var(--gsdt-slnt); text-shadow: var(--gsdt-shadow); }
.glow-shadow-display-type__shout .gsdt-run { color: var(--gsdt-run); }
.glow-shadow-display-type__sub { margin: .9em 0 0; position: relative; font-family: var(--gsdt-family); font-weight: 300; font-size: calc(var(--gsdt-size) * .26);
  line-height: 1.3; letter-spacing: 0; text-transform: none; color: color-mix(in srgb, var(--gsdt-ink) 78%, transparent);
  font-variation-settings: "wdth" var(--gsdt-swdth), "wght" 300, "slnt" var(--gsdt-slnt); text-shadow: none; }
.glow-shadow-display-type__underlay { position: absolute; z-index: -1; left: 50%; top: 46%; width: min(1100px, 130%); aspect-ratio: 1.6; translate: -50% -50%;
  border-radius: 50%; background: radial-gradient(closest-side, var(--gsdt-disc-a), var(--gsdt-disc-b) 55%, transparent 100%); filter: none; pointer-events: none; }
.glow-shadow-display-type[data-underlay="none"] .glow-shadow-display-type__underlay { display: none; }
.glow-shadow-display-type[data-pulse="true"] .glow-shadow-display-type__shout { animation: gsdt-pulse var(--gsdt-pulse-time) ease-in-out infinite; }
@property --gsdt-outer-a { syntax: "<number>"; inherits: true; initial-value: 1; }
@keyframes gsdt-pulse { 0%, 100% { --gsdt-outer-a: 1; } 50% { --gsdt-outer-a: .35; } }
@media (prefers-reduced-motion: reduce) { .glow-shadow-display-type[data-pulse="true"] .glow-shadow-display-type__shout { animation: none; } }
`;
  box.prepend(st);
  const api = { ok: true, el: box, shout: h, sub, contrast: 0, runContrast: 0, radii: [], update(next) { Object.assign(k, next); apply(); return api; }, destroy() { box.remove(); } };

  function apply() {
    const caps = k["case"] === "uppercase";
    const cap = k["bloom-blur-cap"];
    const phone = innerWidth < 0.6 * 1280 * 0.5 + 400 && innerWidth < 640;   // under ~60vw of a desktop: halve the radii
    let radii = String(k["bloom-radii"]).split(",").map((s) => parseFloat(s)).filter((n) => !isNaN(n));
    if (phone) radii = radii.map((r) => r / 2);
    radii = radii.map((r) => Math.min(r, cap));
    api.radii = radii;
    // a plain #rrggbb (a colour picker) takes the studied alphas, .9 / .55 / .6; an rgba() keeps its own
    const withA = (c, a) => { const p = parse(c); return String(c).trim().startsWith("#") && String(c).length <= 7 ? `rgba(${p[0]},${p[1]},${p[2]},${a})` : c; };
    const cols = [withA(k["bloom-inner-colour"], .9), withA(k["bloom-mid-colour"], .55), withA(k["bloom-outer-colour"], .6)];
    const n = Math.max(0, Math.min(6, Math.round(k["bloom-layers"])));
    const layers = [];
    for (let i = 0; i < n; i++) {
      const r = radii[i] ?? (radii[radii.length - 1] ?? 40) * (1 + .5 * (i - radii.length + 1));
      const c = cols[i] ?? cols[cols.length - 1];
      layers.push(i === 2 && k["pulse"] ? `0 0 ${Math.min(r, cap)}px color-mix(in srgb, ${c} calc(var(--gsdt-outer-a) * 100%), transparent)` : `0 0 ${Math.min(r, cap)}px ${c}`);
    }
    const S = box.style;
    S.setProperty("--gsdt-shadow", layers.length ? layers.join(", ") : "none");
    S.setProperty("--gsdt-family", k["family"]);
    S.setProperty("--gsdt-size", k["size"]); S.setProperty("--gsdt-leading", k["leading"]); S.setProperty("--gsdt-tracking", k["tracking"]);
    S.setProperty("--gsdt-wght", k["weight-axis"]); S.setProperty("--gsdt-wdth", k["width-axis"]); S.setProperty("--gsdt-swdth", k["subhead-width-axis"]);
    S.setProperty("--gsdt-slnt", -k["oblique-axis"]); S.setProperty("--gsdt-ink", k["ink"]); S.setProperty("--gsdt-run", k["hue-run-colour"]);
    S.setProperty("--gsdt-pulse-time", k["pulse-time"] + "s");
    const c0 = parse(cols[0]); S.setProperty("--gsdt-disc-a", `rgba(${c0[0]},${c0[1]},${c0[2]},.32)`);
    const c2 = parse(cols[2]); S.setProperty("--gsdt-disc-b", `rgba(${c2[0]},${c2[1]},${c2[2]},.28)`);
    box.dataset.underlay = k["underlay"]; box.dataset.pulse = String(!!k["pulse"]);
    box.style.textTransform = caps ? "uppercase" : "none";
    h.style.textTransform = caps ? "uppercase" : "none";
    // the shout, with a second hue run: the trailing word, one mid word, or every word. Hard edges: a span, never a gradient.
    const text = String(k["line"]); const words = text.split(" ");
    const hue = k["hue-run"];
    h.textContent = "";
    words.forEach((w, i) => {
      const isRun = (hue === "trailing-run" && i === words.length - 1 && words.length > 1) || (hue === "mid-word" && i === Math.floor(words.length / 2) && words.length > 2) || hue === "whole-word";
      let node;
      if (isRun && k["hue-run-edges"] === "soft") { node = document.createElement("span"); node.className = "gsdt-run"; node.style.cssText = "background:linear-gradient(90deg,var(--gsdt-ink),var(--gsdt-run));-webkit-background-clip:text;background-clip:text;color:transparent"; node.textContent = w; }
      else if (isRun) { node = document.createElement("span"); node.className = "gsdt-run"; node.textContent = w; }
      else node = document.createTextNode(w);
      h.append(node); if (i < words.length - 1) h.append(" ");
    });
    sub.textContent = k["subhead"];
    api.contrast = ratio(parse(k["ink"]), c0);
    api.runContrast = ratio(parse(k["hue-run-colour"]), [8, 4, 12]);
    h.dataset.contrast = api.contrast.toFixed(2);
    if (api.contrast < k["contrast-floor"] && k["ink"]) h.dataset.contrastWarn = "ink vs inner bloom below floor"; else delete h.dataset.contrastWarn;
  }
  apply();
  try { await document.fonts?.ready; } catch {}
  return api;
}
