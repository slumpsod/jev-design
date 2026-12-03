// library/features/layered-print-parallax/feature.js
//
// The print on the object has depth under the light that is already falling on it: the illustration is N
// transparent plates in one texture, each travelling at a different rate under the same eased pointer pair the
// camera reads - the deepest an order of magnitude further than the front - and it slides again while a page
// turns. No extra geometry: the plates are mixed into one material.
//
// Adapted from three.js (MIT, (c) three.js authors): Material.onBeforeCompile with the <map_fragment> include of
// src/renderers/shaders/ShaderLib/meshphysical_frag / basic_frag, and Texture wrapping (src/textures/Texture.js).
// Written from our own reading of library/sources/sites/whitekids.yaml (study only: its atlas and art are not used;
// the plates here are supplied by the page or drawn here as a neutral print).
import { reducedMotion, coarsePointer } from "../../demo-kit/kit.js";

export const defaults = {
  layers: 6,
  "layer-images": [],               // one transparent plate per layer, back to front, same canvas
  "atlas-json": "",                 // a packed-sprite data.json, when the page supplies one
  "atlas-source-size": "",          // the texture's own pixel size, published per layer
  "move-factors": ".25,.25 .5,.5 2,1 1,1 1.5,.1 3,.1",   // one pair per layer, back to front
  "plate-size": 512,                // px of one plate in the atlas
  amplitude: 0.02,
  "pointer-source": "shared-eased-value",   // | own-tracker | page-custom-props
  "edge-dead-zone": 0.1,
  "pointer-ease": "damped",         // a from-centre ease, damped per frame, never a tween in a handler
  "rotation-credit": 0.1,
  "ambient-drift": true,
  "ambient-drift-speed": 8,
  "blend-mode": "alpha-mix",       // | multiply | screen | normal-over
  "layer-order": "back-to-front",  // | front-to-back
  "parallax-axes": "both",         // | x-only | y-only
  "premultiplied-alpha": false,
  "keep-material-maps": true,
  lighting: "standard",            // | unlit
  "texture-wrap": "clamp",         // | repeat
  "uv-flip-y": false,
  "dom-fallback": true,
  "reduced-motion-offset": true,   // keep a small static offset instead of a moving one
  materials: [],                   // the materials to patch (host read's leafMaterials(), or the page's own)
  "from": null,                    // the host read's handles: pointer pair + rotation getter
};

const clamp = (a, b, v) => Math.max(a, Math.min(b, v));

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const stage = (root && root.nodeType === 1) ? root : document.body;
  const H = k["from"] || {};
  const mats = (typeof k.materials === "function" ? k.materials() : k.materials) || [];
  if (!mats.length && !k["dom-fallback"]) return { update() {}, destroy() {} };

  // ---- the plates: the page's, or a neutral multi-plate print drawn here
  const N = Math.max(2, Math.min(8, Math.round(k.layers)));
  const factors = String(k["move-factors"]).split(/[\s]+/).map(s => s.split(",").map(Number)).filter(a => a.length >= 2);
  const plateSize = Math.round(k["plate-size"]);
  const plates = [];
  for (let i = 0; i < N; i++) {
    const given = k["layer-images"][i];
    if (given) { plates.push(await toImage(given)); continue; }
    // a neutral plate: every Nth element of a printed page, so the plates register into one picture
    const c = document.createElement("canvas"); c.width = c.height = plateSize;
    const g = c.getContext("2d");
    g.globalCompositeOperation = "source-over";
    const hue = ["#efece4", "#d8c9b4", "#b56845", "#152f55", "#efece4", "#8f8f8f"][i % 6];
    g.strokeStyle = hue; g.fillStyle = hue; g.lineCap = "round";
    const stroke = 2 + i;
    g.lineWidth = stroke;
    for (let r = 0; r < 4 + i; r++) {
      const y = plateSize * (0.16 + 0.14 * r + 0.03 * i);
      g.globalAlpha = 0.35 + 0.12 * (i % 3);
      g.beginPath();
      g.moveTo(plateSize * 0.12, y);
      g.quadraticCurveTo(plateSize * 0.5, y - plateSize * 0.09 * ((r + i) % 3), plateSize * 0.88, y + plateSize * 0.02 * ((r * i) % 3));
      g.stroke();
    }
    g.globalAlpha = 0.5 + 0.06 * i;
    if (i % 2 === 0) g.beginPath(), g.arc(plateSize * 0.5, plateSize * 0.55, plateSize * (0.10 + 0.05 * (i % 3)), 0, Math.PI * 2), g.fill();
    plates.push(c);
  }

  // ---- one atlas, laid out side by side; per-layer rect is what the atlas knobs would have told us
  const atlas = document.createElement("canvas");
  atlas.width = plateSize * N; atlas.height = plateSize;
  const ag = atlas.getContext("2d");
  plates.forEach((p, i) => p && ag.drawImage(p, i * plateSize, 0, plateSize, plateSize));

  let THREE = null;
  try { THREE = await import("three"); } catch { try { THREE = await import("https://cdn.jsdelivr.net/npm/three@0.181.0/build/three.module.js"); } catch { THREE = null; } }
  const texture = atlas;
  let tex = null, offs = [];

  const patched = new Map();
  function patch(mat) {
    if (!THREE || !mat || !mat.onBeforeCompile || patched.has(mat)) return;
    patched.set(mat, true); mat.needsUpdate = true;
    mat.customProgramCacheKey = () => ["lpp", N, k["blend-mode"], k["layer-order"], k["parallax-axes"], k["texture-wrap"], k["premultiplied-alpha"], k["uv-flip-y"], k["keep-material-maps"]].join();   // or a remount reuses the old program
    mat.userData.lpp = { uniforms: {} };
    mat.onBeforeCompile = (shader) => {
      const u = shader.uniforms;
      u.lppAtlas = { value: tex };
      for (let i = 0; i < N; i++) u["lppOff" + i] = { value: new THREE.Vector2(0, 0) };
      const order = k["layer-order"] === "front-to-back" ? [...Array(N).keys()].reverse() : [...Array(N).keys()];
      let code = "";
      for (const i of order) {
        const lppLo = (i / N).toFixed(4), lppHi = ((i + 1) / N).toFixed(4);
        const lppClamp = k["texture-wrap"] === "clamp"
          ? "  lppA = clamp(lppA, vec2(" + lppLo + ", 0.001), vec2(" + lppHi + ", 0.999));"
          : "";
        code += `{
  vec2 lppP = vMapUv;
  lppP.x += lppOff${i}.x * (${(k["parallax-axes"] === "y-only") ? "0.0" : "1.0"});
  lppP.y += lppOff${i}.y * (${(k["parallax-axes"] === "x-only") ? "0.0" : "1.0"});
  vec2 lppA = vec2((lppP.x + float(${i})) / float(${N}), lppP.y);
  ${lppClamp}
  vec4 lppT = texture2D(lppAtlas, lppA);
  float lppInside = step(0.0, lppP.x) * step(lppP.x, 1.0) * step(0.0, lppP.y) * step(lppP.y, 1.0);
  lppT.a *= lppInside;
  ${k["premultiplied-alpha"] ? "lppT.rgb /= max(lppT.a, 1e-4);" : ""}
  ${k["blend-mode"] === "multiply" ? "diffuseColor.rgb *= mix(vec3(1.0), lppT.rgb, lppT.a); diffuseColor.a = max(diffuseColor.a, lppT.a);"
    : k["blend-mode"] === "screen" ? "diffuseColor.rgb = 1.0 - (1.0 - diffuseColor.rgb) * (1.0 - lppT.rgb * lppT.a);"
    : k["blend-mode"] === "normal-over" ? "diffuseColor = mix(diffuseColor, lppT, step(0.5, lppT.a));"
    : "diffuseColor = mix(diffuseColor, lppT, lppT.a);"}
}\n`;
      }
      if (k["uv-flip-y"]) code = "vec2 lppFlip = vec2(vMapUv.x, 1.0 - vMapUv.y);\n" + code.replace(/vMapUv/g, "lppFlip");
      shader.fragmentShader = "uniform sampler2D lppAtlas;\n" + [...Array(N).keys()].map(i => `uniform vec2 lppOff${i};\n`).join("") + shader.fragmentShader.replace("#include <map_fragment>",
        "#include <map_fragment>\n" + (k["keep-material-maps"] ? "" : "diffuseColor = vec4(1.0);\n") + code);
      mat.userData.lpp.uniforms = u;
    };
  }

  // ---- the same eased pointer pair the camera reads
  let own = { x: 0, y: 0 };
  const listeners = [];
  if (k["pointer-source"] === "own-tracker") {
    const f = (e) => {
      const w = innerWidth, h = innerHeight, dz = k["edge-dead-zone"] * Math.min(w, h);
      own.tx = clamp(-1, 1, (e.clientX - w / 2) / Math.max(1, w / 2 - dz));
      own.ty = clamp(-1, 1, (e.clientY - h / 2) / Math.max(1, h / 2 - dz));
    };
    addEventListener("pointermove", f, { passive: true });
    listeners.push([window, "pointermove", f]);
  }
  const sharedP = H.pointer || own;

  let raf = 0, t0 = performance.now(), drift = 0;
  function frame(now) {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - t0) / 1000 || 0.016); t0 = now;
    drift += dt;
    const amb = k["ambient-drift"] ? Math.sin(drift * (k["ambient-drift-speed"] / 60)) : 0;
    const rot = typeof H.rotation === "function" ? H.rotation() : (typeof H.rotation === "number" ? H.rotation : 0);
    if (sharedP === own && own.tx !== undefined) { const e = 1 - Math.exp(-6 * dt); own.x += (own.tx - own.x) * e; own.y += (own.ty - own.y) * e; }
    const px = reducedMotion ? (k["reduced-motion-offset"] ? 0.3 : 0) : sharedP.x + amb * 0.2, py = reducedMotion ? 0 : sharedP.y;
    for (const mat of mats) {
      const u = mat.userData?.lpp?.uniforms;
      if (!u) continue;
      for (let i = 0; i < N; i++) {
        const fa = factors[i % factors.length] || [1, 1];
        const ox = px * fa[0], oy = (k["parallax-axes"] === "x-only" ? 0 : py * fa[1]);
        const o = u["lppOff" + i]?.value;
        if (o) o.set(k.amplitude * ox + k["rotation-credit"] * rot, k.amplitude * oy);
      }
    }
  }

  // ---- the DOM stand-in when there is no WebGL to patch
  let dom = null;
  if ((!THREE || !mats.length) && k["dom-fallback"]) {
    dom = document.createElement("div");
    dom.className = "lpp-stack";
    const box = stage.clientWidth || innerWidth;
    plates.forEach((pl, i) => {
      const img = document.createElement("img");
      img.className = "lpp-plate";
      img.alt = "";
      img.src = pl.toDataURL ? pl.toDataURL("image/png") : "";
      img.style.setProperty("--lpp-i", String(i));
      dom.appendChild(img);
    });
    stage.appendChild(dom);
  }
  function domFrame(now) {
    raf = requestAnimationFrame(domFrame);
    const amb = k["ambient-drift"] ? Math.sin((now / 1000) * (k["ambient-drift-speed"] / 60)) : 0;
    dom.querySelectorAll(".lpp-plate").forEach((img, i) => {
      const fa = factors[i % factors.length] || [1, 1];
      img.style.transform = `translate(${(sharedP.x * fa[0] + amb * 0.2) * k.amplitude * 600}px, ${(sharedP.y * fa[1]) * k.amplitude * 600}px)`;
    });
  }

  if (THREE && mats.length) {
    tex = new THREE.CanvasTexture(atlas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = tex.wrapT = k["texture-wrap"] === "repeat" ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    mats.forEach(m => { if (m.isMeshStandardMaterial || m.isMeshBasicMaterial) patch(m); });
    raf = requestAnimationFrame(frame);
  } else if (dom) {
    raf = requestAnimationFrame(domFrame);
  }

  const place = document.createElement("style");
  place.textContent = `
.lpp-stack { position: absolute; inset: 0; z-index: 0; pointer-events: none; }
.lpp-plate { position: absolute; left: 50%; top: 50%; width: var(--object-width, 30vw);
  transform: translate(-50%, -50%); will-change: transform; }
`;
  document.head.appendChild(place);

  return {
    update(next) {
      Object.assign(k, next);
      if (tex) tex.needsUpdate = true;
    },
    destroy() {
      cancelAnimationFrame(raf);
      listeners.forEach(([t, ty, fn]) => t.removeEventListener(ty, fn));
      if (dom) dom.remove();
      place.remove();
      for (const m of patched.keys()) { m.onBeforeCompile = () => {}; m.customProgramCacheKey = () => ""; m.needsUpdate = true; }
      tex?.dispose?.();
    },
    state: () => ({ patched: patched.size, layers: N }),
  };
}

async function toImage(src) {
  if (!src) return null;
  if (typeof src === "string") {
    const img = new Image();
    img.src = src;
    await img.decode().catch(() => {});
    return img;
  }
  return src;
}
