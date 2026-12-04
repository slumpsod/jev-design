// library/features/scroll-velocity-rgb-wave/feature.js
// While a page or a panel is being scrolled, its pictures ripple sideways and their colours slip apart; stop, and they
// are clean again. One canvas over the scroller redraws the marked images with a small WebGL shader, only while there
// is speed to show. No library. Described in library/sources/sites/k95.yaml (study only); code ours.
import { reducedMotion } from "../../demo-kit/kit.js";
export const defaults = {
  "images": "img", "scroller": null,      // null = the page
  "wave-amplitude": 26, "wave-frequency": 2.2, "wave-frequency-fine": 6.5, "wave-speed": 1.6, // px, waves down a window
  "rgb-shift": 12, "shift-direction": "along-motion", // along-motion | horizontal
  "tint-colour": "#6a3cff", "tint-strength": 0.18, "parallax-shift": 8, "velocity-gain": 1, "full-speed": 2400, // px a second that counts as full
  "settle": 6, "enable-mode": "while-moving", "pixel-ratio-cap": 2, "touch": false, // while-moving | always
};
const VS = "attribute vec2 p; uniform vec4 R; uniform vec2 S; varying vec2 v, w; void main(){ v = p; vec2 q = R.xy + p * R.zw; w = q; gl_Position = vec4(q.x / S.x * 2. - 1., 1. - q.y / S.y * 2., 0., 1.); }";
const FS = "precision highp float; varying vec2 v, w; uniform sampler2D T; uniform vec4 C, R, B; uniform vec2 S; uniform float V, t, A, f1, f2, sh, al, tn, px; uniform vec3 col; vec3 tap(vec2 u){ return texture2D(T, C.xy + clamp(u, 0., 1.) * C.zw).rgb; } void main(){ float y = w.y / S.y; float o = (sin(y * f1 * 6.283 + t) + .5 * sin(y * f2 * 6.283 - t * 1.4)) * A * V; vec2 q = vec2((w.x - o - B.x) / B.z, v.y * R.w / B.w + (R.y - B.y) / B.w); if (q.x < 0. || q.x > 1. || q.y < 0. || q.y > 1.) discard; q.y = (q.y - .5) * (1. - abs(px * V) / B.w * 2.) + .5 + px * V / B.w; vec2 d = mix(vec2(sh * V / B.z, 0.), vec2(sh * V * .4 / B.z, sh * V / B.w), al); vec3 c = vec3(tap(q + d).r, tap(q).g, tap(q - d).b); c = mix(c, c * col * 1.6, tn * abs(V)); gl_FragColor = vec4(c, 1.); }";
export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs }, host = root?.nodeType === 1 ? root : document.body, sc = k.scroller, off0 = { ok: false, velocity: 0, update() {}, destroy() {}, refresh() {}, kick() {} };
  if (reducedMotion || (!k.touch && matchMedia("(hover: none)").matches)) return off0;
  const cv = document.createElement("canvas"), gl = cv.getContext("webgl", { premultipliedAlpha: false, alpha: true }); if (!gl) return off0; cv.setAttribute("aria-hidden", "true"); cv.style.cssText = "position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:32;visibility:hidden"; (sc || document.body).append(cv);
  const mk = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); return o; }, P = gl.createProgram(); gl.attachShader(P, mk(gl.VERTEX_SHADER, VS)); gl.attachShader(P, mk(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(P); gl.useProgram(P); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.bindAttribLocation(P, 0, "p"); gl.vertexAttribPointer(gl.getAttribLocation(P, "p"), 2, gl.FLOAT, false, 0, 0); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  const u = new Proxy({}, { get: (c, n) => (c[n] ??= gl.getUniformLocation(P, n)) }), tex = new Map(), pos = () => (sc ? sc.scrollTop : scrollY); let raf = 0, last = 0, y = pos(), V = 0, t = 0, shown = false;
  function texture(im) { let e = tex.get(im); if (!e && im.complete && im.naturalWidth) { e = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, e); for (const [a, b] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, a, b); try { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, im); } catch { e = null; } tex.set(im, e); } return e; }
  function frame(now) {
    raf = 0; const dt = Math.min(.05, (now - last) / 1000 || .016); last = now; t += dt * k["wave-speed"]; const p = pos(), raw = (p - y) / dt / k["full-speed"] * k["velocity-gain"]; y = p; const g = Math.max(-1, Math.min(1, raw)); V += (g - V) * (1 - Math.exp(-dt * (Math.abs(g) > Math.abs(V) ? 14 : k.settle))); if (k["enable-mode"] === "always") V = Math.abs(V) < .25 ? .25 : V;
    const live = Math.abs(V) > .004; if (live !== shown) { shown = live; cv.style.visibility = live ? "visible" : "hidden"; }
    if (live) {
      const W = innerWidth, H = innerHeight, r = Math.min(k["pixel-ratio-cap"], devicePixelRatio || 1); if (cv.width !== Math.round(W * r) || cv.height !== Math.round(H * r)) { cv.width = Math.round(W * r); cv.height = Math.round(H * r); } gl.viewport(0, 0, cv.width, cv.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); const c = [1, 3, 5].map((i) => parseInt(k["tint-colour"].slice(i, i + 2), 16) / 255);
      gl.uniform2f(u.S, W, H); gl.uniform1f(u.V, V); gl.uniform1f(u.t, t); gl.uniform1f(u.A, k["wave-amplitude"]); gl.uniform1f(u.f1, k["wave-frequency"]); gl.uniform1f(u.f2, k["wave-frequency-fine"]); gl.uniform1f(u.sh, k["rgb-shift"]); gl.uniform1f(u.al, k["shift-direction"] === "horizontal" ? 0 : 1); gl.uniform1f(u.tn, k["tint-strength"]); gl.uniform1f(u.px, k["parallax-shift"]); gl.uniform3f(u.col, ...c);
      for (const im of host.querySelectorAll(k.images)) { const b = im.getBoundingClientRect(); if (b.bottom < 0 || b.top > H || !b.width) { continue; } const e = texture(im); if (!e) continue; gl.bindTexture(gl.TEXTURE_2D, e); const ia = im.naturalWidth / im.naturalHeight, ba = b.width / b.height, sx = Math.min(1, ba / ia), sy = Math.min(1, ia / ba), m = k["wave-amplitude"] * 1.6; gl.uniform4f(u.C, (1 - sx) / 2, (1 - sy) / 2, sx, sy); gl.uniform4f(u.B, b.left, b.top, b.width, b.height); gl.uniform4f(u.R, b.left - m, b.top, b.width + m * 2, b.height); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }
    }
    for (const im of host.querySelectorAll(k.images)) if (tex.get(im)) im.style.opacity = live ? 0 : "";
    if (live || Math.abs(raw) > .001) kick();
  }
  const kick = () => { if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); } }, tgt = sc || window; const onS = () => { if (!raf) y = y ?? pos(); kick(); }; tgt.addEventListener("scroll", onS, { passive: true }); if (k["enable-mode"] === "always") kick();
  return { ok: true, get velocity() { return V; }, kick, refresh() { tex.clear(); kick(); }, update(n) { Object.assign(k, n); kick(); }, destroy() { cancelAnimationFrame(raf); tgt.removeEventListener("scroll", onS); cv.remove(); host.querySelectorAll(k.images).forEach((i) => { i.style.opacity = ""; }); gl.getExtension("WEBGL_lose_context")?.loseContext(); } };
}
