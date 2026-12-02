// library/features/ice-transmission-material/feature.js
// The objects on the tour are the material story: an entrance object assembled from chunky rounded blocks laid in
// staggered courses that close over a lit interior (light leaks out of the seams and through an arched entrance),
// corridor shells in transmissive ice with a soft unreadable shape inside them, and a closing object in stone on
// the same block family - so the page ends on a material change rather than on a summary. The blocks are one
// InstancedMesh per family; the seam glow, the pointer glow, the piece highlight and the scroll displacement are
// injected into the material with onBeforeCompile, so one patch carries all three families and both skins.
//
// Adapted from three.js examples/webgl_materials_physical_transmission.html (MIT, (c) three.js authors) for the
// transmissive physical skin and the transmission render-pass resolution scale, from examples/webgl_shadowmap
//_performance.html (MIT) for the single InstancedMesh + per-instance attribute pattern, from examples/webgl_geometries
//.html (MIT) for RoundedBoxGeometry as the block primitive, and from examples/webgl_fog.html (MIT) for FogExp2
// grounding objects into a flat coloured field. Written from the study notes in library/sources/sites/igloo.yaml
// (study only: none of its models, textures, code or copy are used).
import { CDN } from "../../demo-kit/kit.js";

export const defaults = {
  // ---- the assembled entrance object (a dome of blocks, staggered courses, closed top, arched entrance)
  "block-count": 96,                 // total blocks the dome is allowed to spend
  "block-courses": 8,                // course (ring) count: the staggered horizontal layers
  "block-course-stagger": 0.5,       // half-a-block twist between courses, in block widths
  "block-jitter": 0.05, "block-roundness": 0.3,
  "dome-radius": 3.05, "block-height": 0.66, "block-gap": 0.02, "block-lap": 0.06,
  "dome-sweep": 1.45,          // radians the cap courses climb: 1.57 would be a full hemisphere
  "dome-wall": 0.38,           // fraction of courses laid as straight wall before the cap begins
  "block-skin": "matte",             // | transmissive - matte is a lit standard skin, the studied dome
  "block-colour": "#6E7480", "block-roughness": 0.92, "block-metalness": 0.03,
  "block-bump-strength": 0.55,       // 0 = no noise bump, 1 = the noise map at full
  "entrance-arch": "right",          // | none | left | front - the opening the light leaks through
  "arch-width": 1.05, "arch-height": 1.5, "arch-depth": 1.7,
  "interior-light-colour": "#FFFFFF", "interior-light-intensity": 3.4, "interior-light-radius": 4.5,
  "interior-core": true, "core-scale": 0.1, "core-intensity": 0.55,   // the leak source: small, or it starbursts
  "interior-shell": true, "interior-shell-strength": 0.85, // an emissive skin inside: seen only through the joints
  "light-pool": true, "light-pool-scale": 2.2, "light-pool-opacity": 0.34,  // the snow the interior lights up
  // ---- seams, shared by every family (thin emissive gaps, kept just above the bloom threshold)
  "seam-emissive-colour": "#FFFFFF", "seam-width": 0.11, "seam-strength": 1.1, // band in unit-block fractions
  // ---- corridor shells (transmissive ice) and the closing stone family
  transmission: 0.72, roughness: 0.38, thickness: 1.5, "index-of-refraction": 1.35,
  "attenuation-colour": "#BFCADB", "attenuation-distance": 3.2,
  "shell-facet-detail": 1, "shell-stretch": 1.25,
  environment: "procedural-cold",    // | kit-hdri:<id> run through PMREM by the page
  "environment-intensity": 0.85,
  "transmission-pass-resolution": 2, // >1 lowers renderer.transmissionResolutionScale
  "patched-transmission-pass": true,
  "inner-mesh": true, "inner-mesh-scale": 0.62, "inner-mesh-softness": 0.9,
  "inner-mesh-colour": "#7F8896",   // one step under the ice, so the inclusion reads as a shape
  "inner-photo": false,             // the page may hand the inner mesh a photo map via innerMaterials
  "stone-colour": "#878D97", "stone-roughness": 0.9,
  "material-variant-per-exhibit": ["matte", "ice", "stone"],
  // ---- the ground the objects stand on and the ranges behind them
  "ground-plane": true,
  "terrain": "rocky-ranges",         // | none | dune-field
  "terrain-size": 320, "terrain-segments": 160,
  "terrain-rock-size": 4.6,   // wavelength of the foreground rock field, in noise units
  "terrain-relief": 0.85,            // amplitude of the near, rocky relief in world units
  "terrain-noise-scale": 0.11, "terrain-foreground-extra": 1.15,  // extra relief toward the camera
  "terrain-colour": "#A7ACB6",
  "terrain-flat-shading": "faceted",   // | smooth - faceted reads as packed snow ridges
  "mountain-ranges": 4, "mountain-height": 15, "mountain-distance": 26, "mountain-spread": 1.5,
  "mountain-step": 1.55, "mountain-base": -7, "mountain-rise": 1.45,
  "mountain-fog-blend": 0.5,      // how far the far ranges melt into the field colour
  "mountain-tone-near": "#6E7581", "mountain-tone-far": "#8F96A1",   // they dissolve into the fog, not into white
  "fog-colour": "#A0A5B1", "fog-density": 0.019,
  "fog-mode": "exp2",           // | linear - linear keeps the subject crisp and hazes only the distance
  "fog-near": 16, "fog-far": 120,  // world units, linear mode only
  // ---- light on the scene
  "key-light-intensity": 1.7, "sky-intensity": 1.15, "fill-light-intensity": 0.5,
  "key-light-colour": "#FFFFFF", "sky-colour": "#E9EDF3", "ground-bounce": 0x8B929E,
  "cast-shadows": false,
  "cheap-skin-on-weak-devices": true,
  "scratch-map": true,
  "piece-displacement": true,
  "displacement-1": 0.22, "displacement-2": 0.1, "displacement-bounce": 0.04,
  // seam (not a design knob): THREE + the scene to build into; `exhibits` authored list of objects
  THREE: null, world: null,
  exhibits: null,                    // [{kind:"assembled-blocks"|"faceted-shell"|"ring-and-emblem", at, scale, spin}]
};

const R = (n) => { let s = n * 9301 + 49297; return () => ((s = (s * 9301 + 49297) % 233280) / 233280); };

// a cheap, deterministic value-noise field: hash a 2D lattice, smooth-interpolate between the corners
function hash2(x, y) {
  let n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return n - Math.floor(n);
}
function noise2(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash2(xi, yi), b = hash2(xi + 1, yi), c = hash2(xi, yi + 1), d = hash2(xi + 1, yi + 1);
  return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
}
function fbm(x, y, oct = 3) {
  let s = 0, f = 1;
  for (let i = 0; i < oct; i++) { s += noise2(x * f, y * f) * (1 / (i + 1.4)); f *= 2.1; }
  return s / 1.85;
}

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const host = (root && root.nodeType === 1) ? root : document.body;
  let THREE = k.THREE || null;
  if (!THREE) { try { THREE = await import("three"); } catch { try { THREE = await import(CDN.three); } catch {} } }
  if (!THREE) return { unsupported: true, update() {}, destroy() {} };

  const scene = (k.world && k.world.scene) || null;
  const group = new THREE.Group();
  group.name = "ice-transmission-material";
  if (scene) scene.add(group);
  const weak = k["cheap-skin-on-weak-devices"] && /Mobile|Android|iPad/i.test(navigator.userAgent);

  // ---------------------------------------------------------------- light rig + fog + environment
  const fog = new THREE.Color(k["fog-colour"]);
  if (scene) {
    scene.fog = k["fog-mode"] === "linear"
      ? new THREE.Fog(fog.getHex(), k["fog-near"], k["fog-far"])
      : new THREE.FogExp2(fog.getHex(), k["fog-density"]);
  }
  const hemi = new THREE.HemisphereLight(new THREE.Color(k["sky-colour"]),
    new THREE.Color(k["ground-bounce"]), k["sky-intensity"]);
  const key = new THREE.DirectionalLight(new THREE.Color(k["key-light-colour"]), k["key-light-intensity"]);
  key.position.set(6, 9, 7);
  const fill = new THREE.DirectionalLight(0xd4dcea, k["fill-light-intensity"]);
  fill.position.set(-7, 3.4, -5);
  group.add(hemi, key, fill);

  let envMap = null;
  async function buildEnv(renderer) {                       // one cold gradient baked to an env map, PMREM'd
    const cv = document.createElement("canvas");
    cv.width = 64; cv.height = 32;
    const c = cv.getContext("2d");
    const g = c.createLinearGradient(0, 0, 0, 32);
    g.addColorStop(0, "#eef1f5"); g.addColorStop(0.5, "#b7bdca"); g.addColorStop(1, "#7f8794");
    c.fillStyle = g; c.fillRect(0, 0, 64, 32);
    const tex = new THREE.CanvasTexture(cv);
    tex.mapping = THREE.EquirectangularReflectionMapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    try {
      const pm = new THREE.PMREMGenerator(renderer);
      envMap = pm.fromEquirectangular(tex).texture;
      pm.dispose(); tex.dispose();
    } catch { envMap = tex; }
    if (scene) scene.environment = envMap;
    return envMap;
  }

  // ---------------------------------------------------------------- terrain: rocky ground + soft ranges
  const terrain = [];
  function buildGround() {
    if (!k["ground-plane"]) return null;
    const seg = Math.max(24, Math.round(k["terrain-segments"]));
    const size = Math.max(60, k["terrain-size"]);
    const geo = new THREE.PlaneGeometry(size, size, seg, seg).rotateX(-Math.PI / 2);
    const p = geo.attributes.position;
    const sc = k["terrain-noise-scale"];
    const relief = k["terrain-relief"];
    const rocky = k.terrain === "rocky-ranges";
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i);
      const r = Math.hypot(x, z);
      let h = fbm(x * sc, z * sc, rocky ? 4 : 2) - 0.5;
      if (rocky) {                                   // a rocky foreground band, then slow swells
        // the rocky band belongs in front of the lens: strongest a few units past the object, gone behind it
        const band = Math.min(1, Math.max(0, (24 - z) / 12)) * Math.min(1, Math.max(0, (z + 4) / 8));
        h += (noise2(x * sc * k["terrain-rock-size"] + 9, z * sc * k["terrain-rock-size"]) - 0.5)
          * 1.7 * band * k["terrain-foreground-extra"];
        h += (noise2(x * sc * 11 + 3, z * sc * 11) - 0.5) * 0.55 * band;
        h += (noise2(x * sc * 26 + 21, z * sc * 26) - 0.5) * 0.2 * band;
      }
      h *= relief;
      h -= Math.max(0, 6.2 - r) * 0.34;              // the bench the objects stand on is flattened
      p.setY(i, h);
    }
    p.needsUpdate = true;
    geo.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(k["terrain-colour"]), roughness: 0.98, metalness: 0,
      flatShading: k["terrain-flat-shading"] === "faceted",
    });
    if (k["scratch-map"]) { mat.roughnessMap = scratchTexture(); }
    const m = new THREE.Mesh(geo, mat);
    m.position.y = -0.06;
    return m;
  }
  function mountainRibbon(index) {
    // a vertical strip whose top edge is a noise ridge: unlit, fogged, so far ranges dissolve into the field
    const band = index + 1;
    const dist = k["mountain-distance"] * (1 + index * k["mountain-step"]);
    const width = dist * 8.5;
    const steps = 72;
    const pos = [], idx = [];
    const top = [];
    for (let i = 0; i <= steps; i++) {
      const x = (i / steps - 0.5) * width;
      const u = (i / steps) * k["mountain-spread"] * 8 + index * 5.7;
      let h = fbm(u, 0.5 + index * 3.1, 2) * k["mountain-height"] * (1 + index * 0.3);
      h += Math.max(0, noise2(u * 1.9, 1.7 + index) - 0.5) * k["mountain-rise"] * 4.5;
      h = Math.max(1.2, h) + index * 2.2;
      top.push(h);
    }
    for (let i = 0; i <= steps; i++) {
      const x = (i / steps - 0.5) * width;
      pos.push(x, k["mountain-base"], 0, x, top[i], 0);
    }
    for (let i = 0; i < steps; i++) {
      const a = i * 2, b = a + 1, cc = a + 2, d = a + 3;
      idx.push(a, b, cc, b, d, cc);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx);
    const t = Math.min(1, index / Math.max(1, k["mountain-ranges"] - 1));
    // The ranges are painted, not lit: their own tone carries the fade, so they keep their contrast
    // against the flat field instead of being dissolved by the scene fog.
    const col = new THREE.Color(k["mountain-tone-near"]).lerp(new THREE.Color(k["mountain-tone-far"]), t)
      .lerp(new THREE.Color(k["fog-colour"]), k["mountain-fog-blend"] * t);
    const mat = new THREE.MeshBasicMaterial({ color: col, fog: false, side: THREE.DoubleSide });
    const m = new THREE.Mesh(geo, mat);
    m.position.set(0, 0, -dist);
    return m;
  }
  if (k.terrain !== "none") {
    const gnd = buildGround();
    if (gnd) { group.add(gnd); terrain.push(gnd); }
    if (k.terrain === "rocky-ranges") {
      for (let i = 0; i < Math.max(1, Math.round(k["mountain-ranges"])); i++) {
        const back = mountainRibbon(i);
        group.add(back); terrain.push(back);
      }
    }
  }

  // ---------------------------------------------------------------- the shared material patch
  const uniforms = {
    uSeam: { value: new THREE.Color(k["seam-emissive-colour"]) },
    uSeamWidth: { value: k["seam-width"] }, uSeamStrength: { value: k["seam-strength"] },
    uScroll: { value: 0 },
    uDisp1: { value: 0 }, uDisp2: { value: 0 }, uBounce: { value: 0 },
    uMouse: { value: new THREE.Vector3(0, -99, 0) },
    uGlowRadius: { value: 5 }, uGlowStrength: { value: 0 },
    uGlowColour: { value: new THREE.Color(0x9fc0ff) },
    uHighlight: { value: -1 }, uHighlightColour: { value: new THREE.Color(0xffffff) },
    uFade: { value: 1 },
  };

  // one unit block: RoundedBoxGeometry so every course reads as a chunky stone with soft corners
  let unitGeo = null;
  async function blockGeometry() {
    if (unitGeo) return unitGeo;
    let RB = null;
    try { RB = (await import("three/addons/geometries/RoundedBoxGeometry.js")).RoundedBoxGeometry; }
    catch { try { RB = (await import(CDN.threeAddons("geometries/RoundedBoxGeometry.js"))).RoundedBoxGeometry; } catch {} }
    if (RB) unitGeo = new RB(1, 1, 1, Math.max(0.02, Math.min(0.48, k["block-roundness"] * 0.5)), 4);
    else {                                                  // no addons: bevel a BoxGeometry's corners by hand
      unitGeo = new THREE.BoxGeometry(1, 1, 1, 3, 3, 3);
      const p = unitGeo.attributes.position;
      const rr = Math.max(0.02, Math.min(0.48, k["block-roundness"] * 0.5));
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
        const c = new THREE.Vector3(Math.max(-0.5 + rr, Math.min(0.5 - rr, x)),
          Math.max(-0.5 + rr, Math.min(0.5 - rr, y)), Math.max(-0.5 + rr, Math.min(0.5 - rr, z)));
        const v = new THREE.Vector3(x, y, z);
        if (v.lengthSq() > c.lengthSq()) { const d = v.clone().sub(c); if (d.length() > rr) p.setXYZ(i, ...c.clone().add(d.setLength(rr)).toArray()); }
      }
      unitGeo.computeVertexNormals();
    }
    return unitGeo;
  }

  function scratchTexture() {                        // pits and scratches: roughness break-up for stone and ice
    const cv = document.createElement("canvas"); cv.width = cv.height = 256;
    const c = cv.getContext("2d");
    c.fillStyle = "#d8d8d8"; c.fillRect(0, 0, 256, 256);
    const rnd = R(7);
    for (let i = 0; i < 1500; i++) {
      const x = rnd() * 256, y = rnd() * 256, r = rnd() * 6 + 0.4;
      c.globalAlpha = 0.16;
      c.fillStyle = rnd() > 0.5 ? "#7d7d7d" : "#ffffff";
      c.beginPath(); c.arc(x, y, r, 0, 6.283); c.fill();
    }
    for (let i = 0; i < 70; i++) {
      c.strokeStyle = "#bcbcbc"; c.lineWidth = 0.7; c.globalAlpha = 0.35;
      const x = rnd() * 256, y = rnd() * 256;
      c.beginPath(); c.moveTo(x, y); c.lineTo(x + (rnd() - 0.5) * 90, y + (rnd() - 0.5) * 90); c.stroke();
    }
    const t = new THREE.CanvasTexture(cv);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.NoColorSpace;
    return t;
  }

  function noiseNormal() {                         // height field hashed to a tiling normal map: the rock grain
    const size = 256, freq = 0.115;
    const H = new Float32Array(size * size);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++)
      H[y * size + x] = fbm(x * freq, y * freq, 4) + (noise2(x * freq * 7, y * freq * 7) - 0.5) * 0.35;
    const at = (x, y) => H[((y + size) % size) * size + ((x + size) % size)];
    const cv = document.createElement("canvas"); cv.width = cv.height = size;
    const c = cv.getContext("2d");
    const img = c.createImageData(size, size);
    const st = 2.4;
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const dx = (at(x + 1, y) - at(x - 1, y)) * st, dy = (at(x, y + 1) - at(x, y - 1)) * st;
      const n = new THREE.Vector3(-dx, -dy, 1).normalize();
      const i = (y * size + x) * 4;
      img.data[i] = (n.x * 0.5 + 0.5) * 255; img.data[i + 1] = (n.y * 0.5 + 0.5) * 255;
      img.data[i + 2] = (n.z * 0.5 + 0.5) * 255; img.data[i + 3] = 255;
    }
    c.putImageData(img, 0, 0);
    const t = new THREE.CanvasTexture(cv);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.NoColorSpace;
    return t;
  }

  const scratch = k["scratch-map"] ? scratchTexture() : null;
  const grain = noiseNormal();

  // every family shares one patch: seams, pointer glow, nearest-piece highlight, scroll displacement, fade
  function patch(shaderMat, opts = {}) {
    shaderMat.onBeforeCompile = (shader) => {
      shader.uniforms.uSeam = uniforms.uSeam;
      shader.uniforms.uSeamWidth = uniforms.uSeamWidth;
      shader.uniforms.uSeamStrength = uniforms.uSeamStrength;
      shader.uniforms.uScroll = uniforms.uScroll;
      shader.uniforms.uDisp1 = uniforms.uDisp1;
      shader.uniforms.uDisp2 = uniforms.uDisp2;
      shader.uniforms.uBounce = uniforms.uBounce;
      shader.uniforms.uMouse = uniforms.uMouse;
      shader.uniforms.uGlowRadius = uniforms.uGlowRadius;
      shader.uniforms.uGlowStrength = uniforms.uGlowStrength;
      shader.uniforms.uGlowColour = uniforms.uGlowColour;
      shader.uniforms.uHighlight = uniforms.uHighlight;
      shader.uniforms.uHighlightColour = uniforms.uHighlightColour;
      shader.uniforms.uFade = uniforms.uFade;
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", `#include <common>
          attribute float aPieceId;
          uniform float uScroll; uniform float uDisp1; uniform float uDisp2; uniform float uBounce;
          varying vec3 vBlockPos; varying vec3 vPieceN; varying float vPieceId; varying vec3 vWorldPos;`)
        .replace("#include <begin_vertex>", `#include <begin_vertex>
          vBlockPos = position;
          #ifdef USE_INSTANCING
            vec3 centre = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
            vPieceN = normalize(centre + vec3(0.0001, 0.0001, 0.0001));
            vPieceId = aPieceId;
            float spread = sin(uScroll * 3.14159 + aPieceId * 0.37) * uDisp1
                         + sin(uScroll * 9.42 + aPieceId * 1.9) * uDisp2
                         + uBounce * sin(aPieceId * 2.3);
            transformed += vPieceN * spread;
          #else
            vPieceN = normalize(normal + vec3(0.0001));
            vPieceId = 0.0;
          #endif`)
        .replace("#include <worldpos_vertex>", `#include <worldpos_vertex>
          vWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`);
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", `#include <common>
          uniform vec3 uSeam; uniform float uSeamWidth; uniform float uSeamStrength;
          uniform float uFade; uniform vec3 uMouse; uniform float uGlowRadius; uniform float uGlowStrength;
          uniform vec3 uGlowColour; uniform float uHighlight; uniform vec3 uHighlightColour;
          varying vec3 vBlockPos; varying vec3 vPieceN; varying float vPieceId; varying vec3 vWorldPos;`)
        .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
          {
            // the joints are the block sides and the course lines; the outward face stays dark, so a
            // stone reads as a lit block with a bright rim where its neighbours meet it.
            vec3 dEdge = 1.0 - clamp(abs(vBlockPos) * 2.0, 0.0, 1.0);   // 1 inside the block, 0 at its skin
            float edge = min(dEdge.y, dEdge.z);                          // the joint axes only
            float band = clamp(uSeamWidth, 0.02, 0.4);
            float seam = 1.0 - smoothstep(band * 0.25, band, edge);
            totalEmissiveRadiance += uSeam * seam * uSeamStrength;
            float g = 1.0 - clamp(distance(uMouse, vWorldPos) / max(0.001, uGlowRadius), 0.0, 1.0);
            float heightFade = smoothstep(-0.5, 2.0, uMouse.y);
            totalEmissiveRadiance += uGlowColour * g * g * uGlowStrength * heightFade;
            if (uHighlight > -0.5 && abs(vPieceId - uHighlight) < 0.5)
              totalEmissiveRadiance += uHighlightColour * 0.22;
          }`)
        .replace("#include <dithering_fragment>", `#include <dithering_fragment>
          gl_FragColor.a *= uFade;`);
      shader.customProgramCacheKey = () => "jev-ice-patch";
    };
    return shaderMat;
  }

  // ---------------------------------------------------------------- object families
  const objects = [];
  const innerMats = {};                 // {exhibitId: material} - the page hands the soft shape its texture
  const pieces = [];                   // [{centroid:Vector3, normal:Vector3, exhibit}] - the callouts read these
  const materials = [];
  const lights = [];

  function matteSkin() {               // the studied dome: a lit, rough, mid-dark stone skin
    const m = new THREE.MeshStandardMaterial({
      color: new THREE.Color(k["block-colour"]),
      roughness: k["block-roughness"], metalness: k["block-metalness"],
      envMapIntensity: Math.max(0.15, k["environment-intensity"] * 0.55),
    });
    if (grain) { m.normalMap = grain; m.normalMap.repeat.set(2, 2); m.normalScale = new THREE.Vector2(k["block-bump-strength"], k["block-bump-strength"]); }
    if (scratch) { m.roughnessMap = scratch; m.roughnessMap.repeat.set(2, 2); }
    m.emissive = new THREE.Color(0x000000);
    return patch(m);
  }
  function iceSkin() {                 // corridor shells: transmissive, patched to one small transmission pass
    const cheap = weak || k.transmission < 0.05;
    const m = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(0xE6EAF0),
      transmission: cheap ? 0 : k.transmission, roughness: k.roughness, thickness: k.thickness,
      ior: k["index-of-refraction"], attenuationColor: new THREE.Color(k["attenuation-colour"]),
      attenuationDistance: k["attenuation-distance"], metalness: 0,
      envMapIntensity: k["environment-intensity"], transparent: true,
      opacity: cheap ? 0.72 : 1, side: THREE.FrontSide,
    });
    if (grain) { m.normalMap = grain; m.normalMap.repeat.set(3, 3); m.normalScale = new THREE.Vector2(0.22, 0.22); }
    return patch(m);
  }
  function stoneSkin() {               // the closing object on the same block family
    const m = new THREE.MeshStandardMaterial({
      color: new THREE.Color(k["stone-colour"]), roughness: k["stone-roughness"], metalness: 0.06,
      envMapIntensity: Math.max(0.15, k["environment-intensity"] * 0.5),
    });
    if (grain) { m.normalMap = grain; m.normalMap.repeat.set(2, 2); m.normalScale = new THREE.Vector2(0.7, 0.7); }
    if (scratch) { m.roughnessMap = scratch; m.roughnessMap.repeat.set(3, 3); }
    return patch(m);
  }

  const angDelta = (a, b) => { let d = (a - b) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };

  async function assembledBlocks(def) {
    const geo = await blockGeometry();
    const courses = Math.max(3, Math.round(k["block-courses"]));
    const Rd = Math.max(1.2, k["dome-radius"]);
    const bh = Math.max(0.25, k["block-height"]);
    // An igloo profile: a few vertical courses of wall, then the courses curve in over the dome.
    // (A pure hemisphere reads as a low mound at this scale; the studied dome is taller than it is wide-ish.)
    const sweep = Math.min(1.56, Math.max(0.5, k["dome-sweep"]));
    const wall = Math.min(0.85, Math.max(0, k["dome-wall"]));      // fraction of courses that are straight wall
    const curve = Math.max(0.15, 1 - wall);
    const prof = (c) => {
      const b = Math.max(0, (c / courses - wall) / curve);        // 0..1 along the curved cap
      return Math.max(Rd * 0.15, Rd * Math.cos(b * sweep));
    };
    const profY = (c) => bh * 0.5 + c * bh;
    const radii = []; let sum = 0;
    for (let c = 0; c < courses; c++) { radii[c] = prof(c); sum += radii[c]; }
    const unit = Math.max(1, k["block-count"]) / sum;      // blocks per course in proportion to circumference
    const counts = radii.map((r) => Math.max(4, Math.round(r * unit)));
    const archDir = k["entrance-arch"] === "right" ? 0
      : k["entrance-arch"] === "left" ? Math.PI
      : k["entrance-arch"] === "front" ? Math.PI * 0.5 : null;
    const archHalf = archDir === null ? 0
      : Math.min(0.7, (k["arch-width"] * 0.5) / Rd) + 0.05;
    const archCourses = archDir === null ? 0 : Math.max(2, Math.min(courses, Math.ceil(k["arch-height"] / bh)));

    const plan = [];
    for (let c = 0; c < courses; c++) {
      const seg = (Math.PI * 2) / counts[c];
      const twist = (c % 2 ? seg * k["block-course-stagger"] : 0) + c * 0.075;
      for (let j = 0; j < counts[c]; j++) {
        const ang = j * seg + twist;
        if (archHalf && c < archCourses && Math.abs(angDelta(ang, archDir)) < archHalf + seg * 0.35) continue;
        plan.push({ c, ang, r: radii[c], seg, y: profY(c) });
      }
    }
    const capR = radii[courses - 1];
    // the crown must not become a flat lid: the cap plugs the hole, it does not cap the building
    const capY = profY(courses - 1) + bh * 0.62;
    plan.push({ c: courses, ang: 0.35, r: 0, seg: 0, y: capY, cap: true });   // the cap stone closes it

    const mat = k["block-skin"] === "transmissive" ? iceSkin() : matteSkin();
    materials.push(mat);
    const instGeo = geo.clone();
    const mesh = new THREE.InstancedMesh(instGeo, mat, plan.length);
    const m4 = new THREE.Matrix4();
    const rnd = R(def.seed || 3);
    const ids = new Float32Array(plan.length);
    for (let i = 0; i < plan.length; i++) {
      const q = plan[i];
      const jr = (rnd() - 0.5) * k["block-jitter"], jy = (rnd() - 0.5) * k["block-jitter"] * 0.8;
      const r = q.cap ? 0 : q.r + jr;
      if (q.cap) {
        m4.makeRotationY(q.ang);
        m4.setPosition(0, q.y + jy, 0);
        m4.scale(new THREE.Vector3(Math.max(0.9, capR * 3.9), bh * 1.5, Math.max(0.9, capR * 3.9)));
        mesh.setMatrixAt(i, m4);
      } else {
        // courses are laid a hair wide and tall so the joints close: the light leaks through the *seams*
        // (the emissive band and the thin gap), not through holes you can see the sky through
        const w = q.r * q.seg * (1 + k["block-lap"]) * (0.99 + rnd() * 0.04);
        const h = bh * (0.99 + rnd() * 0.05) * (1 + k["block-lap"]);
        const d = Math.max(0.34, Math.min(1.05, q.r * 0.5)) * (0.92 + rnd() * 0.16);
        m4.makeRotationY(-q.ang);
        m4.setPosition(Math.cos(q.ang) * r, q.y + jy, Math.sin(q.ang) * r);
        m4.scale(new THREE.Vector3(d, h, w));            // local +X radial, +Z along the course
        mesh.setMatrixAt(i, m4);
      }
      ids[i] = i;
      const c2 = q.cap ? new THREE.Vector3(0, q.y + jy, 0)
        : new THREE.Vector3(Math.cos(q.ang) * r, q.y + jy, Math.sin(q.ang) * r);
      const outward = q.cap ? new THREE.Vector3(0, 1, 0)
        : new THREE.Vector3(Math.cos(q.ang), 0.35, Math.sin(q.ang)).normalize();
      pieces.push({ centroid: c2.clone(), normal: outward.clone(), exhibit: def.id });
    }
    mesh.count = plan.length;
    instGeo.setAttribute("aPieceId", new THREE.InstancedBufferAttribute(ids, 1));
    mesh.instanceMatrix.needsUpdate = true;
    mesh.name = "block-dome";
    const g = new THREE.Group();
    g.add(mesh);
    g.userData.piecesMesh = mesh;

    if (archHalf) {                               // the porch: jambs, an arched head, and a short tunnel
      const aw = k["arch-width"], ah = k["arch-height"], ad = k["arch-depth"];
      const dir = new THREE.Vector3(Math.cos(archDir), 0, Math.sin(archDir));
      const side = new THREE.Vector3(-dir.z, 0, dir.x);
      const jamb = (sgn) => {                     // a wall, not a post: the opening has depth
        const mm = new THREE.Mesh(geo, mat);
        mm.scale.set(ad, ah, 0.46);
        mm.position.copy(dir).multiplyScalar(Rd + ad * 0.42).addScaledVector(side, sgn * (aw * 0.5 + 0.18));
        mm.position.y = ah * 0.5;
        mm.rotation.y = -Math.atan2(dir.z, dir.x);
        return mm;
      };
      const head = new THREE.Mesh(new THREE.TorusGeometry(aw * 0.5 + 0.1, 0.2, 5, 14, Math.PI), mat);
      head.position.copy(dir).multiplyScalar(Rd + ad * 0.42);
      head.position.y = ah;
      head.rotation.y = -Math.atan2(dir.z, dir.x) + Math.PI / 2;
      const roof = new THREE.Mesh(geo, mat);
      roof.scale.set(ad, 0.34, aw + 0.7);
      roof.position.copy(dir).multiplyScalar(Rd + ad * 0.42);
      roof.position.y = ah + 0.18;
      roof.rotation.y = -Math.atan2(dir.z, dir.x);
      g.add(jamb(1), jamb(-1), head, roof);
      // the porch is stone too: it must not be lit from its own doorway, or it burns out to flat white
      const spill = new THREE.PointLight(new THREE.Color(k["interior-light-colour"]),
        k["interior-light-intensity"] * 0.12, k["interior-light-radius"] * 0.6, 2);
      spill.position.copy(dir).multiplyScalar(Rd + ad * 0.45);
      spill.position.y = ah * 0.5;
      g.add(spill); lights.push(spill);
    }

    if (k["interior-shell"]) {
      // an emissive skin just inside the block shell: you only ever see it through the joints, which is
      // what the studied page's seam glow is. Under 1.0 so it does not bloom into a starburst.
      const sk = new THREE.Mesh(
        new THREE.SphereGeometry(Math.max(0.4, Rd * 0.9), 20, 14, 0, Math.PI * 2, 0, Math.min(1.75, k["dome-sweep"] + 0.2)),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffffff).multiplyScalar(k["interior-shell-strength"]),
          side: THREE.BackSide, fog: false }));
      sk.position.y = bh * 0.25;
      sk.name = "interior-shell";
      g.add(sk); lights.push(sk);
    }

    const inner = new THREE.PointLight(new THREE.Color(k["interior-light-colour"]),
      k["interior-light-intensity"], k["interior-light-radius"], 2);
    inner.position.set(0, Rd * 0.45 * k["dome-squat"] + bh * 0.4, 0);
    g.add(inner); lights.push(inner);
    if (k["light-pool"]) {                       // the ground under the object is lit by what is inside it
      const cv = document.createElement("canvas"); cv.width = cv.height = 128;
      const cg = cv.getContext("2d");
      const rad = cg.createRadialGradient(64, 64, 4, 64, 64, 62);
      rad.addColorStop(0, "rgba(255,255,255,0.95)");
      rad.addColorStop(0.45, "rgba(255,255,255,0.35)");
      rad.addColorStop(1, "rgba(255,255,255,0)");
      cg.fillStyle = rad; cg.fillRect(0, 0, 128, 128);
      const pool = new THREE.Mesh(new THREE.CircleGeometry(1, 40).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cv), transparent: true,
          opacity: k["light-pool-opacity"], depthWrite: false }));
      pool.scale.setScalar(Rd * k["light-pool-scale"]);
      pool.position.y = 0.04;
      pool.renderOrder = 2;
      g.add(pool);
    }
    if (k["interior-core"]) {                       // the source of the leak: a small blown-white core
      const core = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 1),
        new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: k["core-intensity"] }));
      core.scale.setScalar(k["core-scale"] * Rd);
      core.position.copy(inner.position);
      g.add(core);
    }
    return { group: g, mesh, lights: [inner] };
  }

  function facetedShell(def) {                       // one large ice crystal with a soft shape sealed inside it
    const mat = iceSkin();
    materials.push(mat);
    const rnd = R(def.seed || 11);
    let geo = new THREE.IcosahedronGeometry(1.7, Math.max(0, Math.round(k["shell-facet-detail"]))).toNonIndexed();
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i += 3) {           // one push per facet: the crystal reads as broken planes
      const cx = (p.getX(i) + p.getX(i + 1) + p.getX(i + 2)) / 3;
      const cy = (p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3;
      const cz = (p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2)) / 3;
      const f = 0.82 + rnd() * 0.4;
      for (let v = 0; v < 3; v++) {
        const x = p.getX(i + v) * f, y = p.getY(i + v) * f, z = p.getZ(i + v) * f;
        p.setXYZ(i + v, x + cx * (f - 1) * 0.4, y + cy * (f - 1) * 0.4, z + cz * (f - 1) * 0.4);
      }
    }
    geo.scale(1, Math.max(1, k["shell-stretch"]), 1);
    geo.computeVertexNormals();
    const shell = new THREE.Mesh(geo, mat);
    shell.name = "ice-shell";
    const inner = new THREE.Group();
    if (k["inner-mesh"]) {                            // the unreadable shape: soft, matte, slightly lit
      const blobMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(k["inner-mesh-colour"]), roughness: k["inner-mesh-softness"], metalness: 0,
        transparent: true, opacity: 0.96,
      });
      innerMats[def.id] = blobMat;
      const blob = new THREE.Mesh(new THREE.IcosahedronGeometry(0.95, 2), blobMat);
      const p2 = blob.geometry.attributes.position;
      for (let i = 0; i < p2.count; i++) {
        const f = 0.86 + noise2(p2.getX(i) * 3, p2.getY(i) * 3) * 0.3;
        p2.setXYZ(i, p2.getX(i) * f, p2.getY(i) * f * 1.22, p2.getZ(i) * f);
      }
      blob.geometry.computeVertexNormals();
      blob.scale.setScalar(k["inner-mesh-scale"] * 1.15);
      const halo = new THREE.Mesh(new THREE.TorusGeometry(1.0, 0.03, 5, 40),
        new THREE.MeshBasicMaterial({ color: 0xdfe8f4, transparent: true, opacity: 0.5 }));
      halo.rotation.x = Math.PI * 0.44;
      halo.scale.setScalar(k["inner-mesh-scale"]);
      inner.add(blob, halo);
    }
    const g = new THREE.Group();
    g.add(shell, inner);
    const sp = shell.geometry.attributes.position;   // anchors for the callouts, spread over the shell
    const seen = [];
    for (let i = 0; i < Math.min(90, sp.count); i += 7) {
      const v = new THREE.Vector3(sp.getX(i), sp.getY(i), sp.getZ(i));
      if (v.lengthSq() < 0.2) continue;
      if (seen.some((s) => s.distanceTo(v) < 1.1)) continue;
      seen.push(v.clone());
      pieces.push({ centroid: v.clone(), normal: v.clone().normalize(), exhibit: def.id });
    }
    return { group: g, mesh: shell };
  }

  function ringAndEmblem(def) {                       // the closing object: stone arcs, one light ring, no chrome
    const mat = stoneSkin();
    materials.push(mat);
    const g = new THREE.Group();
    const segments = 12;
    for (let i = 0; i < segments; i++) {
      const arc = (Math.PI * 2 / segments) * 0.74;
      const seg = new THREE.Mesh(new THREE.TorusGeometry(3.0, 0.32, 5, 12, arc), mat);
      seg.rotation.z = (i / segments) * Math.PI * 2;
      g.add(seg);
    }
    const glow = new THREE.Mesh(new THREE.TorusGeometry(2.45, 0.05, 5, 72),
      new THREE.MeshBasicMaterial({ color: 0xffffff }));
    const veins = new THREE.LineSegments(new THREE.WireframeGeometry(new THREE.IcosahedronGeometry(2.2, 1)),
      new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.18 }));
    const rnd = R(def.seed || 31);
    for (let i = 0; i < 6; i++) {                     // the broken emblem, in chunks of the same stone
      const ch = new THREE.Mesh(new THREE.TorusGeometry(1.2 + rnd() * 0.3, 0.15 + rnd() * 0.09, 4, 8, 0.7 + rnd() * 0.55), mat);
      ch.rotation.set(rnd() * 3, rnd() * 3, (i / 6) * Math.PI * 2);
      ch.position.set(Math.cos(i) * 0.45, (i - 2.5) * 0.4, (rnd() - 0.5) * 0.4);
      g.add(ch);
    }
    g.add(glow, veins);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const v = new THREE.Vector3(Math.cos(a) * 3.0, Math.sin(a) * 3.0, 0);
      pieces.push({ centroid: v, normal: v.clone().normalize(), exhibit: def.id });
    }
    const rim = new THREE.PointLight(new THREE.Color(k["interior-light-colour"]),
      k["interior-light-intensity"] * 0.3, k["interior-light-radius"] * 0.8, 2);
    rim.position.set(0, 0, 1.2);
    g.add(rim); lights.push(rim);
    return { group: g, mesh: g };
  }

  const built = [];
  for (const d of (k.exhibits || [])) {
    const made = d.kind === "faceted-shell" ? await facetedShell({ id: d.id, seed: d.seed || 2 })
      : d.kind === "ring-and-emblem" ? await ringAndEmblem({ id: d.id, seed: d.seed || 5 })
      : await assembledBlocks({ id: d.id, seed: d.seed || 1 });
    made.group.position.set(d.at[0], d.at[1] || 0, d.at[2]);
    if (d.scale) made.group.scale.setScalar(d.scale);
    if (d.spin) made.group.userData.spin = d.spin;
    made.exhibit = d.id;
    built.push(made);
    group.add(made.group);
    for (const pc of pieces) if (pc.exhibit === d.id) pc.centroid.add(made.group.position);
  }

  // ---------------------------------------------------------------- live knobs
  function setProgress(p) {
    uniforms.uScroll.value = p;
    uniforms.uDisp1.value = k["piece-displacement"] ? k["displacement-1"] : 0;
    uniforms.uDisp2.value = k["piece-displacement"] ? k["displacement-2"] : 0;
  }
  function applyKnobs() {
    uniforms.uSeamWidth.value = k["seam-width"];
    uniforms.uSeamStrength.value = k["seam-strength"];
    uniforms.uSeam.value.set(k["seam-emissive-colour"]);
    if (scene && scene.fog) {
      scene.fog.color.set(k["fog-colour"]);
      if ("density" in scene.fog) scene.fog.density = k["fog-density"];
      else { scene.fog.near = k["fog-near"]; scene.fog.far = k["fog-far"]; }
    }
    key.intensity = k["key-light-intensity"];
    hemi.intensity = k["sky-intensity"];
    fill.intensity = k["fill-light-intensity"];
    for (const L of lights) {
      L.color.set(k["interior-light-colour"]);
      L.distance = k["interior-light-radius"];
    }
    const dome = built.find((b) => b.mesh && b.mesh.isInstancedMesh);
    if (dome) for (const L of (dome.lights || [])) L.intensity = k["interior-light-intensity"];
    for (const m of materials) {
      if (m.normalMap && m.normalScale) {
        const s = (m === materials[0]) ? k["block-bump-strength"] : m.normalScale.x;
        m.normalScale.set(s, s);
      }
      if (m.isMeshPhysicalMaterial) {
        m.transmission = (weak || k.transmission < 0.05) ? 0 : k.transmission;
        m.roughness = k.roughness; m.thickness = k.thickness;
        m.ior = k["index-of-refraction"]; m.envMapIntensity = k["environment-intensity"];
      } else if (m.isMeshStandardMaterial) {
        m.envMapIntensity = Math.max(0.15, k["environment-intensity"] * 0.55);
      }
    }
  }

  return {
    update(next) { Object.assign(k, next); applyKnobs(); },
    destroy() {
      if (scene) { scene.remove(group); scene.fog = null; scene.environment = null; }
      group.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose?.(); });
      [grain, scratch].forEach((t) => t && t.dispose?.());
    },
    buildEnv: buildEnv,
    setProgress,
    spin(dt) { for (const b of built) if (b.group.userData.spin) b.group.rotation.y += b.group.userData.spin * dt; },
    describe(id) {
      if (!built.some((o) => o.exhibit === id)) return null;
      const list = pieces.filter((p) => p.exhibit === id);
      const centre = new THREE.Vector3();
      for (const p of list) centre.add(p.centroid);
      if (list.length) centre.multiplyScalar(1 / list.length);
      let radius = 1.2;
      for (const p of list) radius = Math.max(radius, p.centroid.distanceTo(centre));
      return { pieces: list.length, picked: list, centre, radius };
    },
    uniforms, objects: built, pieces, materials, lights, terrain, innerMaterials: innerMats, values: k,
  };
}
