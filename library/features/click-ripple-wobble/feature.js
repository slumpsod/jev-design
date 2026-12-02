// library/features/click-ripple-wobble/feature.js
//
// A tap on the object throws a ring across its surface and gives the whole skin one shove.
//
// Recipe (the YAML `how`): the pointer-down on the model is a raycast; the intersection point goes
// into ONE uniform object every material of the model shares, so an arm and a torso ripple as one body.
// Each material's compile step is patched with two terms in the vertex stage: (1) a wobble - sin^3 of a
// travelling phase, amplitude running a single-hump sin(t/T*PI) envelope; (2) an expanding liquid ring,
// band = exp(-pow((d-front)*sharpness,2)) times falloff = exp(-d*k), amplitude decaying pow(1-t,decay).
// Adapted from three.js src/renderers/shaders/ShaderLib/meshphysical.glsl.js + meshstandard_vert.glsl.js
// (MIT, (c) three.js authors) - the exact chunk names this patch keys on are <begin_vertex>, <beginnormal_vertex>
// and <color_fragment>, and the onBeforeCompile+shared-uniform pattern is three's own example
// webgl_materials_modified (MIT, (c) three.js authors). Written from the study notes in
// library/sources/sites/rolfjensen.yaml (study only: none of its code or model is used).
import { CDN, reducedMotion, coarsePointer } from "../../demo-kit/kit.js";

export const defaults = {
  origin: "hit-point",                    // | model-centre | pointer-projection
  life: 2.6,                              // seconds one ripple lives
  "ring-speed": 1.2,                      // model-units/second
  "ring-band-sharpness": 1.6,
  "ring-falloff": 0.8,
  "ring-amplitude": 0.06,                 // model-units
  "ring-decay-exponent": 1.8,
  "wobble-amplitude": 0.05,
  "wobble-frequency": 6,
  "wobble-period": 1.2,
  "shared-uniforms": true,
  "max-rings": 1,
  "patch-targets": "all-standard-materials",   // | named-parts
  "shade-crest": true,
};

const MAXRINGS = 4;                         // the array length the shader is compiled against
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const T3 = window.jevSteeredHero?.three;
  const hero = window.jevSteeredHero;
  const canvas = hero?.canvas;

  // ---- the no_webgl fallback first: a 2d ring over the still, one css wobble, no shader at all
  if (!T3 || !hero?.model || !canvas) {
    const host = root.querySelector(".pshg-stage") || root;
    const cv = document.createElement("canvas");
    cv.setAttribute("aria-hidden", "true");
    cv.style.cssText = "position:absolute;inset:0;width:100%;height:100%;pointer-events:none;mix-blend-mode:screen";
    host.appendChild(cv);
    const g = cv.getContext("2d");
    let ring = -1, dur = k.life * 1000;
    const draw = () => {
      const w = cv.clientWidth, h = cv.clientHeight;
      if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
      g.clearRect(0, 0, cv.width, cv.height);
      if (ring >= 0) {
        const p = (performance.now() - ring) / dur;
        if (p > 1) ring = -1;
        else {
          const r = p * Math.min(w, h) * 0.35 * (k["ring-speed"] || 1);
          g.strokeStyle = `rgba(220,221,221,${(1 - p) * 0.8})`;
          g.lineWidth = 2 + 6 * (1 - p);
          g.beginPath(); g.arc(cv.width / 2, cv.height / 2, Math.max(1, r), 0, Math.PI * 2); g.stroke();
        }
      }
      if (ring >= 0) requestAnimationFrame(draw);
    };
    const wake = (e) => { ring = performance.now(); host.classList.add("jev-wobble"); setTimeout(() => host.classList.remove("jev-wobble"), k["wobble-period"] * 1000); draw(); };
    const l1 = (e) => wake(e);
    if (!reducedMotion) (canvas || host).addEventListener("pointerdown", l1);
    root.dispatchEvent(new CustomEvent("ripple:still", { bubbles: true }));
    return { update(n) { Object.assign(k, n); }, destroy() { cv.remove(); (canvas || host).removeEventListener("pointerdown", l1); } };
  }

  const U = [];                              // one uniform set per patch group (shared-uniforms merges them)
  const newU = () => ({
    uNow: { value: 0 },
    uRingOrigin: { value: Array.from({ length: MAXRINGS }, () => new T3.Vector3()) },
    uRingStart: { value: new Float32Array(MAXRINGS).fill(-1000) },
    uWobStart: { value: -1000 },
    uLife: { value: k.life },
    uRingSpeed: { value: k["ring-speed"] },
    uRingSharp: { value: k["ring-band-sharpness"] },
    uRingFall: { value: k["ring-falloff"] },
    uRingAmp: { value: k["ring-amplitude"] },
    uRingDecay: { value: k["ring-decay-exponent"] },
    uWobAmp: { value: k["wobble-amplitude"] },
    uWobFreq: { value: k["wobble-frequency"] },
    uWobPeriod: { value: k["wobble-period"] },
    uCrestVal: { value: k["shade-crest"] ? 1 : 0 },
  });

  if (reducedMotion) {                        // the YAML's answer: no displacement, at most one short opacity step
    let last = -1;
    const acknowledge = () => {
      const el = hero.canvas; el.style.transition = "opacity 180ms linear";
      el.style.opacity = "0.94"; last = setTimeout(() => { el.style.opacity = "1"; }, 180);
    };
    const on0 = (e) => acknowledge();
    canvas.addEventListener("pointerdown", on0);
    return { update(n) { Object.assign(k, n); }, destroy() { canvas.removeEventListener("pointerdown", on0); clearTimeout(last); } };
  }

  const groups = [];
  const patch = (m, uni) => {
    if (m.userData.jevRipple) return;
    m.userData.jevRipple = uni;
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, uni);
      sh.vertexShader = `
uniform float uNow, uWobStart, uLife, uRingSpeed, uRingSharp, uRingFall, uRingAmp, uRingDecay;
uniform float uWobAmp, uWobFreq, uWobPeriod;
uniform vec3 uRingOrigin[${MAXRINGS}]; uniform float uRingStart[${MAXRINGS}];
varying float vJevCrest;
` + sh.vertexShader.replace("#include <begin_vertex>", `
#include <begin_vertex>
vJevCrest = 0.0;
{
  vec3 jevW = (modelMatrix * vec4(transformed, 1.0)).xyz;
  float jev = 0.0;
  float jevWobAge = uNow - uWobStart;
  if (uWobStart > -900.0 && jevWobAge >= 0.0 && jevWobAge <= uWobPeriod) {
    float jevEnv = sin(clamp(jevWobAge / uWobPeriod, 0.0, 1.0) * 3.14159265);
    float jevPh = (transformed.x + transformed.y + transformed.z) * uWobFreq + uNow * 3.0;
    jev += jevEnv * uWobAmp * (sin(jevPh) * sin(jevPh * 1.7) * sin(jevPh * 0.63));
  }
  for (int jevI = 0; jevI < ${MAXRINGS}; jevI++) {
    float jevAge = uNow - uRingStart[jevI];
    if (uRingStart[jevI] > -900.0 && jevAge >= 0.0 && jevAge <= uLife) {
      float jevD = distance(jevW, uRingOrigin[jevI]);
      float jevFront = jevAge * uRingSpeed;
      float jevBand = exp(-pow((jevD - jevFront) * uRingSharp, 2.0)) * exp(-jevD * uRingFall);
      float jevLife = pow(clamp(1.0 - jevAge / uLife, 0.0, 1.0), uRingDecay);
      jev += jevBand * jevLife * uRingAmp;
      vJevCrest += jevBand * jevLife;
    }
  }
  transformed += normalize(objectNormal) * jev;
}
`);
      sh.fragmentShader = "varying float vJevCrest; uniform float uCrestVal;\n" + sh.fragmentShader
        .replace("#include <color_fragment>", `#include <color_fragment>
diffuseColor.rgb += vJevCrest * 0.5 * uCrestVal;`);   // shade-crest: the crest catches the light without a normal recompute
    };
    m.needsUpdate = true;
  };

  const targets = k["patch-targets"] === "named-parts"
    ? (hero.materials || []).filter((m) => m?.userData?.jevPart)
    : (hero.materials || []).filter((m) => m && "metalness" in m);
  const uni0 = newU();
  for (const m of targets) patch(m, k["shared-uniforms"] ? uni0 : newU());
  for (const m of targets) groups.push(m.userData.jevRipple);
  const sets = [...new Set(groups)];

  // ---- the tap: one raycast writes the point; the clock is a single number every set shares
  const ray = new T3.Raycaster(), ndc = new T3.Vector2();
  let slot = 0;
  const tap = (e) => {
    window.jevRippleTaps = (window.jevRippleTaps || 0) + 1;
    const b = canvas.getBoundingClientRect();
    if (b.width < 2) return;
    ndc.set(((e.clientX - b.left) / b.width) * 2 - 1, -((e.clientY - b.top) / b.height) * 2 + 1);
    ray.setFromCamera(ndc, hero.camera);
    const hits = ray.intersectObject(hero.model, true);
    if (!hits.length) return;
    let p = hits[0].point;
    if (k.origin === "model-centre") p = new T3.Vector3(0, 0, 0);
    else if (k.origin === "pointer-projection") p = new T3.Vector3(ndc.x, ndc.y, 0.5).unproject(hero.camera);
    const now = uni0.uNow.value;
    for (const s of sets) {
      s.uRingOrigin.value[slot % MAXRINGS].copy(p);
      s.uRingStart.value[slot % MAXRINGS] = now;
      s.uWobStart.value = now;
    }
    slot++;
    root.dispatchEvent(new CustomEvent("ripple:tap", { detail: { point: p }, bubbles: true }));
  };
  canvas.addEventListener("pointerdown", tap, false);

  const off = (hero.addFrameTask || hero.api?.addFrameTask)?.((t) => { for (const s of sets) s.uNow.value = t; });

  return {
    update(n) {
      const kk = { ...defaults, ...n };
      Object.assign(k, kk);
      for (const s of sets) {
        s.uLife.value = k.life; s.uRingSpeed.value = k["ring-speed"]; s.uRingSharp.value = k["ring-band-sharpness"];
        s.uRingFall.value = k["ring-falloff"]; s.uRingAmp.value = k["ring-amplitude"]; s.uRingDecay.value = k["ring-decay-exponent"];
        s.uWobAmp.value = k["wobble-amplitude"]; s.uWobFreq.value = k["wobble-frequency"]; s.uWobPeriod.value = k["wobble-period"];
        s.uCrestVal.value = k["shade-crest"] ? 1 : 0;
      }
    },
    destroy() {
      canvas.removeEventListener("pointerdown", tap);
      off?.();
      for (const m of targets) { if (m.userData.jevRipple) { delete m.userData.jevRipple; m.onBeforeCompile = () => {}; m.needsUpdate = true; } }
    },
  };
}
