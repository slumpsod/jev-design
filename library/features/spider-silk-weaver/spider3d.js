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

  const P = { fur: "#5b3418", cream: "#d9b184", dark: "#150b05", band: "#170c06", ...palette };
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
  cam.position.set(0, 8.9, 1.3); cam.lookAt(0, 0, 0.15);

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
  // dark velvet with pale blotches in mirrored pairs, the marking every top-down spider portrait shows
  const blot = (g, w, pts) => { for (const [x, y, rx, ry, rot] of pts) for (const m of [1, -1]) { g.beginPath(); g.ellipse(w / 2 + m * x * w, y * w, rx * w, ry * w, m * rot, 0, 7); g.fill(); } };
  const abdomenTex = paint(512, 512, (g, w, h) => {
    const rg = g.createRadialGradient(w / 2, h * .45, 20, w / 2, h / 2, w * .5);
    rg.addColorStop(0, "#4a2710"); rg.addColorStop(.7, "#2a1508"); rg.addColorStop(1, "#8a5a30");
    g.fillStyle = rg; g.fillRect(0, 0, w, h);
    g.filter = "blur(3px)"; g.fillStyle = "#dcb58a";
blot(g, w, [[0, .1, .1, .035, 0], [.19, .17, .1, .045, .75], [.0, .24, .035, .05, 0], [.13, .31, .12, .032, -.5], [.31, .34, .09, .04, 1.0], [.0, .41, .04, .035, 0], [.14, .48, .13, .03, -.55], [.34, .53, .08, .035, 1.2], [.0, .58, .035, .035, 0], [.13, .64, .11, .028, -.6], [.28, .69, .08, .035, .9], [.0, .74, .03, .03, 0], [.1, .79, .085, .025, -.6], [.2, .85, .06, .03, .6], [.0, .92, .05, .025, 0]]);
    g.fillStyle = "#8f5a2a"; blot(g, w, [[.25, .25, .05, .02, .4], [.26, .43, .05, .02, .4], [.25, .6, .05, .02, .4]]); g.filter = "none";
    fuzz(g, w, h, 5200, [P.dark, "#7d4f2a", P.cream, "#2b1508"]);
  });
  const headTex = paint(512, 512, (g, w, h) => {
    g.fillStyle = "#6e3d18"; g.fillRect(0, 0, w, h);
    g.filter = "blur(4px)"; g.fillStyle = "#2a1307"; blot(g, w, [[.1, .62, .06, .22, .25], [.27, .5, .05, .2, -.2], [.2, .86, .1, .08, 0]]);
    g.fillStyle = "#e0b88c"; blot(g, w, [[0, .5, .045, .3, 0], [.2, .34, .07, .12, .4], [.38, .5, .05, .16, 0], [.0, .86, .09, .05, 0], [.16, .16, .14, .06, .2]]); g.filter = "none";
    fuzz(g, w, h, 4600, ["#2b1508", "#a86f3c", "#e5c49c", "#120703"]);
  });
  const legTex = paint(64, 256, (g, w, h) => {          // hard dark and pale rings, then hair
    g.fillStyle = "#d3a878"; g.fillRect(0, 0, w, h); g.filter = "blur(4px)"; g.fillStyle = "#1c0e06"; g.fillRect(-9, -6, w + 18, h * .2); g.fillRect(-9, h * .4, w + 18, h * .24); g.fillRect(-9, h * .86, w + 18, h * .2); g.fillStyle = "#8a5526"; g.fillRect(-9, h * .3, w + 18, h * .1); g.filter = "none";
    for (let i = 0; i < 900; i++) { g.strokeStyle = i % 3 ? P.dark : "#f0d8b4"; g.globalAlpha = .3; const x = Math.random() * w, y = Math.random() * h;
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
  ceph.scale.set(0.5, 0.42, 0.62); ceph.position.set(0, 0.42, -0.42); root.add(ceph);
  const abd = new THREE.Mesh(planar(new THREE.SphereGeometry(1, 48, 32)), fur(abdomenTex));
  abd.scale.set(0.74, 0.56, 0.88); abd.position.set(0, 0.46, 0.8); abd.rotation.x = 0.12; root.add(abd);

  // a coat: thousands of fine instanced hairs standing on a surface, tinted by where they grow
  const hairGeo = new THREE.ConeGeometry(1, 1, 3, 1, true); hairGeo.translate(0, .5, 0);
  const hairMat = new THREE.MeshStandardMaterial({ roughness: .75, envMapIntensity: .6 });
  function coat(geo, n, len, tint, k = 1, only = () => true) {
    const pos = geo.attributes.position, nor = geo.attributes.normal, ix = geo.index.array, im = new THREE.InstancedMesh(hairGeo, hairMat, n), o = new THREE.Object3D(), p = new THREE.Vector3(), q = new THREE.Vector3(), c = new THREE.Color(), up = new THREE.Vector3(0, 1, 0);
    for (let i = 0; i < n;) {
      const f = Math.floor(Math.random() * ix.length / 3) * 3; let u = Math.random(), v = Math.random(); if (u + v > 1) { u = 1 - u; v = 1 - v; } p.set(0, 0, 0); q.set(0, 0, 0);
      for (const [j, w] of [[0, 1 - u - v], [1, u], [2, v]]) { p.addScaledVector(new THREE.Vector3().fromBufferAttribute(pos, ix[f + j]), w); q.addScaledVector(new THREE.Vector3().fromBufferAttribute(nor, ix[f + j]), w); }
      if (Math.abs(q.y) > .98 && geo.type === "CylinderGeometry") continue; if (!only(p)) continue;
      q.normalize().add(new THREE.Vector3((Math.random() - .5) * .9, (Math.random() - .5) * .9 + .25, (Math.random() - .5) * .9)).normalize();
      o.position.copy(p); o.quaternion.setFromUnitVectors(up, q); const L = len * k * (.5 + Math.random()); o.scale.set(.0075, L, .0075); o.updateMatrix(); im.setMatrixAt(i, o.matrix); c.set(tint(p)).multiplyScalar(.75 + Math.random() * .5); im.setColorAt(i, c); i++;
    }
    im.frustumCulled = false; return im;
  }
  const pick = (tex) => { const c = tex.image, g = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; return (p) => { const x = Math.min(c.width - 1, Math.max(0, (p.x * .5 + .5) * c.width | 0)), y = Math.min(c.height - 1, Math.max(0, (p.z * .5 + .5) * c.height | 0)), i = (y * c.width + x) * 4; return `rgb(${g[i]},${g[i + 1]},${g[i + 2]})`; }; };
  ceph.add(coat(ceph.geometry, 2600, .08, pick(headTex), 1, (p) => p.y > -.2 && !(p.z < -.45 && p.y > .2 && Math.abs(p.x) < .75)));
  abd.add(coat(abd.geometry, 5200, .075, pick(abdomenTex), 1, (p) => p.y > -.3));

  const eyeMat = new THREE.MeshPhysicalMaterial({ color: 0x050505, roughness: 0.08, clearcoat: 1, clearcoatRoughness: 0.03, metalness: 0.1 });
  const eye = (r, x, y, z) => { const m = new THREE.Mesh(new THREE.SphereGeometry(r, 24, 16), eyeMat); m.position.set(x, y, z); root.add(m); return m; };
  eye(0.175, -0.17, 0.66, -0.86); eye(0.175, 0.17, 0.66, -0.86);       // the two big front eyes
  eye(0.085, -0.4, 0.62, -0.76); eye(0.085, 0.4, 0.62, -0.76);
  eye(0.06, -0.4, 0.74, -0.45); eye(0.06, 0.4, 0.74, -0.45);
  // pedipalps: two short pale feelers in front of the face
  const palpMat = fur(null, { color: new THREE.Color(P.cream) });
  const palps = [-1, 1].map(s => { const m = new THREE.Mesh(new THREE.CapsuleGeometry(0.15, 0.26, 8, 16), palpMat);
    m.position.set(s * 0.24, 0.3, -1.2); m.rotation.set(Math.PI / 2 - 0.4, 0, s * 0.25); root.add(m); return m; });

  // ---- legs: hip on the cephalothorax rim, femur + tibia by two-bone IK, a short tarsus to the foot
  const legMat = fur(legTex, { roughness: 0.7 });
  const seg = (r0, r1) => { const g = new THREE.CylinderGeometry(r1, r0, 1, 18, 1); g.translate(0, 0.5, 0); const m = new THREE.Mesh(g, legMat); m.add(coat(g, 320, 0.062, (p) => (p.y < .18 || (p.y > .38 && p.y < .62) || p.y > .84) ? "#1c0e06" : "#c99c6a", r0 < 0.09 ? .5 : 1)); return m; };
  const UP = new THREE.Vector3(0, 1, 0);
  const legs = [];
  // per pair: hip angle around the body (radians from forward), rest reach, segment lengths, phase group
  const pairs = [
    { a: 0.62, reach: 1.42, L: [0.88, 0.8], r: 0.135 },      // front legs: stout, held forward
    { a: 1.25, reach: 1.42, L: [0.82, 0.78], r: 0.115 },
    { a: 1.85, reach: 1.42, L: [0.82, 0.78], r: 0.11 },
    { a: 2.42, reach: 1.62, L: [0.94, 0.86], r: 0.112 },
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
    abd.scale.y = 0.56 + Math.sin(breath * 1.4) * 0.008;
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
  palps.forEach(m => m.add(coat(m.geometry, 300, .1, () => "#e6cba6")));
  return { canvas, render: (o) => (gone ? canvas : render(o)), dispose };
}
