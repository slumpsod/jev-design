// library/features/shared-chrome-env-material/feature.js
// One chrome material, one painted reflection and one matte clay, shared by every object in a scene, so any of them
// can change skin without a new shader. The reflection is drawn here on a canvas (soft boxes and coloured bands), so
// nothing is downloaded. three.js (MIT). Described in library/sources/sites/twomuch.yaml (study only); code ours.
import { CDN, asset, HDRI } from "../../demo-kit/kit.js";
export const defaults = {
  "renderer": null,                        // needed to prepare the reflection
  "base-colour": "#ffffff", "metalness": 1, "roughness": 0.16, "env-intensity": 1.15,
  "env-image": "bands",                    // bands (drawn here) | studio | sky | sunset | night (the library's CC0 HDRIs)
  "env-resolution": 1024,
  "band-a": "#e2ff70", "band-b": "#68340e", "band-c": "#fc53ff", "band-d": "#2e7d5b", "band-strength": 0.8, "sky": "#f2f4f6", "floor": "#4b4d50",
  "clay-colour": "#c6c6c4", "matte-roughness": 0.82, "matte-env-intensity": 0.45,
  "iridescence": 1,                        // for the api.iridescent skin
};
export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs }, T = await import(CDN.three); if (!k.renderer) return { ok: false, update() {}, destroy() {} };
  const M = (o) => new T.MeshPhysicalMaterial(o), chrome = M({}), clay = M({ roughness: .8 }), tinted = new Map(), iridescent = M({ metalness: 1, roughness: .18, iridescence: 1, iridescenceIOR: 1.7, iridescenceThicknessRange: [120, 620] }), glass = M({ transparent: true, opacity: .28, roughness: .05, metalness: 0, envMapIntensity: 1.6, depthWrite: false, side: T.DoubleSide });
  let pm = null, made = ""; const cvs = document.createElement("canvas");
  function bands() {
    const W = cvs.width = k["env-resolution"], H = cvs.height = W / 2, x = cvs.getContext("2d"), g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, k.sky); g.addColorStop(.5, k.sky); g.addColorStop(.54, "#9ea1a5"); g.addColorStop(.72, k.floor); g.addColorStop(1, "#1c1d20"); x.fillStyle = g; x.fillRect(0, 0, W, H);
    x.globalAlpha = k["band-strength"]; x.filter = `blur(${W / 170}px)`; let s = 5; const r = () => (s = s * 16807 % 2147483647) / 2147483647, cols = [k["band-a"], k["band-c"], k["band-d"], "#9fd2ff", k["band-b"]];
    for (let i = 0; i < 22; i++) { x.fillStyle = i % 3 === 0 ? "#ffffff" : i % 3 === 1 ? "#26282b" : cols[(i / 3 | 0) % 5]; const px = r() * W, w = W * (.008 + r() * .05); x.save(); x.translate(px, H * (.25 + r() * .5)); x.rotate((r() - .5) * 1.1); x.fillRect(-w / 2, -H * .3, w, H * (.2 + r() * .5)); x.restore(); }
    x.fillStyle = "#fff"; for (const [a, b, w] of [[.12, .12, .2], [.6, .08, .26], [.86, .2, .1]]) { x.fillRect(a * W, b * H, w * W, H * .14); } x.globalAlpha = 1; x.filter = "none";
    const t = new T.CanvasTexture(cvs); t.colorSpace = T.SRGBColorSpace; t.mapping = T.EquirectangularReflectionMapping; return t;
  }
  async function env() {
    const key = JSON.stringify([k["env-image"], k["env-resolution"], k["band-a"], k["band-b"], k["band-c"], k["band-d"], k["band-strength"], k.sky, k.floor]); if (key === made) return; made = key;
    let t; if (HDRI[k["env-image"]]) { const { HDRLoader } = await import(CDN.threeAddons("loaders/HDRLoader.js")); t = await new HDRLoader().loadAsync(asset(HDRI[k["env-image"]])).catch(() => null); if (t) t.mapping = T.EquirectangularReflectionMapping; } t = t || bands();
    const p = new T.PMREMGenerator(k.renderer), was = pm; pm = p.fromEquirectangular(t); p.dispose(); t.dispose(); for (const m of [chrome, iridescent, glass]) { m.envMap = pm.texture; m.needsUpdate = true; } for (const m of tinted.values()) { m.envMap = pm.texture; m.needsUpdate = true; } was?.dispose();
  }
  function skin() { chrome.color.set(k["base-colour"]); chrome.metalness = k.metalness; chrome.roughness = k.roughness; chrome.envMapIntensity = iridescent.envMapIntensity = k["env-intensity"]; iridescent.iridescence = k.iridescence; clay.color.set(k["clay-colour"]); clay.roughness = k["matte-roughness"]; clay.envMapIntensity = k["matte-env-intensity"]; for (const m of tinted.values()) { m.roughness = m.userData.r ?? k.roughness; m.envMapIntensity = k["env-intensity"]; } }
  await env(); skin();
  const api = { ok: true, T, chrome, clay, iridescent, glass, tint(colour, roughness, metalness = 1, extra = {}) { const key = JSON.stringify([colour, roughness, metalness, extra]); if (!tinted.has(key)) { const m = M({ color: colour, metalness, roughness: roughness ?? k.roughness, envMap: pm.texture, envMapIntensity: k["env-intensity"], ...extra }); m.userData.r = roughness; tinted.set(key, m); } return tinted.get(key); },
    paint(object, material) { object.traverse((o) => { if (o.isMesh && !o.userData.keepSkin) o.material = material; }); },
    // skins(object): [its own materials, chrome, clay] as functions, ready for a collage piece
    skins(object, list = ["own", "clay"]) { const own = new Map(); object.traverse((o) => { if (o.isMesh) own.set(o, o.material); }); return list.map((n) => () => own.forEach((m, o) => { o.material = n === "own" || o.userData.keepSkin ? m : typeof n === "string" ? api[n] : n; })); },
    async update(n) { Object.assign(k, n); await env(); skin(); }, destroy() { pm?.dispose(); [chrome, clay, iridescent, glass, ...tinted.values()].forEach((m) => m.dispose()); } };
  return api;
}
