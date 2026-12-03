// library/remakes/twomuch/site.js: the page is a list of where things start; every effect is a library module.
import { asset, cutouts, inked, clips, reducedMotion } from "../../demo-kit/kit.js";
import { mount as field } from "../../features/zero-g-physics-collage/feature.js";
import { mount as chromeSkin } from "../../features/shared-chrome-env-material/feature.js";
import { mount as propSet } from "../../features/loose-prop-set/feature.js";
import { mount as puffy } from "../../features/puffy-mark-relief/feature.js";
import { mount as orbitCamera } from "../../features/gesture-orbit-camera/feature.js";
import { mount as shove } from "../../features/pointer-shove-bodies/feature.js";
import { mount as governor } from "../../features/frame-time-pixel-ratio-governor/feature.js";
import { mount as pill } from "../../features/centre-pill-index/feature.js";
import { mount as chips } from "../../features/cursor-aimed-face-chips/feature.js";

const root = document.getElementById("field");
// name, centre in px of a 1440 x 900 window, depth, size in world units (260 px each), rotation, label
const LAYOUT = [
  ["timer", 130, 88, -.5, .92, [.05, -.1, 0], "Egg timer", "time"], ["blob", 195, 272, 1.5, 1.08, [0, .2, .1], "Knuckle", "clay"], ["book", 222, 490, 1.9, 1.06, [.1, .42, .17], "A Field Guide", "print"],
  ["carton", 60, 678, -.2, .82, [0, .06, 0], "Unmarked carton", "box"], ["tap", 165, 720, -.9, .98, [.9, -.3, .2], "Tap, no pipe", "steel"], ["ribbon", 570, 138, -.5, 1.75, [0, 0, .12], "Doodle ring", "paper"],
  ["crate", 688, 365, .75, 1.95, [.05, -.12, -.53], "Screen crate", "film"], ["capsule", 732, 315, 1.7, 1.02, [0, 0, 0], "Capsule", "card"], ["racer", 905, 126, 1.1, 1.28, [.42, -.55, .1], "Number seven", "toy"],
  ["slab", 1012, 130, .4, 1, [0, .1, -.42], "Pet rock", "stone"], ["plane", 1225, 118, 1.2, 1.02, [.2, -.5, .12], "Short hopper", "toy"], ["disc", 1372, 250, -.7, .98, [0, -.25, 0], "Side B", "sound"],
  ["globe", 1205, 350, -.3, 1, [.2, .4, .3], "Wire world", "wire"], ["letters", 1012, 290, .9, .78, [.1, .1, .2], "Balloon type", "foil"], ["shard", 1368, 405, .2, .98, [0, .3, .1], "Swirl stone", "glaze"],
  ["flask", 1373, 545, .8, 1.15, [.05, 0, 0], "Camp flask", "steel"], ["dog", 872, 505, .1, 1.2, [0, -.2, -.05], "Balloon dog", "rubber"], ["foil", 520, 682, -.4, .86, [0, .2, .1], "Two foils", "foil"],
  ["bubble", 775, 672, -.2, 1.42, [0, 0, -.04], "Speech, unsaid", "foil"], ["tile", 685, 805, .7, .98, [0, 0, 0], "Relief tile", "resin"], ["duo", 375, 835, 1.5, 1, [-.1, -.2, .26], "Two moods", "resin"],
  ["pebble", 1100, 597, .5, .99, [0, 0, 0], "Night pebble", "glass"], ["horn", 1085, 588, 1.35, .84, [0, .1, .06], "Dial horn", "sound"], ["lockup", 1262, 634, .3, .96, [.2, .5, .05], "Double lock", "steel"], ["roll", 1130, 205, -1.2, .95, [.3, 0, .1], "Geared roll", "clay"],
];
const CUT = [["camera_01", 1300, 238, 1.7, 1.0, "One good eye", "metal"], ["rubber_duck_toy", 1130, 345, .6, .62, "Duck", "rubber"], ["vintage_video_camera", 1330, 800, 0, .7, "Home movies", "film"], ["boombox", 105, 828, -1.3, .9, "Loud box", "sound"]];
const at = (x, y, z) => [(x - 720) / 720, (450 - y) / 450, (z - .42) * 1.35];

(async () => {
  await Promise.all([document.fonts.load("800 40px Archivo"), document.fonts.load("400 40px Pacifico")]).catch(() => {});
  const bar = await pill(document.body, { brand: "Loose.Parts", rows: [...LAYOUT.map((l) => ({ label: l[6], note: l[7], id: l[0] })), ...CUT.map((l) => ({ label: l[5], note: l[6], id: l[0] }))], cells: [{ label: "Email", value: "hi@loose.example" }, { label: "Shelf", value: "Row 4, left" }], "panel-height": 330, label: "Index of pieces" });
  for (const [i, order, mood] of [[0, 0, "grump"], [1, 2, "wink"]]) { const c = await chips(bar.badge, { "chip-count": 1, "chip-size": 20, mood, "idle-interval": 2000 + i * 300 }); c.el.style.order = order; }
  bar.badge.querySelector(".cp-n").style.order = 1;
  const g = await field(root, { pieces: [], "background": "#ffffff", "ring-radius": 2.05, "side-overhang": -0.05, "spread": 0.03 });
  if (!g.ok) { document.querySelector(".nogl").hidden = false; return; }
  const skin = await chromeSkin(root, { renderer: g.renderer, "band-strength": .5 });
  const [drawn, cut, [clip], mark] = await Promise.all([inked({ n: 8, seed: 5 }), cutouts({ ids: CUT.map((c) => c[0]) }), clips({ ids: ["screen_tide"] }), puffy(null, { text: "Loose", as: "none", size: 270, puff: 40, height: 52, "letter-spacing": 6, loops: 4, letters: 1, colour: "#e6e6e5", shade: "#b4b4b3" })]);
  const props = await propSet(root, { materials: skin, drawings: drawn.map((d) => d.src), screen: reducedMotion ? "" : clip?.mp4 });
  const [W] = g.size, narrow = W < 700, spread = (x, y, z, i) => (narrow ? [Math.sin(i * 2.4) * .72, 1.02 - (i + .5) / 14 * 2.04, z] : at(x, y, z));
  await g.add({ name: "mark", src: mark.src, size: narrow ? 1.5 : 2.5, fixed: true, at: [0, 0, 0] });
  const list = LAYOUT.filter((_, i) => !narrow || [0, 2, 6, 8, 10, 11, 12, 15, 16, 17, 18, 20, 22].includes(i));
  list.forEach(([id, x, y, z, size, rot], i) => g.add(props.piece(id, { size: narrow ? size * .86 : size, rot, at: spread(x, y, z, i) })));
  if (!narrow) CUT.forEach(([id, x, y, z, size], i) => { const c = cut.find((q) => q.id === id); if (c) g.add({ name: id, src: c.src, size, at: spread(x, y, z, i) }); });

  const orbit = await orbitCamera(root, { world: g });
  await shove(root, { world: g });
  const gov = await governor(root, { renderer: g.renderer, canvases: [g.canvas], "min-ratio": .8 });
  g.onFrame((dt) => gov.step(dt * 1000));
  let turns = 1; orbit.onTurn((a) => { const n = 1 + Math.floor(Math.abs(a) / Math.PI); if (n !== turns) bar.count(turns = n); });

  // looking at a row brings that piece to the front and the middle
  let look = null; bar.on((e) => { if (e.type === "look") { look = g.bodies.find((b) => b.name === e.row.id) || null; g.wake(3); } else if (e.type === "leave" || e.type === "close") look = null; else if (e.type === "pick") { const b = g.bodies.find((q) => q.name === e.row.id); if (b) { g.setSkin(b, b.skin + 1); g.throwAll(1.2, [b]); } } });
  const to = new g.T.Vector3(), U = new g.T.Vector3(), Q = new g.T.Quaternion(); g.onFrame((dt) => { for (const b of g.bodies) { const s = b === look ? 1.25 : 1; b.grow = (b.grow || 1) + (s - (b.grow || 1)) * Math.min(1, dt * 8); if (!b.base) b.base = b.object.scale.clone(); b.object.scale.copy(b.base).multiplyScalar(b.grow); } if (!look) return; to.set(narrow ? 0 : 1.5, narrow ? 1.8 : .9, 1.9).applyQuaternion(g.camera.quaternion); U.copy(to).sub(look.body.position); Q.set(...look.body.quaternion.toArray()).slerp(g.camera.quaternion, 1 - Math.exp(-dt * 5)); look.body.quaternion.set(Q.x, Q.y, Q.z, Q.w); look.body.angularVelocity.set(0, 0, 0); look.body.velocity.set(U.x * 3, U.y * 3, U.z * 3); });
  Object.assign(window, { page: { g, orbit, bar } });
  window.__demoReady = true; document.documentElement.dataset.ready = "yes";
})();
