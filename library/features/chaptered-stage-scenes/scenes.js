// Example scene modules for chaptered-stage-scenes: each is (THREE, ctx) => { scene, camera, update(info), dispose() }.
// Models and HDRIs are the library's CC0 Poly Haven assets (library/assets). Loaders are three.js examples (MIT).
// Import lazily - one dynamic import per chapter - so a visitor who never reaches a chapter never pays for it:
//   { name: "The hall", type: "stage", load: () => import("./scenes.js").then(m => m.hall) }
import { CDN, asset, HDRI, MODELS } from "../../demo-kit/kit.js";

let loaders;
async function getLoaders(THREE) {
  if (loaders) return loaders;
  const [{ GLTFLoader }, hdr] = await Promise.all([import(CDN.threeAddons("loaders/GLTFLoader.js")), import(CDN.threeAddons("loaders/HDRLoader.js"))]);
  const HDR = hdr.HDRLoader || hdr.RGBELoader;
  loaders = { gltf: new GLTFLoader(), hdr: new HDR() };
  return loaders;
}
const hdrCache = new Map();
async function env(THREE, ctx, path) {
  const { hdr } = await getLoaders(THREE);
  if (!hdrCache.has(path)) hdrCache.set(path, hdr.loadAsync(asset(path)).then(tex => { tex.mapping = THREE.EquirectangularReflectionMapping; return tex; }));
  return hdrCache.get(path);
}
async function model(THREE, path, height = 2) {
  const { gltf } = await getLoaders(THREE);
  const g = await gltf.loadAsync(asset(path));
  const obj = g.scene, box = new THREE.Box3().setFromObject(obj), sz = box.getSize(new THREE.Vector3());
  const s = height / (sz.y || 1); obj.scale.setScalar(s);
  const b2 = new THREE.Box3().setFromObject(obj), c = b2.getCenter(new THREE.Vector3());
  obj.position.sub(new THREE.Vector3(c.x, b2.min.y, c.z));
  obj.traverse(o => { if (o.isMesh && o.material) { o.material.envMapIntensity = 1.1; } });
  const holder = new THREE.Group(); holder.add(obj); return holder;
}
function motes(THREE, n, spread, colour, size = 0.03) {
  const g = new THREE.BufferGeometry(), a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = (Math.random() - .5) * spread[0]; a[i * 3 + 1] = Math.random() * spread[1]; a[i * 3 + 2] = (Math.random() - .5) * spread[2]; }
  g.setAttribute("position", new THREE.BufferAttribute(a, 3));
  const pts = new THREE.Points(g, new THREE.PointsMaterial({ color: colour, size, transparent: true, opacity: .75, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true }));
  pts.userData.base = a.slice();
  return pts;
}
function driftMotes(pts, t, amp = .2) {
  const p = pts.geometry.attributes.position, b = pts.userData.base;
  for (let i = 0; i < p.count; i++) { p.array[i * 3] = b[i * 3] + Math.sin(t * .3 + i) * amp; p.array[i * 3 + 1] = b[i * 3 + 1] + Math.sin(t * .22 + i * 1.7) * amp; p.array[i * 3 + 2] = b[i * 3 + 2] + Math.cos(t * .27 + i * .6) * amp; }
  p.needsUpdate = true;
}
const lerp = (a, b, t) => a + (b - a) * t;
function rig(info, cam, fn) { const u = info.mode === "free" ? (Math.sin(info.t * .25) * .5 + .5) : info.p; fn(u); cam.position.x += info.lean.x * .35; cam.position.y -= info.lean.y * .18; }

function basics(THREE, bg, fov = 32) {
  const scene = new THREE.Scene(); scene.background = new THREE.Color(bg);
  const camera = new THREE.PerspectiveCamera(fov, 16 / 9, .1, 80);
  return { scene, camera };
}
function finish({ scene, camera }, ambient, tick, extra = {}) {
  const sky = scene.background?.isColor ? scene.background.clone() : null;
  const out = {
    scene, camera,
    setAmbient(on) { ambient.forEach(a => { a.visible = on; }); },
    update(info) { ambient.forEach(a => { a.visible = info.ambient; }); if (info.sky && scene.background?.isColor) scene.background.copy(info.sky); else if (sky && scene.background?.isColor) scene.background.copy(sky); tick(info); },
    dispose() { scene.traverse(o => { o.geometry?.dispose?.(); }); },
    ...extra,
  };
  return out;
}

// Chapter: marble bust under a warm key, dust in the beam, a slow orbit.
export async function hall(THREE, ctx) {
  const b = basics(THREE, "#0e0b0a", 30), { scene, camera } = b;
  const [tex, bust] = await Promise.all([env(THREE, ctx, HDRI.studioWarm), model(THREE, MODELS.bust, 2.1)]);
  scene.environment = tex; scene.environmentIntensity = .55;
  const key = new THREE.SpotLight("#ffd9a8", 90, 30, .5, .6, 1.4); key.position.set(-3.5, 6, 3.5); key.target.position.set(0, 1.1, 0); scene.add(key, key.target);
  const rim = new THREE.PointLight("#7aa8ff", 14, 12); rim.position.set(3, 2.2, -3); scene.add(rim);
  const plinth = new THREE.Mesh(new THREE.CylinderGeometry(.95, 1.05, .22, 64), new THREE.MeshStandardMaterial({ color: "#1b1613", roughness: .35, metalness: .3 }));
  plinth.position.y = -.11; scene.add(plinth); scene.add(bust);
  const dust = motes(THREE, 260, [8, 6, 8], "#ffd9a8", .035); scene.add(dust);
  return finish(b, [dust], info => {
    bust.rotation.y = lerp(-.5, .5, info.p) * (info.mode === "free" ? 0 : 1) + (info.mode === "free" ? Math.sin(info.t * .3) * .4 : 0);
    rig(info, camera, u => { const a = lerp(-.55, .5, u); camera.position.set(Math.sin(a) * 6.4, lerp(1.1, 2.1, u), Math.cos(a) * 6.4); camera.lookAt(0, 1.05, 0); });
    driftMotes(dust, info.t);
  });
}

// Chapter: a rubber duck on a dusk harbour; the sky is the HDRI itself, blurred.
export async function harbour(THREE, ctx) {
  const b = basics(THREE, "#f08a4b", 38), { scene, camera } = b;
  const [tex, duck] = await Promise.all([env(THREE, ctx, HDRI.sunset), model(THREE, MODELS.duck, 1.5)]);
  scene.environment = tex; scene.background = tex; scene.backgroundBlurriness = .22; scene.backgroundIntensity = .9; scene.environmentIntensity = 1.2;
  const sea = new THREE.Mesh(new THREE.CircleGeometry(60, 96), new THREE.MeshPhysicalMaterial({ color: "#1d2c4a", roughness: .08, metalness: .9, clearcoat: 1 }));
  sea.rotation.x = -Math.PI / 2; scene.add(sea); scene.add(duck);
  const sun = new THREE.DirectionalLight("#ffb27a", 2.5); sun.position.set(-6, 4, -8); scene.add(sun);
  const sparks = motes(THREE, 220, [24, 3, 24], "#ffd0a0", .05); scene.add(sparks);
  const skyTint = new THREE.Color("#f08a4b");
  const m = finish(b, [sparks], info => {
    duck.position.y = Math.sin(info.t * 1.2) * .06 + .03; duck.rotation.z = Math.sin(info.t * .9) * .05; duck.rotation.y = lerp(.9, -.6, info.p);
    rig(info, camera, u => { camera.position.set(lerp(-2.2, 2.4, u), lerp(.5, 1.5, u), lerp(5.5, 4.4, u)); camera.lookAt(0, .75, 0); });
    driftMotes(sparks, info.t, .35);
    if (info.sky) scene.backgroundIntensity = .9;
  });
  m.sky = skyTint;
  return m;
}

// Chapter: a rangefinder camera in a teal night room with a slow rim sweep.
export async function lens(THREE, ctx) {
  const b = basics(THREE, "#05161a", 30), { scene, camera } = b;
  const [tex, cam] = await Promise.all([env(THREE, ctx, HDRI.night), model(THREE, MODELS.camera, 1.6)]);
  scene.environment = tex; scene.environmentIntensity = .6;
  const rim = new THREE.PointLight("#3de0d0", 40, 14), warm = new THREE.PointLight("#ff9a5a", 20, 12);
  scene.add(rim, warm, cam);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(30, 64), new THREE.MeshStandardMaterial({ color: "#071e24", roughness: .25, metalness: .6 }));
  floor.rotation.x = -Math.PI / 2; scene.add(floor);
  const dust = motes(THREE, 300, [10, 5, 10], "#7affea", .03); scene.add(dust);
  return finish(b, [dust], info => {
    cam.rotation.y = lerp(.4, -1.1, info.p) + (info.mode === "free" ? info.t * .2 : 0);
    const a = info.t * .5; rim.position.set(Math.cos(a) * 3, 1.8, Math.sin(a) * 3); warm.position.set(-2.5, 1.2, 2.5);
    rig(info, camera, u => { camera.position.set(lerp(1.2, -.8, u), lerp(1.7, .9, u), lerp(4.4, 3.2, u)); camera.lookAt(0, .65, 0); });
    driftMotes(dust, info.t, .25);
  });
}
