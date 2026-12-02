// library/features/spider-silk-weaver/spider3d.js
// A jumping spider modelled and animated in code, rendered by three.js into a small offscreen canvas that the
// silk weaver stamps onto its 2D layer each frame (so the page still has one canvas and one loop).
// Body: two sheen-shaded ellipsoids with painted markings (sheen reads as fur under a key light); eyes: clearcoat
// black spheres, the front pair large; legs: eight two-bone chains solved by analytic IK against foot targets that
// step in an alternating tetrapod gait, each with banded hair texture. Our own build; three.js (MIT, (c) 2010-2025
// three.js authors) from the kit's CDN. No images ship: every texture is painted on a canvas at mount.
import { CDN } from "../../demo-kit/kit.js";

export async function createSpider3D({ size = 256, dpr = 1, palette = {} } = {}) {
  const THREE = await import(CDN.three);
  const probe = document.createElement("canvas");
  if (!probe.getContext("webgl2") && !probe.getContext("webgl")) return null;
  const canvas = document.createElement("canvas");
  const px = Math.round(size * dpr);
  canvas.width = canvas.height = px;
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, premultipliedAlpha: false, preserveDrawingBuffer: true });
  } catch (e) { return null; }
  renderer.setPixelRatio(1); renderer.setSize(px, px, false); renderer.setClearColor(0, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;

  const P = { fur: "#6b4a2e", cream: "#e8d6b4", dark: "#22160e", band: "#2a1b10", ...palette };
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xfff4e6, 0x3a3550, 1.5));
  const key = new THREE.DirectionalLight(0xffffff, 2.4); key.position.set(-1.6, 4, 2.2); scene.add(key);
  const rim = new THREE.DirectionalLight(0xbfd0ff, 1.1); rim.position.set(2, 1.5, -2.5); scene.add(rim);
  try {
    const { RoomEnvironment } = await import(CDN.threeAddons("environments/RoomEnvironment.js"));
    const pm = new THREE.PMREMGenerator(renderer);
    scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture; scene.environmentIntensity = 0.45;
    pm.dispose();
  } catch (e) { /* no importmap: lights alone */ }

  // top-down, slightly from behind, so the body reads as volume and the front eyes catch the light
  const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
  cam.position.set(0, 8.4, 1.9); cam.lookAt(0, 0, 0.15);

  // ---- painted textures
  const paint = (w, h, fn) => { const c = document.createElement("canvas"); c.width = w; c.height = h; fn(c.getContext("2d"), w, h);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; };
  const speckle = (g, w, h, n, colour, r0, r1) => { g.fillStyle = colour; for (let i = 0; i < n; i++) { g.globalAlpha = 0.15 + Math.random() * 0.35; g.beginPath(); g.ellipse(Math.random() * w, Math.random() * h, r0 + Math.random() * r1, (r0 + Math.random() * r1) * 0.5, Math.random() * 3, 0, 7); g.fill(); } g.globalAlpha = 1; };
  // the body textures are painted as seen from above and projected straight down (see planar() below),
  // so canvas top = the spider's front, canvas centre = the top of the body
  const fuzz = (g, w, h, n, colours) => {            // short strokes radiating from the centre read as hair
    for (let i = 0; i < n; i++) {
      const x = Math.random() * w, y = Math.random() * h, a = Math.atan2(y - h / 2, x - w / 2) + (Math.random() - .5) * .9;
      const l = 3 + Math.random() * 7;
      g.strokeStyle = colours[i % colours.length]; g.globalAlpha = .18 + Math.random() * .3; g.lineWidth = .8 + Math.random() * .8;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
    }
    g.globalAlpha = 1;
  };
  const abdomenTex = paint(512, 512, (g, w, h) => {
    const rg = g.createRadialGradient(w / 2, h * .45, 20, w / 2, h / 2, w * .55);
    rg.addColorStop(0, "#8a6440"); rg.addColorStop(.6, P.fur); rg.addColorStop(1, P.dark);
    g.fillStyle = rg; g.fillRect(0, 0, w, h);
    fuzz(g, w, h, 5200, [P.dark, "#9b7650", P.cream, "#3b2818"]);
    g.fillStyle = P.cream; g.globalAlpha = .85;               // pale rim across the front of the abdomen
    g.beginPath(); g.ellipse(w / 2, h * .1, w * .36, h * .1, 0, 0, 7); g.fill();
    g.globalAlpha = .75;                                      // a pale median band
    g.beginPath(); g.ellipse(w / 2, h * .46, w * .1, h * .34, 0, 0, 7); g.fill();
    g.globalAlpha = .5; g.fillStyle = P.dark;                 // dark chevrons stepping back along the band
    for (let i = 0; i < 4; i++) {
      const y = h * (.36 + i * .1), sp = w * (.13 - i * .02);
      g.beginPath(); g.moveTo(w / 2 - sp, y); g.lineTo(w / 2, y + h * .05); g.lineTo(w / 2 + sp, y);
      g.lineTo(w / 2 + sp, y + h * .025); g.lineTo(w / 2, y + h * .075); g.lineTo(w / 2 - sp, y + h * .025); g.closePath(); g.fill();
    }
    g.globalAlpha = .8; g.fillStyle = "#efe4cf";              // two pairs of pale spots
    for (const [x, y, r] of [[.33, .34, 9], [.67, .34, 9], [.37, .62, 7], [.63, .62, 7]]) { g.beginPath(); g.arc(w * x, h * y, r, 0, 7); g.fill(); }
    fuzz(g, w, h, 1400, [P.dark, P.cream]);
  });
  const headTex = paint(512, 512, (g, w, h) => {
    const rg = g.createRadialGradient(w / 2, h * .55, 10, w / 2, h / 2, w * .55);
    rg.addColorStop(0, "#4a3220"); rg.addColorStop(1, "#140d08");
    g.fillStyle = rg; g.fillRect(0, 0, w, h);
    fuzz(g, w, h, 4200, ["#2b1c10", "#6d4c30", "#120a06"]);
    g.fillStyle = P.cream; g.globalAlpha = .9;                // the pale "brow" behind the front eyes
    g.beginPath(); g.ellipse(w / 2, h * .18, w * .42, h * .1, 0, 0, 7); g.fill();
    g.globalAlpha = .8;                                       // a pale central streak back along the carapace
    g.beginPath(); g.ellipse(w / 2, h * .58, w * .07, h * .24, 0, 0, 7); g.fill();
    g.globalAlpha = 1;
    fuzz(g, w, h, 1600, [P.cream, "#2b1c10"]);
  });
  const legTex = paint(64, 256, (g, w, h) => {          // soft rings along the leg, then hair
    for (let y = 0; y < h; y++) {
      const t = 0.5 + 0.5 * Math.sin(y / h * Math.PI * 6);
      const c = new THREE.Color(P.band).lerp(new THREE.Color(P.cream), Math.pow(t, 1.6) * 0.5);
      g.fillStyle = "#" + c.getHexString(); g.fillRect(0, y, w, 1);
    }
    for (let i = 0; i < 700; i++) { g.strokeStyle = i % 3 ? P.dark : P.cream; g.globalAlpha = .25; const x = Math.random() * w, y = Math.random() * h;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + (Math.random() - .5) * 4, y + 4 + Math.random() * 5); g.stroke(); }
    g.globalAlpha = 1;
  });
  legTex.wrapS = legTex.wrapT = THREE.RepeatWrapping;

  const fur = (map, extra = {}) => new THREE.MeshPhysicalMaterial({ map, roughness: 0.78, sheen: 1, sheenRoughness: 0.45,
    sheenColor: new THREE.Color(P.cream), ...extra });
  const root = new THREE.Group(); scene.add(root);       // faces -z (forward); the weaver rotates the canvas

  const planar = (geo) => {                // project uvs straight down, so a top-view painting lands on the back
    const pos = geo.attributes.position, uv = geo.attributes.uv;
    for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i) * 0.5 + 0.5, 0.5 - pos.getZ(i) * 0.5);
    uv.needsUpdate = true; return geo;
  };
  const ceph = new THREE.Mesh(planar(new THREE.SphereGeometry(1, 48, 32)), fur(headTex));
  ceph.scale.set(0.62, 0.42, 0.72); ceph.position.set(0, 0.42, -0.35); root.add(ceph);
  const abd = new THREE.Mesh(planar(new THREE.SphereGeometry(1, 48, 32)), fur(abdomenTex));
  abd.scale.set(0.66, 0.5, 0.86); abd.position.set(0, 0.44, 0.95); abd.rotation.x = 0.12; root.add(abd);

  const eyeMat = new THREE.MeshPhysicalMaterial({ color: 0x050505, roughness: 0.08, clearcoat: 1, clearcoatRoughness: 0.03, metalness: 0.1 });
  const eye = (r, x, y, z) => { const m = new THREE.Mesh(new THREE.SphereGeometry(r, 24, 16), eyeMat); m.position.set(x, y, z); root.add(m); return m; };
  eye(0.17, -0.15, 0.48, -1.0); eye(0.17, 0.15, 0.48, -1.0);       // the two big front eyes
  eye(0.085, -0.38, 0.5, -0.92); eye(0.085, 0.38, 0.5, -0.92);
  eye(0.07, -0.42, 0.72, -0.55); eye(0.07, 0.42, 0.72, -0.55);
  // pedipalps: two short pale feelers in front of the face
  const palpMat = fur(null, { color: new THREE.Color(P.cream) });
  const palps = [-1, 1].map(s => { const m = new THREE.Mesh(new THREE.CapsuleGeometry(0.07, 0.28, 6, 12), palpMat);
    m.position.set(s * 0.17, 0.3, -1.16); m.rotation.set(Math.PI / 2 - 0.4, 0, s * 0.25); root.add(m); return m; });

  // ---- legs: hip on the cephalothorax rim, femur + tibia by two-bone IK, a short tarsus to the foot
  const legMat = fur(legTex, { roughness: 0.7 });
  const seg = (r0, r1) => { const g = new THREE.CylinderGeometry(r1, r0, 1, 10, 1); g.translate(0, 0.5, 0); return new THREE.Mesh(g, legMat); };
  const UP = new THREE.Vector3(0, 1, 0);
  const legs = [];
  // per pair: hip angle around the body (radians from forward), rest reach, segment lengths, phase group
  const pairs = [
    { a: 0.5, reach: 1.3, L: [0.78, 0.72], r: 0.11 },      // front legs: stout, held forward (jumping spiders)
    { a: 1.2, reach: 1.2, L: [0.66, 0.64], r: 0.085 },
    { a: 1.9, reach: 1.2, L: [0.66, 0.64], r: 0.08 },
    { a: 2.5, reach: 1.4, L: [0.78, 0.74], r: 0.08 },
  ];
  pairs.forEach((pr, i) => {
    for (const s of [-1, 1]) {
      const hip = new THREE.Vector3(Math.sin(pr.a) * 0.5 * s, 0.38, -0.35 - Math.cos(pr.a) * 0.55);
      const dir = new THREE.Vector3(Math.sin(pr.a) * s, 0, -Math.cos(pr.a));
      const rest = hip.clone().addScaledVector(dir, pr.reach).setY(0);
      const femur = seg(pr.r, pr.r * 0.82), tibia = seg(pr.r * 0.8, pr.r * 0.55), tarsus = seg(pr.r * 0.5, pr.r * 0.25);
      femur.material = tibia.material = tarsus.material = legMat;
      root.add(femur, tibia, tarsus);
      legs.push({ hip, dir, rest, L: pr.L, side: s, femur, tibia, tarsus,
        phase: ((i + (s > 0 ? 1 : 0)) % 2) * 0.5 });          // alternating tetrapod: L1 R2 L3 R4 together
    }
  });
  const place = (mesh, a, b) => {           // stretch a unit segment from a to b
    const d = b.clone().sub(a), len = d.length();
    mesh.position.copy(a); mesh.scale.set(1, len, 1);
    mesh.quaternion.setFromUnitVectors(UP, d.normalize());
  };
  const tmp = new THREE.Vector3();
  function solveLeg(l, foot) {
    // two-bone IK in the plane that holds hip, foot and "up": the knee rises above the line
    const hip = l.hip, toFoot = foot.clone().sub(hip);
    const ankle = foot.clone().addScaledVector(toFoot.clone().setY(0).normalize(), -0.22).setY(foot.y + 0.16);
    const toAnkle = ankle.clone().sub(hip), d = Math.min(toAnkle.length(), l.L[0] + l.L[1] - 1e-3);
    const a = l.L[0], b = l.L[1];
    const cosA = (a * a + d * d - b * b) / (2 * a * d), angA = Math.acos(Math.max(-1, Math.min(1, cosA)));
    const fwd = toAnkle.clone().normalize();
    const side = new THREE.Vector3().crossVectors(fwd, UP).normalize();
    const bendUp = new THREE.Vector3().crossVectors(side, fwd).normalize();
    const knee = hip.clone().addScaledVector(fwd, Math.cos(angA) * a).addScaledVector(bendUp, Math.sin(angA) * a);
    place(l.femur, hip, knee); place(l.tibia, knee, ankle); place(l.tarsus, ankle, foot);
  }

  let breath = 0;
  function render({ phase = 0, speed = 0, asleep = false, crouch = 0 } = {}) {
    // phase advances with distance walked; speed (0..1) sets stride; asleep tucks the legs in
    breath += 0.016;
    const stride = 0.34 * Math.min(1, speed), lift = 0.26 * Math.min(1, speed);
    const bodyY = asleep ? -0.12 : -crouch * 0.18 + Math.sin(phase * Math.PI * 4) * 0.025 * speed;
    root.position.y = bodyY;
    for (const l of legs) {
      const t = (phase + l.phase) % 1;                 // 0..0.5 stance (foot slides back), 0.5..1 swing (lifts forward)
      const foot = l.rest.clone();
      if (asleep) foot.lerp(l.hip.clone().setY(0), 0.42);
      else if (t < 0.5) foot.z += -stride / 2 + stride * (t * 2);                 // stance: planted, slides front -> back
      else { const u = (t - 0.5) * 2; foot.z += stride / 2 - stride * u; foot.y = Math.sin(u * Math.PI) * lift; }   // swing
      foot.y -= bodyY;
      solveLeg(l, foot);
    }
    palps.forEach((m, i) => { m.rotation.x = Math.PI / 2 - 0.4 + Math.sin(breath * 3 + i) * 0.12 * (asleep ? 0.2 : 1); });
    abd.scale.y = 0.5 + Math.sin(breath * 1.4) * 0.008;
    renderer.render(scene, cam);
    return canvas;
  }
  let gone = false;
  function dispose() {                    // free the GPU side and the context itself: a page that toggles modes
    if (gone) return; gone = true;        // would otherwise run into the browser's cap on live WebGL contexts
    scene.traverse(o => {
      if (!o.isMesh) return;
      o.geometry.dispose();
      for (const m of [].concat(o.material)) { for (const v of Object.values(m)) if (v && v.isTexture) v.dispose(); m.dispose(); }
    });
    if (scene.environment) scene.environment.dispose();
    renderer.dispose(); renderer.forceContextLoss();
  }
  return { canvas, render: (o) => (gone ? canvas : render(o)), dispose };
}
