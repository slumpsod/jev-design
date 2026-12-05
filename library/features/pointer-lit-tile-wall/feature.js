// library/features/pointer-lit-tile-wall/feature.js
//
// A wall of identical flat tiles that behaves like a lit surface: an accent light rides under the pointer, the nearest
// tiles rise, lean toward it and take the accent colour, a click stamps a wave front that travels outward and settles,
// and when the pointer leaves the band the drawing stops where it is. One InstancedMesh, one pass per frame.
//
// Written from the behaviour recorded in library/sources/sites/motionsites-hero.yaml (study only; none of that
// site's code, textures or copy is used). Built on three.js's InstancedMesh / Raycaster / setColorAt API (MIT,
// (c) three.js authors), loaded from the kit's pinned CDN. The tile outline is a rounded-rectangle Shape extruded
// to a slab; the follow is S += (target - S) * (1 - exp(-dt * k)); the wave is a timestamp compared with each
// tile's distance from the origin, not a tween list.
import { CDN, reducedMotion } from "../../demo-kit/kit.js";

export const defaults = {
  "tile-px": 64, "tile-gap": 3, "lift-amount": 0.35, "lift-radius": 260,
  "light-colour": "#ff2a77", "hot-colour": "#ffdbe8", "deep-colour": "#9c0b47",
  "tile-colour": "#2c0a19", "page-colour": "#121212",
  "light-intensity": 38, "follow-ease": 6, "press-boost": 1.6,
  // added: how the click wave and the idle states behave
  "ripple-speed": 720, "ripple-width": 150, "ripple-strength": 1.1,
  "lean": 0.42,                       // rad a tile tips toward the light at the core
  "release": "freeze",                // freeze (the studied behaviour) | fade (the light dims when the pointer leaves)
  "idle-ripple": 0,                   // seconds between waves when nobody is touching it; 0 = off
  "intro": true,                      // one sweep and one wave on load, so the first frame is not a dead wall
  "bloom": 0.8,                      // strength of the CSS radial bloom behind the canvas
  "mask-from": 0.5,                   // where the bottom fade starts, 0..1 of the band height
  "pixel-ratio-cap": 2,
};

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  root = root && root.nodeType === 1 ? root : document.body;
  if (getComputedStyle(root).position === "static") root.style.position = "relative";
  const wrap = document.createElement("div");
  wrap.className = "pointer-lit-tile-wall";
  wrap.setAttribute("aria-hidden", "true");
  Object.assign(wrap.style, { position: "absolute", inset: "0", overflow: "hidden", pointerEvents: "none", zIndex: "0" });
  const bloom = document.createElement("div");
  Object.assign(bloom.style, { position: "absolute", inset: "0", transition: "opacity .7s ease" });
  const cv = document.createElement("canvas");
  Object.assign(cv.style, { position: "absolute", inset: "0", width: "100%", height: "100%", opacity: "0", transition: "opacity .7s ease" });
  wrap.append(bloom, cv);
  root.prepend(wrap);
  const fade = () => { const m = `linear-gradient(#000 ${k["mask-from"] * 100}%, transparent 100%)`; wrap.style.maskImage = wrap.style.webkitMaskImage = m; };
  fade();

  let T, R;
  try {
    T = await import(CDN.three);
    R = new T.WebGLRenderer({ canvas: cv, antialias: false, alpha: true, powerPreference: "high-performance" });
  } catch (e) {
    // no WebGL: the gradient bloom alone (never hundreds of animated tiles in the DOM)
    const lit = () => { bloom.style.background = `radial-gradient(60% 70% at 50% 40%, ${k["light-colour"]}55, transparent 70%)`; };
    lit();
    return { ok: false, why: "no WebGL", update(n) { Object.assign(k, n); lit(); fade(); }, destroy() { wrap.remove(); } };
  }
  R.setClearColor(0x000000, 0);
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(30, 1, 10, 20000);
  const topMat = new T.MeshBasicMaterial({ color: 0xffffff }), sideMat = new T.MeshBasicMaterial({ color: 0x8a8a8a });
  const dummy = new T.Object3D(), col = new T.Color(), cA = new T.Color(), cB = new T.Color(), cC = new T.Color(), cD = new T.Color();
  const ray = new T.Raycaster(), plane = new T.Plane(new T.Vector3(0, 0, 1), 0), hit = new T.Vector3(), ndc = new T.Vector2();
  const axis = new T.Vector3(), quat = new T.Quaternion();

  let W = 1, H = 1, cols = 0, rows = 0, key = "", mesh = null, geo = null, th = 0;
  let wallW = 0, wallH = 0, x0 = 0, y0 = 0;
  // light: S chases target, both in wall pixels with the origin at the band's centre, y up
  const S = { x: 0, y: 0 }, tgt = { x: 0, y: 0 }, parked = { x: 0, y: 0 };
  let press = 0, pressT = 0, level = 0, levelT = 0;     // level: how lit the wall is (0 when never touched / faded out)
  let inside = false, down = false, raf = 0, last = 0, dead = false, started = false;
  let waveT = -1e9, wave = { x: 0, y: 0 }, waveLife = 0, nextIdle = 0;

  const hex = (c) => cD.set(c);
  function build() {
    const t = k["tile-px"], nc = Math.ceil(W / t), nr = Math.ceil(H / t), kk = nc + ":" + nr + ":" + t;
    if (kk === key) return;
    key = kk; cols = nc; rows = nr;
    th = t * 0.8;
    if (mesh) { scene.remove(mesh); mesh.dispose(); geo.dispose(); }
    const s = t * 0.5, r = Math.min(t * 0.14, 10), sh = new T.Shape();       // rounded rectangle, quadratic corners
    sh.moveTo(-s + r, -s); sh.lineTo(s - r, -s); sh.quadraticCurveTo(s, -s, s, -s + r); sh.lineTo(s, s - r);
    sh.quadraticCurveTo(s, s, s - r, s); sh.lineTo(-s + r, s); sh.quadraticCurveTo(-s, s, -s, s - r);
    sh.lineTo(-s, -s + r); sh.quadraticCurveTo(-s, -s, -s + r, -s);
    geo = new T.ExtrudeGeometry(sh, { depth: th, bevelEnabled: false, curveSegments: 3 });
    geo.translate(0, 0, -th);                                               // the top face sits at z = 0
    mesh = new T.InstancedMesh(geo, [topMat, sideMat], cols * rows);
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.setColorAt(0, col.set(k["tile-colour"]));                           // allocates instanceColor
    scene.add(mesh);
    wallW = cols * t; wallH = rows * t; x0 = -wallW / 2 + t / 2; y0 = wallH / 2 - t / 2;
    // the wall is centred on the band; the light's parked spot is where the headline's centre sits
    parked.x = 0; parked.y = H * 0.12;
    if (!started || (!inside && level === 0)) { S.x = tgt.x = parked.x; S.y = tgt.y = parked.y; }
  }

  function size() {
    W = Math.max(1, wrap.clientWidth); H = Math.max(1, wrap.clientHeight);
    R.setPixelRatio(Math.min(k["pixel-ratio-cap"], devicePixelRatio || 1));
    R.setSize(W, H, false);
    camera.aspect = W / H;
    camera.position.z = (H / 2) / Math.tan((camera.fov * Math.PI) / 360);   // one world unit = one css pixel at z = 0
    camera.updateProjectionMatrix();
    build();
    draw(0);
  }

  const ss = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  function draw(now) {
    if (!mesh) return;
    const t = k["tile-px"], gap = Math.min(t - 2, k["tile-gap"]), sc = (t - gap) / t;
    const R0 = Math.max(20, k["lift-radius"]), sig2 = 2 * (R0 * 0.5) ** 2;
    const inten = (k["light-intensity"] / 38) * (1 + (k["press-boost"] - 1) * press) * level;
    const wr = (now - waveT) / 1000 * k["ripple-speed"], ws = Math.max(20, k["ripple-width"]);
    const wOn = now - waveT < waveLife && waveT > 0;
    const decay = wOn ? Math.max(0, 1 - (now - waveT) / waveLife) ** 1.4 : 0;
    hex(k["tile-colour"]); cA.copy(cD); hex(k["deep-colour"]); cB.copy(cD); hex(k["light-colour"]); cC.copy(cD);
    const cH = new T.Color(k["hot-colour"]);
    const liftPx = k["lift-amount"] * th * 2.4;
    let i = 0;
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++, i++) {
      const px = x0 + c * t, py = y0 - r * t;
      const dx = px - S.x, dy = py - S.y, d2 = dx * dx + dy * dy;
      let g = Math.exp(-d2 / sig2) * inten;
      if (wOn) {
        const wx = px - wave.x, wy = py - wave.y, d = Math.sqrt(wx * wx + wy * wy);
        g += Math.exp(-(((d - wr) / ws) ** 2)) * k["ripple-strength"] * decay;
      }
      const lift = Math.min(g, 1.6) * liftPx;
      const dl = Math.sqrt(d2) || 1;
      const lean = k["lean"] * Math.min(1, ss(0.05, 0.9, g)) * (1 - ss(0.9, 1.8, g) * 0.4);
      dummy.position.set(px, py, lift);
      dummy.scale.set(sc, sc, 1 + lift / th * 0.6);
      axis.set(dy / dl, -dx / dl, 0);                                         // tip the face toward the light
      quat.setFromAxisAngle(axis, wOn && g < 0.05 ? 0 : -lean);
      dummy.quaternion.copy(quat);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      const a = ss(0, 0.5, g), b = ss(0.3, 0.85, g), h = ss(0.8, 1.7, g);
      col.copy(cA).lerp(cB, a).lerp(cC, b).lerp(cH, h);
      mesh.setColorAt(i, col);
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.instanceColor.needsUpdate = true;
    sideMat.color.set(0x7a7a7a);
    const ax = (S.x / W + 0.5) * 100, ay = (0.5 - S.y / H) * 100;
    bloom.style.background = `radial-gradient(circle at ${ax.toFixed(1)}% ${ay.toFixed(1)}%, ${k["light-colour"]}${Math.round(Math.min(255, 255 * k["bloom"] * Math.min(1, 0.25 + level))).toString(16).padStart(2, "0")}, transparent ${(R0 / W * 190).toFixed(0)}%)`;
    R.render(scene, camera);
  }

  function setTarget(clientX, clientY) {
    const b = wrap.getBoundingClientRect();
    ndc.set(((clientX - b.left) / b.width) * 2 - 1, -(((clientY - b.top) / b.height) * 2 - 1));
    ray.setFromCamera(ndc, camera);
    if (ray.ray.intersectPlane(plane, hit)) { tgt.x = hit.x; tgt.y = hit.y; }
  }
  function stamp(x, y) {
    const far = Math.hypot(Math.max(Math.abs(x + W / 2), Math.abs(W / 2 - x)), Math.max(Math.abs(y + H / 2), Math.abs(H / 2 - y)));
    waveT = performance.now(); wave.x = x; wave.y = y;
    waveLife = ((far + 3 * k["ripple-width"]) / k["ripple-speed"]) * 1000;           // E = (distance + 3 sigma) / speed
    kick();
  }

  function step(now) {
    raf = 0; if (dead) return;
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    const f = 1 - Math.exp(-dt * k["follow-ease"]);
    S.x += (tgt.x - S.x) * f; S.y += (tgt.y - S.y) * f;
    press += ((down ? 1 : 0) - press) * (1 - Math.exp(-dt * 14));
    const want = inside || down ? 1 : k["release"] === "fade" ? 0 : level;
    level += (want - level) * (1 - Math.exp(-dt * 5));
    if (k["idle-ripple"] > 0 && !inside && now > nextIdle) { stamp((Math.random() - 0.5) * W * 0.8, (Math.random() - 0.3) * H * 0.4); nextIdle = now + k["idle-ripple"] * 1000; }
    draw(now);
    const settling = Math.abs(tgt.x - S.x) + Math.abs(tgt.y - S.y) > 0.4 || Math.abs(want - level) > 0.004 || Math.abs((down ? 1 : 0) - press) > 0.004;
    const waving = waveT > 0 && now - waveT < waveLife;
    // the studied rule: the loop runs only while there is something to move; with the pointer gone it stops where it is
    if (inside || down || settling || waving || k["idle-ripple"] > 0) kick();
  }
  function kick() { if (!raf && !dead && !reducedMotion) { last = performance.now(); raf = requestAnimationFrame(step); } }

  const rect = () => wrap.getBoundingClientRect();
  const within = (e) => { const b = rect(); return e.clientX >= b.left && e.clientX <= b.right && e.clientY >= b.top && e.clientY <= b.bottom; };
  const onMove = (e) => {
    if (e.pointerType === "touch" && !down) return;
    const was = inside; inside = within(e);
    if (inside) { setTarget(e.clientX, e.clientY); if (!was) { started = true; } kick(); }
    else if (was) kick();
  };
  const onDown = (e) => { if (!within(e)) return; down = true; inside = true; started = true; setTarget(e.clientX, e.clientY); stamp(tgt.x, tgt.y); kick(); };
  const onUp = () => { if (!down) return; down = false; if (matchMedia("(pointer: coarse)").matches) inside = false; kick(); };
  const onLeave = () => { inside = false; kick(); };
  addEventListener("pointermove", onMove, { passive: true });
  addEventListener("pointerdown", onDown, { passive: true });
  addEventListener("pointerup", onUp, { passive: true });
  addEventListener("pointercancel", onUp, { passive: true });
  document.documentElement.addEventListener("pointerleave", onLeave);
  const ro = new ResizeObserver(() => size()); ro.observe(wrap);
  const onVis = () => { if (document.hidden) { cancelAnimationFrame(raf); raf = 0; } else if (inside) kick(); };
  document.addEventListener("visibilitychange", onVis);

  size();
  // compile the shader before the reveal, then fade the canvas up over ~700 ms
  try { await R.compileAsync?.(scene, camera); } catch {}
  draw(0);
  requestAnimationFrame(() => { cv.style.opacity = "1"; });

  if (k["intro"] && !reducedMotion) {
    // one sweep across the wall and one wave, so a visitor who has not moved the mouse still meets a lit wall
    const t0 = performance.now(), from = { x: -W * 0.3, y: -H * 0.05 }, to = { x: parked.x, y: parked.y };
    level = 1; S.x = tgt.x = from.x; S.y = tgt.y = from.y; inside = false;
    const sweep = (now) => {
      if (dead || inside || down) return;
      const p = Math.min(1, (now - t0) / 1500), e = 1 - Math.pow(1 - p, 3);
      tgt.x = from.x + (to.x - from.x) * e; tgt.y = from.y + (to.y - from.y) * e;
      kick();
      if (p < 1) requestAnimationFrame(sweep);
      else if (k["release"] === "fade") { /* fades out on its own */ }
    };
    requestAnimationFrame(sweep);
    setTimeout(() => { if (!dead) stamp(parked.x, parked.y); }, 350);
    if (k["release"] === "fade") setTimeout(() => { if (!inside) kick(); }, 1600);
    // with release: "fade" and nobody in the band, the level eases to 0 after the sweep
    if (k["release"] !== "fade") { /* freeze keeps the sweep's end state */ }
  } else if (reducedMotion) { level = 0; draw(performance.now()); }

  return {
    ok: true, stamp, get light() { return { ...S }; },
    update(next) {
      const prev = { ...k }; Object.assign(k, next);
      fade();
      if (next["tile-px"] != null && next["tile-px"] !== prev["tile-px"]) { key = ""; build(); }
      if (next["pixel-ratio-cap"] != null) size();
      if (next["tile-px"] != null || !raf) draw(performance.now());
      if (next["page-colour"] != null) wrap.style.setProperty("--page", k["page-colour"]);
      kick(); return this;
    },
    destroy() {
      dead = true; cancelAnimationFrame(raf); ro.disconnect();
      removeEventListener("pointermove", onMove); removeEventListener("pointerdown", onDown);
      removeEventListener("pointerup", onUp); removeEventListener("pointercancel", onUp);
      document.documentElement.removeEventListener("pointerleave", onLeave);
      document.removeEventListener("visibilitychange", onVis);
      if (mesh) { mesh.dispose(); geo.dispose(); } topMat.dispose(); sideMat.dispose();
      R.dispose(); R.forceContextLoss(); wrap.remove();
    },
  };
}
