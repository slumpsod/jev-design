// library/features/ice-transmission-material/feature.js
// The objects on the tour are the material story: an entrance object assembled from chunky jittered blocks with
// light leaking out of every seam, corridor shells in transmissive ice with an unreadable soft shape inside them,
// and a closing object in stone on the same block family - so the page ends on a material change rather than on
// a summary. The blocks are one InstancedMesh; the seam glow and the scroll displacement are injected into the
// physical material with onBeforeCompile, so one material patch carries all three object families.
//
// Adapted from three.js examples/webgl_materials_physical_transmission.html (MIT, (c) three.js authors) for the
// transmissive physical skin and the transmission render-pass resolution scale, and from examples/webgl_shadowmap
//_performance.html (MIT) for the single InstancedMesh + per-instance attribute pattern. Written from the study
// notes in library/sources/sites/igloo.yaml (study only: none of its models, textures or code are used).
import { CDN } from "../../demo-kit/kit.js";

export const defaults = {
  "block-count": 40, "block-jitter": 0.06, "block-roundness": 0.35,
  transmission: 0.85, roughness: 0.5, thickness: 1.2, "index-of-refraction": 1.4,
  "attenuation-colour": "#C9D2DD",
  environment: "procedural-cold",         // | kit-hdri:<id> run through PMREM by the page
  "environment-intensity": 1,
  "transmission-pass-resolution": 2,      // >1 lowers renderer.transmissionResolutionScale
  "patched-transmission-pass": true,
  "seam-emissive-colour": "#FFFFFF", "seam-width": 0.02, "seam-strength": 1.4,
  "inner-mesh": true, "inner-mesh-scale": 0.55,
  "material-variant-per-exhibit": ["ice", "ice", "stone"],
  "stone-roughness": 0.85,
  "ground-plane": true,
  "fog-colour": "#A0A5B1", "fog-density": 0.018,
  "key-light-intensity": 1.1,
  "cast-shadows": false,
  "cheap-skin-on-weak-devices": true,
  "scratch-map": true,
  // seam (not a design knob): THREE + the scene to build into; `exhibits` authored list of objects
  THREE: null, world: null,
  exhibits: null,                     // [{kind:"assembled-blocks"|"faceted-shell"|"ring-and-emblem", at:[x,y,z], scale, skin}]
};

const R = (n) => { let s = n * 9301 + 49297; return () => ((s = (s * 9301 + 49297) % 233280) / 233280); };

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

  // ---------------------------------------------------------------- ground, fog, light, env
  const fog = new THREE.Color(k["fog-colour"]);
  if (scene) scene.fog = new THREE.FogExp2(fog.getHex(), k["fog-density"]);
  const hemi = new THREE.HemisphereLight(0xe8ecf2, 0x8f96a4, 0.55 * k["environment-intensity"]);
  const key = new THREE.DirectionalLight(0xffffff, k["key-light-intensity"]);
  key.position.set(5, 8, 6);
  const fill = new THREE.DirectionalLight(0xcfd8e6, 0.35);
  fill.position.set(-6, 3, -4);
  group.add(hemi, key, fill);

  let envMap = null;
  async function buildEnv(renderer) {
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

  const ground = k["ground-plane"] ? new THREE.Mesh(
    new THREE.PlaneGeometry(400, 400, 48, 48).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: 0xb3b9c4, roughness: 0.96, metalness: 0 })) : null;
  if (ground) {                                   // a low dune field: one sin sum, no noise library
    const p = ground.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i);
      const r = Math.hypot(x, z);
      p.setY(i, Math.sin(x * 0.05) * 1.1 + Math.cos(z * 0.035) * 0.9 + Math.sin((x + z) * 0.017) * 1.7
        - Math.max(0, 8 - r) * 0.30);
    }
    p.needsUpdate = true;
    ground.geometry.computeVertexNormals();
    group.add(ground);
  }

  // ---------------------------------------------------------------- the shared physical skin
  const uniforms = {
    uSeam: { value: new THREE.Color(k["seam-emissive-colour"]) },
    uSeamWidth: { value: k["seam-width"] },
    uSeamStrength: { value: k["seam-strength"] },
    uScroll: { value: 0 },
    uDisp1: { value: 0 }, uDisp2: { value: 0 }, uBounce: { value: 0 },
    uMouse: { value: new THREE.Vector3(0, -99, 0) },
    uGlowRadius: { value: 5 }, uGlowStrength: { value: 0 },
    uGlowColour: { value: new THREE.Color(0x9fc0ff) },
    uHighlight: { value: -1 }, uHighlightColour: { value: new THREE.Color(0xffffff) },
    uFade: { value: 1 },
  };
  const weak = k["cheap-skin-on-weak-devices"] && /Mobile|Android|iPad/i.test(navigator.userAgent);

  function physical(skin) {
    const stone = skin === "stone";
    const cheap = weak || k.transmission < 0.05;      // no transmission pass at all: an alpha skin instead
    const mat = stone
      ? new THREE.MeshStandardMaterial({ color: 0x9a9fa9, roughness: k["stone-roughness"], metalness: 0.05 })
      : new THREE.MeshPhysicalMaterial({
          color: 0xf2f5f9, transmission: k.transmission, roughness: k.roughness, thickness: k.thickness,
          ior: k["index-of-refraction"], attenuationColor: new THREE.Color(k["attenuation-colour"]),
          attenuationDistance: 2.4, metalness: 0, envMapIntensity: k["environment-intensity"],
          transparent: true, opacity: cheap ? 0.66 : 1, side: THREE.FrontSide,
        });
    if (!cheap && !stone && k.transmission > 0) {
      mat.transmission = k.transmission;
    } else if (cheap && !stone) {
      mat.transmission = 0;
      mat.metalness = 0.08;
    }
    mat.userData.pieceId = true;
    mat.onBeforeCompile = (shader) => {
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
          varying vec3 vBlockPos; varying vec3 vPieceN; varying float vPieceId; varying vec3 vWorldPos;
          varying vec3 vInstCentre;`)
        .replace("#include <begin_vertex>", `#include <begin_vertex>
          vBlockPos = position;
          #ifdef USE_INSTANCING
            vec3 centre = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
            vInstCentre = centre;
            vPieceN = normalize(centre + vec3(0.0001, 0.0001, 0.0001));
            vPieceId = aPieceId;
            float piece = aPieceId;
            float spread = sin(uScroll * 3.14159 + piece * 0.37) * uDisp1
                         + sin(uScroll * 9.42 + piece * 1.9) * uDisp2
                         + uBounce * sin(piece * 2.3);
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
          varying vec3 vBlockPos; varying vec3 vPieceN; varying float vPieceId; varying vec3 vWorldPos;
          varying vec3 vInstCentre;`)
        .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
          {
            vec3 ext = max(abs(vBlockPos), vec3(0.02));
            vec3 dEdge = (1.0 - clamp(abs(vBlockPos) * 1.9, 0.0, 1.0));
            float edge = min(min(dEdge.x, dEdge.y), dEdge.z);
            float seam = 1.0 - smoothstep(0.55, 0.92, edge);
            totalEmissiveRadiance += uSeam * seam * uSeamStrength;
            float g = 1.0 - clamp(distance(uMouse, vWorldPos) / max(0.001, uGlowRadius), 0.0, 1.0);
            float heightFade = smoothstep(-0.5, 2.0, uMouse.y);
            totalEmissiveRadiance += uGlowColour * g * g * uGlowStrength * heightFade;
            if (uHighlight > -0.5 && abs(vPieceId - uHighlight) < 0.5)
              totalEmissiveRadiance += uHighlightColour * 0.35;
          }`)
        .replace("#include <dithering_fragment>", `#include <dithering_fragment>
          gl_FragColor.a *= uFade;`);
    };
    return mat;
  }

  // scratch / pit map for the stone and a faint roughness break-up for the ice
  function scratchTexture() {
    const cv = document.createElement("canvas"); cv.width = cv.height = 256;
    const c = cv.getContext("2d");
    c.fillStyle = "#ffffff"; c.fillRect(0, 0, 256, 256);
    const rnd = R(7);
    c.globalAlpha = 0.22;
    for (let i = 0; i < 1400; i++) {
      const x = rnd() * 256, y = rnd() * 256, r = rnd() * 6 + 0.4;
      c.fillStyle = rnd() > 0.5 ? "#8f8f8f" : "#ffffff";
      c.beginPath(); c.arc(x, y, r, 0, 6.283); c.fill();
    }
    for (let i = 0; i < 60; i++) {                       // scratches
      c.strokeStyle = "#c8c8c8"; c.lineWidth = 0.6;
      const x = rnd() * 256, y = rnd() * 256;
      c.beginPath(); c.moveTo(x, y); c.lineTo(x + (rnd() - 0.5) * 90, y + (rnd() - 0.5) * 90); c.stroke();
    }
    const t = new THREE.CanvasTexture(cv);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return t;
  }
  const scratch = k["scratch-map"] ? scratchTexture() : null;

  // ---------------------------------------------------------------- object families
  const objects = [];
  const edgeLines = [];   // hairline edge overlays: the seams read as lines even where transmission is off
  const pieces = [];                   // [{ centroid:Vector3, normal:Vector3, exhibit }]
  const materials = [];

  function assembledBlocks(def) {
    const n = Math.max(6, Math.round(k["block-count"]));
    const round = k["block-roundness"];
    const geo = new THREE.BoxGeometry(1, 1, 1, 2, 2, 2);
    // rounded-ish block: pull the corners in by the roundness amount
    {
      const p = geo.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
        p.setXYZ(i, x * (1 - round * 0.18 * Math.abs(y * z)), y * (1 - round * 0.12), z * (1 - round * 0.18 * Math.abs(x * y)));
      }
      geo.computeVertexNormals();
    }
    const mat = physical("ice");
    materials.push(mat);
    const mesh = new THREE.InstancedMesh(geo, mat, n);
    const ids = new Float32Array(n);
    const m = new THREE.Matrix4();
    const rnd = R(def.seed || 3);
    const rings = Math.max(3, Math.round(Math.sqrt(n) * 1.35));
    const DR = 3.0;   // the dome hemisphere the blocks are laid along
    let i = 0;
    for (let ring = 0; ring < rings && i < n; ring++) {
      const t = rings > 1 ? ring / (rings - 1) : 0;
      const incl = t * Math.PI * 0.5;
      const rad = Math.max(0.35, DR * Math.cos(incl) + 0.22 * (1 - t));
      const y = 0.62 + DR * Math.sin(incl) * 0.98;
      const count = Math.max(3, Math.round((2 * Math.PI * rad) / 1.18));
      for (let a = 0; a < count && i < n; a++) {
        const ang = (a / count) * Math.PI * 2 + ring * 0.34;
        const jx = (rnd() - 0.5) * k["block-jitter"], jy = (rnd() - 0.5) * k["block-jitter"];
        const px = Math.cos(ang) * rad + jx, py = y + jy, pz = Math.sin(ang) * rad + jx;
        const s2 = 1.0 + rnd() * 0.34;
        m.makeRotationY(-ang);
        m.setPosition(px, py, pz);
        m.scale(new THREE.Vector3(s2, 0.92 + rnd() * 0.24, s2));
        mesh.setMatrixAt(i, m);
        ids[i] = i;
        const c = new THREE.Vector3(px, py, pz);
        pieces.push({ centroid: c, normal: c.clone().sub(new THREE.Vector3(0, 1.5, 0)).normalize(), exhibit: def.id });
        i++;
      }
    }
    mesh.count = i;
    mesh.instanceMatrix.needsUpdate = true;

    // the drum and the short entrance tunnel the dome sits on
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(3.0, 3.25, 1.25, 14, 1, false), mat);
    drum.position.y = 0.42;
    const tunnel = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.2, 2.6), mat);
    tunnel.position.set(0, 0.6, 3.3);
    const g = new THREE.Group();
    g.add(mesh, drum, tunnel);
    g.userData.piecesInstanced = ids;
    geo.setAttribute("aPieceId", new THREE.InstancedBufferAttribute(ids, 1));
    return { group: g, mesh, count: i };
  }

  function facetedShell(def) {
    const mat = physical("ice");
    materials.push(mat);
    const shell = new THREE.Mesh(new THREE.IcosahedronGeometry(1.9, 0), mat);
    {                                   // crackled, shattered facets: jitter the vertices hard
      const p = shell.geometry.attributes.position, rnd = R(def.seed || 11);
      for (let i = 0; i < p.count; i++) {
        p.setXYZ(i, p.getX(i) * (0.82 + rnd() * 0.5), p.getY(i) * (1.1 + rnd() * 0.55), p.getZ(i) * (0.8 + rnd() * 0.5));
      }
      shell.geometry = shell.geometry.toNonIndexed();
      shell.geometry.computeVertexNormals();
    }
    if (k["seam-edge-lines"]) {
      const edge = new THREE.LineSegments(new THREE.EdgesGeometry(shell.geometry, 14),
        new THREE.LineBasicMaterial({ color: new THREE.Color(k["seam-colour"]), transparent: true,
          opacity: k["seam-edge-opacity"], depthWrite: false }));
      shell.add(edge);
      edgeLines.push(edge);
    }
    const inner = new THREE.Group();
    if (k["inner-mesh"]) {
      const blob = new THREE.Mesh(new THREE.IcosahedronGeometry(1.9 * k["inner-mesh-scale"], 2),
        new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0 }));
      {
        const p = blob.geometry.attributes.position, rnd = R(def.seed || 23);
        for (let i = 0; i < p.count; i++) {
          const f = 0.72 + rnd() * 0.5;
          p.setXYZ(i, p.getX(i) * f, p.getY(i) * f * 1.15, p.getZ(i) * f);
        }
      }
      blob.geometry.computeVertexNormals();
      const ring = new THREE.Mesh(new THREE.TorusGeometry(1.9 * k["inner-mesh-scale"] * 1.05, 0.045, 6, 40),
        new THREE.MeshBasicMaterial({ color: 0x8fd8ff }));
      ring.rotation.x = Math.PI * 0.42;
      inner.add(blob, ring);
    }
    const g = new THREE.Group();
    g.add(shell, inner);
    // anchors for callouts: a handful of shell surface points
    const p = shell.geometry.attributes.position;
    for (let i = 0; i < Math.min(24, p.count); i += 4) {
      const v = new THREE.Vector3(p.getX(i), p.getY(i), p.getZ(i));
      pieces.push({ centroid: v, normal: v.clone().normalize(), exhibit: def.id });
    }
    return { group: g, mesh: shell };
  }

  function ringAndEmblem(def) {
    const mat = physical("stone");
    if (scratch) { mat.roughnessMap = scratch; mat.map = scratch; }
    materials.push(mat);
    const g = new THREE.Group();
    const segments = 14;
    for (let i = 0; i < segments; i++) {
      const arc = (Math.PI * 2 / segments) * 0.78;
      const seg = new THREE.Mesh(new THREE.TorusGeometry(3.0, 0.34, 6, 10, arc), mat);
      seg.rotation.z = (i / segments) * Math.PI * 2;
      g.add(seg);
    }
    const glow = new THREE.Mesh(new THREE.TorusGeometry(2.42, 0.055, 6, 60),
      new THREE.MeshBasicMaterial({ color: 0xffffff }));
    const veins = new THREE.LineSegments(new THREE.WireframeGeometry(new THREE.IcosahedronGeometry(2.3, 1)),
      new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.28 }));
    const glyphChunks = [];
    const rnd = R(def.seed || 31);
    for (let i = 0; i < 6; i++) {                     // the broken C-swirl, in floating chunks
      const ch = new THREE.Mesh(new THREE.TorusGeometry(1.25 + rnd() * 0.35, 0.16 + rnd() * 0.1, 5, 9, 0.7 + rnd() * 0.6), mat);
      ch.rotation.set(rnd() * 3, rnd() * 3, (i / 6) * Math.PI * 2);
      ch.position.set(Math.cos(i) * 0.5, (i - 2.5) * 0.42, (rnd() - 0.5) * 0.5);
      glyphChunks.push(ch); g.add(ch);
    }
    g.add(glow, veins);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const v = new THREE.Vector3(Math.cos(a) * 3.0, Math.sin(a) * 3.0, 0);
      pieces.push({ centroid: v, normal: v.clone().normalize(), exhibit: def.id });
    }
    return { group: g, mesh: g };
  }

  const defs = k.exhibits || [];
  const built = [];
  for (let i = 0; i < defs.length; i++) {
    const d = defs[i];
    const skin = (k["material-variant-per-exhibit"][i % k["material-variant-per-exhibit"].length])
      || (d.kind === "ring-and-emblem" ? "stone" : "ice");
    const made = d.kind === "faceted-shell" ? facetedShell({ id: d.id, seed: i * 5 + 2 })
      : d.kind === "ring-and-emblem" ? ringAndEmblem({ id: d.id, seed: i * 7 + 5 })
      : assembledBlocks({ id: d.id, seed: i * 3 + 1 });
    made.group.position.set(d.at[0], d.at[1] || 0, d.at[2]);
    if (d.scale) made.group.scale.setScalar(d.scale);
    if (d.spin) made.group.userData.spin = d.spin;
    made.exhibit = d.id;
    built.push(made);
    group.add(made.group);
    for (const p of pieces) if (p.exhibit === d.id) { p.centroid.add(made.group.position); }
  }

  // ---------------------------------------------------------------- live knobs
  function setProgress(p) {
    uniforms.uScroll.value = p;
    uniforms.uDisp1.value = k["piece-displacement"] ? k["displacement-1"] : 0;
    uniforms.uDisp2.value = k["piece-displacement"] ? k["displacement-2"] : 0;
  }
  function setFade(v) { uniforms.uFade.value = v; }
  function setEnvRenderer(renderer) { if (!envMap) buildEnv(renderer); }
  function spin(dt) {
    for (const b of built) if (b.group.userData.spin) b.group.rotation.y += b.group.userData.spin * dt;
  }

  return {
    update(next) {
      Object.assign(k, next);
      uniforms.uSeamWidth.value = k["seam-width"];
      uniforms.uSeamStrength.value = k["seam-strength"];
      uniforms.uSeam.value.set(k["seam-emissive-colour"]);
      if (scene && scene.fog) { scene.fog.color.set(k["fog-colour"]); scene.fog.density = k["fog-density"]; }
      for (const m of materials) if (m.isMeshPhysicalMaterial) {
        m.transmission = k.transmission; m.roughness = k.roughness; m.thickness = k.thickness;
        m.ior = k["index-of-refraction"]; m.envMapIntensity = k["environment-intensity"];
      }
      key.intensity = k["key-light-intensity"];
    },
    destroy() {
      if (scene) { scene.remove(group); scene.fog = null; scene.environment = null; }
      group.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose?.(); });
    },
    buildEnv: setEnvRenderer,
    setProgress, setFade, spin,
    describe: (id) => {
      if (!built.some((o) => o.exhibit === id)) return null;
      const list = pieces.filter((p) => p.exhibit === id);
      const centre = new THREE.Vector3();
      for (const p of list) centre.add(p.centroid);
      if (list.length) centre.multiplyScalar(1 / list.length);
      let radius = 1.5;
      for (const p of list) radius = Math.max(radius, p.centroid.distanceTo(centre));
      return { pieces: list.length, picked: list, centre, radius };
    },
    uniforms,
    objects: built,
    pieces,                       // [{centroid, normal, exhibit}] - the callouts read these
    materials,
    values: k,
  };
}
