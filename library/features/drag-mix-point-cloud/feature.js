// library/features/drag-mix-point-cloud/feature.js
// Thousands of points hold a shape (a word, a mark or a picture, sampled by us) and the hand stirs them: the pointer
// pushes a small stable-fluids grid (inject, diffuse, advect, project) and every point rides it, then eases home. Each
// point carries its own colour, so a picture can be mixed like paint. Other features move the homes through onFrame().
// Our own build of the technique read in library/sources/sites/newmix.yaml (study only). The fluid step follows the
// published stable-fluids method (J. Stam, 1999), written here from the paper's description. three.js (MIT) draws it.
import { CDN, reducedMotion } from "../../demo-kit/kit.js";

export const defaults = {
  "point-count": 9000, "point-count-phone": 2600,
  "point-size": 2,                      // CSS px
  "size-spread": 0.5,                   // 0 = every point the same size
  "point-colour": "#ffffff",
  "palette": [],                        // two or more colours run through the points
  "palette-by": "x",                    // | y | radius | random
  "colour-mix-uniform": true, "colour-mix-pair": ["#ffffff", "#000000"], // without a palette the cloud crosses this pair
  "speed-colour": "", "speed-tint": 0,  // moving points lean to this colour
  "soft-edge": "round-falloff",         // | hard-square | ring
  "per-point-alpha": true,
  "force-radius": 120, "pointer-force": 1, "hover-force": 0.6, // px; a dragged pointer, and a passing one as a share of it
  "grid-cell-size": 36, "pressure-decay": 0.97, // the fluid's cells in px; how long a swirl lives
  "friction": 0.82, "return-rate": 2.2, // how heavy a point is; how fast it comes home, 0 = it stays where you left it
  "modes": "combined", "mode-weights": "drift 0.6, breath 0.3, wind 0", // idle motion: drift, breath, wind, wave, spiral
  "idle-motion": true,
  "scatter-jitter": 0,
  "drag-affordance": "label-plus-icon", // | icon-only | cursor-ring | none
  "affordance-text": "drag to mix", "affordance-tone": "#a4a4a4",
  "touch-drag": "drag-on-hero-only",    // | pan-y (a vertical swipe still scrolls the page)
  "park-when-hidden": true, "frame-rate-cap": 120,
  "entrance": "gather-from-noise",      // | rise-from-baseline | fade-in | none
  "entrance-seconds": 1.8,
  "background-colour": "#000000",       // or "transparent"
  "trail-alpha": 0,                     // 0..1 how much of the last frame stays (needs a background colour)
};
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const lerpExp = (rate, dt) => 1 - Math.exp(-clamp(rate, 0, 40) * clamp(dt, 0, 0.1));
const ease3 = p => 1 - (1 - clamp(p, 0, 1)) ** 3, rgb = h => { const n = parseInt(String(h).replace("#", ""), 16); return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; };
const norm = (base, over) => { const o = {}; for (const key in over) { const d = key.replace(/[A-Z]/g, c => "-" + c.toLowerCase()); o[d in base ? d : key] = over[key]; } return { ...base, ...o }; };

// ---- sampling. Every sampler answers { positions: [x, y, ...] around the centre, y down, colours?: [r, g, b, ...] 0..1 }
function harvest(data, cw, ch, step, fill, scale, colour) {
  const on = (x, y) => x >= 0 && y >= 0 && x < cw && y < ch && data[(y * cw + x) * 4 + 3] > 127, pos = [], col = [];
  for (let y = 0; y < ch; y += step) for (let x = 0; x < cw; x += step) {
    if (!on(x, y)) continue; const edge = !on(x + step, y) || !on(x - step, y) || !on(x, y + step) || !on(x, y - step);
    if (!edge && Math.random() >= fill) continue; pos.push((x - cw / 2) * scale, (y - ch / 2) * scale); if (colour) { const i = (y * cw + x) * 4; col.push(data[i] / 255, data[i + 1] / 255, data[i + 2] / 255); }
  }
  return { positions: new Float32Array(pos), colours: colour ? new Float32Array(col) : null, width: cw * scale, height: ch * scale };
}
const board = (w, h) => { const c = document.createElement("canvas"); c.width = Math.ceil(w); c.height = Math.ceil(h); return c.getContext("2d", { willReadFrequently: true }); };
export async function sampleText({ text = "", font = "", tracking = -0.02, step = 4, fill = 0.35, size = 200, lines = 0, weight = 700, leading = 0.8, indent = [] } = {}) { // indent: per row, in em, from the centre
  let rows = Array.isArray(text) ? text : String(text).split("\n"); if (lines > 0) rows = rows.slice(0, lines);
  const fam = (font || getComputedStyle(document.documentElement).getPropertyValue("--font-display") || "system-ui").trim(), px = Math.max(10, Math.round(size / rows.length)), face = `${weight} ${px}px ${fam}`;
  try { await document.fonts.load(face, rows.join("")); await document.fonts.ready; } catch {}
  const m = board(1, 1); m.font = face; m.letterSpacing = tracking * px + "px"; const W = Math.max(...rows.map(r => m.measureText(r).width)) + px * (.4 + 2 * Math.max(0, ...indent.map(Math.abs))), H = px * (leading * (rows.length - 1) + 1.5), g = board(W, H);
  g.font = face; g.letterSpacing = tracking * px + "px"; g.textAlign = "center"; g.textBaseline = "middle"; rows.forEach((r, i) => g.fillText(r, W / 2 + (indent[i] || 0) * px, H / 2 + (i - (rows.length - 1) / 2) * px * leading));
  return harvest(g.getImageData(0, 0, g.canvas.width, g.canvas.height).data, g.canvas.width, g.canvas.height, step, fill, 1);
}
export function samplePath({ d = "", step = 4, fill = 0.35, size = 200, viewBox = [0, 0, 34, 34] } = {}) {
  const [vx, vy, vw, vh] = viewBox, s = size / Math.max(vw, vh), g = board(vw * s + 8, vh * s + 8); g.translate(4 - vx * s, 4 - vy * s); g.scale(s, s); g.fill(new Path2D(d));
  return harvest(g.getImageData(0, 0, g.canvas.width, g.canvas.height).data, g.canvas.width, g.canvas.height, step, fill, 1);
}
export async function sampleImage({ src, step = 3, fill = 1, size = 420 } = {}) { // an alpha cut-out keeps its own colours
  const im = new Image(); im.crossOrigin = "anonymous"; im.src = src; await im.decode(); const s = size / Math.max(im.naturalWidth, im.naturalHeight), g = board(im.naturalWidth * s, im.naturalHeight * s); g.drawImage(im, 0, 0, g.canvas.width, g.canvas.height);
  return harvest(g.getImageData(0, 0, g.canvas.width, g.canvas.height).data, g.canvas.width, g.canvas.height, step, fill, 1, true);
}
export function fitLayout(s, { w = Infinity, h = Infinity, x = 0, y = 0 } = {}) { // centres the points in a w x h box, in place
  const p = s.positions; let a = Infinity, b = -Infinity, c = Infinity, d = -Infinity; for (let i = 0; i < p.length; i += 2) { a = Math.min(a, p[i]); b = Math.max(b, p[i]); c = Math.min(c, p[i + 1]); d = Math.max(d, p[i + 1]); }
  const k = Math.min(w / Math.max(1, b - a), h / Math.max(1, d - c)); for (let i = 0; i < p.length; i += 2) { p[i] = (p[i] - (a + b) / 2) * k + x; p[i + 1] = (p[i + 1] - (c + d) / 2) * k + y; } return s;
}

const MODES = { drift: (n, t) => [Math.sin(t * .7 + n * 63) * 6, Math.cos(t * .57 + n * 51) * 6], wind: (n, t, x, y) => [Math.sin(t * .8 + y * .012) * 14, Math.sin(t * .5 + x * .004 + n) * 6], breath: (n, t, x, y) => { const r = Math.hypot(x, y) || 1, s = Math.sin(t * .9) * 10; return [x / r * s, y / r * s]; }, spiral: (n, t, x, y) => { const s = Math.sin(t * .5) * .06; return [-y * s, x * s]; }, wave: (n, t, x) => [0, Math.sin(x * .012 + t * 1.4) * 14] };
const weightsOf = s => { const w = {}; for (const part of String(s).split(",")) { const m = part.trim().match(/^([a-z-]+)\s+(-?[\d.]+)$/i); if (m && MODES[m[1]]) w[m[1]] = +m[2]; } return w; };
const VERT = `attribute vec3 aColor; attribute float aAlpha, aSize, aSpeed; uniform float uSize; varying vec3 vC; varying float vA, vS;
void main(){ vC = aColor; vA = aAlpha; vS = aSpeed; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_PointSize = uSize * aSize; }`;
const FRAG = `precision highp float; uniform vec3 uA, uB, uSpeedC; uniform float uMix, uOwn, uEdge, uTint; varying vec3 vC; varying float vA, vS;
void main(){ float d = length(gl_PointCoord - 0.5), a = 1.0; if (uEdge < 0.5) a = smoothstep(0.5, 0.3, d); else if (uEdge > 1.5) a = smoothstep(0.5, 0.42, d) * smoothstep(0.22, 0.3, d); if (a < 0.01) discard;
vec3 c = mix(mix(uA, uB, uMix), vC, uOwn); c = mix(c, uSpeedC, clamp(vS * uTint, 0.0, 1.0)); gl_FragColor = vec4(c, a * vA); }`;

export async function mount(root, knobs = {}) {
  const k = norm(defaults, knobs), host = root?.nodeType === 1 ? root : document.body;
  const canvas = document.createElement("canvas"); canvas.className = "drag-mix-point-cloud-stage"; canvas.setAttribute("aria-hidden", "true"); host.append(canvas);
  if (getComputedStyle(host).position === "static") host.style.position = "relative";
  let THREE, renderer; try { THREE = await import(CDN.three); renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: false, preserveDrawingBuffer: true }); renderer.outputColorSpace = THREE.LinearSRGBColorSpace; } catch { renderer = null; }
  if (!renderer) { canvas.remove(); const plate = document.createElement("div"); plate.className = "drag-mix-point-cloud-plate"; plate.textContent = k["affordance-text"]; host.append(plate); window.jevCloud = { webgl: false, state: "no-webgl" }; return { state: "no-webgl", update() {}, setLayout() {}, setColourMix() {}, onFrame: () => () => {}, park() {}, resume() {}, destroy: () => plate.remove() }; }
  const dpr = Math.min(devicePixelRatio || 1, 2); renderer.setPixelRatio(dpr); renderer.autoClear = false;
  const scene = new THREE.Scene(), cam = new THREE.OrthographicCamera(-1, 1, -1, 1, -10, 10), veil = new THREE.Scene();
  const U = { uSize: { value: 2 }, uA: { value: new THREE.Vector3() }, uB: { value: new THREE.Vector3() }, uSpeedC: { value: new THREE.Vector3(1, 1, 1) }, uMix: { value: 0 }, uOwn: { value: 0 }, uEdge: { value: 0 }, uTint: { value: 0 } };
  const mat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: U, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide });
  const veilMat = new THREE.MeshBasicMaterial({ transparent: true, depthTest: false, side: THREE.DoubleSide }); veil.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), veilMat)); const veilCam = new THREE.OrthographicCamera(-1, 1, 1, -1, -1, 1);
  let w = 1, h = 1, f = null, geo = null, pts = null, gw = 0, gh = 0, cell = 36, u, v, u0, v0, pr, dv, weights = weightsOf(k["mode-weights"]), layout = null, mixV = 0, parked = false, raf = 0, last = performance.now(), t0 = last, dead = false; const hooks = [];
  const ptr = { x: 0, y: 0, px: 0, py: 0, vx: 0, vy: 0, down: false, over: false, seen: false };

  function size() {
    w = Math.max(1, host.clientWidth || innerWidth); h = Math.max(1, host.clientHeight || innerHeight); renderer.setSize(w, h, false); Object.assign(cam, { left: -w / 2, right: w / 2, top: -h / 2, bottom: h / 2 }); cam.updateProjectionMatrix();
    cell = Math.max(12, k["grid-cell-size"]); gw = Math.ceil(w / cell) + 2; gh = Math.ceil(h / cell) + 2; [u, v, u0, v0, pr, dv] = Array.from({ length: 6 }, () => new Float32Array(gw * gh));
  }
  function build() {
    size(); const N = Math.round(clamp(k[innerWidth < 700 ? "point-count-phone" : "point-count"], 50, 80000)), F = () => new Float32Array(N);
    if (pts) { scene.remove(pts); geo.dispose(); }
    f = { count: N, hx: F(), hy: F(), ax: F(), ay: F(), px: F(), py: F(), vx: F(), vy: F(), n: F(), base: F(), stagger: F(), buf: new Float32Array(N * 3), alpha: F(), size: F(), speed: F(), col: new Float32Array(N * 3) };
    const R = Math.min(w, h) * .36;
    for (let i = 0; i < N; i++) { const a = Math.random() * 6.2832, r = Math.sqrt(Math.random()) * R; f.ax[i] = Math.cos(a) * r; f.ay[i] = Math.sin(a) * r; f.n[i] = Math.random(); f.base[i] = k["per-point-alpha"] ? .45 + Math.random() * .55 : 1; f.size[i] = 1 - k["size-spread"] * Math.random() * .8; f.stagger[i] = Math.random(); }
    geo = new THREE.BufferGeometry(); for (const [n, arr, s] of [["position", f.buf, 3], ["aColor", f.col, 3], ["aAlpha", f.alpha, 1], ["aSize", f.size, 1], ["aSpeed", f.speed, 1]]) geo.setAttribute(n, new THREE.BufferAttribute(arr, s).setUsage(THREE.DynamicDrawUsage));
    pts = new THREE.Points(geo, mat); pts.frustumCulled = false; scene.add(pts);
    if (layout) lay(layout.positions, layout.colours); else { f.hx.set(f.ax); f.hy.set(f.ay); paint(); }
    for (let i = 0; i < N; i++) { const noise = !reducedMotion && k.entrance === "gather-from-noise"; f.px[i] = noise ? (Math.random() - .5) * w * 1.1 : f.hx[i]; f.py[i] = noise ? (Math.random() - .5) * h * 1.1 : !reducedMotion && k.entrance === "rise-from-baseline" ? h / 2 + Math.random() * 60 : f.hy[i]; }
    t0 = performance.now();
    window.jevCloud = Object.assign(window.jevCloud || {}, { fields: f, hooks, webgl: true });
  }
  function lay(pos, colours) {
    const m = pos.length / 2; if (!m) return; layout = { positions: pos, colours }; // an even, shuffled share of the sample for every point
    const off = Math.floor(Math.random() * m), g = m > 1 ? (() => { let s = Math.floor(m * .6180339); const gcd = (a, b) => b ? gcd(b, a % b) : a; while (gcd(s, m) !== 1) s++; return s; })() : 1;
    for (let i = 0; i < f.count; i++) { const j = (off + i * g) % m, jit = i >= m ? 1.6 : 0; f.ax[i] = f.hx[i] = pos[j * 2] + (f.n[i] - .5) * jit; f.ay[i] = f.hy[i] = pos[j * 2 + 1] + (Math.random() - .5) * jit; if (colours) f.col.set([colours[j * 3], colours[j * 3 + 1], colours[j * 3 + 2]], i * 3); }
    paint();
  }
  function paint() { // what each point is made of
    const P = (k.palette || []).map(rgb); if (P.length > 1) { let X = 1, Y = 1; for (let i = 0; i < f.count; i++) { X = Math.max(X, Math.abs(f.ax[i])); Y = Math.max(Y, Math.abs(f.ay[i])); } const by = k["palette-by"];
      for (let i = 0; i < f.count; i++) { const t = clamp(by === "x" ? f.ax[i] / X / 2 + .5 : by === "y" ? f.ay[i] / Y / 2 + .5 : by === "radius" ? Math.hypot(f.ax[i] / X, f.ay[i] / Y) : f.n[i], 0, .9999) * (P.length - (by === "random" ? 0 : 1)), j = Math.floor(t), a = P[j], b = P[Math.min(P.length - 1, j + 1)], q = by === "random" ? 0 : t - j; for (let c = 0; c < 3; c++) f.col[i * 3 + c] = a[c] + (b[c] - a[c]) * q; } }
    U.uOwn.value = P.length > 1 || layout?.colours ? 1 : 0; geo.attributes.aColor.needsUpdate = true;
  }
  function dress() {
    U.uSize.value = clamp(k["point-size"], .3, 40) * dpr; const pair = k["colour-mix-uniform"] ? k["colour-mix-pair"] : [k["point-colour"], k["point-colour"]]; U.uA.value.set(...rgb(pair[0])); U.uB.value.set(...rgb(pair[1]));
    if (k["speed-colour"]) U.uSpeedC.value.set(...rgb(k["speed-colour"])); U.uTint.value = k["speed-colour"] ? k["speed-tint"] : 0; U.uEdge.value = { "hard-square": 1, ring: 2 }[k["soft-edge"]] || 0;
    const bg = k["background-colour"]; if (bg === "transparent") renderer.setClearColor(0, 0); else { const c = rgb(bg); renderer.setClearColor(new THREE.Color().setRGB(...c, THREE.LinearSRGBColorSpace), 1); veilMat.color.setRGB(...c, THREE.LinearSRGBColorSpace); }
    weights = weightsOf(k["mode-weights"]); host.style.touchAction = k["touch-drag"] === "pan-y" ? "pan-y" : "pinch-zoom"; affordance();
  }
  let aff = null, ring = null;
  function affordance() {
    aff?.remove(); ring?.remove(); aff = ring = null; const m = k["drag-affordance"]; if (m === "none") return;
    if (m === "cursor-ring") { ring = document.createElement("i"); ring.className = "drag-mix-point-cloud-ring"; ring.style.cssText = `--d:${k["force-radius"] * 2}px;--affordance-tone:${k["affordance-tone"]}`; ring.setAttribute("aria-hidden", "true"); host.append(ring); return; }
    aff = document.createElement("div"); aff.className = "drag-mix-point-cloud-affordance"; aff.style.setProperty("--affordance-tone", k["affordance-tone"]); aff.innerHTML = `<svg viewBox="0 0 40 16" aria-hidden="true"><path d="M3 8h34M10 3.2 4 8l6 4.8M30 3.2 36 8l-6 4.8" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>${m === "label-plus-icon" ? "<span></span>" : ""}`; if (m === "label-plus-icon") aff.lastChild.textContent = k["affordance-text"]; host.append(aff);
  }
  // ---- the fluid: diffuse, advect, project, on cells of grid-cell-size
  const at = (a, x, y) => { x = clamp(x, 0, gw - 1.001); y = clamp(y, 0, gh - 1.001); const i = x | 0, j = y | 0, fx = x - i, fy = y - j, o = j * gw + i; return (a[o] * (1 - fx) + a[o + 1] * fx) * (1 - fy) + (a[o + gw] * (1 - fx) + a[o + gw + 1] * fx) * fy; };
  function fluid(dt) {
    const decay = Math.pow(clamp(k["pressure-decay"], .3, .999), dt * 60);
    if (ptr.seen) { const sp = Math.hypot(ptr.vx, ptr.vy), amt = (ptr.down ? 1 : ptr.over ? k["hover-force"] : 0) * k["pointer-force"]; if (amt > 0 && sp > 1) { const R = clamp(k["force-radius"], 10, 900) / cell, steps = Math.min(12, Math.ceil(Math.hypot(ptr.x - ptr.px, ptr.y - ptr.py) / (cell * R * .5)) || 1);
      for (let s = 1; s <= steps; s++) { const cx = (ptr.px + (ptr.x - ptr.px) * s / steps + w / 2) / cell, cy = (ptr.py + (ptr.y - ptr.py) * s / steps + h / 2) / cell; for (let j = Math.max(1, Math.floor(cy - R)); j <= Math.min(gh - 2, cy + R); j++) for (let i = Math.max(1, Math.floor(cx - R)); i <= Math.min(gw - 2, cx + R); i++) { const d = Math.hypot(i - cx, j - cy) / R; if (d >= 1) continue; const q = (1 - d * d) ** 2 * .6, o = j * gw + i; u[o] += (ptr.vx * amt - u[o]) * q; v[o] += (ptr.vy * amt - v[o]) * q; } } } }
    u0.set(u); v0.set(v);
    for (let j = 1; j < gh - 1; j++) for (let i = 1; i < gw - 1; i++) { const o = j * gw + i, bx = i - u0[o] * dt / cell, by = j - v0[o] * dt / cell; u[o] = at(u0, bx, by) * decay; v[o] = at(v0, bx, by) * decay; }
    for (let j = 1; j < gh - 1; j++) for (let i = 1; i < gw - 1; i++) { const o = j * gw + i; dv[o] = (u[o + 1] - u[o - 1] + v[o + gw] - v[o - gw]) * .5; pr[o] *= .8; }
    for (let n = 0; n < 12; n++) for (let j = 1; j < gh - 1; j++) for (let i = 1; i < gw - 1; i++) { const o = j * gw + i; pr[o] = (pr[o - 1] + pr[o + 1] + pr[o - gw] + pr[o + gw] - dv[o]) * .25; }
    for (let j = 1; j < gh - 1; j++) for (let i = 1; i < gw - 1; i++) { const o = j * gw + i; u[o] -= (pr[o + 1] - pr[o - 1]) * .5; v[o] -= (pr[o + gw] - pr[o - gw]) * .5; }
  }
  function frame(now) {
    if (dead) return; raf = requestAnimationFrame(frame); if (now - last < 1000 / clamp(k["frame-rate-cap"], 10, 240) - 2) return; const dt = clamp((now - last) / 1000, .001, .04); last = now; if (parked || !f) return;
    const t = (now - t0) / 1000, q = lerpExp(18, dt); ptr.vx += (clamp((ptr.x - ptr.px) / dt, -3000, 3000) - ptr.vx) * q; ptr.vy += (clamp((ptr.y - ptr.py) / dt, -3000, 3000) - ptr.vy) * q; fluid(dt); ptr.px = ptr.x; ptr.py = ptr.y;
    for (const fn of hooks) fn(t, dt, f);
    const E = k.entrance, ES = Math.max(.1, k["entrance-seconds"]), heavy = lerpExp(60 * (1 - clamp(k.friction, 0, .98)), dt), home = k["return-rate"], idle = !reducedMotion && k["idle-motion"], list = MODES[k.modes] ? [[k.modes, weights[k.modes] ?? 1]] : Object.entries(weights).filter(x => x[1]), jit = k["scatter-jitter"] * 2;
    for (let i = 0; i < f.count; i++) {
      const en = reducedMotion || E === "none" ? 1 : ease3((t - f.stagger[i] * ES * .5) / ES), n = f.n[i]; let tx = f.hx[i] + jit * (n - .5), ty = f.hy[i] + jit * ((n * 7919) % 1 - .5);
      if (idle) for (const [m, a] of list) { const o = MODES[m](n, t, tx, ty); tx += o[0] * a; ty += o[1] * a; }
      const gx = (f.px[i] + w / 2) / cell, gy = (f.py[i] + h / 2) / cell, fu = at(u, gx, gy), fv = at(v, gx, gy), sp = Math.hypot(fu, fv);
      f.vx[i] += (fu - f.vx[i]) * heavy; f.vy[i] += (fv - f.vy[i]) * heavy;
      const r = lerpExp(home * (E === "gather-from-noise" ? .4 + .6 * en : 1) / (1 + sp * .02), dt) * (E === "rise-from-baseline" ? en * en : 1);
      f.px[i] += (tx - f.px[i]) * r + f.vx[i] * dt; f.py[i] += (ty - f.py[i]) * r + f.vy[i] * dt; f.buf[i * 3] = f.px[i]; f.buf[i * 3 + 1] = f.py[i]; f.alpha[i] = f.base[i] * en; f.speed[i] = Math.min(1, Math.hypot(f.vx[i], f.vy[i]) / 600);
    }
    if (f.colDirty) { f.colDirty = false; U.uOwn.value = 1; geo.attributes.aColor.needsUpdate = true; }
    for (const a of ["position", "aAlpha", "aSpeed"]) geo.attributes[a].needsUpdate = true; U.uMix.value = k["colour-mix-uniform"] ? mixV : 0;
    const tr = k["background-colour"] === "transparent" ? 0 : clamp(k["trail-alpha"], 0, .97); if (tr > 0) { veilMat.opacity = 1 - tr; renderer.render(veil, veilCam); } else renderer.clear(); renderer.render(scene, cam);
    if (ring) { ring.style.translate = `${ptr.x + w / 2}px ${ptr.y + h / 2}px`; ring.classList.toggle("on", ptr.over); ring.classList.toggle("down", ptr.down); }
  }
  const ac = new AbortController(), on = (t, fn) => addEventListener(t, fn, { passive: true, signal: ac.signal });
  const move = e => { const r = canvas.getBoundingClientRect(); ptr.over = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom; ptr.x = (e.clientX - r.left - r.width / 2) * w / Math.max(1, r.width); ptr.y = (e.clientY - r.top - r.height / 2) * h / Math.max(1, r.height); if (!ptr.seen) { ptr.px = ptr.x; ptr.py = ptr.y; ptr.seen = true; } };
  on("pointermove", move); on("pointerdown", e => { if (e.target.closest?.("a, button, input, select")) return; move(e); if (e.pointerType === "touch") { ptr.px = ptr.x; ptr.py = ptr.y; } ptr.down = ptr.over; aff?.classList.add("is-used"); });
  for (const t of ["pointerup", "pointercancel", "blur"]) on(t, () => { ptr.down = false; }); document.documentElement.addEventListener("pointerleave", () => { ptr.over = false; ptr.seen = false; }, { signal: ac.signal });
  build(); dress(); raf = requestAnimationFrame(frame);
  const ro = new ResizeObserver(() => { if (host.clientWidth !== w || host.clientHeight !== h) size(); }); ro.observe(host);
  const io = new IntersectionObserver(es => { parked = k["park-when-hidden"] && !es[0].isIntersecting; }); io.observe(canvas);
  const api = {
    state: "ready", get fields() { return f; }, get width() { return w; }, get height() { return h; },
    setLayout(which, arr, colours = null) { if (which !== "A") return; const first = !layout; lay(arr, colours); if (first && k.entrance === "fade-in") { f.px.set(f.hx); f.py.set(f.hy); } },
    setColourMix(x) { mixV = clamp(x, 0, 1); }, setMorph() {},
    stir(x, y, vx, vy, r = k["force-radius"]) { const R = r / cell, cx = (x + w / 2) / cell, cy = (y + h / 2) / cell; for (let j = 1; j < gh - 1; j++) for (let i = 1; i < gw - 1; i++) { const d = Math.hypot(i - cx, j - cy) / R; if (d < 1) { u[j * gw + i] += vx * (1 - d * d); v[j * gw + i] += vy * (1 - d * d); } } },
    onFrame(fn) { hooks.push(fn); return () => { const i = hooks.indexOf(fn); if (i >= 0) hooks.splice(i, 1); }; },
    park() { parked = true; }, resume() { parked = false; },
    stats: () => ({ points: f.count, parked, w, h, cells: gw * gh }),
    update(next = {}) { const was = { ...k }; Object.assign(k, norm(k, next)); if (["point-count", "point-count-phone", "entrance", "entrance-seconds", "size-spread", "per-point-alpha"].some(n => String(k[n]) !== String(was[n]))) build(); else if (k["grid-cell-size"] !== was["grid-cell-size"]) size(); if (String(k.palette) !== String(was.palette) || k["palette-by"] !== was["palette-by"]) paint(); dress(); },
    destroy() { dead = true; cancelAnimationFrame(raf); ac.abort(); ro.disconnect(); io.disconnect(); geo.dispose(); mat.dispose(); renderer.dispose(); canvas.remove(); aff?.remove(); ring?.remove(); host.style.touchAction = ""; if (window.jevCloud?.api === api) window.jevCloud = null; },
  };
  window.jevCloud.api = api; return api;
}
