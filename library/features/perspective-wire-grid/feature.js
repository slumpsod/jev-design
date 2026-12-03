// library/features/perspective-wire-grid/feature.js
// A room made of one hairline grid: the inside of a great drum, or a floor running to a horizon. One mesh, one shader,
// lines one pixel wide at any depth, fading before they reach an edge. Builds in a scene-timeline-scroll-rig.
// three.js (MIT). Described in library/sources/sites/k95.yaml (study only); code ours.
export const defaults = {
  "rig": null, "shape": "drum",           // drum | floor
  "ground-colour": "", "ground-edge": "", // the two ends of a soft vignette; empty leaves the rig's background
  "line-colour": "#0a0a9a", "line-weight": 1, "max-opacity": 0.7, "cell-size": 1.28, "cell-ratio": 1, "grid-style": "crossed", // crossed | verticals | horizontals | crossed-two-scales
  "fine-grid-opacity": 0.35, "drum-radius": 12.5, "extent": 60, "tilt": 90, "plane-height": -3, "horizon-fade": 0.5, "edge-fade-radius": 1.2,
  "intersection-marks": "none", "mark-size": 5, "mark-colour": "#ffffff", // none | plus | dot
  "turn": 0, "bend": 0, "bend-strength": 1.4, "phase-drift": 0,
};
export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs }, rig = k.rig; if (!rig?.ok) return { ok: false, update() {}, destroy() {}, set() {} }; const T = rig.T, C = (c) => new T.Color(c);
  const U = { uLine: { value: C("#000") }, uMark: { value: C("#fff") }, uA: { value: C("#000") }, uB: { value: C("#000") }, uFill: { value: 0 }, uCell: { value: new T.Vector2() }, uW: { value: 1 }, uOp: { value: 1 }, uStyle: { value: 0 }, uFine: { value: 0 }, uMk: { value: 0 }, uMs: { value: 5 }, uRes: { value: new T.Vector2(1, 1) }, uOff: { value: new T.Vector2() }, uFade: { value: 1 }, uHor: { value: 0 }, uBend: { value: 0 }, uDrum: { value: 1 }, uR: { value: 1 } };
  const mat = new T.ShaderMaterial({ uniforms: U, side: T.DoubleSide, transparent: true, depthWrite: false, toneMapped: false,
    vertexShader: "varying vec2 vP; varying float vD; uniform float uBend, uDrum, uR; void main(){ vec3 p = position; vP = uDrum > .5 ? vec2(atan(p.x, -p.z) * uR, p.y) : p.xy; if (uDrum > .5) { p.xz *= 1. + uBend * .035 * cos(p.y * .22); p.y += uBend * .8 * cos(atan(p.x, -p.z)); } else p.z += uBend * .4 * sin(p.x * .3); vec4 mv = modelViewMatrix * vec4(p, 1.); vD = -mv.z; gl_Position = projectionMatrix * mv; }",
    fragmentShader: `varying vec2 vP; varying float vD; uniform vec3 uLine, uMark, uA, uB; uniform vec2 uCell, uRes, uOff; uniform float uFill, uW, uOp, uStyle, uFine, uMk, uMs, uFade, uHor, uDrum;
      float grid(vec2 p, vec2 c, float s){ vec2 q = p / c, w = fwidth(q), d = abs(fract(q - .5) - .5) / max(w, 1e-5); vec2 l = 1. - smoothstep(uW * .5 - .5, uW * .5 + .5, d); l *= 1. - smoothstep(.25, .6, w); return s > 1.5 && s < 2.5 ? l.x : s > 2.5 ? l.y : max(l.x, l.y); }
      void main(){ vec2 p = vP + uOff, sc = (gl_FragCoord.xy / uRes - .5) * vec2(uRes.x / uRes.y, 1.); float st = uStyle < 1.5 ? 0. : uStyle < 2.5 ? 2. : 3.;
        float g = grid(p, uCell, st); if (uStyle > .5 && uStyle < 1.5) g = max(g, grid(p, uCell / 4., 0.) * uFine);
        float r = length(sc), fade = 1. - smoothstep(uFade * .45, uFade, r); if (uDrum < .5) fade *= 1. - smoothstep(1. - uHor, 1., vD / 40.);
        vec3 bg = mix(uA, uB, smoothstep(.1, 1., r)); float a = g * uOp * fade; vec3 c = mix(bg, uLine, a);
        float m = 0.; if (uMk > .5) { vec2 q = p / uCell, n = (fract(q - .5) - .5) / max(fwidth(q), vec2(1e-5)); vec2 b = abs(n); m = uMk > 1.5 ? 1. - smoothstep(uMs * .5 - .7, uMs * .5 + .7, length(n)) : max(step(b.x, .75) * step(b.y, uMs), step(b.y, .75) * step(b.x, uMs)); }
        c = mix(c, uMark, m * fade); if (uFill > .5) gl_FragColor = vec4(c, 1.); else gl_FragColor = vec4(mix(uLine, uMark, m), max(a, m * fade)); \n#include <colorspace_fragment>\n }` });
  let mesh = null, shape = ""; const buf = new T.Vector2();
  function sync() {
    const key = [k.shape, k["drum-radius"], k.extent].join(); if (key !== shape) { shape = key; mesh?.geometry.dispose(); const g = k.shape === "drum" ? new T.CylinderGeometry(k["drum-radius"], k["drum-radius"], k.extent, 96, 24, true) : new T.PlaneGeometry(k.extent * 2, k.extent * 2, 60, 60); if (!mesh) { mesh = new T.Mesh(g, mat); mesh.renderOrder = -5; mesh.frustumCulled = false; rig.scene.add(mesh); } else mesh.geometry = g; }
    const floor = k.shape !== "drum"; mesh.rotation.set(floor ? -k.tilt * Math.PI / 180 : 0, 0, 0); mesh.position.y = floor ? k["plane-height"] : 0;
    U.uLine.value.set(k["line-colour"]); U.uMark.value.set(k["mark-colour"]); U.uFill.value = k["ground-colour"] && !floor ? 1 : 0; mat.transparent = !U.uFill.value; mat.side = floor ? T.DoubleSide : T.BackSide; mat.needsUpdate = true; if (k["ground-colour"]) { U.uA.value.set(k["ground-colour"]); U.uB.value.set(k["ground-edge"] || k["ground-colour"]); }
    U.uW.value = k["line-weight"] * rig.renderer.getPixelRatio(); U.uMs.value = k["mark-size"] * rig.renderer.getPixelRatio(); U.uOp.value = k["max-opacity"]; U.uStyle.value = { crossed: 0, "crossed-two-scales": 1, verticals: 2, horizontals: 3 }[k["grid-style"]] || 0; U.uFine.value = k["fine-grid-opacity"]; U.uMk.value = { none: 0, plus: 1, dot: 2 }[k["intersection-marks"]] || 0; U.uFade.value = k["edge-fade-radius"]; U.uHor.value = k["horizon-fade"]; U.uDrum.value = floor ? 0 : 1; U.uR.value = k["drum-radius"];
    const n = floor ? 0 : Math.max(8, Math.round(Math.PI * 2 * k["drum-radius"] / k["cell-size"])), c = floor ? k["cell-size"] : Math.PI * 2 * k["drum-radius"] / n; U.uCell.value.set(c, c * k["cell-ratio"]);
  }
  sync(); const off = rig.onFrame((dt) => { rig.renderer.getDrawingBufferSize(buf); U.uRes.value.copy(buf); U.uOff.value.x = -k.turn * k["drum-radius"]; U.uOff.value.y += dt * k["phase-drift"]; U.uBend.value = k.bend * k["bend-strength"]; });
  return { ok: true, mesh, set(n) { Object.assign(k, n); }, update(n) { Object.assign(k, n); sync(); }, destroy() { off(); rig.scene.remove(mesh); mesh.geometry.dispose(); mat.dispose(); } };
}
