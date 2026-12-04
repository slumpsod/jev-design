// Loudcups: our remake of a one-screen poster with a steerable carton (studied: fr-juicylads - study only; none of
// its code, copy, artwork, stickers, fonts or marks). Built from library parts; stickers are CC0 kit cut-outs and the
// carton's wrap-art is drawn by the packshot module from the page's colour tokens.
import { cutouts } from "../../demo-kit/kit.js";
import { mount as dust } from "../../features/svg-speckle-dust-field/feature.js";
import { mount as stretch } from "../../features/pointer-stretched-letter-columns/feature.js";
import { mount as stickers } from "../../features/artword-sticker-inlay/feature.js";
import { mount as carton } from "../../features/css-3d-face-packshot/feature.js";
import { mount as steer } from "../../features/pointer-steered-css-3d-rig/feature.js";
import { mount as scheme } from "../../features/scheme-swatch-token-swap/feature.js";
import { mount as navRoll } from "../../features/per-char-nav-roll/feature.js";

const $ = (s) => document.querySelector(s), SY = 1.13;
async function main() {
  await dust($(".poster"), { "band-opacity": .55, "patch-opacity": .35, "corner-mark": true, "corner-mark-size": 5.5, seed: 11 });
  const word = $("#word"), st = await stretch(word, { "max-stretch": .62, reach: 1100, falloff: "cosine", "scale-y": SY, cut: .5, band: .02, ease: .1 });
  // fit: the glyphs' own widths fill the row (the flex row spreads any rest between them)
  const fit = () => { word.style.fontSize = ""; const fs = parseFloat(getComputedStyle(word).fontSize), gw = st.glyphs.reduce((a, g) => a + g.getBoundingClientRect().width, 0); word.style.fontSize = (fs * word.clientWidth * .965 / gw).toFixed(1) + "px"; st.update({}); };
  await document.fonts.ready; fit(); addEventListener("resize", fit);
  const c = await cutouts({ ids: ["round_spectacles", "rubber_duck_toy", "lemon", "boombox"] }).catch(() => []), src = Object.fromEntries(c.map((o) => [o.id, o.src]));
  await stickers($("#word"), { "counter-scale-y": +(1 / SY).toFixed(3), accents: [
    { src: src.round_spectacles, at: '[data-glyph="1"] [data-part="top"]', x: 50, y: 14, size: 7, rot: -4 },
    { src: src.rubber_duck_toy, at: '[data-glyph="3"] [data-part="top"]', x: 46, y: 36, size: 5.5, rot: 8 },
    { src: src.lemon, at: '[data-glyph="0"] [data-part="bot"]', x: 70, y: 84, size: 6, rot: -10 },
    { src: src.boombox, at: '[data-glyph="7"] [data-part="top"]', x: 60, y: 26, size: 6.5, rot: 6 },
  ].filter((a) => a.src), "accent-count": 4 });
  await carton($("#rig"), { width: 232, height: 745, depth: 212, "art-seed": 3, "static-pose-x": 16, "static-pose-y": -7, radius: 4 });
  await steer($("#stage"), { "x-range": 180, "y-range": 15, "base-pose-x": 38, "base-pose-y": 24, "base-pose-z": -30, perspective: 3000, "coarse-fallback": "gyroscope", "start-x": .5, "start-y": .5 });
  await scheme($("#swatch"), { "control-place": "inline", "control-size": 46 });
  await navRoll($(".chips"), { targets: ".nl", stagger: 25, "active-dot": "none", direction: "up" });
  window.__demoReady = true;
}
main();
