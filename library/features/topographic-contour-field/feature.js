// library/features/topographic-contour-field/feature.js
// Our own implementation of the topographic ground described in library/sources/sites/landonorris.yaml (study
// only: no code, textures, fonts or assets of that site are used). One 1x1 plane, one pre-baked noise texture
// (R = height field, G = a mask channel other features can drive), iso-lines drawn with a 4-neighbour edge
// test, recoloured in place per section. No third-party licence applies to this file, except snoise() below:
// 2D simplex noise from Ashima Arts / Ian McEwan, webgl-noise (MIT licence, github.com/ashima/webgl-noise).
import { CDN, reducedMotion, coarsePointer } from "../../demo-kit/kit.js";

export const defaults = {
  "ground-colour": "#f4f4ed",
  "line-colour": "#c9c9b6",
  "outline-colour": "#cbcbb9",
  "line-threshold": 0.000005,      // the neighbour difference that counts as an edge (smaller = finer map)
  "line-weight-px": 1,             // hairline thickness in device pixels
  "contour-frequency": 1.0,        // zoom of the height field: rings per screen
  "noise-source": "runtime-simplex", // | baked-texture | supplied-image: runtime-simplex is evaluated per pixel in
                                   //   float precision, so the loops are smooth at any zoom (the baked texture is 8-bit)
  "smoothness": 0.75,              // runtime field: 1 = one broad octave (long hand-drawn loops), 0 = wiggly detail
  "blob-fill": true,               // interior bands filled -> the few large soft shapes
  "blob-threshold": 0.35,          // the height at which interiors start filling
  parallax: 0.06,                 // drift against the scrollbar + clock
  "reveal-wipe": true,             // slide uv.y in on load so the page draws its own ground
  "reveal-size": 0.35,
  "drive-mask-channel": false,     // visualise the G channel (debug for the hover bridge)
  density: "normal",               // | sparse | dense -> how many rings per screen
  "index-every": 0,                // every n-th line is an index contour; 0 = all lines alike
  "index-weight": 2.4,             // how much heavier an index contour is
  "pointer-lift": 0,               // the ground rises under the pointer, in contour bands
  "pointer-radius": 0.22,          // of the screen height
  drift: 1,                        // the clock part of the parallax; 0 = still until scrolled
  "contrast-guard": true,          // keep a minimum luminance gap between ground and line
};
const DENSITY = { sparse: 0.7, normal: 1, dense: 1.65 };

// ---- colour helpers (shared with the palette scrub) ----
const rgb = (h) => { const n = parseInt(String(h).replace("#", ""), 16);
  return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; };
const lum = (c) => 0.212 * c[0] + 0.715 * c[1] + 0.072 * c[2];

// ---- the baked field: tileable value-noise fbm into a DataTexture (R = height, G = sparse mask) ----
function bakeField(size = 512) {
  const data = new Uint8Array(size * size * 4);
  const hash = (x, y, s) => { let h = (x * 374761393 + y * 668265263 + s * 144264331) >>> 0;
    h = ((h ^ (h >> 13)) * 1274126177) >>> 0; return (h & 0xffff) / 65535; };
  const vnoise = (x, y, P, s) => {                        // lattice wraps at P, so the texture tiles seamlessly
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    const w = (a, b) => hash(((a % P) + P) % P, ((b % P) + P) % P, s);
    return (w(xi, yi) * (1 - u) + w(xi + 1, yi) * u) * (1 - v) + (w(xi, yi + 1) * (1 - u) + w(xi + 1, yi + 1) * u) * v;
  };
  const fbm = (u, v, base, seed) => {                     // octaves double an integer lattice period: seamless
    let a = 0, f = 1;
    for (let o = 0; o < 4; o++) { const P = Math.round(base * f);
      a += (vnoise(u * P, v * P, P, seed + o * 7) - 0.5) / f * 0.62 + 0.31; f *= 2; }
    return a / (0.31 * 4 + 0.62 / 1.9);
  };
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x / size, v = y / size, i = (y * size + x) * 4;
    let r = fbm(u, v, 3, 3);                                        // the height field the iso-lines follow
    r = Math.max(0, Math.min(1, (r - 0.5) * 1.35 + 0.5));
    let g = fbm((u + 0.31) % 1, (v + 0.77) % 1, 2, 11);             // a separate, wide mask for blob + hover fills
    g = Math.max(0, Math.min(1, (g - 0.68) / 0.24));                // pushed high, so only a few blobs land
    data[i] = r * 255 | 0; data[i + 1] = g * 255 | 0; data[i + 2] = 0; data[i + 3] = 255;
  }
  return data;
}

const VERT = `
varying vec2 vUv;
void main(){ vUv = uv; gl_Position = vec4(position, 1.0); }
`;
const FRAG = `
precision highp float;
float lum(vec3 c){ return dot(c, vec3(0.212, 0.715, 0.072)); }
uniform sampler2D tField;
uniform vec3 uGround, uLine, uOutline, uHoverColour;
uniform float uThickness, uWeight, uFrequency, uDensity, uBlobFill, uBlobThreshold;
uniform float uParallax, uScroll, uTime, uReveal, uRevealSize, uHover, uHoverThreshold, uHoverRise;
uniform float uMaskChannel, uAspect, uGuard, uHoverChannel, uRuntime, uSmooth;
uniform float uHoverMode, uHoverSoft, uHoverRadius, uHoverBlend, uIndexEvery, uIndexWeight, uLift, uLiftR, uDrift;
uniform vec2 uHoverO, uPointer;
// --- snoise: Ashima Arts / Ian McEwan webgl-noise, MIT licence ---
vec3 permute3(vec3 x){ return mod(((x * 34.0) + 1.0) * x, 289.0); }
float snoise(vec2 v){
  const vec4 C = vec4(0.211324865405187, 0.366025403784439, -0.577350269189626, 0.024390243902439);
  vec2 i = floor(v + dot(v, C.yy));
  vec2 x0 = v - i + dot(i, C.xx);
  vec2 i1 = (x0.x > x0.y) ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
  vec4 x12 = x0.xyxy + C.xxzz;
  x12.xy -= i1;
  i = mod(i, 289.0);
  vec3 p = permute3(permute3(i.y + vec3(0.0, i1.y, 1.0)) + i.x + vec3(0.0, i1.x, 1.0));
  vec3 m = max(0.5 - vec3(dot(x0, x0), dot(x12.xy, x12.xy), dot(x12.zw, x12.zw)), 0.0);
  m = m * m; m = m * m;
  vec3 x = 2.0 * fract(p * C.www) - 1.0;
  vec3 h = abs(x) - 0.5;
  vec3 ox = floor(x + 0.5);
  vec3 a0 = x - ox;
  m *= 1.79284291400159 - 0.85373472095314 * (a0 * a0 + h * h);
  vec3 g;
  g.x = a0.x * x0.x + h.x * x0.y;
  g.yz = a0.yz * x12.xz + h.yz * x12.yw;
  return 130.0 * dot(m, g);
}
// --- end snoise ---
// the runtime height field: one broad octave, a little detail, and a slow domain warp so the loops wander
float field(vec2 q){
  vec2 w = vec2(snoise(q * 0.55 + 7.3), snoise(q * 0.55 - 3.1)) * 0.55;
  float a = snoise(q + w);
  float b = snoise(q * 2.1 + w * 1.7 + 11.0);
  return 0.5 + 0.5 * (a * (0.72 + 0.28 * uSmooth) + b * (0.28 - 0.24 * uSmooth));
}
float chan(vec4 v, float ch){ if (ch < 0.5) return v.r; else if (ch < 1.5) return v.g; else if (ch < 2.5) return v.b; return v.a; }
varying vec2 vUv;
void main(){
  vec2 uv = vUv;
  uv.x *= uAspect;                                     // keep the field isotropic on any window shape
  vec2 screen = uv;
  uv += uParallax * vec2(uScroll * 0.35 + uTime * 0.006 * uDrift, -uScroll + uTime * 0.01 * uDrift);
  uv.y += (1.0 - uReveal) * uRevealSize;               // the load wipe
  vec2 suv = uv * uFrequency;
  vec4 tex = texture2D(tField, suv);
  float levels = (uRuntime > 0.5 ? 7.0 : 15.0) * uDensity;
  float h = uRuntime > 0.5 ? field(suv * 1.3) : tex.r;
  vec2 toP = (screen - vec2(uPointer.x * uAspect, uPointer.y)) / max(uLiftR, 0.01);
  h += uLift / levels * exp(-dot(toP, toP) * 2.0);     // the ground lifts under the pointer
  float blob = uRuntime > 0.5 ? smoothstep(0.12, 0.9, 0.5 + 0.5 * snoise(suv * 0.62 + 41.7)) * 0.85 : tex.g;
  float px = 1.0 / (uDensity * 900.0);                 // one device px in field terms
  float gate = 1.0;
  if (uRuntime < 0.5) {                                // the 4-neighbour edge test, for a baked or supplied image
    float dh = max(max(abs(h - texture2D(tField, suv + vec2(px, 0.0)).r), abs(h - texture2D(tField, suv - vec2(px, 0.0)).r)),
                   max(abs(h - texture2D(tField, suv + vec2(0.0, px)).r), abs(h - texture2D(tField, suv - vec2(0.0, px)).r)));
    gate = smoothstep(uThickness * 0.5, uThickness * 1.5, dh);
  }
  // iso-lines: distance in px to the nearest band boundary, then a 1px AA ramp
  float band = h * levels;
  float dist = abs(fract(band + 0.5) - 0.5) / max(fwidth(band), 1e-5);
  float major = uIndexEvery > 0.5 ? step(mod(floor(band + 0.5) + 0.25, uIndexEvery), 0.5) : 0.0;
  float w = uWeight * mix(1.0, uIndexWeight, major);
  float line = gate * (1.0 - smoothstep(w * 0.5 - 0.5, w * 0.5 + 0.6, dist));
  vec3 ground = uGround, lineC = uLine;
  if (uGuard > 0.5) {                                  // contrast guard: never let the map vanish
    float dl = lum(uLine) - lum(uGround);
    if (abs(dl) < 0.02) lineC = clamp(uGround + (dl < 0.0 ? -0.08 : 0.08), 0.0, 1.0);
  }
  float aa = max(fwidth(blob), 1e-4);
  vec3 col = mix(ground, uOutline, smoothstep(uBlobThreshold - aa, uBlobThreshold + aa, blob) * uBlobFill * 0.85);
  // the hover fill: a front that leaves the control and reads the ground as it goes
  if (uHover > 0.001) {
    vec2 o = vec2(uHoverO.x * uAspect, uHoverO.y), far = max(o, vec2(uAspect, 1.0) - o);
    float d = length(screen - o), dn = d / max(length(far), 1e-3), edge = uHoverThreshold + uHover * uHoverRise, f;
    if (uHoverMode < 0.5) {                            // contour areas: nearest and lowest ground first
      float ch = uHoverChannel < 0.5 ? h : uHoverChannel < 1.5 ? blob : chan(tex, uHoverChannel);
      float v = dn * 0.6 + clamp(ch, 0.0, 1.0) * 0.36, e = max(uHoverSoft, fwidth(v));
      f = 1.0 - smoothstep(edge - e, edge + e * 0.2, v);
    } else if (uHoverMode < 1.5) f = clamp(uHover, 0.0, 1.0);
    else { float rr = uHoverRadius * (0.35 + 0.65 * uHover); f = (1.0 - smoothstep(rr * (1.0 - clamp(uHoverSoft * 3.0 + 0.02, 0.0, 1.0)), rr, d)) * clamp(uHover * 1.6, 0.0, 1.0); }
    vec3 hc = uHoverColour;
    vec3 mul = 2.0 * col * uHoverColour, scr = 1.0 - 2.0 * (1.0 - col) * (1.0 - uHoverColour);
    if (uHoverBlend > 1.5) hc = mix(mul, scr, step(0.5, uHoverColour));
    else if (uHoverBlend > 0.5) hc = mix(mul, scr, step(0.5, col));
    float tone = smoothstep(uBlobThreshold - aa, uBlobThreshold + aa, blob) * uBlobFill;
    col = mix(col, hc * (1.0 - tone * 0.07), f);
    lineC = mix(lineC, lum(hc) > 0.12 ? hc * 0.66 : hc * 1.12 + 0.035, f);
  }
  col = mix(col, lineC, line);
  if (uMaskChannel > 0.5) col = vec3(blob);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`;

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const host = (root && root.nodeType === 1) ? root : document.body;
  const canvas = document.createElement("canvas");
  canvas.className = "topographic-contour-field-canvas";
  host.appendChild(canvas);

  let renderer = null, THREE = null, U = null, raf = 0, disposed = false, scene = null, cam = null;
  const size = () => [innerWidth, Math.max(320, innerHeight)];
  let [w, h] = size();
  let last = performance.now(), rev = 0, wiped = k["reveal-wipe"];
  const ptr = { x: 0.5, y: 0.5, on: false };
  const move = e => {
    if (e.pointerType === "touch" || reducedMotion) return;
    if (!ptr.on && U) U.uPointer.value.set(e.clientX / w, 1 - e.clientY / h);
    ptr.x = e.clientX / w; ptr.y = 1 - e.clientY / h; ptr.on = true;
  };
  const gone = () => { ptr.on = false; };
  addEventListener("pointermove", move, { passive: true });
  document.documentElement.addEventListener("pointerleave", gone);
  const t0 = performance.now();

  // ---- WebGL path ----
  try {
    THREE = await import(CDN.three);
    renderer = new THREE.WebGLRenderer({ canvas, alpha: false, antialias: false, powerPreference: "low-power" });
    renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1));
    const fieldTex = new THREE.DataTexture(new Uint8Array(bakeField(512)), 512, 512, THREE.RGBAFormat);
    fieldTex.wrapS = fieldTex.wrapT = THREE.RepeatWrapping;
    fieldTex.minFilter = fieldTex.magFilter = THREE.LinearFilter;
    fieldTex.needsUpdate = true;
    if (k["noise-source"] === "supplied-image") {   // an authored image instead of the baked one
      const src = (k.images || [])[0];
      if (src) { const t = await new THREE.TextureLoader().loadAsync(src);
        t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.NoColorSpace; t.needsUpdate = true;
        fieldTex.dispose(); U = makeUniforms(t); }
    }
    U = U || makeUniforms(fieldTex);
    scene = new THREE.Scene();
    scene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2),
      new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: U, depthTest: false, depthWrite: false })));
    cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    renderer.setSize(w, h);
  } catch (e) { renderer = null; }   // fall through to the 2D fallback

  function makeUniforms(tex) {
    return {
      tField: { value: tex },
      uGround: { value: new THREE.Color(k["ground-colour"]) },
      uLine: { value: new THREE.Color(k["line-colour"]) },
      uOutline: { value: new THREE.Color(k["outline-colour"]) },
      uHoverColour: { value: new THREE.Color(k["hover-colour"] || "#8a9a5b") },
      uThickness: { value: k["line-threshold"] }, uWeight: { value: k["line-weight-px"] },
      uFrequency: { value: k["contour-frequency"] }, uDensity: { value: DENSITY[k.density] || 1 },
      uBlobFill: { value: k["blob-fill"] ? 1 : 0 }, uBlobThreshold: { value: k["blob-threshold"] },
      uParallax: { value: reducedMotion || coarsePointer ? 0 : k.parallax },
      uScroll: { value: 0 }, uTime: { value: 0 }, uReveal: { value: reducedMotion || !k["reveal-wipe"] ? 1 : 0 },
      uHoverThreshold: { value: -0.1 }, uHoverRise: { value: 1.1 }, uHoverChannel: { value: 0 }, uHoverMode: { value: 0 }, uHoverSoft: { value: 0.01 },
      uHoverRadius: { value: 0.4 }, uHoverBlend: { value: 0 }, uHoverO: { value: new THREE.Vector2(0.5, 0.5) }, uPointer: { value: new THREE.Vector2(0.5, 0.5) },
      uIndexEvery: { value: k["index-every"] }, uIndexWeight: { value: k["index-weight"] }, uLift: { value: 0 }, uLiftR: { value: k["pointer-radius"] }, uDrift: { value: reducedMotion ? 0 : k.drift },
      uRevealSize: { value: k["reveal-size"] }, uHover: { value: 0 },
      uMaskChannel: { value: k["drive-mask-channel"] ? 1 : 0 }, uAspect: { value: 1 }, uGuard: { value: k["contrast-guard"] ? 1 : 0 },
      uRuntime: { value: String(k["noise-source"]).startsWith("runtime") ? 1 : 0 }, uSmooth: { value: k.smoothness ?? 0.75 },
    };
  }

  // ---- 2D fallback: marching squares over the baked grid, so the picture survives with no WebGL ----
  const fallback = () => {
    const g = canvas.getContext("2d"); if (!g) return;
    canvas.width = w; canvas.height = h;
    g.fillStyle = k["ground-colour"]; g.fillRect(0, 0, w, h);
    const N = 96, f = k["contour-frequency"] * (DENSITY[k.density] || 1), grid = [];
    const vn = (x, y) => { const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi,
      u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
      const hh = (a, b) => { let s = (a * 374761393 + b * 668265263 + 3 * 144264331) >>> 0; s = (s ^ (s >> 13)) * 1274126177 >>> 0; return (s & 0xffff) / 65535; };
      return (hh(xi, yi) * (1 - u) + hh(xi + 1, yi) * u) * (1 - v) + (hh(xi, yi + 1) * (1 - u) + hh(xi + 1, yi + 1) * u) * v; };
    for (let y = 0; y <= N; y++) for (let x = 0; x <= N; x++) grid.push(Math.max(0, Math.min(1, vn(x / N * 4.2 * f, y / N * 4.2 * f))));
    g.lineWidth = Math.max(1, k["line-weight-px"]); g.strokeStyle = k["line-colour"];
    for (let lvl = 1; lvl < 15; lvl++) {
      const t = lvl / 15;
      g.beginPath();
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const a = grid[y * (N + 1) + x], b = grid[y * (N + 1) + x + 1], c = grid[(y + 1) * (N + 1) + x + 1], d = grid[(y + 1) * (N + 1) + x];
        const idx = (a > t) | ((b > t) << 1) | ((c > t) << 2) | ((d > t) << 3);
        if (idx === 0 || idx === 15) continue;
        const X = x / N * w, Y = y / N * h, cw = w / N, ch = h / N;
        const pts = [];
        const seg = (p, q) => X + cw * ((t - p) / ((q - p) || 1e-6));
        const segv = (p, q) => Y + ch * ((t - p) / ((q - p) || 1e-6));
        if ((idx ^ (idx >> 1)) & 1) pts.push([seg(a, b), Y]);
        if ((idx >> 1 ^ idx >> 2) & 1) pts.push([X + cw, segv(b, c)]);
        if ((idx >> 2 ^ idx >> 3) & 1) pts.push([X + cw - cw * ((t - d) / ((c - d) || 1e-6)), Y + ch]);
        if ((idx ^ idx >> 3) & 1) pts.push([X, Y + ch - ch * ((t - a) / ((d - a) || 1e-6))]);
        if (pts.length === 2) { g.moveTo(pts[0][0], pts[0][1]); g.lineTo(pts[1][0], pts[1][1]); }
      }
      g.stroke();
    }
    g.globalAlpha = 0.16; g.fillStyle = k["outline-colour"];
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++)
      if (k["blob-fill"] && grid[y * (N + 1) + x] > k["blob-threshold"]) g.fillRect(x / N * w, y / N * h, w / N + 1, h / N + 1);
    g.globalAlpha = 1;
  };

  if (renderer) {
    const draw = (t) => {
      raf = requestAnimationFrame(draw);
      if (disposed) return;
      const dt = Math.max(0, Math.min(0.05, (t - last) / 1000)); last = t;
      U.uTime.value = (t - t0) / 1000;
      const q = 1 - Math.exp(-dt * 5); U.uPointer.value.x += (ptr.x - U.uPointer.value.x) * q; U.uPointer.value.y += (ptr.y - U.uPointer.value.y) * q;
      U.uLift.value += ((ptr.on ? k["pointer-lift"] : 0) - U.uLift.value) * q;
      U.uScroll.value = (window.jevScroll || scrollY) / Math.max(1, h);
      if (U.uReveal.value < 1) { rev = Math.min(1, rev + dt / 1.8); U.uReveal.value = 1 - Math.pow(1 - rev, 4); }
      renderer.render(scene, cam);
    };
    raf = requestAnimationFrame(draw);
  } else fallback();

  const onResize = () => {
    [w, h] = size();
    if (renderer) { renderer.setSize(w, h); U.uAspect.value = w / h;
      U.uWeight.value = k["line-weight-px"] * Math.min(2, devicePixelRatio || 1); }
    else fallback();
  };
  onResize();
  addEventListener("resize", onResize);

  const handle = {
    uniforms: U, canvas,
    palette: { ground: k["ground-colour"], line: k["line-colour"], outline: k["outline-colour"] },
    setPalette(p) {
      Object.assign(handle.palette, p);
      if (U) {
        for (const [role, un] of [["ground", "uGround"], ["line", "uLine"], ["outline", "uOutline"]])
          if (p[role]) U[un].value.set(p[role]);
      } else fallback();
    },
    // amount 0..1, and what the fill is made of; origin is [x, y] 0..1 from the top left of the screen
    setHover(v, o = {}) {
      if (!U) return;
      U.uHover.value = v;
      if (o.colour) U.uHoverColour.value.set(o.colour);
      for (const [key, un] of [["threshold", "uHoverThreshold"], ["rise", "uHoverRise"], ["channel", "uHoverChannel"], ["soft", "uHoverSoft"], ["radius", "uHoverRadius"]])
        if (o[key] != null) U[un].value = o[key];
      if (o.mode) U.uHoverMode.value = { "whole-field": 1, "soft-circle-under-cursor": 2 }[o.mode] || 0;
      if (o.blend) U.uHoverBlend.value = { overlay: 1, "hard-light": 2 }[o.blend] || 0;
      if (o.origin) U.uHoverO.value.set(o.origin[0], 1 - o.origin[1]);
    },
    redraw() { if (!renderer) fallback(); },
    update(next) {
      Object.assign(k, next);
      handle.setPalette({ ground: k["ground-colour"], line: k["line-colour"], outline: k["outline-colour"] });
      if (U) {
        U.uThickness.value = k["line-threshold"]; U.uWeight.value = k["line-weight-px"] * Math.min(2, devicePixelRatio || 1);
        U.uFrequency.value = k["contour-frequency"]; U.uDensity.value = DENSITY[k.density] || 1;
        U.uBlobFill.value = k["blob-fill"] ? 1 : 0; U.uBlobThreshold.value = k["blob-threshold"];
        U.uParallax.value = reducedMotion || coarsePointer ? 0 : k.parallax;
        U.uRevealSize.value = k["reveal-size"]; U.uMaskChannel.value = k["drive-mask-channel"] ? 1 : 0;
        U.uIndexEvery.value = k["index-every"]; U.uIndexWeight.value = k["index-weight"]; U.uLiftR.value = k["pointer-radius"]; U.uDrift.value = reducedMotion ? 0 : k.drift;
        if (k["reveal-wipe"] !== wiped) { wiped = k["reveal-wipe"]; if (wiped && !reducedMotion) { rev = 0; U.uReveal.value = 0; } }
        U.uGuard.value = k["contrast-guard"] ? 1 : 0;
        U.uRuntime.value = String(k["noise-source"]).startsWith("runtime") ? 1 : 0; U.uSmooth.value = k.smoothness;
      } else handle.redraw();
    },
    destroy() {
      disposed = true; cancelAnimationFrame(raf);
      removeEventListener("resize", onResize); removeEventListener("pointermove", move);
      document.documentElement.removeEventListener("pointerleave", gone);
      if (renderer) { renderer.dispose(); renderer.forceContextLoss?.(); }
      canvas.remove();
      const arr = window.topographicContourFields || [];
      const i = arr.indexOf(handle); if (i >= 0) arr.splice(i, 1);
      if (window.topographicContourField === handle) delete window.topographicContourField;
    },
  };
  window.topographicContourFields = [...(window.topographicContourFields || []), handle];
  window.topographicContourField = handle;      // last-mounted field: the scrub and hover bridge find it here
  return handle;
}
