// library/features/sticky-stage-slide-over/feature.js
// Our own DOM after reading the single sticky/absolute rule pair in workspace/probe/heatbureau/ (study only:
// none of that site's markup, copy or marks are used). Two rules do the whole composition; the rest of this
// module measures so the stage keeps its viewport of scroll length and the bands land on top of it.
import { reducedMotion } from "../../demo-kit/kit.js";

export const defaults = {
  "band-count": 3,
  "stage-height": "100vh", "stage-hold": 0.4,    // viewport of scroll length the stage holds before the first band bites
  "band-height": "100vh", "overlap-order": "ascending",
  "z-stage": 1, "z-bands": 2, "z-step": 1,       // one step per band; fixed chrome sits far above all
  "appear-delay": 0.4, "appear-duration": 0.8, "appear-from": 0.001,
  "appear-ease": "cubic-bezier(.44,0,.56,1)",
  "stage-exit": "stay-painted", "cropped-edges": true, "anchor-padding": true,
  "band-marker": true, "marker-size": 34,
  "scroll-length": 4.8,                       // viewports total: the stage's one, one per band, plus the foot panel
};

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const host = (root && root.dataset) ? root : document.body;
  const stage = host.querySelector("[data-stage]") || host.querySelector(".stage");
  const bands = [...host.querySelectorAll("[data-band]")];
  const setVars = () => {
    host.classList.add("slide-host");
    host.style.setProperty("--stage-height", k["stage-height"]);
    host.style.setProperty("--band-height", k["band-height"]);
    host.style.setProperty("--z-stage", k["z-stage"]);
    host.style.setProperty("--z-bands", k["z-bands"]);
    host.style.setProperty("--appear-duration", k["appear-duration"] + "s");
    host.style.setProperty("--appear-delay", k["appear-delay"] + "s");
    host.style.setProperty("--appear-ease", k["appear-ease"]);
    host.style.setProperty("--appear-from", k["appear-from"]);
    host.style.setProperty("--scroll-length", k["scroll-length"]);
  };
  setVars();
  bands.forEach((b, i) => {
    b.classList.add("slide-band");
    b.style.setProperty("--band-z", k["z-bands"] + (k["overlap-order"] === "ascending" ? i : bands.length - 1 - i));
    if (k["band-marker"]) b.setAttribute("data-marker", "on");
    if (b.parentElement && b.parentElement !== host) b.parentElement.classList.add("slide-band-wrap");
  });
  if (stage) { stage.classList.add("slide-stage"); if (k["cropped-edges"]) stage.classList.add("slide-crop"); }
  /* the stage must keep a viewport of scroll length even though the bands overlap it in z: pad the document
     by the bands' own height so nothing is swallowed, and write scroll-padding-top so anchors clear the chrome */
  const measure = () => {
    const pad = Math.round(innerHeight * Math.max(0, k["scroll-length"] - 1 - bands.length));
    host.style.setProperty("--slide-pad", Math.max(0, pad) + "px");
    if (k["anchor-padding"]) {
      const bar = document.querySelector("[data-chrome]");
      if (bar) document.documentElement.style.setProperty("scroll-padding-top", Math.round(bar.getBoundingClientRect().height) + "px");
    }
  };
  measure();
  /* a band paints when it enters: the appear hand-off runs once, then stays painted */
  let io = null;
  if (k["appear-duration"] > 0 && !reducedMotion) {
    io = new IntersectionObserver((es) => { es.forEach((e) => { if (e.isIntersecting) e.target.classList.add("is-visible"); }); },
      { threshold: 0.01 });
    bands.forEach((b) => io.observe(b));
  } else bands.forEach((b) => b.classList.add("is-visible"));
  const onResize = () => measure();
  window.addEventListener("resize", onResize);
  return {
    update(next) { Object.assign(k, next); setVars(); bands.forEach((b, i) => {
      b.style.setProperty("--band-z", k["z-bands"] + (k["overlap-order"] === "ascending" ? i : bands.length - 1 - i)); });
      measure(); },
    get bands() { return bands.length; },
    destroy() { window.removeEventListener("resize", onResize); io?.disconnect();
      host.classList.remove("slide-host"); stage?.classList.remove("slide-stage", "slide-crop");
      bands.forEach((b) => b.classList.remove("slide-band")); },
  };
}
