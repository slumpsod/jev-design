// library/features/glyph-noise-wordmark-lens/feature.js
// A wordmark set as a grid of small punctuation glyphs in a pale ink, so it reads as texture first. The box is cut into
// square cells; each cell samples the wordmark (rasterised once) and, where it is inside a letter, draws one glyph from
// a baked atlas, picked by mixing the coverage with a stable per-cell random so flat shapes never turn into one glyph.
// A lens follows the pointer with a ragged edge and a short trail: inside it the glyphs turn to the dark ink and a few
// glyphs appear in the empty cells. A click sends rings out. When nothing moves it stops drawing. The real text is in
// the DOM for screen readers. Raw WebGL 1, no library; code ours (studied: fr-studiohrse).

export const defaults = {
  text: "STUDIO", artwork: "", face: "700 1px Inter, system-ui, sans-serif", "glyph-set": "!@#$%&*+/?;:<>", "atlas-face": "bold 64px monospace", // artwork: image URL, empty = draw text
  "grid-size": 80, "phone-grid-size": 48, "glyph-scale": 0.8, "luma-mix": 0.15, "scatter-strength": 1, "fit-width": 0.96,
  "base-ink": "#d4d4d8", "reveal-ink": "#09090b", ground: "#f4f4f5", "hover-radius": 8, "radius-jitter": 0.4, "mouse-follow": 0.1,
  "trail-slots": 10, "trail-push": 40, "ripple-count": 4, "ripple-band": 1.5, "ripple-life": 0.7, "lens-noise": 0.18,
  "idle-drift": false, "dpr-cap": 2, "sr-copy": true, seed: 7,
};
const hex = (h) => { const n = parseInt(h.replace("#", ""), 16); return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; };

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs }, ac = new AbortController(), reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (getComputedStyle(root).position === "static") root.style.position = "relative";
  const cv = document.createElement("canvas"); cv.setAttribute("aria-hidden", "true"); cv.style.cssText = "position:absolute;inset:0;width:100%;height:100%;display:block"; root.prepend(cv);
  let sr = null; if (k["sr-copy"]) { sr = document.createElement("span"); sr.textContent = k.text; sr.style.cssText = "position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap"; root.append(sr); }
  const gl = cv.getContext("webgl", { antialias: false, depth: false, stencil: false, premultipliedAlpha: false });
  if (!gl) { root.style.background = k.ground; return { ok: false, update() {}, destroy() { cv.remove(); sr?.remove(); } }; }
  const SL = 16; // trail slots in the shader
  const VS = "attribute vec2 p; varying vec2 vUv; void main() { vUv = p * .5 + .5; gl_Position = vec4(p, 0., 1.); }";
  const FS = `precision highp float; varying vec2 vUv;
uniform sampler2D uArt, uAtlas; uniform vec2 uRes, uGrid; uniform float uN, uScale, uMix, uScatter, uJit, uSeed, uNoise, uTime;
uniform vec3 uBase, uInk, uGround; uniform vec3 uTrail[${SL}]; uniform vec4 uRip[4]; uniform float uBand;
float rnd(vec2 c) { return fract(sin(dot(c + uSeed, vec2(12.9898, 78.233))) * 43758.5453); }
void main() {
  vec2 px = vec2(vUv.x, 1. - vUv.y) * uRes, cell = floor(px / uGrid.x), cuv = fract(px / uGrid.x);
  vec2 cc = (cell + .5) * uGrid.x / uRes; float cov = texture2D(uArt, cc).a; float r = rnd(cell), r2 = rnd(cell + 17.3), r3 = rnd(cell + 41.7);
  float lens = 0.;
  for (int i = 0; i < ${SL}; i++) { vec3 t = uTrail[i]; if (t.z <= 0.) continue; float d = length(cell + .5 - t.xy / uGrid.x); lens = max(lens, step(d, t.z * (1. + uJit * (r3 - .5)))); }
  for (int i = 0; i < 4; i++) { vec4 q = uRip[i]; if (q.w <= 0.) continue; float d = length(cell + .5 - q.xy / uGrid.x); lens = max(lens, step(abs(d - q.z), uBand) * step(r2, q.w)); }
  float inside = step(.5 - uScatter * .18 * (r2 - .5), cov), extra = lens * step(1. - uNoise, r);
  float show = max(inside, extra); vec3 col = uGround;
  if (show > 0.) { float g = floor(clamp(mix(cov, r, uMix + .55), 0., .999) * uN); vec2 gu = (cuv - .5) / uScale + .5;
    if (gu.x >= 0. && gu.x <= 1. && gu.y >= 0. && gu.y <= 1.) { float a = texture2D(uAtlas, vec2((g + gu.x) / uN, gu.y)).r; vec3 ink = lens > 0. ? uInk : uBase; col = mix(uGround, ink, a); } }
  gl_FragColor = vec4(col, 1.); }`;
  const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error("glyph-noise-wordmark-lens: " + gl.getShaderInfoLog(o)); return o; };
  const pg = gl.createProgram(); gl.attachShader(pg, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pg, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pg); gl.useProgram(pg);
  const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); const lp = gl.getAttribLocation(pg, "p"); gl.enableVertexAttribArray(lp); gl.vertexAttribPointer(lp, 2, gl.FLOAT, false, 0, 0);
  const U = (n) => gl.getUniformLocation(pg, n);
  const tex = (unit, nearest) => { const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); const f = nearest ? gl.NEAREST : gl.LINEAR; gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, f); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, f); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); return t; };
  const tArt = tex(0, false), tAtlas = tex(1, true);
  let artImg = null; if (k.artwork) { artImg = new Image(); artImg.crossOrigin = "anonymous"; artImg.src = k.artwork; await artImg.decode().catch(() => (artImg = null)); }
  function atlas() { const n = [...k["glyph-set"]].length, c = document.createElement("canvas"); c.width = 64 * n; c.height = 64; const x = c.getContext("2d"); x.fillStyle = "#000"; x.fillRect(0, 0, c.width, 64); x.fillStyle = "#fff"; x.font = k["atlas-face"]; x.textAlign = "center"; x.textBaseline = "middle"; [...k["glyph-set"]].forEach((g, i) => x.fillText(g, i * 64 + 32, 34)); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, tAtlas); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c); return n; }
  let W = 0, H = 0, dpr = 1, cellPx = 10, N = 0;
  function art() { const c = document.createElement("canvas"); c.width = Math.max(1, Math.round(W)); c.height = Math.max(1, Math.round(H)); const x = c.getContext("2d");
    if (artImg) { const r = Math.min(W * k["fit-width"] / artImg.naturalWidth, H / artImg.naturalHeight); x.drawImage(artImg, (W - artImg.naturalWidth * r) / 2, (H - artImg.naturalHeight * r) / 2, artImg.naturalWidth * r, artImg.naturalHeight * r); }
    else { const f = k.face.replace(/\d+(\.\d+)?px/, "100px"); x.font = f; const w = x.measureText(k.text).width || 1, size = Math.min(100 * W * k["fit-width"] / w, H * .9); x.font = f.replace("100px", size + "px"); x.textAlign = "center"; x.textBaseline = "middle"; x.fillStyle = "#000"; x.fillText(k.text, W / 2, H / 2 + size * .04); }
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tArt); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c); }
  function resize() { dpr = Math.min(k["dpr-cap"], devicePixelRatio || 1); W = root.clientWidth; H = root.clientHeight; cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); gl.viewport(0, 0, cv.width, cv.height); cellPx = W / (innerWidth < 810 ? k["phone-grid-size"] : k["grid-size"]); art(); }
  N = atlas(); resize();
  // pointer lens with a trail and click ripples, in css px
  const M = { x: -1e4, y: -1e4, tx: -1e4, ty: -1e4, on: false }, trail = Array.from({ length: SL }, () => [-1e4, -1e4]), rips = []; let t = 0, last = 0, raf = 0, still = 0;
  if (!reduced) {
    root.addEventListener("pointermove", (e) => { const r = root.getBoundingClientRect(); M.tx = e.clientX - r.left; M.ty = e.clientY - r.top; if (!M.on) { M.x = M.tx; M.y = M.ty; trail.forEach((p) => { p[0] = M.x; p[1] = M.y; }); } M.on = true; kick(); }, { signal: ac.signal, passive: true });
    root.addEventListener("pointerleave", () => { M.on = false; kick(); }, { signal: ac.signal, passive: true });
    root.addEventListener("pointerdown", (e) => { const r = root.getBoundingClientRect(); rips.push({ x: e.clientX - r.left, y: e.clientY - r.top, t: 0 }); if (rips.length > k["ripple-count"]) rips.shift(); kick(); }, { signal: ac.signal, passive: true });
  }
  let fade = 0;
  function draw() {
    gl.useProgram(pg); gl.uniform1i(U("uArt"), 0); gl.uniform1i(U("uAtlas"), 1); gl.uniform2f(U("uRes"), W, H); gl.uniform2f(U("uGrid"), cellPx, cellPx);
    gl.uniform1f(U("uN"), N); gl.uniform1f(U("uScale"), k["glyph-scale"]); gl.uniform1f(U("uMix"), k["luma-mix"]); gl.uniform1f(U("uScatter"), k["scatter-strength"]); gl.uniform1f(U("uJit"), k["radius-jitter"]); gl.uniform1f(U("uSeed"), k.seed); gl.uniform1f(U("uNoise"), k["lens-noise"]); gl.uniform1f(U("uTime"), t);
    gl.uniform3fv(U("uBase"), hex(k["base-ink"])); gl.uniform3fv(U("uInk"), hex(k["reveal-ink"])); gl.uniform3fv(U("uGround"), hex(k.ground)); gl.uniform1f(U("uBand"), k["ripple-band"]);
    const slots = Math.min(SL, k["trail-slots"]), tr = new Float32Array(SL * 3); for (let i = 0; i < slots; i++) { tr[i * 3] = trail[i][0]; tr[i * 3 + 1] = trail[i][1]; tr[i * 3 + 2] = fade * k["hover-radius"] * (1 - i / slots * .7); } gl.uniform3fv(U("uTrail[0]"), tr);
    const rp = new Float32Array(16); rips.slice(0, 4).forEach((r, i) => { const u = r.t / k["ripple-life"]; rp.set([r.x, r.y, u * Math.max(W, H) / cellPx * .5, 1 - u], i * 4); }); gl.uniform4fv(U("uRip[0]"), rp);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  function frame(now) {
    raf = 0; const dt = Math.min(.05, (now - (last || now)) / 1000); last = now; t += dt;
    const f = 1 - Math.pow(1 - k["mouse-follow"], dt * 60); M.x += (M.tx - M.x) * f; M.y += (M.ty - M.y) * f;
    for (let i = trail.length - 1; i > 0; i--) { const g = Math.min(1, k["trail-push"] / 100 * dt * 60); trail[i][0] += (trail[i - 1][0] - trail[i][0]) * g; trail[i][1] += (trail[i - 1][1] - trail[i][1]) * g; } trail[0][0] = M.x; trail[0][1] = M.y;
    fade += ((M.on ? 1 : 0) - fade) * Math.min(1, dt * 8);
    rips.forEach((r) => (r.t += dt)); while (rips.length && rips[0].t > k["ripple-life"]) rips.shift();
    draw();
    const spread = Math.hypot(trail[SL - 1][0] - M.x, trail[SL - 1][1] - M.y) + Math.hypot(M.tx - M.x, M.ty - M.y); still = spread < .5 && rips.length === 0 && (fade < .002 || fade > .998) ? still + dt : 0;
    if (still < .3 || k["idle-drift"]) raf = requestAnimationFrame(frame);
  }
  const kick = () => { if (!raf) { last = 0; raf = requestAnimationFrame(frame); } };
  let rT; addEventListener("resize", () => { clearTimeout(rT); rT = setTimeout(() => { resize(); draw(); }, 120); }, { signal: ac.signal, passive: true });
  await document.fonts?.ready; art(); draw();
  return { ok: true, lensAt(x, y) { M.tx = M.x = x; M.ty = M.y = y; trail.forEach((p) => { p[0] = x; p[1] = y; }); M.on = true; fade = 1; kick(); }, ripple(x, y) { rips.push({ x, y, t: 0 }); kick(); },
    update(n) { Object.assign(k, n); if ("glyph-set" in n || "atlas-face" in n) N = atlas(); resize(); if (sr) sr.textContent = k.text; draw(); kick(); },
    destroy() { ac.abort(); cancelAnimationFrame(raf); gl.getExtension("WEBGL_lose_context")?.loseContext(); cv.remove(); sr?.remove(); } };
}
