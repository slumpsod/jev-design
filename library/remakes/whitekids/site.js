// library/remakes/whitekids/site.js
// One black stage, one bound book, the whole read inside it (template one-screen-object-page-reader). The page owns its
// copy, its drawn lettering and its printed pages; the book, the captions, the index and the oval are library features.
import { inked, ready, coarsePointer } from "../../demo-kit/kit.js";
const F = (id) => import(`../../features/${id}/feature.js`);
const $ = (s) => document.querySelector(s);

const READ = [
  ["Ask", "Where they ask", "Begin with the question they already asked you, not the one you were dreading.", "magnifying_glass_01", "#c96f4a", "#f3c9a8"],
  ["Name", "Name the thing", "Say out loud what you both noticed. Then say what you did about it.", "megaphone", "#1f3d6b", "#e8d8b4"],
  ["Share", "Share the load", "Fair is not the same as equal. Show the difference with the dishes.", "croissant", "#e2b04a", "#7c2f22"],
  ["Keep", "Keep the door", "Answer for twice as long as they asked, and leave the last sentence open.", "lightbulb_led", "#2d5a52", "#f0c7bd"],
  ["Again", "Say it again", "The second telling is for the child who could not hear the first.", "boombox", "#8a2f45", "#f1dfc0"],
];
const CONFIG = {
  object: { "page-count": READ.length, "object-ratio": 1.395, "sheen-at": [0.42, 0.06], "key-intensity": 1.5 },
  art: { layers: 4, amplitude: 0.012, "plate-size": 1024, "move-factors": "-.6,-.6 .5,.5 1.2,1.2 2.2,2.2", "rotation-credit": 0 },
  lockup: { lines: "Talking with kids|about what is fair", "alternate-word": "with,is", "alternate-mode": "second-family", "second-family": '"Caveat", cursive', "size-mode": "lockup",
    "size-lockup": "clamp(17px, 1.42vw, 22px)", measure: 40, tracking: 0.01, "line-height": 0.96, alignment: "centred", "last-line": "natural", "rule-under": true, "block-alignment": "centred-axis", placement: "top-band", reveal: "fade" },
  index: { chapters: READ.map((r) => r[1]).join("|"), numbers: "superscript", size: "clamp(17px, 1.5vw, 22px)", "line-height": 1.15, alignment: "flush-edge", "italic-active": true, "inactive-dim": 0.5, rule: false, placement: "right-edge", "column-width": 13, inset: 24, "min-hit-area": 36, "mobile-mode": "hide" },
  captions: { captions: READ.map((r) => r[1] + " / " + r[2]).join(" | "), "appear-point": 0.1, "clear-point": 0.9, dwell: 0.3, "rise-offset": 8, placement: "below-object", "offset-from-object": 0, measure: 34, "heading-size": 24, "body-size": 17 },
  cta: { label: "Open book", "oval-height": 52, "oval-width-mode": "fixed", "oval-style": "sketch", "icon-size": 26, "lift-angle": 0.3, "breath-angle": 0.05, "intro-fly-in": false, "arm-once": false, placement: "none" },
};

// ---- lettering and line drawing, by hand
const jit = (a) => (Math.random() - .5) * a;
function scribble(g, pts, w, col, passes = 2) { g.strokeStyle = col; g.lineCap = g.lineJoin = "round"; for (let p = 0; p < passes; p++) { g.lineWidth = w * (.6 + Math.random() * .6); g.beginPath(); pts.forEach(([x, y], i) => { const X = x + jit(w * 1.6), Y = y + jit(w * 1.6); if (!i) g.moveTo(X, Y); else { const [a, b] = pts[i - 1]; g.quadraticCurveTo(a + (x - a) * .5 + jit(w * 2), b + (y - b) * .5 + jit(w * 2), X, Y); } }); g.stroke(); } }
const ring = (cx, cy, rx, ry, turns = 1.12, a0 = -2.2) => Array.from({ length: 40 }, (_, i) => { const a = a0 + i / 39 * turns * Math.PI * 2, d = 1 + i / 39 * .05; return [cx + Math.cos(a) * rx * d, cy + Math.sin(a) * ry * d]; });
function canvas(w, h) { const c = document.createElement("canvas"); c.width = w; c.height = h; return [c, c.getContext("2d")]; }

function cover() {
  const w = 1400, h = Math.round(w * 1.395), [c, g] = canvas(w, h);
  g.fillStyle = "#10151b"; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 9000; i++) { g.fillStyle = `rgba(${Math.random() < .5 ? "255,255,255" : "0,0,0"},${Math.random() * .05})`; g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 2, 1 + Math.random() * 2); }
  g.fillStyle = "rgba(0,0,0,.35)"; g.fillRect(0, 0, 34, h);
  const word = (t, x, y, px, hand, rot = 0) => { g.save(); g.translate(x, y); g.rotate(rot); g.textAlign = "center"; g.font = hand ? `500 ${px}px "Caveat"` : `400 ${px}px "Caveat Brush"`; g.fillStyle = hand ? "#858a90" : "#fff"; g.fillText(t, 0, 0); if (!hand) { g.lineWidth = 3; g.strokeStyle = "#fff"; g.strokeText(t, 0, 0); } g.restore(); };
  word("TALKING", 560, 640, 190, false, -.03); word("with", 990, 620, 170, true, -.06);
  word("KIDS", 420, 815, 190); word("about", 790, 800, 180, true); word("WHAT", 520, 990, 190, false, .02); word("is", 800, 975, 170, true); word("FAIR", 690, 1165, 200, false, -.02);
  const grey = "rgba(150,156,164,.75)";
  scribble(g, ring(560, 580, 300, 120), 4, grey, 1); scribble(g, [[960, 470], [1000, 400], [1060, 430], [1010, 480], [1090, 500], [1170, 440]], 4, grey);
  scribble(g, [[660, 825], [800, 845], [930, 822]], 4, grey);
  scribble(g, [[1300, 640], [1200, 720], [1100, 860]], 5, grey); scribble(g, [[1095, 750], [1100, 862], [1200, 810]], 5, grey); scribble(g, [[1330, 960], [1140, 930], [1010, 920]], 5, grey); scribble(g, [[1100, 860], [1010, 920], [1110, 985]], 5, grey);
  scribble(g, [[480, 1260], [760, 1235], [1030, 1225]], 5, grey); scribble(g, [[520, 1330], [660, 1250], [640, 1330], [780, 1255], [760, 1325], [900, 1250]], 5, grey);
  g.textAlign = "center"; g.fillStyle = "#b8bcc2"; g.font = '400 54px "Newsreader"'; g.fillText("A guide for the kitchen table", 720, 1470);
  return c;
}
const paperGrain = (g, w, h) => { for (let i = 0; i < 5000; i++) { g.fillStyle = `rgba(40,28,16,${Math.random() * .05})`; g.fillRect(Math.random() * w, Math.random() * h, 1.5, 1.5); } };
function gutter(g, w, h, side) { const r = g.createLinearGradient(side < 0 ? 0 : w, 0, side < 0 ? w * .16 : w * .84, 0); r.addColorStop(0, "rgba(0,0,0,.34)"); r.addColorStop(1, "rgba(0,0,0,0)"); g.fillStyle = r; g.fillRect(0, 0, w, h); }
function leftPage([word, , , , deep, pale], i) {
  const w = 900, h = Math.round(w * 1.395), [c, g] = canvas(w, h);
  g.fillStyle = pale; g.fillRect(0, 0, w, h); paperGrain(g, w, h);
  g.fillStyle = deep; g.textAlign = "center"; g.font = `400 ${Math.min(330, 1150 / word.length)}px "Caveat Brush"`; g.save(); g.translate(w / 2, h * .5); g.rotate(-.05); g.fillText(word.toUpperCase(), 0, 0); g.restore();
  scribble(g, [[w * .2, h * .56], [w * .5, h * .545], [w * .82, h * .553]], 7, deep); if (i % 2) scribble(g, ring(w / 2, h * .46, w * .42, h * .13), 6, deep, 1);
  g.font = '400 34px "Newsreader"'; g.fillStyle = deep; g.fillText(String(i + 1), w * .12, h * .94);
  gutter(g, w, h, 1); return c;
}
function rightBase([, , , , deep], i) { const w = 900, h = Math.round(w * 1.395), [c, g] = canvas(w, h); g.fillStyle = deep; g.fillRect(0, 0, w, h); paperGrain(g, w, h); gutter(g, w, h, -1); return c; }
// the four plates of one illustration, back to front, drawn on a page-shaped canvas squeezed to the plate's square
function plates([, , , , deep, pale], i, img) {
  const out = [], mk = (f) => { const [c, g] = canvas(1024, 1024); g.scale(1, 1 / 1.395); f(g); out.push(c); }, H = 1024 * 1.395;
  mk((g) => { g.globalAlpha = .9; g.fillStyle = pale; g.beginPath(); g.ellipse(512, H * .47, 350, 360, i, 0, 7); g.fill(); });
  mk((g) => { for (let n = 0; n < 11; n++) { const a = n / 11 * 6.283; scribble(g, [[512 + Math.cos(a) * 390, H * .47 + Math.sin(a) * 400], [512 + Math.cos(a + .06) * 440, H * .47 + Math.sin(a + .06) * 450]], 9, pale, 2); } });
  mk((g) => { const s = Math.min(620 / img.width, 620 / img.height), w = img.width * s, h = img.height * s; g.save(); g.translate(512, H * .47); g.rotate([-.12, .1, -.06, .08, -.1][i % 5]); g.drawImage(img, -w / 2, -h / 2, w, h); g.restore(); });
  mk((g) => { g.fillStyle = pale; for (let n = 0; n < 9; n++) { g.beginPath(); g.arc(150 + (n * 271) % 740, H * (.12 + ((n * 37) % 80) / 100), 5 + n % 4 * 3, 0, 7); g.fill(); } scribble(g, [[250, H * .85], [400, H * .83], [520, H * .86], [660, H * .83], [790, H * .85]], 8, pale); });
  return out;
}

// ---- build
await Promise.all(['400 90px "Caveat Brush"', '500 90px "Caveat"', '400 40px "Newsreader"'].map((f) => document.fonts.load(f).catch(() => {})));
const stage = $("#stage");
const pics = await inked({ ids: READ.map((r) => r[3]), n: READ.length });
const imgs = await Promise.all(pics.map(async (p) => { const im = new Image(); im.src = p.src; await im.decode().catch(() => {}); return im; }));
const book = await (await F("drag-scrub-page-turn")).mount(stage, { ...CONFIG.object, "cover-art": [cover()], "left-art": READ.map(leftPage), "page-art": READ.map(rightBase) });
const H = book.handles;
const layered = await F("layered-print-parallax");
for (const [i, mat] of H.leafMaterials().entries()) await layered.mount(stage, { ...CONFIG.art, "layer-images": plates(READ[i], i, imgs[i]), materials: [mat], from: H });
await (await F("justified-display-serif")).mount(stage, CONFIG.lockup);
await (await F("serif-chapter-index")).mount(stage, { ...CONFIG.index, "on-jump": (i) => H.goTo(i + 1), "page-read": () => Math.max(0, H.page() - 1) });
await (await F("progress-synced-captions")).mount(stage, { ...CONFIG.captions, from: H });
await (await F("oval-cta-hover-lift")).mount($("#oval"), { ...CONFIG.cta, from: H, "on-enter": () => H.goTo(1, 1.6) });
$(".back").onclick = () => H.goTo(0, 1.4);
H.onProgress((p) => { document.body.dataset.open = p > .25 ? "1" : "0"; });
if (coarsePointer) $(".hint").textContent = "Swipe to turn the page";
ready();
