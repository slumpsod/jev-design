// library/features/scroll-scrub-model-morph/feature.js
// Our own scroll-scrubbed 3D block: the DOM block is measured into the shared bounds object, its scroll progress
// drives a reveal travelling through the model, and the object turns slowly while it does. three.js and its loaders
// come from the kit's pinned CDN (MIT); models come from library/assets/ (CC0). No model or render from any studied
// site is used.
import { CDN, asset, HDRI, reducedMotion, coarsePointer } from "../../demo-kit/kit.js";

export const defaults = {
  "block-selector": "[data-gl-scene]",     // the DOM block this scene belongs to
  "model-file": null,                   // an authored glb href, or kit: kit.asset(kit.MODELS.bust)
  "progress-map": "linear",               // | eased-out | ping-pong
  "reveal-edge": "planar-cut",          // | curved-cut | radial-wipe | mask-texture
  "mask-image": null,                   // a greyscale href for mask-texture
  "reveal-min": 0, "reveal-max": 1,
  "morph-duration": 2,
  "morph-easing": "power2.inOut",
  "autorotate-speed": 0.2,              // radians/s of turn while the block is on screen
  "fixed-angle": 0,                     // degrees, used by reduced motion and poster states
  "part-names": null,                   // two named parts to morph between inside one glb
  "model-source": "one-glb-named-parts",  // | separate-glbs | sprite-frames
  "clone-own-uniforms": true,           // this scene's material copy, so the hero object is unaffected
  "scale-override": null,               // "6.9,6.9,7.1" style non-uniform scale for a reveal clone
  "scrub-back": true,
  "per-scene-preset": null,             // {id: {speed, angle, reveal}} overrides, applied by scene id
  "poster-frame": "none",               // | still-image | flat-silhouette
  "environment": "studio-hdri",         // | matcap | flat-light
  "exposure": 1.25,                     // tone-mapping exposure
  "env-intensity": 1.6,                 // how strongly the studio HDRI lights the object
  "key-light": 1,                       // 0..2: the key / rim / fill rig over the HDRI (0 = HDRI alone)
};

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const THREE = await import(CDN.three);
  const block = (root && root.nodeType === 1) ? root
    : document.querySelector(k["block-selector"]);
  if (!block) return { update() {}, destroy() {} };
  const id = block.dataset.glScene || "model";
  const canvas = document.createElement("canvas");
  canvas.className = "scroll-scrub-model-morph-canvas";
  block.appendChild(canvas);

  let renderer = null;
  try { renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true }); } catch (e) { renderer = null; }
  if (!renderer) {                                          // no WebGL: the block keeps a poster, not a canvas
    block.classList.add("jev-poster", k["poster-frame"] === "flat-silhouette" ? "is-silhouette" : "is-still");
    return { update() {}, destroy() { block.classList.remove("jev-poster"); } };
  }
  renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;          // filmic roll-off: bright metal, no clipped white
  renderer.toneMappingExposure = k.exposure;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(34, 1, 0.05, 200);
  camera.position.set(0, 0.1, 4);

  let env = null, pmrem = null;
  const rig = [];
  if (k.environment === "studio-hdri") {                       // generated softbox equirect: cheap, no .hdr fetch
    const c = document.createElement("canvas"); c.width = 256; c.height = 128;
    const g = c.getContext("2d");
    const grad = g.createLinearGradient(0, 0, 0, 128);
    grad.addColorStop(0, "#f6f6f2"); grad.addColorStop(0.5, "#c3c4bb"); grad.addColorStop(1, "#2b2d26");
    g.fillStyle = grad; g.fillRect(0, 0, 256, 128);
    g.fillStyle = "rgba(255,255,255,.9)"; g.fillRect(60, 6, 90, 26); g.fillRect(180, 20, 40, 60);
    const tex = new THREE.CanvasTexture(c);
    tex.mapping = THREE.EquirectangularReflectionMapping; tex.colorSpace = THREE.SRGBColorSpace;
    pmrem = new THREE.PMREMGenerator(renderer);
    env = pmrem.fromEquirectangular(tex).texture;
    scene.environment = env; tex.dispose();
    try {                                                     // upgrade to the kit's CC0 studio HDRI when it loads
      const { HDRLoader } = await import(CDN.threeAddons("loaders/HDRLoader.js"));
      const hdr = await new HDRLoader().loadAsync(asset(HDRI.studio));
      hdr.mapping = THREE.EquirectangularReflectionMapping;
      const real = pmrem.fromEquirectangular(hdr).texture;
      hdr.dispose(); env.dispose(); env = real; scene.environment = env; scene.environmentIntensity = k["env-intensity"];
    } catch (e) { /* the painted softbox stays */ }
    // a photographer's rig on top of the HDRI: the small studio alone leaves dark painted metal near black
    const key = new THREE.DirectionalLight(0xfff6ea, 2.4 * k["key-light"]); key.position.set(-3, 4, 5);
    const rim = new THREE.DirectionalLight(0xe6efff, 3.0 * k["key-light"]); rim.position.set(4, 2.5, -4);
    const fill = new THREE.HemisphereLight(0xf2f2ea, 0x3a3c33, 0.6 * k["key-light"]);
    scene.add(key, rim, fill); rig.push(key, rim, fill);
  } else {
    scene.add(new THREE.HemisphereLight(0xf2f2ea, 0x4a4d3f, 1.3));
    const dl = new THREE.DirectionalLight(0xffffff, 1.1); dl.position.set(-4, 8, 6); scene.add(dl);
  }

  const U = { uReveal: { value: 0 }, uEdge: { value: k["reveal-edge"] }, uMask: { value: null },
    uAngle: { value: (k["fixed-angle"] * Math.PI) / 180 },
    uFit: { value: new THREE.Matrix4() } };          // world -> the pivot's frame (the fitted model, before its turn)
  const inject = (mat) => {
    if (!k["clone-own-uniforms"]) return mat;            // share the material only when the page asks for it
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uReveal = U.uReveal; sh.uniforms.uAngle = U.uAngle; sh.uniforms.uMask = U.uMask;
      sh.vertexShader = "varying vec3 vLocal;\n" + sh.vertexShader.replace("#include <begin_vertex>",
        "#include <begin_vertex>\n vLocal = (uFit * modelMatrix * vec4(position, 1.0)).xyz;");
      sh.uniforms.uFit = U.uFit;
      sh.vertexShader = "uniform mat4 uFit;\n" + sh.vertexShader;
      const curveEdge = k["reveal-edge"] === "curved-cut" ? "edge += sin((vLocal.x + 1.4) * 2.2) * 0.16;"
        : k["reveal-edge"] === "radial-wipe" ? "edge = length(vLocal.xy) / 1.6;" : "";
      const head = "varying vec3 vLocal; uniform float uReveal; uniform float uAngle; uniform sampler2D uMask;\n";
      const body = [
        "#include <clipping_planes_fragment>",
        "float edge = (vLocal.y + 1.4) / 2.8;",
        "if (uAngle > -100.0) {",
        "  float r = uAngle;",
        "  vec2 p = vec2(vLocal.x * cos(r) - vLocal.y * sin(r), vLocal.x * sin(r) + vLocal.y * cos(r));",
        "  edge = (p.y + 1.4) / 2.8;",
        "  " + curveEdge,
        "}",
        "if (uReveal < 1.5) { if (edge > uReveal) discard; }",
        "float band = smoothstep(uReveal - 0.05, uReveal, edge) * (1.0 - smoothstep(uReveal, uReveal + 0.02, edge));",
        "diffuseColor.rgb += band * 0.18;",
      ].join("\n");
      sh.fragmentShader = head + sh.fragmentShader.replace("#include <clipping_planes_fragment>", body);
    };
    mat.needsUpdate = true;
    return mat;
  };

  let obj = null, parts = [];
  const pivot = new THREE.Group();                 // turns; the fitted, centred model sits inside it
  const finish = (loaded) => {
    obj = loaded;
    const box = new THREE.Box3().setFromObject(obj);
    const size = box.getSize(new THREE.Vector3()), centre = box.getCenter(new THREE.Vector3());
    const fit = 2.0 / Math.max(size.x, size.y, size.z);
    obj.scale.multiplyScalar(fit);
    if (k["scale-override"]) { const s = k["scale-override"].split(/[\s,]+/).map(Number);
      if (s.length === 3) obj.scale.set(s[0], s[1], s[2]); }
    obj.position.sub(centre.multiplyScalar(fit));
    obj.traverse((m) => {
      if (!m.isMesh) return;
      m.material = inject(m.material && Array.isArray(m.material) ? m.material[0] : m.material);
      if (k.environment === "matcap") {
        const c = document.createElement("canvas"); c.width = c.height = 64;
        const g = c.getContext("2d"); const rg = g.createRadialGradient(22, 20, 2, 32, 32, 40);
        rg.addColorStop(0, "#ffffff"); rg.addColorStop(0.55, "#b9bbb0"); rg.addColorStop(1, "#2f3128");
        g.fillStyle = rg; g.fillRect(0, 0, 64, 64);
        m.material = new THREE.MeshMatcapMaterial({ matcap: new THREE.CanvasTexture(c) });
      }
      if (k["part-names"]) { const found = obj.getObjectByName(k["part-names"][0]); if (found) parts.push(found); }
    });
    pivot.add(obj); scene.add(pivot);
  };
  if (k["model-file"]) {
    const { GLTFLoader } = await import(CDN.threeAddons("loaders/GLTFLoader.js"));
    try {
      const gltf = await new GLTFLoader().loadAsync(k["model-file"]);
      finish(gltf.scene);
    } catch (e) { block.classList.add("jev-poster"); }      // a dead href must not take the page down
  } else {                                                    // a stand-in object so the knob path is testable
    finish(new THREE.Mesh(new THREE.TorusKnotGeometry(0.9, 0.32, 160, 24),
      new THREE.MeshStandardMaterial({ color: 0xdedcd2, roughness: 0.6 })));
  }

  const st = { p: 0 };
  const apply = (p) => {
    const from = k["reveal-min"], to = k["reveal-max"];
    let prog = Math.max(0, Math.min(1, p));
    if (k["progress-map"] === "eased-out") prog = 1 - Math.pow(1 - prog, 2.2);
    U.uReveal.value = from + (to - from) * prog;
    block.classList.toggle("is-revealed", prog > 0.02);
  };
  const preset = (k["per-scene-preset"] || {})[id] || {};
  const speed = preset.speed ?? k["autorotate-speed"];

  let raf = 0, last = 0, triggers = [];
  const visible = () => !window.jevGL || window.jevGL.visible[id] !== false;
  const loop = (t) => {
    raf = requestAnimationFrame(loop);
    if (!visible()) return;                          // the gate's isRendering flag
    const dt = Math.min(0.05, (t - last) / 1000); last = t;
    if (obj) { pivot.rotation.y += speed * dt * (k["autorotate-speed"] ? 1 : 0); }
    render();
  };
  const render = () => {
    const r = block.getBoundingClientRect();
    const w = Math.max(1, Math.round(r.width)), h = Math.max(1, Math.round(r.height));
    if (canvas.width !== w * Math.min(2, devicePixelRatio || 1) || renderer.domElement.style.width !== w + "px") {
      renderer.setSize(w, h); camera.aspect = w / h;
      // stand back far enough that the fitted object (about a 2-unit box) stays whole in a tall block too
      const t = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
      camera.position.z = Math.max(4, 1.25 / (t * camera.aspect));
      camera.updateProjectionMatrix();
    }
    pivot.updateMatrixWorld(); U.uFit.value.copy(pivot.matrixWorld).invert();
    renderer.render(scene, camera);
  };

  if (reducedMotion) {
    apply(0.7); U.uAngle.value = (k["fixed-angle"] * Math.PI) / 180; render();
  } else if (coarsePointer) {                                     // phones: reveal once on entry, no scrub
    const _g2 = await import(CDN.gsap); const gsap = _g2.gsap || _g2.default;
    const _st = await import(CDN.gsapPlugin("ScrollTrigger"));
    const ScrollTrigger = _st.ScrollTrigger || _st.default; gsap.registerPlugin(ScrollTrigger);
    triggers.push(ScrollTrigger.create({ trigger: block, start: "top bottom", end: "bottom top",
      onToggle: (self) => { if (self.isActive) gsap.to(st, { p: 1, duration: k["morph-duration"],
        ease: k["morph-easing"], onUpdate: () => apply(st.p) }); else if (k["scrub-back"]) { st.p = 0; apply(0); } } }));
    raf = requestAnimationFrame(loop);
  } else {
    const _g3 = await import(CDN.gsap); const gsap = _g3.gsap || _g3.default;
    const _st = await import(CDN.gsapPlugin("ScrollTrigger"));
    const ScrollTrigger = _st.ScrollTrigger || _st.default; gsap.registerPlugin(ScrollTrigger);
    const tw = gsap.to(st, { p: 1, ease: k["morph-easing"],
      scrollTrigger: { trigger: block, start: "top bottom", end: "bottom top",
        scrub: k["scrub-back"] ? 1 : true, toggleActions: k["scrub-back"] ? "play none reverse none" : "play none none none" },
      onUpdate: () => apply(st.p) });
    triggers.push(tw.scrollTrigger);
    raf = requestAnimationFrame(loop);
  }
  if (k["mask-image"]) {
    const t = new THREE.TextureLoader().load(k["mask-image"]); t.colorSpace = THREE.NoColorSpace;
    U.uMask.value = t;
  }
  const onResize = () => { render(); };
  addEventListener("resize", onResize);

  return {
    id, canvas, uniforms: U,
    setProgress(p) { st.p = Math.max(0, Math.min(1, p)); apply(st.p); },
    update(next) {
      Object.assign(k, next);
      renderer.toneMappingExposure = k.exposure; scene.environmentIntensity = k["env-intensity"];
      if (rig.length) { rig[0].intensity = 2.4 * k["key-light"]; rig[1].intensity = 3.0 * k["key-light"]; rig[2].intensity = 0.6 * k["key-light"]; }
      U.uAngle.value = (k["fixed-angle"] * Math.PI) / 180;
      apply(st.p);
    },
    destroy() {
      cancelAnimationFrame(raf); removeEventListener("resize", onResize);
      triggers.forEach(t => t.kill?.());
      scene.traverse?.((m) => { m.geometry?.dispose?.(); m.material?.dispose?.(); });
      pmrem?.dispose(); env?.dispose?.(); renderer.dispose(); renderer.forceContextLoss?.(); canvas.remove();
    },
  };
}
