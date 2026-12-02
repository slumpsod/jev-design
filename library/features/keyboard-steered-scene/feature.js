// library/features/keyboard-steered-scene/feature.js
//
// A second route that can be played: a small scene of props the visitor travels through with W A S D or the
// arrow keys, a countdown as DOM over the canvas, and gates that stand the whole route down to a still before
// anything is downloaded on a phone, in portrait, or under reduced motion.
//
// Recipe (the YAML `how`): steering is a key-STATE set, not a stream of events - keydown adds to the set, keyup
// removes, and one frame loop reads the set to build a velocity vector, then moves the rig with addScaledVector on
// that vector scaled by `speed` and the frame time. Props arrive as separate GLB files decoded on demand. The
// preloader is a decoded still plus a spinner cross-faded into the first rendered frame.
// Adapted from three.js examples webgl_geometry_spline_editor + misc_camera_flythrough (MIT, (c) three.js
// authors) for the rig-moved-per-frame pattern. Written from the study notes in library/sources/sites/rolfjensen.yaml
// (study only: none of its code, props, copy or audio is used).
import { CDN, asset, reducedMotion, coarsePointer } from "../../demo-kit/kit.js";

export const defaults = {
  keys: "wasd-and-arrows",                  // | arrows-only
  speed: 4,                                 // model-units/second
  "turn-style": "strafe",                   // | orbit | yaw
  props: [],                                // [{url, at:[x,y,z], scale}]
  "prop-count": 4,
  bounds: "open, no collision",
  "camera-fov": 50,
  hud: "timer",                             // | checkpoints | none
  goal: "reach the marked point before the timer runs out",
  ambience: "",                             // one short looping file; empty stays silent
  "ambience-volume": 0.4,
  "prewarm-audio": true,
  preloader: "spinner-then-crossfade",      // | none
  "gate-portrait": "still-image",           // | allow
  "gate-coarse-pointer": "still-image",     // | allow
  "gate-reduced-motion": "still-image",     // | allow
  legend: true,
  "hud-time": 60,
  "still-image": "",                        // the poster the gated route shows
};

const stillRoute = (root, k, why) => {
  const CL = "jevks";
  const box = document.createElement("div");
  box.className = CL + "-still";
  box.style.setProperty("--jevks-poster", k["still-image"] ? `url("${k["still-image"]}")` : "none");
  const cap = document.createElement("p");
  cap.className = CL + "-cap";
  cap.textContent = k.goal;
  box.appendChild(cap);
  root.appendChild(box);
  let left = k["hud-time"], timer = 0, hudEl = null;
  if (k.hud === "timer") {
    hudEl = document.createElement("p");
    hudEl.className = CL + "-hud";
    hudEl.setAttribute("aria-live", "off");
    box.appendChild(hudEl);
    const tick = () => { hudEl.textContent = String(Math.max(0, Math.floor(left))).padStart(2, "0") + "s"; left -= 1; timer = setTimeout(tick, 1000); };
    tick();
  }
  root.dispatchEvent(new CustomEvent("scene:still", { detail: { why }, bubbles: true }));
  return {
    update(n) { Object.assign(k, { ...defaults, ...n }); box.style.setProperty("--jevks-poster", k["still-image"] ? `url("${k["still-image"]}")` : "none"); cap.textContent = k.goal; },
    destroy() { clearTimeout(timer); box.remove(); },
  };
};

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const portrait = window.innerHeight > window.innerWidth * 1.05;
  if (portrait && k["gate-portrait"] === "still-image") return stillRoute(root, k, "portrait");
  if (coarsePointer && k["gate-coarse-pointer"] === "still-image") return stillRoute(root, k, "coarse-pointer");
  if (reducedMotion && k["gate-reduced-motion"] === "still-image") return stillRoute(root, k, "reduced-motion");

  let THREE = null;
  try { THREE = await import("three"); } catch { try { THREE = await import(CDN.three); } catch { THREE = null; } }
  if (!THREE) return stillRoute(root, k, "no-webgl");

  const CL = "jevks";
  const stage = document.createElement("div"); stage.className = CL + "-stage";
  const cv = document.createElement("canvas"); cv.setAttribute("aria-hidden", "true");
  stage.appendChild(cv);
  if (!cv.getContext("webgl2")) { root.appendChild(stage); return stillRoute(root, k, "no-webgl2"); }
  root.appendChild(stage);

  const renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(k["camera-fov"], 1, 0.05, 200);
  const rig = new THREE.Group();
  rig.add(camera); scene.add(rig);
  scene.add(new THREE.HemisphereLight(0xdcdded, 0x111111, 0.7));
  const key = new THREE.DirectionalLight(0xffffff, 2.2); key.position.set(4, 6, 3); scene.add(key);

  const list = k.props.length ? k.props : Array.from({ length: Math.max(1, Math.round(k["prop-count"])) }, (_, i) => ({
    url: [ // the kit's own CC0 cuts; a page passes its own props through the same knob
      "models/marble_bust_01/marble_bust_01_1k.gltf", "models/horse_statue_01/horse_statue_01_1k.gltf",
      "models/concrete_cat_statue/concrete_cat_statue_1k.gltf", "models/Camera_01/Camera_01_1k.gltf",
      "models/rubber_duck_toy/rubber_duck_toy_1k.gltf",
    ][i % 5], at: [Math.sin(i * 2.1) * 9, 0, -6 - i * 5], scale: 1.6,
  }));
  const { GLTFLoader } = await import(CDN.threeAddons("loaders/GLTFLoader.js"));
  const props = [];
  for (const p of list) {
    let cut = null;
    try {
      const url0 = /^https?:|^\//.test(p.url) ? p.url : asset(p.url);   // kit paths resolve through the kit, not the page
      const gltf = await new Promise((res, rej) => new GLTFLoader().load(url0, res, undefined, rej));
      cut = gltf.scene;
    } catch { cut = null; }
    if (!cut) {                                   // an unreadable cut still stands in the course as a plain volume
      cut = new THREE.Mesh(new THREE.BoxGeometry(1, 1.4, 1),
        new THREE.MeshStandardMaterial({ color: 0x8a8a8a, roughness: 0.9 }));
    }
    cut.position.set(p.at[0], p.at[1], p.at[2]);
    cut.scale.setScalar(p.scale || 1);
    scene.add(cut); props.push(cut);
  }
  const goalMark = new THREE.Mesh(new THREE.RingGeometry(1.4, 1.7, 48),
    new THREE.MeshBasicMaterial({ color: 0xb91c1c, side: THREE.DoubleSide }));
  goalMark.rotation.x = -Math.PI / 2;
  goalMark.position.set(0, 0.02, -34);
  scene.add(goalMark);

  const hud = document.createElement("p");
  hud.className = CL + "-hud";
  if (k.hud === "timer") stage.appendChild(hud);
  const legend = k.legend ? (() => {
    const l = document.createElement("p"); l.className = CL + "-legend"; l.textContent = "W A S D  /  \u2126 \u2127 \u2128"; l.setAttribute("aria-hidden", "true");
    stage.appendChild(l); return l;
  })() : null;

  let audio = null;
  if (k.ambience) {
    audio = new Audio(k.ambience);
    audio.loop = true; audio.volume = k["ambience-volume"]; audio.preload = "auto";
    if (k["prewarm-audio"]) audio.load();
  }

  const held = new Set();
  const KEYMAP = k.keys === "arrows-only"
    ? { ArrowUp: "f", ArrowDown: "b", ArrowLeft: "l", ArrowRight: "r" }
    : { ArrowUp: "f", w: "f", W: "f", ArrowDown: "b", s: "b", S: "b", ArrowLeft: "l", a: "l", A: "l", ArrowRight: "r", d: "r", D: "r" };
  const down = (e) => { const m = KEYMAP[e.key]; if (!m) return; held.add(m); e.preventDefault(); };
  const up = (e) => { const m = KEYMAP[e.key]; if (!m) return; held.delete(m); };
  window.addEventListener("keydown", down, false);
  window.addEventListener("keyup", up, false);

  const vel = new THREE.Vector3();
  let elapsed = 0, raf = 0, first = true, disposed = false;
  const clockLast = { t: performance.now() };
  const loop = (now) => {
    raf = requestAnimationFrame(loop);
    const dt = Math.min(0.1, (now - clockLast.t) / 1000); clockLast.t = now;
    if (disposed) return;
    vel.set(0, 0, 0);
    if (held.has("f")) vel.z -= 1;
    if (held.has("b")) vel.z += 1;
    if (held.has("l")) vel.x -= 1;
    if (held.has("r")) vel.x += 1;
    if (k["turn-style"] === "yaw") rig.rotation.y += (held.has("l") ? 1 : 0) * 0.9 * dt - (held.has("r") ? 1 : 0) * 0.9 * dt;
    rig.position.addScaledVector(vel, k.speed * dt);
    elapsed += dt;
    if (k.hud === "timer") hud.textContent = String(Math.max(0, Math.ceil(k["hud-time"] - elapsed))).padStart(2, "0") + "s";
    renderer.render(scene, camera);
    if (first) {                                        // the preloader's crossfade into the first rendered frame
      first = false;
      stage.classList.add(CL + "-live");
    }
  };
  raf = requestAnimationFrame(loop);

  const resize = () => {
    const w = stage.clientWidth || 1, h = stage.clientHeight || 1;
    renderer.setSize(w, h, false);
    camera.aspect = w / h; camera.updateProjectionMatrix();
  };
  window.addEventListener("resize", resize, false);
  resize();

  return {
    update(n) {
      Object.assign(k, { ...defaults, ...n });
      camera.fov = k["camera-fov"]; camera.updateProjectionMatrix();
      if (!k.legend && legend) legend.remove();
    },
    destroy() {
      disposed = true; cancelAnimationFrame(raf);
      window.removeEventListener("keydown", down); window.removeEventListener("keyup", up);
      window.removeEventListener("resize", resize);
      audio?.pause?.();
      scene.traverse((o) => { o.geometry?.dispose?.(); o.material?.dispose?.(); });
      renderer.dispose(); stage.remove();
    },
  };
}
