// library/remakes/k95/site.js: the works and the wiring; every effect is a library module.
import { photos, inked, cutouts, reducedMotion } from "../../demo-kit/kit.js";
import { mount as rigMount } from "../../features/scene-timeline-scroll-rig/feature.js";
import { mount as drum } from "../../features/ring-spiral-card-carousel/feature.js";
import { mount as bendPlanes } from "../../features/velocity-bend-planes/feature.js";
import { mount as wireGrid } from "../../features/perspective-wire-grid/feature.js";
import { mount as chromeSkin } from "../../features/shared-chrome-env-material/feature.js";
import { mount as voxels } from "../../features/voxel-chrome-sculpture/feature.js";
import { mount as hoverLabel } from "../../features/raycast-card-hover-label/feature.js";
import { mount as dotCursor } from "../../features/blend-difference-dot-cursor/feature.js";
import { mount as roll } from "../../features/per-char-nav-roll/feature.js";
import { mount as wave } from "../../features/scroll-velocity-rgb-wave/feature.js";

const WORKS = [["Wall road", "Two-ink print"], ["Soft hand", "Poster"], ["Window, spring", "Photography"], ["Parts, sorted", "Editorial"], ["Stripe shells", "Poster"], ["Back room", "Space"], ["Under the arch", "Two-ink print"], ["Cat by the minute", "Poster"], ["Lunch outside", "Campaign"], ["Locks", "Photography"], ["Pink hour", "Two-ink print"], ["Duck, twice", "Poster"], ["Plain camera", "Product"], ["Spokes", "Photography"], ["Second lens", "Poster"], ["Coral pier", "Two-ink print"], ["Lime, half seen", "Portraiture"], ["Round croissant", "Packaging"], ["Small sign", "Space"], ["Cold shore", "Two-ink print"]];
// posters drawn here, so the drum is not all photographs
const poster = (bg, fg, pic, word, kind) => { const c = document.createElement("canvas"); c.width = 500; c.height = 700; const x = c.getContext("2d"); x.fillStyle = bg; x.fillRect(0, 0, 500, 700); x.fillStyle = fg;
  if (kind === "stripes") { x.fillStyle = "#f6b400"; x.beginPath(); x.ellipse(130, 120, 250, 190, .5, 0, 7); x.fill(); x.beginPath(); x.ellipse(380, 600, 230, 190, .4, 0, 7); x.fill(); x.strokeStyle = fg; for (const [cx, cy, d] of [[170, 260, 1], [360, 480, -1]]) for (let i = -6; i <= 6; i++) { x.lineWidth = 17; x.beginPath(); x.ellipse(cx, cy, Math.abs(i) * 22 + 2, 165, 0, d > 0 ? Math.PI : 0, d > 0 ? Math.PI * 2 : Math.PI); x.stroke(); } }
  if (kind === "ring") { x.font = "900 46px 'Hanken Grotesk'"; for (const r of [235, 290, 345]) for (let i = 0, n = Math.round(r / 9); i < n; i++) { x.save(); x.translate(250, 330); x.rotate(i / n * 6.283); x.fillText(word[i % word.length], 0, -r); x.restore(); } }
  if (pic) { const a = pic.width / pic.height, h = kind === "ring" ? 400 : 480, w = Math.min(460, h * a), hh = w / a; x.drawImage(pic, 250 - w / 2, 350 - hh / 2, w, hh); }
  if (kind === "word") { x.font = "900 170px 'Hanken Grotesk'"; x.textAlign = "center"; x.fillText(word.slice(0, 4), 250, 150); x.fillText(word.slice(4), 250, 670); } return c; };
const img = (s) => new Promise((r) => { const i = new Image(); i.crossOrigin = "anonymous"; i.onload = () => r(i); i.onerror = () => r(null); i.src = s; });

(async () => {
  const $ = (s) => document.querySelector(s), stage = $("#stage"); await document.fonts.load("900 40px 'Hanken Grotesk'").catch(() => {});
  const cat = (category, n, seed, extra = {}) => photos({ category, n, w: 500, h: 700, seed, ...extra }).catch(() => []);
  const [people, obj, rooms, food, ink, cut] = await Promise.all([cat("portrait", 4, 3), cat("object", 4, 8), cat("interior", 4, 6), cat("architecture", 3, 2), inked({ ids: ["bust", "cat", "rubber_duck_toy"] }), cutouts({ ids: ["camera_01", "croissant"] })]);
  const [bust, catP, duck, cam, loaf] = await Promise.all([...ink, ...cut].map((c) => img(c.src)));
  const posters = [poster("#e7382b", "#fff", bust, "softhand", "word"), poster("#fff", "#1476c8", null, "", "stripes"), poster("#c33a32", "#f3c6bd", catP, "MINUTE BY MINUTE ", "ring"), poster("#f5f1e8", "#111", duck, "duckduck", "word"), poster("#ff6a1f", "#111", cam, "lenslens", "word"), poster("#7b5cff", "#fff", loaf, "LOAF LOAF ", "ring")].map((c) => c.toDataURL("image/jpeg", .9));
  // some photographs printed in one or two inks
  const inkPrint = async (ph, lo, hi) => { const im = ph && (await img(ph.src)); if (!im) return ph?.src; const c = document.createElement("canvas"); c.width = 500; c.height = 700; const x = c.getContext("2d"), s = Math.max(500 / im.width, 700 / im.height); x.filter = "grayscale(1) contrast(1.35)"; x.drawImage(im, 250 - im.width * s / 2, 350 - im.height * s / 2, im.width * s, im.height * s); x.filter = "none"; x.globalCompositeOperation = "multiply"; const gr = x.createLinearGradient(0, 0, 500, 700); gr.addColorStop(0, hi); gr.addColorStop(1, Array.isArray(lo) ? lo[1] : hi); x.fillStyle = gr; x.fillRect(0, 0, 500, 700); x.globalCompositeOperation = "lighten"; x.fillStyle = Array.isArray(lo) ? lo[0] : lo; x.fillRect(0, 0, 500, 700); return c.toDataURL("image/jpeg", .9); };
  const [p0, p1, p2, p3, a0, a1] = await Promise.all([inkPrint(people[0], "#1a0500", "#ff4a1c"), inkPrint(people[1], ["#10081e", "#3fb7ff"], "#ffb46b"), inkPrint(people[2], "#12002e", "#ff9ad5"), inkPrint(people[3], "#001a14", "#b9ff5a"), inkPrint(food[0], "#2b0a3a", "#ffa13d"), inkPrint(food[1], "#00103a", "#ff6a55")]);
  const pool = [p0, posters[0], rooms[0], obj[0], posters[1], rooms[3], a0, posters[2], rooms[1], obj[1], p2, posters[3], obj[2], rooms[2], posters[4], a1, p3, posters[5], obj[3], p1].map((p) => p?.src || p).filter(Boolean);
  const images = WORKS.map((_, i) => pool[i % pool.length]);
  $(".list").innerHTML = WORKS.map((w, i) => `<a href="#works" data-i="${i}"><img crossorigin="anonymous" loading="lazy" src="${images[i]}" alt=""><strong>${w[0]}</strong><span>${w[1]}</span></a>`).join("");

  // sheets: all works, studio, contact
  let g = null, waves = null, back = null; const open = (id) => { document.querySelectorAll(".sheet").forEach((s) => { s.hidden = s.id !== id; }); if (g) g.enabled = !id; if (id) { back = document.activeElement; $(`#${id} .close`).focus({ preventScroll: true }); if (id === "works" && !waves) wave($("#works"), { scroller: $("#works"), images: ".list img" }).then((w) => { waves = w; }); } else back?.focus?.(); };
  document.addEventListener("click", (e) => { const a = e.target.closest("[data-open]"); if (a) { e.preventDefault(); open(a.dataset.open); } if (e.target.closest(".close")) open(""); if (e.target.closest(".list a, .mark")) e.preventDefault(); }); addEventListener("keydown", (e) => { if (e.key === "Escape") open(""); });
  await roll($("#nav"), { targets: "a", "dot-colour": "#eaff1e", "dot-place": "left" }); await dotCursor(document.body, {});

  const rig = await rigMount(stage, { stations: [{ name: "room", pos: [0, 0, 14.1], look: [0, 0, 0], fov: 32.3 }], background: "#0a00c8", environment: "studio", shadows: false, "look-x": 0.06, "look-y": 0.05, breathe: 0, "portrait-pull": 1.25 });
  if (!rig.ok) { $(".nogl").hidden = false; return; }
  const bend = await bendPlanes(null, {}), grid = await wireGrid(null, { rig, "ground-colour": "#0800c9", "ground-edge": "#0a00b4", "line-colour": "#00003a", "max-opacity": 1, "line-weight": 1.5, "cell-size": 1.31 });
  const skin = await chromeSkin(null, { renderer: rig.renderer, "band-strength": .9, "band-a": "#8e93ab", "band-b": "#3a3d55", "band-c": "#e9ecff", "band-d": "#5a60a8", sky: "#c9cde0", floor: "#15172c", "env-intensity": 1.05, roughness: .07 });
  const core = await voxels(null, { rig, materials: skin, drawing: "umbrella", height: 4.5, at: [-.15, 0, 0], tilt: [.2, .5, .06], depth: 2.4, layer: .7, bevel: .1, pillow: .55, sway: .16 });
  g = await drum(null, { rig, bend, "panel-images": images, "start-angle": -.31 * .314, "climb-rate": 0 }); g.control($("#pill"));
  const label = await hoverLabel(null, { rig, panels: () => g.panels, moved: () => g.moved, "hide-idle-after": 900, "label-fill": "rgba(22,20,60,.42)", label: (p) => ({ title: WORKS[p.work][0], note: WORKS[p.work][1] }) });
  label.on((e) => { if (e.type === "pick") { open("works"); $(`.list a[data-i="${e.panel.work}"]`)?.scrollIntoView({ block: "center", behavior: reducedMotion ? "auto" : "smooth" }); } });
  let shown = 0; g.onSpin(() => { grid.set({ turn: g.turn * .35, bend: bend.h }); core.turn(.5 + Math.sin(g.turn * .55) * .35); const f = g.front(), n = f ? f.work + 1 : 1; if (n !== shown) $("#n").textContent = shown = n; });
  Object.assign(window, { page: { rig, g, core } }); await new Promise((r) => setTimeout(r, reducedMotion ? 300 : 1500)); window.__demoReady = true;
})();
