// library/features/svg-speckle-dust-field/feature.js
// A dark ground dusted with fine specks from one static SVG - not a shader, not a noise tile, not feTurbulence. We
// draw the SVG once from a seed (circles of a small radius range plus short hand-like strokes), wider than the window,
// and lay it twice: a wide band anchored partly off-canvas and a square patch in a corner, both click-through and
// under the content. The alternate scheme is the same art inverted at a lower opacity (listens for "jev:scheme").
// Optional: a hand-drawn scrawl in the corner and a slow drift. No library; code ours (studied: fr-juicylads).

export const defaults = {
  seed: 7, "speck-count": 1000, "speck-radius-min": 0.2, "speck-radius-max": 0.9, "micro-path-count": 300,
  "speck-colour": "#ffffff", "band-width": 151, "band-anchor": "bottom-right", "band-offset-x": -606, // bottom-right | bottom-left | top-centre | full-bleed
  patch: true, "patch-size": 800, "patch-anchor": "bottom-left", "band-opacity": 0.5, "patch-opacity": 0.3,
  "invert-on-alternate-scheme": true, "alternate-opacity": 0.5, blend: "normal", "layer-order": "under-content", // under-content | above-content
  "hide-under": 0, "corner-mark": false, "corner-mark-size": 5, drift: false,
};
function rnd(a) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export function dustSVG(k) {
  const r = rnd(k.seed), W = 2500, H = 1080, c = [], p = [];
  for (let i = 0; i < k["speck-count"]; i++) { const rr = k["speck-radius-min"] + (k["speck-radius-max"] - k["speck-radius-min"]) * r() ** 2.2; c.push(`<circle cx="${(r() * W).toFixed(1)}" cy="${(r() * H).toFixed(1)}" r="${(rr * (r() < .04 ? 4 : 1)).toFixed(2)}"/>`); }
  for (let i = 0; i < k["micro-path-count"]; i++) { const x = r() * W, y = r() * H, a = r() * 6.28, l = 1 + r() * 3.5; p.push(`<path d="M${x.toFixed(1)} ${y.toFixed(1)}q${(Math.cos(a) * l).toFixed(1)} ${(Math.sin(a) * l * 1.6).toFixed(1)} ${(Math.cos(a + 1) * l * 1.8).toFixed(1)} ${(Math.sin(a + 1) * l).toFixed(1)}"/>`); }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice"><g fill="${k["speck-colour"]}">${c.join("")}</g><g fill="none" stroke="${k["speck-colour"]}" stroke-width=".7" stroke-linecap="round">${p.join("")}</g></svg>`;
}
const MARK = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 70" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M6 58c18-4 40-9 56-22 9-8 10-26 2-26-9 1-12 22-14 34-2 10-4 18-12 18-7 0-6-10 2-12 10-2 20 6 30 2 6-3 8-12 10-12 3 0 1 10 6 10 5 0 7-8 10-8 3 0 3 7 6 7 4 0 8-4 12-6"/><path d="M2 46c30 2 70-2 112-8"/></svg>`;

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs }, host = root?.nodeType === 1 ? root : document.body, css = document.createElement("style"), id = "dust" + Math.random().toString(36).slice(2, 6);
  document.head.append(css); if (host !== document.body && getComputedStyle(host).position === "static") host.style.position = "relative";
  const band = document.createElement("div"), patch = document.createElement("div"), mark = document.createElement("div");
  band.className = `${id} ${id}-band`; patch.className = `${id} ${id}-patch`; mark.className = `${id}-mark`;
  for (const e of [band, patch, mark]) { e.setAttribute("aria-hidden", "true"); host.prepend(e); }
  mark.innerHTML = MARK;
  let alt = false, url = "";
  function style() {
    url = "data:image/svg+xml;base64," + btoa(dustSVG(k));
    const z = k["layer-order"] === "above-content" ? 30 : 0, A = { "bottom-right": `bottom:0;right:${k["band-offset-x"]}px;width:${k["band-width"]}%`, "bottom-left": `bottom:0;left:${k["band-offset-x"]}px;width:${k["band-width"]}%`, "top-centre": `top:0;left:50%;translate:-50% 0;width:${k["band-width"]}%`, "full-bleed": "inset:0;width:auto" }[k["band-anchor"]];
    const P = { "bottom-left": "bottom:0;left:0", "bottom-right": "bottom:0;right:0", "top-left": "top:0;left:0", "top-right": "top:0;right:0" }[k["patch-anchor"]];
    const op = (o) => (alt && k["invert-on-alternate-scheme"] ? o * k["alternate-opacity"] : o);
    css.textContent = `.${id}{position:absolute;z-index:${z};pointer-events:none;background:url("${url}") center/cover no-repeat;mix-blend-mode:${k.blend};${alt && k["invert-on-alternate-scheme"] ? "filter:invert(1);" : ""}transition:opacity .3s}
.${id}-band{${A};aspect-ratio:2500/1080;opacity:${op(k["band-opacity"])}}.${id}-patch{${P};width:${k["patch-size"]}px;aspect-ratio:2500/1080;opacity:${op(k["patch-opacity"])};display:${k.patch ? "block" : "none"}}
.${id}-mark{position:absolute;z-index:${z + 1};left:4vw;bottom:2.5dvh;width:${k["corner-mark-size"]}vw;min-width:48px;color:var(--ink,${k["speck-colour"]});pointer-events:none;display:${k["corner-mark"] ? "block" : "none"}}.${id}-mark svg{display:block;width:100%}
${k.drift ? `@keyframes ${id}d{to{transform:translate(-40px,12px)}}.${id}-band{animation:${id}d 40s ease-in-out infinite alternate}@media (prefers-reduced-motion:reduce){.${id}-band{animation:none}}` : ""}
${k["hide-under"] ? `@media (max-width:${k["hide-under"]}px){.${id}{display:none}}` : ""}`;
  }
  style();
  const onScheme = (e) => { alt = !!e.detail?.alternate; style(); };
  document.addEventListener("jev:scheme", onScheme);
  return { ok: true, layers: [band, patch], get src() { return url; }, alternate(v) { alt = !!v; style(); }, update(n) { Object.assign(k, n); style(); }, destroy() { document.removeEventListener("jev:scheme", onScheme); [band, patch, mark, css].forEach((e) => e.remove()); } };
}
