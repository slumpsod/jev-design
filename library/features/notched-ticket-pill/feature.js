// library/features/notched-ticket-pill/feature.js
// Rows a visitor can act on, drawn as ticket stubs: a low plate with a round notch cut at each torn end (a CSS
// mask, so it works over any ground or photograph), a dashed perforation after the bullet, a square bullet in the
// accent, and an optional hairline rider rule running on from the stub. data-ticket picks the plate: "fill" (ink
// plate), "outline" (hairline), "accent" (accent plate, ink text). Hover inverts the plate, or leaves the word to
// roll-word-pair-hover. No library; code ours (studied: fr-nikastern).

export const defaults = {
  targets: "[data-ticket]", "pill-height": 30, "pill-radius": 4,
  "fill-colour": "#151111", "outline-colour": "rgba(21,17,17,.55)", "accent-colour": "#EA2A1E", "plate-ink": "#F8F3F0", "accent-ink": "#151111",
  "notch-size": 6, "notch-place": "both", // left | right | both | none
  perforation: true, "rider-rule": false, "rider-length": 40,
  bullet: "square", "bullet-size": 6, "bullet-colour": "#EA2A1E", // square | dot | none
  "label-size": 12, "label-case": "as-authored", "pad-x": 12, "hover-mode": "invert", // invert | none
  "min-hit-area": 32,
};

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs }, scope = root?.nodeType === 1 ? root : document, css = document.createElement("style"); document.head.append(css);
  const els = [...scope.querySelectorAll(k.targets)];
  for (const el of els) {
    el.classList.add("tk", "tk-" + (el.dataset.ticket || "fill"));
    if (!el.querySelector(":scope > .tk-b")) el.insertAdjacentHTML("afterbegin", `<span class="tk-b" aria-hidden="true"></span><span class="tk-p" aria-hidden="true"></span>`);
  }
  function style() {
    const n = k["notch-size"] / 2, H = k["pill-height"], left = k["notch-place"] === "left" || k["notch-place"] === "both", right = k["notch-place"] === "right" || k["notch-place"] === "both";
    const g = (x) => `radial-gradient(circle ${n}px at ${x} 50%,#0000 ${n - .5}px,#000 ${n}px)`;
    const mask = k["notch-place"] === "none" ? "none" : `${left ? g("0") : "linear-gradient(#000 0 0)"} left/51% 100% no-repeat,${right ? g("100%") : "linear-gradient(#000 0 0)"} right/51% 100% no-repeat`;
    const B = k["bullet-size"];
    css.textContent = `.tk{position:relative;display:inline-flex;align-items:center;gap:0;height:${H}px;min-height:${H}px;padding:0 ${k["pad-x"]}px;border-radius:${k["pill-radius"]}px;font-size:${k["label-size"]}px;line-height:1;white-space:nowrap;text-decoration:none;${k["label-case"] === "as-authored" ? "" : `text-transform:${k["label-case"] === "upper" ? "uppercase" : "lowercase"};`}-webkit-mask:${mask};mask:${mask};transition:background .2s,color .2s,box-shadow .2s}
.tk::before{content:"";position:absolute;inset:${Math.min(0, (H - k["min-hit-area"]) / 2)}px 0}
.tk-fill{background:${k["fill-colour"]};color:${k["plate-ink"]}}
.tk-outline{background:transparent;color:inherit;box-shadow:inset 0 0 0 1px ${k["outline-colour"]}}
.tk-accent{background:${k["accent-colour"]};color:${k["accent-ink"]}}
.tk-b{${k.bullet === "none" ? "display:none" : `flex:none;width:${B}px;height:${B}px;margin-right:${Math.round(B * 1.3)}px;background:${k["bullet-colour"]};border-radius:${k.bullet === "dot" ? "50%" : "1px"}`}}
.tk-accent .tk-b{background:${k["accent-ink"]}}
.tk-p{${k.perforation ? `flex:none;align-self:stretch;width:0;margin:${Math.round(H * .22)}px ${Math.round(k["pad-x"] * .75)}px ${Math.round(H * .22)}px 0;border-left:1px dashed currentColor;opacity:.4` : "display:none"}}
${k["rider-rule"] ? `.tk::after{content:"";position:absolute;left:100%;top:50%;width:${k["rider-length"]}px;border-top:1px solid ${k["outline-colour"]}}` : ""}
${k["hover-mode"] === "invert" ? `.tk-fill:hover,.tk-fill:focus-visible{background:${k["plate-ink"]};color:${k["fill-colour"]}}.tk-outline:hover,.tk-outline:focus-visible{background:${k["fill-colour"]};color:${k["plate-ink"]}}.tk-accent:hover,.tk-accent:focus-visible{background:${k["fill-colour"]};color:${k["accent-colour"]}}.tk-accent:hover .tk-b{background:${k["accent-colour"]}}` : ""}
.tk:focus-visible{outline:2px solid currentColor;outline-offset:-5px}`; // inside: the mask would clip an outer ring
  }
  style();
  return { ok: true, pills: els, update(n) { Object.assign(k, n); style(); }, destroy() { css.remove(); els.forEach((el) => { el.classList.remove("tk"); el.querySelectorAll(":scope > .tk-b, :scope > .tk-p").forEach((x) => x.remove()); }); } };
}
