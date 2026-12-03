// library/features/dot-dome-ground/feature.js
//
// A printed ground that bulges: a grid of fine dots, bent as if it were pasted on the inside of a dome, over a paper
// tone with soft washes of colour that drift in from the sides. It is drawn inside the 3D scene, behind everything, so
// glass in front of it bends the dots too. The dots swell a little round the pointer.
// Builds in scene-timeline-scroll-rig's world (pass rig), or on its own canvas when there is no rig. Shader ours.
import { CDN, reducedMotion } from "../../demo-kit/kit.js";

export const defaults = {
  "rig": null,
  "paper": "#dcd8e3", "paper-light": "#e4e1ea",
  "wash-a": "#c3d0e6", "wash-b": "#ccc9ee", "wash": 0.9, "wash-size": 0.62, "drift": 0.5,
  "dot-colour": "#ffffff", "dot-opacity": 0.4, "dot-size": 0.42, "dot-gap": 8,   // gap in css px, size as a share of it
  "curve": 0.22, "dome-y": 0.5, "fade": 0.35,       // curve: how far the grid bulges. fade: dots thin out by the centre
  "react": 0.25, "react-size": 190,
};
const FRAG = /* glsl */`
precision highp float;
uniform vec2 uRes, uPtr; uniform float uT, uPx, uWash, uWs, uOp, uSize, uGap, uCurve, uDy, uFade, uReact, uRs; uniform vec3 uP, uPl, uA, uB, uDot; varying vec2 vU;
float blob(vec2 p, vec2 c, vec2 s){ vec2 d = (p - c) / s; return exp(-dot(d, d)); }
void main(){
  vec2 px = vU * uRes, asp = vec2(uRes.x / uRes.y, 1.), p = (vU - .5) * asp;
  vec3 c = mix(uP, uPl, blob(p, vec2(0., .12), vec2(.75, .5)));
  float t = uT * .12; vec2 w = vec2(.5, .62) * uWs;
  c = mix(c, uA, uWash * .75 * blob(p, vec2(-asp.x * .5 + sin(t) * .06, .1 + cos(t * .8) * .06), w * vec2(.9, 1.1)));
  c = mix(c, uA, uWash * .75 * blob(p, vec2(asp.x * .47 + sin(t + 2.) * .06, -.14 + cos(t) * .06), w * vec2(.75, 1.)));
  c = mix(c, uB, uWash * .3 * blob(p, vec2(asp.x * .2 + cos(t) * .1, .42), w * vec2(.8, .5)));
  c = mix(c, uB, uWash * .25 * blob(p, vec2(-asp.x * .25, -.45 + sin(t) * .04), w * vec2(.9, .4)));
  vec2 q = vU - vec2(.5, uDy); float r2 = dot(q * asp, q * asp);
  vec2 cell = (q * uRes) * (1. - uCurve * (1. - r2 * 1.1)) / (uGap * uPx);
  float m = 0.; if (uReact > 0.) { float d = length(px - uPtr) / (uRs * uPx); m = exp(-d * d) * uReact; }
  vec2 f = fract(cell) - .5; float rad = uSize * .5 * (1. + m), aa = 1. / (uGap * uPx) * 1.2;
  float dot_ = smoothstep(rad + aa, rad - aa, length(f));
  c = mix(c, uDot, dot_ * uOp * mix(1., smoothstep(0., .6, length(p)), uFade) * (1. + m * .6));
  gl_FragColor = vec4(c, 1.);
  #include <colorspace_fragment>
}`;
const VERT = "varying vec2 vU; void main(){ vU = uv; gl_Position = vec4(position.xy, .9999, 1.); }";

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs }, T = k.rig?.T || await import(CDN.three);
  const U = { uRes: { value: new T.Vector2(1, 1) }, uPtr: { value: new T.Vector2(-1e4, -1e4) }, uT: { value: 0 }, uPx: { value: 1 } };
  for (const n of ["uWash", "uWs", "uOp", "uSize", "uGap", "uCurve", "uDy", "uFade", "uReact", "uRs"]) U[n] = { value: 0 };
  for (const n of ["uP", "uPl", "uA", "uB", "uDot"]) U[n] = { value: new T.Color() };
  const mat = new T.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: U, depthTest: false, depthWrite: false, toneMapped: false });
  const mesh = new T.Mesh(new T.PlaneGeometry(2, 2), mat); mesh.frustumCulled = false; mesh.renderOrder = -100;
  const set = () => { U.uP.value.set(k.paper); U.uPl.value.set(k["paper-light"]); U.uA.value.set(k["wash-a"]); U.uB.value.set(k["wash-b"]); U.uDot.value.set(k["dot-colour"]); U.uWash.value = k.wash; U.uWs.value = k["wash-size"]; U.uOp.value = k["dot-opacity"]; U.uSize.value = k["dot-size"]; U.uGap.value = Math.max(3, k["dot-gap"]); U.uCurve.value = k.curve; U.uDy.value = k["dome-y"]; U.uFade.value = k.fade; U.uReact.value = reducedMotion ? 0 : k.react; U.uRs.value = k["react-size"]; };
  const ac = new AbortController(), P = { x: -1e4, y: -1e4 }, off = [];
  const follow = (dt, w, h, px) => { U.uRes.value.set(w * px, h * px); U.uPx.value = px; U.uT.value += reducedMotion ? 0 : dt * k.drift; const e = 1 - Math.exp(-dt * 8), u = U.uPtr.value; if (u.x < -5e3) u.set(P.x * px, (h - P.y) * px); else { u.x += (P.x * px - u.x) * e; u.y += ((h - P.y) * px - u.y) * e; } };
  if (k.rig?.ok) {
    const g = k.rig; g.scene.add(mesh);
    addEventListener("pointermove", (e) => { const r = g.box.getBoundingClientRect(); P.x = e.clientX - r.left; P.y = e.clientY - r.top; }, { signal: ac.signal, passive: true });
    off.push(g.onFrame((dt) => { const [w, h] = g.size; follow(dt, w, h, g.renderer.getPixelRatio()); }), () => g.scene.remove(mesh));
  } else {
    const host = root && root.nodeType === 1 ? root : document.body, cv = document.createElement("canvas"); cv.setAttribute("aria-hidden", "true"); cv.style.cssText = `position:${host === document.body ? "fixed" : "absolute"};inset:0;width:100%;height:100%;display:block;z-index:${host === document.body ? -1 : 0};pointer-events:none`;
    host.style.background = k.paper; if (host !== document.body && getComputedStyle(host).position === "static") host.style.position = "relative"; host.prepend(cv);
    let R; try { R = new T.WebGLRenderer({ canvas: cv }); } catch { return { ok: false, update(n) { Object.assign(k, n); host.style.background = k.paper; }, destroy() { cv.remove(); } }; }
    const sc = new T.Scene(), cam = new T.Camera(); sc.add(mesh); let raf = 0, last = 0, seen = true;
    const size = () => { R.setPixelRatio(Math.min(2, devicePixelRatio || 1)); R.setSize(cv.clientWidth || 1, cv.clientHeight || 1, false); if (reducedMotion) frame(0); };
    const frame = (n) => { raf = 0; const dt = Math.min(.05, (n - last) / 1000 || 0); last = n; follow(dt, cv.clientWidth, cv.clientHeight, R.getPixelRatio()); R.render(sc, cam); if (seen && !reducedMotion && !document.hidden) raf = requestAnimationFrame(frame); };
    addEventListener("pointermove", (e) => { const r = cv.getBoundingClientRect(); P.x = e.clientX - r.left; P.y = e.clientY - r.top; }, { signal: ac.signal, passive: true });
    document.addEventListener("visibilitychange", () => { if (!document.hidden && !raf) raf = requestAnimationFrame(frame); }, { signal: ac.signal });
    const io = new IntersectionObserver((e) => { seen = e[0].isIntersecting; if (seen && !raf) raf = requestAnimationFrame(frame); }), ro = new ResizeObserver(size); io.observe(cv); ro.observe(cv); set(); size();
    off.push(() => { cancelAnimationFrame(raf); io.disconnect(); ro.disconnect(); R.dispose(); R.forceContextLoss(); cv.remove(); });
  }
  set();
  return { ok: true, mesh, update(n) { Object.assign(k, n); set(); if (reducedMotion) k.rig?.onFrame(() => {})?.(); }, destroy() { ac.abort(); off.forEach((f) => f()); mesh.geometry.dispose(); mat.dispose(); } };
}
