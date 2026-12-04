// Mara Quist: our remake of a one-screen designer page with a ring of project cards (studied: fr-theonolan - study only;
// none of its code, copy, pictures, fonts or marks). Photos are picsum placeholders.
import { mount as ringMount } from "../../features/css-3d-card-ring/feature.js";
import { mount as wind } from "../../features/idle-wind-clock-drive/feature.js";
import { mount as rules } from "../../features/edge-rule-readout/feature.js";
import { mount as frost } from "../../features/frost-legibility-band/feature.js";
import { mount as sfx } from "../../features/synth-oscillator-sfx/feature.js";
import { mount as words } from "../../features/tracked-line-word-stagger/feature.js";

const $ = (s) => document.querySelector(s), P = (id) => `https://picsum.photos/id/${id}/960/680`;
async function main() {
  const W = [[39, "Tonearm"], [237, "Black Dog Co"], [835, "Lime House"], [1062, "Merel Skin"], [312, "Hive Honey"], [1059, "Dune Room"]];
  const host = $("#ring"), small = innerWidth < 810;
  const ring = await ringMount(host, { cards: W.map(([id, title]) => ({ src: P(id), title, href: "#top" })), "card-count": 12, layout: "arc", "card-width": small ? 300 : 480, "card-height": small ? 212 : 340, "ring-radius": small ? 520 : 820, "arc-yaw": -22, "arc-pitch": 5, perspective: 1600, "spin-period": 0, "card-shadow": "none", "corner-roundness": 0, "front-label": false, "edge-fade": 0, "drag-degrees-per-100px": 14 });
  const step = 360 / 12, drive = await wind(host, { "wind-rate": 0.25, "scroll-feed-per-px": 0.006, "feed-source": "wheel", "intro-hold": 2.6 });
  drive.onValue((v) => ring.spinTo(-v * step));
  await rules($("main"), { source: host, "edge-inset": 0, "vertical-anchor": 0.45, "label-size": 13 });
  await frost(host, { "band-height": 64, "wash-alpha": 0.4, "blur-radius": 24 });
  const snd = await sfx(document.body, { "volume-knob": false, "state-label": false, voices: ["tick"], "default-muted": true });
  let on = false; $("#snd").addEventListener("click", () => { on = !on; snd.arm?.(); snd.mute?.(!on); $("#snd").setAttribute("aria-pressed", String(on)); $("#snd span").textContent = on ? "Sound on" : "Sound off"; });
  host.addEventListener("wind:tick", () => on && snd.play?.("tick", 0.4));
  await words($("#lead"), { split: "char", arrival: "rise", start: "now", size: small ? 20 : 24, font: "inherit", weight: 500, tracking: -0.035, "line-height": 1.08, duration: 0.8, stagger: 0.008 });
  const clock = () => { $("#clock").textContent = new Date().toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }); }; clock(); setInterval(clock, 15000);
  window.__demoReady = true;
}
main();
