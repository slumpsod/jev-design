// glass-dom-magnifier - a round glass loupe that follows the pointer and shows a refracted
// photograph of the page itself: the DOM rasterised once, pushed through three.js glass, with
// the layers you want alive drawn back on top so they keep moving under the glass.
//
// Adapted from codrops/LookbookHoverEffects js/effects/glass.js (MIT, (c) Codrops)
//   - the signed-distance glass outline (circle -> rounded square by an exponent), the near-edge
//     bend, and the per-channel colour fringe that splits red from blue where the glass turns
// Adapted from codrops/LookbookHoverEffects js/gl.js (MIT, (c) Codrops)
//   - one fullscreen triangle, uniform lookup, and the flipped texture upload used per redraw
// Adapted from codrops/LookbookHoverEffects js/card.js (MIT, (c) Codrops)
//   - paint(): the DOM -> canvas fallback snapshot (computed font + Range rect + fillText),
//     used here when html2canvas is unavailable or too slow
// Adapted from codrops/TextCharacterAnimations js/variations/loupe.js (MIT, (c) Codrops)
//   - the lens is the magnification, never a picture of a lens: drawn only by what it does
//     to the page under it (and it has weight: GSAP-eased follow, like the loupe's sine.inOut travel)
// Refraction math follows @pmndrs/vanilla's IOR refraction effect (ior / thickness /
//   chromaticAberration / temporalDistortion / samples) - the parameter set the studied page's
//   own glass was built with (see library/features/glass-dom-magnifier.yaml, `how`).
// Libraries (loaded only when the mode is chosen): three.js r181 (MIT), html2canvas 1.4.1 (MIT).
import { CDN, asset, HDRI } from "../../demo-kit/kit.js";

export const defaults = {
  // every knob in library/features/glass-dom-magnifier.yaml, same names and defaults
  "lens-radius": 110,
  "resize-keys": "+ / -",
  shape: "circle",                       // circle | rounded-square | blob
  magnification: 1.6,
  ior: 1.2,
  thickness: 1.2,
  "chromatic-aberration": 0.02,
  "temporal-distortion": true,
  samples: 6,
  "camera-fov": 15,
  environment: "pmrem-studio",           // none | pmrem-studio | page-colour
  "glass-tint": "#ffffff",
  "follow-lag": 0.12,
  "snapshot-scope": "page",              // "page" = the viewport, or any CSS selector
  "redraw-on-top": "",                   // CSS selector of a layer that stays alive under the glass
  "lazy-decode": true,                   // libraries are fetched on mode select, not at page start
  "show-hint-pill": true,
};

export const HINT_PILL_CLASS = "glass-dom-magnifier-hint";
export const CANVAS_CLASS = "glass-dom-magnifier-canvas";

// ---- libraries, fetched on demand (the studied build shipped them as base64+gzip blobs
// decoded only when the lens radio was picked; the same cost promise, done with dynamic import)
let THREE = null, raster = null;
export const libs = { three: false, h2c: false, env: "-" };
export async function ensureLibraries(what = "both") {
  if (what !== "none" && !THREE) {
    let mod;
    try { mod = await import("three"); }          // host page supplies the importmap
    catch { mod = await import(CDN.three); }      // ...or the kit's pinned build
    THREE = mod;
    libs.three = true;
  }
  if (what !== "three" && !raster) {
    try {
      const m = await import("https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/+esm");
      raster = m.default || m.html2canvas || m;
      libs.h2c = !!raster;
    } catch { raster = null; }
  }
}

// ---- the page, rasterised ------------------------------------------------------------
// The DOM -> canvas fallback, after codrops card.js paint(): computed font + Range rect + fillText,
// plus the page's own images drawn back in (they are CORS-enabled from picsum, so the canvas stays
// untainted and can be uploaded to WebGL).
function paintPage(canvas, scope, scale, alpha = false) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2) * scale;
  const root = scope === "page" ? document.body : (document.querySelector(scope) || document.body);

  const box = root.getBoundingClientRect();
  canvas.width = Math.max(2, Math.round(window.innerWidth * dpr));
  canvas.height = Math.max(2, Math.round(window.innerHeight * dpr));
  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (alpha && scope !== "page") {
    const clip = root.getBoundingClientRect();
    ctx.beginPath(); ctx.rect(clip.left, clip.top, clip.width, clip.height); ctx.clip();
  }
  if (!alpha) {
    const cs = getComputedStyle(document.body);
    ctx.fillStyle = cs.backgroundColor === "rgba(0, 0, 0, 0)" ? "#ffffff" : cs.backgroundColor;
    ctx.fillRect(0, 0, window.innerWidth, window.innerHeight);
  }
  // every element's own background, then its images, then its text lines
  const all = [root, ...root.querySelectorAll("*")];
  const range = document.createRange();
  const inView = (r) => r.width > 0 && r.height > 0 &&
    r.bottom > -40 && r.top < window.innerHeight + 40 && r.right > -40 && r.left < window.innerWidth + 40;
  for (const el of all) {
    if (el.classList && (el.classList.contains(CANVAS_CLASS) || el.classList.contains(HINT_PILL_CLASS))) continue;
    const s = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    if (!inView(r)) continue;
    if (s.backgroundColor !== "rgba(0, 0, 0, 0)") {
      ctx.fillStyle = s.backgroundColor;
      ctx.fillRect(r.left, r.top, r.width, r.height);
    }
    if (s.borderTopColor && s.borderTopWidth !== "0px" && s.borderTopStyle !== "none") {
      ctx.fillStyle = s.borderTopColor;
      ctx.fillRect(r.left, r.top, r.width, parseFloat(s.borderTopWidth));
    }
  }
  for (const img of document.images) {
    if (img.classList && (img.classList.contains(CANVAS_CLASS))) continue;
    if (root !== document.body && !root.contains(img)) continue;    // a layer paints only its own pictures
    const r = img.getBoundingClientRect();
    if (!inView(r) || !img.naturalWidth) continue;
    try { ctx.drawImage(img, r.left, r.top, r.width, r.height); } catch {}
  }
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = (node.textContent || "").trim();
    if (!text) continue;
    const p = node.parentElement;
    if (!p || p.classList && p.classList.contains(CANVAS_CLASS)) continue;
    const style = getComputedStyle(p);
    const r = (() => { try { range.selectNodeContents(node); return range.getBoundingClientRect(); } catch { return null; } })();
    if (!r || !inView(r)) continue;
    ctx.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    ctx.fillStyle = style.color;
    ctx.fillText(text, r.left, r.top + ctx.measureText(text).fontBoundingBoxAscent);
  }
  return { dpr, x: 0, y: window.scrollY };
}

// html2canvas first (it is the studied build's snapshotter); paintPage is the safety net.
async function grab(scope, { alpha = false, scale = 1, rasterise = true } = {}) {
  scope = (String(scope || "").trim() || "page");
  if (scope === "none") scope = "page";
  const dpr = Math.min(window.devicePixelRatio || 1, 2) * scale;
  const canvas = document.createElement("canvas");
  if (raster && rasterise) {
    try {
      const node = scope === "page" ? document.documentElement : document.querySelector(scope);
      if (!node) throw new Error("scope not found");
      const c = await raster(scope === "page" ? document.body : node, {
        dpr,
        x: scope === "page" ? 0 : undefined,
        y: scope === "page" ? window.scrollY : undefined,
        width: scope === "page" ? window.innerWidth : undefined,
        height: scope === "page" ? window.innerHeight : undefined,
        scrollY: window.scrollY,
        useCORS: true, allowTaint: false, imageTimeout: 6000, backgroundColor: null,
        scale: 1, logging: false,
        ignoreElements: (el) => {
          if (!el || !el.classList) return false;
          return el.classList.contains(CANVAS_CLASS) || el.classList.contains(HINT_PILL_CLASS) ||
            el.classList.contains("lil-gui-main-container") || el.classList.contains("lil-gui");
        },
      });
      if (c && c.width > 1) return { canvas: c, mode: "html2canvas", dpr };
    } catch (e) { /* fall through to the painter */ }
  }
  const painted = paintPage(canvas, scope, scale, alpha);
  return { canvas, mode: "painted", dpr: painted.dpr, x: painted.x, y: painted.y };
}

// ---- the glass -------------------------------------------------------------
// One fullscreen triangle over the page; the fragment shader draws only what the glass
// does to it (outside the lens the canvas stays transparent, so the real DOM shows through).
const VERT = /* glsl */ `
attribute vec3 position;
attribute vec2 uv;
void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

const FRAG = /* glsl */ `
precision highp float;
uniform sampler2D uSnap;      // the page, rasterised once (or re-rasterised on scroll)
uniform sampler2D uLive;      // the layer that must keep moving under the glass
uniform vec4  uSnapReg;       // x, y (top), w, h of the snapshot, in css px
uniform vec4  uLiveReg;       // same for the live layer, as captured
uniform float uSnapShift;     // css px the page has moved since its snapshot was taken
uniform float uLiveShift;
uniform vec2  uLiveDelta;     // the live layer's own transform, read off the DOM every frame
uniform vec2  uRes;           // canvas pixels
uniform float uPixel;         // canvas pixels per css px
uniform vec2  uCenter;        // lens centre, css px, y up
uniform float uRadius;
uniform float uRound;         // 2 = circle, 4.2 = rounded square (the studied SDF exponent)
uniform float uWobble;        // blob: how much the outline breathes
uniform float uPhase;         // time, for temporal distortion and the blob
uniform float uMag;           // loupe magnification
uniform float uIor;
uniform float uThickness;
uniform float uCA;            // chromatic aberration
uniform float uFov;           // tan(camera fov / 2)
uniform float uSamples;       // refraction samples (adaptive: see mount)
uniform float uTemporal;      // 0 / 1 wet-glass shimmer
uniform vec3  uTint;          // attenuation colour inside the glass
uniform float uEnvAmt;        // how much the rim catches light
uniform float uFade;          // intro

// the lens outline, after codrops glass.js: a superellipse in px, its gradient, and its distance
float shapeG(vec2 q, out vec2 outward) {
  float ang = atan(q.y, q.x);
  float R = uRadius * (1.0 + uWobble * (0.6 * sin(3.0 * ang + uPhase) + 0.4 * sin(5.0 * ang - 1.3 * uPhase)));
  vec2 a = max(abs(q) / R, vec2(1e-5));
  float g = pow(pow(a.x, uRound) + pow(a.y, uRound), 1.0 / uRound);
  vec2 grad = sign(q) * pow(a, vec2(uRound - 1.0)) * pow(g, 1.0 - uRound) / R;
  float l = max(length(grad), 1e-5);
  outward = grad / l;
  return (g - 1.0) / l;          // grad is per px already (|grad| ~ 1/R): this is the distance in px
}

uniform float uHasLive;

// css px (gl_FragCoord, y up) -> texel of a canvas captured in top-left page coords
float topY(vec2 q) { return uRes.y / uPixel - q.y; }

vec2 snapUV(vec2 q, float shift) {
  return vec2((q.x - uSnapReg.x) / uSnapReg.z,
              1.0 - (topY(q) + shift - uSnapReg.y) / uSnapReg.w);
}
vec2 liveUV(vec2 q, float shift, vec2 delta) {
  return vec2((q.x - delta.x - uLiveReg.x) / uLiveReg.z,
              1.0 - (topY(q) + shift - delta.y - uLiveReg.y) / uLiveReg.w);
}

// the page at a css px point: the snapshot, with the live layer painted back over it
vec3 page(vec2 q, float shift, vec2 off) {
  vec2 uv = snapUV(q, shift) + off;
  vec3 c = texture2D(uSnap, uv).rgb;
  if (uHasLive > 0.5) {
    vec4 l = texture2D(uLive, liveUV(q, uLiveShift, uLiveDelta) + off);
    c = mix(c, l.rgb, l.a);
  }
  return c;
}

// what the glass shows at one css px point q: refracted, magnified, fringed, tinted
vec3 lensColor(vec2 q, vec2 outward, float rho) {
  float slope = clamp(uThickness * 0.34 * rho / sqrt(max(1e-3, 1.0 - rho * rho)), 0.0, 1.5);
  vec3 N = normalize(vec3(outward * slope, 1.0));
  vec2 sc = q - 0.5 * uRes / uPixel;
  vec3 V = normalize(vec3(sc * uFov / (0.5 * uRes.y / uPixel), -1.0));
  vec3 T = refract(V, N, 1.0 / uIor);
  // where the ray lands on the page plane: the loupe's magnification, plus the glass's own bend
  vec2 bend = (T.xy - V.xy) * uRadius * (uIor - 1.0) * uThickness * 0.9;
  float bl = min(length(bend), 0.34 * uRadius);
  bend *= (bl / max(length(bend), 1e-5));
  if (uTemporal > 0.5) {                        // wet glass: the refraction crawls slowly
    bend += vec2(sin(q.y * 0.03 + uPhase * 1.4), cos(q.x * 0.028 - uPhase * 1.1)) * uRadius * 0.012;
  }
  vec2 base = uCenter + (q - uCenter) / uMag + bend;
  float fr = uCA * uRadius * (0.35 + 0.65 * rho);
  vec3 c;
  // the fringe is an offset in css px, so it moves the sample point, never the uv directly
  c.r = page(base + outward * fr, uSnapShift, vec2(0.0)).r;
  c.g = page(base, uSnapShift, vec2(0.0)).g;
  c.b = page(base - outward * fr, uSnapShift, vec2(0.0)).b;
  return c;
}

void main() {
  vec2 p = gl_FragCoord.xy / uPixel;
  vec2 q0 = p - uCenter;
  float aa = 1.0 / uPixel;
  vec2 outward;
  float sd = shapeG(q0, outward);
  float R = uRadius;
  float inside = 1.0 - smoothstep(-aa, aa, sd);

  // just outside: the page is pulled towards the glass, and a soft shadow seats it on the page
  float pull = (0.12 + 0.08 * uThickness) * R;
  // the dome height field of the glass: 1 at the middle, 0 at the rim
  float rho = clamp(sd / R + 1.0, 0.0, 1.0);
  vec3 col = vec3(0.0);
  float alpha = 0.0;

  if (inside > 0.002) {
    int n = int(uSamples + 0.5);
    vec3 acc = vec3(0.0);
    float jr = 0.008 * R * clamp(0.25 + uThickness, 0.25, 4.0);   // a soft sub-pixel spread, not visible ghosts
    for (int i = 0; i < 16; i++) {
      if (i >= n) break;
      float t = (n <= 1) ? 0.0 : float(i) / float(n - 1);
      float a = float(i) * 2.399963;
      vec2 jit = vec2(cos(a), sin(a)) * sqrt(t) * jr;
      vec2 q = p + jit;
      vec2 ow;
      float sd2 = shapeG(q - uCenter, ow);
      float rho2 = clamp(1.0 + sd2 / R, 0.0, 1.0);
      acc += lensColor(q, ow, rho2);
    }
    col = acc / float(n);

    // attenuation: the glass colour, deeper at the rim and with thickness
    col *= mix(vec3(1.0), uTint, clamp(0.08 + 0.24 * uThickness * rho * rho, 0.0, 0.8));

    // the rim catches light: fresnel from the dome normal, plus a thin edge line
    float fres = pow(clamp(rho, 0.0, 1.0), 2.2);
    // a solid hairline just inside the rim, and a soft glow that grows towards it
    float hair = 1.0 - smoothstep(0.5 * aa, 1.6 * aa, abs(sd + 1.6 * aa));   // edges in order: GLSL leaves e0 >= e1 undefined
    float ring = smoothstep(-0.35, -0.02, sd / (R * 0.35));
    // a specular sweep across the dome: light from above-left
    float slopeR = clamp(uThickness * 0.34 * rho / sqrt(max(1e-3, 1.0 - rho * rho)), 0.0, 1.5);
    vec3 Nr = normalize(vec3(outward * slopeR, 1.0));
    float sweep = pow(max(dot(Nr, normalize(vec3(-0.45, 0.62, 0.66))), 0.0), 26.0);
    col += uEnvAmt * (0.42 * fres * ring + 0.8 * hair + 0.6 * sweep);
    alpha = inside;
  }

  if (sd > -aa && sd < 0.36 * R) {
    float band = smoothstep(pull, 0.0, sd);                 // the page, dragged into the glass edge
    float shadow = 0.42 * smoothstep(0.30 * R, 0.0, sd);    // and the shadow that seats the lens
    vec2 q = p - outward * band * (0.24 + 0.16 * uThickness) * R;
    vec3 pulled = page(q, uSnapShift, vec2(0.0)) * (1.0 - shadow);
    col = mix(vec3(0.0), pulled, step(0.02, band));         // past the band: black over the DOM
    alpha = max(band, shadow);
  }
  gl_FragColor = vec4(col * max(alpha, 0.0), alpha * uFade);
}
`;

// ---- mount ------------------------------------------------------------------
export async function mount(root, knobValues = {}) {
  const k = { ...defaults, ...knobValues };
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const coarse = matchMedia("(pointer: coarse)").matches;
  const stage = root || document.body;
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const easeOut = (t) => 1 - Math.pow(1 - clamp(t, 0, 1), 3);

  if (!THREE) await ensureLibraries("both");
  if (k["lazy-decode"] === false) ensureLibraries("both");   // page pre-fetched them already; harmless

  let canvas = stage.querySelector("." + CANVAS_CLASS);
  if (!canvas) {
    canvas = document.createElement("canvas");
    canvas.className = CANVAS_CLASS;
    canvas.setAttribute("aria-hidden", "true");
    stage.appendChild(canvas);
  }

  // ---------- no WebGL: a clipped, scaled copy of the snapshot behind a CSS circle
  let renderer = null;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: false, premultipliedAlpha: true });
    renderer.setClearAlpha(0);
  } catch { renderer = null; }

  // ---------- the lens shape, for the physical rim shell (three.js MeshPhysicalMaterial + PMREM env)
  function shapePath(kind, R) {
    const s = new THREE.Shape();
    const wob = (a) => 1 + 0.10 * (0.6 * Math.sin(3 * a) + 0.4 * Math.sin(5 * a - 1.3 * 2));
    if (kind === "rounded-square") {
      const w = R * 0.9, rr = R * 0.34;
      s.moveTo(-w + rr, -w);
      s.lineTo(w - rr, -w); s.absarc(w - rr, -w + rr, rr, -Math.PI / 2, 0, false);
      s.lineTo(w, w - rr);   s.absarc(w - rr, w - rr, rr, 0, Math.PI / 2, false);
      s.lineTo(-w + rr, w);  s.absarc(-w + rr, w - rr, rr, Math.PI / 2, Math.PI, false);
      s.lineTo(-w, -w + rr); s.absarc(-w + rr, -w + rr, rr, Math.PI, Math.PI * 1.5, false);
      s.closePath();
    } else if (kind === "blob") {
      for (let i = 0; i <= 96; i++) {
        const a = (i / 96) * Math.PI * 2, r = R * wob(a);
        if (i) s.lineTo(Math.cos(a) * r, Math.sin(a) * r); else s.moveTo(r, 0);
      }
    } else s.absarc(0, 0, R, 0, Math.PI * 2, false);
    return s;
  }

  function shellGeometry(kind, R) {
    const depth = 3 + 2.4 * k.thickness;
    const g = new THREE.ExtrudeGeometry(shapePath(kind, R), {
      depth, bevelEnabled: true, bevelThickness: Math.min(5, R * 0.05), bevelSize: Math.min(4, R * 0.04),
      bevelSegments: 3, curveSegments: 64,
    });
    // dome the front face so the glass is a lentil, not a coin: normals then sweep the env highlight
    const pos = g.attributes.position;
    const amp = R * 0.10 * clamp(k.thickness, 0.2, 4);
    for (let i = 0; i < pos.count; i++) {
      const r = Math.hypot(pos.getX(i), pos.getY(i)) / R;
      pos.setZ(i, pos.getZ(i) + amp * Math.cos(Math.min(1, r) * Math.PI / 2));
    }
    g.computeVertexNormals();
    return g;
  }

  // ---------- environment ------------------------------------------------
  const state = {
    radius: k["lens-radius"], x: 0, y: 0, snapshot: "-", live: "-", samples: k.samples, snapreg: null, snapsize: null, liverreg: null, livesize: null,
    env: "none", libraries: k["lazy-decode"] ? "on demand" : "preloaded",
  };
  let envTex = null, pmrem = null, envRun = 0;

  function pageEquirect(src) {                     // the page's own colours as a tiny studio env
    const c = document.createElement("canvas");
    c.width = 64; c.height = 32;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#3a3a3a"; ctx.fillRect(0, 0, 64, 32);
    if (src) {
      const sw = Math.min(8, src.width), sh = Math.min(8, src.height);
      const tmp = document.createElement("canvas");
      tmp.width = sw; tmp.height = sh;
      const t = tmp.getContext("2d");
      t.drawImage(src, 0, 0, src.width, src.height, 0, 0, sw, sh);
      const d = t.getImageData(0, 0, sw, sh).data;
      for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) {
        const i = (y * sw + x) * 4;
        ctx.fillStyle = `rgb(${d[i]},${d[i + 1]},${d[i + 2]})`;
        ctx.fillRect((x / sw) * 64, (y / sh) * 20 + 10, 64 / sw + 1, 20 / sh + 2);
      }
    }
    ctx.fillStyle = "rgba(255,255,255,.5)"; ctx.fillRect(8, 0, 48, 8);   // a softbox overhead
    const tex = new THREE.CanvasTexture(c);
    tex.mapping = THREE.EquirectangularReflectionMapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  async function buildEnv(kind) {
    envRun++;
    const run = envRun;
    if (pmrem) { pmrem.dispose(); pmrem = null; }
    if (envTex) { envTex.dispose?.(); envTex = null; }
    if (kind === "none") { state.env = "none"; return; }
    let src = null;
    if (kind === "pmrem-studio") {
      try {
        const { HDRLoader } = await import(CDN.threeAddons("loaders/HDRLoader.js"));
        const hdr = await new HDRLoader().loadAsync(asset(HDRI.studio));   // CC0, Poly Haven via the kit
        hdr.mapping = THREE.EquirectangularReflectionMapping;
        src = hdr;
        state.env = "pmrem-studio (studio_small_09, CC0)";
      } catch { /* fall back to the page's own colours */ }
    }
    if (!src) { src = pageEquirect(snapshotCanvas); state.env = "page-colour"; }
    try {
      pmrem = new THREE.PMREMGenerator(renderer);
      const rt = pmrem.fromEquirectangular(src);
      if (run !== envRun) { rt.dispose(); return; }
      envTex = rt.texture;
    } catch { envTex = null; }
  }

  // ---------- scene: one fullscreen triangle + a thin physical shell for the rim highlight
  const uniforms = {
    uSnap: { value: null }, uLive: { value: null }, uHasLive: { value: 0 },
    uSnapReg: { value: new THREE.Vector4(0, 0, 1, 1) }, uLiveReg: { value: new THREE.Vector4(0, 0, 1, 1) },
    uSnapShift: { value: 0 }, uLiveShift: { value: 0 }, uLiveDelta: { value: new THREE.Vector2() },
    uRes: { value: new THREE.Vector2(1, 1) }, uPixel: { value: 1 },
    uCenter: { value: new THREE.Vector2(0, 0) }, uRadius: { value: 100 },
    uRound: { value: 2 }, uWobble: { value: 0 }, uPhase: { value: 0 },
    uMag: { value: 1.6 }, uIor: { value: 1.2 }, uThickness: { value: 1.2 },
    uCA: { value: 0.02 }, uFov: { value: 0.13 }, uSamples: { value: 6 },
    uTemporal: { value: 1 }, uTint: { value: new THREE.Vector3(1, 1, 1) },
    uEnvAmt: { value: 0.5 }, uFade: { value: 0 },
  };
  const SNAPSHOT_SCALE = 2;   // the snapshot is rasterised 2x: under 4x magnification the words stay crisp
const shapeKind = () => (k.shape === "rounded-square" ? 4.2 : k.shape === "blob" ? 2.3 : 2);

  let snapCanvas = null, snapTex = null, snapScroll = 0, snapReg = [0, 0, 1, 1];
  let liveCanvas = null, liveTex = null, liveEl = null, liveScroll = 0, liveReg = [0, 0, 1, 1];

  const scene = new THREE.Scene();
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.RawShaderMaterial({
    vertexShader: VERT, fragmentShader: FRAG, uniforms, transparent: true,
    depthTest: false, depthWrite: false, blending: THREE.NormalBlending, premultipliedAlpha: true,
  }));
  quad.frustumCulled = false; quad.renderOrder = 0; scene.add(quad);
  const shellMat = new THREE.MeshPhysicalMaterial({
    color: 0x000000, metalness: 0, roughness: 0.14, reflectivity: 1, ior: k.ior,
    clearcoat: 1, clearcoatRoughness: 0.08, specularColor: new THREE.Color(k["glass-tint"]),
    envMapIntensity: 3.4, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending,
    depthTest: false, depthWrite: false,
  });
  let shellGeo = null, shell = null;
  if (shellMat) {
    shell = new THREE.Mesh(new THREE.BufferGeometry(), shellMat);
    shell.renderOrder = 1; shell.frustumCulled = false; scene.add(shell);
  }
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -1000, 1000);

  function rebuildShell() {
    if (!shell) return;
    if (shellGeo) shellGeo.dispose();
    shellGeo = shellGeometry(k.shape, Math.max(6, k["lens-radius"]));
    shell.geometry = shellGeo;
    shellMat.envMap = envTex;
    shellMat.visible = !!envTex;
    shell.visible = !!envTex && k.environment !== "none";
  }

  // ---------- snapshots ------------------------------------------------------------
  async function takeSnapshot() {
    const g = await grab(k["snapshot-scope"], { scale: SNAPSHOT_SCALE });
    if (!g) return;
    snapCanvas = g.canvas;
    state.snapshot = g.mode;
    const scope = String(k["snapshot-scope"] || "page").trim() || "page";
    if (scope === "page" || !document.querySelector(scope)) {
      snapReg = [0, 0, window.innerWidth, window.innerHeight];
    } else {
      const el = document.querySelector(scope);
      const r = el ? el.getBoundingClientRect() : { left: 0, top: 0, width: window.innerWidth, height: window.innerHeight };
      snapReg = [r.left, r.top, r.width || 1, r.height || 1];
    }
    snapScroll = window.scrollY;
    state.snapCanvas = snapCanvas;
    state.snapreg = snapReg.slice(); state.snapsize = [snapCanvas.width, snapCanvas.height]; state.snapscroll = snapScroll;
    // a fresh texture per snapshot: three allocates immutable storage, so a new canvas (often a new size)
    // cannot be poured into the old one ("glTexStorage2D: Texture is immutable")
    snapTex?.dispose();
    snapTex = new THREE.CanvasTexture(snapCanvas);
    snapTex.minFilter = THREE.LinearFilter; snapTex.magFilter = THREE.LinearFilter;
    snapTex.wrapS = snapTex.wrapT = THREE.ClampToEdgeWrapping;
    uniforms.uSnap.value = snapTex;
    uniforms.uSnapReg.value.set(snapReg[0], snapReg[1], snapReg[2], snapReg[3]);
  }

  async function takeLive() {
    const sel = String(k["redraw-on-top"] || "").trim();
    liveEl = (!sel || sel === "none") ? null : (document.querySelector(sel) || null);
    let rest = "";
    if (liveEl) { rest = liveEl.style.transform; liveEl.style.transform = "none"; }
    if (!liveEl) { liveTex = null; liveCanvas = null; uniforms.uLive.value = null;
      uniforms.uHasLive.value = 0; state.live = "-"; return; }
    const g = await grab(sel, { alpha: true, rasterise: false, scale: 1 });
    const r = liveEl.getBoundingClientRect();
    liveEl.style.transform = rest;
    if (!g) return;
    liveCanvas = g.canvas;
    liveReg = [r.left, r.top, r.width || 1, r.height || 1];
    liveScroll = window.scrollY;
    liveTex?.dispose();
    liveTex = new THREE.CanvasTexture(liveCanvas);
    liveTex.minFilter = THREE.LinearFilter; liveTex.magFilter = THREE.LinearFilter;
    liveTex.wrapS = liveTex.wrapT = THREE.ClampToEdgeWrapping;
    uniforms.uLive.value = liveTex;
    uniforms.uHasLive.value = 1;
    uniforms.uLiveReg.value.set(liveReg[0], liveReg[1], liveReg[2], liveReg[3]);
    state.liveCanvas = liveCanvas;
    state.liverreg = liveReg.slice(); state.livesize = [liveCanvas.width, liveCanvas.height];
    state.live = (liveEl.className || "layer") + " - " + g.mode;
  }

  let busy = false, wantSnapshot = false, snapAt = 0;
  function scheduleRefresh(delay = 260) { snapAt = performance.now() + delay; }
  async function refresh() {
    if (busy) { scheduleRefresh(260); return; }
    busy = true;
    await takeSnapshot();
    await takeLive();
    busy = false;
  }

  // ---------- the hint pill: which keys resize the loupe (the studied page's glass pill) ----
  let pill = stage.querySelector("." + HINT_PILL_CLASS);
  const keys = () => {
    const parts = String(k["resize-keys"] || "").split("/").map(s => s.trim()).filter(Boolean);
    return { grow: parts[0] || "+", shrink: parts[1] || "-" };
  };
  function buildPill() {
    pill = document.createElement("div");
    pill.className = HINT_PILL_CLASS;
    pill.setAttribute("aria-hidden", "true");
    pill.innerHTML = '<kbd class="k1"></kbd><kbd class="k2"></kbd><span class="val"></span>';
    stage.appendChild(pill);
  }
  function syncPill() {
    if (!pill) return;
    const { grow, shrink } = keys();
    pill.style.display = k["show-hint-pill"] ? "" : "none";
    pill.querySelector(".k1").textContent = grow;
    pill.querySelector(".k2").textContent = shrink;
    pill.querySelector(".val").textContent =
      Math.round(k["lens-radius"]) + "px" + (coarse ? " tap" : "");
    if (coarse) {
      pill.classList.add("coarse");
      pill.querySelector(".k1").onclick = () => { k["lens-radius"] = clamp(k["lens-radius"] + 18, 30, 400); };
      pill.querySelector(".k2").onclick = () => { k["lens-radius"] = clamp(k["lens-radius"] - 18, 30, 400); };
    }
  }
  if (k["show-hint-pill"]) buildPill();
  syncPill();

  // ---------- pointer, taps and the resize keys ---------------------------------------
  const RANGE = [30, 400];
  let tx = window.innerWidth * 0.5, ty = window.innerHeight * 0.52;
  let cx = tx, cy = ty, pulse = 0;
  const onMove = (e) => { if (reduced) return; tx = e.clientX; ty = e.clientY; };
  const onDown = (e) => {
    if (e.target && e.target.classList && e.target.classList.contains(HINT_PILL_CLASS)) return;
    tx = e.clientX; ty = e.clientY; pulse = 1;
  };
  const onKey = (e) => {
    const { grow, shrink } = keys();
    const key = e.key === "=" ? "+" : e.key === "_" ? "-" : e.key;
    if (key === grow || key === "+") k["lens-radius"] = clamp(k["lens-radius"] + 14, ...RANGE);
    else if (key === shrink || key === "-") k["lens-radius"] = clamp(k["lens-radius"] - 14, ...RANGE);
    else return;
    pulse = 1; syncPill();
    onRadiusChange?.(k["lens-radius"]);
  };
  let onRadiusChange = null;
  const onScroll = () => { if (!reduced) scheduleRefresh(300); };
  const onResize = () => { sizeStage(); scheduleRefresh(400); };
  window.addEventListener("pointermove", onMove);
  window.addEventListener("pointerdown", onDown);
  window.addEventListener("keydown", onKey);
  window.addEventListener("scroll", onScroll);
  window.addEventListener("resize", onResize);

  // ---------- sizing -------------------------------------------------------------------
  function sizeStage() {
    const w = window.innerWidth, h = window.innerHeight;
    const d = Math.min(window.devicePixelRatio || 1, 2);
    renderer.setPixelRatio(d);
    renderer.setSize(w, h, false);
    uniforms.uRes.value.set(renderer.domElement.width, renderer.domElement.height);
    uniforms.uPixel.value = d;
    camera.left = -1; camera.right = w + 1; camera.top = h + 1; camera.bottom = -1;
    camera.updateProjectionMatrix();
  }

  // ---------- the frame loop -----------------------------------------------------------
  const t0 = performance.now();
  let prev = t0, appear = reduced ? 1 : 0, frames = 0, samplesEff = Math.max(1, Math.round(k.samples));
  let raf = 0;
  function frame() {
    raf = requestAnimationFrame(frame);
    const now = performance.now();
    const dt = Math.min(0.05, (now - prev) / 1000);
    prev = now;
    if (!reduced) {
      appear = easeOut((now - t0) / 900);
      pulse *= Math.exp(-dt / 0.32);
    } else appear = 1;
    if (snapAt && now > snapAt) { snapAt = 0; refresh(); }
    const lag = reduced ? 0 : Math.max(0, k["follow-lag"]);
    const a = lag <= 0.0005 ? 1 : 1 - Math.exp(-dt / lag);
    cx += (tx - cx) * a; cy += (ty - cy) * a;
    const R = Math.max(4, k["lens-radius"]) * appear * (1 + 0.05 * pulse);
    uniforms.uCenter.value.set(cx, window.innerHeight - cy);
    uniforms.uRadius.value = R;
    uniforms.uRound.value = shapeKind();
    uniforms.uWobble.value = k.shape === "blob" ? 0.10 : 0;
    uniforms.uPhase.value = reduced ? 0 : (now - t0) / 1000 * 0.55;
    uniforms.uMag.value = Math.max(1.02, k.magnification);
    uniforms.uIor.value = clamp(k.ior, 1, 1.9);
    uniforms.uThickness.value = clamp(k.thickness, 0.1, 4);
    uniforms.uCA.value = clamp(k["chromatic-aberration"], 0, 0.12);
    uniforms.uFov.value = Math.tan((clamp(k["camera-fov"], 5, 60) * Math.PI) / 360);
    uniforms.uSamples.value = samplesEff;
    uniforms.uTemporal.value = reduced || !k["temporal-distortion"] ? 0 : 1;
    uniforms.uSnapShift.value = window.scrollY - snapScroll;
    uniforms.uLiveShift.value = window.scrollY - liveScroll;
    if (liveEl) {
      const t = getComputedStyle(liveEl).transform;
      const m = t && t !== "none" ? t.match(/matrix3?d?\(([^)]+)\)/) : null;
      if (m) {
        const v = m[1].split(",").map(parseFloat);
        uniforms.uLiveDelta.value.set(v.length > 12 ? v[12] : v[4], v.length > 13 ? v[13] : v[5]);
      }
    }
    uniforms.uEnvAmt.value = 0.28 + (k.environment === "none" ? 0 : 0.34);
    uniforms.uFade.value = Math.max(0, Math.min(1, appear));
    uniforms.uTint.value.set(...RGB(k["glass-tint"]));
    // the shell rides with the lens
    if (shell && envTex) {
      shell.position.set(cx, window.innerHeight - cy, -6);
      const s = R / Math.max(6, k["lens-radius"]);
      shell.scale.set(s, s, 1);
      shellMat.opacity = 0.55 + 0.25 * pulse;
    }
    renderer.render(scene, camera);
    // adaptive refraction: hold the frame budget, whatever the loupe is doing
    const ms = performance.now() - now;
    if (++frames % 12 === 0) {
      if (ms > 24 && samplesEff > 1) samplesEff--;
      else if (ms < 11 && samplesEff < Math.max(1, Math.round(k.samples))) samplesEff++;
    }
    state.samples = samplesEff;
    state.radius = R;
    state.x = cx; state.y = cy;
  }

  // ---------- no WebGL: a clipped, scaled copy of the snapshot behind a CSS circle ----
  if (!renderer) {
    state.snapshot = "no webgl";
    const lens = document.createElement("div");
    lens.className = CANVAS_CLASS + " flat";
    stage.appendChild(lens);
    let raf2 = 0;
    (async () => {
      const g = await grab(k["snapshot-scope"], { scale: 1 });
      lens.style.backgroundImage = `url(${g.canvas.toDataURL("image/png")})`;
      lens.style.backgroundSize = `${window.innerWidth}px ${window.innerHeight}px`;
      const tick = () => {
        raf2 = requestAnimationFrame(tick);
        const R = Math.max(4, k["lens-radius"]) * (reduced ? 1 : easeOut((performance.now() - t0) / 900));
        const a = reduced || k["follow-lag"] <= 0.0005 ? 1 : 1 - Math.exp(-(1 / 60) / k["follow-lag"]);
        cx += (tx - cx) * a; cy += (ty - cy) * a;
        lens.style.width = lens.style.height = (R * 2) + "px";
        lens.style.transform = `translate(${cx - R}px, ${cy - R}px) scale(${Math.max(1, k.magnification)})`;
        lens.style.backgroundPosition = `${-cx}px ${-cy}px`;
      };
      tick();
    })();
    return { update(next) { Object.assign(k, next); }, destroy() {
      window.removeEventListener("pointermove", onMove); window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("keydown", onKey); window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onResize);
      canvas.remove(); pill?.remove(); lens.remove();
    }, state };
  }

  sizeStage();
  await refresh();
  buildEnv(k.environment);
  rebuildShell();
  if (k["temporal-distortion"] && k.shape === "blob") { /* the blob breathes with uPhase */ }
  frame();
  state.env = state.env || "none";

  // ---------- live update, no remount -----------------------------------------------
  return {
    update(next) {
      const before = { ...k };
      Object.assign(k, next);
      if (k["snapshot-scope"] !== before["snapshot-scope"]) scheduleRefresh(120);
      if (k["redraw-on-top"] !== before["redraw-on-top"]) { liveEl = null; takeLive(); }
      if (k.environment !== before.environment) { buildEnv(k.environment).then(() => rebuildShell()); }
      if (k.shape !== before.shape) rebuildShell();
      if (k["glass-tint"] !== before["glass-tint"]) {
        shellMat.specularColor.set(k["glass-tint"]);
      }
      if (k["show-hint-pill"] !== before["show-hint-pill"] || k["resize-keys"] !== before["resize-keys"]) syncPill();
      if (k.thickness !== before.thickness || k.shape !== before.shape) rebuildShell();
      if (k.samples !== before.samples) samplesEff = Math.max(1, Math.round(k.samples));
      if (k.ior !== before.ior) shellMat.ior = clamp(k.ior, 1.01, 1.9);
    },
    onRadius(fn) { onRadiusChange = fn; },
    state,
    destroy() {
      cancelAnimationFrame(raf);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onResize);
      quad.material.dispose(); quad.geometry.dispose();
      shellGeo?.dispose(); shellMat.dispose();
      snapTex?.dispose(); liveTex?.dispose(); pmrem?.dispose(); envTex?.dispose?.();
      renderer.dispose(); renderer.forceContextLoss();     // a mode toggle must not leak WebGL contexts
      canvas.remove(); pill?.remove();
    },
  };
}

function RGB(c) {
  const s = String(c || "#ffffff").trim();
  const m = s.match(/^#?([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (!m) return [1, 1, 1];
  let h = m[1];
  if (h.length === 3) h = h.split("").map(x => x + x).join("");
  return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16) / 255);
}
