// library/features/blob-reveal/feature.js
// Adapted from three.js (MIT, (c) three.js authors) - the ShaderMaterial + TextureLoader setup used across the
// webgl shader-material examples - and codrops/SeamTransitions (MIT, (c) Codrops) for the scroll-gated one-shot
// handoff. The mask GLSL below is written here; it is not copied from any site.
import { CDN, reducedMotion } from "../../demo-kit/kit.js";

export const defaults = {
  src: "",                       // the picture the mask pours in (the band's inset photo)
  "blob-count": 6,              // satellite lobes fused with the centre circle (0 = a plain circle)
  "blob-spread": 0.42,          // how far the lobes sit from the centre, as a share of the reveal radius
  "lobe-size": 0.5,             // each lobe's radius, as a share of the reveal radius
  "wobble-amplitude": 0.16,     // how much the angular noise pushes the outline in and out
  "noise-octaves": 2,           // how many sine terms shape the outline
  "noise-frequencies": [3, 7, 13],   // their angular frequencies (a string "[3, 7, 13]" is accepted too)
  "soft-min-blend": 0.08,       // k of the polynomial soft minimum that fuses circles into one membrane
  "grow-exponent": 2.5,         // radius = pow(progress, this) * max radius: slow start, fast fill
  "max-radius": "half-diagonal", // | half-width | custom (then max-radius-px)
  "max-radius-px": 0,
  edge: "hard-step",            // | single-pixel-smooth | soft-falloff
  seed: 0,                      // which jitter the lobes get
  "trigger-mode": "appear-once", // | scroll-scrub | scroll-loop
  direction: "open",            // open pours the photo in, close swallows it
  duration: 2, delay: 0, replay: false,
  easing: "power2.out",         // | expo.out | cubic-bezier(.44,0,.56,1) | linear
  "plane-segments": 128, "fov": 35, "pixel-ratio-cap": 2,
  "idle-when-complete": true,   // the rAF loop stops the moment the tween completes: the GPU idles
  "poster-until-visible": true, // no canvas exists until the layer is in view
  "texture-fit": "cover",       // | contain | stretch
  "grain-overlay": false,
  "full-at-end": true,              // once progress lands, paint the plate whole: the organic edge is a transition, not a trim
  "fallback": "css-clip",       // what runs with no WebGL (a clip-path circle driven by the same progress)
};

const VERT = `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;

const FRAG = `
precision highp float;
varying vec2 vUv;
uniform sampler2D uTexture;
uniform vec2 uSize; uniform vec2 uImageSize;
uniform float uProgress;
uniform float uMaxRadius;
uniform float uGrow;
uniform float uBlobCount;
uniform float uSpread;
uniform float uLobe;
uniform float uWobble;
uniform float uOctaves;
uniform float uSoftMin;
uniform float uSeed;
uniform vec3 uFreqs;
uniform int uFit;
uniform int uEdge;
uniform float uFull;          /* set once the reveal has landed: the plate is fully painted, no feather */

float hash1(float n) { return fract(sin(n * 127.1 + uSeed * 311.7) * 43758.5453123); }

/* outline push: a sum of angular sines, cheap and stable, atan'd to the pixel's direction from centre */
float angularNoise(float a) {
  float s = 0.0;
  for (int i = 0; i < 3; i++) {
    if (float(i) >= uOctaves) break;
    float f = uFreqs[i];
    s += (sin(a * f + uSeed + float(i) * 1.7) + 0.6 * cos(a * f * 1.37 - uSeed * 2.1 + float(i))) / (0.6 + float(i));
  }
  return s * 0.34;
}

/* one organic outline: the centre circle plus up to 10 offset lobes, fused with a polynomial soft minimum */
float sdBlob(vec2 p, float r) {
  float m = length(p) - r;
  float k = max(uSoftMin, 1e-3) * max(r, 1.0);
  int count = int(uBlobCount);
  for (int i = 0; i < 10; i++) {
    if (i >= count) break;
    float a = float(i) * 6.2831853 / float(max(count, 1)) + hash1(float(i) * 3.1 + 1.0) * 1.2 - 0.6;
    float off = r * uSpread * (0.55 + 0.9 * hash1(float(i) * 7.7 + 2.0));
    float lr = r * uLobe * (0.7 + 0.6 * hash1(float(i) * 5.3 + 3.0));
    float d = length(p - vec2(cos(a), sin(a)) * off) - lr;
    float h = clamp(0.5 - 0.5 * (m - d) / k, 0.0, 1.0);
    m = mix(m, d, h) - k * h * (1.0 - h);
  }
  return m + r * uWobble * angularNoise(atan(p.y, p.x));
}

void main() {
  vec2 uv = vUv;
  float planeA = uSize.x / uSize.y, texA = uImageSize.x / uImageSize.y;
  if (uFit == 0) {                                        /* CSS background-size: cover */
    if (texA > planeA) uv.x = (uv.x - 0.5) * (planeA / texA) + 0.5; else uv.y = (uv.y - 0.5) * (texA / planeA) + 0.5;
  } else if (uFit == 1) {
    if (texA > planeA) uv.y = (uv.y - 0.5) * (planeA / texA) + 0.5; else uv.x = (uv.x - 0.5) * (texA / planeA) + 0.5;
  }
  vec4 col = texture2D(uTexture, uv);
  vec2 p = (vUv - 0.5) * uSize;                         /* the plane's space, in CSS pixels */
  float rad = pow(clamp(uProgress, 0.0, 1.0), uGrow) * uMaxRadius;
  float d = sdBlob(p, max(rad, 0.0));
  float mask = 1.0;
  if (uFull > 0.5) mask = 1.0;
  else if (uEdge == 0) mask = step(0.0, -d);
  else if (uEdge == 1) mask = 1.0 - smoothstep(-1.0, 0.0, d);
  else mask = 1.0 - smoothstep(-rad * 0.05, rad * 0.02, d);
  gl_FragColor = vec4(col.rgb, col.a * step(0.004, mask));
}`;

function bezEase(spec) {
  const n = (String(spec).match(/[-\d.]+/g) || [0.44, 0, 0.56, 1]).map(Number);
  const bx = t => 3 * (1 - t) * t * t * n[0] + 3 * (1 - t) * (1 - t) * t * n[2] + t * t * t;
  const by = t => 3 * (1 - t) * t * t * n[1] + 3 * (1 - t) * (1 - t) * t * n[3] + t * t * t;
  return (x) => { let lo = 0, hi = 1, t = x;
    for (let i = 0; i < 22; i++) { const b = bx(t); if (b < x) lo = t; else hi = t; t = (lo + hi) / 2; } return by(t); };
}
const easeOf = (k) => k.easing === "expo.out" ? (t) => 1 - Math.pow(1 - t, 5)
  : k.easing === "linear" ? (t) => t
  : String(k.easing).startsWith("cubic") ? bezEase(k.easing)
  : (t) => Math.pow(t, 2);

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const host = (root && root.dataset) ? root : document.body;
  let THREE = null, gsap = null;
  try { THREE = await import(CDN.three); } catch { THREE = null; }
  try { const g = await import(CDN.gsap); gsap = g.gsap || g.default; } catch { gsap = null; }

  host.classList.add("blob-host");
  const el = document.createElement("div"); el.className = "blob-stage"; host.appendChild(el);
  let renderer = null, scene = null, camera = null, mesh = null, material = null, geometry = null, imageEl = null, raf = 0, io = null;
  let built = false, progress = 0, running = false, completed = false, tween = null;
  const listeners = [];
  const src = typeof k.src === "string" ? k.src : (k.src && (k.src.src || k.src.url)) || "";

  const box = () => { const r = host.getBoundingClientRect(); return { w: Math.max(2, Math.round(r.width)), h: Math.max(2, Math.round(r.height)) }; };
  const inView = () => { const r = host.getBoundingClientRect();
    return r.bottom > -40 && r.top < innerHeight + 40 && r.right > -40 && r.left < innerWidth + 40; };

  function build() {
    if (built || !src) return built;
    const { w, h } = box();
    if (!THREE) {                                     /* no WebGL: one clip-path circle, same maths, driven identically */
      el.classList.add("blob-nogl");
      imageEl = document.createElement("img"); imageEl.alt = ""; imageEl.src = src; el.appendChild(imageEl);
      built = true; return true;
    }
    try {
      renderer = new THREE.WebGLRenderer({ alpha: true, antialias: false, powerPreference: "low-power" });
      renderer.setClearColor(0x000000, 0);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, k["pixel-ratio-cap"]));
      renderer.setSize(w, h, false);
      el.dataset.measured = w + "x" + h;
      el.appendChild(renderer.domElement);
      scene = new THREE.Scene();
      camera = new THREE.PerspectiveCamera(k.fov, w / h, 0.1, 10000);
      const tan = Math.tan(THREE.MathUtils.degToRad(k.fov) / 2);           /* frame the plane to the box at any fov */
      camera.position.z = Math.max(h / 2 / tan, w / 2 / (tan * (w / h))) * 1.001;
      camera.updateProjectionMatrix();
      geometry = new THREE.PlaneGeometry(1, 1, Math.max(1, k["plane-segments"]), Math.max(1, k["plane-segments"]));
      const f = Array.isArray(k["noise-frequencies"]) ? k["noise-frequencies"]
        : (String(k["noise-frequencies"]).match(/[-\d.]+/g) || [3, 7, 13]).map(Number);
      material = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false,
        uniforms: {
          uTexture: { value: null }, uSize: { value: new THREE.Vector2(w, h) }, uImageSize: { value: new THREE.Vector2(1, 1) },
          uProgress: { value: progress }, uMaxRadius: { value: Math.hypot(w, h) / 2 }, uGrow: { value: k["grow-exponent"] },
          uBlobCount: { value: k["blob-count"] }, uSpread: { value: k["blob-spread"] }, uLobe: { value: k["lobe-size"] },
          uWobble: { value: k["wobble-amplitude"] }, uOctaves: { value: k["noise-octaves"] }, uSoftMin: { value: k["soft-min-blend"] },
          uSeed: { value: k.seed + 1 }, uFreqs: { value: new THREE.Vector3(f[0] || 3, f[1] || 7, f[2] || 13) },
          uFit: { value: k["texture-fit"] === "contain" ? 1 : k["texture-fit"] === "stretch" ? 2 : 0 },
          uEdge: { value: k.edge === "single-pixel-smooth" ? 1 : k.edge === "soft-falloff" ? 2 : 0 },
          uFull: { value: (k["full-at-end"] && progress >= 0.999) ? 1 : 0 },
        }});
      mesh = new THREE.Mesh(geometry, material); mesh.scale.set(w, h, 1); scene.add(mesh);
      new THREE.TextureLoader().load(src, (t) => {                       /* texture arrives: fit it and repaint once */
        material.uniforms.uImageSize.value.set(t.image.width || 1, t.image.height || 1);
        material.uniforms.uTexture.value = t; paint();
      }, () => { el.classList.add("blob-poster"); el.title = "Blob Image Reveal"; });
      setRadius(); built = true; return true;
    } catch (e) { el.classList.add("blob-nogl"); imageEl = null; return false; }
  }

  function setRadius() {
    if (!material) return;
    const { w, h } = box(); const u = material.uniforms;
    u.uSize.value.set(w, h);
    u.uMaxRadius.value = k["max-radius"] === "half-width" ? w / 2
      : k["max-radius"] === "custom" ? (Number(k["max-radius-px"]) || Math.hypot(w, h) / 2) : Math.hypot(w, h) / 2;
  }
  function setProgress(v) {
    progress = v;
    const p = k.direction === "close" ? 1 - v : v;
    if (material) { material.uniforms.uProgress.value = p;
      material.uniforms.uFull.value = (k["full-at-end"] && p >= 0.999) ? 1 : 0; }
    else if (imageEl) { const r = Math.pow(Math.max(0, Math.min(1, p)), k["grow-exponent"]) * 72;
      el.style.setProperty("--blob-r", r.toFixed(2) + "%"); }
  }
  function paint() { if (renderer && scene && camera) renderer.render(scene, camera); }
  function loop() { paint(); if (running) raf = requestAnimationFrame(loop); }
  function resizeCanvas() {
    if (!built || !renderer) return;
    const { w, h } = box(); renderer.setSize(w, h, false); camera.aspect = w / h;
    const tan = Math.tan(THREE.MathUtils.degToRad(k.fov) / 2);
    camera.position.z = Math.max(h / 2 / tan, w / 2 / (tan * (w / h))) * 1.001; camera.updateProjectionMatrix();
    mesh.scale.set(w, h, 1); setRadius(); paint();
  }

  function play() {
    if (completed || running) return;
    if (!build()) { el.classList.add("blob-poster"); return; }
    if (reducedMotion) { setProgress(1); completed = true; paint(); return; }
    running = true;
    const o = { p: 0 };
    tween = gsap ? gsap.to(o, { p: 1, duration: Math.max(0.2, k.duration), delay: Math.max(0, k.delay),
      ease: easeOf(k), onUpdate: () => setProgress(o.p),
      onComplete: () => { completed = true; running = false; setProgress(1); paint(); } })
      : (setProgress(1), completed = true, running = false);
    raf = requestAnimationFrame(loop);
  }

  let scrubRaf = 0;
  function scrub() {                                     /* progress is the layer's own travel through the window */
    scrubRaf = requestAnimationFrame(scrub);
    if (!built && inView() && !build()) return;
    if (!built) return;
    const r = host.getBoundingClientRect();
    const p = (innerHeight - r.top) / (innerHeight + r.height);
    setProgress(Math.min(1, Math.max(0, p)));
    if (k["trigger-mode"] === "scroll-loop") {          /* a time-driven breathe instead of the scroll mapping */
      const t = performance.now() / 1000, s = 0.5 + 0.5 * Math.sin(t * (2 / Math.max(0.4, k.duration)));
      setProgress(k.replay ? s : p);
    }
    paint();
  }

  if (k["trigger-mode"] === "appear-once") {
    if (!reducedMotion && k["poster-until-visible"]) {   /* the studied build: no canvas until the layer is in view */
      io = new IntersectionObserver((es) => { if (es.some(e => e.isIntersecting)) play(); }, { threshold: 0.02 });
      io.observe(host);
    } else play();
  } else if (build()) scrubRaf = requestAnimationFrame(scrub);

  const onResize = () => { if (built) resizeCanvas(); };
  window.addEventListener("resize", onResize); listeners.push(["resize", onResize]);

  return {
    play,
    update(next) {
      Object.assign(k, next);
      if (material) { const u = material.uniforms;
        u.uBlobCount.value = k["blob-count"]; u.uSpread.value = k["blob-spread"]; u.uLobe.value = k["lobe-size"];
        u.uWobble.value = k["wobble-amplitude"]; u.uOctaves.value = k["noise-octaves"]; u.uSoftMin.value = k["soft-min-blend"];
        u.uGrow.value = k["grow-exponent"]; u.uSeed.value = k.seed + 1; u.uEdge.value = k.edge === "single-pixel-smooth" ? 1 : k.edge === "soft-falloff" ? 2 : 0;
        const f = Array.isArray(k["noise-frequencies"]) ? k["noise-frequencies"] : (String(k["noise-frequencies"]).match(/[-\d.]+/g) || [3, 7, 13]).map(Number);
        u.uFreqs.value.set(f[0] || 3, f[1] || 7, f[2] || 13);
        u.uFit.value = k["texture-fit"] === "contain" ? 1 : k["texture-fit"] === "stretch" ? 2 : 0;
        resizeCanvas(); paint();
      }
      if (!built && inView()) { play(); }
    },
    get progress() { return progress; },
    get webgl() { return !!renderer; },
    debug() {
      if (!material) return { material: false, built, poster: el.classList.contains("blob-poster"), nogl: el.classList.contains("blob-nogl") };
      const u = material.uniforms;
      return { p: u.uProgress.value, full: u.uFull.value, tex: !!u.uTexture.value,
        img: [u.uImageSize.value.x, u.uImageSize.value.y], radius: u.uMaxRadius.value,
        size: [u.uSize.value.x, u.uSize.value.y], buffer: renderer ? [renderer.domElement.width, renderer.domElement.height] : null };
    },
    destroy() {
      listeners.forEach(([t, fn]) => window.removeEventListener(t, fn));
      cancelAnimationFrame(raf); cancelAnimationFrame(scrubRaf); io?.disconnect(); tween?.kill?.();
      if (material) material.dispose(); if (geometry) geometry.dispose();
      if (renderer) { renderer.dispose(); renderer.domElement?.remove(); }
      el.remove();
    },
  };
}
