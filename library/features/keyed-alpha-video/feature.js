// library/features/keyed-alpha-video/feature.js
// Our own keying pass for the stacked colour-over-white-matte clip format recorded in
// library/sources/sites/wixtransparent.yaml (study only: none of that site's code, clips, copy or fonts are used).
// The technique - an ordinary H.264 file whose frame carries the colour image in one half and a solid white
// silhouette of the same shape on black in the other, with that matte multiplied back in as alpha on a canvas -
// is written here from scratch: raw WebGL2 plus a canvas-2D degraded path, matching the YAML's empty `needs:`.
//
// Mount contract: the page authors the layout. A host element carries data-keyed-clip (its size and position come
// from the page's CSS); the module appends the <video> frame source, the visible <canvas> and the RGBA poster.
// Per-clip data rides on the host: data-keyed-src, data-keyed-poster, data-keyed-label, data-keyed-size.
export const defaults = {
  clips: [],                            // [{src, poster, size, label}] - used only when the page has no host markup
  "matte-layout": "color-top-matte-bottom",   // | color-left-matte-right | color-right-matte-left | alpha-track-native
  "compositor": "webgl",                // | canvas-2d | native-alpha
  "key-threshold": 0.5,                 // the cut point on the matte
  "edge-feather": 0.02,                 // softstep width; 0 is a printed cut, 0.1+ reads as a soft video matte
  "invert-matte": false,                // for a matte authored black-on-white
  "poster-image": [],                   // real RGBA stills, one per clip: first paint, and the whole answer at reduced motion
  "poster-until-playing": true,
  "poster-only-mode": false,            // ship stills, no video: the keyed silhouette stays, it just does not move
  "cross-origin-anonymous": true,       // a frame must be readable as a texture or nothing draws
  "css-fit": "contain",                 // | cover | fill
  "source-sizes": "880x480",            // "WxH" of the visible half; the aspect hint until metadata decodes
  "pixel-ratio-cap": 1.5,
  "frame-rate-cap": 24,                 // the rAF loop is throttled to this many draws per second
  "max-simultaneous": 4,                // draw at most this many clips at once
  "pause-offscreen": true,
  "loop-offset-seconds": 1.5,           // stagger the start so clips on one page do not pulse in step
  autoplay: true,
  loop: true,
  "tint-mode": "none",                  // | multiply | matte-fill | duotone
  "tint-colour": null,                  // null = the host's own `color`, so paper and ink cells tint themselves
  "aria-label": "",                     // one short phrase per clip (per clip via data-keyed-label)
  "soft-start-seconds": 0.3,
  "debug-outline": false,
};

// Full-screen triangle; the maths is one multiply plus a softstep, output premultiplied so the keyed edge sits over
// live type instead of picking up a halo of the file's black field.
const VERT = `
attribute vec2 aPos;
varying vec2 vUv;
void main(){ vUv = 0.5 * (aPos + 1.0); gl_Position = vec4(aPos, 0.0, 1.0); }`;

const FRAG = `
precision mediump float;
uniform sampler2D tex;
varying vec2 vUv;
uniform float thr, feather, invert, matteLayout, mode;
uniform vec3 tint;
void main(){
  vec2 cuv, muv;
  if (matteLayout < 0.5){ cuv = vec2(vUv.x, vUv.y * 0.5);        muv = vec2(vUv.x, 0.5 + vUv.y * 0.5); }
  else if (matteLayout < 1.5){ cuv = vec2(vUv.x * 0.5, vUv.y);   muv = vec2(0.5 + vUv.x * 0.5, vUv.y); }
  else { cuv = vec2(1.0 - vUv.x * 0.5, vUv.y);              muv = vec2(vUv.x * 0.5, vUv.y); }
  vec4 c = texture2D(tex, cuv);
  float m = texture2D(tex, muv).r;
  m = mix(m, 1.0 - m, invert);
  float soft = max(feather, 0.0008);
  float a = smoothstep(thr - soft, thr + soft, m);
  vec3 rgb = c.rgb;
  if (mode > 0.5 && mode < 1.5) rgb = c.rgb * tint;                              // multiply
  else if (mode > 1.5 && mode < 2.5) rgb = tint;                                  // matte-fill: the flat cut
  else if (mode > 2.5) { float l = dot(c.rgb, vec3(0.299, 0.587, 0.114)); rgb = mix(tint, vec3(1.0), l); }  // duotone
  gl_FragColor = vec4(rgb * a, a);
}`;

const MODE = { none: 0, multiply: 1, "matte-fill": 2, duotone: 3 };
const LAYOUT = { "color-top-matte-bottom": 0, "color-left-matte-right": 1,
                 "color-right-matte-left": 2, "alpha-track-native": 3 };
const parseSize = (s) => { const m = /([0-9]+)\s*[xX/]\s*([0-9]+)/.exec(String(s || "")); return m ? [+m[1], +m[2]] : null; };
const rgb01 = (v) => {
  if (typeof v === "string" && v[0] === "#") {
    let h = v.slice(1); if (h.length === 3) h = h.split("").map((x) => x + x).join("");
    const n = parseInt(h, 16); return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255];
  }
  const m = /rgba?\(([^)]+)\)/.exec(v || "");
  if (m) { const p = m[1].split(/[,/\s]+/).map(parseFloat); return [p[0] / 255, p[1] / 255, p[2] / 255]; }
  return [0, 0, 0];
};

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const host0 = (root && root.nodeType === 1) ? root : document.body;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const still = reduced || !!k["poster-only-mode"];

  const hosts = [];
  if (host0.hasAttribute && host0.hasAttribute("data-keyed-clip")) hosts.push(host0);
  if (host0.querySelectorAll) hosts.push(...host0.querySelectorAll("[data-keyed-clip]"));
  const built = [];
  if (!hosts.length && Array.isArray(k.clips) && k.clips.length) {     // no page markup: build the boxes ourselves
    for (const c of k.clips) {
      const box = document.createElement("div");
      box.setAttribute("data-keyed-clip", "");
      box.className = "keyed-alpha-video-box";
      const sz = parseSize(c.size) || parseSize(k["source-sizes"]) || [880, 480];
      box.style.aspectRatio = sz[0] + " / " + sz[1];
      if (c.src) box.dataset.keyedSrc = c.src;
      if (c.poster) box.dataset.keyedPoster = c.poster;
      if (c.label) box.dataset.keyedLabel = c.label;
      host0.appendChild(box); built.push(box); hosts.push(box);
    }
  }

  const clips = hosts.map((el, i) => {
    const src = el.dataset.keyedSrc || (k.clips[i] && k.clips[i].src) || "";
    const poster = el.dataset.keyedPoster || k["poster-image"][i] || (k.clips[i] && k.clips[i].poster) || "";
    const label = el.dataset.keyedLabel || k["aria-label"] || "";
    const canvas = document.createElement("canvas");
    canvas.className = "keyed-alpha-video" + (k["debug-outline"] ? " keyed-alpha-video-debug" : "");
    const img = poster ? Object.assign(document.createElement("img"), { className: "keyed-alpha-video-poster", src: poster }) : null;
    let vid = null;
    if (src && k["compositor"] !== "native-alpha") {
      vid = Object.assign(document.createElement("video"), { className: "keyed-alpha-video-src", muted: true, loop: !!k.loop });
      vid.playInline = true; vid.preload = "auto";
      if (k["cross-origin-anonymous"]) vid.crossOrigin = "anonymous";
      vid.src = src; vid.setAttribute("aria-hidden", "true");
    } else if (src && k["compositor"] === "native-alpha") {   // the file really carries alpha: the browser does the keying
      vid = Object.assign(document.createElement("video"), { className: "keyed-alpha-video-native", muted: true, loop: !!k.loop, autoplay: !!k.autoplay });
      vid.playInline = true; vid.src = src;
    }
    if (label) { canvas.setAttribute("role", "img"); canvas.setAttribute("aria-label", label); if (img) img.alt = label; }
    else { canvas.setAttribute("aria-hidden", "true"); if (img) img.alt = ""; }
    el.appendChild(canvas); if (vid) el.appendChild(vid); if (img) el.appendChild(img);
    return { el, canvas, img, vid, i, inView: false, started: false, drew: false,
             gl: null, ctx2d: null, tex: null, w: 0, h: 0, sw: 0, sh: 0 };
  });
  if (!clips.length) return { update() {}, destroy() { built.forEach((b) => b.remove()); }, state: () => ({ clips: 0 }) };

  // ---- size --------------------------------------------------------------------
  function srcSize(c) {
    if (c.vid && c.vid.videoWidth) {
      const nat = [c.vid.videoWidth, c.vid.videoHeight];
      if (k["matte-layout"] === "color-top-matte-bottom") return [nat[0], nat[1] / 2];
      if (k["matte-layout"] === "alpha-track-native") return nat;
      return [nat[0] / 2, nat[1]];
    }
    if (c.img && c.img.naturalWidth) return [c.img.naturalWidth, c.img.naturalHeight];
    return parseSize(c.el.dataset.keyedSize) || parseSize(k["source-sizes"]) || [880, 480];
  }
  function fit(c) {
    const [sw, sh] = srcSize(c);
    c.sw = sw; c.sh = sh;
    const cap = Math.min(window.devicePixelRatio || 1, k["pixel-ratio-cap"]);
    const w = Math.max(1, Math.round(sw * cap)), h = Math.max(1, Math.round(sh * cap));
    if (c.canvas.width !== w || c.canvas.height !== h) { c.canvas.width = w; c.canvas.height = h; }
    c.w = w; c.h = h;
    c.canvas.style.objectFit = k["css-fit"]; c.canvas.style.width = "100%"; c.canvas.style.height = "100%";
    if (c.img) { c.img.style.objectFit = k["css-fit"]; c.img.style.width = "100%"; c.img.style.height = "100%"; }
    if (c.vid) { c.vid.style.objectFit = k["css-fit"]; }
  }

  // ---- webgl ------------------------------------------------------------------
  const GL = new WeakMap();
  function glFor(c) {
    if (c.gl === null) {
      const opts = { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: false };
      c.gl = c.canvas.getContext("webgl2", opts) || c.canvas.getContext("webgl", opts);
    }
    if (!c.gl) return null;
    if (GL.get(c.gl) === undefined && !GL.has(c.gl)) {
      const gl = c.gl;
      const mk = (t, src) => { const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s); return s; };
      const p = gl.createProgram();
      gl.attachShader(p, mk(gl.VERTEX_SHADER, VERT)); gl.attachShader(p, mk(gl.FRAGMENT_SHADER, FRAG));
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {   // a shader that will not compile must leave no hole:
        GL.set(c.gl, null);                                   // the caller then takes the canvas-2D path
        return null;
      }
      gl.useProgram(p);
      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      const loc = gl.getAttribLocation(p, "aPos");
      gl.enableVertexAttribArray(loc);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(p);
      GL.set(c.gl, { p, buf, loc });
    }
    return c.gl;
  }
  function upload(c) {
    const gl = glFor(c); if (!gl || !c.vid || c.vid.readyState < 2) return false;
    const g = GL.get(c.gl);
    if (!g) return false;
    if (!c.tex) {
      c.tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, c.tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    }
    // the 6-arg overload (target, level, internalFormat, format, type, source) is the only form valid in both WebGL2 and WebGL1
    try { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c.vid); }
    catch (e) { lastError = String(e); return false; }   // a tainted frame (crossOrigin off) draws nothing
    gl.bindTexture(gl.TEXTURE_2D, c.tex);
    const g2 = g;
    gl.useProgram(g2.p);
    gl.viewport(0, 0, c.w, c.h);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    const u = (n, v) => gl.uniform1f(gl.getUniformLocation(g2.p, n), v);
    u("thr", k["key-threshold"]); u("feather", k["edge-feather"]);
    u("invert", k["invert-matte"] ? 1 : 0);
    u("matteLayout", LAYOUT[k["matte-layout"]] ?? 0);
    u("mode", MODE[k["tint-mode"]] ?? 0);
    const t = k["tint-colour"] || getComputedStyle(c.el).color || "#000000";
    const rgb = rgb01(t);
    gl.uniform3f(gl.getUniformLocation(g2.p, "tint"), rgb[0], rgb[1], rgb[2]);
    gl.bindBuffer(gl.ARRAY_BUFFER, g2.buf);
    gl.vertexAttribPointer(g2.loc, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return true;
  }
  function draw2d(c) {                       // degraded path: colour half in, the RGBA poster reused as the mask
    if (!c.ctx2d) c.ctx2d = c.canvas.getContext("2d");
    if (!c.ctx2d) return false;
    const ctx = c.ctx2d;
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, c.w, c.h);
    let painted = false;
    if (c.vid && c.vid.readyState >= 2) {
      const stacked = k["matte-layout"] === "color-top-matte-bottom";
      const vh = stacked ? c.vid.videoHeight / 2 : c.vid.videoHeight;
      const vw = stacked ? c.vid.videoWidth : c.vid.videoWidth / 2;
      const ox = k["matte-layout"] === "color-right-matte-left" ? c.vid.videoWidth / 2 : 0;
      ctx.drawImage(c.vid, ox, 0, vw, vh, 0, 0, c.w, c.h); painted = true;
    } else if (c.img && c.img.naturalWidth) { ctx.drawImage(c.img, 0, 0, c.w, c.h); painted = true; }
    if (!painted) return false;
    if (c.img && c.img.naturalWidth) {      // real alpha in the poster: destination-in leaves a clean keyed edge
      ctx.globalCompositeOperation = "destination-in"; ctx.drawImage(c.img, 0, 0, c.w, c.h);
      ctx.globalCompositeOperation = "source-over";
    }
    return true;
  }
  function drawNative(c) { if (!c.vid) return false; c.vid.style.visibility = "visible"; c.drew = true; return true; }

  function drawOne(c) {
    if (k["compositor"] === "native-alpha") return drawNative(c);
    if (still) return showPoster(c);
    if (c.gl || k["compositor"] === "webgl") { if (upload(c)) { c.drew = true; return true; } }
    if (k["compositor"] === "canvas-2d" || !c.gl) { if (draw2d(c)) { c.drew = true; return true; } }
    return false;
  }
  function showPoster(c) { if (c.img) { c.img.style.display = ""; c.drew = false; return true; } return false; }
  function hidePoster(c) { if (c.img && k["poster-until-playing"] && c.drew) c.img.style.display = "none"; }

  // ---- visibility, the shared loop, the draw budget --------------------------------
  const io = new IntersectionObserver((es) => {
    for (const e of es) { const c = clips.find((x) => x.el === e.target); if (c) c.inView = e.isIntersecting; }
  }, { rootMargin: "20% 0px" });
  clips.forEach((c) => io.observe(c.el));
  const ro = new ResizeObserver(() => clips.forEach((c) => fit(c)));
  clips.forEach((c) => ro.observe(c.el));
  clips.forEach((c) => fit(c));

  let drawing = [], lastError = "";
  function budget() {
    const live = clips.filter((c) => c.inView && c.vid && (!still));
    live.sort((a, b) => a.i - b.i);
    const n = Math.max(1, Math.round(k["max-simultaneous"]));
    drawing = live.slice(0, n);
    for (const c of live.slice(n)) if (c.vid && !c.vid.paused) c.vid.pause();
  }
  function start() {
    if (still) return;
    for (const c of clips) {
      if (!c.vid || c.started) continue;
      c.started = true;
      const offset = (c.i * k["loop-offset-seconds"]) % 600;
      const pr = c.vid.play();
      if (pr) pr.then(() => { try { c.vid.currentTime = offset; } catch (e) {} }).catch(() => {});
      else { try { c.vid.currentTime = offset; } catch (e) {} }
      if (k["soft-start-seconds"] > 0) {
        c.canvas.style.transition = `opacity ${k["soft-start-seconds"]}s cubic-bezier(.32,0,.24,1)`;
        c.canvas.style.opacity = "0";
        requestAnimationFrame(() => { c.canvas.style.opacity = "1"; });
      }
    }
  }
  let raf = 0, prev = 0;
  function tick(now) {
    raf = requestAnimationFrame(tick);
    const cap = 1000 / Math.max(4, Math.min(60, k["frame-rate-cap"]));
    if (now - prev < cap) return;
    prev = now;
    if (!clips.some((c) => c.inView)) return;
    budget(); start();
    for (const c of clips) {
      if (!c.inView) { if (k["pause-offscreen"] && c.vid && !c.vid.paused) c.vid.pause(); if (c.img) c.img.style.display = ""; continue; }
      if (!drawing.includes(c)) { if (c.vid && !c.vid.paused) c.vid.pause(); if (c.img) c.img.style.display = ""; continue; }
      if (c.vid && c.vid.paused) { try { c.vid.play(); } catch (e) {} }
      if (drawOne(c)) hidePoster(c); else if (c.img) c.img.style.display = "";
    }
  }
  raf = requestAnimationFrame(tick);

  if (still) for (const c of clips) showPoster(c);
  else { start(); budget(); }

  const handle = {
    update(next = {}) {
      Object.assign(k, next);
      clips.forEach((c) => fit(c));
      if (k["poster-only-mode"] || still) for (const c of clips) { if (c.vid) c.vid.pause(); showPoster(c); }
      else { start(); budget(); }
      return { ...k };
    },
    destroy() {
      cancelAnimationFrame(raf);
      io.disconnect(); ro.disconnect();
      for (const c of clips) { if (c.vid) { try { c.vid.pause(); c.vid.removeAttribute("src"); c.vid.load(); } catch (e) {} } }
      built.forEach((b) => b.remove());
    },
    state: () => ({ clips: clips.length, drawn: clips.filter((c) => c.drew).length,
                   drawing: drawing.length,
                   compositor: k["compositor"], webgl: clips.filter((c) => !!c.gl).length,
                   playing: clips.filter((c) => c.vid && !c.vid.paused).length,
                   lastError }),
  };
  return handle;
}
