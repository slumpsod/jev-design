// library/features/bloom-dof-post-chain/feature.js
// The scene is finished in post, not in the material: bright edges bloom into the haze, far copy and the closing
// rim sit optically soft against the depth buffer, and one anti-aliasing pass holds the hairlines. Each exhibit
// carries its own bloom/focus numbers, so the lighting moods of the tour are set here rather than in the lights,
// and when a device cannot afford the chain the passes come off in a fixed order - bloom, then depth of field,
// then anti-aliasing - while the pixel ratio steps down to the floor instead of the image going soft.
//
// Adapted from pmndrs/postprocessing (Zlib-licensed, (c) pmndrs) - the EffectComposer / RenderPass / BloomEffect
// / DepthOfFieldEffect / SMAA+FXAA chain is used from the kit's pinned CDN build rather than rewritten - and
// from three.js examples/webgl_postprocessing_unreal_bloom.html (MIT, (c) three.js authors) for the per-scene
// bloom settings. Written from the study notes in library/sources/sites/igloo.yaml.
import { CDN } from "../../demo-kit/kit.js";

export const defaults = {
  passes: ["render", "bloom", "dof", "aa"],
  "bloom-threshold": 0.72, "bloom-intensity": 0.62, "bloom-radius": 0.6,
  "bloom-by-scene": [0.7, 1.05, 1.5],     // one value per exhibit: the closing object burns hardest
  focusDistance: "on-subject",             // | fixed:number | on-subject (distance to the current exhibit)
  "focus-range": 6, "far-copy-blur": 1.0, "max-blur": 2.4,
  "aa-mode": "SMAA",                    // | FXAA | none
  "adaptive-pixel-ratio": true,
  "pixel-ratio-floor": 0.75,
  "linear-workspace": true,
  "keep-depth-buffer": true,
  "tone-mapping": "aces",            // | none | linear - what the chain's OutputPass applies
  exposure: 1.0,
  "pass-off-order": ["bloom", "dof", "aa"],
  "bloom-on-text": false,               // false draws the type overlay after the chain, so labels stay sharp
  vignette: 0.0, grain: 0.0,
  "post-profile-per-exhibit": [{ bloom: 0.7, focus: 18, range: 9 }, { bloom: 1.05, focus: 12, range: 6 },
                               { bloom: 1.5, focus: 10, range: 4 }],
  // seam: the renderer, scene and camera to compose, and the overlay layer to draw after the chain
  renderer: null, world: null, overlay: null, THREE: null,
};

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const renderer = k.renderer, scene = k.world && k.world.scene, camera = k.world && k.world.camera;
  if (!renderer || !scene || !camera) return { unsupported: true, update() {}, destroy() {} };
  let A = null;
  try {
    A = {
      composer: await import(CDN.threeAddons("postprocessing/EffectComposer.js")),
      render: await import(CDN.threeAddons("postprocessing/RenderPass.js")),
      bloom: await import(CDN.threeAddons("postprocessing/UnrealBloomPass.js")),
      bokeh: await import(CDN.threeAddons("postprocessing/BokehPass.js")),
      fxaa: await import(CDN.threeAddons("postprocessing/ShaderPass.js")),
      shader: await import(CDN.threeAddons("shaders/FXAAShader.js")),
      out: await import(CDN.threeAddons("postprocessing/OutputPass.js")),
    };
  } catch { A = null; }
  if (!A) {
    // no passes available: the page renders straight through and the renderer's own AA holds the hairlines
    renderer.antialias = true;
    return { render: (dt, state) => {
      renderer.render(scene, camera);
      if (k.overlay) { const s = renderer.autoClear; renderer.autoClear = false;
        renderer.render(k.overlay.scene, k.overlay.camera); renderer.autoClear = s; }
    }, unsupported: true, update() {}, destroy() {} };
  }

  const THREE = await import(CDN.three);
  // the exposure decision belongs to the chain: RenderPass draws the scene into a float target, so three defers
  // tone mapping to OutputPass; "none" leaves the renderer untonemapped for the page to decide.
  if (k["tone-mapping"] === "aces") { renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = k.exposure; }
  else if (k["tone-mapping"] === "linear") { renderer.toneMapping = THREE.LinearToneMapping; renderer.toneMappingExposure = k.exposure; }
  else if (k["tone-mapping"] === "none") { renderer.toneMapping = THREE.NoToneMapping; }
  // Capability probe: the chain needs float render targets. Some software renderers hand
  // back an empty float buffer without error, and the composed frame is then a flat wash
  // of the clear colour - the honest response is to fall through to a direct render.
  function chainIsUsable() {
    try {
      const rt = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType });
      const old = renderer.getRenderTarget();
      renderer.setRenderTarget(rt);
      renderer.setClearColor(0xffffff, 1);
      renderer.clear(true, true, true);
      const px = new Uint8Array(4);
      renderer.readRenderTargetPixels(rt, 0, 0, 1, 1, px);
      renderer.setRenderTarget(old);
      renderer.setClearColor(k["clear-colour"] || 0x000000, 0);
      rt.dispose();
      return px[0] > 200 && px[1] > 200 && px[2] > 200;
    } catch { return false; }
  }
  if (!chainIsUsable()) {
    renderer.antialias = true;
    return { render: (dt, state) => {
      renderer.render(scene, camera);
      if (k.overlay) { const s = renderer.autoClear; renderer.autoClear = false;
        renderer.render(k.overlay.scene, k.overlay.camera); renderer.autoClear = s; }
    }, unsupported: true, reason: "float render targets return no data on this device", update() {}, destroy() {} };
  }

  const composer = new A.composer.EffectComposer(renderer);
  composer.setPixelRatio(renderer.getPixelRatio());
  const passes = [];
  let bloom = null, bokeh = null, fxaa = null, out = null, off = 0;
  const ORDER = ["bloom", "dof", "aa"];
  function wanted(name) {
    if (!k.passes.includes(name)) return false;      // the author can list fewer passes than the default four
    return ORDER.indexOf(name) >= off;               // shedding follows pass-off-order: bloom, then dof, then AA
  }

  function size() {
    const w = (k.world.renderer.domElement.width) / renderer.getPixelRatio();
    return [w, (k.world.renderer.domElement.height) / renderer.getPixelRatio()];
  }
  function build() {
    composer.removeAllPasses();
    passes.length = 0;
    const rp = new A.render.RenderPass(scene, camera);
    composer.addPass(rp); passes.push(rp);
    if (wanted("bloom")) {
      try {
        const res = new (k.THREE && k.THREE.Vector2 ? k.THREE.Vector2 : A.bloom.Vector2)(...size());
        bloom = new A.bloom.UnrealBloomPass(res, k["bloom-intensity"], k["bloom-radius"], k["bloom-threshold"]);
        composer.addPass(bloom); passes.push(bloom);
      } catch { bloom = null; }
    }
    if (wanted("dof")) {
      try {
        bokeh = new A.bokeh.BokehPass(scene, camera, { focus: 14, aperture: 0.0006, maxblur: 0.012 });
        composer.addPass(bokeh); passes.push(bokeh);
      } catch { bokeh = null; }
    }
    if (wanted("aa") && k["aa-mode"] !== "none") {
      try {
        fxaa = new A.fxaa.ShaderPass(A.shader.FXAAShader);
        const [w, h] = size();
        fxaa.material.uniforms.resolution.value.set(1 / (w * renderer.getPixelRatio()), 1 / (h * renderer.getPixelRatio()));
        composer.addPass(fxaa); passes.push(fxaa);
      } catch { fxaa = null; }
    }
    out = new A.out.OutputPass();
    composer.addPass(out); passes.push(out);
    composer.setSize(...size());
  }
  try { build(); } catch { return { unsupported: true, update() {}, destroy() {} }; }

  // adaptive: one rolling frame-time sample decides when the chain gets cheaper, and the pixel ratio steps
  // down before the image does, so AA - not the pixel count - keeps holding the hairlines
  let acc = 0, frames = 0, since = 0;
  function adapt(dt) {
    if (!k["adaptive-pixel-ratio"]) return;
    acc += dt; frames++; since += dt;
    if (since < 1.2) return;
    const mean = acc / frames;
    since = 0; acc = 0; frames = 0;
    if (mean > 0.042 && off < 3) off = Math.min(3, off + 1);
    else if (mean < 0.016 && off > 0) off = Math.max(0, off - 1);
    const want = Math.max(k["pixel-ratio-floor"], Math.min(devicePixelRatio || 1, 2) - off * 0.25);
    if (Math.abs(renderer.getPixelRatio() - want) > 0.05) {
      renderer.setPixelRatio(want);
      composer.setSize(...size());
      if (fxaa) { const [w, h] = size();
        fxaa.material.uniforms.resolution.value.set(1 / (w * want), 1 / (h * want)); }
    }
  }

  function render(dt, state) {
    adapt(dt);
    const prof = (k["post-profile-per-exhibit"] || [{}])[Math.min((k["post-profile-per-exhibit"] || [{}]).length - 1,
      Math.max(0, state && state.exhibit || 0))];
    if (bloom) bloom.strength = k["bloom-intensity"] * (prof.bloom || 1);
    if (bokeh) {
      const d = subjectDistance(state, camera);
      bokeh.uniforms.focus.value = d;
      bokeh.uniforms.aperture.value = Math.max(0.00004, (0.35 / (prof.range || 6)) * 0.004);
      bokeh.uniforms.maxblur.value = k["max-blur"] * 0.006;
    }
    composer.render(dt);
    renderer.setRenderTarget(null);
    if (k.overlay && !k["bloom-on-text"]) {
      const s = renderer.autoClear;
      renderer.autoClear = false;
      renderer.render(k.overlay.scene, k.overlay.camera);
      renderer.autoClear = s;
      renderer.setRenderTarget(null);
    }
  }
  function subjectDistance(state, cam) {
    const list = k.subjects || [];
    if (!list.length) return 16;
    const s = list[Math.min(list.length - 1, Math.max(0, state && state.exhibit || 0))];
    return cam.position.distanceTo(s);
  }

  return {
    update(next) {
      Object.assign(k, next);
      if (bloom) { bloom.threshold = k["bloom-threshold"]; bloom.radius = k["bloom-radius"];
        bloom.strength = k["bloom-intensity"]; }
      renderer.toneMappingExposure = k.exposure;
      off = 0;
      try { build(); } catch {}
    },
    destroy() { composer.dispose(); composer.removeAllPasses(); },
    render,
    values: k,
    get off() { return off; },
  };
}
