// library/features/ring-spiral-card-carousel/feature.js
//
// A drum of pictures stacked in rings round an empty middle. The wheel, a drag or the arrow keys turn it and let it
// coast; one switch re-forms the same pictures into a climbing spiral and back. Pictures on the far side are seen from
// behind, mirrored, as they would be. It builds in a scene-timeline-scroll-rig (or any { T, scene, box, onFrame }).
// three.js (MIT). Described in library/sources/sites/k95.yaml (study only); code ours.
import { reducedMotion } from "../../demo-kit/kit.js";

export const defaults = {
  "rig": null, "bend": null,              // velocity-bend-planes, optional
  "panel-images": [],                     // urls, or canvases
  "panel-count": 20, "rows": 4,           // pictures in a ring, and how many rings
  "panel-width": 1, "panel-height": 1.4, "ring-radius": 8.3, "row-gap": 4.5, "row-stagger": 0.5, "corner-radius": 0, // world units; corner as a share of the width
  "state": "ring",                        // ring | spiral
  "morph-time": 1.4, "morph-ease": "in-out", "morph-stagger": 0.35, // share of the morph spread over the set
  "spiral-radius": 0.86, "spiral-rise": 4.5, // radius as a share of the ring's; units climbed in one turn
  "ring-tilt": 0, "spin-rate": 0.0011, "spin-damping": 0.94, "climb-rate": 0.0006, "idle-drift": 0.03,
  "drag": true, "keyboard": true,
  "orientation": "tangent", "orientation-yaw": 0, // tangent | billboard
  "back-panels": "visible",               // visible | hidden | ghosted
  "entrance": "stagger", "entrance-delay": 12, "entrance-from-scale": 0.2, "panel-scale": 1, "seed": 1, "start-angle": 0,
};
const EASES = { "in-out": (t) => (t < .5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2), linear: (t) => t, spring: (t) => 1 - Math.cos(t * 9.4) * Math.exp(-t * 5) * (1 - t) };

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs }, rig = k.rig; if (!rig?.ok) return { ok: false, panels: [], update() {}, destroy() {}, set() {}, onSpin() { return () => {}; } };
  const T = rig.T, ac = new AbortController(), group = new T.Group(), subs = new Set(), panels = [], el = rig.box; rig.scene.add(group);
  let geo, turn = k["start-angle"], climb = 0, vel = 0, climbVel = 0, f = k.state === "spiral" ? 1 : 0, goal = f, t = 0, drag = null, moved = 0; const texs = [];
  async function load() {
    for (const x of texs.splice(0)) x.dispose(); const L = new T.TextureLoader(); L.crossOrigin = "anonymous";
    const list = await Promise.all(k["panel-images"].map((s) => (typeof s === "string" ? L.loadAsync(s).catch(() => null) : Promise.resolve(new T.CanvasTexture(s)))));
    for (const x of list) { if (!x) continue; x.colorSpace = T.SRGBColorSpace; x.anisotropy = 8; const ia = x.image.width / x.image.height, pa = k["panel-width"] / k["panel-height"]; x.repeat.set(Math.min(1, pa / ia), Math.min(1, ia / pa)); x.offset.set((1 - x.repeat.x) / 2, (1 - x.repeat.y) / 2); texs.push(x); }
  }
  function build() {
    for (const p of panels.splice(0)) { group.remove(p.mesh); p.mesh.material.dispose(); } geo?.dispose();
    geo = new T.PlaneGeometry(k["panel-width"], k["panel-height"], 20, 20); const n = k["panel-count"], R = k.rows, N = texs.length;
    for (let r = 0; r < R; r++) for (let c = 0; c < n; c++) {
      const i = r * n + c, img = N ? ((c + r * 7 + (r % 2) * 3 + k.seed * 5) % N) : -1, m = new T.MeshBasicMaterial({ map: img < 0 ? null : texs[img], color: img < 0 ? "#888" : "#fff", side: T.DoubleSide, toneMapped: false, transparent: k["back-panels"] === "ghosted" || k["corner-radius"] > 0 });
      const p = { i, row: r, col: c, work: img, ring: (c + (r % 2) * k["row-stagger"]) / n * Math.PI * 2, spiral: c / n * Math.PI * 2, ringY: (r - Math.floor(R / 2)) * k["row-gap"], order: ((c * 7) % n) / n, hover: 1, want: 1, seen: 0, mesh: null, tint: { value: 0 } };
      m.onBeforeCompile = (s) => { s.uniforms.uTint = p.tint; s.uniforms.uTintColour = api.tintColour; s.uniforms.uRad = api.rad; s.uniforms.uSize = api.size; s.fragmentShader = "uniform float uTint, uRad; uniform vec3 uTintColour; uniform vec2 uSize;\n" + s.fragmentShader.replace("#include <map_fragment>", "#include <map_fragment>\n float lum = dot(diffuseColor.rgb, vec3(.3,.59,.11)); diffuseColor.rgb = mix(diffuseColor.rgb, uTintColour * (.35 + lum), uTint);"); k.bend?.patch(s, i); };
      p.mesh = new T.Mesh(geo, m); p.mesh.userData.panel = p; group.add(p.mesh); panels.push(p);
    }
  }
  const wrap = (v, h) => ((v + h / 2) % h + h) % h - h / 2;
  function step(dt, time) {
    t += dt; const d = Math.min(3, dt * 60), dmp = Math.pow(k["spin-damping"], d); if (!drag) { vel *= dmp; climbVel *= dmp; }
    turn += vel * d + (reducedMotion || drag ? 0 : k["idle-drift"] * dt); climb += climbVel * d; if (reducedMotion) f = goal; else { const s = dt / k["morph-time"]; f += Math.max(-s, Math.min(s, goal - f)); }
    k.bend?.feed(vel, climbVel, dt); const E = EASES[k["morph-ease"]] || EASES["in-out"], R = k["ring-radius"], rows = k.rows, H = rows * k["row-gap"], Hs = rows * k["spiral-rise"], st = k["morph-stagger"], cam = rig.camera.position;
    group.rotation.z = k["ring-tilt"] * Math.PI / 180;
    for (const p of panels) {
      const e = E(Math.max(0, Math.min(1, (f - p.order * st) / (1 - st)))), a = p.ring + (p.spiral - p.ring) * e + turn, ry = wrap(p.ringY + climb, H), sy = wrap(p.ringY * k["spiral-rise"] / k["row-gap"] + (p.col / k["panel-count"] - .5) * k["spiral-rise"] + climb, Hs), rad = R * (1 + (k["spiral-radius"] - 1) * e) * (1 + Math.sin(e * Math.PI) * .12), y = ry + (sy - ry) * e;
      p.mesh.position.set(Math.sin(a) * rad, y, Math.cos(a) * rad);
      if (k.orientation === "billboard") p.mesh.lookAt(cam); else p.mesh.rotation.set(0, a + k["orientation-yaw"] * Math.PI / 180 + Math.sin(e * Math.PI) * 1.2, 0);
      const inn = reducedMotion || k.entrance === "none" ? 1 : Math.max(0, Math.min(1, (t * 1000 - p.order * panels.length * k["entrance-delay"] - 100) / 700)), o = 1 - (1 - inn) ** 4; p.seen = o; p.hover += (p.want - p.hover) * (1 - Math.exp(-dt * 9));
      p.mesh.visible = o > 0; p.mesh.scale.setScalar(k["panel-scale"] * p.hover * (k.entrance === "fade" ? 1 : k["entrance-from-scale"] + (1 - k["entrance-from-scale"]) * o));
      if (k["back-panels"] !== "visible") { const front = Math.cos(a) > 0; if (k["back-panels"] === "hidden") p.mesh.visible = p.mesh.visible && front; else { p.mesh.material.opacity = front ? 1 : .25; p.mesh.material.depthWrite = front; } }
    }
    subs.forEach((g) => g(api, dt));
  }
  function push(dx, dy) { vel += (dy + dx) * k["spin-rate"] * .1; climbVel += dy * k["climb-rate"] * .1; const c = .09; vel = Math.max(-c, Math.min(c, vel)); climbVel = Math.max(-c, Math.min(c, climbVel)); }
  const o = { signal: ac.signal };
  el.addEventListener("wheel", (e) => { if (!api.enabled) return; e.preventDefault(); const m = e.deltaMode ? 30 : 1; push(e.deltaX * m, e.deltaY * m); }, { ...o, passive: false });
  el.addEventListener("pointerdown", (e) => { if (k.drag && api.enabled) { drag = { x: e.clientX, y: e.clientY, id: e.pointerId }; moved = 0; } }, o);
  addEventListener("pointermove", (e) => { if (drag?.id !== e.pointerId) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y; moved += Math.abs(dx) + Math.abs(dy); const s = 1 / Math.max(300, innerWidth * .55); vel = dx * s; climbVel = -dy * s * 2; turn += vel; climb += climbVel; drag.x = e.clientX; drag.y = e.clientY; }, o);
  for (const n of ["pointerup", "pointercancel"]) addEventListener(n, () => { drag = null; }, o);
  addEventListener("keydown", (e) => { if (!k.keyboard || !api.enabled || /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) return; const d = { ArrowRight: [400, 0], ArrowLeft: [-400, 0], ArrowDown: [0, 400], ArrowUp: [0, -400] }[e.key]; if (d) { e.preventDefault(); push(...d); } }, o);
  const api = { ok: true, T, rig, group, panels, knobs: k, enabled: true, tintColour: { value: new T.Color("#ffffff") }, rad: { value: 0 }, size: { value: new T.Vector2(1, 1) }, get turn() { return turn; }, get velocity() { return vel; }, get moved() { return moved; }, get dragging() { return !!drag; }, get morph() { return f; },
    front() { return panels.reduce((b, p) => (p.mesh.position.z - Math.abs(p.mesh.position.y) * 2 > b.z ? { p, z: p.mesh.position.z - Math.abs(p.mesh.position.y) * 2 } : b), { z: -1e9 }).p; },
    set(s) { goal = s === "spiral" ? 1 : 0; k.state = s; ctl.forEach((c) => c()); }, push, onSpin(g) { subs.add(g); return () => subs.delete(g); },
    // control(el): an element holding buttons with data-state="ring" and data-state="spiral"
    control(box) { const bs = [...box.querySelectorAll("[data-state]")], mark = () => bs.forEach((b) => b.setAttribute("aria-pressed", b.dataset.state === k.state)); bs.forEach((b) => b.addEventListener("click", () => api.set(b.dataset.state), o)); ctl.push(mark); mark(); },
    async update(n = {}) { const re = ["panel-count", "rows", "panel-width", "panel-height", "row-gap", "row-stagger", "back-panels", "seed"].some((x) => x in n && n[x] !== k[x]), im = n["panel-images"] && n["panel-images"] !== k["panel-images"], st = n.state && n.state !== k.state; Object.assign(k, n); if (im) await load(); if (re || im) build(); if (st) api.set(k.state); },
    destroy() { off(); ac.abort(); rig.scene.remove(group); geo?.dispose(); panels.forEach((p) => p.mesh.material.dispose()); texs.forEach((x) => x.dispose()); } };
  const ctl = []; await load(); build(); const off = rig.onFrame(step); return api;
}
