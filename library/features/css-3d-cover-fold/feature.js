// library/features/css-3d-cover-fold/feature.js
// A device that opens like a book. The spread ([data-fold-body], two panels wide) is hidden except for the right
// panel while closed; a leaf ([data-fold-leaf]) carrying the cover lies over that panel and turns on the centre hinge
// with rotateY, its back a sheet of glass over the left panel, while the clip on the spread follows the leaf's edge so
// the left panel is revealed exactly under it. The rig slides so the closed device and the open spread are both
// centred, corner radii and the shadow morph from closed to open, and a spine line marks the hinge. Drive it with
// set(u) (0 closed, 1 open), for instance from sticky-clip-device-stage. Below the axis breakpoint it does not fold:
// the cover fades instead. No library; code ours (studied: fr-foldfolio).

export const defaults = {
  "fold-axis": "y", perspective: 2800, "fold-ease": "cubic-in-out", "face-swap-at": 90, "corner-radius-closed": 44, "corner-radius-open": 10, // y | none ; cubic-in-out | linear
  "recentre-shift": 0.25, "spine-line": true, thickness: 2, "shadow-morph": true, "axis-breakpoint": 760, "glass-back": 0.08,
  shadow: "0 60px 90px rgba(0,0,0,.18)", "shadow-open": "0 40px 70px rgba(0,0,0,.14)",
};
const EASE = { "cubic-in-out": (e) => (e < .5 ? 4 * e * e * e : 1 - (-2 * e + 2) ** 3 / 2), linear: (e) => e };

export async function mount(rig, knobs = {}) {
  const k = { ...defaults, ...knobs }, body = rig.querySelector("[data-fold-body]"), leaf = rig.querySelector("[data-fold-leaf]"), css = document.createElement("style"), id = "cf" + Math.random().toString(36).slice(2, 6);
  document.head.append(css); rig.classList.add(id); let u = 0, flat = false;
  const spine = document.createElement("i"); spine.className = "cf-spine"; spine.setAttribute("aria-hidden", "true"); rig.append(spine);
  function style() {
    css.textContent = `.${id}{position:relative;transform-style:preserve-3d}.${id} [data-fold-body]{position:absolute;inset:0;overflow:hidden}
.${id} [data-fold-leaf]{position:absolute;top:0;bottom:0;left:50%;width:50%;transform-origin:0 50%;transform-style:preserve-3d;z-index:3}
.${id} [data-fold-leaf]>*{position:absolute;inset:0;backface-visibility:hidden;-webkit-backface-visibility:hidden;overflow:hidden}
.${id} [data-fold-leaf]>:last-child:not(:first-child){transform:rotateY(180deg);background:rgba(255,255,255,${k["glass-back"]});box-shadow:inset 0 0 0 ${k.thickness}px rgba(0,0,0,.25)}
.${id} .cf-spine{position:absolute;top:2%;bottom:2%;left:50%;width:1px;margin-left:-.5px;background:rgba(0,0,0,.35);z-index:4;pointer-events:none;opacity:0}
.${id}.cf-flat{width:50%!important;margin-left:auto!important;margin-right:auto!important}.${id}.cf-flat [data-fold-leaf]{left:0;width:100%;transform:none!important}`;
  }
  function set(v) {
    u = Math.max(0, Math.min(1, v)); flat = k["fold-axis"] === "none" || innerWidth < k["axis-breakpoint"]; rig.classList.toggle("cf-flat", flat);
    const W = rig.clientWidth / (flat ? 1 : 2), e = EASE[k["fold-ease"]](u), th = e * 180, rc = k["corner-radius-closed"], ro = k["corner-radius-open"], r = rc + (ro - rc) * e;
    if (flat) { leaf.style.opacity = String(1 - e); leaf.style.visibility = e > .99 ? "hidden" : ""; body.style.clipPath = ""; rig.style.transform = ""; body.style.borderRadius = leaf.firstElementChild.style.borderRadius = rc + "px"; return; }
    leaf.style.opacity = ""; leaf.style.visibility = "";
    rig.style.transform = `translateX(${(-(1 - e) * W * k["recentre-shift"] * 2).toFixed(1)}px)`;
    leaf.style.transform = `perspective(${k.perspective}px) rotateY(${(-th).toFixed(2)}deg)`;
    const inset = th < 90 ? W : W * (1 + Math.cos(th * Math.PI / 180));
    body.style.clipPath = `inset(0 0 0 ${inset.toFixed(1)}px round ${r.toFixed(1)}px)`; body.style.borderRadius = r + "px";
    const inner = (r * Math.max(0, 1 - e * 2)).toFixed(1); leaf.firstElementChild.style.borderRadius = `${inner}px ${r}px ${r}px ${inner}px`; if (leaf.children[1]) leaf.children[1].style.borderRadius = `${inner}px ${r}px ${r}px ${inner}px`;
    spine.style.opacity = k["spine-line"] ? String(Math.min(1, e * 3) * (e < .98 ? 1 : .5)) : "0";
    if (k["shadow-morph"]) rig.style.filter = ""; body.style.boxShadow = e > .5 ? k["shadow-open"] : k.shadow; leaf.firstElementChild.style.boxShadow = th < 90 ? k.shadow : "none";
  }
  style(); set(0); addEventListener("resize", () => set(u), { passive: true });
  return { ok: true, set, get value() { return u; }, get flat() { return flat; }, update(n) { Object.assign(k, n); style(); set(u); }, destroy() { css.remove(); spine.remove(); rig.classList.remove(id); } };
}
