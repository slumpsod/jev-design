
// library/features/pointer-drawn-tape-ribbon/feature.js
// Our own build of the one-viewport hero described in library/sources/sites/laxspace.yaml (study only:
// none of that site's code, copy, images, fonts or 3D assets appear here). The maths - pointer path -> de-kink
// -> CatmullRomCurve3 -> hand-built strip with arc-length UVs, plus trimming the geometry to rewind - is
// written from the entry's `how`.
// Adapted patterns: oframe/ogl examples/curves.html (MIT, (c) OGL authors) for walking a 3D curve into a
// triangle strip; three.js core (MIT, (c) three.js authors) for CatmullRomCurve3 / BufferGeometry.
// The page owns the field colour, the copy and the pictures. This module draws what the pointer (and the
// wheel) makes, and reports the counters a legend can read.
import { CDN, reducedMotion } from "../../demo-kit/kit.js";

export const defaults = {
  // the object at the head of the path
  "roll-model": null,                 // url of a .glb spool (tape roll, paint reel, thread spool); null -> procedural spool
  "head-scale": 4.2,                 // model scale as the source stated it; spool radius = head-scale * 0.48
  "cast-shadow": true,               // soft gradient plane on the floor under the head
  // the printed strip
  "ribbon-half-width": 2,             // world units offset to each side of the path (the source used 2)
  "frame-images": [],               // image-list: one image per project, numbered in order
  "frame-length": 1.5,              // world units per printed frame = the arc-length uv divisor
  "frame-caption": true,            // tiny mirrored micro-label + index number on each frame
  "curve-type": "centripetal",      // centripetal | catmullrom | cardinal
  "curve-tension": 0.5,             // the source uses 0.8 once a path is finalised
  "de-kink-threshold": 90,          // degrees: insert averaged points where the turn is sharper than this
  "sample-count": 64,               // curve samples the strip is built from
  "draw-throttle": 16,             // ms between pointer samples
  "restart-on-press": true,         // pointerdown begins a new ribbon
  "stop-on-leave": true,            // pointerleave / touchend stops the drawing
  "wheel-pays-out": true,           // wheeling feeds the path as well as the pointer
  "floor-clamp": true,              // keep the strip just above the floor plane
  "swap-on-click": true,            // a click re-skins the strip with the next project's frames
  "swap-debounce": 200,             // ms
  "repeat-by-click-side": "left-wide-right-tight",   // | fixed | random
  "texture-compression": false,     // true + a .ktx2 url in "frame-images" -> KTX2Loader path
  // keyboard state
  "rewind-key": "Space",
  "orbit-key": "Tab",
  // scene framing (new knobs - see recipe notes)
  "world-height": 12,               // world units in the viewport height; px-per-unit = world-height / viewportH
  "head-start": "left-of-centre",   // where the roll sits before anything is drawn
  "stats-hook": null,               // fn({points,fps,drawing,rewinding,orbiting}) for a live legend
  "mode": "live",                   // | pre-drawn: one authored ribbon, no listeners - what the capability gate picks
};

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const host = (root && root.nodeType === 1) ? root : document.body;
  const cleanup = [];
  const listen = (t, n, f, o) => { t.addEventListener(n, f, o); cleanup.push(() => t.removeEventListener(n, f, o)); };
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches || reducedMotion;

  const box = document.createElement("div");
  box.className = "pointer-tape-ribbon";
  host.appendChild(box);
  const canvas = document.createElement("canvas");
  box.appendChild(canvas);

  const THREE = await import(CDN.three);
  const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
  let ok = false;
  try {
    const p = document.createElement("canvas");
    if (!p.getContext("webgl2") && !p.getContext("webgl")) throw 0;
    var renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
    renderer.setClearAlpha(0);                       // the page's flat field shows through
    ok = true;
  } catch (e) { renderer = null; ok = false; }     // no_webgl fallback: the 2D stand-in below

  // ------------------------------------------------------------------ scene
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 200);
  const view = { yaw: 0, pitch: 0, dist: 16.5 };      // the camera rides a solved orbit around the drawing plane
  let orbiting = false, dragFrom = null;
  const fit = () => {
    view.dist = (k["camera-fit"] === false) ? Number(k["camera-z"])
      : (Number(k["world-height"]) / 2) / Math.tan((40 * Math.PI / 180) / 2);
  };
  const place = () => {
    fit();
    camera.position.set(Math.sin(view.yaw) * view.dist * 0.6, Math.sin(view.pitch) * view.dist * 0.6,
      Math.cos(view.yaw) * view.dist * Math.cos(view.pitch));
    camera.lookAt(0, 0, 0);
  };
  place();
  scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8a8a, 1.35));
  const dl = new THREE.DirectionalLight(0xffffff, 1.1); dl.position.set(-5, 11, 8); scene.add(dl);

  // concentric striations seen on the end face of a wound roll
  const striation = (() => {
    const c = document.createElement("canvas"); c.width = c.height = 512;
    const x = c.getContext("2d"); x.fillStyle = "#d9d8d4"; x.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 58; i++) {
      x.beginPath(); x.arc(256, 256, 22 + i * 4, 0, Math.PI * 2);
      x.strokeStyle = i % 2 ? "rgba(0,0,0,.11)" : "rgba(255,255,255,.20)";
      x.lineWidth = 1.3 + (i % 5) * .4; x.stroke();
    }
    return new THREE.CanvasTexture(c);
  })();
  const softShadow = (() => {
    const c = document.createElement("canvas"); c.width = c.height = 256;
    const x = c.getContext("2d");
    const g = x.createRadialGradient(128, 128, 10, 128, 128, 122);
    g.addColorStop(0, "rgba(0,0,0,.30)"); g.addColorStop(1, "rgba(0,0,0,0)");
    x.fillStyle = g; x.fillRect(0, 0, 256, 256);
    return new THREE.CanvasTexture(c);
  })();

  function spool(scale) {                        // procedural stand-in for a glb model
    const r = scale * 0.48, th = r * 0.46, g = new THREE.Group();
    const wound = new THREE.Mesh(new THREE.CylinderGeometry(r, r, th, 64),
      new THREE.MeshStandardMaterial({ color: 0xe4e3df, roughness: .95 }));
    const core = new THREE.Mesh(new THREE.CylinderGeometry(r * .34, r * .34, th * 1.16, 48),
      new THREE.MeshStandardMaterial({ color: 0x6f6f6b, roughness: 1 }));
    [wound, core].forEach(m => { m.rotation.x = Math.PI / 2; g.add(m); });
    const face = new THREE.MeshStandardMaterial({ map: striation, roughness: .9 });
    for (const s of [1, -1]) {
      const f = new THREE.Mesh(new THREE.CircleGeometry(r, 64), face);
      f.position.z = s * th / 2 * 1.01; f.rotation.y = s > 0 ? 0 : Math.PI; g.add(f);
    }
    return g;
  }
  const roll = new THREE.Group();
  const head = spool(k["head-scale"]);
  roll.add(head); scene.add(roll);
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({ map: softShadow, transparent: true, depthWrite: false }));
  shadow.position.set(0, -1, -0.4);          // a billboard, not a ground plane: the camera looks straight on,
  shadow.visible = !!k["cast-shadow"]; scene.add(shadow);   // so a horizontal plane would be invisible edge-on

  const FLOOR = () => -k["world-height"] * 0.28;

  // ------------------------------------------------------------------ the printed film
  const stripMat = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide, toneMapped: false });
  const strip = new THREE.Mesh(new THREE.BufferGeometry(), stripMat);
  scene.add(strip);
  let images = [], tile = null, frameIndex = 0, uScale = 1 / k["frame-length"], sideMult = 1, printed = true;
  const tainted = (c) => { try { c.getContext("2d").getImageData(0, 0, 1, 1); return false; } catch (e) { return true; } };

  function buildTile() {                       // one tile per frame: image, gutters, perforations, micro-label
    const n = Math.max(1, images.length), W = 512, H = 512, g = document.createElement("canvas");
    g.width = W * n; g.height = H;
    const x = g.getContext("2d");
    x.fillStyle = "#f2f1ed"; x.fillRect(0, 0, g.width, g.height);
    for (let i = 0; i < n; i++) {
      const pad = 30, gutter = 16, im = images[i];
      if (im && im.complete && im.naturalWidth) x.drawImage(im, i * W + gutter, pad, W - gutter * 2, H - pad * 2);
      else { x.fillStyle = `hsl(${(i * 47) % 360} 40% 46%)`; x.fillRect(i * W + gutter, pad, W - gutter * 2, H - pad * 2); }
      x.fillStyle = "rgba(0,0,0,.55)";                       // film perforations along both edges
      for (let s = 0; s < 9; s++) {
        const px = i * W + 8 + s * (W - 16) / 9;
        x.fillRect(px, 8, W / 30, 13); x.fillRect(px, H - 21, W / 30, 13);
      }
      if (k["frame-caption"]) {                                // mirrored on purpose: the film reads reversed
        x.save(); x.translate(i * W + 26, H - 22); x.rotate(Math.PI); x.translate(-(W - 26), 0);
        x.fillStyle = "rgba(255,255,255,.8)"; x.font = "500 20px ui-monospace, monospace";
        x.fillText(String(i + 1).padStart(2, "0") + "  PRINT FRAME", 0, 0); x.restore();
      }
    }
    if (tainted(g)) printed = false;      // a tainted canvas cannot be uploaded: fall back to unprinted frames
    const t = new THREE.CanvasTexture(g);
    t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.ClampToEdgeWrapping;
    t.colorSpace = THREE.SRGBColorSpace; t.repeat.x = 1 / n; t.anisotropy = 8;
    return { tex: t, canvas: g };
  }

  // ------------------------------------------------------------------ path state
  let pts = [], full = [], rewinding = false, rewindK = 0, drawing = true, lastPush = 0, lastSwap = 0;
  let points = 0, fps = 0, framesRendered = 0, tPrev = performance.now();

  const halfX = () => (k["world-height"] / 2) * (box.clientWidth / box.height || 1.6);
  const headStart = () => {
    const fx = k["head-start"] === "right-of-centre" ? 0.34 : k["head-start"] === "centre" ? 0 : -0.34;
    return V3(halfX() * fx, k["world-height"] * 0.16, 0);
  };
  function authored() {                        // one pre-drawn ribbon: reduced motion, or a still stand-in
    const H = k["world-height"] / 2, W = halfX(), out = [];
    for (let i = 0; i <= 30; i++) {
      const u = i / 30;
      out.push(V3(-W * .8 + u * W * 1.6, H * (.28 - .42 * Math.sin(u * 6.4) * Math.cos(u * 2.2)), 0));
    }
    return out;
  }
  function deKink(list, deg) {
    if (list.length < 3 || !deg) return list.slice();
    const out = [list[0]], cos = Math.cos(deg * Math.PI / 180);
    for (let i = 1; i < list.length; i++) {
      const a = out.length ? out[out.length - 1] : list[i - 1], b = list[i];
      if (i + 1 < list.length) {
        const c = list[i + 1];
        const v1 = b.clone().sub(a).normalize(), v2 = c.clone().sub(b).normalize();
        if (v1.dot(v2) < cos) out.push(b.clone().add(a).multiplyScalar(.5));
      }
      out.push(b);
    }
    return out;
  }
  const safe = (list) => {                 // a one-point path is not a curve: pad it before anything samples it
    if (list.length >= 2) return list;
    const a = list[0] || headStart();
    return [a, a.clone().add(V3(0.002, 0, 0))];
  };
  const curve = (list) => new THREE.CatmullRomCurve3(deKink(safe(list), k["de-kink-threshold"]),
    false, k["curve-type"], rewinding ? Math.max(k["curve-tension"], .8) : k["curve-tension"]);

  function rebuild(list, n) {                          // hand-built strip, arc-length uvs, rebuilt each frame
    n = Math.max(2, Math.min(512, Math.round(n)));
    const P = curve(safe(list)).getPoints(n - 1);
    const pos = new Float32Array(n * 6), uv = new Float32Array(n * 4), idx = [];
    const half = k["ribbon-half-width"], div = (1 / k["frame-length"]) * sideMult;
    let arc = 0;
    const face = V3(0, 0, 1);        // offset runs in the drawing plane, around the path's own normal: the source
    // laid its tape on a floor, where that normal gave (-z, 0, x); here the path sits in the screen plane, so
    // the perpendicular is (t.y, -t.x, 0) - otherwise the band stands edge-on and reads as a hairline.
    for (let i = 0; i < n; i++) {
      const p = P[i], t = P[Math.min(n - 1, i + 1)].clone().sub(P[Math.max(0, i - 1)]);
      let s = t.clone().cross(face);
      if (s.lengthSq() < 1e-8) s.set(1, 0, 0); else s.normalize();
      if (i) arc += P[i].distanceTo(P[i - 1]);
      const c = p.clone();
      if (k["floor-clamp"]) c.y = Math.max(c.y, FLOOR() + half);   // the whole band, not just its centre line
      pos[i * 6 + 0] = c.x + s.x * half; pos[i * 6 + 1] = c.y + s.y * half; pos[i * 6 + 2] = c.z + s.z * half;
      pos[i * 6 + 3] = c.x - s.x * half; pos[i * 6 + 4] = c.y - s.y * half; pos[i * 6 + 5] = c.z - s.z * half;
      uv[i * 4 + 0] = arc * div; uv[i * 4 + 1] = 0; uv[i * 4 + 2] = arc * div; uv[i * 4 + 3] = 1;
      if (i < n - 1) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    }
    strip.geometry.dispose();
    const g = new THREE.BufferGeometry();
    const pa = new THREE.Float32BufferAttribute(pos, 3), ua = new THREE.Float32BufferAttribute(uv, 2);
    pa.setUsage(THREE.DynamicDrawUsage); ua.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute("position", pa); g.setAttribute("uv", ua); g.setIndex(idx);
    strip.geometry = g;
  }

  // ------------------------------------------------------------------ input plumbing
  const toWorld = (cx, cy) => {
    const r = box.getBoundingClientRect(), H = k["world-height"] / 2;
    return V3(((cx - r.left) / r.width * 2 - 1) * halfX(), -((cy - r.top) / r.height * 2 - 1) * H, 0);
  };
  const push = (p) => {
    const now = performance.now();
    if (now - lastPush < k["draw-throttle"]) return;
    lastPush = now; pts.push(p); points = pts.length;
  };
  if (!reduce && k["mode"] !== "pre-drawn") {
    listen(window, "pointermove", e => { if (!orbiting) push(toWorld(e.clientX, e.clientY)); });
    listen(window, "pointerdown", () => { drawing = true; if (k["restart-on-press"]) { pts = [headStart()]; } });
    listen(window, "pointerleave", () => { if (k["stop-on-leave"]) drawing = false; });
    listen(window, "touchmove", e => { if (!orbiting && e.touches[0]) push(toWorld(e.touches[0].clientX, e.touches[0].clientY)); }, { passive: true });
    listen(window, "touchstart", () => { drawing = true; if (k["restart-on-press"]) pts = [headStart()]; }, { passive: true });
    listen(window, "touchend", () => { drawing = false; }, { passive: true });
    listen(window, "wheel", e => {
      if (!k["wheel-pays-out"] || orbiting) return;
      drawing = true;
      if (!pts.length) pts = [headStart()];
      // a wheel pays out a whole run of tape at once: the count follows the delta, the heading turns as it
      // goes so the strip loops the way a long drag does
      const n = Math.max(1, Math.min(14, Math.round(Math.abs(e.deltaY) / 30)));
      const a0 = (performance.now() * .0016) % (Math.PI * 2);
      for (let i = 1; i <= n; i++) {
        const prev = pts[pts.length - 1], a = a0 + i * .34;
        pts.push(prev.clone().add(V3(Math.cos(a) * 1.05, Math.sin(a * 1.5) * .75, 0)));
      }
      points = pts.length;
    }, { passive: true });
    listen(window, "click", e => {
      if (!k["swap-on-click"]) return;
      const now = performance.now();
      if (now - lastSwap < k["swap-debounce"]) return;
      lastSwap = now;
      frameIndex = (frameIndex + 1) % Math.max(1, images.length);
      sideMult = k["repeat-by-click-side"] === "fixed" ? 1
        : k["repeat-by-click-side"] === "random" ? .85 + Math.random() * .4
        : (e.clientX < innerWidth / 2 ? 1 / 1.15 : 1 / .87);       // wide frames left, tight right
      if (tile) { tile.tex.offset.x = frameIndex / Math.max(1, images.length); }
    });
    listen(window, "keydown", e => {
      if (e.code === k["orbit-key"]) { orbiting = !orbiting; dragFrom = null; }
      else if (e.code === k["rewind-key"]) {
        rewinding = !rewinding;
        if (rewinding) { full = pts.slice(); rewindK = full.length; }
      }
    });
    // dragging while orbit is on turns the camera, so the ribbon can be read from any angle
    listen(window, "pointerdown", e => { if (orbiting) dragFrom = [e.clientX, e.clientY]; });
    listen(window, "pointermove", e => {
      if (!orbiting || !dragFrom) return;
      view.yaw += (e.clientX - dragFrom[0]) * .004;
      view.pitch = Math.max(-.5, Math.min(1.2, view.pitch + (e.clientY - dragFrom[1]) * .004));
      dragFrom = [e.clientX, e.clientY]; place();
    });
    listen(box, "pointerdown", () => {});            // keeps the layer hit-testable for touch rewinds
    if (matchMedia("(hover: none) and (pointer: coarse)").matches) {
      const btn = document.createElement("button");
      btn.className = "pointer-tape-ribbon-rewind"; btn.textContent = "Rewind"; btn.setAttribute("aria-label", "Rewind the ribbon");
      btn.onclick = () => { rewinding = !rewinding; if (rewinding) { full = pts.slice(); rewindK = full.length; } };
      box.appendChild(btn); cleanup.push(() => btn.remove());
    }
  }

  // ------------------------------------------------------------------ 2D stand-in (no WebGL)
  function draw2d() {
    const x = canvas.getContext("2d"); if (!x) return;
    const w = canvas.width, h = canvas.height, H = k["world-height"], sc = h / H;
    x.clearRect(0, 0, w, h);
    const list = (pts.length ? pts : authored()).map(p => [w / 2 + p.x * sc, h / 2 - p.y * sc]);
    x.lineJoin = x.lineCap = "round";
    x.strokeStyle = "rgba(242,241,237,.96)"; x.lineWidth = k["ribbon-half-width"] * 2 * sc;
    x.beginPath(); list.forEach((p, i) => i ? x.lineTo(p[0], p[1]) : x.moveTo(p[0], p[1])); x.stroke();
    if (!tile) return;
    const cw = k["frame-length"] * sc * sideMult, ch = k["ribbon-half-width"] * 2 * sc;
    const fw = tile.canvas.width / Math.max(1, images.length);
    for (let i = 0; i < list.length - 1; i++) {
      const [ax, ay] = list[i], [bx, by] = list[i + 1], d = Math.hypot(bx - ax, by - ay);
      x.save(); x.translate(ax, ay); x.rotate(Math.atan2(by - ay, bx - ax));
      x.drawImage(tile.canvas, frameIndex * fw, 0, fw, tile.canvas.height, 0, -ch / 2, Math.min(cw, d), ch);
      x.restore();
    }
  }

  // ------------------------------------------------------------------ images
  async function setImages(list) {
    images = (list || []).slice(0, 24).map(src => {
      const im = new Image();
      im.crossOrigin = "anonymous";        // picsum / any CORS-enabled host: a tainted canvas cannot be uploaded to WebGL
      im.referrerPolicy = "no-referrer";
      im.src = src; return im;
    });
    if (tile) { tile.tex.dispose(); }
    await Promise.all(images.map(im => new Promise(r => { im.onload = r; im.onerror = r; })));
    tile = buildTile();
    if (!printed) { images = []; tile = buildTile(); }   // retry once with drawn frames only, never a tainted upload
    stripMat.map = tile.tex; stripMat.needsUpdate = true;
  }

  // ------------------------------------------------------------------ loop
  let raf = 0;
  function frame() {
    raf = requestAnimationFrame(frame);
    let list = pts;
    if (rewinding) { rewindK -= Math.max(1, full.length / 90); if (rewindK <= 2) { rewinding = false; pts = [headStart()]; full = []; } }
    if (rewinding) list = full.slice(0, Math.max(2, Math.round(rewindK)));
    if (!list.length) list = reduce ? authored() : [];
    const grown = safe(list);
    strip.visible = grown !== list || list.length >= 2;
    rebuild(grown, k["sample-count"] + Math.max(2, list.length));
    if (reduce) strip.visible = true;
    const c = curve(grown), tail = c.getPoint(1);
    roll.position.set(tail.x, (k["floor-clamp"] ? Math.max(tail.y, FLOOR() + k["head-scale"] * .48) : tail.y), tail.z);
    roll.rotation.y = c.getTangent(1).x * .5 + performance.now() * .00005;
    roll.visible = strip.visible;
    if (shadow.visible) {
      const r = k["head-scale"] * 0.48;
      shadow.position.set(tail.x - r * 0.35, tail.y - r * 1.05, tail.z - 0.4);
      shadow.scale.setScalar(r * 3.1);
    }
    if (ok) renderer.render(scene, camera); else draw2d();
    framesRendered++;
    const now = performance.now();
    if (now - tPrev > 500) { fps = Math.round(framesRendered * 1000 / (now - tPrev)); framesRendered = 0; tPrev = now; }
    if (k["stats-hook"]) k["stats-hook"]({ points: points, fps, drawing, rewinding, orbiting });
  }
  const ro = new ResizeObserver(() => resize());
  function resize() {
    place();
    const w = box.clientWidth || 1, h = box.clientHeight || 1;
    if (ok) { renderer.setSize(w, h); renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1)); }
    else { canvas.width = w; canvas.height = h; }
    canvas.style.width = w + "px"; canvas.style.height = h + "px";
    camera.aspect = w / h; place(); camera.updateProjectionMatrix();
  }
  ro.observe(box);
  resize();
  if (k["frame-images"]) setImages(k["frame-images"]);
  if (reduce || k["mode"] === "pre-drawn") { pts = authored(); rebuild(pts, 200); roll.updateMatrixWorld(); }
  raf = requestAnimationFrame(frame);

  return {
    update(next) {
      Object.assign(k, next);
      if (next["head-scale"]) head.scale.setScalar(next["head-scale"] / defaults["head-scale"]);
      if (next["frame-images"]) setImages(next["frame-images"]);
      if (next["world-height"] || next["camera-z"] || "camera-fit" in next) { place(); resize(); }
      shadow.visible = !!k["cast-shadow"];
      if (next["curve-type"]) { /* re-read on the next rebuild */ }
    },
    setImages,
    // what a page hands to one-shot-glitch-pass: the pass composites the scene the page already has
    scene3d() { return ok ? { renderer, scene, camera, canvas } : null },
    state() { return { points, fps, drawing, rewinding, orbiting, webgl: ok, images: images.length, frameIndex, printed,
      stripVisible: strip.visible, rollVisible: roll.visible, verts: strip.geometry.getAttribute("position")?.count || 0,
      cam: camera.position.toArray(), roll: roll.position.toArray(), map: !!stripMat.map, dist: view.dist,
      info: ok ? { calls: renderer.info.render.calls, tris: renderer.info.render.triangles, geoms: renderer.info.memory.geometries } : null }; },
    destroy() {
      cancelAnimationFrame(raf); ro.disconnect(); cleanup.forEach(f => f());
      strip.geometry.dispose(); stripMat.dispose();
      if (tile) tile.tex.dispose(); striation.dispose(); softShadow.dispose();
      if (ok) renderer.dispose();
      box.remove();
    },
  };
}
