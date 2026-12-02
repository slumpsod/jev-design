// library/features/material-chrome-morph/feature.js
//
// A second tap changes what the object is made of: painted surface slides into polished metal, then back.
//
// Recipe (the YAML `how`): one boolean state damped per frame - Pe += (target - Pe) * (in-speed | out-speed),
// frame-normalised so a slow machine does not take twice as long - driving each shared material's color/roughness/
// metalness/envMapIntensity/clearcoat/reflectivity toward the chrome targets while its map/normalMap/roughnessMap/
// aoMap are dropped. Nothing is swapped in: the same materials keep their shape, so the change reads as one
// object changing state. Adapted from three.js src/renderers/shaders/ShaderLib/meshphysical.glsl.js (MIT, (c)
// three.js authors) for the material properties this drives, and from three's own examples webgl_materials_
// variations (MIT, (c) three.js authors) for the clearcoat/envMapIntensity pairing. Written from the study
// notes in library/sources/sites/rolfjensen.yaml (study only: none of its code or model is used).
import { reducedMotion } from "../../demo-kit/kit.js";

export const defaults = {
  "state-trigger": "click",                 // | hover | scroll-progress | keyboard-key
  "in-speed": 0.045,
  "out-speed": 0.09,
  "chrome-metalness": 1,
  "chrome-roughness": 0.05,
  "chrome-env-intensity": 3,
  "chrome-clearcoat": 1,
  "chrome-colour": "#DCDEDD",
  "env-source": "scene-hdri",               // | page-backdrop-cube | none
  "clear-texture-maps": true,
  "keep-normal-map": false,
  "crossfade-second-model": "",             // a separately authored chrome cut to cross-fade with
  reversible: true,
  "painted-env-intensity": 0.4,
};

const dampFactor = (f, dt) => 1 - Math.pow(Math.max(1e-4, 1 - Math.min(1, Math.max(0, f))), dt * 60);

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const hero = window.jevSteeredHero, T3 = hero?.three;
  const mats = (hero?.materials || []).filter((m) => m && "metalness" in m);

  const keep = mats.map((m) => ({                            // the painted state, remembered per material
    colour: m.color.clone(), map: m.map || null, normalMap: m.normalMap || null,
    roughnessMap: m.roughnessMap || null, aoMap: m.aoMap || null,
    metalness: m.metalness, roughness: m.roughness, envMapIntensity: m.envMapIntensity ?? 0.5,
    clearcoat: "clearcoat" in m ? m.clearcoat : null,
    reflectivity: "reflectivity" in m ? m.reflectivity : null,
  }));
  const chromeC = T3 ? new T3.Color(k["chrome-colour"]) : null;
  let target = 0, P = 0, off = null, handlers = [], secondModel = null, secondMat = null;

  const envIntensity = () => (k["env-source"] === "none" ? 0 : k["chrome-env-intensity"]);
  const apply = (p) => {                     // one pass of the chase; called only while the value is moving
    if (!T3) return;                         // the no_webgl answer belongs to the hero: nothing to damp here
    const e = T3.MathUtils.lerp;
    for (let i = 0; i < mats.length; i++) {
      const m = mats[i], kp = keep[i];
      m.metalness = e(kp.metalness, k["chrome-metalness"], p);
      m.roughness = e(kp.roughness, k["chrome-roughness"], p);
      m.envMapIntensity = e(kp.envMapIntensity, envIntensity(), p);
      if (kp.clearcoat != null) m.clearcoat = e(kp.clearcoat, k["chrome-clearcoat"], p);
      if (kp.reflectivity != null) m.reflectivity = e(kp.reflectivity, 1, p);
      if (T3.Color) {
        m.color.copy(kp.colour).lerp(chromeC, p);
      }
      if (k["clear-texture-maps"]) {
        const drop = p > 0.15;
        m.map = drop ? null : kp.map;
        m.roughnessMap = drop ? null : kp.roughnessMap;
        m.aoMap = drop ? null : kp.aoMap;
        // keep-normal-map decides whether the relief survives the material change; the other maps always go
        m.normalMap = (drop && !k["keep-normal-map"]) ? null : kp.normalMap;
      }
      m.needsUpdate = false;                // value-only changes; the program is untouched
    }
    if (secondModel) {                      // the cross-fade path: two cuts, two opacities, one progress
      secondModel.visible = p > 0.02;
      secondModel.traverse((o) => { if (o.material) { o.material.opacity = p; o.material.transparent = true; } });
      for (const m of mats) { m.transparent = true; m.opacity = 1 - p; }
    }
    if (secondMat) secondMat.envMapIntensity = envIntensity();
  };

  if (k["crossfade-second-model"] && hero?.scene) {          // an authored chrome cut, loaded once, faded with the same p
    try {
      const { CDN } = await import("../../demo-kit/kit.js");
      const { GLTFLoader } = await import(CDN.threeAddons("loaders/GLTFLoader.js"));
      const cut = await new Promise((res, rej) => new GLTFLoader().load(k["crossfade-second-model"], res, undefined, rej));
      secondModel = cut.scene;
      secondModel.traverse((o) => { if (o.isMesh) { secondMat = o.material; o.material.transparent = true; o.material.opacity = 0; } });
      hero.scene.add(secondModel);
    } catch { secondModel = null; }
  }

  if (reducedMotion) {                                    // the YAML's answer: states are instant, the chase is not
    const set = () => apply(target);
    const wake = () => { target = target ? 0 : 1; set(); };
    const el = hero?.canvas || root;
    el.addEventListener?.("click", wake);
    return { update(n) { Object.assign(k, n); set(); }, destroy() { el.removeEventListener?.("click", wake); apply(0); } };
  }

  const on = (t, n2, f, o) => { t.addEventListener(n2, f, o); handlers.push([t, n2, f, o]); };
  const arm = () => { target = target ? 0 : 1; root.dispatchEvent(new CustomEvent("chrome:state", { detail: { chrome: !!target }, bubbles: true })); };
  const trig = k["state-trigger"];
  if (trig === "click") on(hero?.canvas || root, "pointerdown", arm, false);
  else if (trig === "hover") on(hero?.canvas || root, "pointerover", arm, false);
  else if (trig === "keyboard-key") on(window, "keydown", (e2) => { if (["c", "C", "m", "M"].includes(e2.key)) arm(); }, false);
  else if (trig === "scroll-progress") on(window, "scroll", () => { const p = window.scrollY / Math.max(1, document.body.scrollHeight - window.innerHeight); const want = p > 0.35 ? 1 : 0; if (want !== target) { target = want; } }, false);

  if (off === null && (hero?.addFrameTask || hero?.api?.addFrameTask)) {
    off = (hero.addFrameTask || hero.api.addFrameTask)((t, dt) => {
      const f = dampFactor(target > P ? k["in-speed"] : k["out-speed"], dt);
      const before = P;
      P += (target - P) * f;
      if (Math.abs(P - target) < 0.0015) P = target;
      if (P !== before) apply(P);
    });
  }

  return {
    update(n) {
      Object.assign(k, { ...defaults, ...n });
      apply(P);
    },
    destroy() {
      off?.();
      for (const [t, n2, f, o] of handlers) t.removeEventListener(n2, f, o);
      apply(0);
      for (const m of mats) { m.onBeforeCompile = m.onBeforeCompile || (() => {}); }
    },
  };
}
