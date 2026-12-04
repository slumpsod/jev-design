// Studio Wren: our remake of a one-screen studio page with a glyph-noise wordmark and an orbit of work (studied:
// fr-studiohrse - study only; none of its code, copy, pictures, fonts or marks). Photos are picsum placeholders.
import { mount as glyphs } from "../../features/glyph-noise-wordmark-lens/feature.js";
import { mount as orbit } from "../../features/orbit-sphere-card-gallery/feature.js";
import { mount as rise } from "../../features/masked-line-rise/feature.js";
import { mount as scramble } from "../../features/scramble-decode-headline/feature.js";

const $ = (s) => document.querySelector(s), P = (id) => `https://picsum.photos/id/${id}/360/360`;
async function main() {
  const lens = await glyphs($("#gl"), { text: "STUDIO WREN", face: "500 1px 'Inter Tight', sans-serif", "grid-size": 112, "phone-grid-size": 56, "fit-width": 0.98, "glyph-scale": 0.86, "hover-radius": 7, "base-ink": "#c4c4ca" });
  const W = [[102, "Field jam"], [1080, "Berry box"], [488, "Bowl kit"], [674, "Grape soda"], [835, "Lime biscuits"], [535, "Rail shirts"], [21, "Red heel"], [493, "Yogurt pots"]];
  await orbit($("#orb"), { cards: W.map(([id, label]) => ({ src: P(id), alt: label, href: "#top", label })), "card-width": 140, "card-height": 140, radius: 260, "radius-jitter": 0.22, "size-jitter": 0.3, "spin-speed": 5, "fog-intensity": 0.35, "saturation-min": 0.75, "cull-depth": -0.85, "depth-scale-min": 0.7, "depth-scale-max": 1.15, "fog-colour": "#F4F4F5", tilt: 12 });
  await rise(document, { duration: 1.05, stagger: 0.09, "start-margin": 0, repeat: false });
  for (const el of document.querySelectorAll("[data-scr]")) { const api = await scramble(el, { source: "time", duration: 0.45, delay: 0.3, charset: "#%&*+<>/?!@$" }); el.addEventListener("pointerenter", () => api.replay?.()); }
  window.__demoReady = true;
}
main();
