// library/remakes/rohith/site.js - a drawn room in a wall, one line of dots, four works, one street signal
import { inked, ready } from "../../demo-kit/kit.js";
import { mount as room } from "../../features/framed-parallax-layer-stack/feature.js";
import { mount as melt } from "../../features/grain-seam-melt/feature.js";
import { mount as marquee } from "../../features/scroll-direction-marquee/feature.js";
import { mount as cards } from "../../features/hover-variant-swap-card/feature.js";
import { mount as hotspots } from "../../features/render-hotspot-glow/feature.js";
import { mount as appear } from "../../features/perspective-lift-appear/feature.js";
import { mount as scroll } from "../../features/smooth-scroll-lerp/feature.js";

const $ = s => document.querySelector(s), all = await inked({ n: 99 }), A = Object.fromEntries(all.map(a => [a.id, a])), S = id => A[id].src;
const it = (id, x, y, w, o = {}) => ({ src: S(id), x, y, w, ...o });
const scene = [
  { depth: 0, items: [it("scene_room", -6, -6, 112, { still: true })] },
  { depth: 0.14, items: [it("scene_skateboard", 2.5, 22, 4.4, { label: "Bus fare" }), it("scene_hoop", 58, 2, 20, { label: "Meeting room" }), it("baseball_01", 50, 1.5, 6, { label: "Lunch" }), it("scene_shelf_long", 77, 25, 22, { still: true }), it("horse", 79, 9, 5.2, { label: "Second place" }), it("radio", 85, 14.6, 8, { label: "Weather, mostly" }), it("hanging_lamp", 27.5, -7, 7.6, { label: "Overtime", origin: "50% 0" }), it("phone_clock", 90, 37, 6.4, { label: "Late" }), it("frame", 84, 38, 6, { label: "Untitled, again" }), it("megaphone", 24.6, 22, 8.6, { label: "Suggestions", rot: -8 }), it("gas_mask", 69.5, 41, 3.4, { label: "Spray days" })] },
  { depth: 0.34, items: [it("ladder", 8, 33, 17, { label: "Career" }), it("cat", 13.6, 11, 7, { label: "Management" }), it("sofa", 60, 47, 33, { label: "Research" }), it("gnome", 75, 42, 5.4, { label: "Head of research" }), it("stool", 93, 50, 8, { label: "Client seat" }), it("plant", 24, 50, 13, { label: "Intern" })] },
  { depth: 0.56, items: [it("boombox", 1, 64, 17, { label: "Loud thinking" }), it("television", 64.5, 54, 15, { label: "Rough cut" }), it("box", 84, 60, 16, { label: "Package for nobody" })] },
  { depth: 0.8, items: [it("bust", 34.5, 19, 30, { label: "The boss", z: 1 }), it("round_spectacles", 41.3, 36.6, 14.3, { still: true, z: 2 })] },
  { depth: 1, items: [it("scene_desk", -6, 82, 112, { still: true }), it("books", 2, 76, 15, { label: "Read one" }), it("classic_laptop", 15, 58, 20, { label: "Deadline" }), it("vintage_video_camera", 34.5, 72, 8.4, { label: "Take nine" }), it("rubber_duck_toy", 44, 85, 5, { label: "Second opinion" }), it("gamepad", 52, 80, 11, { label: "Homework" }), it("croissant", 64, 90, 9, { label: "Payment" }), it("vintage_stapler", 73, 85, 9, { label: "Final draft" }), it("spray_cans", 77, 72, 7.6, { label: "Colour theory" }), it("desk_lamp", 83, 47, 15, { label: "Late, again" })] },
];
await scroll(null, { multiplier: 0.11 });
const stage = await room($("#room"), { scene, frame: S("scene_wall"), hole: [8.7, 0, 8, 20], ratio: 1.7, "scroll-range": 150, "look-x": 36, "look-y": 14, "idle-drift": 0.25, hover: "hop" });
const line = { text: "Keeping the bad ideas in good order", separator: "    :    ", edge: "in-flow", "drive-mode": "own-clock-loop", "clock-speed": 90, "font-size": innerWidth < 700 ? 30 : 42, case: "none", tracking: 0, "hover-slow-factor": 0.25, "edge-fade": 160, "band-height": 70, colour: "#e3e3e3" };
for (const t of document.querySelectorAll(".ticker")) await marquee(t, line);

const pc = (id, s, b, z) => ({ src: S(id), small: s, big: b, z }), P = (x, y, w, r = 0) => ({ x, y, w, r });
await cards($(".cards"), { width: 900, ratio: 2.5, gap: 130, "title-size": 34, "title-big": 50, stiffness: 380, damping: 18, cards: [
  { title: "Loud Thinking", big: "Louder Thinking", accent: "T", href: "#loud", ground: "#1d1a20", bigGround: "#d8a52c", ink: "#f4efe4", pieces: [pc("plant", P(16, 46, 15), P(10, 18, 22, -8)), pc("megaphone", P(82, 50, 20), P(92, 12, 34, 12)), pc("boombox", P(50, 52, 34), P(52, 30, 56, -4)), pc("spray_cans", P(70, 58, 10), P(78, 66, 17, 10))] },
  { title: "Second Opinion", big: "Ask the Duck", accent: "O", href: "#duck", ground: "#17191e", bigGround: "#2e7f8f", ink: "#f4efe4", pieces: [pc("magnifying_glass_01", P(22, 46, 18), P(10, 30, 30, -18)), pc("gnome", P(78, 50, 10), P(92, 20, 18, 8)), pc("rubber_duck_toy", P(50, 50, 18), P(56, 26, 36, -6)), pc("round_spectacles", P(52, 34, 16), P(60, 6, 28, 10), 9)] },
  { title: "Night Shift", big: "Still Awake", accent: "N", href: "#night", ground: "#191720", bigGround: "#6c3f86", ink: "#f4efe4", pieces: [pc("alarm_clock_01", P(20, 48, 13), P(8, 20, 24, -12)), pc("desk_lamp", P(82, 52, 13), P(94, 14, 25, 8)), pc("classic_laptop", P(52, 50, 22), P(56, 26, 40, 4)), pc("croissant", P(36, 70, 14), P(32, 58, 24, -10))] },
] });
await appear($("#work"), { targets: ".swap-cards, h2, .more", preset: "lift-up", lift: 90 });
const sig = A.scene_signal, im = $(".signal img"); im.src = sig.src; im.width = sig.w; im.height = sig.h;
const MARK = ['<path d="M4 20V9l8-5 8 5v11h-5v-6h-6v6z"/>', '<path d="M4 18 17 5l3 3L7 21l-4 1z"/>', '<path d="M3 6h18v13H3zM3 6l9 8 9-8"/>'], NAMES = [["The room", "back upstairs", "#room"], ["The work", "four of them", "#work"], ["Write", "somebody reads it", "mailto:hello@offcut.example"]];
sig.lamps.forEach((l, i) => $(".signal").insertAdjacentHTML("beforeend", `<i class="lampmark" style="left:${l[0] * 100}%;top:${l[1] * 100}%"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round">${MARK[i]}</svg></i>`));
await hotspots($(".signal"), { targets: "[data-hotspots]", parts: NAMES.map(n => n[0]), details: NAMES.map(n => n[1]), links: NAMES.map(n => n[2]), "part-rects": sig.lamps.map(l => [l[0] * 100, l[1] * 100, 16, 9.2]), "glow-colours": ["#ff2c46", "#ffb01f", "#1fffa0"], "glow-size": 2.4, "glow-strength": 1, "label-length": 110, "hint-part": "pulse-in-turn" });
await melt(document.body, { targets: "[data-melt], .signal img", melt: 130, grain: 0.14, pools: [{ x: 18, y: 110, r: 30, colour: "#e04c5b", alpha: 0.1 }, { x: 80, y: 160, r: 34, colour: "#32ad38", alpha: 0.07 }, { x: 46, y: 210, r: 30, colour: "#ffffff", alpha: 0.05 }] });
const up = $(".up"); addEventListener("scroll", () => up.classList.toggle("on", scrollY > innerHeight * 0.8), { passive: true });
window.demo = stage; ready();
