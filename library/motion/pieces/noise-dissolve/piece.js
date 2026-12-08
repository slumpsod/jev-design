// Noise dissolve: a scene change that neither cuts nor fades. A colour eats into the frame through soft noisy islands
// with a glowing edge until the frame is covered, then dissolves away the same way (through a different noise) to
// show the next scene. Returns `cover`, the moment the frame is fully covered: cut the scenes there.
// From the website library's noise-dissolve-scene-crossfade, as a cover, drawn by a small shader.
//   const w = await build(film, { colour: "var(--accent)" }, { at: a.end - 0.5 });   // then the next scene from w.cover
import { cssColour } from "../../core/motion.js";

export const defaults = {
  colour: "var(--accent)",      // what covers the frame
  edge: "#ffffff",              // the glow along the dissolving edge ("" for none)
  dur: 1.4,                     // s for the whole dissolve, in and out
  grain: 3.5,                   // the islands' size: 2 large and soft, 8 fine and busy
  soft: 0.08,                   // 0..0.3 how soft the edge is
  from: "none",                 // a direction the dissolve leans: none | left | right | up | down | center
  seed: 3,
};

const VERT = `attribute vec2 p; varying vec2 uv; void main(){ uv = p * .5 + .5; gl_Position = vec4(p, 0., 1.); }`;
const FRAG = `precision highp float; varying vec2 uv;
uniform float uIn, uOut, uGrain, uSoft, uSeed, uAspect; uniform vec3 uCol, uEdge; uniform float uHasEdge; uniform vec2 uDir; uniform float uCenter;
float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7)) + uSeed * 17.13) * 43758.5453); }
float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p){ float s = 0., a = .5; for (int i = 0; i < 5; i++) { s += a * n(p); p = p * 2.03 + 7.1; a *= .5; } return s; }
float field(vec2 q, float off){
  float v = fbm(q * uGrain + off);
  vec2 c = uv - .5; c.x *= uAspect;
  float lean = uCenter > .5 ? length(c) * 1.2 : dot(uv - .5, uDir) + .5;
  return clamp(mix(v, lean, length(uDir) + uCenter > 0. ? .55 : 0.), 0., 1.);
}
void main(){
  vec2 q = vec2(uv.x * uAspect, uv.y);
  float a;
  if (uOut <= 0.) { float f = field(q, 0.); a = smoothstep(f - uSoft, f, uIn * (1. + uSoft)); }
  else { float f = field(q, 31.7); a = 1. - smoothstep(f - uSoft, f, uOut * (1. + uSoft)); }
  float edge = uHasEdge * smoothstep(0., .5, a) * smoothstep(1., .5, a);
  gl_FragColor = vec4(mix(uCol, uEdge, edge * .9), max(a, edge));
}`;

function rgb(c) {
  const s = cssColour(c);
  if (s.startsWith("#")) { const x = s.length === 4 ? s.replace(/#(.)(.)(.)/, "#$1$1$2$2$3$3") : s; return [1, 3, 5].map(i => parseInt(x.slice(i, i + 2), 16) / 255); }
  const m = s.match(/[\d.]+/g) || [255, 255, 255];
  return m.slice(0, 3).map(v => +v / 255);
}

export async function build(film, knobs = {}, { at = film.tl.end, parent = film.stage } = {}) {
  const k = { ...defaults, ...knobs }, half = k.dur / 2;
  const cv = film.add(`<canvas class="noise-dissolve" width="${film.w}" height="${film.h}" style="position:absolute;inset:0;width:100%;height:100%;z-index:5;pointer-events:none"></canvas>`, parent);
  const gl = cv.getContext("webgl", { premultipliedAlpha: false, preserveDrawingBuffer: true, alpha: true });
  const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error("noise-dissolve: " + gl.getShaderInfoLog(s)); return s; };
  const pr = gl.createProgram();
  gl.attachShader(pr, sh(gl.VERTEX_SHADER, VERT)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FRAG)); gl.linkProgram(pr); gl.useProgram(pr);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(pr, "p"); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const U = n => gl.getUniformLocation(pr, n);
  const dir = { left: [-1, 0], right: [1, 0], up: [0, 1], down: [0, -1] }[k.from] || [0, 0];
  gl.uniform1f(U("uGrain"), k.grain); gl.uniform1f(U("uSoft"), k.soft); gl.uniform1f(U("uSeed"), k.seed); gl.uniform1f(U("uAspect"), film.w / film.h);
  gl.uniform3fv(U("uCol"), rgb(k.colour)); gl.uniform3fv(U("uEdge"), rgb(k.edge || "#ffffff")); gl.uniform1f(U("uHasEdge"), k.edge ? 1 : 0);
  gl.uniform2fv(U("uDir"), dir); gl.uniform1f(U("uCenter"), k.from === "center" ? 1 : 0);
  gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  const ease = u => u < 0.5 ? 2 * u * u : 1 - (-2 * u + 2) ** 2 / 2;
  const draw = (pin, pout) => {
    gl.viewport(0, 0, film.w, film.h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform1f(U("uIn"), pin); gl.uniform1f(U("uOut"), pout); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  };
  film.tl.fn((_, t) => {
    const lt = t - at;
    if (lt < 0 || lt > k.dur) { cv.style.visibility = "hidden"; return; }
    cv.style.visibility = "visible";
    if (lt < half) draw(ease(lt / half), 0); else draw(1, ease((lt - half) / half));
  }, { at: 0, dur: Infinity, grow: false });
  film.tl.fn(() => {}, { at, dur: k.dur });
  return { cover: at + half, end: at + k.dur, el: cv };
}
