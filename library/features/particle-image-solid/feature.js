// library/features/particle-image-solid/feature.js
// One picture rebuilt as a solid of tens of thousands of soft round points. The picture is drawn small offscreen and
// read as a coverage mask: about two thirds of the points are taken from the outline only and spread through the depth,
// so the outline becomes walls; the rest fill the faces, thicker where the shape is thicker. The cloud is turned by the
// pointer through pinhole-shader-orbit (one matrix and one divide in the vertex shader), drifts when idle, is pushed
// aside by the pointer (by where it is and how fast it moves), and morphs to the next picture on a click or a timer.
// A source object lets an overlay (geometry-readout-callouts in projected-points mode) park marks on real points.
// Pictures can be image URLs, "shape:slab-ring:8", "shape:rounded-cross", "text:A" or a draw(ctx, size) function.
// Raw WebGL 1, no library; code ours (studied: fr-umbra).
import { createOrbit, orbitGLSL } from "../pinhole-shader-orbit/feature.js";

export const defaults = {
  images: ["shape:slab-ring:8"], points: 120000, "points-phone": 40000, form: "solid", "boundary-share": 0.68, // solid | flat
  "wall-depth": 0.5, "alpha-cut": 0.5, "mask-blur": 2, "point-size": 1.6, "fill": 0.72,
  "colour-high": "#ffffff", "colour-mid": "#a3a3a3", "colour-low": "#1f1f1f", "alpha-rest": 0.8, "alpha-moving": 0.6,
  blend: "additive-while-moving", "rim-softness": 0.35, "depth-shade": true, "idle-drift": 0.35, // additive-while-moving | always-normal | always-additive
  "cursor-push": 0.5, "push-radius": 140, "push-velocity-lean": 4000, "spring-speed": 1, "intro-scatter": true, "touch-push": false,
  advance: "both", interval: 6, transition: "sweep", "alt-text": "Image drawn with particles", decorative: false, // click | timer | both | none ; sweep | dust | burst
  "ground-colour": "#0a0a0a", "gate-offscreen": true, "dt-cap": 0.033,
  // passed to pinhole-shader-orbit
  focal: 1.8, "rest-yaw": 12, "rest-pitch": -24, "pointer-range": 40, decay: 10, "idle-drift-deg-per-s": 2,
};
const hex = (h) => { const n = parseInt(h.replace("#", ""), 16); return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; };

function drawShape(c, S, spec) {
  c.fillStyle = "#fff"; c.strokeStyle = "#fff";
  const [kind, name, arg] = spec.split(":");
  if (kind === "text") { c.font = `700 ${S * 0.78}px Georgia, serif`; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText(name, S / 2, S * 0.54); return; }
  const rr = (x, y, w, h, r) => { c.beginPath(); c.roundRect(x, y, w, h, r); c.fill(); };
  if (name === "slab-ring") { const n = +arg || 8, R = S * 0.32, s = S * 0.25; for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; c.save(); c.translate(S / 2 + Math.cos(a) * R, S / 2 + Math.sin(a) * R); c.rotate(a + Math.PI / 4 * (i % 2)); rr(-s / 2, -s / 2, s, s * 0.82, s * 0.24); c.restore(); } return; }
  if (name === "rounded-cross") { const w = S * 0.3, L = S * 0.82; rr((S - w) / 2, (S - L) / 2, w, L, w * 0.4); rr((S - L) / 2, (S - w) / 2, L, w, w * 0.4); return; }
  if (name === "pebble") { c.beginPath(); c.ellipse(S / 2, S / 2, S * 0.4, S * 0.3, -0.4, 0, Math.PI * 2); c.fill(); c.globalCompositeOperation = "destination-out"; c.beginPath(); c.ellipse(S / 2, S / 2, S * 0.16, S * 0.1, -0.4, 0, Math.PI * 2); c.fill(); c.globalCompositeOperation = "source-over"; return; }
  c.beginPath(); c.arc(S / 2, S / 2, S * 0.38, 0, Math.PI * 2); c.fill();
}
async function sample(src, N, k, S = 320) {
  const cv = document.createElement("canvas"); cv.width = cv.height = S; const c = cv.getContext("2d", { willReadFrequently: true });
  if (typeof src === "function") src(c, S); else if (/^(shape|text):/.test(src)) drawShape(c, S, src);
  else { const im = new Image(); im.crossOrigin = "anonymous"; im.src = src; await im.decode().catch(() => {}); const r = Math.min(S / (im.naturalWidth || 1), S / (im.naturalHeight || 1)) * 0.9; c.drawImage(im, (S - im.naturalWidth * r) / 2, (S - im.naturalHeight * r) / 2, im.naturalWidth * r, im.naturalHeight * r); }
  const isURL = typeof src === "string" && !/^(shape|text):/.test(src), d = c.getImageData(0, 0, S, S).data, cov = new Float32Array(S * S);
  for (let i = 0; i < S * S; i++) { const a = d[i * 4 + 3] / 255, l = (d[i * 4] * .299 + d[i * 4 + 1] * .587 + d[i * 4 + 2] * .114) / 255; cov[i] = a * (isURL && a > .99 && l > .92 ? 0 : 1); }
  const T = cov.map((v) => (v > k["alpha-cut"] ? 1 : 0));
  let A = Float32Array.from(T); const R = Math.max(0, Math.round(k["mask-blur"] * S / 160)); // box blur, twice
  for (let pass = 0; pass < 2 * R; pass++) { const B = new Float32Array(S * S); for (let y = 1; y < S - 1; y++) for (let x = 1; x < S - 1; x++) { const i = y * S + x; B[i] = (A[i] * 4 + A[i - 1] + A[i + 1] + A[i - S] + A[i + S]) / 8; } A = B; }
  const bnd = [], inn = []; for (let y = 1; y < S - 1; y++) for (let x = 1; x < S - 1; x++) { const i = y * S + x; if (!T[i]) continue; if (!T[i - 1] || !T[i + 1] || !T[i - S] || !T[i + S]) bnd.push(i); else inn.push(i); }
  const pos = new Float32Array(N * 3), shade = new Float32Array(N), xs = new Float32Array(N);
  if (!bnd.length) return { pos, shade, xs };
  const nb = k.form === "solid" ? Math.round(N * k["boundary-share"]) : 0, half = S / 2, depth = k["wall-depth"], L = [-0.55, 0.75];
  for (let p = 0; p < N; p++) {
    const isB = p < nb || !inn.length, i = isB ? bnd[(Math.random() * bnd.length) | 0] : inn[(Math.random() * inn.length) | 0], x = i % S, y = (i / S) | 0;
    const jx = x + Math.random() - .5, jy = y + Math.random() - .5, X = (jx - half) / half, Y = -(jy - half) / half; let Z, s;
    if (isB) { const gx = A[i + 1] - A[i - 1], gy = A[i + S] - A[i - S], g = Math.hypot(gx, gy) || 1, nx = -gx / g, ny = gy / g; Z = (Math.random() - .5) * depth * (k.form === "solid" ? 1 : 0); s = .62 + .38 * Math.max(0, nx * L[0] + ny * L[1]); }
    else { const th = Math.sqrt(A[i]); Z = k.form === "solid" ? (Math.random() < .5 ? -1 : 1) * depth * .5 * (0.6 + 0.4 * th) : 0; s = .45 + .4 * th; }
    pos[p * 3] = X; pos[p * 3 + 1] = Y; pos[p * 3 + 2] = Z; shade[p] = s * (.65 + .35 * Math.random()); xs[p] = X;
  }
  return { pos, shade, xs };
}

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs }, ac = new AbortController(), reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (getComputedStyle(root).position === "static") root.style.position = "relative";
  if (k.decorative) root.setAttribute("aria-hidden", "true"); else { root.setAttribute("role", "img"); root.setAttribute("aria-label", k["alt-text"]); }
  const cv = document.createElement("canvas"); cv.setAttribute("aria-hidden", "true"); cv.style.cssText = "position:absolute;inset:0;width:100%;height:100%;display:block;pointer-events:none"; root.prepend(cv);
  const gl = cv.getContext("webgl", { alpha: false, premultipliedAlpha: false, antialias: false, depth: false });
  const ground = hex(k["ground-colour"]);
  if (!gl) { root.style.background = k["ground-colour"]; return { ok: false, update() {}, destroy() { cv.remove(); } }; }
  const N = innerWidth < 810 ? k["points-phone"] : k.points;
  const sets = []; for (const im of k.images) sets.push(await sample(im, N, k));
  const VS = `attribute vec3 aPos; attribute float aShade; attribute float aSeed;
uniform float uScale, uSize, uTime, uDrift, uDepthShade; ${orbitGLSL}
varying float vS;
void main() { vec3 p = aPos * uScale; p += vec3(sin(uTime * .7 + aSeed * 6.283), cos(uTime * .6 + aSeed * 4.1), sin(uTime * .5 + aSeed * 9.7)) * uDrift * uScale * .006;
  vec3 o = orbitProject(p); gl_Position = vec4(o.xy, 0., 1.); gl_PointSize = max(uSize * o.z, uFloor);
  float dz = clamp(orbitDepth(p) / uScale * .5 + .5, 0., 1.); vS = aShade * mix(1., mix(.5, 1.1, dz), uDepthShade); }`;
  const FS = `precision mediump float; varying float vS; uniform vec3 uC0, uC1, uC2; uniform float uAlpha, uRim;
void main() { float d = length(gl_PointCoord - .5) * 2.; if (d > 1.) discard; float a = 1. - smoothstep(1. - uRim, 1., d);
  vec3 c = vS > .5 ? mix(uC1, uC0, clamp((vS - .5) * 2., 0., 1.)) : mix(uC2, uC1, clamp(vS * 2., 0., 1.)); a *= uAlpha; gl_FragColor = vec4(c * a, a); }`;
  const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; };
  const pg = gl.createProgram(); gl.attachShader(pg, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pg, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pg); if (!gl.getProgramParameter(pg, gl.LINK_STATUS)) throw new Error("particle-image-solid: " + gl.getProgramInfoLog(pg)); gl.useProgram(pg);
  const U = (n) => gl.getUniformLocation(pg, n), orbit = createOrbit(root, k, gl, pg);
  const cur = new Float32Array(N * 3), vel = new Float32Array(N * 3), seed = new Float32Array(N), stiff = new Float32Array(N), delay = new Float32Array(N);
  let tgt = sets[0].pos, set = 0;
  for (let i = 0; i < N; i++) { seed[i] = Math.random(); stiff[i] = .6 + .4 * Math.random(); }
  if (k["intro-scatter"] && !reduced) for (let i = 0; i < N * 3; i++) cur[i] = (Math.random() - .5) * 3.2; else cur.set(tgt);
  const buf = (data, loc, size) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW); const l = gl.getAttribLocation(pg, loc); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, size, gl.FLOAT, false, 0, 0); return b; };
  const bPos = buf(cur, "aPos", 3), bShade = buf(sets[0].shade, "aShade", 1); buf(seed, "aSeed", 1);
  let W = 0, H = 0, scale = 1, dpr = 1;
  function resize() { dpr = Math.min(2, devicePixelRatio || 1); W = root.clientWidth; H = root.clientHeight; cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); gl.viewport(0, 0, cv.width, cv.height); scale = Math.min(W, H) * k.fill * .5; orbit.resize(W, H); }
  resize();
  // pointer, in px relative to the root, with an averaged velocity
  const P = { x: 0, y: 0, vx: 0, vy: 0, inside: false, at: 0 };
  const move = (x, y) => { const r = root.getBoundingClientRect(), nx = x - r.left, ny = y - r.top, now = performance.now(), dt = Math.max(8, now - P.at); if (P.at) { P.vx = P.vx * .5 + (nx - P.x) / dt * .5; P.vy = P.vy * .5 + (ny - P.y) / dt * .5; } P.x = nx; P.y = ny; P.at = now; P.inside = nx >= 0 && ny >= 0 && nx <= W && ny <= H; };
  if (!reduced) {
    root.addEventListener("pointermove", (e) => { if (e.pointerType === "touch" && !k["touch-push"]) return; move(e.clientX, e.clientY); kick(); }, { signal: ac.signal, passive: true });
    root.addEventListener("pointerleave", () => { P.inside = false; kick(); }, { signal: ac.signal, passive: true });
  }
  let moving = true, t = 0, last = performance.now(), raf = 0, visible = true, idleT = 0;
  function advance(dir = 1) {
    if (sets.length < 2) return; set = (set + dir + sets.length) % sets.length; tgt = sets[set].pos; gl.bindBuffer(gl.ARRAY_BUFFER, bShade); gl.bufferData(gl.ARRAY_BUFFER, sets[set].shade, gl.DYNAMIC_DRAW);
    const sp = k["spring-speed"]; for (let i = 0; i < N; i++) {
      const m = k.transition; delay[i] = m === "sweep" ? (sets[set].xs[i] + 1) * .45 / sp : m === "dust" ? Math.random() * 1.1 / sp : Math.random() * .12;
      const j = i * 3; if (m === "burst") { const x = cur[j], y = cur[j + 1], l = Math.hypot(x, y) || 1, f = (2.5 + Math.random() * 6.5) * sp; vel[j] += x / l * f; vel[j + 1] += y / l * f; vel[j + 2] += (Math.random() - .5) * f; }
      else if (m === "dust") { const a = Math.random() * 6.283, f = 2 * sp; vel[j] += Math.cos(a) * f; vel[j + 1] += Math.sin(a) * f; } else { vel[j] += .8 * sp; vel[j + 1] -= .6 * sp; }
    } moving = true; idleT = 0; kick();
  }
  if (k.advance === "click" || k.advance === "both") root.addEventListener("click", () => advance(1), { signal: ac.signal });
  function step(dt) {
    const sp = k["spring-speed"], K = 6.5 * 6.5 * sp * sp, push = k["cursor-push"] * (P.inside ? 1 : 0); let maxv = 0;
    let R = null, cw = 0, ch = 0; if (push > 0) { R = orbit.matrix(); cw = W / 2; ch = H / 2; }
    const rad = k["push-radius"], lean = k["push-velocity-lean"] / 1000;
    for (let i = 0; i < N; i++) {
      if (delay[i] > 0) { delay[i] -= dt; continue; }
      const j = i * 3, L = stiff[i], a = 2 * Math.sqrt(L * K) * .9; let tx = tgt[j], ty = tgt[j + 1], tz = tgt[j + 2];
      if (R) { const x = cur[j] * scale, y = cur[j + 1] * scale, z = cur[j + 2] * scale, qx = R[0] * x + R[3] * y + R[6] * z, qy = R[1] * x + R[4] * y + R[7] * z, qz = R[2] * x + R[5] * y + R[8] * z, kk = orbit.cam / Math.max(orbit.cam - qz, 1), sx = cw + qx * kk, sy = ch - qy * kk, dx = sx - P.x, dy = sy - P.y, d = Math.hypot(dx, dy);
        if (d < rad) { const f = (1 - d / rad) ** 2 * push * rad / scale, cl = (v) => Math.max(-1.5, Math.min(1.5, v)), ux = (dx / (d || 1) + cl(P.vx * lean)) * f, uy = (-dy / (d || 1) - cl(P.vy * lean)) * f; tx += R[0] * ux + R[1] * uy; ty += R[3] * ux + R[4] * uy; tz += R[6] * ux + R[7] * uy; } }
      for (let c = 0; c < 3; c++) { const ac2 = ((c === 0 ? tx : c === 1 ? ty : tz) - cur[j + c]) * K * L - vel[j + c] * a; vel[j + c] += ac2 * dt; cur[j + c] += vel[j + c] * dt; const v = Math.abs(vel[j + c]) * scale; if (v > maxv) maxv = v; }
    }
    return maxv > 4 || push > 0;
  }
  const listeners = new Set();
  function draw() {
    const additive = k.blend === "always-additive" || (k.blend === "additive-while-moving" && moving);
    gl.clearColor(ground[0], ground[1], ground[2], 1); gl.clear(gl.COLOR_BUFFER_BIT); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, additive ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA);
    gl.uniform1f(U("uScale"), scale); gl.uniform1f(U("uSize"), k["point-size"] * dpr); gl.uniform1f(U("uTime"), t); gl.uniform1f(U("uDrift"), reduced ? 0 : k["idle-drift"]); gl.uniform1f(U("uDepthShade"), k["depth-shade"] ? 1 : 0);
    gl.uniform3fv(U("uC0"), hex(k["colour-high"])); gl.uniform3fv(U("uC1"), hex(k["colour-mid"])); gl.uniform3fv(U("uC2"), hex(k["colour-low"])); gl.uniform1f(U("uAlpha"), moving ? k["alpha-moving"] : k["alpha-rest"]); gl.uniform1f(U("uRim"), k["rim-softness"]);
    orbit.upload(); gl.drawArrays(gl.POINTS, 0, N); listeners.forEach((f) => f());
  }
  function frame(now) {
    raf = 0; const dt = Math.min(k["dt-cap"], (now - last) / 1000); last = now; t += dt;
    const turning = orbit.tick(dt, P);
    if (moving || P.inside) { moving = step(dt); gl.bindBuffer(gl.ARRAY_BUFFER, bPos); gl.bufferSubData(gl.ARRAY_BUFFER, 0, cur); }
    if (!P.inside && (k.advance === "timer" || k.advance === "both") && sets.length > 1) { idleT += dt; if (idleT > k.interval) advance(1); }
    draw();
    if (visible && !reduced && (moving || turning || k["idle-drift"] > 0 || listeners.size)) raf = requestAnimationFrame(frame);
  }
  const kick = () => { if (!raf && visible) { last = performance.now(); raf = requestAnimationFrame(frame); } };
  let io; if (k["gate-offscreen"]) { io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) kick(); }); io.observe(root); }
  let rT; addEventListener("resize", () => { clearTimeout(rT); rT = setTimeout(() => { resize(); draw(); }, 120); }, { signal: ac.signal, passive: true });
  if (reduced) { cur.set(tgt); gl.bindBuffer(gl.ARRAY_BUFFER, bPos); gl.bufferSubData(gl.ARRAY_BUFFER, 0, cur); moving = false; draw(); } else kick();
  const source = {
    get count() { return N; }, get width() { return W; }, get height() { return H; },
    world(i) { return [cur[i * 3], cur[i * 3 + 1], cur[i * 3 + 2]]; },
    project(x, y, z) { return orbit.project(x * scale, y * scale, z * scale); },
    onFrame(f) { listeners.add(f); kick(); return () => listeners.delete(f); }, box: root,
  };
  return { ok: true, source, next() { advance(1); }, prev() { advance(-1); }, get index() { return set; },
    update(n) { const rebuild = ["images", "points", "form", "boundary-share", "wall-depth", "alpha-cut", "mask-blur"].some((x) => x in n); Object.assign(k, n); orbit.set(k); resize();
      if (rebuild) Promise.all(k.images.map((im) => sample(im, N, k))).then((s) => { sets.splice(0, sets.length, ...s); set = Math.min(set, sets.length - 1); tgt = sets[set].pos; gl.bindBuffer(gl.ARRAY_BUFFER, bShade); gl.bufferData(gl.ARRAY_BUFFER, sets[set].shade, gl.DYNAMIC_DRAW); moving = true; kick(); });
      else { moving = true; kick(); } },
    destroy() { ac.abort(); io?.disconnect(); cancelAnimationFrame(raf); orbit.destroy(); gl.getExtension("WEBGL_lose_context")?.loseContext(); cv.remove(); } };
}
