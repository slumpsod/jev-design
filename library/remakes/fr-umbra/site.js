// Ostra: our remake of a one-screen studio page with a point-cloud object and a telemetry overlay (studied: fr-umbra -
// study only; none of its code, copy, pictures, fonts or marks). The object is our own procedural shape, not a picture.
import { mount as solid } from "../../features/particle-image-solid/feature.js";
import { mount as callouts } from "../../features/geometry-readout-callouts/feature.js";
import { mount as index } from "../../features/name-year-index-columns/feature.js";
import { mount as words } from "../../features/tracked-line-word-stagger/feature.js";

const $ = (s) => document.querySelector(s);
async function main() {
  const cloud = await solid($("#stage"), { images: ["shape:slab-ring:8", "shape:rounded-cross", "shape:pebble"], points: 120000, "points-phone": 40000, fill: 0.8, "point-size": 1.5, "wall-depth": 0.42, "alt-text": "A ring of rounded slabs drawn with points; click to change the shape", transition: "sweep", interval: 7, "rest-yaw": 14, "rest-pitch": -26 });
  if (cloud.ok) await callouts($("#stage"), { source: cloud.source, "marker-count": 8, "label-size": 11, colour: "#f0f0ec", "count-colour": "#9d9d9d" });
  await index($("#ix"), { items: [{ name: "Kestrel launch film", year: "2026" }, { name: "Morrow riding wear", year: "2026" }, { name: "Ilse kitchen tools", year: "" }, { name: "Brightwater annual report", year: "" }], "archive-label": "All work", size: 12, tracking: 0.04, "row-gap": 6, "column-gap": 60, "max-width": 440, reveal: "rise" });
  await words($("#st"), { split: "word", arrival: "rise", start: "now", case: "uppercase", size: 58, font: "inherit", colour: "inherit", duration: 0.9, stagger: 0.05, "line-height": 0.98 });
  window.__demoReady = true;
}
main();
