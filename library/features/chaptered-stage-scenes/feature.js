// Chaptered stage scenes: ONE fixed full-window WebGL canvas under a document that is exactly as tall as its chapters.
// A smooth scroll source (Lenis, or native) writes one number; the chapter index, the chapter progress and the
// transition progress all derive from it, and nothing downstream reads the raw scrollbar. Stage chapters are
// lazily imported scene modules; while two stage chapters trade places both draw into their own render target and a
// noise dissolve blends them, otherwise exactly one scene draws straight to the screen. Paper chapters are plain DOM
// panels that slide past the same stage in the same drive.
//
// The two-target blend is adapted from three.js examples/jsm/postprocessing/RenderTransitionPass.js
//   (MIT, (c) three.js authors) - its texture-threshold mix, here driven by procedural fbm noise instead of a bitmap.
// Smooth scroll: Lenis (MIT, (c) darkroom.engineering), from the kit's pinned CDN build. three.js r181 (MIT).
// Original structure otherwise; none of the studied site's code or assets.
//
// chapters: [{ name, type: "stage", load: () => Promise<sceneModule>, sky: "#hex" }  |  { name, type: "paper", el: Element }]
// A scene module is (THREE, ctx) => { scene, camera, update(info), dispose() } where info =
//   { p (chapter progress 0-1), t (seconds), dt, mode ("progress"|"timeline"|"free"), lean {x,y}, ambient (bool), sky (colour|null) }
import { CDN, reducedMotion } from "../../demo-kit/kit.js";

export const defaults = {
  chapters: [],
  "canvas-mode": "fixed",                 // fixed | sticky-in-tall-section
  "travel-per-chapter": 4000,             // px of scroll one chapter band owns
  "transition-share": 0.35,               // share of the band the dissolve owns at its edges (0 = hard cut)
  "crossfade-feature": "noise-dissolve-scene-crossfade",   // anything else falls back to plain opacity
  "preload-window": 1,                    // chapters imported ahead of the active one
  "scene-scrub": "progress",              // progress | timeline | free
  "ambient-life": true,
  parallax: true,
  "paper-chapters": "interleaved",        // interleaved | end-loaded | none
  "chapter-names-live": true,
  "sky-continuity": "per-chapter",        // shared | per-chapter | dissolve-only
  "quality-tier": "full",                 // full | light | stills
  lenis: true,                            // use Lenis when it loads (native scroll otherwise)
  onchange: null,                         // (index, chapter) => void, when the active chapter changes
  onframe: null,                          // (state) => void, every frame (HUD, progress hairline)
};

const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const ease = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
const smoother = t => t * t * t * (t * (t * 6 - 15) + 10);

const VERT = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }`;
const FRAG = `
uniform sampler2D tA; uniform sampler2D tB; uniform float mixRatio; uniform float uMode; uniform float uTime; uniform vec3 uEdge;
varying vec2 vUv;
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
  return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }
float fbm(vec2 p){ float s = 0., a = .5; for(int i=0;i<5;i++){ s += a*vnoise(p); p *= 2.03; a *= .5; } return s; }
void main(){
  vec4 a = texture2D(tA, vUv), b = texture2D(tB, vUv);
  if (uMode < .5) { gl_FragColor = mix(a, b, mixRatio); }
  else {
    float n = fbm(vUv * vec2(3.2, 2.2) + vec2(0., uTime * .04));
    float soft = .12;
    float r = mixRatio * (1. + soft * 2.) - soft;
    float m = clamp((r - n) / soft * -1. + 0., 0., 1.);
    m = clamp((r - n + soft) / (soft * 2.), 0., 1.);
    float edge = smoothstep(0., .5, m) * (1. - smoothstep(.5, 1., m));
    gl_FragColor = mix(a, b, m);
    gl_FragColor.rgb += uEdge * edge * .9;
  }
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const html = document.documentElement;
  const kill = [];
  const sticky = () => k["canvas-mode"] === "sticky-in-tall-section";

  // ---- chapter list, arranged by the paper-chapters knob
  let all = (knobs.chapters || defaults.chapters).map((c, i) => ({ ...c, id: i }));
  let chapters = [];
  function arrange() {
    const stage = all.filter(c => c.type !== "paper"), paper = all.filter(c => c.type === "paper");
    if (k["paper-chapters"] === "none") chapters = stage;
    else if (k["paper-chapters"] === "end-loaded") chapters = [...stage, ...paper];
    else chapters = all.slice();
    all.filter(c => c.type === "paper" && !chapters.includes(c)).forEach(c => { if (c.el) c.el.style.visibility = "hidden"; });
  }
  arrange();
  const N = () => Math.max(1, chapters.length);

  // ---- DOM: a pinned wrapper (fixed, or sticky inside the tall root), the canvas, the paper panels, a spacer
  const pin = document.createElement("div");
  pin.className = "csc-pin"; pin.dataset.mode = k["canvas-mode"];
  const canvas = document.createElement("canvas"); canvas.className = "csc-canvas";
  pin.append(canvas);
  const spacer = document.createElement("div"); spacer.className = "csc-track"; spacer.setAttribute("aria-hidden", "true");
  const live = document.createElement("div"); live.className = "csc-live"; live.setAttribute("aria-live", "polite");
  root.append(pin, spacer, live);
  all.forEach(c => { if (c.type === "paper" && c.el) { c.el.classList.add("csc-paper"); pin.append(c.el); } });

  // ---- renderer (capability gate: no WebGL -> flat-colour fallback, document and papers still work)
  const THREE = await import(CDN.three);
  let renderer = null, rtA = null, rtB = null, quad = null, quadScene = null, quadCam = null, glOk = true;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: "high-performance" });
    renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
  } catch (e) { glOk = false; console.warn("chaptered-stage-scenes: no WebGL, flat-ground build", e); canvas.style.background = "#14110f"; }
  const reduce = reducedMotion;
  const tier = () => (reduce ? "stills" : k["quality-tier"]);
  const dprCap = () => (tier() === "full" ? 2 : 1);

  const size = { w: 1, h: 1 };
  function resize() {
    size.w = pin.clientWidth || innerWidth; size.h = pin.clientHeight || innerHeight;
    if (!glOk) return;
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, dprCap()));
    renderer.setSize(size.w, size.h, false);
    const db = renderer.getDrawingBufferSize(new THREE.Vector2());
    [rtA, rtB].forEach(r => r && r.setSize(db.x, db.y));
    for (const c of chapters) if (c.mod?.camera) { c.mod.camera.aspect = size.w / size.h; c.mod.camera.updateProjectionMatrix(); }
  }
  if (glOk) {
    const mkRT = () => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
    rtA = mkRT(); rtB = mkRT();
    quadScene = new THREE.Scene(); quadCam = new THREE.Camera();
    quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
      uniforms: { tA: { value: null }, tB: { value: null }, mixRatio: { value: 0 }, uMode: { value: 1 }, uTime: { value: 0 }, uEdge: { value: new THREE.Color("#ffb070") } },
      vertexShader: VERT, fragmentShader: FRAG, depthTest: false, depthWrite: false,
    }));
    quad.frustumCulled = false; quadScene.add(quad);
  }

  // ---- lazy scene loading, current + preload-window ahead
  const ctx = { renderer, THREE };
  const loading = new Map();
  function ensure(i) {
    const c = chapters[i]; if (!c || c.type === "paper" || c.mod || !glOk) return Promise.resolve();
    if (!loading.has(c)) loading.set(c, (async () => {
      const m = await c.load();
      const fn = m.default || m;
      c.mod = await fn(THREE, ctx);
      c.mod.camera.aspect = size.w / size.h; c.mod.camera.updateProjectionMatrix();
      if (glOk) renderer.compileAsync?.(c.mod.scene, c.mod.camera).catch(() => {});
    })().catch(e => { console.warn("scene failed", c.name, e); c.failed = true; }));
    return loading.get(c);
  }

  // ---- scroll source: Lenis when it loads, native otherwise; one number out
  let lenis = null;
  if (k.lenis) {
    try { const L = (await import(CDN.lenis)).default; lenis = new L({ lerp: 0.1, smoothWheel: true }); window.lenis = lenis; }
    catch (e) { console.info("chaptered-stage-scenes: Lenis unavailable, native scroll"); }
  }
  let rootTop = 0;
  function layout() {
    spacer.style.height = N() * k["travel-per-chapter"] + (sticky() ? 0 : innerHeight) + "px";
    if (sticky()) { root.style.height = N() * k["travel-per-chapter"] + innerHeight + "px"; pin.style.top = "0"; }
    rootTop = root.getBoundingClientRect().top + scrollY;
    resize();
  }
  const posNow = () => clamp(((lenis ? lenis.scroll : scrollY) - (sticky() ? rootTop : 0)) / k["travel-per-chapter"], 0, N());

  // ---- state
  const S = { pos: 0, index: 0, local: 0, from: -1, to: -1, t: 0, transition: false, loaded: [], ambient: true };
  let announced = -1, lastIndex = -1, lean = { x: 0, y: 0 }, leanT = { x: 0, y: 0 };
  const onMove = e => { leanT.x = (e.clientX / innerWidth - .5) * 2; leanT.y = (e.clientY / innerHeight - .5) * 2; };
  addEventListener("pointermove", onMove, { passive: true }); kill.push(() => removeEventListener("pointermove", onMove));

  function derive(pos) {
    const n = N(), s = clamp(k["transition-share"], 0, 0.95);
    let idx = clamp(Math.floor(pos), 0, n - 1);
    S.pos = pos; S.transition = false; S.from = S.to = -1; S.t = 0;
    const b = Math.round(pos);
    if (b >= 1 && b <= n - 1) {
      if (s > 0 && Math.abs(pos - b) < s / 2) { S.transition = true; S.from = b - 1; S.to = b; S.t = clamp((pos - (b - s / 2)) / s); }
    }
    const hard = tier() === "stills" || s === 0;
    if (hard) { S.transition = false; idx = clamp(Math.floor(pos + 0.5), 0, n - 1); }   // a hard cut at each boundary
    S.index = S.transition ? (S.t < .5 ? S.from : S.to) : idx;
    S.local = clamp(pos - S.index, 0, 1);
  }

  function chapterInfo(i, p, now, dt) {
    const sky = k["sky-continuity"] === "shared" ? sharedSky(S.pos) : null;
    return { p: k["scene-scrub"] === "timeline" ? smoother(p) : p, t: now, dt, mode: k["scene-scrub"],
      lean: k.parallax ? lean : { x: 0, y: 0 }, ambient: k["ambient-life"] && tier() === "full", sky };
  }
  const skyCol = new THREE.Color();
  function sharedSky(pos) {
    const st = chapters.filter(c => c.type !== "paper" && c.sky); if (!st.length) return null;
    const f = clamp(pos / Math.max(1, N() - 1)) * (st.length - 1), i = Math.floor(f), j = Math.min(st.length - 1, i + 1);
    return skyCol.set(st[i].sky).lerp(new THREE.Color(st[j].sky), f - i).clone();
  }

  // ---- papers: slide past the stage in the same drive
  function placePapers() {
    chapters.forEach((c, i) => {
      if (c.type !== "paper" || !c.el) return;
      let y = 100, vis = false;
      if (S.transition && S.to === i) { y = (1 - ease(S.t)) * 100; vis = true; }
      else if (S.transition && S.from === i) { y = -ease(S.t) * 100; vis = true; }
      else if (!S.transition && S.index === i) { y = 0; vis = true; }
      if (tier() === "stills" && !S.transition) vis = S.index === i;
      c.el.style.transform = `translate3d(0, ${y}%, 0)`;
      c.el.style.visibility = vis ? "visible" : "hidden";
      c.el.style.pointerEvents = vis && y === 0 ? "auto" : "none";
      c.el.style.setProperty("--csc-local", String(i === S.index ? S.local : i === S.to ? 0 : 1));
      c.el.style.setProperty("--csc-slide", String(y / 100));
      c.el.toggleAttribute("inert", !(vis && y === 0));
    });
  }

  // ---- the frame
  let raf = 0, last = performance.now(), t0 = last, destroyed = false, dirty = true, lastStill = -2;
  function draw(i, p, now, dt, target) {
    const c = chapters[i];
    if (!c || !c.mod) return false;
    c.mod.update(chapterInfo(i, p, now, dt));
    renderer.setRenderTarget(target || null);
    renderer.render(c.mod.scene, c.mod.camera);
    return true;
  }
  function frame(nowMs) {
    raf = requestAnimationFrame(frame); if (destroyed) return;
    const dt = Math.min(0.1, (nowMs - last) / 1000), now = (nowMs - t0) / 1000; last = nowMs;
    if (lenis) lenis.raf(nowMs);
    derive(posNow());
    lean.x += (leanT.x - lean.x) * Math.min(1, dt * 3); lean.y += (leanT.y - lean.y) * Math.min(1, dt * 3);
    // loading: current plus the preload window
    const w = Math.max(0, k["preload-window"] | 0);
    for (let j = S.index; j <= Math.min(N() - 1, S.index + w); j++) ensure(j);
    if (S.transition) ensure(S.to);
    S.loaded = chapters.map(c => !!c.mod);
    if (S.index !== lastIndex) {
      lastIndex = S.index;
      const c = chapters[S.index];
      if (k["chapter-names-live"] && S.index !== announced) { announced = S.index; live.textContent = `${c?.name || "Chapter"}, chapter ${S.index + 1} of ${N()}`; }
      html.dataset.chapter = String(S.index);
      k.onchange?.(S.index, c);
    }
    placePapers();

    if (glOk) {
      // what covers the stage: a paper at rest hides it, so skip drawing (the render gate)
      const cur = chapters[S.index];
      const paperCovering = !S.transition && cur?.type === "paper";
      const sA = S.transition ? chapters[S.from] : cur, sB = S.transition ? chapters[S.to] : null;
      if (!paperCovering) {
        renderer.setRenderTarget(null);
        if (S.transition && sA.type !== "paper" && sB.type !== "paper" && sA.mod && sB.mod) {
          const hasNoise = String(k["crossfade-feature"]).includes("noise");
          draw(S.from, 1, now, dt, rtA); draw(S.to, 0, now, dt, rtB);
          quad.material.uniforms.tA.value = rtA.texture; quad.material.uniforms.tB.value = rtB.texture;
          quad.material.uniforms.mixRatio.value = ease(S.t); quad.material.uniforms.uMode.value = hasNoise ? 1 : 0;
          quad.material.uniforms.uTime.value = now;
          quad.material.uniforms.uEdge.value.set(sB.sky || "#ffb070").multiplyScalar(.9);
          renderer.setRenderTarget(null); renderer.render(quadScene, quadCam);
        } else {
          // one scene straight to the screen: the stage side of a paper slide, or a stage at rest
          let i = S.index, p = S.local;
          if (S.transition) { const stageIsTo = sB.type !== "paper"; i = stageIsTo ? S.to : S.from; p = stageIsTo ? 0 : 1; }
          if (tier() === "stills") {
            if (lastStill !== i || dirty) { if (draw(i, 0.5, 1.2, 0)) { lastStill = i; dirty = false; } }
          } else if (!draw(i, p, now, dt)) { renderer.setClearColor(chapters[i]?.sky || "#111"); renderer.clear(); }
        }
      }
    } else {
      canvas.style.background = chapters[S.index]?.sky || "#14110f";
    }
    k.onframe?.(S);
  }
  const ro = new ResizeObserver(() => { resize(); dirty = true; layout(); }); ro.observe(pin);
  addEventListener("resize", layout); kill.push(() => removeEventListener("resize", layout));

  // keyboard: PageDown / PageUp step a chapter (a way through for reduced motion too)
  const onKey = e => {
    if (/INPUT|TEXTAREA|SELECT/.test(e.target?.tagName || "")) return;
    const d = { PageDown: 1, PageUp: -1 }[e.key]; if (!d) return;
    e.preventDefault(); api.goTo(clamp(S.index + d, 0, N() - 1));
  };
  addEventListener("keydown", onKey); kill.push(() => removeEventListener("keydown", onKey));

  layout(); derive(posNow());
  await ensure(0);
  raf = requestAnimationFrame(frame);

  const api = {
    state: () => ({ ...S, chapters: chapters.map(c => ({ name: c.name, type: c.type })) }),
    get chapters() { return chapters; },
    get index() { return S.index; },
    goTo(i, immediate = false) {
      const y = (sticky() ? rootTop : 0) + (clamp(i, 0, N() - 1) + 0.5) * k["travel-per-chapter"];
      if (lenis && !immediate) lenis.scrollTo(y, { duration: 1.6, easing: t => 1 - Math.pow(1 - t, 4) });
      else { lenis?.scrollTo(y, { immediate: true }); scrollTo(0, y); }
    },
    update(next = {}) {
      const prev = { ...k };
      Object.assign(k, next);
      if (next.chapters) { all = next.chapters.map((c, i) => ({ ...c, id: i })); }
      if ("paper-chapters" in next || next.chapters) { arrange(); }
      if ("canvas-mode" in next) { pin.dataset.mode = k["canvas-mode"]; if (!sticky()) { root.style.height = ""; } }
      if ("quality-tier" in next) { resize(); dirty = true; lastStill = -2; }
      for (const c of chapters) c.mod?.setAmbient?.(k["ambient-life"] && tier() === "full");
      layout(); dirty = true;
      if (prev["travel-per-chapter"] !== k["travel-per-chapter"]) { derive(posNow()); }
    },
    destroy() {
      destroyed = true; cancelAnimationFrame(raf); ro.disconnect(); while (kill.length) kill.pop()();
      lenis?.destroy(); delete window.lenis;
      chapters.forEach(c => c.mod?.dispose?.());
      rtA?.dispose(); rtB?.dispose(); renderer?.dispose();
      pin.remove(); spacer.remove(); live.remove(); root.style.height = "";
    },
  };
  return api;
}
