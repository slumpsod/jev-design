// library/features/viewport-scale-frame/feature.js
// One number drives the whole page: a CSS variable that converts design units to pixels, so an
// absolutely-positioned composition keeps its proportions on any window. Page-wide system: it fills no
// slot, it writes custom properties and a handful of generated @media rules onto the document.
// No libraries. Written from the technique in library/sources/sites/found.yaml (study only).

export const defaults = {
  "artboard": "2000 x 1125",
  "fit": "contain",                   // | cover | width | height
  "phone-artboard-width": 560,
  "short-window-unit": "cap-at-1px",  // | scale-down
  "unit-min": 0, "unit-max": 0,       // px the unit may not leave; 0 = free
  "ease": 0,                          // seconds the composition takes to follow a resize; 0 = at once
  "type-floor": 13,
  "edge-inset": 16,
  "edge-fraction": 0.07,              // page margin as a share of the artboard width (the studied frame: 7%)
  "icon-scale-min": 0.6,
  "icon-scale-max": 1.25,
  "safe-area-padding": true,
  "touch-swaps": true,
  "drop-under-short": "",              // a selector: what a short window hides
  "guides": false,                    // draws the artboard, its margins and its centre lines
};

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const el = (root && root.nodeType === 1) ? root : document.documentElement;
  const board = () => (String(k["artboard"]).match(/\d+/g) || [2000, 1125]).map(Number);
  const style = document.createElement("style");
  style.className = "viewport-scale-frame-style";
  document.head.appendChild(style);
  const state = { unit: 1, mode: "wide", phone: false, short: false, coarse: false };

  const mPhone  = matchMedia("(max-aspect-ratio: 1/1)");
  const mShort  = matchMedia("(max-height: 560px)");
  const mCoarse = matchMedia("(hover: none) and (pointer: coarse)");

  function apply() {
    const vw = innerWidth, vh = innerHeight, [AW, AH] = board();
    let u; state.short = state.phone = false;
    if (mShort.matches) {                       // short window: the unit is capped so nothing grows
      u = k["short-window-unit"] === "cap-at-1px" ? 1 : Math.min(vh / 900, vw / AW);
      state.short = true;
    } else if (mPhone.matches) {                // portrait: measure against the narrow frame
      u = Math.min(vw / k["phone-artboard-width"], 1);
      state.phone = true;
    } else {
      const w = vw / AW, h = vh / AH;
      u = k["fit"] === "width" ? w : k["fit"] === "height" ? h : k["fit"] === "cover" ? Math.max(w, h) : Math.min(w, h);
    }
    if (k["unit-min"] > 0) u = Math.max(u, k["unit-min"]); if (k["unit-max"] > 0) u = Math.min(u, k["unit-max"]);
    follow(u); return u;
  }
  let cur = 0, raf = 0, last = 0, want = 0;
  function follow(u) {
    want = u; if (!cur || k.ease <= 0 || matchMedia("(prefers-reduced-motion: reduce)").matches) { cur = u; write(u); return; }
    const step = now => { raf = 0; const dt = Math.min(.05, (now - last) / 1000 || .016); last = now; cur += (want - cur) * (1 - Math.exp(-dt * 4 / k.ease)); if (Math.abs(want - cur) < .0004) cur = want; write(cur); if (cur !== want) raf = requestAnimationFrame(step); };
    if (!raf) { last = performance.now(); raf = requestAnimationFrame(step); }
  }
  let guide = null;
  function write(u) {
    state.unit = u;
    const [AW, AH] = board();
    const r = document.documentElement.style;
    r.setProperty("--u", u.toFixed(5) + "px");
    r.setProperty("--aw", AW + "px");
    r.setProperty("--ah", AH + "px");
    // the page margin: a share of the artboard on a wide window; on a phone the narrow frame keeps a slim gutter
    const edgeUnits = state.phone ? 24 : AW * k["edge-fraction"];
    r.setProperty("--u-edge", `max(${k["edge-inset"]}px, calc(${edgeUnits} * var(--u)))`);
    r.setProperty("--u-type-min", `max(${k["type-floor"]}px, calc(26 * var(--u)))`);
    r.setProperty("--u-icon", Math.min(k["icon-scale-max"], Math.max(k["icon-scale-min"], u * 1.4)).toFixed(4));
    r.setProperty("--ox", `calc((100vw - ${AW} * var(--u)) / 2)`); r.setProperty("--oy", `calc((100dvh - ${AH} * var(--u)) / 2)`);   // where the artboard's own corner is
    r.setProperty("--u-safe-top", k["safe-area-padding"] ? "env(safe-area-inset-top, 0px)" : "0px");
    r.setProperty("--u-safe-bottom", k["safe-area-padding"] ? "env(safe-area-inset-bottom, 0px)" : "0px");
    r.setProperty("--u-safe-left", k["safe-area-padding"] ? "env(safe-area-inset-left, 0px)" : "0px");
    r.setProperty("--u-safe-right", k["safe-area-padding"] ? "env(safe-area-inset-right, 0px)" : "0px");
    // what a page needs to know to restack: classes on the mount root plus the media rules below
    el.classList.toggle("vfr-phone", state.phone);
    el.classList.toggle("vfr-short", state.short);
    el.classList.toggle("vfr-coarse", mCoarse.matches && k["touch-swaps"]);
    el.classList.toggle("vfr-drop", state.short);   // the page hides `drop-under-short` pieces on this class
    state.coarse = mCoarse.matches;
    state.mode = state.short ? "short" : state.phone ? "phone" : "wide";
    state.unitPx = u;
    if (k.guides) { guide ||= document.body.appendChild(Object.assign(document.createElement("i"), { className: "vsf-guides", ariaHidden: "true" })); guide.dataset.label = `${AW} x ${AH}, 1 unit = ${u.toFixed(3)} px`; } else { guide?.remove(); guide = null; }
    document.documentElement.dispatchEvent(new CustomEvent("frame:unit", { detail: { unit: u, mode: state.mode } }));
  }

  // the piece of the job this module cannot do with variables alone: the restack rules themselves
  style.textContent = `
    .viewport-scale-frame-stage { position: absolute; inset: 0; width: 100vw; height: 100dvh; }
    @media (hover: none) and (pointer: coarse) { .vfr-touch-hide { display: none; } }
  `;

  const dropRule = () => { style.textContent = style.textContent.split("/*drop*/")[0] + (k["drop-under-short"] ? `/*drop*/ .vfr-drop :is(${k["drop-under-short"]}) { display: none !important; }` : ""); };
  dropRule();
  const on = () => apply();
  const bound = [];
  const bind = (t, type, f) => { t.addEventListener(type, f); bound.push([t, type, f]); };
  let running = true;
  for (const m of [mPhone, mShort, mCoarse]) bind(m, "change", () => { if (running) apply(); });
  bind(window, "resize", on);
  bind(window, "orientationchange", on);
  apply();

  return {
    update(next) { Object.assign(k, next); dropRule(); apply(); },
    destroy() { running = false; cancelAnimationFrame(raf); guide?.remove(); style.remove(); bound.forEach(([t, ty, f]) => t.removeEventListener(ty, f)); },
    state, values: k,
  };
}
