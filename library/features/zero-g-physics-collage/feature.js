// library/features/zero-g-physics-collage/feature.js
// Built from the technique recorded in library/sources/sites/twomuch.yaml (study only - none of that site's
// code, copy, images, models, fonts or marks are used here) on top of cannon-es (MIT, (c) oklyx / cannonjs)
// and three.js (MIT, (c) three.js authors); the sprite/glTF patterns follow three's own examples.
//
// One weightless physics world for the hero: photo cut-outs on camera-facing sprites and real glTF parts
// share one solver, one invisible ring of plane colliders, and one rotating force sine - so the field never
// settles. This module owns the WebGL renderer, scene and camera; the page owns the clock (`step` from one
// rAF) and hands the handle to gesture-orbit-camera and pointer-shove-bodies.
import { CDN, cutouts } from "../../demo-kit/kit.js";

const CANNON_URL = "https://cdn.jsdelivr.net/npm/cannon-es@0.20.0/+esm";   // MIT

export const defaults = {
  "body-count": 20,
  "cutout-count": 17,
  "model-count": 4,
  "cutout-images": null,                  // [{src,w,h}] given, else drawn from the kit's CC0 cut-out pack
  "cutout-tags": ["retro", "music", "watch", "camera", "toy", "tool", "metal", "travel", "wood", "food"],
  "cutout-height": 260,                   // px; every cut-out shares one height, width follows the image
  "cutout-weights": [1, 0.6, 0.4],
  "spawn-radius": 7,
  "force-amplitude": 0.02,
  "force-period": 10,
  "force-point-orbit": 1,
  "ring-planes": 20,
  "ring-radius": 10,
  "side-planes": 2,
  "gravity": [0, 0, 0],
  "contact-stiffness": 1000000,
  "friction": 0,
  "linear-damping": 0.5,
  "angular-damping": 0.5,
  "solver-iterations": 5,
  "max-substeps": 1,
  "collider-kind": "box",                 // | sphere | convex-hull
  "mass": 1,
  "spin-on-spawn": 0,
  "pointer-shove": true,                  // see pointer-shove-bodies
  "entrance-impulse": true,
  "keep-alive": true,
  "phone-body-count": 12,
  "seed": 0,
  "debug-wire": false,
  "model-urls": [],                       // glTF parts; entry 0 is the identity mark (matte + static body)
  "materials": null,                      // a shared-chrome-env-material handle {chrome, matte}
  "host": null,                           // element hosting the canvas; null = append to root/body
  "self-frame-loop": false,               // true = own rAF (demos); pages call step() from their own clock
  "background-silhouette": null,          // one very large soft shape behind the field (the studied ground ghost)
  "clear-centre-px": [0, 0],            // px half-width / half-height kept free at spawn (converted with pxToWorld); [0,0] = off
};

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const THREE = await import(CDN.three);
  const CANNON = await import(CANNON_URL);
  const { GLTFLoader } = await import(CDN.threeAddons("loaders/GLTFLoader.js"));

  const host = (k.host && k.host.nodeType === 1) ? k.host
    : (root && root.nodeType === 1) ? root : document.body;

  let sd = ((k.seed || 0) * 9301 + 49297) % 233280;
  const rnd = () => ((sd = (sd * 9301 + 49297) % 233280) / 233280);
  const rng = () => rnd() * 2 - 1;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 300);
  camera.position.set(0, 0, k["ring-radius"]);

  let renderer = null, canvas = null;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    canvas = renderer.domElement;
    canvas.className = "zpc-canvas";
    host.appendChild(canvas);
  } catch (e) { renderer = null; canvas = null; }

  const world = new CANNON.World({ gravity: new CANNON.Vec3(...k.gravity) });
  world.allowSleep = false;
  const mat0 = new CANNON.Material("zero-g");
  world.addContactMaterial(new CANNON.ContactMaterial(mat0, mat0, {
    contactEquationStiffness: k["contact-stiffness"], friction: k.friction }));
  world.broadphase = new CANNON.SAPBroadphase(world);
  world.solver.iterations = k["solver-iterations"];

  const bodies = [], spr = [], mdl = [];
  let ring = [];

  // px are design units; the solver moves world units. One derived constant keeps the two in step.
  const pxToWorld = () => {
    const visibleH = 2 * k["ring-radius"] * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) / camera.zoom;
    return innerHeight / visibleH;
  };

  function buildRing() {                                   // invisible container, not a box
    ring.forEach(b => world.removeBody(b));
    ring = [];
    const n = Math.max(6, k["ring-planes"]), R = k["ring-radius"], up = new CANNON.Vec3(0, 0, 1);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const b = new CANNON.Body({ mass: 0, type: CANNON.Body.STATIC, shape: new CANNON.Plane(), material: mat0 });
      b.quaternion.setFromVectors(up, new CANNON.Vec3(-Math.cos(a), -Math.sin(a), 0));   // face the centre
      b.position.set(Math.cos(a) * R, Math.sin(a) * R, 0);
      ring.push(b); world.addBody(b);
    }
    for (let i = 0; i < Math.max(0, k["side-planes"]); i++) {   // stop bodies travelling into the lens
      const s = i % 2 ? -1 : 1;
      const b = new CANNON.Body({ mass: 0, type: CANNON.Body.STATIC, shape: new CANNON.Plane(), material: mat0 });
      b.quaternion.setFromVectors(up, new CANNON.Vec3(0, 0, -s));
      b.position.set(0, 0, s * R * 0.6);
      ring.push(b); world.addBody(b);
    }
  }

  const ZERO = new CANNON.Vec3();   // cannon-es: a local point of 0 is the centre
  const tq = new THREE.Quaternion();
  function spawnAt(scale, tries = 14) {                      // a ring with the middle left clear for the pill
    const [pw, ph] = k["clear-centre-px"] || [0, 0];
    const [cw, ch] = [pw / pxToWorld(), ph / pxToWorld()];   // the band is a design measurement in px
    let a = rnd() * Math.PI * 2, r = scale * Math.sqrt(rnd()), x, y, n = 0;
    do {
      x = Math.cos(a) * r; y = Math.sin(a) * r;
      if (Math.abs(x) < cw && Math.abs(y) < ch) { a = rnd() * Math.PI * 2; r = scale * Math.sqrt(rnd()); }
      n++;
    } while (Math.abs(x) < cw && Math.abs(y) < ch && n < tries);
    return [x, y];
  }
  function addCutout(src, aspect, weight) {
    const H = (k["cutout-height"] * weight) / pxToWorld();
    const W = H * aspect;
    const tex = new THREE.TextureLoader().load(src);
    tex.colorSpace = THREE.SRGBColorSpace;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
    sp.scale.set(W, H, 1);
    const [sx, sy] = spawnAt(k["spawn-radius"]);
    const body = new CANNON.Body({
      mass: k.mass, material: mat0,
      linearDamping: k["linear-damping"], angularDamping: k["angular-damping"],
      shape: k["collider-kind"] === "sphere"
        ? new CANNON.Sphere(Math.min(W, H) / 2)
        : new CANNON.Box(new CANNON.Vec3(W / 2, H / 2, Math.min(W, H) * 0.04)),
    });
    body.position.set(sx, sy, rng() * 1.4);
    body.quaternion.setFromEuler(rng() * 0.25, rng() * 0.25, rng() * Math.PI);
    body.angularVelocity.set(rng() * k["spin-on-spawn"], rng() * k["spin-on-spawn"], rng() * k["spin-on-spawn"]);
    if (k["entrance-impulse"]) body.applyLocalImpulse(new CANNON.Vec3(      // cannon-es: a local point of 0 is the centre
      body.position.x * 0.5, body.position.y * 0.5, body.position.z * 0.3), ZERO);
    world.addBody(body);
    bodies.push(body); spr.push({ sprite: sp, body });
    scene.add(sp);
  }

  async function addModel(url, isMark) {
    const g = await new GLTFLoader().loadAsync(url).catch(() => null);
    if (!g) return;
    const box = new THREE.Box3().setFromObject(g.scene), size = new THREE.Vector3();
    box.getSize(size);
    const sc = Math.min(3.2, k["ring-radius"] * 0.28) / Math.max(size.x, size.y, size.z);
    g.scene.scale.setScalar(sc);
    const own = !k.materials;
    const chrome = own ? new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 1, roughness: 0.2 }) : k.materials.chrome;
    const matte = own ? new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0, roughness: 0.3 }) : k.materials.matte;
    const [mx, my] = spawnAt(k["spawn-radius"] * 0.8);
    const body = new CANNON.Body({
      mass: isMark ? 0 : k.mass * 1.4, material: mat0,
      linearDamping: k["linear-damping"], angularDamping: k["angular-damping"],
      shape: new CANNON.Box(new CANNON.Vec3(size.x * sc / 2, size.y * sc / 2, size.z * sc / 2)),
    });
    if (isMark) body.type = CANNON.Body.STATIC;
    body.position.set(mx, my, rng() * 0.6);
    body.angularVelocity.set(rng() * k["spin-on-spawn"], rng() * k["spin-on-spawn"], rng() * k["spin-on-spawn"]);
    world.addBody(body);
    scene.add(g.scene);
    bodies.push(body); mdl.push({ obj: g.scene, body, mark: isMark, own });
  }

  function wireMaterials() {                              // the chrome/env module re-skins the parts
    if (!k.materials) return;
    k.materials.attach?.(scene);
    for (const m of mdl) m.obj.traverse(o => { if (o.isMesh) o.material = m.mark ? k.materials.matte : k.materials.chrome; });
  }

  const F = new CANNON.Vec3(), P = new CANNON.Vec3(), BIAS = new CANNON.Vec3();
  function keepAwake(t) {                                  // the field is kept awake by a rotating force
    const amp = k["force-amplitude"], per = k["force-period"], orb = k["force-point-orbit"];
    F.set(amp * Math.sin(t / per), 0, amp * Math.cos(t / per));
    const [bw, bh] = k["clear-centre-px"] || [0, 0];
    const cw = bw / pxToWorld(), ch = bh / pxToWorld();      // the same band the spawn uses, in world units
    for (let i = 0; i < bodies.length; i++) {
      const b = bodies[i];
      if (b.type === CANNON.Body.STATIC || b.mass === 0) continue;
      P.set(orb * Math.sin(t + i * 0.7), orb * Math.cos(t * 0.8 + i * 0.7), 0);
      b.applyLocalForce(F, P);
      if (cw > 0 && ch > 0 && Math.abs(b.position.x) < cw && Math.abs(b.position.y) < ch) {
        // a body parked in the clear band gets one gentle push out along the axis it can clear soonest:
        // fixed furniture stays readable without pinning any body to it
        const ex = cw - Math.abs(b.position.x), ey = ch - Math.abs(b.position.y);
        if (ex < ey) BIAS.set((b.position.x >= 0 ? 1 : -1) * amp * 6, 0, 0);
        else BIAS.set(0, (b.position.y >= 0 ? 1 : -1) * amp * 6, 0);
        b.applyLocalForce(BIAS, ZERO);
      }
    }
  }

  const _v3 = new THREE.Vector3();
  function sync() {
    for (const s of spr) {
      s.sprite.position.copy(s.body.position);
      const upv = _v3.set(0, 1, 0).applyQuaternion(tq.copy(s.body.quaternion));
      s.sprite.material.rotation = -Math.atan2(upv.x, upv.y);   // the tumble reads as roll
    }
    for (const m of mdl) {
      m.obj.position.copy(m.body.position);
      if (m.mark) m.obj.rotation.x = camera.rotation.x;          // the mark keeps facing the view
      else m.obj.quaternion.copy(m.body.quaternion);
    }
  }

  function resize() {
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    if (!renderer) return;
    renderer.setSize(innerWidth, innerHeight);
    Object.assign(canvas.style, { width: "100vw", height: "100dvh", position: "fixed", left: "0", top: "0", zIndex: "0" });
  }

  let images = k["cutout-images"];
  if (!images || !images.length) {
    const pick = await cutouts({ n: 26, tags: k["cutout-tags"], seed: k.seed || 7 });
    images = (pick.length ? pick : await cutouts({ n: 26, seed: 3 }));
  }
  const phone = matchMedia("(max-width: 700px)").matches;
  const budget = Math.min(k["body-count"], phone ? k["phone-body-count"] : k["body-count"]);
  const models = (k["model-urls"] || []).slice(0, k["model-count"]);
  const cutN = Math.max(1, Math.min(k["cutout-count"], budget - models.length));
  buildRing();
  let dom = null;
  if (renderer) {
    for (let i = 0; i < cutN; i++) {
      const im = images[i % images.length];
      addCutout(im.src, im.w / im.h, k["cutout-weights"][i % k["cutout-weights"].length]);
    }
    for (let i = 0; i < models.length; i++) await addModel(models[i], i === 0);
    wireMaterials();
    resize();
    if (k["background-silhouette"]) {
      const tex = new THREE.TextureLoader().load(k["background-silhouette"]);
      const g = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, opacity: 0.10, depthWrite: false }));
      g.scale.set(k["ring-radius"] * 1.8, k["ring-radius"] * 1.6, 1);
      g.position.set(0, 0, -k["ring-radius"] * 0.5);
      g.name = "silhouette"; scene.add(g);
    }
    addEventListener("resize", resize);
  } else {                                            // no_webgl: same cut-outs, laid out in an ellipse
    dom = document.createElement("div");
    dom.className = "zpc-dom"; dom.dataset.fallback = "dom";
    const n = Math.min(k["cutout-count"], images.length);
    for (let i = 0; i < n; i++) {
      const im = images[i];
      const el = document.createElement("img");
      el.src = im.src; el.alt = "";
      const a = (i / n) * Math.PI * 2 + rnd(), rr = 0.3 + rnd() * 0.14;
      el.style.cssText = `position:absolute;width:${Math.round(k["cutout-height"] * (i % 3 ? 0.66 : 1))}px;`
        + `left:${(50 + Math.cos(a) * rr * 96).toFixed(1)}%;top:${(50 + Math.sin(a) * rr * 74).toFixed(1)}%;`
        + `transform:translate(-50%,-50%) rotate(${(rng() * 16).toFixed(1)}deg)`;
      dom.appendChild(el);
    }
    host.appendChild(dom);
    renderer?.dispose?.();
  }

  if (k["debug-wire"]) {
    const wire = new THREE.LineLoop(
      new THREE.BufferGeometry().setFromPoints(
        Array.from({ length: 49 }, (_, i) => new THREE.Vector3(Math.cos(i / 48 * Math.PI * 2) * k["ring-radius"],
          Math.sin(i / 48 * Math.PI * 2) * k["ring-radius"], 0))),
      new THREE.LineBasicMaterial({ color: 0x0a0a0a }));
    scene.add(wire);
  }

  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let t = 0, raf = 0;
  function step(dtms) {
    const dt = Math.min(0.05, (dtms || 16.7) / 1000);
    t += dt;
    if (k["keep-alive"] && !reduced) keepAwake(t);
    world.step(dt, dt, k["max-substeps"]);
    sync();
    renderer?.render(scene, camera);
  }
  (function first() {
    if (!renderer) return;
    for (let i = 0; i < 3; i++) world.step(1 / 60, 1 / 60, k["max-substeps"]);
    sync(); renderer.render(scene, camera);
  })();
  if (renderer && k["self-frame-loop"]) {
    let last = performance.now();
    const loop = () => { raf = requestAnimationFrame(loop); const n = performance.now(); step(n - last); last = n; };
    loop();
  }

  return {
    update(next) {
      const before = JSON.stringify([k["ring-radius"], k["ring-planes"], k["side-planes"], k["body-count"]]);
      Object.assign(k, next);
      if (before !== JSON.stringify([k["ring-radius"], k["ring-planes"], k["side-planes"], k["body-count"]])) buildRing();
      if (k.materials) wireMaterials();
      if (k["keep-alive"] === false) world.allowSleep = true;
      if (k["debug-wire"]) scene.children.forEach(c => c.isLineLoop && (c.material.color.set(0xfc53ff)));
      resize();
    },
    step,
    state: () => ({ bodies, cutouts: spr, models: mdl }),
    bounds: () => [
      ...mdl.map(m => ({ kind: "model", mark: m.mark, x: m.body.position.x, y: m.body.position.y, z: m.body.position.z })),
      ...spr.map(s => ({ kind: "cutout", x: s.body.position.x, y: s.body.position.y, z: s.body.position.z })),
    ],
    scene, camera, renderer, world, bodies,
    fallback: renderer ? null : "dom",
    destroy() {
      cancelAnimationFrame(raf);
      removeEventListener("resize", resize);
      dom?.remove(); canvas?.remove(); renderer?.dispose();
      [...world.bodies].forEach(b => world.removeBody(b));
      scene.clear();
    },
  };
}
