// library/features/glass-tile-ball/feature.js
//
// A ball made of separate glass tiles, standing in front of whatever the scene holds. Each tile is a bevelled slab that
// really bends what is behind it: the scene is drawn once without the ball, the far half of the ball is drawn bending
// that picture, and the near half bends both, one colour at a time, so edges fringe. The pointer knocks tiles loose;
// they tumble, hang, and float home. swell() and burst() are there for a hold gesture to drive.
// Builds in scene-timeline-scroll-rig's world (pass rig). three.js (MIT); shaders and motion ours.
import { reducedMotion, coarsePointer } from "../../demo-kit/kit.js";

export const defaults = {
  "rig": null, "at": [0, 0, 0], "radius": 2.6,
  "rows": 11, "columns": 1.15,                  // rings of tiles from pole to pole; columns over 1 makes them taller than wide
  "gap": 0.07,                                  // share of a cell left open between tiles
  "thickness": 0.05, "bevel": 0.25,             // of the radius; bevel is a share of the thickness
  "bend": 0.44, "ior": 1.3, "split": 0.02,     // how far a tile carries the picture sideways, and how far the colours part
  "facet": 0.5,                                 // each tile leans its own way by this much, so no two carry the same strip
  "mirror": 0.5,                                // 0: tiles only bend. 1: tiles at the edge turn into mirrors
  "edge-light": 0.35, "edge-dark": 0.6, "tint": "#ffffff", "haze": 0,
  "shine": 0.9, "light-angle": 35,
  "turn": 0, "follow": 0.05, "bob": 0,          // deg a second; how far it leans to the pointer; drift
  "reach": 0.36, "push": 4, "tumble": 4.5, "home": 1.7, "drag": 3.6, "lift": 0.5, // pointer: reach is a share of the radius
  "burst-force": 9, "burst-rest": 4.2,          // seconds the pieces hang before they come home
  "swell": 0,                                   // 0..1, what a hold gesture writes
  "swell-scale": 1.35, "swell-open": 0.22,
  "open": 0, "open-spread": 1.5,                // 0..1: the ball comes apart by this much (what a scroll writes)
  "enter": true, "enter-time": 1.8, "seed": 5,
  "buffer-scale": 1, "fallback": true,
};

const VERT = /* glsl */`
attribute vec4 aTile; // lean x, lean y, taper, random
uniform float uFacet, uTaper; uniform vec3 uCentre; uniform float uSide, uR;
varying vec3 vN, vW, vF; varying vec2 vUv2; varying float vRnd, vHide;
void main(){
  vec3 p = position; p.x *= 1. + aTile.z * p.y;
  mat4 m = modelMatrix * instanceMatrix;
  vec4 w = m * vec4(p, 1.);
  mat3 n3 = mat3(m);
  vec3 sc = vec3(length(n3[0]), length(n3[1]), length(n3[2]));
  vN = normalize(n3 * (normal / (sc * sc)));
  vF = normalize(n3[2]);                        // the tile's own outward axis
  vec3 ax = normalize(n3[0]), ay = normalize(n3[1]);
  vN = normalize(vN + (ax * aTile.x + ay * aTile.y) * uFacet * .35);
  vW = w.xyz; vUv2 = p.xy; vRnd = aTile.w;
  vec4 c = m * vec4(0., 0., 0., 1.);
  vHide = step(0., (c.z - uCentre.z) * uSide) ;
  gl_Position = projectionMatrix * viewMatrix * w;
  if (vHide < .5) gl_Position = vec4(2., 2., 2., 1.);
}`;
const FRAG = /* glsl */`
uniform sampler2D uBack; uniform vec2 uRes; uniform vec3 uTint, uLight; uniform mat4 uVP;
uniform float uBend, uIor, uSplit, uMirror, uEdge, uDark, uHaze, uShine, uDepth, uFade;
varying vec3 vN, vW, vF; varying vec2 vUv2; varying float vRnd, vHide;
vec2 scr(vec3 w){ vec4 c = uVP * vec4(w, 1.); return c.xy / c.w * .5 + .5; }
vec3 pick(vec2 u){ u = 1. - abs(1. - mod(u, 2.)); return texture2D(uBack, u).rgb; } // mirror-repeat at the window edge
vec3 room(vec3 d){ // a studio: a broad ceiling bank, two tall strips, a pale floor
  float s = smoothstep(.35, .9, d.y) * 1.1;
  s += smoothstep(.1, .03, abs(d.x - uLight.x)) * smoothstep(-.6, .4, d.y) * 1.4;
  s += smoothstep(.06, .02, abs(d.x + uLight.x * 1.3)) * .8;
  return vec3(.74, .74, .78) + s - smoothstep(.2, -.9, d.y) * .2;
}
void main(){
  vec3 v = normalize(vW - cameraPosition), n = normalize(vN);
  if (dot(n, v) > 0.) n = -n;
  float flatness = smoothstep(.9, .995, abs(dot(n, vF)));   // 1 on the face, 0 on the bevel and sides
  float f = pow(1. - abs(dot(n, v)), 3.);
  vec3 col = vec3(0.);
  for (int i = 0; i < 3; i++) {                              // one colour at a time
    float io = uIor + float(i - 1) * uSplit * (1. + 1.6 * (1. - flatness));
    vec3 r = refract(v, n, 1. / io);
    vec2 u = scr(vW + (r - v) * uBend * uDepth + r * uDepth * .12);
    vec3 c = pick(u);
    col[i] = c[i];
  }
  // the edge tiles turn over: they carry what is on the other side of the ball
  vec3 rl = reflect(v, n);
  vec2 ur = scr(vW + rl * uDepth * .9);
  col = mix(col, pick(ur), uMirror * smoothstep(.12, .75, f) * flatness);
  col = mix(col, vec3(1.), uHaze * flatness);
  col *= mix(vec3(1.), uTint, .6);
  // cut edges: a dark line where light cannot get out, a lit one beside it
  float side = 1. - flatness, g = dot(n, normalize(vec3(uLight.x, .8, .5)));
  col *= 1. - side * uDark * smoothstep(.25, -.5, g);
  col += side * uEdge * smoothstep(.35, .95, g) * .7;
  // sheen
  col += (room(rl) - .55) * f * .5 * uShine;
  float sp = pow(max(0., dot(rl, normalize(vec3(uLight.x * 1.5, .75, .6)))), 60.);
  col += sp * .7 * uShine;
  gl_FragColor = vec4(col, 1.);
  #include <colorspace_fragment>
}`;

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs }, g = k.rig;
  if (!g?.ok) return { ok: false, update() {}, destroy() {}, burst() {}, swell() {} };
  const T = g.T, group = new T.Group(); g.scene.add(group);
  const R = g.renderer, calm = reducedMotion;
  const opt = { type: T.HalfFloatType, samples: coarsePointer ? 0 : 4 };
  const A = new T.WebGLRenderTarget(4, 4, opt), B = new T.WebGLRenderTarget(4, 4, opt);
  const U = { uBack: { value: A.texture }, uRes: { value: new T.Vector2() }, uTint: { value: new T.Color() }, uLight: { value: new T.Vector3() }, uVP: { value: new T.Matrix4() }, uBend: { value: 0 }, uIor: { value: 1 }, uSplit: { value: 0 }, uMirror: { value: 0 }, uEdge: { value: 0 }, uDark: { value: 0 }, uHaze: { value: 0 }, uShine: { value: 0 }, uDepth: { value: 1 }, uFade: { value: 1 }, uFacet: { value: 0 }, uCentre: { value: new T.Vector3() }, uSide: { value: 1 }, uR: { value: 1 } };
  const mat = new T.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: U, side: T.DoubleSide, toneMapped: false });
  let opened = k.open, mesh = null, tiles = [], sig = "", dead = false, t0 = -1, swell = k.swell, swellTo = k.swell, hang = 0, rx = 0, ry = 0, ang = 0;
  const rng = (s) => () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };

  function build() {
    const s = JSON.stringify([k.radius, k.rows, k.columns, k.gap, k.thickness, k.bevel, k.seed]);
    if (s === sig) return; sig = s;
    if (mesh) { group.remove(mesh); mesh.geometry.dispose(); mesh.dispose(); }
    const rnd = rng(k.seed * 7919 + 3), rows = Math.max(5, Math.round(k.rows)), r = k.radius, cell = Math.PI / rows, spec = [];
    for (let i = 0; i < rows; i++) {
      const lat = -Math.PI / 2 + (i + .5) * cell, ring = Math.cos(lat), n = Math.max(3, Math.round((2 * Math.PI * ring) / cell * k.columns));
      for (let j = 0; j < n; j++) {
        const lon = (j + .5 * (n % 2 ? 0 : 1)) / n * Math.PI * 2;
        const w = 2 * r * ring * Math.sin(Math.PI / n) * (1 - k.gap), h = 2 * r * Math.sin(cell / 2) * (1 - k.gap);
        const top = Math.cos(lat + cell / 2), bot = Math.cos(lat - cell / 2);
        spec.push({ lat, lon, w, h, taper: Math.max(-.7, Math.min(.7, (top - bot) / Math.max(.2, top + bot) * 2)) });
      }
    }
    const slab = slabGeometry(T, k.bevel);
    const attr = new Float32Array(spec.length * 4);
    mesh = new T.InstancedMesh(slab, mat, spec.length); mesh.frustumCulled = false; mesh.renderOrder = 5;
    tiles = spec.map((q, i) => {
      const d = new T.Vector3(Math.cos(q.lat) * Math.sin(q.lon), Math.sin(q.lat), Math.cos(q.lat) * Math.cos(q.lon));
      const east = new T.Vector3(Math.cos(q.lon), 0, -Math.sin(q.lon)), north = new T.Vector3().crossVectors(d, east);
      const quat = new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(east, north, d));
      attr.set([(rnd() - .5) * 2, (rnd() - .5) * 2, q.taper, rnd()], i * 4);
      return { home: d.clone().multiplyScalar(r * Math.cos(cell / 2)), dir: d, quat, size: new T.Vector3(q.w, q.h, r * k.thickness), off: new T.Vector3(), vel: new T.Vector3(), rot: new T.Vector3(), spin: new T.Vector3(), rnd: rnd(), free: 0 };
    });
    slab.setAttribute("aTile", new T.InstancedBufferAttribute(attr, 4));
    group.add(mesh);
  }
  function set() {
    build();
    U.uTint.value.set(k.tint); U.uBend.value = k.bend; U.uIor.value = k.ior; U.uSplit.value = k.split; U.uMirror.value = k.mirror; U.uEdge.value = k["edge-light"]; U.uDark.value = k["edge-dark"]; U.uHaze.value = k.haze; U.uShine.value = k.shine; U.uDepth.value = k.radius; U.uFacet.value = k.facet;
    const a = k["light-angle"] * Math.PI / 180; U.uLight.value.set(Math.sin(a), Math.cos(a), .5);
    group.position.set(...k.at);
  }

  // -- the pointer, as a moving ray: tiles near it take its speed ---------------------------------------------------
  const ray = new T.Raycaster(), P = new T.Vector3(), was = new T.Vector3(), vel = new T.Vector3(), tmp = new T.Vector3(), q = new T.Quaternion(), e = new T.Euler(), M = new T.Matrix4(), pos = new T.Vector3(), scl = new T.Vector3(), toCam = new T.Vector3();
  let seen = false;
  function touch(dt) {
    if (g.pointer.x > 2 || calm) { seen = false; return; }
    ray.setFromCamera(g.pointer, g.camera);
    // where the ray meets the plane through the ball's near face
    toCam.copy(g.camera.position).sub(group.position).normalize();
    const planeAt = tmp.copy(group.position).addScaledVector(toCam, k.radius * .72), d = planeAt.sub(ray.ray.origin).dot(toCam) / ray.ray.direction.dot(toCam);
    P.copy(ray.ray.origin).addScaledVector(ray.ray.direction, d).sub(group.position);
    if (seen) vel.copy(P).sub(was).divideScalar(Math.max(dt, .008)).clampLength(0, 14); else vel.set(0, 0, 0);
    was.copy(P); seen = true;
    const speed = vel.length(); if (speed < .25) return;
    const reach = k.reach * k.radius;
    group.worldToLocal(tmp.copy(P).add(group.position)); const local = tmp;
    for (const t of tiles) {
      const dx = t.home.x + t.off.x - local.x, dy = t.home.y + t.off.y - local.y, dz = t.home.z + t.off.z; if (dz < 0) continue;
      const dist = Math.hypot(dx, dy); if (dist > reach) continue;
      const f = (1 - dist / reach) ** 2 * Math.min(1, speed / 5) * k.push * dt * 9;
      t.vel.x += (vel.x / speed * .65 + dx / (dist + .1) * .5) * f; t.vel.y += (vel.y / speed * .65 + dy / (dist + .1) * .5) * f + k.lift * f * .1; t.vel.z += f * .45;
      const s = f * k.tumble * .5; t.spin.x += (t.rnd - .5) * s + vel.y / speed * -s * .4; t.spin.y += (.5 - t.rnd) * s + vel.x / speed * s * .4; t.spin.z += (t.rnd * 7 % 1 - .5) * s;
      t.free = 1;
    }
  }
  const un = g.onFrame((dt, t) => {
    if (dead) return; if (t0 < 0) t0 = t;
    const en = k.enter && !calm ? Math.min(1, (t - t0) / k["enter-time"]) : 1;
    touch(dt);
    hang = Math.max(0, hang - dt);
    swell += (swellTo - swell) * (1 - Math.exp(-dt * 9));
    const px = g.pointer.x < 2 ? g.pointer.x : 0, py = g.pointer.y < 2 ? g.pointer.y : 0, f = 1 - Math.exp(-dt * 2.5);
    ry += (px * k.follow - ry) * f; rx += (-py * k.follow * .7 - rx) * f; if (!calm) ang += dt * k.turn * Math.PI / 180;
    group.rotation.set(rx, ang + ry, 0); group.position.set(k.at[0], k.at[1] + (calm ? 0 : Math.sin(t * .8) * k.bob), k.at[2]);
    opened += (k.open - opened) * (1 - Math.exp(-dt * (calm ? 60 : 6)));
    const grow = 1 + (k["swell-scale"] - 1) * swell, pull = hang > 0 ? 0 : k.home, drag = Math.exp(-dt * (hang > 0 ? .7 : k.drag));
    for (let i = 0; i < tiles.length; i++) {
      const a = tiles[i];
      if (a.free) {
        a.vel.addScaledVector(a.off, -pull * pull * dt * 2.2).multiplyScalar(drag); a.off.addScaledVector(a.vel, dt);
        a.spin.addScaledVector(a.rot, -pull * pull * dt * 2.6).multiplyScalar(drag); a.rot.addScaledVector(a.spin, dt);
        if (!hang && a.off.lengthSq() < 1e-6 && a.vel.lengthSq() < 1e-6 && a.rot.lengthSq() < 1e-6) { a.off.set(0, 0, 0); a.rot.set(0, 0, 0); a.vel.set(0, 0, 0); a.spin.set(0, 0, 0); a.free = 0; }
      }
      const w = Math.max(0, Math.min(1, en * 1.7 - a.rnd * .7)), o = 1 - Math.pow(1 - w, 3);
      const shake = swell > .02 && !calm ? Math.sin(t * 34 + a.rnd * 50) * .012 * swell * k.radius : 0;
      pos.copy(a.home).multiplyScalar(grow + k["swell-open"] * swell + (1 - o) * .9 + opened * opened * k["open-spread"] * (.35 + a.rnd * 1.3)).add(a.off).addScaledVector(a.dir, shake);
      pos.z += (1 - o) * 1.5 * (a.rnd - .5); const op = opened * (a.rnd - .5) * 3.4;
      e.set(a.rot.x + op + (1 - o) * (a.rnd - .5) * 3, a.rot.y + op * (a.rnd * 7 % 1 - .5) * 2 + (1 - o) * (a.rnd * 5 % 1 - .5) * 3, a.rot.z); q.setFromEuler(e); q.premultiply(a.quat);
      scl.copy(a.size).multiplyScalar(grow * (.2 + .8 * o)); M.compose(pos, q, scl); mesh.setMatrixAt(i, M);
    }
    mesh.instanceMatrix.needsUpdate = true; mesh.visible = en > 0;
  });

  // -- three passes: the world without the ball, the far tiles over it, then the near tiles over both -----------------
  const unSize = g.onSize(() => { const d = R.getDrawingBufferSize(new T.Vector2()).multiplyScalar(k["buffer-scale"]); A.setSize(Math.max(2, d.x | 0), Math.max(2, d.y | 0)); B.setSize(A.width, A.height); U.uRes.value.set(A.width, A.height); });
  let rw = 0;
  function draw() {
    const d = R.getDrawingBufferSize(tmp2); if (d.x !== rw) { rw = d.x; const s = k["buffer-scale"]; A.setSize(Math.max(2, d.x * s | 0), Math.max(2, d.y * s | 0)); B.setSize(A.width, A.height); }
    const cam = g.camera; cam.updateMatrixWorld(); U.uVP.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); U.uCentre.value.copy(group.position);
    const bg = g.scene.background;
    group.visible = false; R.setRenderTarget(A); R.clear(); R.render(g.scene, cam);
    group.visible = true; U.uSide.value = -1; U.uBack.value = A.texture; R.setRenderTarget(B); R.clear(); R.render(g.scene, cam);
    U.uSide.value = 1; U.uBack.value = B.texture;
    // the far tiles have to be on the screen too: show B, then only the near tiles
    R.setRenderTarget(null); R.clear(); copy.material.uniforms.map.value = B.texture; R.render(copyScene, copyCam);
    g.scene.background = null; const auto = R.autoClear; R.autoClear = false; R.clearDepth();
    const hid = []; for (const c of g.scene.children) if (c !== group && c.visible && !c.isLight) { c.visible = false; hid.push(c); }
    R.render(g.scene, cam);
    for (const c of hid) c.visible = true; R.autoClear = auto; g.scene.background = bg;
  }
  const tmp2 = new T.Vector2(), copyScene = new T.Scene(), copyCam = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const copy = new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial({ uniforms: { map: { value: null } }, depthTest: false, depthWrite: false, toneMapped: false, vertexShader: "varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}", fragmentShader: "uniform sampler2D map;varying vec2 u;void main(){gl_FragColor=texture2D(map,u);\n#include <colorspace_fragment>\n}" })); copyScene.add(copy);
  set(); g.setRender(draw);

  return {
    ok: true, group, material: mat, get tiles() { return tiles.length; },
    open(v) { k.open = Math.max(0, Math.min(1, v)); },
    swell(v) { swellTo = Math.max(0, Math.min(1, v)); },
    burst(force = k["burst-force"]) { // every tile leaves along its own direction, hangs, then floats home
      if (calm) return; swellTo = 0; hang = k["burst-rest"];
      for (const a of tiles) { a.free = 1; a.vel.addScaledVector(a.dir, force * (.35 + a.rnd * .75)); a.vel.y += (a.rnd * 3 % 1 - .3) * force * .25; a.vel.z += (a.rnd * 11 % 1 - .6) * force * .4; a.spin.set((a.rnd - .5) * 9, (a.rnd * 5 % 1 - .5) * 9, (a.rnd * 9 % 1 - .5) * 6); }
    },
    gather() { hang = 0; },
    replay() { t0 = -1; },
    update(n) { Object.assign(k, n); if ("swell" in n) swellTo = k.swell; set(); },
    destroy() { dead = true; un(); unSize?.(); g.setRender(null); g.scene.remove(group); mesh.geometry.dispose(); mesh.dispose(); mat.dispose(); A.dispose(); B.dispose(); copy.geometry.dispose(); copy.material.dispose(); },
  };
}

// a unit slab whose rim slopes away on both faces: x and y run to .5, z to .5, the bevel takes a share of the thickness
function slabGeometry(T, bevel) {
  const b = Math.max(.02, Math.min(.95, bevel)) * .12, z = .5, zi = .5 - Math.max(.05, Math.min(.9, bevel)) * .5, pos = [], idx = [];
  const ring = (w, zz) => { const o = [], c = .045, pts = [[-w, -w + c], [-w + c * .3, -w + c * .3], [-w + c, -w], [w - c, -w], [w - c * .3, -w + c * .3], [w, -w + c], [w, w - c], [w - c * .3, w - c * .3], [w - c, w], [-w + c, w], [-w + c * .3, w - c * .3], [-w, w - c]]; for (const [x, y] of pts) { o.push(pos.length / 3); pos.push(x, y, zz); } return o; };
  const rings = [ring(.5 - b, z), ring(.5, zi), ring(.5, -zi), ring(.5 - b, -z)], n = 12;
  for (let r = 0; r < 3; r++) for (let i = 0; i < n; i++) { const j = (i + 1) % n, a = rings[r][i], c = rings[r][j], d = rings[r + 1][i], e = rings[r + 1][j]; idx.push(a, d, c, c, d, e); }
  for (let i = 1; i < n - 1; i++) { idx.push(rings[0][0], rings[0][i], rings[0][i + 1]); idx.push(rings[3][0], rings[3][i + 1], rings[3][i]); }
  let geo = new T.BufferGeometry(); geo.setAttribute("position", new T.Float32BufferAttribute(pos, 3)); geo.setIndex(idx);
  geo = geo.toNonIndexed(); geo.computeVertexNormals(); return geo;
}
