// library/remakes/studioloop/site.js: the content and the wiring; every effect is a library module.
import { photos, cutouts, clips, reducedMotion } from "../../demo-kit/kit.js";
import { mount as conveyor } from "../../features/diagonal-card-conveyor/feature.js";
import { mount as cues } from "../../features/timeline-cued-reveals/feature.js";
import { mount as sticker } from "../../features/velocity-lean-cursor-sticker/feature.js";
import { mount as seam } from "../../features/seam-tile-drift/feature.js";
import { mount as headline } from "../../features/italic-tail-headline/feature.js";
import { mount as strip } from "../../features/index-code-rule-strip/feature.js";
import { mount as appear } from "../../features/perspective-lift-appear/feature.js";
import { mount as deck } from "../../features/pinned-one-live-card-deck/feature.js";
import { mount as magnet } from "../../features/pointer-magnet-stop-motion/feature.js";
import { mount as smooth } from "../../features/smooth-scroll-lerp/feature.js";

const $ = (s) => document.querySelector(s);
const CLIENTS = [["Harbour Paper", "people"], ["Ossa Records", "people"], ["Kiln & Daughters", "people"], ["Northfield <em>Films</em>", "people"], ["Ruta Soap", "people"], ["Pale Lamp Awards 2030", "people"], ["Quiet Bank", "people"], ["Moss Hotel", "people"], ["The Long Table", "people"], ["Salt Office", "people"]];
const MARKS = [["Harbour", "700 34px Georgia, serif"], ["OSSA", "800 30px Arial, sans-serif"], ["kiln&d", "italic 600 38px Georgia, serif"], ["NORTHFIELD", "600 26px 'Courier New', monospace"], ["ruta", "700 44px 'Caveat', cursive"], ["Pale Lamp", "300 36px Georgia, serif"], ["QUIET/BANK", "700 24px Arial, sans-serif"], ["moss", "italic 400 42px Georgia, serif"]];
const SERVICES = [["Identity and naming", "brands"], ["Rooms on the internet", "sites"], ["Small printed things", "print"], ["Campaigns that keep", "film and stills"], ["Type for one client", "letters"]];

// paper things drawn here: notebooks, a print, a sticker - ours, with our own words
function paper(w, h, bg, draw, spine = 0) { const c = document.createElement("canvas"); c.width = w; c.height = h; const x = c.getContext("2d"); x.fillStyle = bg; x.fillRect(0, 0, w, h); draw(x, w, h); const g = x.createLinearGradient(0, 0, w, h); g.addColorStop(0, "rgba(255,255,255,.18)"); g.addColorStop(.5, "rgba(255,255,255,0)"); g.addColorStop(1, "rgba(0,0,0,.14)"); x.fillStyle = g; x.fillRect(0, 0, w, h); if (spine) { const s = x.createLinearGradient(0, 0, spine, 0); s.addColorStop(0, "rgba(0,0,0,.25)"); s.addColorStop(1, "rgba(0,0,0,0)"); x.fillStyle = s; x.fillRect(0, 0, spine, h); } return c; }
const serif = (x, sz, it = false) => { x.font = `${it ? "italic " : ""}300 ${sz}px Newsreader, Georgia, serif`; };
const scribble = (x, cx, cy, r, col, lw, seed = 1) => { x.strokeStyle = col; x.lineWidth = lw; x.lineCap = x.lineJoin = "round"; x.beginPath(); let s = seed; for (let i = 0; i < 260; i++) { s = s * 16807 % 2147483647; const a = i / 18, rr = r * (.55 + .45 * Math.sin(i * .37 + seed)) + (s / 2147483647 - .5) * r * .2; x.lineTo(cx + Math.cos(a) * rr * 1.2, cy + Math.sin(a) * rr); } x.stroke(); };
const PAPER = {
  cream: () => paper(520, 660, "#efece4", (x, w, h) => { x.strokeStyle = "#f2d64b"; x.lineWidth = 3; x.setLineDash([22, 18]); for (const r of [120, 190, 260]) { x.beginPath(); x.arc(w * .55, h * .5, r, 0, 7); x.stroke(); } x.setLineDash([]); x.fillStyle = "#e8401c"; serif(x, 74); x.fillText("Slow", 70, 190); serif(x, 74, true); x.fillText("brands,", 210, 330); serif(x, 74); x.fillText("tied", 90, 470); serif(x, 74, true); x.fillText("well.", 230, 590); x.strokeStyle = "#e8401c"; x.lineWidth = 2; x.beginPath(); x.moveTo(180, 210); x.lineTo(240, 260); x.lineTo(300, 240); x.stroke(); }, 22),
  sand: () => paper(500, 560, "#b8a68d", (x) => { x.fillStyle = "#3c2e24"; serif(x, 64); x.fillText("a knot", 120, 220); serif(x, 64, true); x.fillText("is just", 140, 300); serif(x, 64); x.fillText("a promise", 90, 380); x.fillRect(110, 232, 190, 3); serif(x, 30); x.globalAlpha = .6; x.fillText("— the studio", 250, 450); }),
  yellow: () => paper(420, 560, "#f3e866", (x, w, h) => { scribble(x, w * .5, h * .58, 130, "#b8b6ff", 30, 3); x.fillStyle = "#3c2e24"; serif(x, 22); x.fillText("Bight", 50, 80); serif(x, 22, true); x.fillText("notes on rope", 70, 108); }, 14),
  sticker: () => { const c = document.createElement("canvas"); c.width = 420; c.height = 300; const x = c.getContext("2d"); x.fillStyle = "#fff"; x.beginPath(); x.roundRect(10, 40, 400, 210, 105); x.fill(); x.fillStyle = "#2b190f"; serif(x, 70, true); x.save(); x.translate(205, 160); x.rotate(-.12); x.textAlign = "center"; x.fillText("tied up,", 0, 18); x.restore(); return c; },
  star: (fill = "#fe3d06", line = "#fff") => { const c = document.createElement("canvas"); c.width = c.height = 240; const x = c.getContext("2d"); x.translate(120, 120); x.beginPath(); for (let i = 0; i < 20; i++) { const r = i % 2 ? 54 : 104, a = i / 20 * Math.PI * 2; x.lineTo(Math.cos(a) * r, Math.sin(a) * r); } x.closePath(); x.fillStyle = fill; x.fill(); x.strokeStyle = line; x.lineWidth = 9; x.lineJoin = "round"; x.beginPath(); for (let i = 0; i < 16; i++) { const r = i % 2 ? 22 : 64, a = i / 16 * Math.PI * 2 + .2; x.lineTo(Math.cos(a) * r, Math.sin(a) * r); } x.closePath(); x.stroke(); return c; },
};

(async () => {
  await Promise.all([document.fonts.load("300 40px Newsreader"), document.fonts.load("italic 300 40px Newsreader"), document.fonts.load("700 40px Caveat")]).catch(() => {});
  const [objs, [clip], ppl] = await Promise.all([cutouts({ ids: ["ukulele_01", "boombox", "lemon", "lightbulb_led", "round_spectacles", "cassette_player", "vintage_flashlight", "croissant", "alarm_clock_01"] }), clips({ ids: ["helmet_alpha"] }), photos({ n: 11, category: "people", w: 900, h: 1300, seed: 7 })]);
  const o = (id) => objs.find((c) => c.id === id)?.src;
  const C = [
    { src: o("ukulele_01"), w: 360, h: 640 }, { src: PAPER.sand(), w: 470, h: 520 }, { src: PAPER.cream(), w: 500, h: 640 }, { src: PAPER.yellow(), w: 400, h: 530 },
    { src: o("lightbulb_led"), w: 330, h: 440, blink: true }, { src: o("boombox"), w: 520, h: 340 }, { src: PAPER.sticker(), w: 330, h: 240 },
    { src: o("croissant"), w: 380, h: 300 }, clip?.webm ? { src: clip.webm, w: 420, h: 420, video: true } : { src: o("cassette_player"), w: 420, h: 320 },
    { src: o("lemon"), w: 300, h: 280 }, { src: PAPER.cream(), w: 500, h: 640 }, { src: o("round_spectacles"), w: 400, h: 260 }, { src: o("alarm_clock_01"), w: 340, h: 380 },
  ].filter((c) => c.src);

  // the stage: ribbon on the clock, fan over it, the sticker on the pointer
  const tall = innerWidth < innerHeight, fan = $("#fan"), clock = await cues(fan, { "ribbon-colour": "#fe3d06", "ribbon-width": 84, loops: 3, "loop-size": .56, "art-scale": tall ? 1.1 : .64, "cue-marks": "0.2, 0.8", "intro-seconds": 1.8 });
  await conveyor(fan, { cards: C, "origin-x": 980, "origin-y": 560, "rotation-step": 12, "rotation-jitter": 8, "card-scale": tall ? .95 : .78, "step-x": tall ? 95 : 285, "step-y": tall ? 250 : 195, "card-count": tall ? 9 : 13, entrance: "drift" });
  await sticker(null, { prop: PAPER.star(), size: 96, scope: $(".stage") });
  await seam($("#seam"), { "seam-shape": "scallop", "tile-width": 60, "seam-height": 46, "tile-depth": .55, "fill-colour": "#f7f6f0", "drift-seconds": 4 });

  // the document
  await headline($(".doc"), { targets: "[data-headline]", "italic-on": "last-word", "tail-words": 1, "size-band": "clamp(2.2rem, 4.6vw, 4.4rem)", tracking: -0.03, arrival: "mask-rise", alignment: "left", "line-height": 1.62, face: "Newsreader" });
  await strip($(".doc"), { "font-size": 15, case: "upper", "rule-above": false, "rule-below": false, "separator-glyph": "rule", align: "spread-edges", colour: "#63544b", "phone-items": 2 });
  $("#portrait").src = ppl[0]?.src || ppl[0] || "";
  await deck($("#work"), { items: CLIENTS.map(([label], i) => ({ label: label.replace(/<\/?em>/g, ""), image: ppl[(i + 1) % ppl.length]?.src || ppl[(i + 1) % ppl.length], href: `#work-${i + 1}`, focus: "50% 30%" })), "live-width": 36, "live-ratio": 0.98, "label-size": 1.5, "top-offset": 80, ink: "#2b190f" });
  const mk = $("#marks"); mk.innerHTML = MARKS.map(([t, f]) => `<span style="font:${f}">${t}</span>`).join(""); await seam(mk, { mode: "marquee", "drift-seconds": 46, "item-gap": 90, "item-opacity": .38 });
  $("#services").innerHTML = SERVICES.map(([a, b]) => `<li data-appear><a href="#cta" style="text-decoration:none">${a}</a><span>${b}</span><div class="rule"></div></li>`).join("");
  for (const r of document.querySelectorAll(".rows .rule")) await seam(r, { "seam-shape": "rule", "tile-width": 140, "seam-height": 8, "tile-depth": .5, "line-colour": "#d9d4c8", "line-width": 2, "drift-seconds": 9 });
  const props = $("#props"), place = [[PAPER.yellow(), 6, 10, 46, -8], [o("round_spectacles"), 52, 4, 40, 12], [PAPER.star(), 60, 48, 20, 0], [o("lemon"), 18, 58, 30, -14]];
  for (const [src, l, t, w, r] of place) { if (!src) continue; const el = src instanceof HTMLCanvasElement ? src : Object.assign(new Image(), { src, alt: "" }); el.style.cssText += `left:${l}%;top:${t}%;width:${w}%;height:auto;rotate:${r}deg`; el.dataset.stopmotionProp = ""; props.append(el); }
  await magnet(props, { reach: 300, "jog-angles": "5, -7, -3, 2" });
  await appear(document, { preset: "lift-up", lift: 90, stagger: 90 });
  await smooth(null, { multiplier: .11 });

  // the bar inks itself over paper; orange dots in the document duck under the pointer
  const bar = $("#bar"), stage = $(".stage"); const ink = () => bar.classList.toggle("on-paper", stage.getBoundingClientRect().bottom < 40); addEventListener("scroll", ink, { passive: true }); ink();
  const dots = $(".dots"); [[22, 3], [27, 6], [37, 4], [58, 3], [75, 2], [69, 11], [74, 14]].forEach(([x, y]) => { const i = document.createElement("i"); i.style.left = x + "%"; i.style.top = y + "%"; dots.append(i); });
  addEventListener("pointermove", (e) => { for (const d of dots.children) { const r = d.getBoundingClientRect(); d.classList.toggle("off", Math.hypot(e.clientX - r.left - 15, e.clientY - r.top - 15) < 60); } }, { passive: true });
  Object.assign(window, { page: { clock } }); await new Promise((r) => setTimeout(r, reducedMotion ? 300 : 2200)); window.__demoReady = true;
})();
