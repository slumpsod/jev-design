// library/features/edge-rule-readout/feature.js
// A stack of hairline rules at the page's edge with one small label beside it naming the front item. As the thing it
// follows turns, the rules slide one pitch per item and their lengths and opacities re-shape round the middle one, so
// the stack reads like a dial; the label changes on the same frame. It follows a "ring:turn" or "wind:tick" event, or
// set(pos, title) from the page. No library; code ours (studied: fr-theonolan).

export const defaults = {
  source: null, "rule-count": 9, "rule-pitch": 9, "rule-max-length": 44, "rule-thickness": 1, "length-curve": "bump", "front-offset": 4, // source: element that sends ring:turn ; bump | linear | flat
  edge: "left", "edge-inset": 0, "vertical-anchor": 0.42, "label-size": 13, "label-case": "as-written", "label-tracking": -0.02, // left | right ; as-written | uppercase
  "label-colour": "#0A0A0A", "rule-colour": "#0A0A0A", "item-count": false, "swap-transition": "none", "live-region": false, "hide-below-px": 640, "label-gap": 10, // none | fade | rise
};

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs }, ac = new AbortController(), css = document.createElement("style"), id = "err" + Math.random().toString(36).slice(2, 6);
  document.head.append(css); const box = document.createElement("div"); box.className = id; box.setAttribute("aria-hidden", k["live-region"] ? "false" : "true");
  const stack = document.createElement("div"); stack.className = "er-stack"; const label = document.createElement("p"); label.className = "er-label"; if (k["live-region"]) label.setAttribute("aria-live", "polite");
  const count = document.createElement("span"); count.className = "er-count"; box.append(stack, label); root.append(box);
  let rules = [], title = "", pos = 0, total = 0;
  function build() { stack.innerHTML = Array.from({ length: k["rule-count"] + 2 }, () => "<i></i>").join(""); rules = [...stack.children]; }
  function style() {
    const side = k.edge === "right" ? "right" : "left";
    css.textContent = `.${id}{position:absolute;${side}:${k["edge-inset"]}px;top:${k["vertical-anchor"] * 100}%;display:flex;align-items:center;gap:${k["label-gap"]}px;${side === "right" ? "flex-direction:row-reverse;" : ""}pointer-events:none;z-index:5}
.${id} .er-stack{position:relative;width:${k["rule-max-length"]}px;height:${(k["rule-count"] + 1) * k["rule-pitch"]}px}.${id} .er-stack i{position:absolute;${side}:0;top:50%;height:${k["rule-thickness"]}px;background:${k["rule-colour"]}}
.${id} .er-label{margin:0;font-size:${k["label-size"]}px;letter-spacing:${k["label-tracking"]}em;text-transform:${k["label-case"] === "uppercase" ? "uppercase" : "none"};color:${k["label-colour"]};white-space:nowrap;transition:opacity .25s,translate .25s}
.${id} .er-label.swap{opacity:${k["swap-transition"] === "none" ? 1 : 0};${k["swap-transition"] === "rise" ? "translate:0 6px;" : ""}}.${id} .er-count{opacity:.5;margin-left:6px}
@media (max-width:${k["hide-below-px"]}px){.${id}{display:none}}`;
  }
  function paint() {
    const frac = pos - Math.floor(pos), n = k["rule-count"], mid = (n - 1) / 2;
    rules.forEach((r, j) => { const e = j - frac - k["front-offset"], i = Math.abs(e) / (mid + 1), len = k["length-curve"] === "flat" ? 1 : k["length-curve"] === "linear" ? 1 - i * .7 : 1 - .7 * i; r.style.transform = `translateY(${(e * k["rule-pitch"] - k["rule-thickness"] / 2).toFixed(2)}px)`; r.style.width = (k["rule-max-length"] * Math.max(0, len)).toFixed(1) + "px"; r.style.opacity = Math.max(0, 1 - i * i).toFixed(3); });
  }
  function set(p, t, i, n) {
    pos = p; paint(); if (t != null && t !== title) { title = t; if (k["swap-transition"] !== "none") { label.classList.add("swap"); requestAnimationFrame(() => { label.firstChild ? (label.firstChild.textContent = t) : (label.textContent = t); requestAnimationFrame(() => label.classList.remove("swap")); }); } else label.textContent = t; if (k["item-count"] && n) { count.textContent = `${String((i ?? 0) + 1).padStart(2, "0")}/${String(n).padStart(2, "0")}`; label.append(count); } }
  }
  build(); style(); paint();
  const src = k.source?.nodeType === 1 ? k.source : null;
  if (src) { src.addEventListener("ring:turn", (e) => set(e.detail.pos, e.detail.title, e.detail.front, e.detail.count), { signal: ac.signal }); src.addEventListener("wind:tick", (e) => set(e.detail.value), { signal: ac.signal }); }
  return { ok: true, set, update(n) { Object.assign(k, n); build(); style(); paint(); }, destroy() { ac.abort(); box.remove(); css.remove(); } };
}
