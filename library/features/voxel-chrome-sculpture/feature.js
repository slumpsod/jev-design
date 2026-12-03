// library/features/voxel-chrome-sculpture/feature.js
// A small drawing in square cells, read as a sculpture: neighbouring cells in a row are joined into one bar, each bar
// is pushed forward or back by its ring, and the lot is cast in one polished metal. Draw it as rows of text, where a
// digit or letter is how far forward that cell stands and a dot is empty. three.js (MIT); code ours (studied: k95).
import { CDN } from "../../demo-kit/kit.js";
export const defaults = {
  "rig": null, "materials": null,         // shared-chrome-env-material
  "rows": [], "drawing": "snail",         // rows of text, or one of the drawings here: snail | umbrella | key | cup
  "height": 4.6, "at": [0, 0, 0], "tilt": [0.12, 0, 0.14], "depth": 1.6, "layer": 0.55, "bevel": 0.16, "pillow": 0.7, "gap": 0, // in cells, except height and at
  "spin": 0.12, "sway": 0.25, "material": "chrome", // chrome | clay | iridescent
};
export const DRAWINGS = {
  snail: ["........333333..........", "......33......33........", ".....3..........3.......", "....3...555555...3......", "...3...5......5...3.....", "...3..5........5..3.....", "..3..5...7777...5..3....", "..3..5..7....7..5..3....", "..3..5..7.99.7..5..3..1.1", "..3..5..7..9.7..5..3..1.1", "..3..5..7777.7..5..3..1.1", "...3..5......7..5.3..111.", "...3...5....7..5..3.1...1", "....3...5555..5..3..1.2.1", ".....3......55..3..1....1", "......33......33..1....1.", "...11111333333111.....1..", ".11..................11..", "11111.............1111...", "....111111111111111......"],
  umbrella: [".........44.........", ".......777744.......", ".....77...6644......", "....77..66..4433....", "...77..66...44.33...", "...7...6....4..33...", "..77..66....4...33..", "..7...66....4...333.", ".77..66.....4....33.", ".7777666..5544..3333", ".7..66..5...44.33..3", "........5...44......", "............44......", "............44......", "............44......", "............44......", "............44......", "............44...55.", "............44...55.", "............444.555.", ".............44555..", "..............555..."],
  key: ["....5555....", "..55....55..", ".5..7777..5.", ".5.7....7.5.", ".5.7....7.5.", ".5..7777..5.", "..55....55..", "....5555....", ".....33.....", ".....33.....", ".....33.....", ".....33.....", ".....3322...", ".....33.....", ".....33222..", ".....33.....", ".....3322...", ".....33....."],
  cup: ["..4..4..4...", "...4..4..4..", "..4..4..4...", "............", "6666666666..", "6........666", "6........6.6", "6........6.6", "6........666", "6........6..", ".6......6...", "..666666....", "222222222222"],
};
export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs }, rig = k.rig; if (!rig?.ok) return { ok: false, update() {}, destroy() {} }; const T = rig.T, { RoundedBoxGeometry } = await import(CDN.threeAddons("geometries/RoundedBoxGeometry.js")), g = new T.Group(), inner = new T.Group(); g.add(inner); rig.scene.add(g); let t = 0, push = 0; const geos = [];
  const mat = () => k.materials?.[k.material] || new T.MeshPhysicalMaterial({ metalness: 1, roughness: .15 });
  function build() {
    inner.clear(); geos.splice(0).forEach((x) => x.dispose()); const rows = k.rows.length ? k.rows : DRAWINGS[k.drawing] || DRAWINGS.snail, H = rows.length, W = Math.max(...rows.map((r) => r.length)), m = mat(), s = k.height / H;
    rows.forEach((r, y) => { let x = 0; while (x < r.length) { const c = r[x]; if (c === "." || c === " ") { x++; continue; } let e = x; while (r[e + 1] === c) e++; const n = e - x + 1, geo = new RoundedBoxGeometry(n - k.gap, 1 - k.gap, k.depth, 3, Math.min(.49, k.bevel)); geos.push(geo); if (k.pillow) { const P = geo.attributes.position, N = geo.attributes.normal, v = new T.Vector3(); for (let i = 0; i < P.count; i++) { v.set(N.getX(i) + P.getX(i) / n * k.pillow, N.getY(i) + P.getY(i) * 1.6 * k.pillow, N.getZ(i) + P.getZ(i) / k.depth * k.pillow * .5).normalize(); N.setXYZ(i, v.x, v.y, v.z); } } const b = new T.Mesh(geo, m), z = parseInt(c, 36); b.position.set(x + n / 2 - W / 2, H / 2 - y - .5, (z - 3) * k.layer); b.castShadow = true; inner.add(b); x = e + 1; } });
    inner.scale.setScalar(s); g.position.set(...k.at);
  }
  build(); const off = rig.onFrame((dt) => { t += dt; push *= Math.exp(-dt * 2.2); g.rotation.set(k.tilt[0], k.tilt[1] + (k.sway ? Math.sin(t * k.spin * 2) * k.sway : t * k.spin) + push, k.tilt[2]); });
  return { ok: true, group: g, push(v) { push += v; }, turn(v) { k.tilt[1] = v; }, update(n) { Object.assign(k, n); build(); }, destroy() { off(); rig.scene.remove(g); geos.forEach((x) => x.dispose()); } };
}
