// library/features/pinhole-shader-orbit/feature.js
// A camera with no scene graph: one rotation matrix and one perspective divide in the vertex shader. The pointer's place
// over the box sets yaw and pitch, eased with an exponential decay; at rest it falls back to a three-quarter pose with a
// slow drift. The same matrix and focal length project points in JS, so an overlay can sit exactly on a point that
// lives only in a buffer. Use createOrbit + orbitGLSL inside another WebGL module (particle-image-solid does), or
// mount() for a standalone point figure with labels pinned to it. Raw WebGL 1, no library; code ours (studied: fr-umbra).

export const defaults = {
  focal: 1.8, "rest-yaw": 12, "rest-pitch": -24, "pointer-range": 40, decay: 10, roll: 0, "idle-drift-deg-per-s": 2,
  "auto-turn": "none", "point-size-floor": 1, "pointer-in-bounds": "box", "reduced-motion-pose": "rest-pose", // none | spin ; box | window
  // standalone figure
  figure: "torus", "point-count": 24000, "point-size": 1.6, colour: "#ffffff", ground: "#0a0a0a", labels: 6, "label-face": "12px Inter, system-ui, sans-serif", "label-tracking": 0.08,
};
export const orbitGLSL = `uniform mat3 uRot; uniform float uCam; uniform vec2 uView; uniform float uFloor;
vec3 orbitProject(vec3 p) { vec3 q = uRot * p; float k = uCam / max(uCam - q.z, 1.0); return vec3(q.x * k / (uView.x * .5), q.y * k / (uView.y * .5), k); }
float orbitDepth(vec3 p) { return (uRot * p).z; }`;
const D = Math.PI / 180;

export function createOrbit(root, k, gl, pg) {
  for (const key in defaults) if (!(key in k)) k[key] = defaults[key];
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches, m = new Float32Array(9);
  let W = 1, H = 1, yaw = k["rest-yaw"], pitch = k["rest-pitch"], t = 0, spin = 0, gx = -2, gy = -2;
  const onWin = (e) => { gx = e.clientX / innerWidth * 2 - 1; gy = e.clientY / innerHeight * 2 - 1; };
  if (k["pointer-in-bounds"] === "window") addEventListener("pointermove", onWin, { passive: true });
  function build() { const cy = Math.cos(yaw * D), sy = Math.sin(yaw * D), cp = Math.cos(pitch * D), sp = Math.sin(pitch * D), cr = Math.cos(k.roll * D), sr = Math.sin(k.roll * D);
    // R = Rx(pitch) * Ry(yaw) * Rz(roll), stored column-major
    const a = [cy * cr, sr, -sy * cr], b = [-cy * sr, cr, sy * sr], c = [sy, 0, cy];
    const rx = (v) => [v[0], cp * v[1] - sp * v[2], sp * v[1] + cp * v[2]]; const A = rx(a), B = rx(b), C = rx(c);
    m.set([A[0], A[1], A[2], B[0], B[1], B[2], C[0], C[1], C[2]]); }
  build();
  const o = {
    cam: 1, resize(w, h) { W = w; H = h; o.cam = k.focal * Math.max(w, h); },
    tick(dt, P) {
      t += dt; let nx = 0, ny = 0, on = false;
      if (k["pointer-in-bounds"] === "window" && gx > -2) { nx = gx; ny = gy; on = true; } else if (P?.inside) { nx = P.x / W * 2 - 1; ny = P.y / H * 2 - 1; on = true; }
      if (reduced) { yaw = k["rest-yaw"]; pitch = k["rest-pitch"]; build(); return false; }
      if (k["auto-turn"] === "spin") spin += dt * k["idle-drift-deg-per-s"] * 6;
      const drift = Math.sin(t * .23) * k["idle-drift-deg-per-s"] * 3, wy = k["rest-yaw"] + spin + (on ? nx * k["pointer-range"] : drift), wp = k["rest-pitch"] + (on ? ny * k["pointer-range"] * .6 : drift * .4);
      const e = 1 - Math.exp(-dt * k.decay * .35); yaw += (wy - yaw) * e; pitch += (wp - pitch) * e; build();
      return Math.abs(wy - yaw) + Math.abs(wp - pitch) > .02;
    },
    matrix: () => m,
    project(x, y, z) { const qx = m[0] * x + m[3] * y + m[6] * z, qy = m[1] * x + m[4] * y + m[7] * z, qz = m[2] * x + m[5] * y + m[8] * z, kk = o.cam / Math.max(o.cam - qz, 1); return { x: W / 2 + qx * kk, y: H / 2 - qy * kk, z: qz, k: kk }; },
    upload() { if (!gl) return; gl.uniformMatrix3fv(gl.getUniformLocation(pg, "uRot"), false, m); gl.uniform1f(gl.getUniformLocation(pg, "uCam"), o.cam); gl.uniform2f(gl.getUniformLocation(pg, "uView"), W, H); gl.uniform1f(gl.getUniformLocation(pg, "uFloor"), k["point-size-floor"]); },
    set(n) { Object.assign(k, n); o.resize(W, H); build(); },
    destroy() { removeEventListener("pointermove", onWin); },
  };
  return o;
}

// Standalone: a point figure turned by the pointer, with a few labels kept on its points by the same projection.
export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs }, ac = new AbortController(), reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (getComputedStyle(root).position === "static") root.style.position = "relative";
  const cv = document.createElement("canvas"), hud = document.createElement("canvas"); [cv, hud].forEach((c) => { c.setAttribute("aria-hidden", "true"); c.style.cssText = "position:absolute;inset:0;width:100%;height:100%;pointer-events:none"; root.append(c); });
  const gl = cv.getContext("webgl", { antialias: false, depth: false }), c2 = hud.getContext("2d"); if (!gl) return { ok: false, update() {}, destroy() {} };
  const VS = `attribute vec3 aPos; uniform float uSize, uScale; ${orbitGLSL} varying float vZ; void main() { vec3 o = orbitProject(aPos * uScale); gl_Position = vec4(o.xy, 0., 1.); gl_PointSize = max(uSize * o.z, uFloor); vZ = orbitDepth(aPos); }`;
  const FS = `precision mediump float; uniform vec3 uCol; varying float vZ; void main() { float d = length(gl_PointCoord - .5) * 2.; if (d > 1.) discard; float a = (1. - smoothstep(.6, 1., d)) * mix(.35, 1., clamp(vZ * .6 + .5, 0., 1.)); gl_FragColor = vec4(uCol * a, a); }`;
  const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); return o; };
  const pg = gl.createProgram(); gl.attachShader(pg, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pg, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pg); gl.useProgram(pg);
  const orbit = createOrbit(root, k, gl, pg); let pts, n = 0;
  function figure() { n = k["point-count"]; pts = new Float32Array(n * 3); for (let i = 0; i < n; i++) { const u = Math.random() * 6.283, v = Math.random() * 6.283; let x, y, z;
      if (k.figure === "sphere") { const zz = Math.random() * 2 - 1, r = Math.sqrt(1 - zz * zz); x = r * Math.cos(u) * .8; y = r * Math.sin(u) * .8; z = zz * .8; }
      else if (k.figure === "cube") { const f = (Math.random() * 6) | 0, a = Math.random() * 2 - 1, b = Math.random() * 2 - 1, s = f % 2 ? .6 : -.6; [x, y, z] = f < 2 ? [s, a * .6, b * .6] : f < 4 ? [a * .6, s, b * .6] : [a * .6, b * .6, s]; }
      else { x = (0.62 + 0.24 * Math.cos(v)) * Math.cos(u); y = (0.62 + 0.24 * Math.cos(v)) * Math.sin(u); z = 0.24 * Math.sin(v); }
      pts.set([x, y, z], i * 3); }
    const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, pts, gl.STATIC_DRAW); const l = gl.getAttribLocation(pg, "aPos"); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 3, gl.FLOAT, false, 0, 0); }
  figure();
  let W = 0, H = 0, dpr = 1, scale = 1; const P = { x: 0, y: 0, inside: false };
  function resize() { dpr = Math.min(2, devicePixelRatio || 1); W = root.clientWidth; H = root.clientHeight; [cv, hud].forEach((c) => { c.width = W * dpr; c.height = H * dpr; }); gl.viewport(0, 0, cv.width, cv.height); scale = Math.min(W, H) * .4; orbit.resize(W, H); }
  resize();
  root.addEventListener("pointermove", (e) => { const r = root.getBoundingClientRect(); P.x = e.clientX - r.left; P.y = e.clientY - r.top; P.inside = true; }, { signal: ac.signal, passive: true });
  root.addEventListener("pointerleave", () => (P.inside = false), { signal: ac.signal });
  const picks = Array.from({ length: 24 }, () => (Math.random() * n) | 0), sgn = (v) => (v < 0 ? "-" : "+") + Math.abs(v).toFixed(2);
  let last = performance.now(), raf = 0;
  function frame(now) {
    const dt = Math.min(.033, (now - last) / 1000); last = now; orbit.tick(dt, P);
    const g = (h) => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255], bg = g(k.ground);
    gl.clearColor(bg[0], bg[1], bg[2], 1); gl.clear(gl.COLOR_BUFFER_BIT); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.uniform1f(gl.getUniformLocation(pg, "uSize"), k["point-size"] * dpr); gl.uniform1f(gl.getUniformLocation(pg, "uScale"), scale); gl.uniform3fv(gl.getUniformLocation(pg, "uCol"), g(k.colour)); orbit.upload(); gl.drawArrays(gl.POINTS, 0, n);
    c2.setTransform(dpr, 0, 0, dpr, 0, 0); c2.clearRect(0, 0, W, H); c2.font = k["label-face"]; c2.fillStyle = c2.strokeStyle = k.colour; c2.lineWidth = 1; if ("letterSpacing" in c2) c2.letterSpacing = k["label-tracking"] + "em";
    picks.slice(0, k.labels).forEach((i, j) => { const x = pts[i * 3], y = pts[i * 3 + 1], z = pts[i * 3 + 2], p = orbit.project(x * scale, y * scale, z * scale); c2.strokeRect(p.x - 4, p.y - 4, 8, 8); c2.fillText(`${String(j + 1).padStart(2, "0")} ${sgn(x)} ${sgn(y)} ${sgn(z)}`, p.x + 10, p.y + 4); });
    if (!reduced) raf = requestAnimationFrame(frame);
  }
  raf = requestAnimationFrame(frame);
  addEventListener("resize", resize, { signal: ac.signal, passive: true });
  return { ok: true, orbit, update(nk) { const re = "figure" in nk || "point-count" in nk; Object.assign(k, nk); orbit.set(k); if (re) figure(); }, destroy() { ac.abort(); cancelAnimationFrame(raf); orbit.destroy(); cv.remove(); hud.remove(); } };
}
