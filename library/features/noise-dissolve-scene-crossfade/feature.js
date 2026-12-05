// library/features/noise-dissolve-scene-crossfade/feature.js
//
// Two scenes dissolve into each other through a threshold that wanders: a tileable noise field decides which pixels
// of the outgoing scene let go first, a "mud" normal-style texture pushes the boundary around so it crawls, the
// moving edge carries a thin lit rim, and an optional flat colour wipes across the same boundary. One 0-1 progress
// number (the page writes it from scroll) drives everything, so scrolling back runs the dissolve backwards exactly.
//
// Our own WebGL2 build of the maths described in library/sources/sites/shopifyeditions.yaml. The value-noise / fbm
// helpers are adapted from codrops/Seam Transitions (MIT, (c) Codrops), js/gl/glsl.js; the texture tiles are
// generated here at load (no image files), and no code or assets of the studied site are used.
import { reducedMotion, coarsePointer } from "../../demo-kit/kit.js";

export const defaults = {
  "scenes": [],                        // [{src | color, bloom?}] chapter pictures, in order (data, not page content)
  "wipe-shape": "circle",              // circle | diagonal | vertical | horizontal
  "focus": "",                         // "x,y" in 0..1 (screen), empty = centre
  "focus-mouse-mix": 0.1,
  "noise-texture": "",                 // image url; empty builds a tileable noise tile
  "noise-scale": 3,
  "mud-texture": "",                   // image url; empty builds a mud tile
  "mud-strength": 0.35,
  "edge-width": 0.06,
  "glow-colour": "#ffffff", "glow-strength": 0.5,
  "hero-zoom": 0.1,
  "overlay-colour": "", "overlay-opacity": 1,
  "progress-source": "api",            // the page calls api.setProgress(p), p in 0..scenes-1 (or 0..1 for two scenes)
  "bloom-link": true,
  "direction": "outgoing-to-incoming", // outgoing-to-incoming | incoming-to-outgoing | alternating
};

const VS = `#version 300 es
in vec2 aPos; out vec2 vUv;
void main(){ vUv = aPos * .5 + .5; gl_Position = vec4(aPos, 0., 1.); }`;

const FS = `#version 300 es
precision highp float;
in vec2 vUv; out vec4 outColor;
uniform sampler2D uA, uB, uNoise, uMud;
uniform vec2 uView; uniform vec2 uImgA, uImgB;       // canvas px, image px
uniform float uProgress, uTime, uInv;                 // 0..1, seconds, 1 = the incoming scene owns the threshold
uniform int uShape;
uniform vec2 uFocus;
uniform float uNoiseScale, uMudStrength, uEdge, uGlow, uZoom, uOverlayA, uBloomA, uBloomB, uPlain;
uniform vec3 uGlowCol, uOverlayCol, uColA, uColB; uniform vec3 uFlatA, uFlatB;

// value noise helpers: adapted from codrops/Seam Transitions (MIT), only used for the fine grain of the rim
float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p), u = f*f*(3.-2.*f);
  return mix(mix(hash(i), hash(i+vec2(1,0)), u.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), u.x), u.y); }

vec2 cover(vec2 uv, vec2 img, float s){            // object-fit: cover, then a zoom about the centre
  vec2 r = vec2(uView.x / uView.y, 1.) / vec2(img.x / img.y, 1.);
  float k = max(r.x, r.y); vec2 sc = r / k;         // portion of the image that is visible
  vec2 c = (uv - .5) * sc / s + .5; return c;
}
vec3 scene(sampler2D t, vec2 img, vec2 uv, float s, float isFlat, vec3 col){
  if (isFlat > .5) return col;
  return texture(t, cover(uv, img, s)).rgb;
}
void main(){
  vec2 uv = vUv; float aspect = uView.x / uView.y;
  float zA = 1. + uZoom * uProgress, zB = 1. - uZoom * (1. - uProgress);
  vec3 a = scene(uA, uImgA, uv, zA, uFlatA.x, uColA);
  vec3 b = scene(uB, uImgB, uv, zB, uFlatB.x, uColB);

  // wipe geometry in aspect-corrected coordinates, 0..1 from where the wipe starts
  vec2 p = (uv - uFocus) * vec2(aspect, 1.);
  float d;
  if (uShape == 0) { float R = length(max(abs(uFocus - vec2(0.)), abs(uFocus - vec2(1.))) * vec2(aspect, 1.)); d = length(p) / R; }
  else if (uShape == 1) d = clamp((uv.x * aspect * .5 + (1. - uv.y)) / (aspect * .5 + 1.), 0., 1.);
  else if (uShape == 2) d = 1. - uv.y;
  else d = uv.x;
  if (uInv > .5) d = 1. - d;

  // the ragged front and the crawling mud
  vec2 nuv = vec2(uv.x * aspect, uv.y) * uNoiseScale / 2.;
  float nz = texture(uNoise, nuv).r;
  vec2 mud = texture(uMud, nuv * .8 + vec2(uTime * .012, uTime * .008)).rg - .5;
  float n = d + (nz - .5) * .5 + (mud.x + mud.y) * uMudStrength * .6;

  float margin = .32 + uEdge + uMudStrength * .4;
  float m = mix(-margin, 1. + margin, uProgress);
  float s = (m - n) / max(uEdge, .005);                 // > 0 where the incoming scene already owns the pixel
  float aa = fwidth(s);
  float mask = smoothstep(-1. - aa, 1. + aa, s);

  vec3 col = mix(a, b, mask);
  // the lit rim, weighted by the outgoing pixel's luminance
  float rim = pow(max(0., 1. - abs(clamp(s, -1., 1.))), 2.);
  float lum = dot(a, vec3(.299, .587, .114));
  col += uGlowCol * rim * uGlow * (.35 + .9 * lum) * (1. + .35 * vnoise(uv * 400.));
  // a flat colour wiped across the same boundary
  float band = exp(-pow(s * uEdge / .1, 2.)) + smoothstep(0., 2.5, s) * 0.;
  col = mix(col, uOverlayCol, clamp(band, 0., 1.) * uOverlayA);
  // bloom follows the scene: a highlight lift whose strength is blended per scene
  float bl = mix(uBloomA, uBloomB, mask);
  float hl = max(0., dot(col, vec3(.299, .587, .114)) - .62);
  col += col * hl * bl * 1.4;
  if (uPlain > .5) col = mix(a, b, smoothstep(0., 1., uProgress));
  outColor = vec4(col, 1.);
}`;

const hex = (h) => { const m = /^#?([0-9a-f]{6})$/i.exec(h || ""); const n = m ? parseInt(m[1], 16) : 0; return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; };
const smooth = (t) => t * t * (3 - 2 * t);

function tile(size, seed, channels) {            // a tileable value-noise tile on a 2D canvas (fbm, wraps at the edges)
  const c = document.createElement("canvas"); c.width = c.height = size;
  const g = c.getContext("2d"), img = g.createImageData(size, size);
  const field = (sd) => {
    const out = new Float32Array(size * size);
    for (let oct = 0, amp = 1, tot = 0; oct < 5; oct++, amp *= .5) {
      const cells = 4 << oct, lat = new Float32Array(cells * cells);
      let s = (seed * 7919 + sd * 104729 + oct * 1301) >>> 0;
      for (let i = 0; i < lat.length; i++) { s = (s * 1664525 + 1013904223) >>> 0; lat[i] = s / 4294967296; }
      tot += amp;
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
        const fx = x / size * cells, fy = y / size * cells, ix = Math.floor(fx), iy = Math.floor(fy);
        const ux = smooth(fx - ix), uy = smooth(fy - iy), i0 = ix % cells, i1 = (ix + 1) % cells, j0 = iy % cells, j1 = (iy + 1) % cells;
        const v = (lat[j0 * cells + i0] * (1 - ux) + lat[j0 * cells + i1] * ux) * (1 - uy) + (lat[j1 * cells + i0] * (1 - ux) + lat[j1 * cells + i1] * ux) * uy;
        out[y * size + x] += v * amp;
      }
      if (oct === 4) for (let i = 0; i < out.length; i++) out[i] /= tot;
    }
    return out;
  };
  const f = [field(1), channels > 1 ? field(2) : null];
  for (let i = 0; i < size * size; i++) {
    const a = f[0][i], b = f[1] ? f[1][i] : a;
    // stretch contrast so the front is properly ragged
    const q = (v) => Math.max(0, Math.min(1, (v - .5) * 1.9 + .5)) * 255;
    img.data[i * 4] = q(a); img.data[i * 4 + 1] = q(b); img.data[i * 4 + 2] = 255; img.data[i * 4 + 3] = 255;
  }
  g.putImageData(img, 0, 0); return c;
}
function loadImg(src) {
  return new Promise((res) => { const im = new Image(); im.crossOrigin = "anonymous"; im.onload = () => res(im); im.onerror = () => res(null); im.src = src; });
}

export async function mount(root, knobs = {}) {
  let k = { ...defaults, ...knobs };
  const host = root && root.nodeType === 1 ? root : document.body;
  const canvas = document.createElement("canvas");
  canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;display:block";
  canvas.setAttribute("aria-hidden", "true");
  host.appendChild(canvas);
  const gl = canvas.getContext("webgl2", { antialias: false, alpha: false, powerPreference: "high-performance" });
  const api = { ok: !!gl, canvas, progress: 0, fallback: !gl };
  if (!gl) { canvas.remove(); host.dataset.noWebgl = "true"; api.update = () => api; api.destroy = () => {}; api.setProgress = () => api; return api; }

  const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
  const prog = gl.createProgram();
  gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS));
  gl.linkProgram(prog); if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
  gl.useProgram(prog);
  const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, "aPos"); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const U = new Proxy({}, { get: (o, n) => (o[n] ??= gl.getUniformLocation(prog, n)) });

  function tex(src, repeat = false, flip = true) {
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, flip);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, repeat ? gl.LINEAR : gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    const w = repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, w); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, w);
    return t;
  }
  let noiseT, mudT;
  async function buildTiles() {
    const nIm = k["noise-texture"] ? await loadImg(k["noise-texture"]) : null, mIm = k["mud-texture"] ? await loadImg(k["mud-texture"]) : null;
    noiseT = tex(nIm || tile(256, 3, 1), true, false);
    mudT = tex(mIm || tile(256, 11, 2), true, false);
  }
  await buildTiles();

  // scenes
  let scenes = [];
  async function loadScenes() {
    const list = k["scenes"] || [];
    scenes = await Promise.all(list.map(async (s, i) => {
      if (s.color || !s.src) return { flat: true, col: hex(s.color || "#101010"), tex: null, w: 1, h: 1, bloom: s.bloom ?? .6 };
      const im = await loadImg(s.src);
      if (!im) return { flat: true, col: hex("#18181a"), tex: null, w: 1, h: 1, bloom: s.bloom ?? .6 };
      return { flat: false, col: [0, 0, 0], tex: tex(im), w: im.naturalWidth, h: im.naturalHeight, bloom: s.bloom ?? .6 };
    }));
    // a blank 1x1 stands in where a scene is a flat colour
    const blank = tex((() => { const c = document.createElement("canvas"); c.width = c.height = 1; return c; })());
    scenes.forEach((s) => { s.tex ??= blank; });
    dirty = true;
  }

  let target = 0, shown = 0, dirty = true, raf = 0, t0 = performance.now(), mx = .5, my = .5, fx = .5, fy = .5, W = 1, H = 1;
  function resize() {
    const dpr = Math.min(devicePixelRatio || 1, coarsePointer ? 1.25 : 1.75);
    W = Math.max(2, Math.round(host.clientWidth * dpr)); H = Math.max(2, Math.round(host.clientHeight * dpr));
    if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; gl.viewport(0, 0, W, H); dirty = true; }
  }
  const ro = new ResizeObserver(resize); ro.observe(host); resize();
  const onMove = (e) => { const r = host.getBoundingClientRect(); mx = (e.clientX - r.left) / r.width; my = (e.clientY - r.top) / r.height; dirty = true; };
  if (!coarsePointer) addEventListener("pointermove", onMove, { passive: true });

  const shapes = { circle: 0, diagonal: 1, vertical: 2, horizontal: 3 };
  function draw(now) {
    raf = requestAnimationFrame(draw);
    const lerp = reducedMotion ? 1 : .14;
    const dp = target - shown;
    if (Math.abs(dp) > 1e-4) { shown += dp * lerp; dirty = true; } else shown = target;
    const base = (k["focus"] || "").split(",").map(Number);
    const bx = isFinite(base[0]) && k["focus"] ? base[0] : .5, by = isFinite(base[1]) && k["focus"] ? base[1] : .5;
    const mix = coarsePointer ? 0 : k["focus-mouse-mix"];
    const tx = bx + (mx - bx) * mix, ty = by + ((1 - my) - by) * mix;
    fx += (tx - fx) * .08; fy += (ty - fy) * .08;
    if (Math.abs(tx - fx) > 1e-3 || Math.abs(ty - fy) > 1e-3) dirty = true;
    const crawling = !reducedMotion && k["mud-strength"] > 0 && shown > 0.001 && shown < scenes.length - 1 - 0.001;
    if (!dirty && !crawling) return;
    dirty = false;
    if (!scenes.length) return;
    const n = scenes.length, p = Math.min(Math.max(shown, 0), n - 1), i = Math.min(n - 2, Math.floor(p)), f = n < 2 ? 0 : p - i;
    const A = scenes[Math.max(0, i)], B = scenes[Math.min(n - 1, i + 1)];
    const inv = k["direction"] === "incoming-to-outgoing" || (k["direction"] === "alternating" && i % 2 === 1);
    gl.useProgram(prog);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, A.tex); gl.uniform1i(U.uA, 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, B.tex); gl.uniform1i(U.uB, 1);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, noiseT); gl.uniform1i(U.uNoise, 2);
    gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, mudT); gl.uniform1i(U.uMud, 3);
    gl.uniform2f(U.uView, W, H); gl.uniform2f(U.uImgA, A.w, A.h); gl.uniform2f(U.uImgB, B.w, B.h);
    const rp = reducedMotion ? 0 : f;
    gl.uniform1f(U.uProgress, f); gl.uniform1f(U.uTime, (performance.now() - t0) / 1000); gl.uniform1f(U.uInv, inv ? 1 : 0);
    gl.uniform1i(U.uShape, shapes[k["wipe-shape"]] ?? 0);
    gl.uniform2f(U.uFocus, fx, fy);
    gl.uniform1f(U.uPlain, reducedMotion ? 1 : 0);   // reduced motion: a plain opacity crossfade, no noise, no rim, no zoom
    gl.uniform1f(U.uNoiseScale, reducedMotion ? 0.0001 : k["noise-scale"]);
    gl.uniform1f(U.uMudStrength, reducedMotion ? 0 : k["mud-strength"]);
    gl.uniform1f(U.uEdge, k["edge-width"]);
    gl.uniform1f(U.uGlow, reducedMotion ? 0 : k["glow-strength"]);
    gl.uniform1f(U.uZoom, reducedMotion ? 0 : k["hero-zoom"]);
    gl.uniform3f(U.uGlowCol, ...hex(k["glow-colour"]));
    const oc = k["overlay-colour"];
    gl.uniform3f(U.uOverlayCol, ...hex(oc || "#000000")); gl.uniform1f(U.uOverlayA, oc && !reducedMotion ? k["overlay-opacity"] : 0);
    gl.uniform1f(U.uBloomA, k["bloom-link"] ? A.bloom : .6); gl.uniform1f(U.uBloomB, k["bloom-link"] ? B.bloom : .6);
    gl.uniform3f(U.uFlatA, A.flat ? 1 : 0, 0, 0); gl.uniform3f(U.uFlatB, B.flat ? 1 : 0, 0, 0);
    gl.uniform3f(U.uColA, ...A.col); gl.uniform3f(U.uColB, ...B.col);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    api.progress = shown;
  }
  await loadScenes();
  raf = requestAnimationFrame(draw);

  Object.assign(api, {
    setProgress(p, instant = false) { target = p; if (instant) shown = p; dirty = true; return api; },
    get scenes() { return scenes.length; },
    async update(next = {}) {
      const redo = ("scenes" in next && next.scenes !== k.scenes), tiles = ("noise-texture" in next || "mud-texture" in next);
      k = { ...k, ...next };
      if (tiles) await buildTiles();
      if (redo) await loadScenes();
      dirty = true; return api;
    },
    destroy() { cancelAnimationFrame(raf); ro.disconnect(); removeEventListener("pointermove", onMove); canvas.remove(); gl.getExtension("WEBGL_lose_context")?.loseContext(); },
  });
  return api;
}
