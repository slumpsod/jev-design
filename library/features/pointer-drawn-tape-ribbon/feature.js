// library/features/pointer-drawn-tape-ribbon/feature.js
// A roll of tape on a floor pays out a printed ribbon along the pointer's path, in real 3D: the path is drawn on
// the floor plane (the pointer is ray-cast onto it), the strip banks into its turns and stands on edge in tight
// ones, the roll rolls at the head of the path, and one shadow-casting light puts both on the floor.
// Our own build after library/sources/sites/laxspace.yaml (study only: none of that site's code, copy, images,
// fonts or models appear here). Adapted patterns: three.js core + examples (MIT, (c) 2010-2025 three.js authors) for
// CatmullRomCurve3, the hand-built BufferGeometry strip, PCF soft shadows and RoomEnvironment; oframe/ogl
// examples/curves.html (Unlicense) for walking a curve into a triangle strip.
// Default roll: library/assets/models/medical_tape (Poly Haven, CC0), tinted to read as cloth tape.
// The page owns the field colour, the copy and the pictures; the module draws and reports counters.
import { CDN, asset, MODELS, reducedMotion } from "../../demo-kit/kit.js";

export const defaults = {
  // the object at the head of the path
  "roll-model": "tape",              // "tape" (the CC0 roll in the library) | any glTF url | "procedural"
  "roll-tint": "#9c9a96",            // multiplies the model's colour: grey reads as cloth/duct tape
  "roll-wrap": false,                // true: the roll is wound from the printed strip itself - its outer face carries
                                     //   the frames and its sides show the wound layers (paper edges)
  "head-scale": 4.2,                 // roll diameter in world units = head-scale * 0.62
  "roll-width": "match-strip",       // match-strip: the roll is exactly as wide as the tape it lays | model: the glTF's own proportions
  "cast-shadow": true,               // real shadow map on the floor + a soft contact shadow under the roll
  "shadow-strength": 0.22,           // opacity of the floor's shadow catcher
  "sun-from": [-9, 20, 7],           // where the light stands, from the roll: the shadow falls the other way
  // the printed strip
  "ribbon-half-width": 1.55,         // world units each side of the path
  "frame-images": [],                // one image per project, printed in order
  "frame-length": 2.6,               // world units of tape per printed frame (the arc-length uv divisor)
  "frame-style": "card",             // card (paper margin + caption row) | film (perforated edges) | proof (each
                                     //   frame a designed printed page: poster, colour split, contact sheet, cover)
  "frame-titles": [],                // proof: one short title per frame (falls back to "Proof 01"...)
  "frame-palette": ["#e8b21c", "#1f4fd1", "#d8432f", "#141414", "#e9e3d6"],   // proof: the inks the pages are set in
  "frame-caption": true,             // index number + micro label on each frame
  "curve-type": "centripetal",       // centripetal | catmullrom | chordal
  "curve-tension": 0.5,
  "de-kink-threshold": 90,           // degrees: insert averaged points where the path turns sharper than this
  "sample-count": 96,                // curve samples the strip is built from (plus one per pointer point)
  "draw-throttle": 16,               // ms between pointer samples
  "min-step": 0.18,                  // world units of tape per path point
  "min-turn-radius": 2.0,            // world units: the tightest loop the roll can make (stops the strip folding)
  "max-points": 600,                 // the oldest tape is let go past this, so the path cost stays bounded
  // how the tape sits in 3D
  "bank": 2.2,                       // how hard the strip leans into a turn (curvature x bank, radians)
  "max-bank": 82,                    // degrees: the steepest lean (near 90 = standing on edge)
  "lift": 0.6,                       // world units the tape rises off the floor in a turn
  "floor-clamp": true,               // keep the whole strip above the floor
  // camera
  "camera-pitch": 44,                // degrees above the floor the camera looks down from
  "camera-fov": 32,
  "drawn-pitch": 0,                  // degrees the camera sinks to as the tape gets drawn (0 = it stays put)
  "drawn-fov": 0,                    // and the lens it opens to on the way (0 = unchanged)
  "drawn-over": 16,                  // world units of tape the move takes
  "world-height": 15,                // world units of floor that fit the viewport height (zoom)
  "camera-fit": true,
  // behaviour
  "intro-path": true,                // start with a short authored ribbon so the hero is never empty
  "start-with": "ribbon",            // ribbon (an authored run of tape) | roll (just the roll, standing)
  "start-heading": 35,               // degrees the standing roll points (0 = right, 90 = away)
  "roll-bore": 0.6,                  // inner radius of a wound roll, as a share of its outside: high = a thin ring
  "head-start": "left-of-centre",    // left-of-centre | centre | right-of-centre
  "restart-on-press": false,         // pointerdown begins a new ribbon from the roll
  "stop-on-leave": true,
  "keep-in": null,                   // [top, right, bottom, left] shares of the viewport the roll stays clear of, so the
                                     //   tape never runs under corner copy; null = anywhere
  "wheel-pays-out": true,            // the wheel pays out tape along the current heading
  "swap-on-click": true,             // a click reprints the strip starting at the next project
  "swap-debounce": 200,
  "repeat-by-click-side": "left-wide-right-tight",   // | fixed | random: frame length after a swap
  "rewind-key": "Space",
  "orbit-key": "Tab",
  "stats-hook": null,                // fn({points,fps,drawing,rewinding,orbiting}) for a live legend
  "mode": "live",                    // | pre-drawn: one authored ribbon, no listeners (low-power path)
};

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const host = (root && root.nodeType === 1) ? root : document.body;
  const cleanup = [];
  const listen = (t, n, f, o) => { t.addEventListener(n, f, o); cleanup.push(() => t.removeEventListener(n, f, o)); };
  const reduce = reducedMotion || matchMedia("(prefers-reduced-motion: reduce)").matches;
  const live = !reduce && k["mode"] !== "pre-drawn";

  const box = document.createElement("div");
  box.className = "pointer-tape-ribbon";
  host.appendChild(box);
  const canvas = document.createElement("canvas");
  box.appendChild(canvas);

  const THREE = await import(CDN.three);
  let renderer = null;
  try {
    const p = document.createElement("canvas");
    if (!p.getContext("webgl2") && !p.getContext("webgl")) throw 0;
    renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: "high-performance" });
    renderer.setClearAlpha(0);                     // the page's flat field shows through
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
  } catch (e) { renderer = null; }
  const ok = !!renderer;
  const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

  // ------------------------------------------------------------------ scene, camera, light
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(k["camera-fov"], 1, 0.1, 400);
  const target = V3(0, 0, 0);
  let sunk = 0;
  const view = { yaw: 0, pitch: k["camera-pitch"] * Math.PI / 180, dist: 30 };
  // portrait screens fit by width instead, so a phone sees the same composition rather than a close-up of the roll
  const fitHeight = () => camera.aspect < 1 ? k["world-height"] * Math.min(2.4, 0.85 / camera.aspect) : k["world-height"];
  function place() {
    camera.fov = k["camera-fov"] + (k["drawn-fov"] ? (k["drawn-fov"] - k["camera-fov"]) * sunk : 0);
    view.pitch = Math.max(0.2, Math.min(1.5, view.pitch));
    // fit: the floor depth the viewport shows at the target is about world-height
    view.dist = (fitHeight() / 2) / Math.tan((camera.fov * Math.PI / 180) / 2);
    camera.position.set(target.x + Math.sin(view.yaw) * Math.cos(view.pitch) * view.dist,
      target.y + Math.sin(view.pitch) * view.dist,
      target.z + Math.cos(view.yaw) * Math.cos(view.pitch) * view.dist);
    camera.lookAt(target);
    camera.updateProjectionMatrix();
  }
  scene.add(new THREE.HemisphereLight(0xffffff, 0xb9b6ae, 1.6));
  const sun = new THREE.DirectionalLight(0xffffff, 2.2);
  sun.position.set(-9, 20, 7);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.radius = 6;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.02;
  Object.assign(sun.shadow.camera, { left: -26, right: 26, top: 26, bottom: -26, near: 1, far: 70 });
  scene.add(sun); scene.add(sun.target);
  if (ok) {   // a soft studio environment so the roll's PBR material has something to reflect
    try {
      const { RoomEnvironment } = await import(CDN.threeAddons("environments/RoomEnvironment.js"));
      const pm = new THREE.PMREMGenerator(renderer);
      scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
      scene.environmentIntensity = 0.55;
      pm.dispose();
    } catch (e) { /* page has no importmap for three/addons: hemisphere + sun still light it */ }
  }

  // floor: catches shadows only, so the page's field colour stays the floor colour
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(400, 400),
    new THREE.ShadowMaterial({ opacity: k["shadow-strength"], color: 0x1a1a18 }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
  const contact = (() => {      // a soft contact shadow under the roll (the shadow map alone reads too crisp)
    const c = document.createElement("canvas"); c.width = c.height = 256;
    const x = c.getContext("2d"), g = x.createRadialGradient(128, 128, 4, 128, 128, 126);
    g.addColorStop(0, "rgba(0,0,0,.55)"); g.addColorStop(.45, "rgba(0,0,0,.22)"); g.addColorStop(1, "rgba(0,0,0,0)");
    x.fillStyle = g; x.fillRect(0, 0, 256, 256);
    const t = new THREE.CanvasTexture(c);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, toneMapped: false }));
    m.rotation.x = -Math.PI / 2; m.position.y = 0.01; m.renderOrder = 1;
    return m;
  })();
  scene.add(contact);

  // ------------------------------------------------------------------ the roll
  const rollRadius = () => k["head-scale"] * 0.31;
  const roll = new THREE.Group();          // positioned at the contact point on the floor, faces the path
  const spin = new THREE.Group();          // turns about the roll's own axis as it travels
  const lift = new THREE.Group();          // raises the model so it sits on the floor
  roll.add(lift); lift.add(spin); scene.add(roll);
  let rollModel = null;
  function proceduralRoll() {              // used only when no model loads: a lathed tape roll with a card core
    const g = new THREE.Group(), R = 1, r = 0.62, w = 0.56, bevel = 0.04;
    const prof = [];
    prof.push(new THREE.Vector2(r, -w / 2));
    for (let i = 0; i <= 6; i++) { const a = -Math.PI / 2 + (i / 6) * Math.PI / 2; prof.push(new THREE.Vector2(R - bevel + Math.cos(a) * bevel, -w / 2 + bevel + Math.sin(a) * bevel)); }
    for (let i = 0; i <= 6; i++) { const a = (i / 6) * Math.PI / 2; prof.push(new THREE.Vector2(R - bevel + Math.cos(a) * bevel, w / 2 - bevel + Math.sin(a) * bevel)); }
    prof.push(new THREE.Vector2(r, w / 2));
    const wound = new THREE.Mesh(new THREE.LatheGeometry(prof, 96),
      new THREE.MeshStandardMaterial({ color: 0xa7a6a2, roughness: 0.8 }));
    const core = new THREE.Mesh(new THREE.CylinderGeometry(r, r, w * 1.02, 64, 1, true),
      new THREE.MeshStandardMaterial({ color: 0xb99a6f, roughness: 0.95, side: THREE.DoubleSide }));
    g.add(wound, core);
    g.userData.radius = R;
    return g;
  }
  async function loadRoll() {
    let model = null;
    const src = k["roll-model"] === "tape" ? asset(MODELS.tape) : k["roll-model"];
    if (src && k["roll-model"] !== "procedural" && ok) {
      try {
        const { GLTFLoader } = await import(CDN.threeAddons("loaders/GLTFLoader.js"));
        const gltf = await new GLTFLoader().loadAsync(src);
        model = gltf.scene;
        const tint = new THREE.Color(k["roll-tint"]);
        model.traverse(o => {
          if (!o.isMesh) return;
          o.castShadow = true; o.receiveShadow = true;
          if (o.material) { o.material = o.material.clone(); o.material.color.multiply(tint); }
        });
        const bb = new THREE.Box3().setFromObject(model), size = bb.getSize(V3()), mid = bb.getCenter(V3());
        model.position.sub(mid);                          // centre it on its own axis
        model.userData.radius = Math.max(size.x, size.z) / 2;   // these spools stand on Y: the axis is Y
        model.userData.width = size.y; model.userData.axisY = size.y < Math.max(size.x, size.z);
      } catch (e) { model = null; }
    }
    if (!model) {
      model = proceduralRoll();
      model.userData.width = 0.56; model.rotation.x = Math.PI / 2; model.userData.axisY = false;       // lathe axis is Y: lay it on Z
      model.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    }
    if (rollModel) spin.remove(rollModel);
    rollModel = model;
    // put the spool's axis on the group's local X, so "facing the path" is a yaw and rolling is a spin about X
    const holder = new THREE.Group();
    if (model.userData.axisY) holder.rotation.z = Math.PI / 2; else holder.rotation.y = Math.PI / 2;
    holder.add(model);
    if (k["roll-wrap"] && model.userData.axisY) addWrap(holder, model);
    spin.clear(); spin.add(holder);
    sizeRoll();
  }
  // the wound strip: an outer sleeve printed with the frames, and two faces of concentric paper edges
  const wrap = { sleeve: null, faces: [], sleeveMat: null, faceTex: null };
  function layersTexture() {
    // sides of a wound roll: uneven paper edges that wander and catch the light, a pale seam, then the card core
    const N = 1024, c = document.createElement("canvas"); c.width = c.height = N;
    const x = c.getContext("2d"), im = x.createImageData(N, N), d = im.data, h = N / 2, r0 = Math.max(0.15, Math.min(0.95, k["roll-bore"])), seam = r0 + (1 - r0) * 0.2;
    const hs = (i, j) => { const q = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return q - Math.floor(q); };
    const ns = (u, v, per) => { const i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j, a = f * f * (3 - 2 * f), e = g * g * (3 - 2 * g), m = (n) => ((n % per) + per) % per;
      return (hs(i, m(j)) * (1 - a) + hs(i + 1, m(j)) * a) * (1 - e) + (hs(i, m(j + 1)) * (1 - a) + hs(i + 1, m(j + 1)) * a) * e; };
    for (let y = 0; y < N; y++) for (let X = 0; X < N; X++) {
      const px = (X - h) / h, py = (y - h) / h, r = Math.hypot(px, py), th = Math.atan2(py, px) / 6.2832 + 0.5, o = (y * N + X) * 4;
      let v;
      if (r < seam - 0.012) v = 138 + 16 * ns(r * 160, th * 260, 260) + 10 * ns(r * 40, th * 40, 40);
      else if (r < seam) v = 232;
      else { const w = r + 0.012 * ns(r * 14, th * 22, 22); v = 92 + 74 * ns(w * 190, th * 34, 34) + 46 * ns(w * 46, th * 12, 12) + 22 * ns(w * 320, th * 160, 160); if (r > 0.985) v = 238; }
      d[o] = v; d[o + 1] = v; d[o + 2] = v; d[o + 3] = 255;
    }
    x.putImageData(im, 0, 0);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
  }
  function addWrap(holder, model) {
    const bb = new THREE.Box3().setFromObject(model), size = bb.getSize(V3());
    const R = model.userData.radius, w = size.y, inner = R * Math.max(0.15, Math.min(0.95, k["roll-bore"]));
    wrap.sleeveMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6, side: THREE.FrontSide });
    wrap.sleeve = new THREE.Mesh(new THREE.CylinderGeometry(R * 1.012, R * 1.012, w, 96, 1, true), wrap.sleeveMat);
    wrap.sleeve.castShadow = true;
    wrap.faceTex = wrap.faceTex || layersTexture();
    const faceMat = new THREE.MeshStandardMaterial({ map: wrap.faceTex, roughness: 0.85, side: THREE.DoubleSide });
    wrap.faces = [1, -1].map(sgn => {
      const f = new THREE.Mesh(new THREE.RingGeometry(inner, R * 1.012, 96, 1), faceMat);
      // RingGeometry's UVs span its own bounding square: remap them so the 512px rings fit the ring's radius
      const uv = f.geometry.attributes.uv, pos = f.geometry.attributes.position;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.5 + pos.getX(i) / (2 * R * 1.012), 0.5 + pos.getY(i) / (2 * R * 1.012));
      f.rotation.x = -sgn * Math.PI / 2; f.position.y = sgn * w * 0.5;
      return f;
    });
    const bore = new THREE.Mesh(new THREE.CylinderGeometry(inner, inner, w, 96, 1, true), new THREE.MeshStandardMaterial({ color: 0x8d8b87, roughness: 0.95, side: THREE.BackSide }));
    bore.castShadow = bore.receiveShadow = true; wrap.faces.forEach(f => { f.castShadow = true; });
    model.visible = k["roll-bore"] <= 0.6;             // a thinner ring than the model is drawn by the wound parts alone
    holder.add(wrap.sleeve, bore, ...wrap.faces);
    paintWrap();
  }
  function paintWrap() {                // the sleeve shows the same frames as the tape, at the same frame length
    if (!wrap.sleeve || !tile) return;
    const t = tile.tex.clone(); t.needsUpdate = true;
    const R = rollRadius(), around = (2 * Math.PI * R) / k["frame-length"];
    t.repeat.set(around / tile.n, 1); t.offset.x = 0;
    wrap.sleeveMat.map?.dispose?.(); wrap.sleeveMat.map = t; wrap.sleeveMat.needsUpdate = true;
  }

  function sizeRoll() {
    if (!rollModel) return;
    const s = rollRadius() / (rollModel.userData.radius || 1);
    // spin's X is the spool's axis, so the width is scaled apart from the diameter
    const wide = k["roll-width"] === "match-strip" ? (k["ribbon-half-width"] * 2) / (rollModel.userData.width || 1) : s;
    spin.scale.set(wide, s, s);
    lift.position.y = rollRadius();
    contact.scale.set(rollRadius() * 3.4, rollRadius() * 3.4, 1);
  }

  // ------------------------------------------------------------------ the printed strip
  const stripMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.62, metalness: 0,
    side: THREE.DoubleSide, envMapIntensity: 0.4 });
  const strip = new THREE.Mesh(new THREE.BufferGeometry(), stripMat);
  strip.castShadow = true; strip.receiveShadow = true; strip.frustumCulled = false;
  scene.add(strip);
  let images = [], tile = null, frameIndex = 0, sideMult = 1;
  const tainted = (c) => { try { c.getContext("2d").getImageData(0, 0, 1, 1); return false; } catch (e) { return true; } };

  // proof pages: each frame is set like a printed sheet, so the tape reads as a run of real work, not a photo strip.
  // Four layouts cycle (poster, colour split, contact sheet, cover); inks come from frame-palette.
  const cover = (x, im, dx, dy, dw, dh, fx = 0.5, fy = 0.5) => {
    if (!(im && im.complete && im.naturalWidth)) { x.fillStyle = "#cfccc4"; x.fillRect(dx, dy, dw, dh); return; }
    const s = Math.max(dw / im.naturalWidth, dh / im.naturalHeight), sw = dw / s, sh = dh / s;
    x.drawImage(im, (im.naturalWidth - sw) * fx, (im.naturalHeight - sh) * fy, sw, sh, dx, dy, dw, dh);
  };
  function proofPage(x, i, n, ox, W, H, im) {
    const pal = k["frame-palette"] && k["frame-palette"].length ? k["frame-palette"] : ["#141414"];
    const ink = pal[i % pal.length], dark = (c) => { const v = parseInt(c.slice(1), 16);
      return (0.299 * (v >> 16 & 255) + 0.587 * (v >> 8 & 255) + 0.114 * (v & 255)) < 140; };
    const title = (k["frame-titles"] || [])[i] || `Proof ${String(i + 1).padStart(2, "0")}`;
    const m = Math.round(H * 0.06), num = String(i + 1).padStart(2, "0");
    const sans = '"Public Sans", "Inter", system-ui, sans-serif', mono = 'ui-monospace, "IBM Plex Mono", monospace';
    const fs = Math.max(10, Math.round(H * 0.04));
    x.save(); x.beginPath(); x.rect(ox, 0, W, H); x.clip();
    x.fillStyle = "#f4f3ef"; x.fillRect(ox, 0, W, H);
    const layout = i % 4;
    x.textBaseline = "alphabetic";
    if (layout === 0) {                                   // poster: photo bleeds the top, the title set big below
      cover(x, im, ox + m, m, W - m * 2, H * 0.62);
      x.fillStyle = "#151515"; x.font = `700 ${Math.round(H * 0.13)}px ${sans}`;
      x.fillText(title.toUpperCase(), ox + m, H * 0.62 + m + H * 0.13, W - m * 2);
      x.fillStyle = ink; x.fillRect(ox + m, H - m - H * 0.05, H * 0.05, H * 0.05);
    } else if (layout === 1) {                            // colour split: an ink field, the photo on the right half
      x.fillStyle = ink; x.fillRect(ox, 0, W * 0.5, H);
      cover(x, im, ox + W * 0.5, 0, W * 0.5, H);
      x.fillStyle = dark(ink) ? "#f4f3ef" : "#151515";
      x.font = `600 ${Math.round(H * 0.085)}px ${sans}`;
      const words = title.split(" ");
      words.forEach((w, j) => x.fillText(w, ox + m, m + H * 0.09 * (j + 1), W * 0.5 - m * 2));
      x.font = `500 ${fs}px ${mono}`; x.fillText(`Nº ${num}`, ox + m, H - m);
    } else if (layout === 2) {                            // contact sheet: three crops of the same shot, a loupe ring
      const cw = (W - m * 4) / 3, ch = H * 0.58;
      for (let c = 0; c < 3; c++) cover(x, im, ox + m + c * (cw + m), m * 1.6, cw, ch, 0.2 + c * 0.3, 0.5);
      x.strokeStyle = ink; x.lineWidth = Math.max(2, H * 0.012);
      x.beginPath(); x.arc(ox + m + cw * 1.5 + m, m * 1.6 + ch / 2, ch * 0.36, 0, Math.PI * 2); x.stroke();
      x.fillStyle = "#151515"; x.font = `600 ${Math.round(H * 0.07)}px ${sans}`;
      x.fillText(title, ox + m, H - m * 1.6, W - m * 2);
    } else {                                              // cover: full-bleed photo, a white band with the title
      cover(x, im, ox, 0, W, H);
      x.fillStyle = "rgba(244,243,239,.94)"; x.fillRect(ox + m, H - m - H * 0.22, W * 0.62, H * 0.22);
      x.fillStyle = "#151515"; x.font = `700 ${Math.round(H * 0.075)}px ${sans}`;
      x.fillText(title, ox + m * 1.6, H - m - H * 0.09, W * 0.62 - m * 1.2);
      x.fillStyle = ink; x.fillRect(ox + m * 1.6, H - m - H * 0.055, W * 0.14, Math.max(2, H * 0.012));
    }
    // the registration row every proof carries: number, a crop tick, the run count
    x.fillStyle = layout === 1 && dark(ink) ? "rgba(244,243,239,.7)" : "rgba(20,20,20,.55)";
    x.font = `500 ${fs}px ${mono}`; x.textAlign = "right";
    x.fillText(`${num} / ${String(n).padStart(2, "0")}`, ox + W - m, layout === 0 ? H - m : m + fs);
    x.textAlign = "left";
    x.restore();
    // a hairline between sheets, like a cut mark
    x.fillStyle = "rgba(20,20,20,.18)"; x.fillRect(ox, 0, 1, H);
  }

  function buildTile() {            // one cell per frame; width runs along the tape, height across it
    const n = Math.max(1, images.length), W = Math.min(640, Math.floor(8192 / n));
    const H = Math.round(W * (k["ribbon-half-width"] * 2) / k["frame-length"]);
    const g = document.createElement("canvas");
    g.width = Math.min(16384, W * n); g.height = Math.max(64, Math.min(2048, H));
    const x = g.getContext("2d"), film = k["frame-style"] === "film";
    x.fillStyle = film ? "#151515" : "#f4f3ef"; x.fillRect(0, 0, g.width, g.height);
    for (let i = 0; i < n; i++) {
      const ox = i * W, im = images[i];
      if (k["frame-style"] === "proof") { proofPage(x, i, n, ox, W, g.height, im); continue; }
      const pad = film ? g.height * 0.11 : g.height * 0.07, gutter = film ? 10 : 18;
      const capH = film || !k["frame-caption"] ? 0 : g.height * 0.13;
      const iw = W - gutter * 2, ih = g.height - pad * 2 - capH;
      if (im && im.complete && im.naturalWidth) {           // cover-fit the photo into its window
        const s = Math.max(iw / im.naturalWidth, ih / im.naturalHeight);
        const sw = iw / s, sh = ih / s;
        x.drawImage(im, (im.naturalWidth - sw) / 2, (im.naturalHeight - sh) / 2, sw, sh, ox + gutter, pad, iw, ih);
      } else { x.fillStyle = "#d6d4ce"; x.fillRect(ox + gutter, pad, iw, ih); }
      if (film) {
        x.fillStyle = "#f2f1ec";
        for (let s = 0; s < 10; s++) {
          const px = ox + 10 + s * (W - 20) / 10;
          x.fillRect(px, pad * 0.3, W / 28, pad * 0.4); x.fillRect(px, g.height - pad * 0.7, W / 28, pad * 0.4);
        }
      }
      if (k["frame-caption"]) {
        const fs = Math.max(11, Math.round(g.height * 0.045));
        x.fillStyle = film ? "rgba(255,255,255,.75)" : "rgba(20,20,20,.82)";
        x.font = `600 ${fs * 1.35}px "Public Sans", "Inter", system-ui, sans-serif`;
        x.textBaseline = "middle";
        const cy = film ? g.height - pad * 0.5 : g.height - pad - capH / 2 + pad * 0.35;
        x.fillText(String(i + 1).padStart(2, "0"), ox + gutter, cy);
        x.font = `500 ${fs}px ui-monospace, "IBM Plex Mono", monospace`;
        x.fillStyle = film ? "rgba(255,255,255,.55)" : "rgba(20,20,20,.5)";
        x.textAlign = "right";
        x.fillText(`FRAME ${String(i + 1).padStart(2, "0")} / ${String(n).padStart(2, "0")}`, ox + W - gutter, cy);
        x.textAlign = "left";
        if (!film) { x.fillStyle = "rgba(20,20,20,.14)"; x.fillRect(ox + gutter, g.height - pad - capH + 2, iw, 1); }
      }
    }
    if (tainted(g)) return null;
    const t = new THREE.CanvasTexture(g);
    t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.ClampToEdgeWrapping;
    t.colorSpace = THREE.SRGBColorSpace; t.repeat.x = 1 / n;
    t.anisotropy = ok ? renderer.capabilities.getMaxAnisotropy() : 1;
    t.offset.x = frameIndex / n;
    return { tex: t, canvas: g, n };
  }
  async function setImages(list) {
    images = (list || []).slice(0, 24).map(src => {
      const im = new Image();
      im.crossOrigin = "anonymous"; im.referrerPolicy = "no-referrer"; im.decoding = "async";
      im.src = src; return im;
    });
    await Promise.all(images.map(im => new Promise(r => { im.onload = r; im.onerror = r; })));
    const old = tile;
    tile = buildTile();
    if (!tile) { images = []; tile = buildTile(); }      // never upload a tainted canvas
    stripMat.map = tile.tex; stripMat.needsUpdate = true;
    if (old) old.tex.dispose();
    paintWrap();
  }

  // ------------------------------------------------------------------ path state (points on the floor, y = 0)
  let pts = [], full = [], rewinding = false, rewindK = 0, drawing = true, lastPush = 0, lastSwap = 0;
  let points = 0, fps = 0, framesRendered = 0, tPrev = performance.now(), travelled = 0;
  const ray = new THREE.Raycaster(), floorPlane = new THREE.Plane(V3(0, 1, 0), 0), ndc = new THREE.Vector2();
  function toFloor(cx, cy) {
    const r = box.getBoundingClientRect();
    ndc.set(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const hit = V3();
    if (!ray.ray.intersectPlane(floorPlane, hit)) return null;
    const lim = fitHeight() * 2.2;             // clamp points near the horizon
    hit.x = Math.max(-lim * 1.6, Math.min(lim * 1.6, hit.x)); hit.z = Math.max(-lim, Math.min(lim * 0.8, hit.z));
    return hit;
  }
  function visibleHalf() {             // half-extent of the floor in view at the target, for authored paths
    const aspect = (box.clientWidth || 16) / (box.clientHeight || 9);
    return { x: fitHeight() * aspect * 0.5, z: fitHeight() * 0.5 };
  }
  function headStart() {
    const h = visibleHalf();
    const fx = k["head-start"] === "right-of-centre" ? 0.3 : k["head-start"] === "centre" ? 0 : -0.3;
    return V3(h.x * fx, 0, h.z * 0.15);
  }
  function authored() {                // an S of tape from upper right sweeping to the roll at the head start
    const h = visibleHalf(), out = [], s = headStart();
    for (let i = 0; i <= 40; i++) {
      const u = i / 40;
      const a = 0.85 - u * 1.2 + Math.sin(u * 5.2) * 0.12, b = -(0.55 - u * 0.75) + Math.sin(u * 7.0 + 0.6) * 0.28;
      // the long sweep runs along the screen's long side: across on a desktop, down a phone
      out.push(h.x >= h.z ? V3(h.x * a, 0, h.z * b) : V3(-h.x * b * 1.3, 0, -h.z * a * 0.8));
    }
    const last = out[out.length - 1], d = s.clone().sub(last);
    out.forEach((p, i) => p.add(d.clone().multiplyScalar(i / (out.length - 1))));
    return out;
  }
  // the pen: a roll can't turn on the spot, so the path is steered towards the pointer with a minimum turning
  // radius - a sharp flick becomes a loop of tape instead of a fold
  let penDir = null, lastTarget = null;
  const add = (p) => {
    pts.push(p); points++;
    if (pts.length > k["max-points"]) pts.splice(0, pts.length - k["max-points"]);
  };
  const push = (target, force) => {
    if (!target) return;
    const now = performance.now();
    if (!force && now - lastPush < k["draw-throttle"]) return;
    lastPush = now;
    if (!pts.length) { add(target.clone()); return; }
    const step = Math.max(0.05, k["min-step"]);
    const rMin = Math.max(0.01, k["min-turn-radius"] ?? k["ribbon-half-width"] * 1.4);
    const maxTurn = step / rMin;
    let pen = pts[pts.length - 1].clone();
    // tape paid out is tied to how far the pointer moved, so a pointer resting inside the turning circle
    // doesn't make the roll orbit it forever
    const budget = lastTarget ? lastTarget.distanceTo(target) * 1.35 + step : pen.distanceTo(target);
    lastTarget = target.clone();
    const maxIt = Math.min(80, Math.ceil(budget / step));
    if (!penDir) penDir = pts.length > 1 ? pen.clone().sub(pts[pts.length - 2]).setY(0).normalize() : V3(1, 0, 0);
    for (let it = 0; it < maxIt; it++) {
      const to = target.clone().sub(pen); to.y = 0;
      const d = to.length();
      if (d < step) break;
      let want = Math.atan2(to.z, to.x), cur = Math.atan2(penDir.z, penDir.x);
      let turn = Math.atan2(Math.sin(want - cur), Math.cos(want - cur));
      if (d < rMin * 2.2 && Math.abs(turn) > 1.2) break;       // inside the turning circle: wait, never orbit the pointer
      turn = Math.max(-maxTurn, Math.min(maxTurn, turn));
      cur += turn;
      penDir.set(Math.cos(cur), 0, Math.sin(cur));
      pen = pen.clone().addScaledVector(penDir, step);
      travelled += step;
      add(pen);
    }
  };

  function deKink(list, deg) {
    if (list.length < 3 || !deg) return list.slice();
    const out = [list[0]], cos = Math.cos(deg * Math.PI / 180);
    for (let i = 1; i < list.length; i++) {
      const a = out[out.length - 1], b = list[i];
      if (i + 1 < list.length) {
        const v1 = b.clone().sub(a).normalize(), v2 = list[i + 1].clone().sub(b).normalize();
        if (v1.dot(v2) < cos) out.push(b.clone().add(a).multiplyScalar(0.5));
      }
      out.push(b);
    }
    return out;
  }
  const safe = (list) => {
    if (list.length >= 2) return list;
    const a = list[0] || headStart();
    return [a.clone().add(V3(-0.01, 0, 0)), a];
  };
  const curveOf = (list) => new THREE.CatmullRomCurve3(deKink(safe(list), k["de-kink-threshold"]), false,
    k["curve-type"] === "cardinal" ? "catmullrom" : k["curve-type"], rewinding ? Math.max(k["curve-tension"], 0.8) : k["curve-tension"]);

  // build the strip: offsets across the path are tilted (banked) by the path's turning, and the centre line lifts
  // so the lower edge never cuts the floor - that is what stands the tape on edge in a tight turn
  const tmp = { up: V3(0, 1, 0) };
  let headTangent = V3(1, 0, 0), headPos = V3();
  function rebuild(list) {
    const c = curveOf(list);
    const n = Math.max(8, Math.min(900, Math.round(k["sample-count"] + list.length * 1.5)));
    const P = c.getSpacedPoints(n - 1);
    const T = P.map((p, i) => P[Math.min(n - 1, i + 1)].clone().sub(P[Math.max(0, i - 1)]).setY(0).normalize());
    // signed curvature on the floor: heading change per unit of arc, measured across about a frame's length
    // (pointer jitter is far shorter than that) and then smoothed again, so the bank eases in and out of a turn
    const total0 = c.getLength() || 1, ds = total0 / (n - 1);
    const th = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      let a = Math.atan2(T[i].z, T[i].x);
      if (i) { while (a - th[i - 1] > Math.PI) a -= 2 * Math.PI; while (a - th[i - 1] < -Math.PI) a += 2 * Math.PI; }
      th[i] = a;
    }
    const W = Math.max(1, Math.round(0.9 / ds)), K = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const a = Math.max(0, i - W), b = Math.min(n - 1, i + W);
      K[i] = b > a ? (th[b] - th[a]) / ((b - a) * ds) : 0;
    }
    const S = new Float32Array(n), R = Math.max(2, Math.round(1.6 / ds)), sig = R / 2;
    for (let i = 0; i < n; i++) {
      let acc = 0, w = 0;
      for (let j = -R; j <= R; j++) {
        const q = i + j; if (q < 0 || q >= n) continue;
        const ww = Math.exp(-(j * j) / (2 * sig * sig)); acc += K[q] * ww; w += ww;
      }
      S[i] = acc / w;
    }
    const half = k["ribbon-half-width"], maxB = k["max-bank"] * Math.PI / 180;
    const pos = new Float32Array(n * 6), uv = new Float32Array(n * 4), nor = new Float32Array(n * 6), idx = [];
    let arc = 0; const div = 1 / (k["frame-length"] * sideMult);
    const total = c.getLength() || 1;
    for (let i = 0; i < n; i++) {
      if (i) arc += P[i].distanceTo(P[i - 1]);
      const t = T[i], side = V3(-t.z, 0, t.x);              // horizontal normal (-z, 0, x)
      const toHead = total - arc;                           // tape lies flat where it leaves the roll
      const settle = THREE.MathUtils.smoothstep(toHead, rollRadius() * 1.05, rollRadius() * 2.6) * Math.min(1, arc / 1.5);
      const b = maxB * Math.tanh(S[i] * k["bank"]) * settle;
      // rotate the side vector about the tangent by the bank angle
      const s = side.clone().multiplyScalar(Math.cos(b)).add(tmp.up.clone().multiplyScalar(Math.sin(b)));
      const nrm = new THREE.Vector3().crossVectors(t, s).normalize();
      const billow = k["lift"] * (0.5 - 0.5 * Math.cos(Math.min(1, Math.abs(S[i]) * 2.5) * Math.PI)) * settle;   // turns lift off the floor
      const minY = k["floor-clamp"] ? Math.abs(Math.sin(b)) * half + 0.03 : -1e9;
      const cy = Math.max(minY, billow + 0.03);
      const p = P[i];
      pos.set([p.x + s.x * half, cy + s.y * half, p.z + s.z * half, p.x - s.x * half, cy - s.y * half, p.z - s.z * half], i * 6);
      nor.set([nrm.x, nrm.y, nrm.z, nrm.x, nrm.y, nrm.z], i * 6);
      uv.set([-arc * div, 1, -arc * div, 0], i * 4);       // u runs against the travel: pages read the right way round, never mirrored
      if (i < n - 1) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    }
    headPos.copy(P[n - 1]); headTangent.copy(T[n - 1]);
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    strip.geometry.dispose(); strip.geometry = g;
    return total;
  }

  // ------------------------------------------------------------------ input
  let orbiting = false, dragFrom = null;
  function startRewind() { if (pts.length > 2) { rewinding = true; full = pts.slice(); rewindK = full.length; } }
  if (live) {
    listen(window, "pointermove", e => {
      if (orbiting) {
        if (!dragFrom) return;
        view.yaw -= (e.clientX - dragFrom[0]) * 0.005;
        view.pitch += (e.clientY - dragFrom[1]) * 0.004;
        dragFrom = [e.clientX, e.clientY]; place(); return;
      }
      if (rewinding || !drawing) return;
      const q = k["keep-in"], W = innerWidth, H = innerHeight;
      push(q ? toFloor(Math.min(W * (1 - q[1]), Math.max(W * q[3], e.clientX)), Math.min(H * (1 - q[2]), Math.max(H * q[0], e.clientY))) : toFloor(e.clientX, e.clientY));
    });
    listen(window, "pointerdown", e => {
      drawing = true;
      if (orbiting) { dragFrom = [e.clientX, e.clientY]; return; }
      if (k["restart-on-press"]) { pts = [headStart()]; penDir = null; lastTarget = null; }
    });
    listen(window, "pointerup", () => { dragFrom = null; });
    listen(document.documentElement, "pointerleave", () => { if (k["stop-on-leave"]) drawing = false; });
    listen(document.documentElement, "pointerenter", () => { drawing = true; });
    listen(window, "wheel", e => {
      if (!k["wheel-pays-out"] || orbiting || rewinding) return;
      if (!pts.length) { pts = [headStart()]; penDir = null; lastTarget = null; }
      const n = Math.max(1, Math.min(12, Math.round(Math.abs(e.deltaY) / 40)));
      const h = visibleHalf();
      let dir = headTangent.clone();
      for (let i = 0; i < n; i++) {
        const prev = pts[pts.length - 1];
        // turn gently, and back towards the middle once the head nears an edge
        const toMid = V3(-prev.x, 0, -prev.z).normalize();
        const edge = Math.max(Math.abs(prev.x) / h.x, Math.abs(prev.z) / h.z);
        dir.applyAxisAngle(tmp.up, 0.16 * Math.sign(Math.sin(performance.now() * 0.0009)) ).lerp(toMid, Math.max(0, edge - 0.55)).normalize();
        push(prev.clone().addScaledVector(dir, 0.9), true);
      }
    }, { passive: true });
    listen(window, "click", e => {
      if (!k["swap-on-click"] || orbiting || !tile) return;
      const now = performance.now();
      if (now - lastSwap < k["swap-debounce"]) return;
      lastSwap = now;
      frameIndex = (frameIndex + 1) % tile.n;
      sideMult = k["repeat-by-click-side"] === "fixed" ? 1
        : k["repeat-by-click-side"] === "random" ? 0.85 + Math.random() * 0.4
        : (e.clientX < innerWidth / 2 ? 1.12 : 0.88);
      tile.tex.offset.x = frameIndex / tile.n;
    });
    listen(window, "keydown", e => {
      if (e.code === k["orbit-key"]) { e.preventDefault(); orbiting = !orbiting; dragFrom = null; if (!orbiting) { view.yaw = 0; view.pitch = k["camera-pitch"] * Math.PI / 180; place(); } }
      else if (e.code === k["rewind-key"]) { e.preventDefault(); if (rewinding) rewinding = false; else startRewind(); }
    });
    if (matchMedia("(hover: none) and (pointer: coarse)").matches) {
      const btn = document.createElement("button");
      btn.className = "pointer-tape-ribbon-rewind"; btn.textContent = "Rewind"; btn.type = "button";
      btn.onclick = (e) => { e.stopPropagation(); startRewind(); };
      box.appendChild(btn); cleanup.push(() => btn.remove());
    }
  }

  // ------------------------------------------------------------------ 2D stand-in (no WebGL): a flat printed band
  function draw2d() {
    const x = canvas.getContext("2d"); if (!x) return;
    const w = canvas.width, h = canvas.height, sc = h / fitHeight();
    x.clearRect(0, 0, w, h);
    const list = (pts.length > 1 ? pts : authored()).map(p => [w / 2 + p.x * sc, h / 2 + p.z * sc]);
    x.lineJoin = x.lineCap = "round"; x.strokeStyle = "#f4f3ef"; x.lineWidth = k["ribbon-half-width"] * 2 * sc;
    x.beginPath(); list.forEach((p, i) => i ? x.lineTo(p[0], p[1]) : x.moveTo(p[0], p[1])); x.stroke();
    const [hx, hy] = list[list.length - 1];
    x.fillStyle = "#a7a6a2"; x.beginPath(); x.arc(hx, hy, rollRadius() * sc, 0, Math.PI * 2); x.fill();
    x.fillStyle = "#cbcbcb"; x.beginPath(); x.arc(hx, hy, rollRadius() * sc * 0.62, 0, Math.PI * 2); x.fill();
  }

  // ------------------------------------------------------------------ loop
  let raf = 0, rollAngle = 0, lastTotal = 0, smoothHead = null, smoothYaw = 0;
  function frame() {
    raf = requestAnimationFrame(frame);
    let list = pts;
    if (rewinding) {
      rewindK -= Math.max(0.6, full.length / 110);
      if (rewindK <= 2) { rewinding = false; pts = full.slice(0, 2); full = []; travelled = 0; penDir = null; lastTarget = null; }
      else list = full.slice(0, Math.max(2, Math.round(rewindK)));
      if (!rewinding) list = pts;
    }
    if (!ok) { draw2d(); stats(); return; }
    const total = rebuild(list);
    // the roll follows the head with a little lag, faces along the tape, and turns by distance travelled
    if (!smoothHead) smoothHead = headPos.clone();
    smoothHead.lerp(headPos, reduce ? 1 : 0.35);
    roll.position.copy(smoothHead);
    const yaw = Math.atan2(-headTangent.z, headTangent.x) + Math.PI / 2;
    let dy = yaw - smoothYaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    smoothYaw += dy * (reduce ? 1 : 0.25);
    roll.rotation.y = smoothYaw;
    rollAngle -= (total - lastTotal) / Math.max(0.01, rollRadius());
    lastTotal = total;
    if (k["drawn-pitch"] || k["drawn-fov"]) {
      const q = Math.min(1, total / k["drawn-over"]), want = q * q * (3 - 2 * q), was = sunk;
      sunk += (want - sunk) * (reduce ? 1 : 0.06);
      if (Math.abs(sunk - was) > 1e-5 && !orbiting) { if (k["drawn-pitch"]) view.pitch = (k["camera-pitch"] + (k["drawn-pitch"] - k["camera-pitch"]) * sunk) * Math.PI / 180; place(); }
    }
    spin.rotation.x = rollAngle;
    contact.position.set(roll.position.x, 0.01, roll.position.z);
    contact.visible = !!k["cast-shadow"];
    sun.castShadow = !!k["cast-shadow"];
    floor.material.opacity = k["shadow-strength"];
    sun.target.position.copy(roll.position); sun.position.copy(roll.position).add(V3(...k["sun-from"]));
    renderer.render(scene, camera);
    stats();
  }
  function stats() {
    framesRendered++;
    const now = performance.now();
    if (now - tPrev > 500) { fps = Math.round(framesRendered * 1000 / (now - tPrev)); framesRendered = 0; tPrev = now; }
    if (k["stats-hook"]) k["stats-hook"]({ points, fps, drawing, rewinding, orbiting });
  }
  const ro = new ResizeObserver(() => resize());
  function resize() {
    const w = box.clientWidth || 1, h = box.clientHeight || 1;
    camera.aspect = w / h; place();
    if (ok) { renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1)); renderer.setSize(w, h, false); }
    else { canvas.width = w; canvas.height = h; }
  }
  ro.observe(box);
  resize();
  await loadRoll();
  if (k["frame-images"] && k["frame-images"].length) await setImages(k["frame-images"]);
  else { tile = buildTile(); stripMat.map = tile.tex; }
  if (k["start-with"] === "roll") { const s = headStart(), a = k["start-heading"] * Math.PI / 180, d = V3(Math.cos(a), 0, -Math.sin(a)); pts = [s.clone().addScaledVector(d, -0.02), s]; penDir = d.clone(); points = pts.length; }
  else if (!live || k["intro-path"]) { pts = authored(); points = pts.length; }
  raf = requestAnimationFrame(frame);

  return {
    update(next) {
      Object.assign(k, next);
      if (["head-scale", "ribbon-half-width", "roll-width"].some(n => n in next)) { sizeRoll(); paintWrap(); }
      if ("frame-images" in next) setImages(next["frame-images"]);
      else if (["frame-style", "frame-caption", "ribbon-half-width", "frame-length", "frame-titles", "frame-palette"].some(n => n in next) && images.length) setImages(images.map(i => i.src));
      if (["camera-pitch", "camera-fov", "world-height"].some(n => n in next)) { view.pitch = k["camera-pitch"] * Math.PI / 180; resize(); }
      if ("roll-model" in next || "roll-tint" in next || "roll-wrap" in next) loadRoll();
    },
    setImages,
    rewind: startRewind,
    // what a page hands to one-shot-glitch-pass: the pass composites the scene the page already has
    scene3d() { return ok ? { renderer, scene, camera, canvas } : null; },
    state() {
      return { points, fps, drawing, rewinding, orbiting, webgl: ok, images: images.length, frameIndex,
        roll: roll.position.toArray(), model: rollModel ? (rollModel.userData.axisY !== undefined ? "loaded" : "?") : null,
        verts: strip.geometry.getAttribute("position")?.count || 0 };
    },
    destroy() {
      cancelAnimationFrame(raf); ro.disconnect(); cleanup.forEach(f => f());
      strip.geometry.dispose(); stripMat.dispose(); if (tile) tile.tex.dispose();
      scene.traverse(o => { if (o.isMesh) { o.geometry.dispose(); [].concat(o.material).forEach(m => m.dispose()); } });
      if (scene.environment) scene.environment.dispose();
      if (ok) renderer.dispose();
      box.remove();
    },
  };
}
