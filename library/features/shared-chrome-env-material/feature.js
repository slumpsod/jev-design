// library/features/shared-chrome-env-material/feature.js
// Built from the technique recorded in library/sources/sites/twomuch.yaml (study only - none of its models,
// textures or code are used) on three.js (MIT, (c) three.js authors); the HDR environment comes from the kit's
// CC0 Poly Haven stills (library/assets/hdri). One material + one reflection picture serves the whole field.
import { CDN, HDRI, asset } from "../../demo-kit/kit.js";

export const defaults = {
  metalness: 1,
  roughness: 0.2,
  "base-colour": "#FFFFFF",
  "env-image": HDRI.studio,              // a kit HDRI, or any equirectangular image URL
  "env-resolution": 1024,                // px the reflection is capped at (a 4K equirect is the recipe's cost)
  "env-intensity": 1,
  "env-intensity-per-object": {},        // {"name": 1.1} - the row that also carries the copy
  "env-per-object": {},                  // {"name": url} to re-skin one object's reflection
  lights: 4,
  "light-intensity": 0.1,
  "light-arrangement": "around-origin",  // | same-side | front-back
  shadows: false,
  "matte-exception": true,               // the identity mark gets its own matte material
  "matte-metalness": 0,
  "matte-roughness": 0.3,
  "matte-env-intensity": 0.4,
  "face-camera": "match-camera-x",       // | full-billboard | none
  "face-camera-offset": [0, 0, 0],
  exposure: 1,
  anisotropy: 4,
  "wireframe-debug": false,
  scene: null,
  renderer: null,
};

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const THREE = await import(CDN.three);

  const chrome = new THREE.MeshStandardMaterial({
    color: new THREE.Color(k["base-colour"]), metalness: k.metalness, roughness: k.roughness });
  chrome.envMapIntensity = k["env-intensity"];
  const matte = new THREE.MeshStandardMaterial({
    color: new THREE.Color(k["base-colour"]),
    metalness: k["matte-metalness"] ? k["matte-metalness"] : (k["matte-exception"] ? 0 : k.metalness),
    roughness: k["matte-roughness"],
  });
  matte.envMapIntensity = k["matte-env-intensity"];
  chrome.wireframe = matte.wireframe = !!k["wireframe-debug"];

  const lights = new THREE.Group();
  lights.name = "scc-lights";
  const n = Math.max(0, k.lights);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const d = new THREE.DirectionalLight(0xffffff, k["light-intensity"]);
    if (k["light-arrangement"] === "same-side") d.position.set(Math.cos(a) * 4, Math.sin(a) * 4, 6);
    else if (k["light-arrangement"] === "front-back") d.position.set(i % 2 ? -5 : 5, Math.sin(a) * 3, 4);
    else d.position.set(Math.cos(a) * 5, Math.sin(a) * 5, (i % 2 ? 3 : -3));
    d.castShadow = !!k.shadows;
    lights.add(d);
  }

  let env = null;
  async function loadEnv() {
    const src = k["env-image"];
    let tex = null;
    if (/\.hdr$/i.test(src)) {
      const { HDRLoader } = await import(CDN.threeAddons("loaders/HDRLoader.js")).catch(() => ({}));
      tex = HDRLoader ? await new HDRLoader().loadAsync(asset(src)).catch(() => null) : null;
    } else {
      tex = await new THREE.TextureLoader().loadAsync(src).catch(() => null);
    }
    if (!tex) return null;
    tex.mapping = THREE.EquirectangularReflectionMapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = k.anisotropy;
    env = tex;
    chrome.envMap = matte.envMap = env;
    if (k.scene) { k.scene.environment = env; k.scene.add(lights); }
    for (const [name, v] of Object.entries(k["env-intensity-per-object"])) perIntensity[name] = v;
    applyPerObject();
    return tex;
  }
  const perIntensity = {};
  function applyPerObject() {   // variation is one number per object, not a cloned material
    if (!k.scene) return;
    k.scene.traverse(o => {
      if (!o.isMesh) return;
      let key = o.name || o.parent?.name;
      const row = perIntensity[key];
      if (o.material === chrome || o.material === matte) o.material.envMapIntensity = row ?? null;
    });
  }

  if (k.renderer) {
    k.renderer.toneMappingExposure = k.exposure;
    if (k.scene) k.scene.add(lights);
  }
  let sceneListener = null;
  if (!k.scene && !k.renderer) {   // mount before the field exists: attach() is how the field takes the kit
    sceneListener = null;
  }
  await loadEnv();

  return {
    chrome, matte, lights, env: () => env,
    attach(scene, renderer) {                 // the field calls this when it owns the scene
      scene.add(lights);
      scene.environment = env;
      chrome.envMap = matte.envMap = env;
      if (renderer) renderer.toneMappingExposure = k.exposure;
    },
    assign(object3d, { mark = false, name = "" } = {}) {   // hand one part the shared material
      const m = mark && k["matte-exception"] ? matte : chrome;
      object3d.traverse(o => { if (o.isMesh) o.material = m; });
      if (perIntensity[name]) m.envMapIntensity = perIntensity[name];
      return m;
    },
    setEnvIntensity(value) { chrome.envMapIntensity = value; },
    billboard(obj, camera) {                  // the identity mark keeps facing the visitor
      const f = k["face-camera"], [ox, oy, oz] = k["face-camera-offset"] || [];
      if (f === "none" || !obj) return;
      if (f === "full-billboard") obj.quaternion.copy(camera.quaternion);
      else obj.rotation.x = camera.rotation.x + ox, obj.rotation.y = oy, obj.rotation.z = oz;
    },
    update(next) {
      const wasEnv = next["env-image"] !== undefined;
      Object.assign(k, next);
      chrome.metalness = k.metalness; chrome.roughness = k.roughness;
      chrome.color.set(k["base-colour"]); matte.color.set(k["base-colour"]);
      chrome.envMapIntensity = k["env-intensity"]; matte.envMapIntensity = k["matte-env-intensity"];
      matte.roughness = k["matte-roughness"]; matte.metalness = k["matte-metalness"] ?? 0;
      chrome.wireframe = matte.wireframe = !!k["wireframe-debug"];
      if (k.renderer) k.renderer.toneMappingExposure = k.exposure;
      while (lights.children.length > Math.max(0, k.lights)) lights.remove(lights.children[lights.children.length - 1]);
      for (const d of lights.children) d.intensity = k["light-intensity"];
      for (const [name, v] of Object.entries(k["env-intensity-per-object"] || {})) perIntensity[name] = v;
      if (wasEnv) loadEnv();
      applyPerObject();
    },
    destroy() {
      chrome.dispose(); matte.dispose();
      [...lights.children].forEach(d => lights.remove(d));
      lights.parent?.remove(lights);
      env?.dispose?.();
    },
  };
}
