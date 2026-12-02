// library/features/material-chrome-morph/feature.js
//
// The object changes what it is made of, from the place you touched: a metal front runs out over the surface with a
// bright, uneven edge and the old texture goes under it. Press again and it goes back. Chrome, gold, glass-black, or
// anything the colour, roughness and metalness say. Patches the object's own materials, so shape, light and normal
// detail stay. Needs pointer-steered-glb-hero's api. three.js (MIT). Described in library/sources/sites/rolfjensen.yaml
// (study only); this code is ours.
import { reducedMotion } from "../../demo-kit/kit.js";

export const defaults = {
  "hero": null, "target": null,
  "trigger": "press",                // press | hover-hold (while the pointer is on it) | manual
  "start": "as-is",                  // as-is | changed
  "colour": "#e6e8ee", "colour-list": [],   // a list steps through on every press
  "roughness": 0.06, "metalness": 1,
  "in-time": 1.6, "out-time": 1.1,
  "front": "from-point",             // from-point | sweep-up | all-over
  "edge": 0.06, "edge-noise": 0.14, "edge-glow": 1.6, "edge-colour": "#ffffff",
  "keep-texture": 0,                 // how much of the old colour stays in the metal
  "reversible": true, "flip-turn": 0, // throws the object round as it changes
};
const HEAD = `uniform vec3 uMp,uMe,uMc,uMo,uMg;uniform vec4 uMs;uniform float uMk,uMm;uniform vec2 uMf;
float mh(vec3 p){return fract(sin(dot(p,vec3(127.1,311.7,74.7)))*43758.5);}
float mn(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(mix(mh(i),mh(i+vec3(1,0,0)),f.x),mix(mh(i+vec3(0,1,0)),mh(i+vec3(1,1,0)),f.x),f.y),mix(mix(mh(i+vec3(0,0,1)),mh(i+vec3(1,0,1)),f.x),mix(mh(i+vec3(0,1,1)),mh(i+vec3(1,1,1)),f.x),f.y),f.z);}
vec2 metal(vec3 w){if(uMm>1.5)return vec2(uMk,0.);float d=uMm>.5?(w.y-uMp.y)/uMe.z:distance(w,uMp)/uMe.z;d+=(mn(w*5.)+.5*mn(w*13.)-.75)*uMe.y;float x=uMk*(2.3+uMe.y*2.)-.15-uMe.y-d;return vec2(smoothstep(-uMe.x,uMe.x,x),exp(-x*x/(uMe.x*uMe.x*.5+1e-5))*step(.002,uMk)*step(uMk,.998));}
`;
export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs }, h = k.hero; if (!h?.ok) return { update() {}, toggle() {}, destroy() {} }; const T = h.T, ac = new AbortController(), local = new T.Vector3(), list = () => k["colour-list"].length ? k["colour-list"] : [k.colour];
  const U = { uMp: { value: new T.Vector3() }, uMk: { value: 0 }, uMm: { value: 0 }, uMe: { value: new T.Vector3() }, uMc: { value: new T.Color() }, uMo: { value: new T.Color() }, uMg: { value: new T.Color() }, uMs: { value: new T.Vector4() }, uMf: { value: new T.Vector2(1, 0) } };
  const un = h.patch({ id: "metal", uniforms: U, fragmentHead: HEAD, fragment: [["#include <color_fragment>", "vec2 mtl=metal(vHeroW);diffuseColor.rgb=mix(diffuseColor.rgb,mix(uMo,uMc,uMf.x)*mix(vec3(1.),diffuseColor.rgb,uMs.z),mtl.x);"], ["#include <roughnessmap_fragment>", "roughnessFactor=mix(roughnessFactor,uMs.x,mtl.x);"], ["#include <metalnessmap_fragment>", "metalnessFactor=mix(metalnessFactor,uMs.y,mtl.x);"], ["#include <emissivemap_fragment>", "totalEmissiveRadiance+=uMg*mtl.y*uMs.w;"]] });
  let on = k.start === "changed", v = on ? 1 : 0, ci = 0, cross = 1;
  function set() { U.uMm.value = ["from-point", "sweep-up", "all-over"].indexOf(k.front); U.uMs.value.set(Math.max(.02, k.roughness), k.metalness, k["keep-texture"], k["edge-glow"]); U.uMg.value.set(k["edge-colour"]); U.uMc.value.set(list()[ci % list().length]); } set();
  function toggle(p) { if (p) local.copy(h.pivot.worldToLocal(p.clone())); else local.set(0, 0, 0); if (on && ci < list().length - 1) { U.uMo.value.copy(U.uMc.value); ci++; U.uMc.value.set(list()[ci]); cross = reducedMotion ? 1 : 0; } else if (!on || k.reversible) { on = !on; if (on) { ci = 0; U.uMc.value.set(list()[0]); cross = 1; } } if (k["flip-turn"] && !reducedMotion) h.throwBy(k["flip-turn"]); h.box.dispatchEvent(new CustomEvent("metal", { bubbles: true, detail: { on, colour: list()[ci] } })); }
  const off = h.onFrame(dt => { const d = dt / Math.max(.05, on ? k["in-time"] : k["out-time"]); v = reducedMotion ? +on : Math.max(0, Math.min(1, v + (on ? d : -d))); cross = Math.min(1, cross + dt / Math.max(.05, k["in-time"] * .6)); U.uMf.value.x = cross * cross * (3 - 2 * cross); U.uMk.value = v * v * (3 - 2 * v); const p = h.pivot.localToWorld(local.clone()), sc = h.viewHeight * .6; if (U.uMm.value === 1) p.y = h.pivot.position.y - sc * .7; U.uMp.value.copy(p); U.uMe.value.set(Math.max(.004, k.edge), k["edge-noise"], sc); });
  const el = k.target || h.box, L = (n, f) => el.addEventListener(n, f, { signal: ac.signal, passive: true }); let down = null; L("pointerdown", e => { down = [e.clientX, e.clientY]; }); L("pointerup", e => { if (k.trigger === "press" && down && Math.hypot(e.clientX - down[0], e.clientY - down[1]) < 8) { const x = h.hit(e.clientX, e.clientY); if (x) toggle(x.point); } down = null; }); L("pointermove", e => { if (k.trigger !== "hover-hold") return; const x = h.hit(e.clientX, e.clientY); if (!!x !== on) { if (x) local.copy(h.pivot.worldToLocal(x.point.clone())); on = !!x; } });
  return { toggle, get on() { return on; }, update(n) { Object.assign(k, n); set(); }, destroy() { ac.abort(); off(); un(); } };
}
