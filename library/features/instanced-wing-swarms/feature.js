// library/features/instanced-wing-swarms/feature.js
//
// A swarm of winged shapes and a field of drifting motes around a staged subject: one InstancedMesh of a rest-pose wing
// (a flap that bends the vertices on uTime, per-instance phase / speed / size / hue in one random vec4), steered inside an
// invisible shell so it frames the subject instead of covering it, plus one THREE.Points system whose turbulence and twinkle
// come off a noise texture. Each system is a single draw call; count is a property of the mesh, not a rebuild.
// Ours after the study in library/sources/sites/shopifyeditions.yaml (study only: none of its code, textures or geometry).
// The wing texture is painted on a canvas at mount, so there is no asset. three.js (MIT) from the kit's pinned CDN.
// The module owns a transparent canvas; the page puts its subject into api.scene (api.THREE, api.camera, api.onFrame).
import { CDN, reducedMotion } from "../../demo-kit/kit.js";

export const defaults = {
  "creature-count": 24, "max-count": 64, "texture": null,
  "flap-speed": 1, "flap-amplitude": 1, "hue-shift": 0,
  "boundary-radius": 6, "home-shell": "ring", "wander-speed": 0.5,
  "mote-count": 300, "mote-size": 2, "turbulence": 0.4, "blink": 0.6,
  "per-scene-curve": null,                    // { enabled, count, scale, opacity } to start from; api.curve() moves it later
  "reduced-motion": "single-frame",
  // ours, not in the studied page: the palette the painted wing is built from, and the size of one wing
  "wing-colours": ["#ff3d8b", "#ffb15c", "#2a0a24"], "creature-scale": 0.55, "mote-colour": "#ffe3f0",
  "camera-distance": 16, "fov": 35, "keep-clear": 0.34,      // keep-clear: fraction of the shell radius the swarm stays out of
};

const VERT = /* glsl */`
attribute vec4 aRand;                // phase, speed multiplier, size (unused here: baked in the matrix), hue offset
uniform float uTime, uFlapSpeed, uAmp;
varying vec2 vUv; varying float vHue; varying float vShade;
void main(){
  vUv = uv; vHue = aRand.w;
  float beat = uTime * uFlapSpeed * 2.5 * 6.28318 * aRand.y + aRand.x * 6.28318;
  float glide = 0.45 + 0.55 * (0.5 + 0.5 * sin(uTime * 0.7 * aRand.y + aRand.x * 11.0));   // bursts of beating, then a glide
  float f = sin(beat) * uAmp * glide + (1.0 - glide) * 0.25 * uAmp;
  vec3 p = position;
  float a = abs(p.x);
  p.z += f * (a * 0.95 + a * a * 0.5) * 0.6;           // the tips lag and lift more than the root
  p.x *= 1.0 - 0.28 * (0.5 + 0.5 * f) * a;                            // the span shortens at the top of the beat
  p.y += -0.08 * f * a * a;
  vShade = 0.82 + 0.2 * f * a;
  gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(p, 1.0);
}`;
const FRAG = /* glsl */`
uniform sampler2D uMap; uniform float uHue, uOpacity;
varying vec2 vUv; varying float vHue; varying float vShade;
vec3 hueRot(vec3 c, float h){ const mat3 toY = mat3(.299,.596,.211,.587,-.274,-.523,.114,-.322,.312); const mat3 fromY = mat3(1.,1.,1.,.956,-.272,-1.107,.621,-.647,1.705);
  vec3 y = toY * c; float cs = cos(h), sn = sin(h); y.yz = mat2(cs,-sn,sn,cs) * y.yz; return fromY * y; }
void main(){
  vec2 uv = vec2(abs(vUv.x - 0.5) * 2.0, vUv.y);                      // one painted wing, mirrored across the body
  vec4 t = texture2D(uMap, uv);
  if (t.a < 0.04) discard;
  vec3 c = hueRot(t.rgb, (uHue + vHue * 0.2) * 6.28318);
  gl_FragColor = vec4(c * vShade, t.a * uOpacity);
  #include <colorspace_fragment>
}`;
const PV = /* glsl */`
attribute vec4 aSeed; uniform float uTime, uSize, uTurb, uBlink, uPx, uSpan; uniform sampler2D uNoise;
varying float vA;
void main(){
  vec3 p = position;
  float t = uTime * 0.12;
  vec2 n1 = texture2D(uNoise, fract(aSeed.xy + vec2(t * 0.6, t * 0.2))).rg - 0.5;
  vec2 n2 = texture2D(uNoise, fract(aSeed.zw + vec2(-t * 0.3, t * 0.5))).rg - 0.5;
  p.xy += (n1 * 2.0) * uTurb * 2.6 + vec2(0.0, sin(uTime * 0.2 + aSeed.x * 40.0) * 0.4);
  p.z  += n2.x * uTurb * 3.0;
  float tw = texture2D(uNoise, fract(aSeed.xz * 3.0 + vec2(uTime * 0.07, 0.0))).b;
  vA = mix(1.0, smoothstep(0.25, 0.9, tw), uBlink);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_PointSize = uSize * uPx * (0.6 + aSeed.y * 1.2) * (12.0 / -mv.z);
  gl_Position = projectionMatrix * mv;
}`;
const PF = /* glsl */`
uniform vec3 uColour; uniform float uOpacity; varying float vA;
void main(){ vec2 d = gl_PointCoord - 0.5; float r = length(d); if (r > 0.5) discard; float a = smoothstep(0.5, 0.0, r); gl_FragColor = vec4(uColour, a * a * vA * uOpacity * 0.9); }`;

function paintWing(c, colours) {                 // the right half of one wing pair: fore + hind, veins, a dark rim, pale spots
  const W = 512, H = 512; const cv = document.createElement("canvas"); cv.width = W; cv.height = H; const g = cv.getContext("2d");
  const [a, b, rim] = colours;
  const fore = new Path2D(); fore.moveTo(0, 268); fore.bezierCurveTo(10, 90, 260, 0, 506, 36); fore.bezierCurveTo(526, 150, 440, 250, 290, 296); fore.lineTo(0, 304); fore.closePath();
  const hind = new Path2D(); hind.moveTo(0, 292); hind.bezierCurveTo(220, 290, 440, 310, 450, 410); hind.bezierCurveTo(430, 510, 200, 512, 80, 440); hind.bezierCurveTo(10, 400, 0, 360, 0, 330); hind.closePath();
  for (const [p, y0] of [[fore, 40], [hind, 330]]) {
    const gr = g.createLinearGradient(0, 0, W, 0); gr.addColorStop(0, rim); gr.addColorStop(.1, a); gr.addColorStop(.7, b); gr.addColorStop(1, rim);
    g.fillStyle = gr; g.fill(p);
    g.save(); g.clip(p); g.strokeStyle = "rgba(20,0,16,.5)"; g.lineWidth = 3;
    for (let i = 0; i < 9; i++) { g.beginPath(); g.moveTo(0, 280); g.quadraticCurveTo(200, y0 + i * 14, 520, y0 - 10 + i * 46 * (y0 > 100 ? .5 : .25)); g.stroke(); }
    g.lineWidth = 16; g.strokeStyle = rim; g.stroke(p);                                    // a dark edge
    g.fillStyle = "rgba(255,246,236,.85)"; for (let i = 0; i < 6; i++) { g.beginPath(); g.arc(300 + i * 34, y0 + (y0 > 100 ? 100 : 40) + Math.sin(i) * 8, 8 - i * .6, 0, 7); g.fill(); }
    g.restore();
  }
  return cv;
}

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const host = root && root.nodeType === 1 ? root : document.body;
  const T = await import(CDN.three);
  const cv = document.createElement("canvas"); cv.className = "instanced-wing-swarms-canvas";
  cv.style.cssText = "position:absolute;inset:0;width:100%;height:100%;display:block;pointer-events:none";
  if (getComputedStyle(host).position === "static") host.style.position = "relative";
  let R;
  try { R = new T.WebGLRenderer({ canvas: cv, alpha: true, antialias: true, powerPreference: "high-performance" }); }
  catch { return { ok: false, update() {}, destroy() {}, curve() {}, onFrame() {} }; }       // no WebGL: the stills build has no swarm
  if (reducedMotion && k["reduced-motion"] === "drop") { R.dispose(); return { ok: true, dropped: true, update() {}, destroy() {}, curve() {}, onFrame() {} }; }
  host.prepend(cv); R.setClearColor(0x000000, 0); R.outputColorSpace = T.SRGBColorSpace;
  const scene = new T.Scene(), camera = new T.PerspectiveCamera(k.fov, 1, .1, 100); camera.position.set(0, 0, k["camera-distance"]);
  const group = new T.Group(); scene.add(group);

  // the state the chapter curve moves
  const S = { enabled: 1, count: 1, scale: 1, opacity: 1, ...(k["per-scene-curve"] || {}) }; if (typeof S.enabled === "boolean") S.enabled = +S.enabled;
  Object.defineProperty(S, "_h", { get() { return k["hue-shift"]; }, set(v) { k["hue-shift"] = v; }, enumerable: false, configurable: true });   // the curve's hue rides the hue-shift knob
  const uniforms = { uTime: { value: 0 }, uFlapSpeed: { value: k["flap-speed"] }, uAmp: { value: k["flap-amplitude"] }, uHue: { value: k["hue-shift"] }, uOpacity: { value: 1 }, uMap: { value: null } };
  const wingTex = k.texture ? new T.TextureLoader().load(Array.isArray(k.texture) ? k.texture[0] : k.texture) : new T.CanvasTexture(paintWing(null, k["wing-colours"]));
  wingTex.colorSpace = T.SRGBColorSpace; wingTex.anisotropy = 4; uniforms.uMap.value = wingTex;
  const wingGeo = new T.PlaneGeometry(2, 1.15, 18, 6);
  const wingMat = new T.ShaderMaterial({ uniforms, vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, side: T.DoubleSide });

  let mesh = null, units = [], max = 0;
  const m4 = new T.Matrix4(), q = new T.Quaternion(), e = new T.Euler(0, 0, 0, "ZXY"), sc = new T.Vector3(), ps = new T.Vector3();
  const rnd = (a = 0, b = 1) => a + Math.random() * (b - a);
  const shellDims = () => { const r = k["boundary-radius"]; return k["home-shell"] === "ring" ? [r, r * .66, r * .35] : k["home-shell"] === "box" ? [r, r * .7, r * .5] : [r, r * .75, r * .6]; };
  function build() {                                         // allocate the maximum once; count dials down from it
    if (mesh) { group.remove(mesh); mesh.dispose(); }
    max = Math.max(1, Math.round(k["max-count"]));
    mesh = new T.InstancedMesh(wingGeo.clone(), wingMat, max); mesh.frustumCulled = false; mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    const ar = new Float32Array(max * 4); units = [];
    for (let i = 0; i < max; i++) {
      const ang = rnd(0, 6.283), [rx, ry, rz] = shellDims();
      const u = { p: new T.Vector3(Math.cos(ang) * rx * rnd(.7, 1.1), Math.sin(ang) * ry * rnd(.7, 1.1), rnd(-1, 1) * rz), v: new T.Vector3(rnd(-1, 1), rnd(-1, 1), rnd(-.2, .2)).normalize().multiplyScalar(.6),
        size: rnd(.6, 1.35), h: rnd(0, 6.283), seed: rnd(0, 100), orbit: rnd(-1, 1), heading: 0, bank: 0 };
      units.push(u); ar.set([rnd(0, 1), rnd(.75, 1.3), u.size, rnd(-1, 1)], i * 4);
    }
    mesh.geometry.setAttribute("aRand", new T.InstancedBufferAttribute(ar, 4)); group.add(mesh);
  }
  build();

  // motes: one Points with a noise texture driving turbulence and twinkle
  const nd = new Uint8Array(128 * 128 * 4); for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 255;
  const noise = new T.DataTexture(nd, 128, 128, T.RGBAFormat); noise.wrapS = noise.wrapT = T.RepeatWrapping; noise.magFilter = noise.minFilter = T.LinearFilter; noise.needsUpdate = true;
  const pu = { uTime: { value: 0 }, uSize: { value: k["mote-size"] }, uTurb: { value: k.turbulence }, uBlink: { value: k.blink }, uPx: { value: Math.min(2, devicePixelRatio || 1) }, uSpan: { value: 1 }, uNoise: { value: noise }, uColour: { value: new T.Color(k["mote-colour"]) }, uOpacity: { value: 1 } };
  const pm = new T.ShaderMaterial({ uniforms: pu, vertexShader: PV, fragmentShader: PF, transparent: true, depthWrite: false, blending: T.AdditiveBlending });
  let pts = null, ptsMax = 0;
  function buildMotes() {
    if (pts) { group.remove(pts); pts.geometry.dispose(); }
    ptsMax = Math.max(1, Math.round(k["mote-count"]));
    const g = new T.BufferGeometry(), P = new Float32Array(ptsMax * 3), Sd = new Float32Array(ptsMax * 4);
    for (let i = 0; i < ptsMax; i++) { P.set([rnd(-11, 11), rnd(-6.5, 6.5), rnd(-9, 5)], i * 3); Sd.set([Math.random(), Math.random(), Math.random(), Math.random()], i * 4); }
    g.setAttribute("position", new T.BufferAttribute(P, 3)); g.setAttribute("aSeed", new T.BufferAttribute(Sd, 4)); g.setDrawRange(0, ptsMax);
    pts = new T.Points(g, pm); pts.frustumCulled = false; group.add(pts);
  }
  buildMotes();

  // steering: wander + a soft spring toward the home shell + a push out of the keep-clear core
  const tmp = new T.Vector3(), near = new T.Vector3(), cl = (x, a, b) => Math.max(a, Math.min(b, x));
  function nearest(p, out) {
    const [rx, ry, rz] = shellDims(), s = k["home-shell"];
    if (s === "ring") { const a = Math.atan2(p.y / ry, p.x / rx); out.set(Math.cos(a) * rx * .86, Math.sin(a) * ry * .86, cl(p.z, -rz, rz) * .8); }
    else if (s === "sphere") { out.copy(p).divide(tmp.set(rx, ry, rz)); if (out.lengthSq() < 1e-4) out.set(1, 0, 0); out.normalize().multiplyScalar(.86).multiply(tmp.set(rx, ry, rz)); }
    else out.set(cl(p.x, -rx, rx), cl(p.y, -ry, ry), cl(p.z, -rz, rz));
    return out;
  }
  function stepUnits(dt, t) {
    const [rx, ry, rz] = shellDims(), w = k["wander-speed"], speed = .5 + w * 1.6, clearR = Math.min(rx, ry) * k["keep-clear"] * 2.2;
    const n = Math.min(max, Math.round(k["creature-count"] * S.count * S.enabled));
    mesh.count = n;
    for (let i = 0; i < n; i++) {
      const u = units[i];
      // wander: a slow, per-instance steering noise
      const a = Math.sin(t * .6 + u.seed) + Math.sin(t * .37 + u.seed * 2.3), b = Math.cos(t * .5 + u.seed * 1.7);
      u.v.x += (-u.v.y * a * .6 + u.orbit * .25) * dt * w * 3; u.v.y += (u.v.x * a * .6) * dt * w * 3; u.v.z += b * dt * w * .5;
      // the soft shell: free inside it, a spring beyond the tolerance band
      nearest(u.p, near); tmp.copy(near).sub(u.p); const d = tmp.length(), band = Math.min(rx, ry) * .42;
      if (d > band) u.v.addScaledVector(tmp.normalize(), (d - band) * dt * 1.7);
      // keep clear of the subject
      const dc = Math.hypot(u.p.x / clearR, u.p.y / (clearR * .9)); if (dc < 1) { tmp.set(u.p.x, u.p.y, 0).normalize(); u.v.addScaledVector(tmp, (1 - dc) * dt * 9); }
      const sp = u.v.length(); if (sp > .01) u.v.multiplyScalar(cl(speed * .8 / sp, .9, 1.04));
      u.p.addScaledVector(u.v, dt * speed * .85);
      // face where it is going, bank into the turn
      const want = Math.atan2(-u.v.x, u.v.y); let dh = want - u.heading; dh = Math.atan2(Math.sin(dh), Math.cos(dh)); u.heading += dh * Math.min(1, dt * 4); u.bank += (dh * .6 - u.bank) * Math.min(1, dt * 3);
      e.set(-.55 + u.bank * .3, u.bank * .7, u.heading, "ZXY"); q.setFromEuler(e);
      const s = k["creature-scale"] * u.size * S.scale; ps.copy(u.p); sc.set(s, s, s);
      m4.compose(ps, q, sc); mesh.setMatrixAt(i, m4);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }

  // -- loop ------------------------------------------------------------------------------------------------------
  let W = 1, H = 1, raf = 0, last = 0, t = 0, seen = true, dead = false; const frames = new Set(), tweens = new Set();
  function size() { W = Math.max(1, host.clientWidth); H = Math.max(1, host.clientHeight); R.setPixelRatio(Math.min(devicePixelRatio || 1, 1.75)); R.setSize(W, H, false); camera.aspect = W / H; camera.fov = k.fov * (W / H < 1 ? 1.25 : 1); camera.position.z = k["camera-distance"] * (W / H < 1 ? 1.4 : 1); camera.updateProjectionMatrix(); pu.uPx.value = R.getPixelRatio(); draw(); }
  function draw() { uniforms.uTime.value = pu.uTime.value = t; uniforms.uFlapSpeed.value = k["flap-speed"]; uniforms.uAmp.value = k["flap-amplitude"]; uniforms.uHue.value = k["hue-shift"]; uniforms.uOpacity.value = pu.uOpacity.value = S.opacity * S.enabled;
    pu.uSize.value = k["mote-size"]; pu.uTurb.value = k.turbulence; pu.uBlink.value = k.blink; pts.geometry.setDrawRange(0, Math.min(ptsMax, Math.round(k["mote-count"] * (S.count * .5 + .5) * S.enabled)));
    group.visible = S.enabled > .001; R.render(scene, camera); }
  function loop(now) {
    raf = 0; if (dead) return; const dt = Math.min(.05, (now - last) / 1000 || .016); last = now;
    if (!reducedMotion) t += dt;
    for (const tw of tweens) { tw.t += dt; const u = Math.min(1, tw.t / tw.d), eased = 1 - Math.pow(1 - u, 3); for (const key in tw.to) S[key] = tw.from[key] + (tw.to[key] - tw.from[key]) * eased; if (u >= 1) tweens.delete(tw); }
    if (!reducedMotion) stepUnits(dt, t);
    for (const f of frames) f(dt, t); draw();
    if (seen && !document.hidden && !reducedMotion) raf = requestAnimationFrame(loop);
  }
  const kick = () => { if (!raf && !dead) { last = performance.now(); raf = requestAnimationFrame(loop); } };
  if (reducedMotion) { t = 4.3; for (let i = 0; i < 90; i++) stepUnits(.05, i * .05); }       // single frame: the swarm at rest
  const ro = new ResizeObserver(size); ro.observe(host);
  const io = new IntersectionObserver((es) => { seen = es[0].isIntersecting; if (seen) kick(); }); io.observe(host);
  const vis = () => kick(); document.addEventListener("visibilitychange", vis);
  size(); kick();

  const api = {
    ok: true, THREE: T, scene, camera, renderer: R, canvas: cv, state: S,
    onFrame(f) { frames.add(f); kick(); return () => frames.delete(f); },
    // the chapter curve: thin it, tint it, or clear it while the story moves. to = { enabled, count, scale, opacity, hue }
    curve(to, seconds = 1.4) {
      const { hue, ...rest } = to; if (typeof rest.enabled === "boolean") rest.enabled = +rest.enabled;
      const from = {}; for (const key in rest) from[key] = S[key];
      tweens.add({ from, to: rest, t: 0, d: Math.max(.001, seconds) });
      if (hue != null) tweens.add({ from: { _h: k["hue-shift"] }, to: { _h: hue }, t: 0, d: seconds });    // rides the hue-shift uniform
      kick(); return api;
    },
    update(next) {
      const rebuildMesh = next && "max-count" in next && next["max-count"] !== k["max-count"] || next && "home-shell" in next && next["home-shell"] !== k["home-shell"] || next && "boundary-radius" in next && next["boundary-radius"] !== k["boundary-radius"];
      const rebuildMotes = next && "mote-count" in next && Math.round(next["mote-count"]) > ptsMax;
      Object.assign(k, next); pu.uColour.value.set(k["mote-colour"]);
      if (rebuildMesh) build(); if (rebuildMotes) buildMotes(); kick(); if (reducedMotion) draw(); return api;
    },
    destroy() { dead = true; cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); document.removeEventListener("visibilitychange", vis); frames.clear(); wingGeo.dispose(); wingMat.dispose(); wingTex.dispose(); pm.dispose(); noise.dispose(); mesh.dispose(); pts.geometry.dispose(); R.dispose(); R.forceContextLoss(); cv.remove(); },
  };
  return api;
}
