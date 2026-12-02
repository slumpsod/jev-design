
// library/features/one-shot-glitch-pass/feature.js
// Our own build of the burst post effect described in library/sources/sites/laxspace.yaml (study only: no code,
// shader or asset of that site is used). The pattern is the classic "render the scene into a target, then draw a
// full-screen quad" chain - three.js WebGLRenderTarget / OrthographicCamera / RawShaderMaterial (MIT, (c) three.js
// authors) - with the shader written here: value noise for the shake, a sine wave for the vertical slip, per-
// channel offset for the RGB split, a quantised hash for the band masks and a fine hash for the grain.
// The page owns the renderer, scene and camera: it hands them in, so the pass composites the hero the page
// already has rather than building its own.
import { CDN, reducedMotion } from "../../demo-kit/kit.js";

export const defaults = {
  "burst-time": 1000,                 // ms the pass stays armed
  "interval": 3,                     // noise frequency driving the strength curve
  "strength-max": 1,                 // peak distortion
  "shake-amplitude": 0.02,           // uv offset of the whole frame
  "rgb-split": 0.004,                // per-channel uv offset
  "wave-height": 0.01,               // vertical slip per band
  "band-blocks": 12,                 // rows the band mask quantises into
  "grain": 0.08,                     // white noise weight
  "colour-mode": "rgb-split",        // | channel-shift-down-only | mono-flash | displacement-only
  "scope": "whole-scene",            // | hero-only | hero-plus-overlay
  "on-load": true,                   // arm once at mount
  "heal": true,                      // after the burst, one clean frame is drawn before the pass stands down
  "low-power-off": true,             // the capability gate can turn the pass off entirely
  "audio-punch": false,              // fn to call at arm time (a page may pass a punch)
  "renderer": null, "scene": null, "camera": null,   // handed in by the page; null -> CSS screen stand-in
};

const VERT = `
attribute vec3 position;
attribute vec2 uv;
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position, 1.0); }
`;
const FRAG = `
precision highp float;
uniform sampler2D tDiffuse;
uniform float time, strength, interval, rgbSplit, waveHeight, shakeAmp, grain, bandBlocks, mode;
varying vec2 vUv;
// value noise + hash, written here (no third-party shader code)
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
float vnoise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  float a = hash(i), b = hash(i + vec2(1.0, 0.0)), c = hash(i + vec2(0.0, 1.0)), d = hash(i + vec2(1.0, 1.0));
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(a,b,u.x), mix(c,d,u.x), u.y);
}
void main(){
  vec2 uv = vUv;
  float t = time * 0.001;
  // interval drives a smoothstep strength that swells and dies inside the burst
  float cycle = fract(t * interval * 0.35);
  float env = smoothstep(0.0, 0.18, cycle) * (1.0 - smoothstep(0.35, 1.0, cycle));
  float s = strength * env;
  uv += vec2((vnoise(vec2(t * 9.0, 1.7)) - 0.5), (vnoise(vec2(3.1, t * 11.0)) - 0.5)) * shakeAmp * s;
  // band masks: quantised rows that slip sideways
  float row = floor(vUv.y * bandBlocks);
  float band = step(0.62, hash(vec2(row * 3.7, floor(t * 12.0))));
  uv.x += (hash(vec2(row, floor(t * 14.0))) - 0.5) * waveHeight * s * 2.0 * band;
  uv.y += sin((vUv.x * 9.0) + t * 12.0) * waveHeight * s;
  vec4 col;
  if (mode < 0.5) {                 // rgb-split
    col.r = texture2D(tDiffuse, uv + vec2(rgbSplit * s, 0.0)).r;
    col.g = texture2D(tDiffuse, uv).g;
    col.b = texture2D(tDiffuse, uv - vec2(rgbSplit * s, 0.0)).b;
    col.a = 1.0;
  } else if (mode < 1.5) {          // channel-shift-down-only
    col = texture2D(tDiffuse, uv);
    col.b = texture2D(tDiffuse, uv - vec2(0.0, rgbSplit * 2.0 * s)).b;
    col.a = 1.0;
  } else if (mode < 2.5) {          // mono-flash
    float g = dot(texture2D(tDiffuse, uv).rgb, vec3(0.3, 0.59, 0.21));
    col = vec4(mix(vec3(g), vec3(1.0), s * 0.35), 1.0);
  } else {                          // displacement-only
    col = vec4(texture2D(tDiffuse, uv).rgb, 1.0);
  }
  col.rgb += (hash(vUv * 900.0 + t * 60.0) - 0.5) * grain * s;
  col = mix(col, vec4(1.0), band * s * 0.05);
  gl_FragColor = col;
}
`;

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches || reducedMotion;
  const box = document.createElement("div");
  box.className = "one-shot-glitch";
  (root && root.nodeType === 1 ? root : document.body).appendChild(box);
  const canvas = document.createElement("canvas");
  box.appendChild(canvas);

  let T = null, own = null, quad = null, quadScene = null, target = null, ortho = null, material = null;
  const three = async () => { T = await import(CDN.three); };
  let raf = 0, armedUntil = 0, t0 = performance.now();
  let cleanupFns = [];

  function cssStandIn(ms) {                     // no_webgl fallback: stacked tinted copies of the page for ~600ms
    const host = document.createElement("div");
    host.className = "one-shot-glitch-css";
    for (let i = 0; i < 3; i++) {
      const d = document.createElement("div");
      d.className = "one-shot-glitch-css-copy copy-" + i;
      host.appendChild(d);
    }
    box.appendChild(host);
    setTimeout(() => host.remove(), Math.min(ms, 700));
  }

  function armHook() { if (k["audio-punch"] && typeof k["audio-punch"] === "function") k["audio-punch"](); }

  async function boot() {
    if (!k["renderer"] || !k["scene"] || !k["camera"]) return false;   // the page must hand in its three.js objects
    await three();
    own = new T.WebGLRenderer({ canvas, alpha: false, antialias: false, powerPreference: "high-performance" });
    own.setClearColor(0x000000, 1);
    material = new T.RawShaderMaterial({ uniforms: {
      tDiffuse: { value: null }, time: { value: 0 }, strength: { value: k["strength-max"] },
      interval: { value: k["interval"] }, rgbSplit: { value: k["rgb-split"] }, waveHeight: { value: k["wave-height"] },
      shakeAmp: { value: k["shake-amplitude"] }, grain: { value: k["grain"] }, bandBlocks: { value: k["band-blocks"] },
      mode: { value: Math.max(0, ["rgb-split", "channel-shift-down-only", "mono-flash", "displacement-only"].indexOf(k["colour-mode"])) },
    }, vertexShader: VERT, fragmentShader: FRAG, depthTest: false, depthWrite: false });
    quad = new T.Mesh(new T.PlaneGeometry(2, 2), material);
    quadScene = new T.Scene(); quadScene.add(quad);
    ortho = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    sizeTo();
    return true;
  }

  function sizeTo() {
    if (!T) return;                          // no GL objects exist until boot() has imported three
    const w = Math.max(1, box.clientWidth || innerWidth), h = Math.max(1, box.clientHeight || innerHeight);
    canvas.width = w; canvas.height = h;
    canvas.style.width = w + "px"; canvas.style.height = h + "px";
    if (own) own.setSize(w, h);
    if (target) target.dispose();
    target = new T.WebGLRenderTarget(w, h, { minFilter: T.LinearFilter, magFilter: T.LinearFilter });
    if (k["scope"] === "hero-only") {          // the pass frames itself to the hero's box instead of the viewport
      box.style.position = "absolute";
    }
  }

  function drawFrame() {
    if (!own || !target) return false;
    own.setRenderTarget(target);
    own.clear();
    own.render(k["scene"], k["camera"]);        // the page's scene, re-rendered into the pass's own target
    own.setRenderTarget(null);
    own.clear();
    material.uniforms.tDiffuse.value = target.texture;
    own.render(quad, ortho);
    return true;
  }

  function loop() {
    raf = requestAnimationFrame(loop);
    const now = performance.now();
    if (now > armedUntil) { box.style.visibility = "hidden"; return; }
    box.style.visibility = "visible";
    if (!drawFrame()) { box.style.visibility = "hidden"; return; }
    material.uniforms.time.value = (now - armedUntil) + t0;
  }
  const ro = new ResizeObserver(() => { sizeTo(); });
  ro.observe(box);

  async function captureAndStart() {
    if (reduce && k["colour-mode"]) { if (k["low-power-off"]) return; cssStandIn(1); return; }
    if (!own) { if (!(await boot())) { cssStandIn(k["burst-time"]); return; } }
    if (k["low-power-off"] && window.__lowPower) { cssStandIn(1); return; }
    armedUntil = performance.now() + k["burst-time"];
    if (!raf) raf = requestAnimationFrame(loop);
    armHook();
  }
  function stop() { armedUntil = 0; }
  if (k["on-load"]) setTimeout(captureAndStart, 60);

  return {
    update(next) {
      Object.assign(k, next);
      const map = { "interval": "interval", "strength-max": "strength", "rgb-split": "rgbSplit", "wave-height": "waveHeight",
        "shake-amplitude": "shakeAmp", "grain": "grain", "band-blocks": "bandBlocks" };
      if (material) for (const [kn, un] of Object.entries(map)) if (kn in next) material.uniforms[un].value = next[kn];
      if ("colour-mode" in next && material) material.uniforms.mode.value =
        ["rgb-split", "channel-shift-down-only", "mono-flash", "displacement-only"].indexOf(next["colour-mode"]);
    },
    arm() { captureAndStart(); },
    stop,
    armed() { return performance.now() < armedUntil; },
    destroy() {
      cancelAnimationFrame(raf); ro.disconnect(); cleanupFns.forEach(f => f());
      if (target) target.dispose(); if (material) material.dispose(); if (quad) quad.geometry.dispose(); if (own) own.dispose();
      box.remove();
    },
  };
}
