// Ada Brandt: our remake of a Swiss-minimal designer portfolio (studied: fr-mondragon4 - study only; none of its code,
// copy, photographs, fonts or marks). Built from library parts; photos are picsum placeholders from the kit catalogue.
import { reducedMotion } from "../../demo-kit/kit.js";
import { mount as ring } from "../../features/css-3d-card-ring/feature.js";
import { mount as micro } from "../../features/micro-data-columns/feature.js";
import { mount as ticker } from "../../features/edge-dissolve-ticker-strip/feature.js";
import { mount as deck } from "../../features/dated-media-card-deck/feature.js";
import { mount as wave } from "../../features/raymarch-wave-band/feature.js";
import { mount as kinetic } from "../../features/kinetic-globe-ring-type/feature.js";
import { mount as scramble } from "../../features/scramble-decode-headline/feature.js";
import { mount as appear } from "../../features/perspective-lift-appear/feature.js";
import { mount as smooth } from "../../features/smooth-scroll-lerp/feature.js";

const $ = (s) => document.querySelector(s), P = (id, w, h) => `https://picsum.photos/id/${id}/${w}/${h}`;
async function main() {
  $("#me").src = P(1005, 240, 240); $("#c1").src = P(1067, 1200, 800); $("#c2").src = P(1062, 1200, 800); $("#desk").src = P(1, 400, 400);
  await micro(document, { "label-size": 15, "figure-size": 15, "label-tone": "#000000", "figure-tone": "#000000", "clock-zone": "Europe/Copenhagen", "clock-suffix": "CET" });
  await ring($("#rotor"), { cards: [[1027, "Portrait series"], [1036, "Harbour"], [996, "Low sun"], [1014, "Band"], [550, "Last light"], [1009, "Sky study"]].map(([id, t]) => ({ src: P(id, 520, 560), title: t, href: "#cases" })), "card-count": 6, "card-width": 330, "card-height": 360, layout: "paddle", "paddle-offset": .42, "ring-tilt": 66, "ring-roll": -48, "ring-tip": 0, "spin-period": 30, perspective: 6000, "front-label": false, "edge-fade": 1, "click-through-opacity": .2, "card-shadow": "none", "corner-roundness": 0 });
  await scramble($("#role"), { duration: 1.2, delay: .2 });
  await ticker($("#ticker"), { items: [[1015, "Tidewater", "Booking, 2025"], [1018, "North pier", "Identity, 2025"], [1025, "Quiet type", "Typeface, 2024"], [1039, "Orchard", "App, 2024"], [1043, "Signal", "Site, 2024"], [1048, "Paper Co", "Packaging, 2023"], [1069, "Mark", "Logo, 2023"], [1084, "Fieldwork", "Print, 2022"]].map(([id, title, note]) => ({ src: P(id, 560, 360), title, note })), "item-width": 280, "item-height": 180, "travel-speed": 30, "fade-width": 14, "fade-colour": "#f4f4f4" });
  await deck($("#deck"), { cards: [[1033, "Jun 23, 2026", "Design, Trends, AI", "Calmer interfaces in 2026"], [1060, "May 02, 2026", "Product, Craft", "Prototypes that ship"], [1074, "Mar 11, 2026", "Brand, Type", "Notes on a small type system"]].map(([id, date, tags, title]) => ({ src: P(id, 700, 520), date, tags, title, href: "#insights" })), "cards-per-row": 3, gutter: 10, "plate-drop": 52 });
  await wave($("#wave"), { "ground-colour": "#f4f4f4", "colour-1": "#7fd7e8", "colour-2": "#0039ff", "colour-3": "#ca6f90", "top-fade": 14, elevation: .32, "wave-height": .3, "wave-frequency": 1.2, "strand-density": 40, "strand-strength": .6, "fog-strength": .5 });
  await kinetic($("#ring"), { mode: "ring", radius: 330, focal: 940, "spin-speed": .3, tilt: -16, "echo-count": 0, "depth-fade": .2, "back-mirror": false });
  await appear(document, { targets: "[data-appear]", preset: "scale-up-half", "appear-duration": .9, stagger: 80 });
  const bar = $("#bar"); addEventListener("scroll", () => bar.classList.toggle("on", scrollY > 700), { passive: true });
  if (!reducedMotion) await smooth(null, { multiplier: .12 });
  window.__demoReady = true;
}
main();
