// library/features/pointer-fluid-wake-reveal/feature.js
// Adapted in part from oframe/ogl mouse-flowmap (Unlicense) - the ping-pong pointer field, its velocity/decay split
// and the eased pointer input. The pressure channel, the step-gated subject reveal and the uniforms named after our
// own knobs are ours. three.js comes from the kit's pinned CDN (MIT); models from library/assets (CC0). Nothing from
// any studied site is used.
import { CDN, reducedMotion, coarsePointer } from "../../demo-kit/kit.js";

export const defaults = {
  "subject-source": "glb-model",      // | photo-plane | msdf-text | dom-capture
  "model-file": null,                 // glb href (a page passes kit.asset(kit.MODELS.bust))
  environment: "studio-hdri",         // | matcap | flat-light
  "sim-resolution": 0.1,              // fraction of the viewport the two field targets run at
  dissipation: 0.96,
  force: 50,
  "cursor-size": 18,                  // px radius of the impulse, scaled into field space
  "wake-threshold": 0.1,
  "reveal-edge": "hard-step",         // | soft-ramp | wet-rim
  straightness: 0.5,
  viscosity: 0.4,
  "sim-iterations": 1,                // advection passes per frame
  "pointer-ease": 0.025,              // lerp toward the pointer position
  "pace-ease": 0.01,                 // lerp toward the pointer pace
  "always-on": false,                 // the subject stops hiding in the wake
  "idle-motion": "none",              // | auto-splat | slow-drift
  "blend-mode": "normal",             // | screen | overlay | hard-light (on the canvas, over the plate)
  "subject-tint": null,
  "material-swap-event": null,        // a page event name that flips the material
  "native-cursor": false,             // true = keep the OS cursor over the hero
};

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const host = (root && root.nodeType === 1) ? root : document.body;
  const canvas = document.createElement("canvas");
  canvas.className = "pointer-fluid-wake-reveal-canvas";
  if (!k["native-cursor"]) canvas.classList.add("hides-cursor");
  canvas.style.mixBlendMode = k["blend-mode"] === "normal" ? "normal" : k["blend-mode"];
  host.appendChild(canvas);

  const THREE = await import(CDN.three);
  let renderer = null, fitSubject = null;
  try { renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true }); } catch (e) { renderer = null; }
  if (!renderer) {                                  // no WebGL: the plate below stays, the reveal does not
    host.classList.add("wake-poster");
    return { update() {}, destroy() { canvas.remove(); host.classList.remove("wake-poster"); } };
  }
  renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1));
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 1, 0.05, 100);
  camera.position.set(0, 0, 4);

  // ---- the pointer field: ping-pong RGBA (rg = velocity, b = wake pressure) ----
  const SIMV = new THREE.Vector2(2, 2);
  let rtA = null, rtB = null;
  const opt = { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, format: THREE.RGBAFormat };
  const makeTargets = () => {
    if (rtA) { rtA.dispose(); rtB.dispose(); }
    const w = Math.max(8, Math.round(innerWidth * k["sim-resolution"]));
    const h = Math.max(8, Math.round(innerHeight * k["sim-resolution"]));
    rtA = new THREE.WebGLRenderTarget(w, h, opt); rtB = new THREE.WebGLRenderTarget(w, h, opt);
    SIMV.set(w, h);
    simMat.uniforms.uCursorSize.value = k["cursor-size"] / Math.max(1, SIMV.x) * 2;
  };

  const QUAD_V = "varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position, 1.0); }";
  const SIM_F = `
  precision highp float;
  uniform sampler2D prev; uniform vec2 uPoint, uVel;
  uniform float uForce, uCursorSize, uDissipation, uStraight, uVisc, uAspect, uDt;
  varying vec2 vUv;
  void main(){
    vec2 d = vec2(uAspect, 1.0);
    vec3 s = texture2D(prev, vUv - uVel * uDt * 0.06).rgb;      // advect along its own velocity
    s *= uDissipation;                                            // decay (the wake heals over)
    vec2 off = (vUv - uPoint) * d;
    float r = length(off);
    float splat = smoothstep(uCursorSize, 0.0, r);              // the impulse footprint
    vec2 push = uVel * mix(1.0, 0.25, uStraight) + normalize(off + 1e-5) * mix(0.0, 1.0, uVisc) * 0.4;
    s.rg += push * uForce * splat * 0.02;
    s.b  += splat * (0.4 + uVisc * 0.6);                          // pressure builds where the pointer has been
    gl_FragColor = vec4(max(s, 0.0), 1.0);
  }`;
  const simMat = new THREE.ShaderMaterial({ vertexShader: QUAD_V, fragmentShader: SIM_F, uniforms: {
    prev: { value: null }, uPoint: { value: new THREE.Vector2(-2, -2) }, uVel: { value: new THREE.Vector2() },
    uForce: { value: k.force }, uCursorSize: { value: 0.03 },
    uDissipation: { value: k.dissipation }, uStraight: { value: k.straightness }, uVisc: { value: k.viscosity },
    uAspect: { value: 1 }, uDt: { value: 1 },
  }, depthTest: false, depthWrite: false });
  const simScene = new THREE.Scene();
  const simCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  simScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), simMat));
  makeTargets();

  // ---- the subject, gated by the wake ----
  const shared = { uWake: { value: null }, uThresh: { value: k["wake-threshold"] },
    uEdge: { value: 0 }, uTint: { value: new THREE.Color(1, 1, 1) } };
  const gate = (mat) => {
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, shared);
      sh.vertexShader = "varying vec2 vSuv;\n" + sh.vertexShader.replace("#include <project_vertex>",
        "#include <project_vertex>\n vSuv = gl_Position.xy / max(gl_Position.w, 0.0001) * 0.5 + 0.5;");
      const edge = k["reveal-edge"] === "soft-ramp"
        ? "float gateV = smoothstep(uThresh - 0.25, uThresh + 0.25, wake);"
        : k["reveal-edge"] === "wet-rim"
          ? "float gateV = clamp(step(uThresh, wake) + smoothstep(uThresh, uThresh + 0.08, wake) * 0.6, 0.0, 1.0);"
          : "float gateV = step(uThresh, wake);";
      
      const head = "varying vec2 vSuv; uniform sampler2D uWake; uniform float uThresh; uniform float uEdge; uniform vec3 uTint;\n";
      const body = [
        "#include <color_fragment>",
        "float wake = (uEdge > 1.5) ? 1.0 : texture2D(uWake, vSuv).b;",
        edge,
        "if (gateV < 0.02) discard;",
        "diffuseColor.rgb = mix(diffuseColor.rgb, uTint, 0.22) * gateV;",
      ].join("\n");
      sh.fragmentShader = head + sh.fragmentShader.replace("#include <color_fragment>", body);
    };
    mat.needsUpdate = true;
    return mat;
  };

  const buildEnv = () => {
    if (k.environment === "flat-light") {
      scene.add(new THREE.HemisphereLight(0xf2f2ea, 0x4a4d3f, 1.35));
      const dl = new THREE.DirectionalLight(0xffffff, 1.05); dl.position.set(-4, 7, 6); scene.add(dl);
      return null;
    }
    const c = document.createElement("canvas"); c.width = 256; c.height = 128;
    const g = c.getContext("2d");
    const lg = g.createLinearGradient(0, 0, 0, 128);
    lg.addColorStop(0, "#f8f8f4"); lg.addColorStop(0.5, "#c6c7bd"); lg.addColorStop(1, "#26281f");
    g.fillStyle = lg; g.fillRect(0, 0, 256, 128);
    g.fillStyle = "rgba(255,255,255,.95)"; g.fillRect(50, 6, 96, 30); g.fillRect(180, 24, 44, 66);
    const tex = new THREE.CanvasTexture(c);
    tex.mapping = THREE.EquirectangularReflectionMapping; tex.colorSpace = THREE.SRGBColorSpace;
    const pmrem = new THREE.PMREMGenerator(renderer);
    const env = pmrem.fromEquirectangular(tex).texture;
    scene.environment = env; tex.dispose(); pmrem.dispose();
    return env;
  };
  let envTex = buildEnv();

  const matcapFor = () => {
    const mc = document.createElement("canvas"); mc.width = mc.height = 64;
    const mg = mc.getContext("2d"); const rg = mg.createRadialGradient(22, 20, 2, 32, 32, 42);
    rg.addColorStop(0, "#ffffff"); rg.addColorStop(0.55, "#bcbeb2"); rg.addColorStop(1, "#2e3027");
    mg.fillStyle = rg; mg.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(mc);
  };

  let subject = null, mirrorMat = false;
  async function buildSubject() {
    if (k["subject-source"] === "glb-model" && k["model-file"]) {
      const { GLTFLoader } = await import(CDN.threeAddons("loaders/GLTFLoader.js"));
      try { subject = (await new GLTFLoader().loadAsync(k["model-file"])).scene; }
      catch (e) { subject = null; }                     // a dead href must not take the page down
    }
    if (!subject) {                                     // a stand-in subject so the reveal path is testable
      subject = new THREE.Mesh(new THREE.SphereGeometry(1.1, 64, 48),
        new THREE.MeshStandardMaterial({ color: 0xe2e0d6, roughness: 0.55, metalness: 0.12 }));
    }
    const cap = k.environment === "matcap" ? matcapFor() : null;
    subject.traverse?.((m) => {
      if (!m.isMesh || !m.material) return;
      if (cap) m.material = new THREE.MeshMatcapMaterial({ matcap: cap });
      else m.material = gate(Array.isArray(m.material) ? m.material[0] : m.material);
    });
    const box = new THREE.Box3().setFromObject(subject);
    const size = box.getSize(new THREE.Vector3()), centre = box.getCenter(new THREE.Vector3());
    const fitTo = () => {                                   // fit the artboard's own rect, never the viewport:
      const w = renderer.domElement.clientWidth || host.clientWidth || 1,   //  an object spilling its plate
      h = renderer.domElement.clientHeight || host.clientHeight || 1;   //  is the usual bug here.
      const fov = (camera.fov * Math.PI) / 180, dist = Math.abs(camera.position.z) || 4;
      const visH = 2 * dist * Math.tan(fov / 2), visW = visH * (w / h);
      const f = Math.min(visH * 0.9 / size.y, visW * 0.86 / size.x);
      subject.scale.setScalar(f);
      subject.position.copy(centre).multiplyScalar(-f);
      subject.position.x -= 0.06;                 // slightly left of centre, clear of the chrome's right-hand pills
    };
    fitSubject = fitTo;
    fitTo();
    if (k["subject-tint"]) shared.uTint.value.set(k["subject-tint"]);
    shared.uEdge.value = k["always-on"] ? 2 : 0;
    scene.add(subject);
  }
  await buildSubject();

  // ---- eased pointer: position and pace both reach the sim ----
  const pt = { x: 0.5, y: 0.5, tx: -2, ty: -2, pvx: 0, pvy: 0, has: false };
  const move = (e) => { const t = e.touches ? e.touches[0] : e;
    pt.tx = t.clientX / innerWidth; pt.ty = 1 - t.clientY / innerHeight; pt.has = true; };
  const leave = () => { pt.has = false; };
  if (!coarsePointer) { addEventListener("pointermove", move); addEventListener("pointerdown", move); }
  else { host.addEventListener("touchmove", move); host.addEventListener("touchstart", move); }

  let raf = 0, last = performance.now();
  const loop = (t) => {
    raf = requestAnimationFrame(loop);
    const id = host.dataset?.glScene || "head";
    if (window.jevGL && window.jevGL.visible[id] === false) return;         // the render gate holds
    const dt = Math.max(0.001, Math.min(0.05, (t - last) / 1000)); last = t;
    if (k["idle-motion"] !== "none") {
      const s = t * 0.0012;
      pt.tx = 0.5 + Math.cos(s) * 0.3; pt.ty = 0.5 + Math.sin(s * 1.4) * 0.24;
    }
    if (pt.has || k["idle-motion"] !== "none") {
      const ease = Math.min(1, k["pointer-ease"] * dt * 60 * 4);
      const px = pt.x, py = pt.y;
      pt.x += (pt.tx - pt.x) * ease; pt.y += (pt.ty - pt.y) * ease;
      const vx = pt.x - px, vy = pt.y - py;
      const pe = Math.min(1, k["pace-ease"] * dt * 60 * 8);
      pt.pvx += (vx - pt.pvx) * pe; pt.pvy += (vy - pt.pvy) * pe;
    } else { pt.pvx *= 0.9; pt.pvy *= 0.9; }
    simMat.uniforms.uPoint.value.set(pt.x, pt.y);
    simMat.uniforms.uVel.value.set(pt.pvx, pt.pvy);
    simMat.uniforms.uAspect.value = innerWidth / innerHeight;
    simMat.uniforms.uDt.value = dt * 60;
    for (let i = 0; i < Math.max(1, k["sim-iterations"]); i++) {           // ping-pong the field
      simMat.uniforms.prev.value = rtA.texture;
      renderer.setRenderTarget(rtB); renderer.render(simScene, simCam);
      const tmp = rtA; rtA = rtB; rtB = tmp;
    }
    shared.uWake.value = rtA.texture;
    renderer.setRenderTarget(null);
    const r = host.getBoundingClientRect();
    const w = Math.max(1, Math.round(r.width)), h = Math.max(1, Math.round(r.height));
    if (renderer.domElement.style.width !== w + "px") {
      renderer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix(); fitSubject?.();
    }
    if (subject) { subject.rotation.y += 0.16 * dt; subject.rotation.x = Math.sin(t * 0.0004) * 0.06; }
    renderer.render(scene, camera);
  };

  if (reducedMotion) {                        // no sim, no loop: the subject sits in the open, like a still plate
    shared.uEdge.value = 2;
    renderer.setSize(Math.max(1, host.clientWidth), Math.max(1, host.clientHeight));
    renderer.render(scene, camera);
  } else raf = requestAnimationFrame(loop);

  const swap = () => { mirrorMat = !mirrorMat; subject?.traverse?.((m) => {
    if (m.isMesh && m.material?.isMeshStandardMaterial) {
      m.material.metalness = mirrorMat ? 1 : 0.12; m.material.roughness = mirrorMat ? 0.06 : 0.55;
    }
  }); };
  if (k["material-swap-event"]) addEventListener(k["material-swap-event"], swap);

  return {
    canvas,
    setPointer(x, y) { pt.tx = x / innerWidth; pt.ty = 1 - y / innerHeight; pt.has = true; },
    update(next) {
      Object.assign(k, next);
      simMat.uniforms.uForce.value = k.force;
      simMat.uniforms.uDissipation.value = k.dissipation;
      simMat.uniforms.uCursorSize.value = k["cursor-size"] / Math.max(1, SIMV.x) * 2;
      simMat.uniforms.uStraight.value = k.straightness; simMat.uniforms.uVisc.value = k.viscosity;
      shared.uThresh.value = k["wake-threshold"];
      shared.uEdge.value = k["always-on"] ? 2 : 0;
      if (k["subject-tint"]) shared.uTint.value.set(k["subject-tint"]);
      canvas.style.mixBlendMode = k["blend-mode"] === "normal" ? "normal" : k["blend-mode"];
      canvas.classList.toggle("hides-cursor", !k["native-cursor"]);
    },
    destroy() {
      cancelAnimationFrame(raf);
      removeEventListener("pointermove", move); removeEventListener("pointerdown", move);
      removeEventListener(k["material-swap-event"] || "_noop", swap);
      rtA?.dispose(); rtB?.dispose();
      scene.traverse?.((m) => { m.geometry?.dispose?.(); m.material?.dispose?.(); });
      envTex?.dispose?.();
      renderer.dispose(); renderer.forceContextLoss?.(); canvas.remove();
    },
  };
}
