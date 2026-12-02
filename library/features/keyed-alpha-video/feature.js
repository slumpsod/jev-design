// library/features/keyed-alpha-video/feature.js
// A moving cut-out on live type from an ordinary video file: colour in one half of the frame and a white silhouette in
// the other, a flat colour field, or real alpha in the file. Keyed on a canvas in raw WebGL (a 2D path that keys too
// when there is no WebGL), premultiplied so the edge carries no halo of the file's ground.
// Our own pass for the clip format recorded in library/sources/sites/wixtransparent.yaml (study only).
//
// The page authors the layout: a host carries data-keyed-clip (sized by the page's CSS) with data-keyed-src,
// data-keyed-poster (a real RGBA still), data-keyed-label, data-keyed-size, and optionally its own data-keyed-mode,
// data-keyed-layout and data-keyed-colour. The host gets .is-live and a bubbling "keyed:ready" event on its first frame.
export const defaults = {
  clips: [],                            // [{src, poster, size, label, mode}] - used only when the page has no host markup
  "key-mode": "stacked-matte",          // | chroma-colour | file-alpha
  "matte-layout": "color-top-matte-bottom", // | color-bottom-matte-top | color-left-matte-right | color-right-matte-left | alpha-track-native
  compositor: "webgl",                  // | canvas-2d | native-alpha
  "key-threshold": 0.5,                 // the cut point on the matte
  "edge-feather": 0.02,                 // 0 is a printed cut, 0.1 and up a soft video matte
  choke: 0,                             // px the silhouette is pulled in (+) or let out (-)
  "invert-matte": false,
  "key-colour": "#00ff00", "chroma-tolerance": 0.18, "chroma-feather": 0.06, "spill-suppression": 0.5,
  "poster-image": [], "poster-until-playing": true, "poster-only-mode": false,
  "cross-origin-anonymous": true,
  "css-fit": "contain",                 // | cover | fill
  "source-sizes": "880x480",            // WxH of the visible half until the metadata decodes
  "pixel-ratio-cap": 1.5, "frame-rate-cap": 24, "max-simultaneous": 4, "pause-offscreen": true,
  "loop-offset-seconds": 1.5, "playback-rate": 1,
  autoplay: true,                       // off = plays while hovered or focused
  loop: true,
  "tint-mode": "none",                  // | multiply | matte-fill | duotone
  "tint-colour": null,                  // null = the host's own `color`
  "tint-light": "#ffffff",              // the light end of the duotone
  "preload-strategy": "fetch-high-priority", // | video-tag | none
  "first-frame-bridge": "poster-only",  // | poster-and-spinner | none
  "aria-label": "", "soft-start-seconds": 0.3, "debug-outline": false,
};
const VERT = "attribute vec2 p; varying vec2 v; void main(){ v = vec2(p.x * .5 + .5, .5 - p.y * .5); gl_Position = vec4(p, 0., 1.); }"; // v.y = 0 at the top, as a video is stored
const FRAG = `precision highp float;
uniform sampler2D tex; uniform vec4 cb, mb; uniform vec2 texel; uniform vec3 key, tint, light;
uniform float thr, feather, inv, kind, mode, tol, cf, spill, choke; varying vec2 v;
vec2 uvIn(vec4 b, vec2 p){ return b.xy + clamp(p, texel / b.zw, 1. - texel / b.zw) * b.zw; }  // half a texel in, so one half never bleeds into the other
vec2 cc(vec3 c){ return vec2(-.169 * c.r - .331 * c.g + .5 * c.b, .5 * c.r - .419 * c.g - .081 * c.b); }
float alphaAt(vec2 p){
  vec4 c = texture2D(tex, uvIn(cb, p));
  if (kind > 1.5) return c.a;
  if (kind > .5) { float d = distance(cc(c.rgb), cc(key)); return smoothstep(tol, tol + max(cf, .002), d); }
  float m = texture2D(tex, uvIn(mb, p)).g; m = mix(m, 1. - m, inv);
  float s = max(feather, .004); return smoothstep(thr - s, thr + s, m);
}
void main(){
  vec4 c = texture2D(tex, uvIn(cb, v)); float a = alphaAt(v);
  if (abs(choke) > .05) for (int i = 0; i < 8; i++) { float t = float(i) * .7854; float n = alphaAt(v + vec2(cos(t), sin(t)) * texel / cb.zw * abs(choke)); a = choke > 0. ? min(a, n) : max(a, n); }
  vec3 rgb = c.rgb; if (kind > 1.5 && c.a > 0.) rgb /= c.a;
  if (kind > .5 && kind < 1.5 && spill > 0.) {           // pull the key's own channel down to the larger of the other two
    vec3 w = step(vec3(max(key.r, max(key.g, key.b))), key + .001); float other = max(max(rgb.r * (1. - w.r), rgb.g * (1. - w.g)), rgb.b * (1. - w.b));
    rgb = mix(rgb, min(rgb, vec3(other) * w + rgb * (1. - w)), spill);
  }
  float l = dot(rgb, vec3(.299, .587, .114));
  if (mode > 2.5) rgb = mix(tint, light, l); else if (mode > 1.5) rgb = tint; else if (mode > .5) rgb *= tint;
  gl_FragColor = vec4(rgb * a, a);
}`;
const MODE = { none: 0, multiply: 1, "matte-fill": 2, duotone: 3 }, KIND = { "stacked-matte": 0, "chroma-colour": 1, "file-alpha": 2 };
const FULL = [0, 0, 1, 1];
const BOX = { "color-top-matte-bottom": [[0, 0, 1, .5], [0, .5, 1, .5]], "color-bottom-matte-top": [[0, .5, 1, .5], [0, 0, 1, .5]],
  "color-left-matte-right": [[0, 0, .5, 1], [.5, 0, .5, 1]], "color-right-matte-left": [[.5, 0, .5, 1], [0, 0, .5, 1]], "alpha-track-native": [FULL, FULL] };
const size = s => { const m = /(\d+)\s*[xX/]\s*(\d+)/.exec(String(s || "")); return m ? [+m[1], +m[2]] : null; };
let probe;
function rgb(v) { probe ??= document.createElement("canvas").getContext("2d", { willReadFrequently: true }); probe.fillStyle = "#000"; probe.fillStyle = v; probe.clearRect(0, 0, 1, 1); probe.fillRect(0, 0, 1, 1); return [...probe.getImageData(0, 0, 1, 1).data].slice(0, 3).map(n => n / 255); }

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const host0 = root && root.nodeType === 1 ? root : document.body;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const still = () => reduced || k["poster-only-mode"];
  const hosts = [...(host0.matches("[data-keyed-clip]") ? [host0] : []), ...host0.querySelectorAll("[data-keyed-clip]")], built = [];
  if (!hosts.length) for (const c of k.clips || []) {
    const b = document.createElement("div"); b.className = "keyed-alpha-video-box"; b.dataset.keyedClip = "";
    const s = size(c.size) || size(k["source-sizes"]) || [880, 480]; b.style.aspectRatio = s[0] + "/" + s[1];
    for (const n of ["src", "poster", "label", "mode", "size"]) if (c[n]) b.dataset["keyed" + n[0].toUpperCase() + n.slice(1)] = c[n];
    host0.append(b); built.push(b); hosts.push(b);
  }
  const kind = c => c.el.dataset.keyedMode || (k["matte-layout"] === "alpha-track-native" ? "file-alpha" : k["key-mode"]);
  const boxes = c => kind(c) === "stacked-matte" ? BOX[c.el.dataset.keyedLayout || k["matte-layout"]] || BOX["color-top-matte-bottom"] : [FULL, FULL];
  const ac = new AbortController();

  const clips = hosts.map((el, i) => {
    const c = { el, i, inView: false, hover: false, live: false, started: false, last: -1 };
    c.src = el.dataset.keyedSrc || k.clips?.[i]?.src || ""; const poster = el.dataset.keyedPoster || k["poster-image"]?.[i] || "";
    c.label = el.dataset.keyedLabel || k["aria-label"] || "";
    if (poster && k["first-frame-bridge"] !== "none" || poster && still()) { c.img = new Image(); c.img.className = "keyed-alpha-video-poster"; c.img.src = poster; c.img.alt = c.label; c.img.decoding = "async"; el.append(c.img); }
    if (k["first-frame-bridge"] === "poster-and-spinner") { c.spin = document.createElement("span"); c.spin.className = "keyed-alpha-video-spin"; el.append(c.spin); }
    el.addEventListener("pointerenter", () => { c.hover = true; }, { signal: ac.signal }); el.addEventListener("pointerleave", () => { c.hover = false; }, { signal: ac.signal });
    el.addEventListener("focusin", () => { c.hover = true; }, { signal: ac.signal }); el.addEventListener("focusout", () => { c.hover = false; }, { signal: ac.signal });
    return c;
  });
  function build(c) {                                           // the parts that depend on the compositor
    c.vid?.pause(); c.vid?.remove(); c.canvas?.remove(); c.gl?.getExtension("WEBGL_lose_context")?.loseContext();
    c.gl = c.ctx = c.vid = c.canvas = null; c.live = c.started = false; c.last = -1; c.el.classList.remove("is-live");
    c.el.classList.toggle("keyed-still", still());
    if (still() || !c.src) return;
    const native = k.compositor === "native-alpha", v = document.createElement("video");
    v.className = native ? "keyed-alpha-video-native" : "keyed-alpha-video-src"; v.muted = v.defaultMuted = v.playsInline = true; v.loop = k.loop;
    v.preload = k["preload-strategy"] === "none" ? "none" : "auto"; v.disablePictureInPicture = true;
    if (k["preload-strategy"] === "fetch-high-priority") v.setAttribute("fetchpriority", "high");
    if (k["cross-origin-anonymous"]) v.crossOrigin = "anonymous";
    v.src = c.src; v.setAttribute("aria-hidden", "true"); c.vid = v; c.el.append(v);
    v.addEventListener("loadedmetadata", () => fit(c));
    if (native) { v.addEventListener("playing", () => live(c)); return; }
    c.canvas = document.createElement("canvas"); c.canvas.className = "keyed-alpha-video";
    if (c.label) { c.canvas.setAttribute("role", "img"); c.canvas.setAttribute("aria-label", c.label); } else c.canvas.setAttribute("aria-hidden", "true");
    if (c.img) c.img.alt = "";
    c.el.append(c.canvas);
    if (k.compositor === "webgl") initGL(c);
    fit(c);
  }
  function initGL(c) {
    const gl = c.canvas.getContext("webgl", { alpha: true, premultipliedAlpha: true, antialias: false, depth: false });
    if (!gl) return;
    const mk = (t, s) => { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); return h; }, p = gl.createProgram();
    gl.attachShader(p, mk(gl.VERTEX_SHADER, VERT)); gl.attachShader(p, mk(gl.FRAGMENT_SHADER, FRAG)); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { console.warn("keyed-alpha-video:", gl.getProgramInfoLog(p)); return; }
    gl.useProgram(p); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.bindAttribLocation(p, 0, "p"); gl.linkProgram(p); gl.useProgram(p); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    for (const [n, v] of [["WRAP_S", "CLAMP_TO_EDGE"], ["WRAP_T", "CLAMP_TO_EDGE"], ["MIN_FILTER", "LINEAR"], ["MAG_FILTER", "LINEAR"]]) gl.texParameteri(gl.TEXTURE_2D, gl["TEXTURE_" + n], gl[v]);
    c.gl = gl; const cache = {}; c.u = n => cache[n] ??= gl.getUniformLocation(p, n);
  }
  function fit(c) {
    const b = boxes(c)[0], v = c.vid, s = v?.videoWidth ? [v.videoWidth * b[2], v.videoHeight * b[3]] : size(c.el.dataset.keyedSize) || size(k["source-sizes"]) || [880, 480];
    const el = c.el, cover = k["css-fit"] === "cover", r = (cover ? Math.max : Math.min)(el.clientWidth / s[0] || 1, el.clientHeight / s[1] || 1) * Math.min(devicePixelRatio || 1, k["pixel-ratio-cap"]);
    const q = Math.min(r, 1.5), w = Math.max(1, Math.round(s[0] * q)), h = Math.max(1, Math.round(s[1] * q));    // the layout size, never more than the file can fill
    if (c.canvas && (c.canvas.width !== w || c.canvas.height !== h)) { c.canvas.width = w; c.canvas.height = h; c.last = -1; }
    for (const e of [c.canvas, c.img, c.vid]) if (e) e.style.objectFit = k["css-fit"];
    el.style.setProperty("--kav-soft", k["soft-start-seconds"] + "s"); el.classList.toggle("keyed-debug", !!k["debug-outline"]);
  }
  function live(c) { if (c.live) return; c.live = true; c.el.classList.add("is-live"); c.el.dispatchEvent(new CustomEvent("keyed:ready", { bubbles: true, detail: { index: c.i } })); }
  function drawGL(c) {
    const gl = c.gl, v = c.vid, [cb, mb] = boxes(c), u = c.u, kk = kind(c), f = (n, x) => gl.uniform1f(u(n), x);
    gl.viewport(0, 0, c.canvas.width, c.canvas.height); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, kk === "file-alpha");
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, v);
    gl.uniform4fv(u("cb"), cb); gl.uniform4fv(u("mb"), mb); gl.uniform2f(u("texel"), 1 / v.videoWidth, 1 / v.videoHeight);
    f("thr", k["key-threshold"]); f("feather", k["edge-feather"]); f("inv", k["invert-matte"] ? 1 : 0); f("kind", KIND[kk] ?? 0); f("choke", k.choke);
    f("mode", MODE[k["tint-mode"]] ?? 0); f("tol", k["chroma-tolerance"]); f("cf", k["chroma-feather"]); f("spill", k["spill-suppression"]);
    gl.uniform3fv(u("key"), rgb(c.el.dataset.keyedColour || k["key-colour"])); gl.uniform3fv(u("tint"), rgb(k["tint-colour"] || getComputedStyle(c.el).color)); gl.uniform3fv(u("light"), rgb(k["tint-light"]));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  function draw2d(c) {                                          // no GL: the same key worked out per pixel at half size
    const x = c.ctx ??= c.canvas.getContext("2d", { willReadFrequently: true }), v = c.vid, [cb, mb] = boxes(c), w = c.canvas.width, h = c.canvas.height;
    const grab = b => { x.clearRect(0, 0, w, h); x.drawImage(v, b[0] * v.videoWidth, b[1] * v.videoHeight, b[2] * v.videoWidth, b[3] * v.videoHeight, 0, 0, w, h); return x.getImageData(0, 0, w, h); };
    const kk = kind(c), m = kk === "stacked-matte" ? grab(mb).data : null, im = grab(cb), d = im.data, t = k["key-threshold"] * 255, s = Math.max(1, k["edge-feather"] * 255);
    const key = rgb(c.el.dataset.keyedColour || k["key-colour"]).map(n => n * 255), cc = (r, g, b) => [-.169 * r - .331 * g + .5 * b, .5 * r - .419 * g - .081 * b], kc = cc(...key), tint = rgb(k["tint-colour"] || getComputedStyle(c.el).color).map(n => n * 255);
    const st = (a, b, z) => { const q = Math.min(1, Math.max(0, (z - a) / (b - a))); return q * q * (3 - 2 * q); };
    for (let i = 0; i < d.length; i += 4) {
      if (m) d[i + 3] = 255 * st(t - s, t + s, k["invert-matte"] ? 255 - m[i + 1] : m[i + 1]);
      else if (kk === "chroma-colour") { const q = cc(d[i], d[i + 1], d[i + 2]); d[i + 3] = 255 * st(k["chroma-tolerance"] * 255, (k["chroma-tolerance"] + Math.max(.004, k["chroma-feather"])) * 255, Math.hypot(q[0] - kc[0], q[1] - kc[1])); }
      if (k["tint-mode"] === "matte-fill") { d[i] = tint[0]; d[i + 1] = tint[1]; d[i + 2] = tint[2]; }
      else if (k["tint-mode"] === "multiply") { d[i] *= tint[0] / 255; d[i + 1] *= tint[1] / 255; d[i + 2] *= tint[2] / 255; }
    }
    x.putImageData(im, 0, 0);
  }
  const io = new IntersectionObserver(es => es.forEach(e => { const c = clips.find(x => x.el === e.target); if (c) c.inView = e.isIntersecting; }), { rootMargin: "15% 0px" });
  const ro = new ResizeObserver(() => clips.forEach(fit));
  clips.forEach(c => { io.observe(c.el); ro.observe(c.el); build(c); });

  let raf = 0, prev = 0, lastError = "", on = [];
  function tick(now) {
    raf = requestAnimationFrame(tick);
    if (now - prev < 1000 / Math.max(4, k["frame-rate-cap"]) - 4) return;
    prev = now;
    on = clips.filter(c => c.vid && (c.inView || !k["pause-offscreen"])).slice(0, Math.max(1, Math.round(k["max-simultaneous"])));
    for (const c of clips) {
      const v = c.vid; if (!v) continue;
      const want = on.includes(c) && (k.autoplay || c.hover || !c.live);                // the first frame is always fetched, so a hover clip rests on a keyed frame
      if (want && v.paused && !(v.ended && !k.loop)) {
        if (!c.started) { c.started = true; const at = () => { if (v.duration) v.currentTime = c.i * k["loop-offset-seconds"] % v.duration; }; v.readyState ? at() : v.addEventListener("loadedmetadata", at, { once: true }); }
        v.play().catch(() => {});
      } else if (!want && !v.paused) v.pause();
      v.playbackRate = k["playback-rate"];
      if (!c.canvas || v.readyState < 2 || v.currentTime === c.last || !c.inView) continue;
      try { c.gl ? drawGL(c) : draw2d(c); c.last = v.currentTime; live(c); } catch (e) { lastError = String(e); }
    }
  }
  raf = requestAnimationFrame(tick);
  return {
    clips,
    update(next = {}) {
      const ch = Object.keys(next).filter(n => next[n] !== k[n]); Object.assign(k, next);
      if (ch.some(n => ["compositor", "poster-only-mode", "cross-origin-anonymous", "preload-strategy", "loop"].includes(n))) clips.forEach(build);
      clips.forEach(c => { fit(c); c.last = -1; });
    },
    destroy() {
      cancelAnimationFrame(raf); io.disconnect(); ro.disconnect(); ac.abort();
      clips.forEach(c => { c.vid?.pause(); c.gl?.getExtension("WEBGL_lose_context")?.loseContext(); for (const e of [c.vid, c.canvas, c.img, c.spin]) e?.remove(); c.el.classList.remove("is-live", "keyed-still", "keyed-debug"); });
      built.forEach(b => b.remove());
    },
    state: () => ({ clips: clips.length, drawn: clips.filter(c => c.live).length, drawing: on.length, compositor: k.compositor, webgl: clips.filter(c => c.gl).length, playing: clips.filter(c => c.vid && !c.vid.paused).length, lastError }),
  };
}
