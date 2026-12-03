// Coldstow: one window, five stops. Every effect is a library module; this file only says what stands where.
import { asset, MODELS, ready } from "../../demo-kit/kit.js";
import { mount as rigMount } from "../../features/scene-timeline-scroll-rig/feature.js";
import { mount as land } from "../../features/noise-terrain-horizon/feature.js";
import { mount as blocks } from "../../features/block-assembly/feature.js";
import { mount as iceMount } from "../../features/ice-transmission-material/feature.js";
import { mount as glow } from "../../features/pointer-proximity-surface-glow/feature.js";
import { mount as post } from "../../features/bloom-dof-post-chain/feature.js";
import { mount as callouts } from "../../features/geometry-readout-callouts/feature.js";
import { mount as type } from "../../features/msdf-scene-type/feature.js";
import { mount as sound } from "../../features/muted-ambient-scroll-audio/feature.js";

const stage = document.querySelector(".stage"), nav = document.querySelector(".stops"), phone = innerWidth < 700;
const Y = i => i * 26, items = [
  { model: "duck", name: "Bath duck", date: "04.11.2019", seed: 11, size: 0.5, note: "Floats. Still." },
  { model: "cat", name: "Concrete cat", date: "17.02.2021", seed: 6, size: 0.58, note: "Never asked to be moved." },
  { model: "bust", name: "Uncle Aurel", date: "29.08.2023", seed: 23, size: 0.7, note: "He will want his hat back." },
];
const g = await rigMount(stage, {
  stations: [
    { name: "Entrance", pos: [0, 2.7, 14.6], look: [0.25, 1.8, 0], fov: 34, fog: 0.016, via: [2.5, 14, 13] },
    ...items.map((d, i) => ({ name: d.name, pos: [i % 2 ? -0.6 : 0.6, Y(i + 1) + 0.2, 9.2], look: [0, Y(i + 1), 0], fov: 34, fog: 0.012, via: [i % 2 ? 4 : -4, Y(i + 1.5), 10] })),
    { name: "The ring", pos: [1.5, Y(4) - 1, 8.2], look: [0.25, Y(4) + 0.15, 0], fov: 40, fog: 0.014 },
  ],
  background: "#a0a5b1", "env-intensity": 0.28, "look-x": 0.3, "look-y": 0.16, length: 1100, roll: 2, "portrait-pull": 2.3,
});
if (!g.ok) { document.body.classList.add("is-ready"); ready(); }
const ground = await land(null, { rig: g, stations: [0], "sky-low": "#a7acb9", "sky-top": "#7b8292", "sky-glow": 0.3, rough: 0.85, ridge: 15, "ridge-start": 11, "ridge-scale": 0.022, "ridge-sharp": 1, sun: 1.35, "sun-angle": 20, "sun-height": 30, clearing: 3.2, "clearing-soft": 9, rock: "#3a404c", drift: "#a3abbb", "drift-amount": 0.5, "drift-softness": 0.6, bump: 1.2, seed: 5 });
const dome = await blocks(null, { rig: g, station: 0, gap: 0.1, colour: "#727884", frost: 0.3, "core-light": 12, "open-top": 1.25 });
const ice = []; let ring = null;
const lamp = await glow(null, { rig: g, materials: [dome.material], meshes: () => (g.travel < 2 ? dome : ring || dome).blocks.map(b => b.m), strength: 0.7, radius: 1.5 });
const two = (n, w = 2) => Math.abs(n).toFixed(2).padStart(w + 3, "0");
const tag = [];
items.forEach((d, i) => {
  const y = Y(i + 1), s = i + 1, flip = i % 2 ? -1 : 1, T = g.T;
  tag.push({ station: s, side: flip < 0 ? "right" : "left", rise: 90, at: [-0.75 * flip, y + 1.15, 0.6], lines: [`STORED_ITEM_0${s}`, d.name.toUpperCase()] });
  tag.push({ station: s, side: flip < 0 ? "left" : "right", rise: 10, at: () => new T.Vector3(1 * flip, y + 0.75, 0.4), lines: [() => `TEMP  -${two(18 + Math.sin(g.time * 0.7 + i) * 0.6 - (ice[i]?.melted ? 14 : 0))}`, () => `TILT  +${two(Math.abs(g.camera.position.x) * 4)}`] });
  tag.push({ station: s, side: flip < 0 ? "left" : "right", rise: -90, at: [0.85 * flip, y - 0.7, 0.6], lines: [`IN ${d.date}`, () => ice[i]?.melted ? "CLICK TO FREEZE" : "CLICK TO THAW", () => ice[i]?.melted ? d.note : ""], onclick: () => ice[i]?.melt() });
});
// five blocks that face the front, a course or two apart
const picks = dome.blocks.map((b, i) => [i, b.pos]).filter(([, p]) => p.z > 1.2 && p.x > -1.7 && p.x < 0.75 && p.y > 0.4 && p.y < 2.2 && Math.hypot(p.x, p.z) < 2.6).sort((a, b) => a[1].y - b[1].y || a[1].x - b[1].x).filter((_, i, l) => i % Math.max(1, Math.floor(l.length / 5)) === 0).slice(0, 5).map(p => p[0]);
const front = () => { const p = dome.points(); return picks.map(i => p[i]); };
await callouts(null, { rig: g, points: front, station: 0, links: 2, "link-length": 2.6, "line-opacity": 0.75, numbers: 1, "hide-behind": 1, "pointer-lines": 2 });
await callouts(null, { rig: g, station: -1, points: () => { const i = Math.round(g.travel) - 1; return i >= 0 && i < 3 ? ice[i]?.points() || [] : []; }, "point-cap": 14, links: 1, "link-length": 1.4, numbers: 0.3, number: "distance", labels: tag, "label-size": phone ? 15 : 17, "label-gap": 130, "label-edge": phone ? 16 : 40 });
const far = (t, x, y, z, s, size, soft = 1) => ({ text: t, at: [x, y, z], size, soft, station: s, opacity: 0.4, weight: 700, as: "p" });
await type(null, { rig: g, blocks: [
  { text: "COLDSTOW", as: "h1", face: "Unbounded", weight: 800, size: 30, phone: 24, x: phone ? 20 : 48, y: phone ? 24 : 44 },
  { text: "Est. under a tarpaulin, 2019\nAll rights thawed on request", size: 16, phone: 15, x: phone ? 20 : 48, y: phone ? 70 : 104, station: 0 },
  { text: "//////  Cold storage", align: "right", weight: 700, pin: "right top", size: 16, x: 48, y: 48, phone: 0, station: 0 },
  { text: "We keep objects on ice until\ntheir owners are ready to look\nat them again.", align: "right", pin: "right top", size: 16, x: 48, y: 84, phone: 0, station: 0 },
  { text: "Scroll down to discover.", pin: "left bottom", size: 16, x: phone ? 20 : 48, y: 92, station: 0, onclick: () => g.go(1) },
  { text: "Put something on ice", href: "mailto:hello@coldstow.example", pin: "right bottom", size: 30, phone: 22, x: phone ? 20 : 48, y: phone ? 100 : 44, weight: 700, station: 4 },
  ...items.flatMap((d, i) => [far(`SHELF 00 ${i + 4}1 22`, -3.6, Y(i + 1) + 1.5, 2.6, i + 1, 0.34), far(`0${i + 1}_HOLD`, 2.2, Y(i + 1) - 1.9, 4, i + 1, 0.42), far(`-18.${i}4`, -2.9, Y(i + 1) - 1.5, 3, i + 1, 0.4)]),
], glow: 0.55, "glow-size": 0.5 });
const dots = document.createElement("div"); dots.className = "dots"; dots.style.background = "radial-gradient(circle, rgba(255,255,255,.75) 1px, transparent 1.4px) 0 0 / 66px 66px"; stage.append(dots);
const snd = await sound(stage, { progress: () => g.travel, mixes: [[0.9, 0.3, 0.15], [0.35, 0.5, 0.7], [0.3, 0.6, 0.7], [0.3, 0.6, 0.6], [0.2, 0.9, 0.4]], inset: phone ? 20 : 48, size: 16, "label-off": "Sound: Off", "label-on": "Sound: On" });
const lens = await post(null, { rig: g, blur: 0.45, bloom: 0.5, "bloom-threshold": 0.9, "per-station": [{ blur: 0.12, range: 7, bloom: 0.36, "bloom-threshold": 0.85, fringe: 0.15 }, { bloom: 0.25 }, { bloom: 0.25 }, { bloom: 0.25 }, { bloom: 0.5, "bloom-threshold": 0.8, blur: 0.25 }] });
g.knobs.stations.forEach((s, i) => { const b = document.createElement("button"); b.type = "button"; b.setAttribute("aria-label", s.name); b.onclick = () => g.go(i); nav.append(b); });
const mark = i => { [...nav.children].forEach((b, j) => b.setAttribute("aria-current", String(i === j))); dots.classList.toggle("on", i > 0 && i < 4); };
stage.addEventListener("rig:station", e => mark(e.detail.index)); mark(0);
stage.addEventListener("ice:melt", () => snd.note(3, 0.2));
window.site = { g, dome, ice, ground, snd };
document.body.classList.add("is-ready"); dome.replay();
// the rest arrives while the dome puts itself together, one thing at a time, with its shaders built off to the side
const warm = async () => { const r = g.renderer, was = r.getRenderTarget(); r.setRenderTarget(lens.composer.renderTarget1); const p = r.compileAsync(g.scene, g.camera); r.setRenderTarget(was); await p.catch(() => 0); };
await new Promise(f => setTimeout(f, matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 3400));
for (const [i, d] of items.entries()) { ice[i] = await iceMount(null, { rig: g, at: [0, Y(i + 1), 0], station: i + 1, size: 1.5, seed: d.seed, inside: asset(MODELS[d.model]), "inside-colour": "#6c7890", "inside-size": d.size, "deep-colour": "#a9bcd8" }); await new Promise(f => setTimeout(f, 60)); }
ring = site.ring = await blocks(null, { rig: g, station: 4, shape: "ring", radius: 3.1, rings: 3, at: [0, Y(4), 0], turn: -8, colour: "#6b7382", frost: 0.25, gap: 0.09, "edge-glow": 0.55, "core-light": 5, "scroll-open": 1, spin: 0.03 });
lamp.update({ materials: [dome.material, ring.material] });
await iceMount(null, { rig: g, station: 4, shape: "shards", at: [0, Y(4), 0], size: 1.5, "shard-spread": 1.25, "shard-count": 26, edges: 0.8, colour: "#e8f2ff", thickness: 0.3, cracks: 0, frost: 0.1, roughness: 0.05, "env": 0.5, click: "none", turn: 0.03 });
await warm(); ready();
