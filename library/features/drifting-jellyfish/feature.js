// library/features/drifting-jellyfish/feature.js
//
// A jellyfish, drawn from arithmetic: a ribbed bell that contracts and opens, a frilled skirt, ruffled arms down the
// middle and long threads round the rim, every one trailing the bell's beat by its own length. No model, no texture.
// It drifts where it is put and leans towards the pointer; click it (or call beat()) and it swims a stroke upwards.
// Builds in scene-timeline-scroll-rig's world (pass rig). three.js (MIT); geometry and shaders ours.
import { reducedMotion } from "../../demo-kit/kit.js";

export const defaults = {
  "rig": null, "at": [0, 0.6, 0], "size": 0.62, "tilt": 0,
  "colour": "#c46fd6", "core-colour": "#ff5f8f", "rim-colour": "#ffffff", "deep-colour": "#5a4bd0",
  "opacity": 0.9, "glow": 0.25,
  "ribs": 16, "arms": 5, "threads": 18, "arm-length": 3.1, "thread-length": 4.3, "ruffle": 0.5,
  "beat": 0.42, "squeeze": 0.2, "sway": 0.3, "drift": 0.1, "lean": 0.3, // beat is strokes a second
  "click": "stroke", "seed": 3,                                          // stroke | none
};
const COMMON = /* glsl */`
uniform float uT, uBeat, uSqueeze, uSway, uKick; uniform vec2 uLag; varying vec3 vN, vV; varying vec2 vU; varying float vK;
float pulse(float ph){ float s = sin(ph); return s * .5 + .5 - .18 * sin(ph * 2.); }`;
const BELL = COMMON + /* glsl */`
uniform float uRibs; uniform float uInner;
void main(){
  float y = uv.y, a = uv.x * 6.28318, p = pulse(uT * uBeat * 6.28318 - y * 1.2) + uKick * .6;
  float q = 1. - uSqueeze * p * smoothstep(.1, 1., y);
  vec3 v = position; v.xz *= q; v.y += uSqueeze * p * .35 * (1. - y);
  float rib = cos(a * uRibs); v.xz *= 1. + rib * .018 * smoothstep(.25, 1., y);
  v.y += (abs(sin(a * uRibs * .5)) - .5) * .09 * smoothstep(.82, 1., y);      // scalloped rim
  v.xz += uLag * (1. - position.y) * .12;
  vU = vec2(uv.x, y); vK = rib;
  vec4 mv = modelViewMatrix * vec4(v, 1.); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv;
}`;
const BELLF = /* glsl */`
uniform vec3 uC, uCore, uRim, uDeep; uniform float uO, uG, uRibs; varying vec3 vN, vV; varying vec2 vU; varying float vK;
void main(){
  float f = pow(1. - abs(dot(normalize(vN), normalize(vV))), 1.6), y = vU.y;
  float line = smoothstep(.82, 1., vK) * smoothstep(.12, .7, y);
  vec3 c = mix(uC, uDeep, smoothstep(.55, 1., y) * .4); c = mix(c, uCore, smoothstep(.5, .0, y) * .35);
  c = mix(c, uRim, f * .55 + line * .5); c += uG * f * uRim * .5;
  float spot = smoothstep(.55, .9, sin(vU.x * 6.28318 * uRibs * 1.5) * sin(y * 24.)) * smoothstep(.9, .3, y);
  c = mix(c, uRim, spot * .35);
  float o = uO * (.34 + .6 * f + .3 * line + .2 * smoothstep(.9, 1., y));
  gl_FragColor = vec4(c, clamp(o, 0., 1.));
  #include <colorspace_fragment>
}`;
// strands: uv.y runs down the strand, uv.x across it; aS = phase, length, which, reach
const STRAND = COMMON + /* glsl */`
attribute vec4 aS; uniform float uRuffle, uArm;
void main(){
  float d = uv.y, L = aS.y, ph = uT * uBeat * 6.28318 - d * 3.4 - .6 - aS.x * .35;
  float p = pulse(uT * uBeat * 6.28318 - 1.2) + uKick * .6, sq = 1. - uSqueeze * p * (1. - d * .5) * (1. - uArm * .8);
  vec3 v = position; v.xz *= sq;
  float w = d * d * .6 + d * .4;
  v.x += (sin(ph + aS.x) * .30 + sin(ph * .47 + aS.x * 3.1 + d * 4.) * .26) * w * uSway * L * .5;
  v.z += (cos(ph * .8 + aS.x * 2.) * .28 + sin(ph * .4 + aS.x + d * 5.) * .2) * w * uSway * L * .5;
  v.y += uSqueeze * p * .25 * (1. - d) + uKick * .35 * d;
  v.xz += uLag * w * L * .32;
  float ruff = sin(d * 46. + aS.x * 9. + uT * 1.1) * uRuffle * uArm * .16 * (1. - d) * (uv.x - .5) * 2.;
  v += normal * ruff;
  vU = uv; vK = aS.x;
  vec4 mv = modelViewMatrix * vec4(v, 1.); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv;
}`;
const STRANDF = /* glsl */`
uniform vec3 uC, uCore, uRim, uDeep; uniform float uO, uArm; varying vec3 vN, vV; varying vec2 vU; varying float vK;
void main(){
  float f = 1. - abs(dot(normalize(vN), normalize(vV))), d = vU.y, edge = abs(vU.x - .5) * 2.;
  vec3 c = mix(mix(uC, uCore, uArm * .6 * (1. - d)), uDeep, smoothstep(.35, 1., d) * .75);
  c = mix(c, uRim, mix(f * .6, smoothstep(.55, 1., edge) * .75, uArm));
  float beads = uArm * smoothstep(.4, 1., sin(d * 90. + vK * 4.)) * .25; c = mix(c, uRim, beads);
  gl_FragColor = vec4(c, uO * mix(.85, .62, uArm) * smoothstep(1., .75, d));
  #include <colorspace_fragment>
}`;

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs }, g = k.rig;
  if (!g?.ok) return { ok: false, update() {}, destroy() {}, beat() {} };
  const T = g.T, group = new T.Group(), body = new T.Group(); group.add(body); g.scene.add(group);
  const U = { uT: { value: 0 }, uBeat: { value: 0 }, uSqueeze: { value: 0 }, uSway: { value: 0 }, uKick: { value: 0 }, uLag: { value: new T.Vector2() }, uC: { value: new T.Color() }, uCore: { value: new T.Color() }, uRim: { value: new T.Color() }, uDeep: { value: new T.Color() }, uO: { value: 1 }, uG: { value: 0 }, uRibs: { value: 16 }, uRuffle: { value: 0 } };
  const make = (vs, fs, arm, over = {}) => new T.ShaderMaterial({ vertexShader: vs, fragmentShader: fs, uniforms: { ...U, uArm: { value: arm } }, transparent: true, depthWrite: false, side: T.DoubleSide, toneMapped: false, ...over });
  const mBell = make(BELL, BELLF, 0), mArm = make(STRAND, STRANDF, 1), mThread = make(STRAND, STRANDF, 0);
  let parts = [], sig = "", dead = false, kick = 0, rise = 0, lx = 0, ly = 0, sx = 0, sy = 0;
  const rng = (s) => () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };

  function strands(n, at, len, wide, seg, across) {       // ribbons (across 2) or thin tubes (across 5), merged into one mesh
    const P = [], N = [], UV = [], S = [], I = [];
    for (let s = 0; s < n; s++) {
      const a = s / n * 6.28318 + .2, q = at(s, a), L = len(s), tube = across > 2, row = tube ? across + 1 : 2, base = P.length / 3;
      for (let i = 0; i <= seg; i++) {
        const d = i / seg, w = wide * (tube ? (1 - d * .75) : Math.sin(Math.min(1, d * 5 + .15) * 1.57) * (1 - d) ** .6 + .02);
        for (let j = 0; j < row; j++) {
          const u = j / (row - 1);
          if (tube) { const b = u * 6.28318; P.push(q[0] + Math.cos(b) * w, q[1] - d * L, q[2] + Math.sin(b) * w); N.push(Math.cos(b), 0, Math.sin(b)); }
          else { const tw = a + d * 5 * (s % 2 ? 1 : -1); P.push(q[0] + Math.cos(tw) * w * (u - .5) * 2, q[1] - d * L, q[2] + Math.sin(tw) * w * (u - .5) * 2); N.push(-Math.sin(tw), 0, Math.cos(tw)); }
          UV.push(u, d); S.push(s * 1.7 + a, L, s, 0);
        }
      }
      for (let i = 0; i < seg; i++) for (let j = 0; j < row - 1; j++) { const o = base + i * row + j; I.push(o, o + row, o + 1, o + 1, o + row, o + row + 1); }
    }
    const geo = new T.BufferGeometry(); geo.setAttribute("position", new T.Float32BufferAttribute(P, 3)); geo.setAttribute("normal", new T.Float32BufferAttribute(N, 3)); geo.setAttribute("uv", new T.Float32BufferAttribute(UV, 2)); geo.setAttribute("aS", new T.Float32BufferAttribute(S, 4)); geo.setIndex(I); return geo;
  }
  function add(geo, m, order) { const o = new T.Mesh(geo, m); o.frustumCulled = false; o.renderOrder = order; body.add(o); parts.push(o); }
  function build() {
    const s = JSON.stringify([k.arms, k.threads, k["arm-length"], k["thread-length"], k.seed]); if (s === sig) return; sig = s;
    parts.forEach((o) => { body.remove(o); o.geometry.dispose(); }); parts = []; const r = rng(k.seed * 911 + 7);
    const dome = (r0, depth, lip) => { const pts = []; for (let i = 0; i <= 40; i++) { const u = i / 40, a = u * 1.72; pts.push(new T.Vector2(Math.max(.0005, Math.sin(a) * r0 * (1 - lip * Math.max(0, u - .85))), Math.cos(a) * depth)); } return new T.LatheGeometry(pts, 128); };
    // a lathe's uv.y runs along the profile already; its normals are good enough for a fresnel
    add(strands(Math.round(k.arms), (i, a) => [Math.cos(a) * .16, .25, Math.sin(a) * .16], () => k["arm-length"] * (.75 + r() * .4), .2, 90, 2), mArm, 1);
    add(strands(Math.round(k.threads), (i, a) => [Math.cos(a) * .93, -.06, Math.sin(a) * .93], () => k["thread-length"] * (.5 + r() * .6), .017, 70, 5), mThread, 2);
    add(dome(.62, .46, .3), mBell, 3); add(dome(1, .78, .5), mBell, 4);
  }
  function set() {
    build(); U.uC.value.set(k.colour); U.uCore.value.set(k["core-colour"]); U.uRim.value.set(k["rim-colour"]); U.uDeep.value.set(k["deep-colour"]);
    U.uO.value = k.opacity; U.uG.value = k.glow; U.uRibs.value = Math.round(k.ribs); U.uBeat.value = k.beat; U.uSqueeze.value = k.squeeze; U.uSway.value = k.sway; U.uRuffle.value = k.ruffle;
    group.position.set(...k.at); group.scale.setScalar(k.size);
  }
  const beat = () => { if (!reducedMotion) kick = 1; };
  const ac = new AbortController(), hit = new T.Mesh(new T.SphereGeometry(1.15, 12, 8), new T.MeshBasicMaterial({ visible: false })); body.add(hit);
  g.box.addEventListener("pointerdown", () => { if (k.click === "stroke" && g.cast([hit], false)) beat(); }, { signal: ac.signal });
  const un = g.onFrame((dt, t) => {
    if (dead) return; U.uT.value = reducedMotion ? 1.4 : t;
    kick *= Math.exp(-dt * 1.6); U.uKick.value = kick; rise += (kick * 1.1 - rise) * (1 - Math.exp(-dt * 2));
    const px = g.pointer.x < 2 ? g.pointer.x : 0, py = g.pointer.y < 2 ? g.pointer.y : 0, f = 1 - Math.exp(-dt * 1.4); lx += (px - lx) * f; ly += (py - ly) * f;
    const m = reducedMotion ? 0 : 1; sx = Math.sin(t * .31) * k.drift * m; sy = Math.sin(t * .53 + 1) * k.drift * m;
    group.position.set(k.at[0] + (sx + lx * k.lean * .4 * m) * k.size, k.at[1] + (sy + rise) * k.size, k.at[2]);
    body.rotation.set(ly * -k.lean * .25 * m, t * .06 * m, (k.tilt * Math.PI / 180) - lx * k.lean * .5 * m);
    U.uLag.value.set(-lx * k.lean * .5 * m, 0);
  });
  set();
  return { ok: true, group, beat, update(n) { Object.assign(k, n); set(); }, destroy() { dead = true; un(); ac.abort(); g.scene.remove(group); parts.forEach((o) => o.geometry.dispose()); hit.geometry.dispose(); hit.material.dispose(); [mBell, mArm, mThread].forEach((m) => m.dispose()); } };
}
