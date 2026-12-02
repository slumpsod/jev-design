// library/features/pointer-steered-glb-hero/feature.js
//
// The hero is one 3D object that turns toward the pointer and keeps breathing when the pointer stops.
//
// Recipe (the YAML `how`): the pointer handler writes nothing but two viewport fractions into one mutable
// ref - no tween is started in the handler, so a fast mouse cannot queue work. One frame loop reads that
// ref and damps yaw/pitch toward (px-0.5)*2*yaw-range and (py-0.5)*2*pitch-range, with the per-frame
// factor normalised by frame time so 30 fps and 144 fps travel the same distance per second. Frames in
// which the pointer has not moved are counted; past `idle-frames` the object blends (progress
// min(idle/threshold,1)) into autonomous sine drift, plus a bob, with the key light on the same curve.
// Adapted from three.js examples webgl_animation_keyframes + three.js src/renderers/shaders/ShaderLib/meshphysical
// (MIT, (c) three.js authors) for the stock-material pipeline, and from @react-three/fiber's useFrame loop shape
// (MIT, (c) the r3f authors) for the one-loop-with-a-ref pattern. Written from our own reading of
// library/sources/sites/rolfjensen.yaml (study only: none of its code, model, copy or mark is used).
import { CDN, reducedMotion, coarsePointer } from "../../demo-kit/kit.js";

export const defaults = {
  model: "",                              // url or data URI of one GLB; the page normally passes kit MODELS.*
  "mobile-model": "",                       // a lighter cut, picked on coarse pointer / low power
  "yaw-range": 35,                          // deg
  "pitch-range": 25,
  "pointer-map": "viewport-fraction",       // | container-fraction | hotspot-plus-tilt
  "follow-strength": 0.08,                  // the damping factor, so how heavily the object lags the pointer
  "frame-normalise": true,
  "idle-frames": 90,
  "idle-spin-rate": 0.04,                   // radians/second of the self-driven turn
  "idle-bob": 0.02,                         // amplitude of the vertical breathing
  "light-drift": true,
  "hero-bleed": "full-bleed",               // | fit | bleed  - how far past the window the container may sit
  "bleed-insets": "left -40%, width 180%, height 215%",   // rides on the --pshg-* custom properties in feature.css
  "container-fade": 900,                    // ms opacity transition on the wrapper
  "tilt-steering": true,
  "hide-control": true,
  "model-fit": 0.3,                         // fraction of the STAGE height the object occupies (see notes)
  "prop-cards": 0,                          // flat cards standing in front of the object, reading as projects
  "prop-images": [],                        // image-list: textures for those cards, from the kit's photos()
  "prop-labels": [],                          // one short label per card, drawn on the card in the page's mono
  "prop-spread": 1.1,                       // how wide the cards stand in front of the object
  "prop-card-scale": 1,                     // the size of those cards against the object's own height
  "camera-fov": 32,
  "background-colour": null,                // null = transparent canvas, so the page's own bg shows through
  "env-source": "room",                       // | hdri | none  - reflections for a chrome state
  "pixel-ratio-cap": 2,
  "frame-rate-cap": 60,
  tint: null,                             // a colour multiplied into the painted material, so the object can be
                                          // brought into the page's grey register without re-texturing it
  "aria-label": "",
};

const norm = (base, over) => {              // knobs may be written "yaw-range" or yawRange; both work
  const out = {};
  for (const key in over) {
    const dashed = key.replace(/[A-Z]/g, (c) => "-" + c.toLowerCase());
    if (dashed in base) out[dashed] = over[key]; else out[key] = over[key];
  }
  return { ...base, ...out };
};
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
// frame-rate-normalised lerp: a per-frame factor f becomes this over dt seconds.
export const dampFactor = (f, dt) => 1 - Math.pow(clamp(1 - clamp(f, 0, 1), 1e-4, 1), clamp(dt, 0, 0.1) * 60);

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const CSS = "pshg";
  root.classList.add(CSS);

  // ---- the pointer ref: the only thing the handlers touch
  const pointer = { x: 0.5, y: 0.5, moved: false };
  let idleFrames = 0;
  let handlers = [];
  const on = (t, n, f, o) => { t.addEventListener(n, f, o); handlers.push([t, n, f, o]); };

  // ---- the container the template's layout owns (oversized, faded as one thing)
  let wrap = root.querySelector("." + CSS + "-stage");
  if (!wrap) {
    wrap = document.createElement("div");
    wrap.className = CSS + "-stage";
    root.insertBefore(wrap, root.firstChild);
  }
  wrap.style.setProperty("--pshg-fade", (k["container-fade"] || 0) + "ms");
  const insets = /left\s*([^,]+),\s*width\s*([^,]+),\s*height\s*([^,]+)/.exec(k["bleed-insets"] || "");
  if (k["hero-bleed"] === "fit") {
    wrap.style.setProperty("--pshg-left", "0%"); wrap.style.setProperty("--pshg-width", "100%");
    wrap.style.setProperty("--pshg-height", "100%"); wrap.style.setProperty("--pshg-top", "0%");
  } else if (insets) {
    wrap.style.setProperty("--pshg-left", insets[1].trim());
    wrap.style.setProperty("--pshg-width", insets[2].trim());
    wrap.style.setProperty("--pshg-height", insets[3].trim());
    wrap.style.setProperty("--pshg-top", "calc(50% - " + insets[3].trim() + " / 2)");
  }

  let THREE = null, renderer = null, scene = null, camera = null, key = null, fill = null, rig = null;
  let model = null, cards = [], env = null, materials = [], cv = null;
  let disposed = false, raf = 0, hidden = false;

  // ---- read the pointer
  const mapPointer = (e) => {
    const b = k["pointer-map"] === "container-fraction" ? wrap.getBoundingClientRect() : null;
    if (b) {
      pointer.x = clamp((e.clientX - b.left) / b.width, 0, 1);
      pointer.y = clamp((e.clientY - b.top) / b.height, 0, 1);
    } else {
      pointer.x = clamp(e.clientX / window.innerWidth, 0, 1);
      pointer.y = clamp(e.clientY / window.innerHeight, 0, 1);
    }
    pointer.moved = true;
  };
  if (!coarsePointer && k["pointer-map"] !== "hotspot-plus-tilt") on(window, "pointermove", mapPointer, false);

  // touch path: an invisible hotspot over the scene plus device tilt, mapped into the same ref
  const hotspot = root.querySelector("[data-hero-hotspot]");
  if (k["pointer-map"] === "hotspot-plus-tilt" || coarsePointer) {
    if (hotspot) on(hotspot, "pointermove", (e) => {
      const b = hotspot.getBoundingClientRect();
      pointer.x = clamp((e.clientX - b.left) / b.width, 0, 1);
      pointer.y = clamp((e.clientY - b.top) / b.height, 0, 1);
      pointer.moved = true;
    }, false);
    if (k["tilt-steering"]) on(window, "deviceorientation", (e) => {
      const g = e.gamma == null ? 0 : clamp(e.gamma / 45, -1, 1);
      const b = clamp(e.beta == null ? 0 : (e.beta - 45) / 45, -1, 1);
      pointer.x = clamp(0.5 + g * 0.5, 0, 1); pointer.y = clamp(0.5 + b * 0.5, 0, 1);
      pointer.moved = true;
    }, false);
  }

  const api = {
    pointer, addFrameTask: null, hide: null, show: null, three: null,
    get scene() { return scene; }, get camera() { return camera; },
    get model() { return model; }, get materials() { return materials; },
    get env() { return env; }, get renderer() { return renderer; }, get canvas() { return cv || renderer?.domElement || null; },
  };

  const fallback = (why) => {                 // the no_webgl fallback: the composition survives, the steering does not
    wrap.classList.add(CSS + "-still");
    root.dispatchEvent(new CustomEvent("hero:no-webgl", { detail: { why }, bubbles: true }));
    window.jevSteeredHero = { ...api, still: true, reason: why, ready: true };
    return api;
  };

  try {
    THREE = await import("three");           // host page supplies the importmap...
  } catch {
    try { THREE = await import(CDN.three); } catch { THREE = null; }   // ...or the kit's pinned build
  }
  if (!THREE) return fallback("three import failed");
  try {
    const probe = document.createElement("canvas");
    if (!probe.getContext("webgl2")) return fallback("no webgl2");
    cv = document.createElement("canvas"); cv.setAttribute("aria-hidden", "true"); wrap.appendChild(cv);
  } catch { return fallback("context creation refused"); }

  try {
    renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: true,
      powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, k["pixel-ratio-cap"]));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;

    scene = new THREE.Scene();
    if (k["background-colour"]) scene.background = new THREE.Color(k["background-colour"]);
    camera = new THREE.PerspectiveCamera(k["camera-fov"], 1, 0.05, 40);

    // a rig that swings with the pointer, so the specular travel keeps moving even when the object is still
    rig = new THREE.Group();
    key = new THREE.DirectionalLight(0xffffff, 2.5);
    fill = new THREE.DirectionalLight(0xc8c8c8, 0.7);
    const amb = new THREE.HemisphereLight(0xdcdded, 0x111111, 0.55);
    key.position.set(1.6, 1.9, 2.4); fill.position.set(-2.2, 0.4, 1.4);
    rig.add(key, fill, amb); scene.add(rig);

    if (k["env-source"] !== "none") {
      const pmrem = new THREE.PMREMGenerator(renderer);
      try {
        // a studio of our own making, drawn rather than downloaded: a dark surround and three lit panels,
        // which is what lets a later chrome state read as polished metal (dark body, bright band) instead of
        // plaster. RoomEnvironment is used only if the drawn studio somehow fails to build.
        const g = new THREE.Scene();
        g.add(new THREE.Mesh(new THREE.SphereGeometry(9, 16, 12),
          new THREE.MeshBasicMaterial({ color: 0x0a0a0a, side: THREE.BackSide })));
        const panel = (w, h, x, y, z, ry, c) => {
          const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: c }));
          m.position.set(x, y, z); m.rotation.y = ry; g.add(m);
        };
        panel(2.4, 6.2, -4.2, 1.2, 2.4, 0.95, 0xffffff);       // key strip, the bright band
        panel(5.0, 1.2, 0.4, 5.4, -1.2, 0.0, 0xf2f2f2);        // soft box overhead
        panel(1.2, 3.4, 4.4, 0.4, 1.6, -0.85, 0x9a9a9a);       // rim, cooler and weaker
        env = pmrem.fromScene(g, 0.02).texture;
      } catch {
        const { RoomEnvironment } = await import(CDN.threeAddons("environments/RoomEnvironment.js"));
        env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      }
      pmrem.dispose();
      scene.environment = env;
    }
    // ---- the object
    const url = (coarsePointer && k["mobile-model"]) ? k["mobile-model"] : (k.model || k["mobile-model"]);
    if (url) {
      const { GLTFLoader } = await import(CDN.threeAddons("loaders/GLTFLoader.js"));
      const gltf = await new Promise((res, rej) => new GLTFLoader().load(url, res, undefined, rej));
      model = gltf.scene;
      { // recentre and normalise to unit height, so every other knob is in the object's own units
        const box = new THREE.Box3().setFromObject(model), size = new THREE.Vector3(), cbox = new THREE.Vector3();
        box.getSize(size); box.getCenter(cbox);
        const s = 1 / Math.max(1e-4, size.y);
        model.scale.setScalar(s); model.position.copy(cbox).multiplyScalar(-s).add(new THREE.Vector3(0, 0, 0));
      }
      model.traverse((o) => {
        if (!o.isMesh) return;
        const m = o.material;
        if (m && "metalness" in m) {
          m.envMap = env || null; m.envMapIntensity = 0.55;
          m.metalness = 0.02; m.roughness = 0.72;
          if (k.tint) m.color.set(k.tint);          // the tint multiplies the maps: the object joins the page's greys
          materials.push(m);
        }
      });
    } else {                                                  // a stand-in object so the slot is never empty
      model = new THREE.Mesh(new THREE.IcosahedronGeometry(0.5, 3),
        new THREE.MeshStandardMaterial({ color: 0xdcdded, roughness: 0.7, metalness: 0.02, envMap: env }));
      materials.push(model.material);
    }
    model.name = "steered-object";
    const pivot = new THREE.Group(); pivot.add(model); scene.add(pivot);

    // ---- the props in front of it: flat cards that read as projects, not as DOM cards
    if (k["prop-cards"] > 0) {
      const n = Math.round(k["prop-cards"]);
      for (let i = 0; i < n; i++) {
        const im = k["prop-images"][i % (k["prop-images"].length || 1)] || "";
        const lab = k["prop-labels"][i % (k["prop-labels"].length || 1)] || "";
        const cv = document.createElement("canvas"); cv.width = 512; cv.height = 640;
        const g2 = cv.getContext("2d");
        g2.fillStyle = "#1a1a1a"; g2.fillRect(0, 0, 512, 640);   // a card the ground can never swallow
        const tex = new THREE.CanvasTexture(cv);
        const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9, metalness: 0, transparent: true });
        const w2 = 0.3 * (k["prop-card-scale"] ?? 1), h2 = 0.38 * (k["prop-card-scale"] ?? 1);
        const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w2, h2), mat);
        // furniture, not a slide deck: the cards stand to the object's sides and below its head -
        // close enough to be caught by the same light and to swing with the object, far enough that
        // none of them sits in front of the silhouette. prop-spread opens the fan.
        const side = i % 2 ? 1 : -1;
        const rank = Math.floor(i / 2);
        const off = (0.5 + 0.34 * rank) * (0.6 + 0.4 * k["prop-spread"]);
        mesh.position.set(side * off, 0.04 - 0.2 * rank, 0.5 + 0.1 * i);
        mesh.rotation.set(0.04, -side * (0.14 + 0.1 * rank), 0.015 + 0.02 * rank);
        const card = { mesh, tex, g2, im, lab, done: false };
        cards.push(card);
        const put = async (c) => {                          // the photo goes on the card; the label is set in the page's mono
          if (c.done) return;
          try {
            if (c.im) {
              const img = new Image(); img.crossOrigin = "anonymous";
              await new Promise((r2, j2) => { img.onload = r2; img.onerror = j2; img.src = c.im; });
              // cover the card with the photograph, keeping its own aspect
              const sc = Math.max(512 / img.naturalWidth, 640 / img.naturalHeight);
              const w = img.naturalWidth * sc, h = img.naturalHeight * sc;
              g2.drawImage(img, (512 - w) / 2, (640 - h) / 2, w, h);
              // then the wash: the card joins the page's greys instead of printing a colour snapshot
              g2.globalCompositeOperation = "saturation";
              g2.fillStyle = "hsl(0, 0%, 50%)"; g2.fillRect(0, 0, 512, 640);
              g2.globalCompositeOperation = "source-over";
              g2.fillStyle = "rgba(12, 12, 12, 0.42)"; g2.fillRect(0, 0, 512, 640);
            }
          } catch {}
          g2.fillStyle = "#dcdded";
          g2.font = "400 30px " + (getComputedStyle(root).getPropertyValue("--font-mono") || "monospace");
          g2.strokeStyle = "rgba(220, 221, 221, 0.5)"; g2.lineWidth = 2;   // a hairline frame: the card reads as an
          g2.strokeRect(1, 1, 510, 638);                                        // object in the scene, not a dead pixel
          if (c.lab) g2.fillText(String(c.lab).toUpperCase().slice(0, 18), 22, 606);
          c.tex.needsUpdate = true; c.done = true;
        };
        card.put = put;
        pivot.add(mesh);
      }
    }

    // ---- fit the object to a fraction of the STAGE, whatever the container's own size is
    // fit: the object's height becomes `model-fit` of the STAGE height, whatever the container's own size is.
    // The container is taller than the stage (hero-bleed), so the canvas sees 2*d*tan(fov/2) world units across
    // its own height, and the stage shows only stageH/wrapH of that.
    const fit = () => {
      const stageH = root.getBoundingClientRect().height || window.innerHeight;
      const wrapH = wrap.getBoundingClientRect().height || stageH;
      const f = clamp(k["model-fit"], 0.03, 3);
      const d = 1 / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)) * (wrapH / stageH) / f;
      camera.position.set(0, 0, d);
      camera.near = Math.max(0.02, d * 0.02); camera.far = d * 4;
      camera.lookAt(0, 0, 0); camera.updateProjectionMatrix();
      return { d };
    };
    let fitInfo = fit();

    const resize = () => {
      const w = wrap.clientWidth || 1, h = wrap.clientHeight || 1;
      renderer.setSize(w, h, false);
      camera.aspect = w / h; camera.updateProjectionMatrix();
      fitInfo = fit();
    };
    on(window, "resize", resize, false);
    resize();

    // ---- one loop for the whole stage
    const clock = { t: 0, last: performance.now(), idleQ: 0, idleBase: 0, yaw: 0, pitch: 0, bob: 0 };
    let extraTasks = [];
    api.addFrameTask = (f) => { extraTasks.push(f); return () => { extraTasks = extraTasks.filter((x) => x !== f); }; };
    const loop = (now) => {
      raf = requestAnimationFrame(loop);
      const dt = clamp((now - clock.last) / 1000, 0, 0.1); clock.last = now; clock.t += dt;
      if (disposed) return;
      if (pointer.moved) idleFrames = 0; else idleFrames++;
      pointer.moved = false;
      const q = reducedMotion ? 0 : clamp(idleFrames / Math.max(1, k["idle-frames"]), 0, 1);
      clock.idleQ = q;
      const yawRange = THREE.MathUtils.degToRad(k["yaw-range"]), pitchRange = THREE.MathUtils.degToRad(k["pitch-range"]);
      // reduced motion holds one authored angle and breathes once in twenty seconds; nobody steers.
      const breathe = 0.02 * Math.sin(clock.t * (2 * Math.PI / 20));
      const targetYaw = reducedMotion ? 0.35 + breathe
        : (pointer.x - 0.5) * 2 * yawRange * (1 - q) + (clock.idleBase + clock.t * k["idle-spin-rate"]) * q;
      const targetPitch = reducedMotion ? -0.05
        : (pointer.y - 0.5) * 2 * pitchRange * (1 - q) + breathe * 0.5 * q;
      const a = dampFactor(k["follow-strength"], dt);
      clock.yaw += (targetYaw - clock.yaw) * a;
      clock.pitch += (targetPitch - clock.pitch) * a;
      pivot.rotation.set(clock.pitch, clock.yaw, 0);
      const bobA = k["idle-bob"] * Math.sin(clock.t * 0.9);
      pivot.position.y = (reducedMotion ? 0.012 * Math.sin(clock.t * (2 * Math.PI / 20)) : bobA * q);
      if (k["light-drift"]) {
        const s = clock.t * 0.22;
        key.position.set(Math.cos(s) * 2.2, 1.9, Math.sin(s) * 2.2);
        rig.rotation.y = clock.yaw * 0.4;
      }
      for (const tk of extraTasks) tk(clock.t, dt, q);
      renderer.render(scene, camera);
    };
    raf = requestAnimationFrame(loop);

    // ---- the hide control: the page's own button, wired here (no content authored in the module)
    const hideBtn = root.querySelector("[data-hero-hide]");
    const setShown = (v) => {
      hidden = !v;
      wrap.style.opacity = hidden ? "0" : "1";
      wrap.style.pointerEvents = hidden ? "none" : "";
      root.dispatchEvent(new CustomEvent(hidden ? "hero:hidden" : "hero:shown", { bubbles: true }));
    };
    api.hide = () => setShown(false); api.show = () => setShown(true);
    if (hideBtn && k["hide-control"]) on(hideBtn, "click", () => setShown(wrap.style.opacity !== "0"), false);

    on(renderer.domElement, "webglcontextlost", (e) => { e.preventDefault(); wrap.classList.add(CSS + "-still"); }, false);
    on(renderer.domElement, "webglcontextrestored", () => { wrap.classList.remove(CSS + "-still"); resize(); }, false);

    // the click-state features hang their clocks on this loop: addFrameTask is published both flat and as api
    window.jevSteeredHero = { ...api, api, three: THREE, ready: true, stage: root, wrap };
    for (const c of cards) c.put(c);
    root.dispatchEvent(new CustomEvent("hero:ready", { bubbles: true }));
    window.__splashHeroReady = true;
    return {
      update(next) {
        const kk = norm(defaults, next);
        const before = JSON.stringify([k["model-fit"], k["prop-cards"], k["prop-images"], k["prop-labels"],
          k["camera-fov"], k["pixel-ratio-cap"], k["container-fade"], k["hero-bleed"], k["bleed-insets"]]);
        Object.assign(k, kk);
        if (k["container-fade"] != null) wrap.style.setProperty("--pshg-fade", k["container-fade"] + "ms");
        if (k["pixel-ratio-cap"]) renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, k["pixel-ratio-cap"]));
        if (before.indexOf(String(k["model-fit"])) !== 0) {}                       // no-op guard, kept for readability
        for (const key2 of ["model-fit", "camera-fov", "prop-cards", "prop-images", "prop-labels"]) {
          if (kk[key2] !== undefined) { resize(); if (key2.startsWith("prop-")) for (const c of cards) c.put(c); }
        }
      },
      destroy() {
        disposed = true; cancelAnimationFrame(raf);
        for (const [t, n, f, o] of handlers) t.removeEventListener(n, f, o);
        handlers.length = 0;
        for (const c of cards) { c.tex.dispose?.(); c.mesh.geometry.dispose?.(); }
        materials.forEach((m) => { if (m?.dispose) m.userData = null; });
        env?.dispose?.();
        renderer?.dispose();
        renderer?.forceContextRestore?.();
        renderer?.domElement?.remove?.();
        if (window.jevSteeredHero?.stage === root) delete window.jevSteeredHero;
      },
    };
  } catch (e) {
    return fallback("three build failed: " + (e && e.message || e));
  }
}
