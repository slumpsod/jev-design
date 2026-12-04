// library/features/underlay-rule-link-hover/feature.js
// A hairline that already lives under each link grows from the centre to the label's width on hover and focus, and
// stays drawn on the current page's link - so "this is a link" and "you are here" are one rule. CSS only, set up by a
// little script; no colour change on the label. No library; code ours (studied: fr-justin).

export const defaults = {
  targets: "nav a",
  "bar-thickness": 1, "bar-width": 100, "grow-from": "centre", // centre | left | right ; bar-width: % of the label
  time: 240, easing: "cubic-bezier(0.22, 1, 0.36, 1)", offset: 0.25, // em below the baseline box
  "current-state": true, "static-underline": false,
};

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs }, scope = root?.nodeType === 1 ? root : document, css = document.createElement("style"); document.head.append(css);
  const els = [...scope.querySelectorAll(k.targets)]; els.forEach((a) => a.classList.add("urh"));
  function style() { const o = { centre: "50% 50%", left: "0 50%", right: "100% 50%" }[k["grow-from"]] || "50% 50%"; css.textContent = `.urh{position:relative;text-decoration:none}.urh::after{content:"";position:absolute;left:${(100 - k["bar-width"]) / 2}%;width:${k["bar-width"]}%;bottom:-${k.offset}em;height:${k["bar-thickness"]}px;background:currentColor;transform:scaleX(${k["static-underline"] ? 1 : 0});transform-origin:${o};transition:transform ${k.time}ms ${k.easing}}.urh:hover::after,.urh:focus-visible::after${k["current-state"] ? ',.urh[aria-current]::after' : ""}{transform:scaleX(1)}@media (prefers-reduced-motion:reduce){.urh::after{transition:none}}`; }
  style();
  return { ok: true, links: els, update(n) { Object.assign(k, n); style(); }, destroy() { css.remove(); els.forEach((a) => a.classList.remove("urh")); } };
}
