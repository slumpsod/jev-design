// Soler: our remake of a photographer's ledger behind a turning blade wall (studied: fr-louver - study only; none of its
// code, copy, photographs, fonts or marks). Built from library parts; photos are picsum placeholders, the reel a CC0 kit clip.
import { reducedMotion } from "../../demo-kit/kit.js";
import { mount as wall } from "../../features/css-3d-blade-wall/feature.js";
import { mount as pairs } from "../../features/photo-pair-caption-row/feature.js";
import { mount as scheduler } from "../../features/reveal-delay-scheduler/feature.js";
import { mount as counter } from "../../features/counter-roll-up/feature.js";
import { mount as slats } from "../../features/slat-curtain-route-wipe/feature.js";
import { mount as fitline } from "../../features/svg-fit-line-wordmark/feature.js";
import { mount as smooth } from "../../features/smooth-scroll-lerp/feature.js";

const $ = (s) => document.querySelector(s), P = (id, w, h) => `https://picsum.photos/id/${id}/${w}/${h}`;
async function main() {
  const card = `<div class="bwcard"><p class="meta">Selected work 2019&ndash;26<br>&darr; 06 stories</p><p class="first">nina</p><p class="big">SOLER</p></div>`;
  await wall($("#wall"), { "card-html": card, slides: [{ card: true, title: "Nina Soler", meta: "Photographer \u2014 Barcelona" }, { src: P(1027, 1600, 1000), title: "Solstice", meta: "A fashion weekly \u2014 Fashion \u2014 2026" }, { src: P(1036, 1600, 1000), title: "Low Tide", meta: "A swim label \u2014 Sport \u2014 2026" }, { src: P(21, 1600, 1000), title: "Red Hour", meta: "A shoe house \u2014 Objects \u2014 2025" }, { src: P(996, 1600, 1000), title: "Gel", meta: "A beauty brand \u2014 Beauty \u2014 2025" }, { src: P(550, 1600, 1000), title: "Last Light", meta: "A car maker \u2014 Film \u2014 2024" }], blades: 20, interval: 2.2, "turn-duration": .8, "blade-stagger": 38, spread: .6, "cover-colour": "#FF3D17", "gap-colour": "#0D0D0B", "hide-caption-while-turning": false });
  const W = [[978, "Fog Room", "A fashion weekly \u2014 2026"], [1014, "Band", "An eyewear label \u2014 2026"], [535, "Hangers", "Maison of shirts \u2014 2026"], [1062, "Drift", "Short film \u2014 2025"], [823, "Night Shift", "A camera maker \u2014 2025"], [1009, "Sky Study", "Self-initiated \u2014 2024"]];
  await pairs($("#pairs"), { items: W.map(([id, title, meta]) => ({ src: P(id, 1000, 860), title, meta, href: "#work" })), pairing: "pairs", gutter: 8, "frame-aspect": 1.17, "row-gap": 170, "row-insets": "0, 0, 80" });
  const F = [1043, 1048, 1069, 1084, 1003, 1018];
  await pairs($("#sheet"), { items: F.map((id, i) => ({ src: P(id, 700, 520), title: ["Contact sheet", "", ""][i] || "", meta: i === 0 ? "One shoot \u2014 Lisbon \u2014 2025" : "" })), pairing: "triples", gutter: 14, "frame-aspect": 1.6, "row-gap": 60, "captions-rows": "first", "row-insets": "0" });
  $("#ledger").innerHTML = [["A fashion weekly", "2026"], ["A swim label", "2026"], ["A shoe house", "2025"], ["A beauty brand", "2025"], ["A car maker", "2024"]].map(([n, y]) => `<li data-reveal="copy">${n}<span>${y}</span></li>`).join("") + `<li class="more" data-reveal="copy"><a href="#contact">Full archive on request &rarr;</a></li>`;
  const rv = $("#reel"); rv.src = new URL("../../assets/clips/bust_turn.mp4", import.meta.url).href; rv.poster = new URL("../../assets/clips/bust_turn_poster.webp", import.meta.url).href;
  new IntersectionObserver(([e]) => (e.isIntersecting && !reducedMotion ? rv.play().catch(() => {}) : rv.pause())).observe(rv);
  await fitline($("#wm"), { weight: 400, tracking: 0, animate: false });
  await scheduler(document, { step: 90, cap: 8 });
  await counter(document, { format: "plain", "pad-to": 2 });
  await slats(document, { "strip-colour": "#0D0D0B", "cta-colour": "#0D0D0B", "cta-slat-width": 5.2 });
  if (!reducedMotion) await smooth(null, { multiplier: .12 });
  window.__demoReady = true;
}
main();
