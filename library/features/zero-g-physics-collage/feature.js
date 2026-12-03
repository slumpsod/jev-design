// library/features/zero-g-physics-collage/feature.js
//
// A whole window of weightless things: flat cut-outs that always face you and real 3D objects share one physics
// world with no gravity. They start from a composed arrangement, drift, knock into each other and never settle.
// The camera is orthographic, so a thing in front is never bigger than a thing behind: it reads as a collage.
// Physics: cannon-es 0.20 (MIT). Drawing: three.js (MIT). Described in library/sources/sites/twomuch.yaml (study
// only); code ours. This module owns the renderer and the one frame loop; other modules hook in with onFrame.
import { CDN, cutouts, asset, reducedMotion } from "../../demo-kit/kit.js";
const CANNON = "https://cdn.jsdelivr.net/npm/cannon-es@0.20.0/+esm";

export const defaults = {
  "pieces": null,                 // [{ name, src | object (a three Object3D), size (world units tall), at:[x,y,z], rot:[x,y,z], mass, fixed, face, skins:[fn] }]; at: x,y are -1..1 of the frame, z is world units
  "body-count": 24, "phone-body-count": 13,
  "cutout-tags": ["retro", "music", "watch", "camera", "toy", "tool"], "cutout-images": [], // used when no pieces are given
  "cutout-height": 0.95, "cutout-weights": [1, 0.72, 0.85],
  "zoom-divisor": 4.5,            // px per world unit = (width + height) / 2 / this
  "frame-height": 3.46,           // the height ring-radius was set for, world units
  "ring-radius": 2.35, "ring-planes": 20, "side-planes": 2, "side-overhang": 0.25,
  "gravity": [0, 0, 0], "contact-stiffness": 1000000, "friction": 0, "solver-iterations": 5, "max-substeps": 1,
  "linear-damping": 0.5, "angular-damping": 0.5, "collider-scale": 0.62, "mass": 1,
  "force-amplitude": 0.1, "force-period": 10, "force-point-orbit": 0.4, "keep-alive": true,
  "spread": 0.04,                 // how strongly pieces keep their distance, so no side of the field empties out
  "entrance-impulse": 0.5, "spin-on-spawn": 0.25, "max-speed": 6,
  "skin-swap": "hover-and-time",  // none | hover | time | hover-and-time: pieces with more than one skin change it
  "skin-time": 1.8,               // seconds between random changes
  "background": "#ffffff", "exposure": 1, "environment": "studio", "env-intensity": 0.75, "light": 1.5,
  "pixel-ratio-cap": 2, "seed": 3, "debug-wire": false,
};

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs }, host = root && root.nodeType === 1 ? root : document.body;
  const dead0 = { ok: false, bodies: [], update() {}, destroy() {}, onFrame() { return () => {}; }, throwAll() {}, add() {} };
  const [T, C] = await Promise.all([import(CDN.three), import(CANNON)]);
  const cv = document.createElement("canvas"); cv.className = "zero-g-canvas"; cv.style.cssText = "position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none";
  let R; try { R = new T.WebGLRenderer({ canvas: cv, antialias: true, powerPreference: "high-performance" }); } catch { return dead0; }
  if (getComputedStyle(host).position === "static") host.style.position = "relative";
  host.prepend(cv);
  R.toneMapping = T.NeutralToneMapping; R.setPixelRatio(Math.min(devicePixelRatio || 1, k["pixel-ratio-cap"]));
  const scene = new T.Scene(), camera = new T.OrthographicCamera(-1, 1, 1, -1, -40, 60); camera.position.z = 10;
  const ac = new AbortController(), frames = new Set(), bodies = [], pointer = new T.Vector2(9, 9), ray = new T.Raycaster();
  const lights = [[-3, 5, 6, 1], [4, 2, 5, .35], [0, -5, 3, .18], [0, 2, -6, .4]].map(([x, y, z, i]) => { const l = new T.DirectionalLight("#fff", 1); l.position.set(x, y, z); l.userData.i = i; const rig = new T.Group(); rig.add(l, l.target); scene.add(rig); return l; });
  const sun = new T.Group(); lights.forEach((l) => sun.add(l.parent)); scene.add(sun);
  const world = new C.World({ gravity: new C.Vec3(...k.gravity) }); world.solver.iterations = k["solver-iterations"]; world.allowSleep = false;
  let s0 = (k.seed || Math.random() * 9999) * 16807 % 2147483647 || 7; const rnd = () => (s0 = s0 * 16807 % 2147483647) / 2147483647, rng = () => rnd() * 2 - 1;
  let W = 1, H = 1, zoom = 260, walls = [], raf = 0, last = 0, t = 0, seen = true, dead = false, pm = null, envName = "", swapAt = 1, hot = null, warm = 0, wait = 0, cost = 0;

  async function light() {
    if (envName === k.environment) return; envName = k.environment;
    const { HDRLoader } = await import(CDN.threeAddons("loaders/HDRLoader.js")); const kit = await import("../../demo-kit/kit.js");
    const h = await new HDRLoader().loadAsync(asset(kit.HDRI[envName] || kit.HDRI.studio)).catch(() => null); if (!h || dead) return;
    h.mapping = T.EquirectangularReflectionMapping; const g = new T.PMREMGenerator(R); pm?.dispose(); pm = g.fromEquirectangular(h); g.dispose(); h.dispose(); scene.environment = pm.texture;
  }
  // an invisible drum lying along x: the camera can orbit round it and things stay in view from every side
  function wall() {
    walls.forEach((b) => world.removeBody(b)); walls = [];
    const plane = (x, y, z, q) => { const b = new C.Body({ mass: 0, shape: new C.Plane() }); b.position.set(x, y, z); b.quaternion.copy(q); world.addBody(b); walls.push(b); };
    const hw = W / zoom / 2 + k["side-overhang"] - .25, rad = k["ring-radius"] * Math.max(.75, H / zoom / k["frame-height"]), n = k["ring-planes"];
    for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2, q = new C.Quaternion(); q.setFromVectors(new C.Vec3(0, 0, 1), new C.Vec3(0, -Math.cos(a), -Math.sin(a))); plane(0, Math.cos(a) * rad, Math.sin(a) * rad, q); }
    if (k["side-planes"] > 0) for (const s of [-1, 1]) { const q = new C.Quaternion(); q.setFromVectors(new C.Vec3(0, 0, 1), new C.Vec3(-s, 0, 0)); plane(s * hw, 0, 0, q); }
  }
  function size() {
    W = Math.max(1, host.clientWidth); H = Math.max(1, cv.clientHeight || innerHeight); zoom = (W + H) / 2 / k["zoom-divisor"];
    R.setSize(W, H, false); camera.left = -W / zoom / 2; camera.right = -camera.left; camera.top = H / zoom / 2; camera.bottom = -camera.top; camera.updateProjectionMatrix(); wall();
  }
  async function add(p, i = bodies.length) {
    let obj = p.object, dims; const h = p.size || k["cutout-height"] * k["cutout-weights"][i % k["cutout-weights"].length];
    if (p.src) {
      const tx = await new T.TextureLoader().loadAsync(p.src).catch(() => null); if (!tx || dead) return null;
      tx.colorSpace = T.SRGBColorSpace; tx.anisotropy = 4; const asp = tx.image.width / tx.image.height;
      obj = new T.Mesh(new T.PlaneGeometry(1, 1), new T.MeshBasicMaterial({ map: tx, transparent: true, alphaTest: .35, toneMapped: false }));
      const s = asp > 1 ? h / Math.sqrt(asp) : h; obj.scale.set(s * asp, s, 1); dims = [s * asp, s, .35];
    } else {
      const wrap = new T.Group(), b = new T.Box3().setFromObject(obj), sz = b.getSize(new T.Vector3()), c = b.getCenter(new T.Vector3());
      obj.position.sub(c); wrap.add(obj); const s = h / Math.max(sz.x, sz.y, sz.z); wrap.scale.setScalar(s); dims = [sz.x * s, sz.y * s, sz.z * s]; obj = wrap;
    }
    const fx = W / zoom / 2, fy = H / zoom / 2, at = p.at || [rng() * .85, rng() * .85, rng() * 1.6];
    const cs = k["collider-scale"] / 2, body = new C.Body({ mass: p.fixed ? 0 : (p.mass ?? k.mass), shape: new C.Box(new C.Vec3(...dims.map((d) => Math.max(.08, d * cs)))), linearDamping: k["linear-damping"], angularDamping: k["angular-damping"] });
    body.position.set(at[0] * fx, at[1] * fy, at[2] ?? 0); if (p.rot) body.quaternion.setFromEuler(...p.rot);
    if (!p.fixed && !reducedMotion) { body.angularVelocity.set(rng() * k["spin-on-spawn"], rng() * k["spin-on-spawn"], rng() * k["spin-on-spawn"]); const l = Math.hypot(at[0], at[1]) || 1, e = k["entrance-impulse"]; body.velocity.set(at[0] / l * -e * .3 + rng() * e * .2, at[1] / l * -e * .3 + rng() * e * .2, rng() * e * .2); }
    world.addBody(body); scene.add(obj);
    const it = { name: p.name || "", object: obj, body, dims, face: !!(p.src || p.face), fixed: !!p.fixed, skins: p.skins || [], skin: 0, spec: p, phase: rnd() * 6.28 };
    obj.traverse((o) => { o.userData.zeroG = it; }); bodies.push(it); if (it.skins.length) setSkin(it, p.skin || 0); return it;
  }
  function setSkin(it, i) { if (!it.skins.length) return; it.skin = ((i % it.skins.length) + it.skins.length) % it.skins.length; it.skins[it.skin](it.object); }
  const F = new C.Vec3(), P = new C.Vec3(), q = new T.Quaternion();
  function step(now) {
    raf = 0; if (dead) return; const dt = Math.min(.05, (now - last) / 1000 || .016); last = now; t += dt;
    if (!reducedMotion || warm > 0) {
      warm = Math.max(0, warm - dt);
      if (k["keep-alive"] && !reducedMotion) { const a = t * 6.283 / k["force-period"], o = k["force-point-orbit"]; for (const b of bodies) if (!b.fixed) { F.set(k["force-amplitude"] * Math.sin(a + b.phase), k["force-amplitude"] * .7 * Math.sin(a * .7 + b.phase * 2), k["force-amplitude"] * Math.cos(a + b.phase)); P.set(Math.sin(t + b.phase) * o * .2, Math.cos(t + b.phase) * o * .2, 0); b.body.applyForce(F, P); } }
      if (k.spread > 0) for (let i = 0; i < bodies.length; i++) for (let j = i + 1; j < bodies.length; j++) { const a = bodies[i].body, b = bodies[j].body; if (!a.mass && !b.mass) continue; const x = a.position.x - b.position.x, y = a.position.y - b.position.y, z = a.position.z - b.position.z, d = x * x + y * y + z * z + .35, f = k.spread / (d * Math.sqrt(d)); a.force.x += x * f; a.force.y += y * f; a.force.z += z * f; b.force.x -= x * f; b.force.y -= y * f; b.force.z -= z * f; }
      for (const b of bodies) { const v = b.body.velocity, l = v.length(); if (l > k["max-speed"]) v.scale(k["max-speed"] / l, v); }
      if (--wait <= 0) { const s = performance.now(); world.step(1 / 60, dt, Math.max(1, k["max-substeps"])); cost += (performance.now() - s - cost) * .3; wait = Math.ceil(cost / 9); } // a crowded field steps less often instead of stalling the page
      const rad = k["ring-radius"] * Math.max(.75, H / zoom / k["frame-height"]) + .3, hw = W / zoom / 2 + .5; // anything that got through a wall is brought home
      for (const { body: b, fixed } of bodies) if (!fixed) { const r = Math.hypot(b.position.y, b.position.z); if (r > rad) { b.position.y *= rad / r; b.position.z *= rad / r; b.velocity.scale(.4, b.velocity); } if (Math.abs(b.position.x) > hw) { b.position.x = Math.sign(b.position.x) * hw; b.velocity.x *= -.4; } }
    }
    for (const f of frames) f(dt, t);
    sun.quaternion.copy(camera.quaternion);
    for (const b of bodies) { b.object.position.copy(b.body.position); if (b.face) b.object.quaternion.copy(camera.quaternion); else { q.copy(b.body.quaternion); b.object.quaternion.copy(q); } }
    if (k["skin-swap"] !== "none") {
      if (/hover/.test(k["skin-swap"])) { const hit = cast(); if (hit !== hot) { hot = hit; if (hit && hit.skins.length > 1) setSkin(hit, hit.skin + 1); } }
      if (/time/.test(k["skin-swap"]) && !reducedMotion && t > swapAt) { swapAt = t + k["skin-time"] * (.6 + rnd() * .8); const l = bodies.filter((b) => b.skins.length > 1 && b !== hot); if (l.length) { const b = l[rnd() * l.length | 0]; setSkin(b, b.skin + 1); } }
    }
    for (const l of lights) l.intensity = l.userData.i * k.light;
    scene.environmentIntensity = k["env-intensity"]; R.toneMappingExposure = k.exposure; R.render(scene, camera);
    if (seen && !document.hidden) kick();
  }
  const kick = () => { if (!raf && !dead) { last = performance.now(); raf = requestAnimationFrame(step); } };
  function cast() { if (pointer.x > 2) return null; ray.setFromCamera(pointer, camera); const h = ray.intersectObjects(bodies.map((b) => b.object), true)[0]; return h ? h.object.userData.zeroG : null; }
  function throwAll(mag = 2.4, only = null) { warm = 3; for (const b of only || bodies) if (!b.fixed) { const m = mag / Math.max(.5, b.body.mass); b.body.velocity.set(b.body.velocity.x + rng() * m, b.body.velocity.y + rng() * m, b.body.velocity.z + rng() * m); b.body.angularVelocity.set(rng() * m * .8, rng() * m * .8, rng() * m * .8); } }
  const mv = (e) => { const r = cv.getBoundingClientRect(); pointer.set((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2); };
  addEventListener("pointermove", mv, { signal: ac.signal, passive: true }); addEventListener("pointerdown", mv, { signal: ac.signal, passive: true }); document.addEventListener("pointerleave", () => pointer.set(9, 9), { signal: ac.signal });
  document.addEventListener("visibilitychange", kick, { signal: ac.signal });
  const io = new IntersectionObserver((e) => { seen = e[0].isIntersecting; kick(); }); io.observe(cv); const ro = new ResizeObserver(() => { size(); kick(); }); ro.observe(host);

  size();
  function tune() { world.defaultContactMaterial.contactEquationStiffness = k["contact-stiffness"]; world.defaultContactMaterial.friction = k.friction; world.defaultContactMaterial.restitution = .25; world.gravity.set(...k.gravity); for (const b of bodies) { b.body.linearDamping = k["linear-damping"]; b.body.angularDamping = k["angular-damping"]; } scene.background = new T.Color(k.background); light(); size(); kick(); }
  async function fill() {
    for (const b of bodies.splice(0)) { world.removeBody(b.body); scene.remove(b.object); }
    const n = W < 700 ? k["phone-body-count"] : k["body-count"]; let list = k.pieces;
    if (!list) { const pics = k["cutout-images"].length ? k["cutout-images"].map((s) => (typeof s === "string" ? { src: s } : s)) : await cutouts({ n, tags: k["cutout-tags"] }).catch(() => []); list = Array.from({ length: n }, (_, i) => { const p = pics[i % pics.length], a = i * 2.4, r = .25 + .75 * Math.sqrt((i + .5) / n); return p && { ...p, name: p.name, at: [Math.cos(a) * r * .9, Math.sin(a) * r * .85, rng() * 1.5] }; }).filter(Boolean); }
    if (W < 700) list = list.filter((p) => p.fixed).concat(list.filter((p) => !p.fixed)).slice(0, n);
    await Promise.all(list.map((p, i) => add(p, i)));
  }
  await light(); await fill(); tune();
  const api = { ok: true, T, C, scene, camera, renderer: R, canvas: cv, bodies, world, pointer, knobs: k, add, cast, setSkin, throwAll, get zoom() { return zoom; }, get size() { return [W, H]; },
    wake(s = 2) { warm = s; kick(); }, onFrame(f) { frames.add(f); return () => frames.delete(f); },
    update(n = {}) { const refill = ["body-count", "cutout-height", "collider-scale", "seed", "spin-on-spawn"].some((x) => x in n && n[x] !== k[x]); Object.assign(k, n); if (refill) fill().then(tune); else tune(); },
    destroy() { dead = true; cancelAnimationFrame(raf); ac.abort(); io.disconnect(); ro.disconnect(); scene.traverse((o) => { o.geometry?.dispose(); for (const m of [].concat(o.material || [])) m.dispose?.(); }); pm?.dispose(); R.dispose(); R.forceContextLoss(); cv.remove(); } };
  kick(); return api;
}
