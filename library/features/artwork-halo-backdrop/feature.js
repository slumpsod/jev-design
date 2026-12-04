// library/features/artwork-halo-backdrop/feature.js
// A soft halo of the current picture behind a device or frame: two heavily blurred, enlarged layers (top half and
// bottom half of the stage) painted with the artwork on show, cross-faded when it changes, with opacity tied to a
// progress value (how far the device has opened) and a scene switch. Small derivatives are enough, since the blur
// throws the detail away. Fallback colours paint it before any picture loads. No library; code ours
// (studied: fr-foldfolio).

export const defaults = {
  layers: 2, blur: 70, spread: 1.25, "offset-y": -6, "opacity-max": 0.9, blend: "normal", "top-colour": "#dda493", "bottom-colour": "#bcc0b6", // blend: normal | multiply | screen
  "swap-time": 0.6, "text-guard": true, "scene-off": false,
};

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs }, wrap = document.createElement("div"), css = document.createElement("style"), id = "ahb" + Math.random().toString(36).slice(2, 6);
  wrap.className = id; wrap.setAttribute("aria-hidden", "true"); root.prepend(wrap); document.head.append(css); let strength = 0, srcs = [];
  function style() {
    css.textContent = `.${id}{position:absolute;inset:0;pointer-events:none;z-index:0;opacity:0;transition:opacity .4s}.${id} div{position:absolute;left:50%;width:${k.spread * 60}%;height:${k.spread * 50}%;translate:-50% 0;filter:blur(${k.blur}px);mix-blend-mode:${k.blend};border-radius:40%}
.${id} div:nth-child(1){top:${k["offset-y"]}%;background:${k["top-colour"]}}.${id} div:nth-child(2){bottom:${-k["offset-y"]}%;background:${k["bottom-colour"]}}.${id} span{position:absolute;inset:0;border-radius:inherit;background:center/cover no-repeat;transition:opacity ${k["swap-time"]}s}
${k["text-guard"] ? `.${id}::after{content:"";position:absolute;inset:0;background:radial-gradient(ellipse at 50% 50%,transparent 40%,var(--ahb-ground,#f8f7f6) 85%)}` : ""}`;
    wrap.innerHTML = Array.from({ length: k.layers }, () => "<div><span></span><span></span></div>").join(""); paint();
  }
  function paint() { wrap.style.opacity = k["scene-off"] ? "0" : (strength * k["opacity-max"]).toFixed(3); }
  function set(images, s) {
    if (s != null) strength = Math.max(0, Math.min(1, s));
    if (images) { const list = [].concat(images); if (list.join() !== srcs.join()) { srcs = list; [...wrap.children].forEach((d, i) => { const [a, b] = d.children, src = list[i % list.length]; if (!src) return; const back = a.style.opacity === "0" ? a : b, front = back === a ? b : a; back.style.backgroundImage = `url("${src}")`; back.style.opacity = "1"; front.style.opacity = "0"; }); } }
    paint();
  }
  style();
  return { ok: true, set, update(n) { Object.assign(k, n); style(); }, destroy() { wrap.remove(); css.remove(); } };
}
