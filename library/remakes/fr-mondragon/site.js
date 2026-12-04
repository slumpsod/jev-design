// Calderwood: our remake of a dense agency brochure (studied: fr-mondragon - study only; none of its code, copy,
// photographs, fonts or marks). Built from library parts; photos are picsum placeholders from the kit catalogue.
import { reducedMotion } from "../../demo-kit/kit.js";
import { mount as flow } from "../../features/oval-mask-photo-flow/feature.js";
import { mount as band } from "../../features/full-width-wordmark-band/feature.js";
import { mount as cascade } from "../../features/offset-panel-cascade/feature.js";
import { mount as ring } from "../../features/css-3d-card-ring/feature.js";
import { mount as cloud } from "../../features/centre-out-word-cloud/feature.js";
import { mount as kinetic } from "../../features/kinetic-globe-ring-type/feature.js";
import { mount as appear } from "../../features/perspective-lift-appear/feature.js";
import { mount as smooth } from "../../features/smooth-scroll-lerp/feature.js";

const $ = (s) => document.querySelector(s), P = (id, w, h) => `https://picsum.photos/id/${id}/${w}/${h}`;
async function main() {
  $("#lena").src = P(1027, 220, 300); $("#faces").innerHTML = [64, 1005, 823, 375].map((id) => `<img src="${P(id, 80, 80)}" alt="">`).join(""); $("#bust").src = P(978, 200, 240); $("#qphoto").src = P(1036, 700, 320);
  const C = [["Harbour line", "Identity, site", "Mar 2026", 1036], ["Field office", "Strategy, web", "Jan 2026", 1067], ["Gauge works", "Product, motion", "Nov 2025", 1062]];
  $("#cases").innerHTML = C.map(([t, g, d, id]) => `<li data-appear><img src="${P(id, 800, 600)}" alt="" loading="lazy"><p class="d mono">${d}</p><h3>${t}</h3><p class="t">${g}</p><a href="#work">See this</a></li>`).join("");
  const S = [1015, 1018, 1025, 1039, 1043, 1048, 1069, 1074, 1084, 1003];
  const rv = $("#reel"); rv.src = new URL("../../assets/clips/screen_scope.mp4", import.meta.url).href; rv.poster = new URL("../../assets/clips/screen_scope_poster.webp", import.meta.url).href;
  new IntersectionObserver(([e]) => (e.isIntersecting && !reducedMotion ? rv.play().catch(() => {}) : rv.pause())).observe(rv);
  $("#track").innerHTML = [...S, ...S].map((id) => `<img src="${P(id, 600, 400)}" alt="" loading="lazy">`).join("");
  await flow($("#flow"), { images: [P(1027, 900, 1200), P(978, 900, 1200), P(1014, 900, 1200), P(996, 900, 1200), P(550, 900, 1200)], "mask-count": 16, "mask-tilt": -32, "chain-start-x": -1, "chain-start-y": 12, "chain-end-x": 99, "chain-end-y": 72, "chain-bow": 10, "mask-width": 8.4, "mask-height": 36, "flow-speed": 40, "photo-cycle": 3 });
  await band($("#name"), { "fit-width-share": 1, "max-size": 300, weight: 400, tracking: -2, "line-height": .82, "ink-colour": "#0a0a0a", animation: "none" });
  await cascade($("#cascade"), { offsets: "0, 9, 24.5, 9, 0, 16", "row-height": 155, "display-size": 76, "micro-size": 14, "invert-rows": "3", "row-fill": "#f2f2f2", "ink-fill": "#1a1a1a", overlap: 0, gap: 50, "pad-x": 52 });
  const W = [[1036, "Harbour line"], [1067, "Field office"], [1062, "Gauge works"], [1033, "Daily slate"], [1015, "Tidewater"], [1060, "Kiln & Co"], [1074, "Marble room"], [1011, "Walker"], [1018, "North pier"], [1025, "Quiet type"], [1039, "Orchard"], [1043, "Signal"]];
  await ring($("#ring"), { cards: W.map(([id, t]) => ({ src: P(id, 500, 340), title: t, href: "#work" })), "card-count": 12, "card-width": 300, "card-height": 205, "ring-tilt": -16, "ring-roll": -6, "spin-period": 40, perspective: 1400 });
  await ring($("#rotor"), { cards: [1048, 1069, 1084, 1003].map((id, i) => ({ src: P(id, 340, 460), title: ["Stationery", "Packshot", "Poster", "Signage"][i], href: "#work" })), "card-count": 4, "card-width": 170, "card-height": 230, "ring-gap": 1.3, "ring-tilt": -8, "spin-period": 14, perspective: 1350, "front-label": false, "edge-fade": .9, "card-shadow": "none" });
  await cloud($("#cloud"), { "scale-min": .9, "scale-max": 2.3, "radius-max": 330, "radius-y": .55, seed: 4, "accent-item": 6 });
  await kinetic($("#vo-h"), { mode: "wave", parked: true, "wave-amplitude": 14, "wave-length": 9, "letter-space-extra": .55 });
  await appear(document, { targets: "[data-appear]", preset: "lift-up", lift: 60, "appear-duration": .9, stagger: 80 });
  if (!reducedMotion) await smooth(null, { multiplier: .12 });
  window.__demoReady = true;
}
main();
