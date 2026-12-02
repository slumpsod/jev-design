// library/remakes/rolfjensen/site.js - one screen: a chrome head for an o. Everything moving is a library feature.
import { asset, MODELS, ready, reducedMotion } from "../../demo-kit/kit.js";
import { mount as gate } from "../../features/webfont-text-gate/feature.js";
import { mount as nav } from "../../features/mono-nav-dot-strip/feature.js";
import { mount as hero } from "../../features/pointer-steered-glb-hero/feature.js";
import { mount as ripple } from "../../features/click-ripple-wobble/feature.js";
import { mount as morph } from "../../features/material-chrome-morph/feature.js";
import { mount as sparks } from "../../features/spark-arc-burst/feature.js";
import { mount as line } from "../../features/tracked-line-word-stagger/feature.js";
import { mount as toast } from "../../features/full-bleed-action-toast/feature.js";
import { mount as drive } from "../../features/keyboard-steered-scene/feature.js";

const $ = s => document.querySelector(s), stage = $(".stage"), word = $(".word"), hole = $(".hole"), M = n => asset(MODELS[n]);
const WORK = [["Proofing Drawer", "Furniture"], ["The Slow Oven", "Film"], ["Crumb Index", "Type"], ["Nine Small Tables", "Pictures"], ["Second Breakfast", "Game"]];
const ABOUT = ["Loaf is one person, two ovens", "and a desk by the window.", "Mornings are for bread.", "The rest is drawing, filming", "and building things that rise."];

await gate(document.body, { faces: ["italic 400 1em 'Libre Caslon Text'", "400 1em 'IBM Plex Mono'"], cap: 1500, reveal: "fade", "reveal-time": 0.9 });
const strip = await nav(stage, { items: [{ text: "Home" }, { text: "About" }, { text: "Work" }, { text: "Games" }], statement: "Bread since 2014", "end-label": "Contact", "end-href": "#contact", font: "var(--mono)", size: 15, gap: 24 });
await line($(".caption"), { lines: ["Baking, drawing, moving pictures.", "A warm, slightly crumbly record of everything made here."], size: 16, font: "var(--body)", "line-height": 1.75, start: "event", "start-event": "type:in", stagger: 0.045, arrival: "blur", blur: 8, duration: 1 });
await document.fonts.ready; document.dispatchEvent(new Event("type:in"));

// the head stands exactly where the missing letter is
function seat() { const b = stage.getBoundingClientRect(), r = hole.getBoundingClientRect(), w = word.getBoundingClientRect(), fs = parseFloat(getComputedStyle(word).fontSize), H = b.height; return { fit: fs * 1.14 / H, "offset-x": (r.left + r.width / 2 - b.width / 2) / H, "offset-y": (H / 2 - (w.top + fs * 0.46)) / H, "prop-band": b.width < 700 ? 0.76 : 0.79, "prop-size": b.width < 700 ? 0.12 : 0.16 }; }
// a tail runs from the foot of the L, under the head, and up into the f
function swash() { const w = word.getBoundingClientRect(), fs = parseFloat(getComputedStyle(word).fontSize), P = (x, y) => `${(x * fs).toFixed(1)} ${(y * fs).toFixed(1)}`; $(".swash").setAttribute("viewBox", `0 0 ${w.width} ${w.height}`); $(".swash path").setAttribute("d", `M${P(0.46, 0.83)} C${P(0.66, 1.34)} ${P(1.26, 1.42)} ${P(1.565, 1.04)} C${P(1.26, 1.28)} ${P(0.8, 1.22)} ${P(0.52, 0.82)} Z`); }
swash();
const props = [["apple", "Apple cake", 0.8], ["duck", "Second Breakfast", 1], ["camera", "The Slow Oven", 1], ["cat", "Management", 1.1], ["horse", "Deliveries", 1.1]].map(([m, label, size]) => ({ model: M(m), label, size }));
const head = await hero(stage, { model: M("bust"), "cut-below": 0.53, ...seat(), face: 0, "yaw-range": 38, "pitch-range": 22, "idle-sway": 0.2, "env-intensity": 1, "key-light": 1.6, props, "prop-gap": 0.5, "prop-speed": 0.02, enter: "grow", "aria-label": "A chrome head that turns to look at the pointer" });
await morph(stage, { hero: head, trigger: "press", start: "changed", colour: "#dfe3ea", roughness: 0.05, "in-time": 1.5, "out-time": 1.2 });
await ripple(stage, { hero: head, "ring-amplitude": 0.035, "wobble-amplitude": 0.018 }); await sparks(stage, { hero: head, "spark-count": 220, "ember-colour": "#b91c1c" });
addEventListener("resize", () => { swash(); head.update(seat()); });

// the other rooms
const note = await toast(document.body, { plate: "#0c0c0c", ink: "#f9f9f9", font: "var(--serif)", weight: 400, enter: "from-press", triggers: "[data-toast]", tracking: -0.03 });
$("#work ol").innerHTML = WORK.map(w => `<li><a href="#work"><span>${w[0]}</span><span>${w[1]}</span></a></li>`).join("");
let game = null, about = null, back = null, open = null; const score = $(".score"), again = $(".again");
const tally = () => { const s = game?.state(); if (s && s.total) { const t = `${s.got} of ${s.total}` + (s.running || s.over ? `, ${Math.ceil(s.left)} s` : ""); if (score.textContent !== t) score.textContent = t; } if (open === "games") requestAnimationFrame(tally); };
function shut(home = true) { if (!open) return; $("#" + open).hidden = true; open = null; stage.inert = false; if (home) { strip.select(0); back?.focus?.({ preventScroll: true }); } }
async function show(id, i) {
  shut(false); const s = $("#" + id); open = id; back = document.activeElement; s.hidden = false; stage.inert = true; strip.select(i);
  s.animate(reducedMotion ? [{ opacity: 0 }, { opacity: 1 }] : [{ clipPath: "inset(100% 0 0 0)" }, { clipPath: "inset(0 0 0 0)" }], { duration: reducedMotion ? 200 : 900, easing: "cubic-bezier(.7,0,.2,1)" }); s.querySelector(".shut").focus({ preventScroll: true });
  if (id === "about") { if (about) about.play(); else about = await line($("#about .lines"), { lines: ABOUT, size: 78, arrival: "mask", split: "line", "line-height": 1.16, tracking: -0.02, font: "var(--serif)", start: "now", delay: 0.4, stagger: 0.12 }); }
  if (id === "games") { again.hidden = true; if (!game) game = await drive(s, { player: M("duck"), "player-size": 1.5, pickup: M("apple"), "pickup-size": 0.7, obstacles: [{ model: M("cat"), size: 2.4, n: 3 }, { model: M("horse"), size: 2.6, n: 2 }, { model: M("bust"), size: 2.4, n: 2 }], "floor-colour": "#e9b872", "sky-colour": "#e9b872", "line-colour": "#7a3a00" }); else game.reset(); if (!game.ok) score.textContent = "This one needs 3D"; tally(); }
}
document.addEventListener("nav:pick", e => { e.preventDefault(); const i = e.detail.index; i ? show(["", "about", "work", "games"][i], i) : shut(); });
document.querySelectorAll(".shut").forEach(b => b.addEventListener("click", () => shut())); addEventListener("keydown", e => e.key === "Escape" && shut());
document.addEventListener("click", async e => {
  const c = e.target.closest('a[href="#contact"]'), from = { x: e.clientX, y: e.clientY }; if (e.target.closest("#work a")) { e.preventDefault(); note.say("Still proving", { from }); } if (!c) return;
  e.preventDefault(); let ok = true; try { await navigator.clipboard.writeText("hello@loaf.example"); } catch { ok = false; } note.say(ok ? "Address copied" : "hello@loaf.example", { from });
});
for (const t of ["win", "lose"]) document.addEventListener("scene:" + t, () => { again.textContent = t === "win" ? "Every apple. Again" : "Out of time. Again"; again.hidden = false; });
again.onclick = () => { again.hidden = true; game.reset(); };
ready();
