// library/features/drag-scrub-page-turn/feature.js
//
// The long read is one object: a bound board book lying on a dark floor. A swipe turns a page - the leaf bends off
// the block, arcs over the spine and lies flat on the other side - and every input (drag, half-screen clicks, arrow
// keys, a chapter index in another module) writes one number, the progress. Page p of the read lies open at p = 1..n;
// p = 0 is the closed book. Nothing scrolls.
//
// Geometry, bending and lighting are ours on three.js (MIT); the glide between pages is GSAP core (free standard
// licence). Written from our own reading of library/sources/sites/whitekids.yaml (study only: none of its code,
// model, copy, art or fonts are used).
import { CDN, reducedMotion } from "../../demo-kit/kit.js";

export const defaults = {
  "page-count": 5,                    // spreads; the cover and page-count - 1 leaves turn
  "cover-art": [],                    // one canvas or url for the front board
  "page-art": [],                     // right-hand page of each spread
  "left-art": [],                     // left-hand page of each spread (the first is the inside of the cover)
  "object-ratio": 1.395,              // page height over width
  "leaf-thickness": 0.0078,           // in page widths
  "corner-radius": 0.1,               // the two outer corners, in page widths
  "curl": 1.5,                        // rad the outer edge lags the spine mid-turn
  "cover-colour": "#0e1217",
  "page-colour": "#ece7dc",
  "board-edge": "#1c1d20",            // the cut edge of the cover boards
  "shadow-strength": 1,               // the contact shadow on the floor
  "edge-colours": ["#b8714a", "#e6dcc8", "#152f55", "#c98a5e", "#e9e2d2", "#2b4a78"],   // cut edge of each leaf
  "cover-roughness": 0.33,
  "cover-sheen": 0.3,                  // strength of the light's pool on the cover
  "print-glow": 1,                  // the cover print keeps this much of its own value in the dark
  "floor-texture": "brushed",         // | none
  "floor-colour": "#2b2c2e",
  "closed-view": { distance: 4.17, elevation: 32.1, yaw: 18, "shift-y": -0.062 },   // distance in page widths, shift in stage heights
  "open-view": { distance: 3.55, elevation: 66, yaw: 0, "shift-y": 0.0 },
  "narrow-scale": 1.12,               // a stage narrower than 1:1 pulls the camera back by this
  "camera-fov": 36,
  "sheen-at": [0.5, 0.07],            // where the light's reflection sits on the closed cover (0..1 across, 0..1 from the top)
  "key-intensity": 1.5,
  "open-intensity": 3,              // the key once the paper is up
  "fill-intensity": 0.25,
  "exposure": 1,
  "flip-duration": 0.9,               // s for one click or key step
  "jump-duration": 1.5,
  "jump-ease": "power3.inOut",
  "drag-surface-width": 0.45,         // stage widths of travel that turn one page
  "snap": true,
  "throw-momentum": true,
  "click-zones": true,
  "keyboard-step": true,
  "ignore-input-on": ".dspt-interactive,a,button",
  "pointer-parallax": 0.12,           // page widths the camera travels with the eased pointer
  "light-parallax": 0.35,             // share of the cover the sheen travels
  "ambient-drift": true,
  "pixel-ratio-cap": 2,
  "clear-colour": "#000000",
};

const lerp = (a, b, t) => a + (b - a) * t, clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), smooth = t => t * t * (3 - 2 * t);

// hand-brushed floor: long tapering black strokes on near-black, as paint dragged one way
function brushedFloor(colour) {
  const c = document.createElement("canvas"); c.width = c.height = 2048; const g = c.getContext("2d"); let s = 7; const R = () => (s = (s * 16807) % 2147483647) / 2147483647;
  g.fillStyle = colour; g.fillRect(0, 0, 2048, 2048);
  const stroke = (x, y, len, w, a) => { for (const ox of [-2048, 0, 2048]) { g.save(); g.translate(x + ox, y); g.rotate(-0.05 + R() * .1); g.fillStyle = `rgba(0,0,0,${a})`;
    g.beginPath(); g.moveTo(0, 0); for (let i = 1; i <= 12; i++) g.lineTo(len * i / 12, -w * Math.sin(Math.PI * i / 12) ** .6 * (.4 + R() * .6)); for (let i = 12; i >= 0; i--) g.lineTo(len * i / 12 - R() * 9, w * .5 * Math.sin(Math.PI * i / 12) * R()); g.fill(); g.restore(); } };
  for (let i = 0; i < 520; i++) stroke(R() * 2048, R() * 2048, 120 + R() * 520, 1 + R() * 4, .25 + R() * .3);
  for (let i = 0; i < 46; i++) stroke(R() * 2048, R() * 2048, 90 + R() * 190, 8 + R() * 16, .95);
  for (let i = 0; i < 300; i++) { g.fillStyle = `rgba(190,200,215,${R() * .035})`; g.fillRect(R() * 2048, R() * 2048, 200 + R() * 500, 1 + R() * 2); }
  return c;
}

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs }, stage = root?.nodeType === 1 ? root : document.body;
  const [THREE, g_] = await Promise.all([import(CDN.three), import(CDN.gsap)]), gsap = g_.gsap || g_.default;
  const pages = Math.max(1, Math.round(k["page-count"])), P = { value: 0 }, pointer = { x: 0, y: 0 }, aim = { x: 0, y: 0 }, observers = [], off = [];
  const on = (t, e, f, o) => { t.addEventListener(e, f, o); off.push(() => t.removeEventListener(e, f, o)); };
  let renderer; try { renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" }); } catch { renderer = null; }
  const ign = k["ignore-input-on"], W = 1, H = +k["object-ratio"], th = +k["leaf-thickness"], rad = +k["corner-radius"], N = pages + 1;   // elements: cover, leaves, back board
  let raf = 0, tween = null, dead = false;
  const go = (v, d, ease) => { tween?.kill(); v = clamp(v, 0, pages); if (reducedMotion) { P.value = v; return; } tween = gsap.to(P, { value: v, duration: d, ease: ease || k["jump-ease"] }); };
  const step = (d, dur) => go(Math.round(P.value) + d, dur ?? k["flip-duration"], "power2.inOut");
  const lift = { rotation: { x: 0 } };                         // the cover's extra opening, for a hover to write

  // ---- input
  let drag = null;
  on(stage, "pointerdown", e => { if (e.button || e.target.closest?.(ign)) return; drag = { x: e.clientX, y: e.clientY, p: P.value, t: performance.now(), moved: 0, lx: e.clientX, lt: performance.now(), v: 0 }; });
  on(window, "pointermove", e => {
    aim.x = clamp(e.clientX / innerWidth * 2 - 1, -1, 1); aim.y = clamp(e.clientY / innerHeight * 2 - 1, -1, 1);
    if (!drag) return; const dx = e.clientX - drag.x, now = performance.now(); drag.moved = Math.max(drag.moved, Math.abs(dx));
    if (drag.moved > 6) { tween?.kill(); P.value = clamp(drag.p - dx / (stage.clientWidth * k["drag-surface-width"]), 0, pages); }
    drag.v = (drag.lx - e.clientX) / Math.max(8, now - drag.lt); drag.lx = e.clientX; drag.lt = now;
  }, { passive: true });
  const up = e => { if (!drag) return; const d = drag; drag = null;
    if (d.moved > 6) { if (k.snap) go(Math.round(P.value + (k["throw-momentum"] ? clamp(d.v * .25, -.45, .45) : 0)), .6, "power2.out"); return; }
    if (k["click-zones"] && e.type === "pointerup") step(P.value < .01 ? 1 : e.clientX < stage.getBoundingClientRect().left + stage.clientWidth / 2 ? -1 : 1); };
  on(window, "pointerup", up); on(window, "pointercancel", up);
  if (k["keyboard-step"]) on(window, "keydown", e => { const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (d && !e.target.closest?.("input,textarea,select")) { step(d); e.preventDefault(); } });

  // ---- no WebGL: the cover as a picture, the input still drives the number
  if (!renderer) {
    const art = k["cover-art"][0]; if (art) { const im = new Image(); im.className = "dspt-still"; im.alt = ""; im.src = art.toDataURL ? art.toDataURL() : art; stage.append(im); }
  }
  let scene, camera, rig, book, els = [], key, fill, floorMat, frontMats = [], coverMat, floor, shadow, fw = 0, fh = 0;
  const texOf = a => { if (!a) return null; const t = a.toDataURL ? new THREE.CanvasTexture(a) : new THREE.TextureLoader().load(a); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
  const NX = 44, NZ = 18;
  // one board: a top sheet, a bottom sheet and the cut edge, all bent together on the CPU
  function makeLeaf(matTop, matBottom, matEdge) {
    const top = [], uvT = [], uvB = [], zmax = x => x > W - rad ? H / 2 - rad + Math.sqrt(Math.max(0, rad * rad - (x - (W - rad)) ** 2)) : H / 2;
    for (let i = 0; i <= NX; i++) { const u = i / NX, x = u < .8 ? u / .8 * (W - rad) : W - rad + rad * Math.sin((u - .8) / .2 * Math.PI / 2); for (let j = 0; j <= NZ; j++) { const z = (j / NZ * 2 - 1) * zmax(x); top.push([x, z]); uvT.push(x / W, .5 - z / H); uvB.push(1 - x / W, .5 - z / H); } }
    const n = top.length, idxT = [], idxB = [], at = (i, j) => i * (NZ + 1) + j;
    for (let i = 0; i < NX; i++) for (let j = 0; j < NZ; j++) { const a = at(i, j), b = at(i + 1, j), c = at(i + 1, j + 1), d = at(i, j + 1); idxT.push(a, d, c, a, c, b); idxB.push(a, c, d, a, b, c); }
    const rim = []; for (let i = 0; i <= NX; i++) rim.push(at(i, NZ)); for (let j = NZ - 1; j >= 0; j--) rim.push(at(NX, j)); for (let i = NX - 1; i >= 0; i--) rim.push(at(i, 0)); for (let j = 1; j < NZ; j++) rim.push(at(0, j)); rim.push(rim[0]);
    const geo = (count, uv, idx) => { const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(count * 3), 3)); g.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(count * 3), 3)); if (uv) g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(uv), 2)); g.setIndex(idx); return g; };
    const gT = geo(n, uvT, idxT), gB = geo(n, uvB, idxB), eIdx = []; for (let i = 0; i < rim.length - 1; i++) eIdx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); const gE = geo(rim.length * 2, null, eIdx);
    const grp = new THREE.Group(); [[gT, matTop], [gB, matBottom], [gE, matEdge]].forEach(([g, m]) => { const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; grp.add(mesh); });
    const xs = []; for (let i = 0; i <= NX; i++) xs.push(top[at(i, 0)][0]);
    let last = NaN, lastY = NaN;
    return { grp, shape(t, y, curl) {
      if (t === last && y === lastY) return; last = t; lastY = y;
      const a = Math.PI * t, lag = curl * Math.sin(Math.PI * t), px = new Float32Array(NX + 1), py = new Float32Array(NX + 1), nx = new Float32Array(NX + 1), ny = new Float32Array(NX + 1); let X = 0, Y = y;
      for (let i = 0; i <= NX; i++) { const s = xs[i] / W, th_ = a + lag * (.42 - s) * (t < .5 ? 1 : 1); const A = clamp(th_, 0, Math.PI); if (i) { const dx = xs[i] - xs[i - 1]; X += Math.cos(A) * dx; Y += Math.sin(A) * dx; } px[i] = X; py[i] = Math.max(Y, .0005); nx[i] = -Math.sin(A); ny[i] = Math.cos(A); }
      const pT = gT.attributes.position.array, pB = gB.attributes.position.array, nT = gT.attributes.normal.array, nB = gB.attributes.normal.array;
      for (let i = 0; i <= NX; i++) for (let j = 0; j <= NZ; j++) { const q = at(i, j), o = q * 3, z = top[q][1]; pT[o] = px[i] + nx[i] * th; pT[o + 1] = py[i] + ny[i] * th; pT[o + 2] = z; pB[o] = px[i]; pB[o + 1] = py[i]; pB[o + 2] = z; nT[o] = nx[i]; nT[o + 1] = ny[i]; nB[o] = -nx[i]; nB[o + 1] = -ny[i]; nT[o + 2] = nB[o + 2] = 0; }
      const pE = gE.attributes.position.array, nE = gE.attributes.normal.array; rim.forEach((q, r) => { for (let c = 0; c < 3; c++) { pE[r * 6 + c] = pT[q * 3 + c]; pE[r * 6 + 3 + c] = pB[q * 3 + c]; } const i = q / (NZ + 1) | 0, z = top[q][1], side = Math.abs(z) > H / 2 - rad * .6 ? Math.sign(z) : 0, ex = side ? 0 : (xs[i] < .01 ? -1 : 1) * ny[i], ey = side ? .35 : .35; for (const c of [0, 3]) { nE[r * 6 + c] = ex; nE[r * 6 + c + 1] = ey; nE[r * 6 + c + 2] = side; } });
      for (const g of [gT, gB, gE]) { g.attributes.position.needsUpdate = g.attributes.normal.needsUpdate = true; }
    }, dispose() { gT.dispose(); gB.dispose(); gE.dispose(); } };
  }
  if (renderer) {
    renderer.setClearColor(k["clear-colour"]); renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = k.exposure; renderer.domElement.className = "dspt-canvas"; stage.prepend(renderer.domElement);
    renderer.domElement.setAttribute("aria-hidden", "true");
    scene = new THREE.Scene(); camera = new THREE.PerspectiveCamera(k["camera-fov"], 1, .1, 60); rig = new THREE.Group(); rig.add(camera); scene.add(rig); book = new THREE.Group(); scene.add(book);
    if (k["floor-texture"] !== "none") { const t = new THREE.CanvasTexture(brushedFloor(k["floor-colour"])); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(2, 2); t.anisotropy = 8; floorMat = new THREE.MeshStandardMaterial({ map: t, roughness: 1, metalness: 0 }); floor = new THREE.Mesh(new THREE.PlaneGeometry(22, 22), floorMat); floor.rotation.set(-Math.PI / 2, 0, .62); floor.position.y = -.004; scene.add(floor); }
    { const c = document.createElement("canvas"); c.width = c.height = 256; const g = c.getContext("2d"), _ = g.filter = "blur(18px)"; g.fillRect(36, 36, 184, 184); shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, opacity: k["shadow-strength"] })); shadow.rotation.x = -Math.PI / 2; shadow.position.y = -.002; book.add(shadow); }
    const paper = art => { const t = texOf(art); return new THREE.MeshStandardMaterial({ color: t ? "#fff" : k["page-colour"], map: t, roughness: .82 }); };
    coverMat = new THREE.MeshPhysicalMaterial({ color: k["cover-art"][0] ? "#fff" : k["cover-colour"], map: texOf(k["cover-art"][0]), roughness: k["cover-roughness"], specularIntensity: k["cover-sheen"], emissive: "#ffffff", emissiveMap: texOf(k["cover-art"][0]), emissiveIntensity: k["cover-art"][0] ? k["print-glow"] : 0 });
    const boardEdge = new THREE.MeshStandardMaterial({ color: k["board-edge"], roughness: .8 });
    for (let i = 0; i < N; i++) {
      const front = i === 0 ? coverMat : paper(k["page-art"][i - 1]); if (i) frontMats.push(front);
      const back = i === N - 1 ? new THREE.MeshStandardMaterial({ color: k["cover-colour"], roughness: .6 }) : paper(k["left-art"][i]);
      const edge = i === 0 ? boardEdge : new THREE.MeshStandardMaterial({ color: k["edge-colours"][(i - 1) % k["edge-colours"].length], roughness: .9, emissive: k["edge-colours"][(i - 1) % k["edge-colours"].length], emissiveIntensity: .22 }); edge.side = THREE.DoubleSide;
      const l = makeLeaf(front, back, edge); els.push(l); book.add(l.grp);
    }
    key = new THREE.PointLight("#eef3ff", k["key-intensity"], 0, 0); fill = new THREE.HemisphereLight("#cfd8ea", "#0a0806", k["fill-intensity"]); scene.add(key, fill);
  }
  const V = renderer && { p: new THREE.Vector3(), n: new THREE.Vector3(), v: new THREE.Vector3(), a: new THREE.Vector3() };
  function size() { if (!renderer) return; fw = stage.clientWidth || innerWidth; fh = stage.clientHeight || innerHeight; renderer.setPixelRatio(Math.min(devicePixelRatio, k["pixel-ratio-cap"])); renderer.setSize(fw, fh, false); camera.aspect = fw / fh; }
  let pt = performance.now(), told = NaN;
  function frame(now) {
    if (dead) return; raf = requestAnimationFrame(frame);
    const dt = Math.min(.05, (now - pt) / 1000); pt = now;
    const e = 1 - Math.exp(-4 * dt), idle = k["ambient-drift"] && !reducedMotion ? Math.sin(now / 3100) * .12 : 0;
    if (!reducedMotion) { pointer.x += (aim.x + idle - pointer.x) * e; pointer.y += (aim.y - pointer.y) * e; }
    if (P.value !== told) { told = P.value; observers.forEach(f => f(P.value)); }
    if (!renderer || !fw) return;
    const p = P.value, o = smooth(clamp(p)), A = k["closed-view"], B = k["open-view"], mix = n => lerp(+A[n], +B[n], o);
    for (let i = 0; i < N; i++) {
      const t = i === N - 1 ? 0 : clamp(p - i), l = i === 0 ? clamp(t + lift.rotation.x / Math.PI * (1 - o)) : t;
      const right = (N - 1 - i) * th, left = (i + 1) * th; els[i].shape(l, lerp(right, left, smooth(l)), i === 0 ? k.curl * .06 : k.curl);
    }
    const asp = fw / fh, wide = asp < 1 ? lerp(k["narrow-scale"] * 1.027, k["narrow-scale"] * 1.75, o) : asp < 1.5 ? 1 + (1.5 - asp) * .8 * o : 1, dist = mix("distance") * wide;
    book.rotation.y = THREE.MathUtils.degToRad(mix("yaw")); book.position.set(-W / 2 * (1 - o) * Math.cos(book.rotation.y), 0, W / 2 * (1 - o) * Math.sin(book.rotation.y));
    shadow.position.x = lerp(W / 2, 0, o); shadow.scale.set(lerp(1.5, 2.7, o), 1.95, 1);
    const el = THREE.MathUtils.degToRad(mix("elevation")), par = k["pointer-parallax"];
    camera.position.set(pointer.x * par, Math.sin(el) * dist - pointer.y * par * .6, Math.cos(el) * dist); camera.lookAt(0, 0, 0);
    camera.setViewOffset(fw, fh, 0, -mix("shift-y") * fh, fw, fh); camera.updateProjectionMatrix(); camera.updateMatrixWorld();
    // the key sits where the cover mirrors it into the lens at sheen-at, so the pool of light is placed, not hoped for
    const s = k["sheen-at"], lx = s[0] + pointer.x * k["light-parallax"] * .5, lz = (s[1] - .5) * H + pointer.y * .1;
    book.updateMatrixWorld(); V.p.set(lx * W, N * th, lz); book.localToWorld(V.p); V.v.copy(camera.position).sub(V.p).normalize(); V.a.set(-V.v.x, V.v.y, -V.v.z);
    key.position.copy(V.p).addScaledVector(V.a, 2.1); V.n.set(.4, 3.4, 1.6); key.position.lerp(V.n, o); if (floorMat) floorMat.color.setScalar(lerp(1, .32, o)); key.intensity = lerp(k["key-intensity"], k["open-intensity"], o); fill.intensity = k["fill-intensity"] * (1 + o * 2);
    renderer.render(scene, camera);
  }
  const ro = new ResizeObserver(size); ro.observe(stage); size(); raf = requestAnimationFrame(frame);

  return {
    update(n) { Object.assign(k, n); if (renderer) { renderer.toneMappingExposure = k.exposure; coverMat.roughness = k["cover-roughness"]; size(); } },
    destroy() { dead = true; cancelAnimationFrame(raf); tween?.kill(); off.forEach(f => f()); ro.disconnect(); els.forEach(l => l.dispose()); scene?.traverse(m => { m.geometry?.dispose?.(); for (const x of [].concat(m.material || [])) { x.map?.dispose?.(); x.dispose?.(); } }); renderer?.dispose(); renderer?.domElement.remove(); stage.querySelectorAll(".dspt-still").forEach(n => n.remove()); },
    // handles: other modules bolt onto the SAME scene instead of making a second canvas
    handles: { renderer: () => renderer, scene: () => scene, camera: () => camera, rig: () => rig, assembly: () => book, coverPivot: () => lift, leaves: () => els.map(l => l.grp), leafMaterials: () => frontMats,
      coverMaterial: () => coverMat, groundMaterial: () => floorMat, lights: () => key, progress: P, pointer, units: () => pages, page: () => Math.round(P.value), pageTarget: i => i,
      goTo: (i, d) => go(i, d ?? k["jump-duration"]), step, onProgress: f => { observers.push(f); f(P.value); } },
  };
}
