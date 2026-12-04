// library/features/frosted-pill-glass-cta/feature.js
// One call to action as a pill of smoked glass: a hairline border, a half-clear fill and a backdrop blur, so whatever
// drifts behind it (cut-outs, video) shows through softened. Hover steps the fill up; focus gets a visible ring. A
// backing layer can sit under the glass for browsers without backdrop-filter. No library; code ours (studied:
// fr-justin).

export const defaults = {
  targets: "[data-glass-pill]",
  radius: 35, height: 46, "pad-x": 22, "border-colour": "#1c1c1c", "border-width": 1,
  "fill-colour": "#050505", "fill-alpha": 0.5, "hover-alpha": 0.8, blur: 5,
  "text-colour": "#ffffff", "label-size": 16, "label-weight": 500,
};

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs }, scope = root?.nodeType === 1 ? root : document, css = document.createElement("style"); document.head.append(css);
  const els = [...scope.querySelectorAll(k.targets)]; els.forEach((a) => a.classList.add("fpg"));
  const rgba = (h, a) => { const n = parseInt(h.slice(1), 16); return `rgba(${n >> 16 & 255},${n >> 8 & 255},${n & 255},${a})`; };
  function style() { css.textContent = `.fpg{display:inline-flex;align-items:center;height:${k.height}px;padding:0 ${k["pad-x"]}px;border-radius:${k.radius}px;border:${k["border-width"]}px solid ${k["border-colour"]};background:${rgba(k["fill-colour"], k["fill-alpha"])};-webkit-backdrop-filter:blur(${k.blur}px);backdrop-filter:blur(${k.blur}px);color:${k["text-colour"]};font-size:${k["label-size"]}px;font-weight:${k["label-weight"]};text-decoration:none;transition:background .25s}.fpg:hover{background:${rgba(k["fill-colour"], k["hover-alpha"])}}.fpg:focus-visible{outline:2px solid ${k["text-colour"]};outline-offset:3px}@supports not (backdrop-filter:blur(1px)){.fpg{background:${rgba(k["fill-colour"], Math.max(.85, k["fill-alpha"]))}}}`; }
  style();
  return { ok: true, pills: els, update(n) { Object.assign(k, n); style(); }, destroy() { css.remove(); els.forEach((a) => a.classList.remove("fpg")); } };
}
