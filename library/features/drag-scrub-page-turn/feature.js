// library/features/drag-scrub-page-turn/feature.js
//
// The long read is one object. A swipe across the stage turns a page: the leaf lifts off the block,
// arcs over the spine and lands flat, while the assembly slides half a width to make room for the
// opening cover. Nothing scrolls. Every input - drag, half-screen click zones, arrow keys, a chapter
// index in another module - writes one number: the progress of a single paused GSAP timeline.
//
// Adapted from three.js (MIT, (c) three.js authors): BufferGeometry morphAttributes + mesh.updateMorphTargets()
// (examples/webgl_morphtargets.js), Texture with RepeatWrapping tiling (examples/webgl_materials_vars.js) and
// examples/jsm/environments/RoomEnvironment.js for the ground's sheen. Motion is GSAP core (free standard
// GreenSock licence): one paused timeline scrubbed by progress, gsap.utils.clamp/mapRange for the pointer.
// The studied site drives the same value with gsap Draggable + InertiaPlugin; we do the 1:1 drag and the
// throw momentum here with pointer events and a measured velocity, so the module carries no bonus-plugin
// dependency. Written from our own reading of library/sources/sites/whitekids.yaml (study only: none of its
// code, model, copy, art or fonts are used).
import { CDN, reducedMotion, coarsePointer } from "../../demo-kit/kit.js";

export const defaults = {
  // ---- the object
  "model-file": "",                   // url / data URI of one GLB (cover, pages, curved morph target). "" = build it
  "page-count": 6,
  "morph-target": "curve",            // the morph target a leaf carries: flat -> curved -> flat
  "object-width-fraction": 0.33,      // fraction of the stage width the CLOSED object holds (camera solves for it)
  "object-ratio": 1.35,               // leaf height over width (a portrait book)
  "object-thickness": 0.06,           // the page block, in leaf widths
  "camera-elevation": 33,             // deg above the horizon; the object lies under a soft top light
  "object-roll": 0,                   // rad, the object's own tilt in the picture plane (an authored pose)
  "object-yaw": 0,                    // rad, the pose that shows one side of the block
  "key-intensity": 2.35,              // the soft top light
  "fill-intensity": 0.55,
  "rim-intensity": 0.85,
  "exposure": 1.05,                   // the tone-mapping answer: how bright the print reads
  "cover-colour": "#2e2e2e",
  "page-colour": "#efece4",
  "ground-colour": "#141010",
  "page-edge-warm": "#B56845",        // the page's single note of colour: printed on the block edge only
  "page-edge-cool": "#152F55",
  "cover-art": [],                    // image-list: one plate per cover, drawn by the page
  "page-art": [],                     // image-list: one printed plate per leaf (back to front)
  // ---- the page model
  "flip-duration": 0.5,
  "timeline-ease": "none",            // | power1.inOut | sine.inOut
  "cover-open-rotation": 3.1416,
  "assembly-slide": 0.5,              // model units the assembly travels per turn (half a width)
  "start-page": 0,
  "hold-open-seconds": 0,
  "end-slide-off": true,
  // ---- the input
  "drag-surface-width": 800,          // percent of the stage: travel = (w/100 - 1) * stage / (pages + 1)
  "snap": "nearest",                  // | forward | false
  "throw-momentum": true,
  "drag-axis": "horizontal",          // | vertical | both
  "click-zones": true,
  "click-zone-min-hit": 44,
  "keyboard-step": true,
  "jump-duration": 1.5,
  "jump-ease": "power3.inOut",        // | power2.inOut | expo.inOut | none
  "progress-smoothing": 1,            // 1 = the model tracks the pointer exactly
  "ignore-input-on": ".dspt-interactive,a,button",   // DOM controls that must keep their own clicks
  // ---- the light answer
  "pointer-parallax": 0.2,            // model units the camera travels with the eased pointer
  "light-parallax": 0.2,
  "pointer-edge-dead-zone": 0.1,
  "ambient-drift": true,              // a slow drift when the pointer rests, or on touch
  "ambient-drift-speed": 8,
  // ---- the renderer
  "ground-plane": true,
  "ground-tile-repeat": 30,
  "ground-roughness": 0.34,
  "ground-metalness": 0.7,
  "env-intensity": 0.45,              // how much of the room environment the ground may pick up
  "ground-size": 10,                  // the plane's own span in model units
  "ground-fade": 0.11,                // FogExp2 density toward black: the field dies to black, not to grey
  "camera-fov": 36,
  "pixel-ratio-cap": 2,
  "renderer-antialias": false,
  "clear-colour": "#000000",
  "still-fallback": [],               // image-list: one flat render per page, for no-WebGL / light builds
};

// ---------------------------------------------------------------- small canvas plates (the object's printed skin)
function grainCanvas(size, colour, grain, streak) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d");
  g.fillStyle = colour; g.fillRect(0, 0, size, size);
  // a tileable grain: speckle plus a few soft diagonal sweeps, matching a printed dark backdrop
  g.globalAlpha = grain;
  for (let i = 0; i < size * 6; i++) {
    const x = Math.random() * size, y = Math.random() * size, r = Math.random() * 1.6 + 0.2;
    g.fillStyle = Math.random() > 0.5 ? "#ffffff" : "#000000";
    g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
  }
  if (streak) {
    g.globalAlpha = 0.10;
    for (let i = 0; i < 22; i++) {
      const y = Math.random() * size;
      const grad = g.createLinearGradient(0, y, size, y + size * 0.42);
      grad.addColorStop(0, "rgba(255,255,255,0)");
      grad.addColorStop(0.5, "rgba(200,210,225,0.9)");
      grad.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = grad; g.fillRect(0, y, size, 1 + Math.random() * 2);
    }
  }
  g.globalAlpha = 1;
  return c;
}

function edgeCanvas(warm, cool) {
  // the paper edge of a block of leaves: hairline stripes of paper with one warm band over one cool band
  const c = document.createElement("canvas"); c.width = 256; c.height = 128;
  const g = c.getContext("2d");
  g.fillStyle = "#efece4"; g.fillRect(0, 0, c.width, c.height);
  for (let y = 0; y < c.height; y += 2) {
    g.fillStyle = `rgba(120,110,100,${0.08 + Math.random() * 0.12})`;
    g.fillRect(0, y, c.width, 1);
  }
  g.globalAlpha = 0.92; g.fillStyle = warm; g.fillRect(0, c.height * 0.40, c.width, c.height * 0.16);
  g.globalAlpha = 0.85; g.fillStyle = cool; g.fillRect(0, c.height * 0.60, c.width, c.height * 0.12);
  g.globalAlpha = 0.5; g.fillStyle = "#000000"; g.fillRect(0, 0, c.width, 3);
  return c;
}

function coverCanvas(k, art) {
  // a dark hardcover carrying a centred block of type and a rule: printed matter, our own copy passed in
  const c = document.createElement("canvas"); c.width = 768; c.height = Math.round(768 * k["object-ratio"]);
  const g = c.getContext("2d");
  g.fillStyle = k["cover-colour"]; g.fillRect(0, 0, c.width, c.height);
  const grd = g.createLinearGradient(0, 0, c.width * 0.8, c.height * 0.4);
  grd.addColorStop(0, "rgba(255,255,255,0.10)"); grd.addColorStop(0.45, "rgba(255,255,255,0.02)");
  grd.addColorStop(1, "rgba(0,0,0,0.35)");
  g.fillStyle = grd; g.fillRect(0, 0, c.width, c.height);
  for (let i = 0; i < 2600; i++) {
    g.fillStyle = `rgba(255,255,255,${Math.random() * 0.05})`;
    g.fillRect(Math.random() * c.width, Math.random() * c.height, 1, 1);
  }
  if (art && art.length) {
    // the page supplied its own plate: draw it, letterboxed to the cover face
    const img = art[0];
    const s = Math.min(c.width / img.width, c.height / img.height);
    g.drawImage(img, (c.width - img.width * s) / 2, (c.height - img.height * s) / 2, img.width * s, img.height * s);
  } else {
    // a neutral printed block: four short lines and a rule, no words to copy
    g.fillStyle = "rgba(239,236,228,0.9)";
    const lines = [0.30, 0.36, 0.42, 0.48];
    lines.forEach((y, i) => {
      const w = c.width * (0.42 - i * 0.05);
      g.fillRect((c.width - w) / 2, c.height * y, w, c.height * 0.022);
    });
    g.fillStyle = "rgba(239,236,228,0.5)";
    g.fillRect((c.width - c.width * 0.22) / 2, c.height * 0.56, c.width * 0.22, c.height * 0.006);
  }
  return c;
}

function shadowCanvas() {
  const c = document.createElement("canvas"); c.width = c.height = 256;
  const g = c.getContext("2d");
  const grd = g.createRadialGradient(128, 128, 8, 128, 128, 126);
  grd.addColorStop(0, "rgba(0,0,0,0.85)"); grd.addColorStop(0.55, "rgba(0,0,0,0.45)"); grd.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = grd; g.fillRect(0, 0, 256, 256);
  return c;
}

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const stage = (root && root.nodeType === 1) ? root : document.body;
  const pages = Math.max(1, Math.round(k["page-count"]));

  // ============================================================ the page model (works with or without WebGL)
  let gsap = null, tl = null;
  const observers = [];
  const clamp = (a, b, v) => Math.max(a, Math.min(b, v));
  try { const _g = await import(CDN.gsap); gsap = _g.gsap || _g.default; }
  catch { gsap = null; }
  const units = pages + 1 + (k["hold-open-seconds"] > 0 ? k["hold-open-seconds"] : 0);
  const P = { value: 0 };        // the one number every input writes: the timeline's unit position
  const unitForPage = i => i <= 0 ? 0 : Math.min(i + 0.5, units);
  P.value = unitForPage(Math.round(k["start-page"]));
  const shown = { page: Math.round(Math.max(0, P.value - 0.5)) };

  // ============================================================ WebGL, or the still fallback
  let THREE = null, renderer = null, scene = null, camera = null, rig = null;
  let assembly = null, coverPivot = null, coverMat = null, groundMat = null, pagePivots = [], leafMeshes = [], leafInfl = [], leafMats = [];
  const lights = { key: null, fill: null, rim: null };
  let stills = [];
  const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
  let webgl = true;

  async function buildScene() {
    try {
      THREE = await import("three");                                   // the host page supplies the importmap
    } catch {
      try { THREE = await import(CDN.three); } catch { THREE = null; }
    }
    if (!THREE) return false;
    const canvas = document.createElement("canvas");
    canvas.className = "dspt-canvas";
    canvas.setAttribute("aria-hidden", "true");
    stage.appendChild(canvas);
    try {
      renderer = new THREE.WebGLRenderer({ canvas, antialias: !!k["renderer-antialias"], alpha: true,
        stencil: false, powerPreference: "high-performance" });
    } catch (e) { canvas.remove(); return false; }
    renderer.setPixelRatio(Math.min(k["pixel-ratio-cap"], (window.devicePixelRatio || 1) < 1 ? 1 : window.devicePixelRatio || 1));
    renderer.setClearColor(new THREE.Color(k["clear-colour"]), k["clear-colour"] === "transparent" ? 0 : 1);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = k["exposure"];

    scene = new THREE.Scene();
    rig = new THREE.Object3D();                              // the camera's parent: pointer parallax lives here
    scene.add(rig);
    camera = new THREE.PerspectiveCamera(k["camera-fov"], 1, 0.05, 120);
    rig.add(camera);

    // one soft top light plus a fill and a rim; the sheen answers the pointer, so the key moves with it
    const key = new THREE.DirectionalLight(0xfff4e8, k["key-intensity"]);
    const fill = new THREE.DirectionalLight(0x8d97a8, k["fill-intensity"]);
    fill.position.set(-2.4, 1.2, 2.6);
    const rim = new THREE.DirectionalLight(0xffffff, k["rim-intensity"]);
    rim.position.set(1.4, 2.2, -3.2);
    scene.add(key, fill, rim, new THREE.AmbientLight(0x22303f, 0.35));
    key.position.set(0.4, 5.2, 2.6);
    lights.key = key; lights.fill = fill; lights.rim = rim;

    // the ground's sheen: a room environment, no HDRI download
    try {
      const { RoomEnvironment } = await import(CDN.threeAddons("environments/RoomEnvironment.js"));
      const pmrem = new THREE.PMREMGenerator(renderer);
      const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      scene.environment = env;
      scene.userData.envDispose = () => { pmrem.dispose(); env.dispose(); };
    } catch { /* a plain light rig is enough if the addon misses */ }

    // ---------------- materials and the printed skin
    const groundTex = new THREE.CanvasTexture(grainCanvas(256, k["ground-colour"], 0.5, true));
    groundTex.wrapS = groundTex.wrapT = THREE.RepeatWrapping;
    groundTex.repeat.set(k["ground-tile-repeat"], k["ground-tile-repeat"]);
    groundTex.colorSpace = THREE.SRGBColorSpace;
    groundMat = new THREE.MeshStandardMaterial({ map: groundTex, color: new THREE.Color(k["ground-colour"]),
      roughness: k["ground-roughness"], metalness: k["ground-metalness"], envMapIntensity: k["env-intensity"] });
    if (k["ground-fade"] > 0) {
      // the ground must not be able to reach the frame edge: fog it into the same black as the clear colour
      scene.fog = new THREE.FogExp2(new THREE.Color(k["clear-colour"]), k["ground-fade"]);
    }

    const W = 1, D = k["object-ratio"], T = k["object-thickness"];

    // ---------------- the assembly
    assembly = new THREE.Object3D();
    scene.add(assembly);
    assembly.position.y = T * 0.5 + 0.02;
    // the object's authored pose: a touch of yaw to show one side of the block, a touch of roll in the frame
    const pose = new THREE.Object3D();
    pose.rotation.set(0, k["object-yaw"], k["object-roll"]);
    assembly.add(pose);
    assembly.userData.pose = pose;

    // the block of leaves that has not turned yet: paper edge carries the page's only colour
    const edgeTex = new THREE.CanvasTexture(edgeCanvas(k["page-edge-warm"], k["page-edge-cool"]));
    edgeTex.colorSpace = THREE.SRGBColorSpace;
    const paper = new THREE.MeshStandardMaterial({ color: new THREE.Color(k["page-colour"]), roughness: 0.82, metalness: 0.02 });
    const edgeMat = new THREE.MeshStandardMaterial({ map: edgeTex, roughness: 0.6, metalness: 0.05 });
    // faces are +x -x +y -y +z -z: the paper edge is what the light sees at the near and right sides
    const block = new THREE.Mesh(new THREE.BoxGeometry(W - 0.02, T, D - 0.02),
      [edgeMat, paper, paper, edgeMat, edgeMat, paper]);
    block.position.set(-(W - 0.02) / 2 - 0.012 + W / 2, 0, 0);
    block.userData.faceOrder = "+x spine -y bottom +z near";
    pose.add(block);

    // a contact shadow under the object, so the float reads
    const shadowTex = new THREE.CanvasTexture(shadowCanvas());
    const shadow = new THREE.Mesh(new THREE.PlaneGeometry(W * 2.1, D * 1.9),
      new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, color: 0x000000, opacity: 0.55 }));
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = -assembly.position.y + 0.004;
    shadow.userData.excludeMeasure = true;   // the floor shadow is not part of the object's measured width
    pose.add(shadow);

    // the front cover: hinged on the spine, lifts a few degrees under a hover
    coverPivot = new THREE.Object3D();
    coverPivot.position.set(-W / 2 - 0.012, T / 2 + 0.006, 0);
    const coverTex = new THREE.CanvasTexture(coverCanvas(k, (k["cover-art"] || []).map(toCanvas)));
    coverTex.colorSpace = THREE.SRGBColorSpace;
    coverTex.anisotropy = renderer.capabilities.getMaxAnisotropy();
    const coverBottom = new THREE.CanvasTexture(coverCanvas(k));
    coverBottom.colorSpace = THREE.SRGBColorSpace;
    coverMat = new THREE.MeshStandardMaterial({ color: 0xffffff, map: coverTex,
      roughness: 0.55, metalness: 0.12, side: THREE.DoubleSide });
    coverMat.userData.faceTex = coverTex;
    const board = new THREE.MeshStandardMaterial({ color: "#1b1b1d", roughness: 0.72, metalness: 0.05 });
    const cover = new THREE.Mesh(new THREE.BoxGeometry(W, 0.012, D),
      [board, board, coverMat, board, board, board]);
    cover.position.set(W / 2, 0, 0);
    coverPivot.add(cover);
    pose.add(coverPivot);

    // the leaves: one flat plane plus one curved morph target each
    for (let i = 0; i < pages; i++) {
      const geo = new THREE.PlaneGeometry(W - 0.03, D - 0.03, 22, 10);
      geo.rotateX(-Math.PI / 2);                       // flat in the XZ plane, normal +Y
      geo.translate((W - 0.03) / 2, 0, 0);             // hinge along the local z axis at x = 0
      const curved = geo.clone();
      const pos = curved.attributes.position.array;
      const lift = 0.14 * W, arc = 0.05 * W;
      for (let v = 0; v < pos.length; v += 3) {
        const u = pos[v] / (W - 0.03);                 // 0 at the spine, 1 at the free edge
        const bend = Math.sin(Math.PI * u);
        pos[v + 1] = lift * bend - arc * Math.sin(Math.PI * u) * u;
        pos[v] = pos[v] * (1 - 0.05 * bend);           // the sheet shortens as it arcs
        pos[v + 2] = pos[v + 2] * (1 + 0.01 * bend);
      }
      curved.computeVertexNormals();
      geo.morphAttributes.position = [curved.attributes.position];
      geo.morphAttributes.normal = [curved.attributes.normal];
      geo.morphTargetsRelative = false;

      const artList = (k["page-art"] || []);
      const artTex = artList.length ? new THREE.CanvasTexture(toCanvas(artList[Math.min(i, artList.length - 1)]))
        : new THREE.CanvasTexture(pageCanvas(k, i));
      artTex.colorSpace = THREE.SRGBColorSpace;
      artTex.anisotropy = renderer.capabilities.getMaxAnisotropy();
      const mat = new THREE.MeshStandardMaterial({ map: artTex, color: 0xffffff, roughness: 0.85, metalness: 0.02,
        side: THREE.DoubleSide, alphaTest: 0.01 });
      mat.userData.faceTex = artTex;
      const mesh = new THREE.Mesh(geo, mat);
      mesh.updateMorphTargets();
      const pivot = new THREE.Object3D();
      pivot.position.set(-W / 2 - 0.006, T / 2 - 0.004 - 0.0012 * (pages - i), 0);
      pivot.add(mesh);
      pose.add(pivot);
      pagePivots.push(pivot); leafMeshes.push(mesh); leafInfl.push({ v: 0 }); leafMats.push(mat);
    }
    if (k["ground-plane"]) {
      const ground = new THREE.Mesh(new THREE.PlaneGeometry(k["ground-size"], k["ground-size"]), groundMat);
      ground.rotation.x = -Math.PI / 2;
      scene.add(ground);
      assembly.userData.ground = ground;
    }

    // ---------------- the one paused timeline that IS the read
    tl = gsap ? gsap.timeline({ paused: true, duration: units, ease: k["timeline-ease"] }) : null;
    if (tl) {
      tl.to(coverPivot.rotation, { z: -k["cover-open-rotation"], duration: 1, ease: "none" }, 0);
      tl.fromTo(assembly.position, { x: 0 }, { x: k["assembly-slide"], duration: 1, ease: "none" }, 0);
      for (let i = 0; i < pages; i++) {
        const t0 = i + 0.5;
        const inf = leafInfl[i];
        tl.fromTo(inf, { v: 0 }, { v: 1, duration: k["flip-duration"], ease: "none" }, t0);
        tl.to(inf, { v: 0, duration: k["flip-duration"], ease: "none" }, t0 + k["flip-duration"]);
        tl.fromTo(pagePivots[i].rotation, { z: 0 }, { z: -k["cover-open-rotation"], duration: k["flip-duration"] * 2,
          ease: "none" }, t0);
      }
      if (k["end-slide-off"]) {
        tl.to(assembly.position, { x: k["assembly-slide"] + 3.2, duration: 0.9, ease: "power2.in" }, Math.max(0, pages - 0.2));
      }
      if (k["hold-open-seconds"] > 0) tl.set({}, {}, units);            // a tail the scrub can rest on
    }
    return true;
  }

  // ---------------------------------------------------------------- canvas helpers used by the still path
  function toCanvas(src) {
    if (!src) return null;
    if (src.nodeType === 3) return src;                 // an HTMLCanvasElement / OffscreenCanvas-ish node
    const c = document.createElement("canvas");
    const s = Math.min(1, 1024 / Math.max(src.width || 512, src.height || 512));
    c.width = Math.max(1, Math.round((src.width || 512) * s));
    c.height = Math.max(1, Math.round((src.height || 512) * s));
    const g = c.getContext("2d");
    g.drawImage(src, 0, 0, c.width, c.height);
    return c;
  }

  function pageCanvas(kk, i) {
    // a printed leaf: paper, a heading block, a column of text rules and one plate - no words to copy
    const c = document.createElement("canvas"); c.width = 512; c.height = Math.round(512 * kk["object-ratio"]);
    const g = c.getContext("2d");
    g.fillStyle = kk["page-colour"] || "#efece4"; g.fillRect(0, 0, c.width, c.height);
    for (let n = 0; n < 900; n++) { g.fillStyle = `rgba(30,25,20,${Math.random() * 0.03})`;
      g.fillRect(Math.random() * c.width, Math.random() * c.height, 1, 1); }
    const pad = c.width * 0.12;
    g.fillStyle = "rgba(20,18,16,0.86)";
    [0, 0.055].forEach(r => g.fillRect(pad, c.height * 0.10 + r * c.height, c.width * (0.5 - r * 4), c.height * 0.012));
    g.fillStyle = "rgba(20,18,16,0.10)";
    g.fillRect(pad, c.height * 0.20, c.width - pad * 2, c.height * 0.22);
    g.fillStyle = kk["page-edge-warm"] || "#B56845"; g.globalAlpha = 0.75;
    g.fillRect(pad, c.height * 0.46, c.width * 0.16, c.height * 0.006); g.globalAlpha = 1;
    g.fillStyle = "rgba(20,18,16,0.55)";
    for (let r = 0; r < 9; r++) {
      const w = (c.width - pad * 2) * (0.94 - ((r * 7 + i * 3) % 5) / 26);
      g.fillRect(pad, c.height * (0.52 + r * 0.035), w, c.height * 0.007);
    }
    return c;
  }

  if (!(await buildScene())) {
    webgl = false;
    // no WebGL: cross-fade the stills on the same progress value, inside the same locked stage
    const list = k["still-fallback"] || [];
    for (let i = 0; i <= pages; i++) {
      const img = document.createElement("img");
      img.className = "dspt-still";
      img.alt = "";
      const src = list[Math.min(i, list.length - 1)];
      if (src) img.src = typeof src === "string" ? src : (src.src || "");
      else { img.style.background = "#101012"; }                 // an honest flat plate, not a fake render
      img.draggable = false;
      stage.appendChild(img);
      stills.push(img);
    }
  }

  // ---------------------------------------------------------------- sizing: the object holds a fraction of the stage
  let d = 3, yLook = 0.05;
  function projectedHalfWidth(cam) {
    // half the on-screen width of the assembly, in px from the view axis (floor shadow excluded)
    if (!assembly || !cam) return 0;
    const V3 = assembly.position.constructor;
    let minX = Infinity, maxX = -Infinity;
    assembly.updateMatrixWorld(true);
    assembly.traverse((o) => {
      if (!o.geometry || o.userData.excludeMeasure) return;
      if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
      const b = o.geometry.boundingBox, ctr = new V3(), ext = new V3();
      b.getCenter(ctr); b.getSize(ext);
      o.updateWorldMatrix(false, false);
      for (let i = 0; i < 8; i++) {
        const v = new V3(ctr.x + ((i & 1) ? ext.x / 2 : -ext.x / 2),
          ctr.y + ((i & 2) ? ext.y / 2 : -ext.y / 2),
          ctr.z + ((i & 4) ? ext.z / 2 : -ext.z / 2)).applyMatrix4(o.matrixWorld).project(cam);
        minX = Math.min(minX, v.x); maxX = Math.max(maxX, v.x);
      }
    });
    // NDC spans -1..1 across the full canvas: the px half-width is a quarter of the NDC span
    const out = isFinite(minX) ? (maxX - minX) * ((stage.clientWidth || w0()) / 4) : 0;
    window.__dsptHalf = { minX, maxX, out };
    return out;
  }
  function w0() { return stage.clientWidth || innerWidth; }
  function sizeStage() {
    const w = Math.max(1, stage.clientWidth || innerWidth);
    const h = Math.max(1, stage.clientHeight || innerHeight);
    if (renderer) {
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      const e = THREE.MathUtils.degToRad(k["camera-elevation"]);
      const f = k["object-width-fraction"];
      d = 1 / (2 * Math.tan(THREE.MathUtils.degToRad(k["camera-fov"]) / 2) * (w / h) * f);
      for (let pass = 0; pass < 4; pass++) {          // the tilt makes the near corners nearer than d:
        camera.position.set(0, Math.sin(e) * d, Math.cos(e) * d);   // converge by projecting the real box
        yLook = assembly.position.y;
        camera.lookAt(0, yLook, 0);
        camera.updateProjectionMatrix();
        camera.updateMatrixWorld(true);              // .project() reads the world matrix: it must be current
        const half = projectedHalfWidth(camera);
        if (!isFinite(half) || half <= 0) break;
        // half_px falls as d grows: multiply d BY the excess, not by its inverse
        const ratio = half / (f * w / 2);
        d = Math.max(0.6, Math.min(40, d * ratio));
        if (ratio > 0.97 && ratio < 1.03) break;   // close enough: stop chasing
      }
      camera.position.set(0, Math.sin(e) * d, Math.cos(e) * d);
      camera.lookAt(0, yLook, 0);
      camera.updateProjectionMatrix();
      window.__dspt = { d, cam: camera.position.toArray(), aspect: camera.aspect, fov: k["camera-fov"] };
    }
  }

  // ---------------------------------------------------------------- one frame loop for the whole page
  let raf = 0, prev = 0, driftT = 0;
  function scrubManual() {
    if (tl) return;
    const p = P.value;
    const open = Math.min(1, p);
    if (coverPivot) coverPivot.rotation.z = -k["cover-open-rotation"] * open;
    if (assembly) assembly.position.x = k["assembly-slide"] * open;
    for (let i = 0; i < pages; i++) {
      const t = Math.max(0, Math.min(1, (p - (i + 0.5)) / (k["flip-duration"] * 2)));
      const inf = k["flip-duration"] * 2;
      const u = Math.max(0, Math.min(1, (p - (i + 0.5))));
      const bump = u <= k["flip-duration"] ? u / k["flip-duration"] : Math.max(0, 1 - (u - k["flip-duration"]) / k["flip-duration"]);
      leafInfl[i].v = bump;
      leafMeshes[i].morphTargetInfluences[0] = bump;
      pagePivots[i].rotation.z = -k["cover-open-rotation"] * Math.min(1, Math.max(0, (p - (i + 0.5)) / 1));
    }
  }

  function frame(now) {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - prev) / 1000 || 0.016); prev = now;
    // the eased pointer pair: damped, never a tween started in a handler
    const ease = reducedMotion ? 1 : 1 - Math.exp(-dt * 7);
    pointer.x += (pointer.tx - pointer.x) * ease;
    pointer.y += (pointer.ty - pointer.y) * ease;
    driftT += dt;
    const drift = k["ambient-drift"] ? Math.sin(driftT * (k["ambient-drift-speed"] / 60)) : 0;
    const px = pointer.x + drift * 0.25, py = pointer.y + Math.cos(driftT * (k["ambient-drift-speed"] / 90)) * 0.2;
    if (tl) tl.progress(Math.max(0, Math.min(1, P.value / units)));
    else scrubManual();
    for (let i = 0; i < pages; i++) {
      const inf = leafInfl[i].v;
      if (leafMeshes[i].morphTargetInfluences) leafMeshes[i].morphTargetInfluences[0] = inf;
    }
    if (rig) {
      rig.position.x = -k["pointer-parallax"] * px;
      rig.position.y = -k["pointer-parallax"] * py;
    }
    if (lights.key) lights.key.position.x = lights.key.userData.bx - k["light-parallax"] * px;
    if (renderer) renderer.render(scene, camera);
    else {
      // still path: the same progress value drives a cross-fade
      const page = Math.round(Math.max(0, P.value - 0.5));
      stills.forEach((img, i) => {
        const on = Math.max(0, 1 - Math.abs((i - Math.max(0, P.value - 0.5)) * 1.6));
        img.style.opacity = String(on);
      });
    }
  }

  // ---------------------------------------------------------------- every input writes P, nothing else
  const listeners = [];
  function on(t, type, fn, opt) { t.addEventListener(type, fn, opt); listeners.push([t, type, fn, opt]); }

  let dragging = false, sx = 0, sy = 0, sp = 0, hist = [];
  const travelForPage = () => {
    const w = Math.max(1, stage.clientWidth || innerWidth);
    const pct = Math.max(1.2, k["drag-surface-width"] / 100);      // the div travels (pct - 1) stage widths
    return w * (pct - 1) / units;                                   // per timeline unit
  };
  function setProgress(v, dur = 0, ease = k["jump-ease"]) {
    const target = Math.max(0, Math.min(units, v));
    if (gsap && dur > 0) gsap.to(P, { value: target, duration: dur, ease, overwrite: true });
    else { if (gsap) gsap.killTweensOf(P); P.value = target; }
  }
  function currentPage() { return Math.max(0, Math.round(Math.min(pages, P.value - 0.5))); }
  function step(delta, dur) {
    const target = unitForPage(Math.max(0, Math.min(pages, currentPage() + delta)));
    setProgress(target, dur ?? (reducedMotion ? 0.05 : k["jump-duration"]));
  }
  const jumpDur = () => reducedMotion ? 0.05 : k["jump-duration"];

  if (!reducedMotion) {
    on(stage, "pointerdown", (e) => {
      if (e.button !== undefined && e.button !== 0) return;
      if (e.target.matches && e.target.matches(k["ignore-input-on"])) return;
      if (e.pointerType === "mouse" && e.buttons === 0) return;
      dragging = true; sx = e.clientX; sy = e.clientY; sp = P.value; hist = [[performance.now(), e.clientX]];
      stage.setPointerCapture?.(e.pointerId);
    });
    on(window, "pointermove", (e) => {
      const w = Math.max(1, stage.clientWidth || innerWidth), h = Math.max(1, stage.clientHeight || innerHeight);
      const dz = k["pointer-edge-dead-zone"] * Math.min(w, h);
      pointer.tx = clamp(-1, 1, (e.clientX - w / 2) / Math.max(1, w / 2 - dz));
      pointer.ty = clamp(-1, 1, (e.clientY - h / 2) / Math.max(1, h / 2 - dz));
      if (!dragging) return;
      const dx = e.clientX - sx, dy = e.clientY - sy;
      const axis = k["drag-axis"];
      const moved = axis === "vertical" ? dy : axis === "both" ? (Math.abs(dx) >= Math.abs(dy) ? dx : dy) : dx;
      const delta = moved / travelForPage();
      const target = sp + delta;
      const s = Math.max(0.5, Math.min(1, k["progress-smoothing"]));
      if (s >= 1) P.value = target; else P.value += (target - P.value) * s;
      hist.push([performance.now(), e.clientX]);
      if (hist.length > 6) hist.shift();
    });
    const release = (e) => {
      if (!dragging) return;
      dragging = false;
      let v = 0;
      if (hist.length > 1) {
        const t0 = hist[0][0], t1 = hist[hist.length - 1][0];
        v = (hist[hist.length - 1][1] - hist[0][1]) / Math.max(1, t1 - t0) / travelForPage();  // units per second
      }
      let land = P.value;
      if (k["throw-momentum"]) land += Math.max(-1.4, Math.min(1.4, v * 0.18));
      const nearest = unitForPage(Math.round(land - 0.5));
      const fwd = unitForPage(Math.max(0, Math.min(pages, Math.floor(land - 0.5) + 1)));
      const snapTo = k["snap"] === "forward" ? fwd : k["snap"] === false ? land : nearest;
      setProgress(snapTo, reducedMotion ? 0.05 : 0.45, "power2.out");
    };
    on(window, "pointerup", release);
    on(window, "pointercancel", release);
  }

  if (k["click-zones"]) {
    for (const side of ["left", "right"]) {
      const z = document.createElement("div");
      z.className = "dspt-zone-" + side;
      z.setAttribute("aria-hidden", "true");
      stage.appendChild(z);
      on(z, "click", (e) => step(side === "left" ? -1 : 1, jumpDur()));
      on(z, "keydown", (e) => step(side === "left" ? -1 : 1, jumpDur()));
    }
  }
  if (k["keyboard-step"]) {
    on(window, "keydown", (e) => {
      if (e.defaultPrevented) return;
      if (e.key === "ArrowRight" || e.key === "ArrowDown") { step(1, jumpDur()); e.preventDefault(); }
      else if (e.key === "ArrowLeft" || e.key === "ArrowUp") { step(-1, jumpDur()); e.preventDefault(); }
    });
  }

  // the light answer: the key travels against the camera, so the sheen reads as light and not as a decal
  if (lights.key) lights.key.userData.bx = lights.key.position.x;

  const ro = new ResizeObserver(() => sizeStage());
  ro.observe(stage);
  sizeStage();
  prev = performance.now();
  raf = requestAnimationFrame(frame);

  return {
    update(next) {
      Object.assign(k, next);
      if (renderer) {
        renderer.toneMappingExposure = k["exposure"];
        renderer.setPixelRatio(Math.min(k["pixel-ratio-cap"], window.devicePixelRatio || 1));
      }
      if (lights.key) {
        lights.key.intensity = k["key-intensity"];
        if (scene && scene.fog && k["ground-fade"] > 0) scene.fog.density = k["ground-fade"];
      }
      if (lights.fill) lights.fill.intensity = k["fill-intensity"];
      if (lights.rim) lights.rim.intensity = k["rim-intensity"];
      if (next["camera-fov"] || next["camera-elevation"] || next["object-width-fraction"]) sizeStage();
    },
    destroy() {
      cancelAnimationFrame(raf);
      listeners.forEach(([t, ty, fn, opt]) => t.removeEventListener(ty, fn, opt));
      ro.disconnect();
      stage.querySelectorAll(".dspt-canvas,.dspt-still,.dspt-zone-left,.dspt-zone-right").forEach(n => n.remove());
      if (tl) tl.killTweens?.();
      if (scene) { scene.traverse(o => { o.geometry?.dispose?.(); o.material?.dispose?.(); }); }
      scene?.userData?.envDispose?.();
      renderer?.dispose?.();
    },
    // handles: other modules bolt onto the SAME scene instead of making a second canvas
    handles: {
      renderer: () => renderer, scene: () => scene, camera: () => camera, rig: () => rig,
      assembly: () => assembly, coverPivot: () => coverPivot,
      leaves: () => leafMeshes, leafMaterials: () => leafMats, coverMaterial: () => coverMat,
      groundMaterial: () => groundMat,
      lights: () => lights.key,
      progress: P, pointer,                                  // the eased pair, shared
      units: () => units,
      page: currentPage, pageTarget: (i) => unitForPage(i),
      goTo: (i, dur) => setProgress(unitForPage(i), dur ?? jumpDur()),
      step: (d, dur) => step(d, dur ?? jumpDur()),
      onProgress: (fn) => { observers.push(fn); },
    },
  };
}
