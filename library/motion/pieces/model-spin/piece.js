// Model spin: a 3D model (a .glb/.gltf product, or one of the library's CC0 scans) rises onto a soft studio floor and
// turns on a turntable under studio light, its shadow under it, while the camera eases in; a name and a line can sit
// beside it. 3D, on the film's clock (core/stage3d.js); the models and lights are the website library's
// (library/assets/models, hdri: pointer-steered-glb-hero, shared-chrome-env-material).
//   await build(film, { src: "assets/bottle.glb", title: "Halden Cold Brew", line: "Slow-steeped for 18 hours" }, { at: 1 });
import { CDN, asset, MODELS } from "../../../demo-kit/kit.js";
import { stage3d, caption } from "../../core/stage3d.js";

export const defaults = {
  src: "",                      // your model: a .glb or .gltf path (e.g. "assets/bottle.glb"); "" uses `model`
  model: "helmet",              // the library's: helmet | camera | bust | duck | horse | apple | cat | tape
  background: "var(--surface)",
  floor: true,                  // a soft floor that catches its shadow
  light: "studio",              // studio | studioWarm | sky | sunset | night
  turn: 40,                     // deg it turns a second (0: still)
  start: -30,                   // deg it starts turned
  size: 3,                      // world units its biggest side is scaled to (the camera frames it whatever the size)
  side: "left",                 // where the model stands when there are words: left | right (center when no words)
  dur: 6,                       // s on screen
  kicker: "", title: "", line: "",
  fadeIn: 0.3, fadeOut: 0.4,
};

export async function build(film, knobs = {}, { at = film.tl.end, parent = film.stage } = {}) {
  const k = { ...defaults, ...knobs }, d = k.dur, words = k.title || k.line || k.kicker, tall = film.h > film.w;
  const url = k.src ? new URL(k.src, location.href).href : asset(MODELS[k.model] || MODELS.camera);
  // load it once, to frame the camera on it (a rebuild clones it)
  const T = await import(CDN.three), { GLTFLoader } = await import(CDN.threeAddons("loaders/GLTFLoader.js"));
  const gltf = await new GLTFLoader().loadAsync(url);
  const box0 = new T.Box3().setFromObject(gltf.scene), sz = box0.getSize(new T.Vector3()), mid = box0.getCenter(new T.Vector3());
  const sc = k.size / Math.max(sz.x, sz.y, sz.z), h = sz.y * sc, wide = Math.hypot(sz.x, sz.z) * sc;
  const fov = 32, half = Math.tan(fov / 2 * Math.PI / 180), aspect = film.w / film.h;
  const fill = words && !tall ? 0.66 : 0.74;                                  // share of the frame it takes
  const dist = Math.max(h / (2 * half * fill), wide / (2 * half * aspect * fill)) + wide / 2;
  const x = words && !tall ? (k.side === "right" ? -1 : 1) * dist * half * aspect * 0.42 : 0;   // the camera stands aside
  const y = h * 0.5;
  const s = await stage3d(film, {
    at, dur: d, parent, background: k.background, environment: k.light, shadows: true, fadeIn: k.fadeIn, fadeOut: k.fadeOut,
    camera: [{ t: 0, pos: [x, y + dist * 0.28, dist * 1.08], look: [x, y, 0], fov }, { t: d, pos: [x, y + dist * 0.2, dist * 0.94], look: [x, y, 0], fov }],
    build: async rig => {
      const obj = gltf.scene.clone(true), pivot = new T.Group(), lift = new T.Group();
      obj.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
      obj.position.set(-mid.x, -box0.min.y, -mid.z);
      pivot.add(obj); pivot.scale.setScalar(sc); lift.add(pivot);       // the model stays at the centre; the camera stands to one side
      rig.scene.add(lift);
      const sun = new T.DirectionalLight("#ffffff", 2.2), r = Math.max(h, wide) * 1.5;
      sun.position.set(r * 0.6, r * 1.4, r * 0.8); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.radius = 6;
      Object.assign(sun.shadow.camera, { left: -r, right: r, top: r, bottom: -r, near: 0.1, far: r * 4 });
      rig.scene.add(sun);
      if (k.floor) {
        const floor = new T.Mesh(new T.PlaneGeometry(r * 20, r * 20), new T.ShadowMaterial({ opacity: 0.3 }));
        floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true;
        rig.scene.add(floor);
      }
      rig.onFrame((_, t) => {
        const up = Math.min(1, t / 1.2), e = 1 - (1 - up) ** 3;
        lift.position.y = -h * 0.4 * (1 - e);
        lift.scale.setScalar(0.85 + 0.15 * e);
        pivot.rotation.y = (k.start + k.turn * t) * Math.PI / 180;
      });
    },
  });
  if (words) {
    const place = tall ? "bottom" : k.side === "right" ? "bottom-left" : "center";
    const c = caption(film, { ...k, place }, at + 1.1, s.end - 0.5, parent);
    if (!tall && k.side !== "right") c.el.style.cssText += ";align-items:flex-end;text-align:right";
    if (!tall && k.side === "right") c.el.style.cssText += ";justify-content:center";
    return { end: s.end, shown: c.shown, el: s.box };
  }
  return { end: s.end, shown: at + 1.2, el: s.box };
}
