// library/features/pointer-parallax-camera/feature.js
//
// A camera that leans toward the pointer: the pointer becomes one pan/tilt pair, both axes ease toward it with a
// dt-normalised lerp, and the camera consumes the eased pair - rotating about its own position (the composition stays
// centred), moving (true translation parallax) or both. Art planes at different depths each take their own share of
// the lean, so a sky stays put while a figure in front shifts. Two courtesies: it yields to a drag (copying a named
// source camera while the drag is fast) and, on touch, reads deviceorientation against a slowly following baseline.
//
// Written from the behaviour in library/sources/sites/shopifyeditions.yaml (study only; none of that site's art, code
// or copy is used). three.js (MIT) and GSAP from the kit's pinned CDN. The page supplies the art; this module has none.
import { CDN, reducedMotion, coarsePointer } from "../../demo-kit/kit.js";

export const defaults = {
  "pan-range": 0.1, "tilt-range": 0.1, "smoothness": 0.1, "gaze": 1,
  "camera-mode": "rotate",              // rotate | translate | mix
  "layer-depths": [],                   // [{plane, depth}]; empty derives each plane's share from its z
  "copy-source": "", "yield-velocity": 0.05, "gyro-baseline": 0.006, "fov-keyframes": false,
  "reduced-motion": "drop",             // drop | still-frame
  // the art: [{ src, z, x, y, height (world units) | cover: true, rotate, flip }]; z is toward the camera
  "planes": [],
  "fov": 40, "distance": 10, "background": "#0b0d10",
  "parallax": 0.9,                      // how strongly planes take their share of the lean (rotate mode)
  "intro": true, "pixel-ratio-cap": 2,
};

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  root = root && root.nodeType === 1 ? root : document.body;
  if (getComputedStyle(root).position === "static") root.style.position = "relative";
  const box = document.createElement("div");
  box.className = "pointer-parallax-camera";
  box.setAttribute("aria-hidden", "true");
  Object.assign(box.style, { position: "absolute", inset: "0", overflow: "hidden", pointerEvents: "none", zIndex: "0", background: k["background"] });
  const cv = document.createElement("canvas");
  Object.assign(cv.style, { position: "absolute", inset: "0", width: "100%", height: "100%" });
  box.append(cv); root.prepend(box);

  let T, R;
  try { T = await import(CDN.three); R = new T.WebGLRenderer({ canvas: cv, antialias: true, alpha: false }); }
  catch { box.remove(); return { ok: false, why: "no WebGL", update() {}, destroy() {} }; }
  const G = await import(CDN.gsap), gsap = G.gsap || G.default || G;
  const scene = new T.Scene(), camera = new T.PerspectiveCamera(k["fov"], 1, 0.1, 200);
  scene.background = new T.Color(k["background"]);
  const loader = new T.TextureLoader(); loader.setCrossOrigin("anonymous");
  const planes = [];
  const kill = [];
  let W = 1, H = 1, raf = 0, last = 0, dead = false;
  const P = { x: 0, y: 0 };                       // pointer, -1..1
  const cur = { pan: 0, tilt: 0, gaze: k["gaze"] };
  const copy = { cam: null, vel: 0 };
  const base = new T.Vector3();

  const unit = () => 2 * k["distance"] * Math.tan((camera.fov * Math.PI) / 360);   // world height visible at z = 0

  function addPlane(def, idx) {
    return new Promise((resolve) => {
      loader.load(def.src, (tex) => {
        tex.colorSpace = T.SRGBColorSpace; tex.anisotropy = 4;
        const ar = tex.image.width / tex.image.height;
        const mat = new T.MeshBasicMaterial({ map: tex, transparent: true, opacity: k["intro"] ? 0 : 1, depthWrite: false, fog: false });
        const mesh = new T.Mesh(new T.PlaneGeometry(1, 1), mat);
        const p = { def, mesh, ar, e: k["intro"] ? 0 : 1, idx };
        planes[idx] = p; place(p); scene.add(mesh); resolve(p);
      }, undefined, () => { planes[idx] = null; resolve(null); });
    });
  }
  function place(p) {
    const d = p.def, z = d.z || 0, dist = k["distance"] - z;
    const visH = 2 * dist * Math.tan((camera.fov * Math.PI) / 360), visW = visH * (W / H);
    let h = d.height || 2;
    if (d.cover) {                                                // fill the frame, plus margin for the lean
      const need = 1.28; h = Math.max(visH * need, (visW * need) / p.ar);
    }
    p.h = h; p.w = h * p.ar;
    p.mesh.scale.set(p.w * (d.flip ? -1 : 1), h, 1);
    p.mesh.rotation.z = d.rotate || 0;
    p.mesh.renderOrder = z;
    base.set(d.x || 0, d.y || 0, z); p.base = base.clone();
    p.mesh.position.copy(p.base);
  }
  const shareOf = (p) => {
    const ld = [].concat(typeof k["layer-depths"] === "string" ? safe(k["layer-depths"]) : k["layer-depths"]);
    const f = ld.find((l) => l.plane === p.idx || l.plane === p.def.name);
    return f ? f.depth : 1;
  };
  const safe = (s) => { try { return JSON.parse(s); } catch { return []; } };

  function size() {
    W = Math.max(1, box.clientWidth); H = Math.max(1, box.clientHeight);
    R.setPixelRatio(Math.min(k["pixel-ratio-cap"], devicePixelRatio || 1));
    R.setSize(W, H, false); camera.aspect = W / H; camera.fov = k["fov"]; camera.updateProjectionMatrix();
    planes.forEach((p) => p && place(p));
    frame(true);
  }

  // ---- input: pointer on pointer devices, deviceorientation on touch ------------------------------------------------
  const onMove = (e) => { P.x = (e.clientX / innerWidth) * 2 - 1; P.y = (e.clientY / innerHeight) * 2 - 1; kick(); };
  addEventListener("pointermove", onMove, { passive: true }); kill.push(() => removeEventListener("pointermove", onMove));
  const gyro = { base: null, x: 0, y: 0 };
  if (coarsePointer && window.DeviceOrientationEvent) {
    const onOri = (e) => {
      if (e.gamma == null) return;
      const live = { x: (e.gamma || 0) / 30, y: ((e.beta || 0) - 45) / 30 };
      if (!gyro.base) gyro.base = { ...live };
      gyro.base.x += (live.x - gyro.base.x) * k["gyro-baseline"]; gyro.base.y += (live.y - gyro.base.y) * k["gyro-baseline"];
      P.x = Math.max(-1, Math.min(1, live.x - gyro.base.x)); P.y = Math.max(-1, Math.min(1, live.y - gyro.base.y)); kick();
    };
    addEventListener("deviceorientation", onOri); kill.push(() => removeEventListener("deviceorientation", onOri));
  }

  // ---- the loop: two numbers per frame ----------------------------------------------------------------------------
  const still = reducedMotion;
  function frame(force) {
    const now = performance.now(), dt = Math.min(0.1, (now - last) / 1000 || 0.016); last = now;
    const yielding = copy.cam && copy.vel > k["yield-velocity"];
    const gz = still ? 0 : k["gaze"] * (yielding ? 0 : 1);
    cur.gaze += (gz - cur.gaze) * (1 - Math.pow(1 - 0.12, dt * 60));
    const tp = -P.x * k["pan-range"] * cur.gaze, tt = -P.y * k["tilt-range"] * cur.gaze;
    const s = 1 - Math.pow(1 - k["smoothness"], dt * 60);             // dt-normalised lerp
    cur.pan += (tp - cur.pan) * s; cur.tilt += (tt - cur.tilt) * s;
    const mode = k["camera-mode"], D = k["distance"];
    camera.position.set(0, 0, D);
    camera.rotation.set(0, 0, 0);
    if (mode === "rotate" || mode === "mix") {
      const w = mode === "mix" ? 0.5 : 1;
      camera.rotation.y = cur.pan * w; camera.rotation.x = -cur.tilt * w;       // about its own position
    }
    if (mode === "translate" || mode === "mix") {
      const w = mode === "mix" ? 0.5 : 1;
      camera.position.x = -Math.sin(cur.pan) * D * 0.55 * w * 2; camera.position.y = Math.sin(cur.tilt) * D * 0.55 * w * 2;
      camera.lookAt(0, 0, 0);
      if (mode === "mix") { camera.rotation.y += cur.pan * 0.0; }
    }
    if (yielding) { camera.position.lerp(copy.cam.position, 0.2); camera.quaternion.slerp(copy.cam.quaternion, 0.2); }
    // each plane takes its own share of the angle (rotate / mix); translate has real parallax already
    for (const p of planes) {
      if (!p) continue;
      const sh = shareOf(p), z = p.base.z;
      let ox = 0, oy = 0;
      if (mode !== "translate") { const w = mode === "mix" ? 0.5 : 1; ox = Math.tan(cur.pan) * z * k["parallax"] * sh * w * -1; oy = Math.tan(cur.tilt) * z * k["parallax"] * sh * w; }
      const rise = (1 - p.e) * (0.9 + z * 0.12);
      p.mesh.position.set(p.base.x + ox, p.base.y + oy - rise, z);
      p.mesh.material.opacity = p.e;
    }
    R.render(scene, camera);
    const moving = Math.abs(tp - cur.pan) + Math.abs(tt - cur.tilt) > 1e-4 || Math.abs(gz - cur.gaze) > 1e-3 || planes.some((p) => p && p.e < 1);
    if (!force && moving) kick();
  }
  function kick() { if (!raf && !dead && !document.hidden) raf = requestAnimationFrame((t) => { raf = 0; frame(); }); }
  const io = new IntersectionObserver((es) => { if (es[0].isIntersecting) kick(); }); io.observe(box); kill.push(() => io.disconnect());
  const ro = new ResizeObserver(size); ro.observe(box); kill.push(() => ro.disconnect());

  await Promise.all(k["planes"].map(addPlane));
  size();
  function reveal() {
    planes.forEach((p, i) => p && gsap.to(p, { e: 1, duration: 1.6, delay: 0.1 + i * 0.12, ease: "expo.out", onUpdate: kick }));
  }
  if (k["intro"] && !still) reveal(); else planes.forEach((p) => { if (p) p.e = 1; });
  frame(true); kick();

  const api = {
    ok: true, planes, camera, scene,
    get lean() { return { pan: cur.pan, tilt: cur.tilt }; },
    point(x, y) { P.x = x; P.y = y; kick(); return api; },                 // for scripts and demos: aim without a pointer
    setSource(cam) { copy.cam = cam; return api; },                        // the camera copied while a drag is fast
    drag(v) { copy.vel = v; kick(); return api; },                         // drag velocity from the page
    reveal,
    update(next) {
      Object.assign(k, next);
      if (next.fov != null) { camera.fov = k.fov; camera.updateProjectionMatrix(); planes.forEach((p) => p && place(p)); }
      if (next.background) { scene.background.set(k.background); box.style.background = k.background; }
      kick(); frame(true); return api;
    },
    destroy() {
      dead = true; cancelAnimationFrame(raf); kill.forEach((f) => { try { f(); } catch {} });
      planes.forEach((p) => { if (p) { p.mesh.geometry.dispose(); p.mesh.material.map?.dispose(); p.mesh.material.dispose(); } });
      R.dispose(); R.forceContextLoss(); box.remove();
    },
  };
  return api;
}
