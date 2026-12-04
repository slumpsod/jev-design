// library/features/frost-legibility-band/feature.js
// One band of frosted page-coloured glass between moving pictures and the type pinned over them: a heavy backdrop
// blur under a translucent wash of the ground, with a soft inner edge, so pictures go milky rather than vanish and the
// caption stays legible. Where backdrop-filter is missing the wash just gets thicker. No library; code ours
// (studied: fr-theonolan).

export const defaults = {
  "band-height": 64, "band-width": "full-bleed", "custom-width": 420, edge: "bottom", inset: 0, "wash-colour": "#FFFFFF", "wash-alpha": 0.4, // full-bleed | container | custom ; bottom | top
  "blur-radius": 24, "inner-edge": "gradient", "hairline-colour": "#0A0A0A", "gradient-strength": 0.55, "z-above-content": 2500, // gradient | hairline | none
  "pointer-events-off": true, "fallback-alpha": 0.75, "debug-outline": false, position: "absolute", // absolute | fixed
};

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs }, band = document.createElement("div"), css = document.createElement("style"), id = "flb" + Math.random().toString(36).slice(2, 6);
  band.className = id; band.setAttribute("aria-hidden", "true"); (root?.nodeType === 1 ? root : document.body).append(band); document.head.append(css);
  const rgba = (h, a) => { const n = parseInt(h.replace("#", ""), 16); return `rgba(${n >> 16 & 255},${n >> 8 & 255},${n & 255},${a})`; };
  function style() {
    const supports = CSS.supports("backdrop-filter", "blur(1px)") || CSS.supports("-webkit-backdrop-filter", "blur(1px)"), a = supports ? k["wash-alpha"] : k["fallback-alpha"], e = k.edge === "top" ? "top" : "bottom", away = e === "top" ? "bottom" : "top";
    const w = k["band-width"] === "custom" ? `width:${k["custom-width"]}px;left:50%;translate:-50% 0;` : k["band-width"] === "container" ? "left:var(--flb-left,0);right:var(--flb-right,0);" : "left:0;right:0;";
    const edgeCss = k["inner-edge"] === "hairline" ? `border-${away}:1px solid ${rgba(k["hairline-colour"], .12)};` : k["inner-edge"] === "gradient" ? `-webkit-mask-image:linear-gradient(to ${away},#000 ${Math.round((1 - k["gradient-strength"]) * 100)}%,transparent);mask-image:linear-gradient(to ${away},#000 ${Math.round((1 - k["gradient-strength"]) * 100)}%,transparent);` : "";
    css.textContent = `.${id}{position:${k.position};${e}:${k.inset}px;${w}height:${k["band-height"]}px;z-index:${k["z-above-content"]};background:${rgba(k["wash-colour"], a)};${supports ? `backdrop-filter:blur(${k["blur-radius"]}px);-webkit-backdrop-filter:blur(${k["blur-radius"]}px);` : ""}${edgeCss}${k["pointer-events-off"] ? "pointer-events:none;" : ""}${k["debug-outline"] ? "outline:1px dashed red;" : ""}}`;
  }
  style();
  return { ok: true, el: band, update(n) { Object.assign(k, n); style(); }, destroy() { band.remove(); css.remove(); } };
}
