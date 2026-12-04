// Noor Veld: our remake of a black editorial portfolio with a cut-out trail (studied: fr-justin - study only; none
// of its code, copy, cut-outs, media or marks). Built from library parts; the trail stamps CC0 kit cut-outs.
import { cutouts, asset, reducedMotion } from "../../demo-kit/kit.js";
import { mount as trail } from "../../features/cursor-image-trail/feature.js";
import { mount as wordmark } from "../../features/svg-fit-line-wordmark/feature.js";
import { mount as filmstrip } from "../../features/overflowing-media-card-row/feature.js";
import { mount as underline } from "../../features/underlay-rule-link-hover/feature.js";
import { mount as fade } from "../../features/scroll-target-linked-fade/feature.js";
import { mount as glass } from "../../features/frosted-pill-glass-cta/feature.js";
import { mount as appear } from "../../features/perspective-lift-appear/feature.js";
import { mount as smooth } from "../../features/smooth-scroll-lerp/feature.js";

const $ = (s) => document.querySelector(s);
async function main() {
  await glass(document, { height: 46 });
  await underline(document, { targets: "#bar nav a, .cols2 a" });
  for (const id of ["#word-top", "#word-seam", "#word-mid", "#word-foot"]) await wordmark($(id), { animate: id !== "#word-top", rise: 400 });
  // the trail: kit cut-outs, kept on stage until the stack is full, then the oldest goes
  const objs = await cutouts({ ids: ["boombox", "ukulele_01", "gamepad", "rubber_duck_toy", "lemon", "camera_01", "vintage_lighter", "alarm_clock_01", "croissant", "baseball_01", "lightbulb_led", "portable_cassette_player"] }).catch(() => []);
  await trail($("#stage"), { images: objs.map((o) => o.src), "image-count": objs.length, spacing: 105, "pool-size": 30, "tile-size": 240, "visible-for": 600000, "out-duration": 500, blur: 0, tilt: 10, grain: 0, "tile-assets": "cutouts", "hide-cursor": false, "trail-region": "one-layer" });
  const W = [["Walker", "Moving people, not just products", 1011, .667], ["Harbourline", "A ferry line, rebranded", 1036, 1.5], ["Field Office", "Type for a planning studio", 1067, .667], ["Gaugeworks", "Instruments you can read", 1062, 1.5, "screen_scope"], ["Daily Slate", "A newsroom's new voice", 1033, .667, "screen_roll"], ["Tidewater", "Booking for small harbours", 1015, 1.5, "screen_tide"], ["Kiln & Co", "Ceramics, online", 1060, .667], ["Marble Room", "A gallery's identity", 1074, 1.5, "bust_turn"]];
  await filmstrip($("#row"), { cards: W.map(([title, note, id, r, clip]) => ({ title, note, ratio: r, src: `https://picsum.photos/id/${id}/${r > 1 ? "900/600" : "600/900"}`, clip: clip ? asset(`clips/${clip}.mp4`) : "", href: "#work" })), "card-height": Math.min(600, innerHeight * .62), gutter: 32, "row-offset": 32, motion: "drag" });
  const A = [[1003, "Poster", "2025"], [1018, "Spread", "2025"], [1025, "Signage", "2024"], [1039, "Packaging", "2024"], [1043, "Type", "2024"], [1048, "App", "2023"], [1069, "Mark", "2023"], [1084, "Print", "2022"]];
  $("#grid").innerHTML = A.map(([id, a, y]) => `<li data-appear><figure><img src="https://picsum.photos/id/${id}/600/750" alt="" loading="lazy"><figcaption>${a}<span>${y}</span></figcaption></figure></li>`).join("");
  await fade(document, { start: .95, end: .35, drift: 40 });
  await appear(document, { targets: "[data-appear]", preset: "slide-only", lift: 90, "appear-duration": 1, stagger: 100 });
  if (!reducedMotion) await smooth(null, { multiplier: .1 });
  window.__demoReady = true;
}
main();
