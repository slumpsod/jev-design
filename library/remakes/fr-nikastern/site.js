// Vera Holm: our remake of a one-hue art-director portfolio read through screen glass (studied: fr-nikastern -
// study only; none of its code, copy, photographs, fonts or marks). Built from library parts; photos are picsum
// placeholders from the kit catalogue.
import { reducedMotion } from "../../demo-kit/kit.js";
import { mount as glass } from "../../features/crt-glass-overlay/feature.js";
import { mount as grain } from "../../features/generated-grain-tile/feature.js";
import { mount as roll } from "../../features/roll-word-pair-hover/feature.js";
import { mount as dot } from "../../features/velocity-sized-dot-cursor/feature.js";
import { mount as ticket } from "../../features/notched-ticket-pill/feature.js";
import { mount as wordmark } from "../../features/full-width-wordmark-band/feature.js";
import { mount as rise } from "../../features/masked-line-rise/feature.js";
import { mount as appear } from "../../features/perspective-lift-appear/feature.js";
import { mount as smooth } from "../../features/smooth-scroll-lerp/feature.js";

const $ = (s) => document.querySelector(s), P = (id, w, h) => `https://picsum.photos/id/${id}/${w}/${h}`;
const SVC = [
  ["Campaigns", "05", 1027, "Campaign ideas for knitwear, jewellery and skin care, from the first sketch to the last print.", ["Concept", "Casting", "Image-making", "Art direction"]],
  ["Editorial", "03", 978, "Stories for magazines and lookbooks, where the clothes carry the plot and the light keeps time.", ["Story", "Styling brief", "Shoot", "Layout"]],
  ["Art Direction", "02", 823, "One person holding the idea while a crew of ten makes it - on set, in the edit and at the printer.", ["Direction", "Crew", "Set", "Post"]],
  ["Image-making", "02", 1014, "Stills made alone, small and fast: test shoots, covers and the image a launch needs at short notice.", ["Stills", "Retouch", "Colour", "Delivery"]],
];

async function main() {
  // copy that must exist before the rigs measure it
  $("#portrait").src = P(1027, 600, 460);
  $("#thumbs").innerHTML = [21, 978, 1014].map((id) => `<img src="${P(id, 80, 80)}" alt="">`).join("");
  const W = [["Red Hour", "Campaigns", 21], ["Fog Room", "Editorial", 978], ["Band", "Editorial", 1014], ["Night Shift", "Campaigns", 823], ["Hangers", "Image-making", 535], ["Last Light", "Art Direction", 550]];
  $("#cards").innerHTML = W.map(([t, c, id], i) => `<li data-appear><a href="#index" data-cursor-host="label" data-cursor-label="View case"><img src="${P(id, 600, 800)}" alt="" loading="${i < 3 ? "eager" : "lazy"}"><p class="meta">${t}<span class="mono">${c} [2025]</span></p></a></li>`).join("");
  $("#svc-list").innerHTML = SVC.map(([n, c], i) => `<li><button type="button" role="tab" aria-selected="${i === 0}" data-i="${i}"><span class="mono"><i></i>[ 0${i + 1} ]</span><span class="mono">${c}</span><b>${n}</b></button></li>`).join("");
  const pick = (i) => {
    const [, c, id, what, del] = SVC[i]; const img = $("#svc-img");
    img.style.opacity = 0; setTimeout(() => { img.src = P(id, 900, 1000); img.onload = () => (img.style.opacity = 1); }, img.src ? 180 : 0);
    $("#svc-tag").textContent = `${c} projects`; $("#svc-what").textContent = what; $("#svc-del").innerHTML = del.map((d) => `<li>${d}</li>`).join("");
    document.querySelectorAll("#svc-list button").forEach((b) => b.setAttribute("aria-selected", b.dataset.i == i));
  };
  $("#svc-list").addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) pick(+b.dataset.i); });
  $("#svc-list").addEventListener("pointerover", (e) => { const b = e.target.closest("button"); if (b && b.getAttribute("aria-selected") !== "true") pick(+b.dataset.i); });
  pick(0);
  const R = [["Red Hour", "Campaigns", "2025"], ["Fog Room", "Editorial", "2025"], ["Band", "Editorial", "2025"], ["Night Shift", "Campaigns", "2025", 823], ["Hangers", "Image-making", "2024"], ["Last Light", "Art Direction", "2024"], ["Field Notes", "Editorial", "2024"], ["Low Sun", "Campaigns", "2024", 996], ["Glass", "Image-making", "2023"], ["Second Skin", "Campaigns", "2023"], ["Quiet Coat", "Art Direction", "2023"], ["Morning Run", "Campaigns", "2023", 1009]];
  $("#rows").innerHTML = R.map(([t, c, y, ph], i) => `<li><a href="#index" data-cursor-host="label" data-cursor-label="View case"><span class="mono">[ ${String(i + 1).padStart(2, "0")} ]</span><span class="t">${t}</span><span class="mono c">${c}</span><span class="mono y">${y}</span></a></li>${ph ? `<li class="ph" data-appear><figure><img src="${P(ph, 1600, 920)}" alt="" loading="lazy"><span class="tag mono">${c}</span></figure><p class="mono">[ ${String(i + 1).padStart(2, "0")} ] ${t} - ${c}, ${y}</p></li>` : ""}`).join("");
  const menu = $("#menu"), mb = $(".menu"); mb.addEventListener("click", () => { menu.hidden = !menu.hidden; mb.setAttribute("aria-expanded", !menu.hidden); });
  const tick = () => { $("#clock").textContent = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Europe/Brussels" }).format(new Date()); };
  tick(); setInterval(tick, 15000);

  // library parts
  await ticket(document, { "pill-height": 32, "pill-radius": 3, "notch-size": 6, "label-size": 13, "hover-mode": "invert" });
  await roll(document, { "roll-time": 260, "roll-easing": "spring" });
  await wordmark($("#name"), { "split-halves": "two-columns", "half-tone": true, "tone-half-colour": "#D32116", "ink-colour": "#151111", "fit-width-share": .92, "max-size": 250, weight: 700, tracking: -5, "line-height": .78, drop: 1.12, animation: "mask-rise", "rise-skew": -16, stagger: 120 });
  await wordmark($("#wm"), { "fit-width-share": .98, "max-size": 320, weight: 700, tracking: -5, fill: "tone", "tone-half-colour": "#2a2120", animation: "letter-stagger", stagger: 45, "rise-skew": -12 });
  await rise(document, { "rise-from": 120, stagger: .08 });
  await appear(document, { targets: "[data-appear]", preset: "lift-up", lift: 110, "appear-duration": .9, stagger: 90 });
  await dot(document, { "dot-colour": "#151111", "accent-colour": "#EA2A1E", label: "View case" });
  await grain(document, { opacity: .12, contrast: 40, "tile-size": 180, seed: 7 });
  await glass(document, { "warp-strength": 35, "glow-strength": 20, "colour-glow": 50, "vignette-tint": "#22160a", glitch: true, "glitch-interval": 25 });
  if (!reducedMotion) await smooth(null, { multiplier: .12 });
  window.__demoReady = true;
}
main();
