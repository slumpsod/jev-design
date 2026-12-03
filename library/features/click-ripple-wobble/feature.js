// library/features/click-ripple-wobble/feature.js
//
// Touch the object and its skin answers: a ring runs out across the real surface from the point you hit, and the whole
// thing shivers like something soft. Up to four touches run at once. It patches the object's own materials, so its
// texture and its light stay. Needs pointer-steered-glb-hero's api. three.js (MIT). Described in
// library/sources/sites/rolfjensen.yaml (study only); this code is ours.
import { reducedMotion } from "../../demo-kit/kit.js";

export const defaults = {
  "hero": null, "target": null,       // the hero's api; the element that listens (its box)
  "trigger": "press",                 // press | hover (ripples as you cross it) | manual
  "life": 2.2, "ring-speed": 1.4,     // s; object heights a second
  "ring-amplitude": 0.05, "ring-width": 0.07, "ring-count": 3, "ring-decay": 1.8,
  "wobble-amplitude": 0.03, "wobble-frequency": 7, "wobble-speed": 9,
  "push": 0.12,                       // dent under the finger
  "shade-crest": 0.5, "crest-colour": "#ffffff",
  "max-rings": 4,
};
const FN = `uniform vec4 uRip[4];uniform vec4 uRs;uniform vec4 uRw;uniform vec3 uRk;varying float vRip;
float ripAt(vec3 w){float a=0.;for(int i=0;i<4;i++){float t=uRip[i].w;if(t<0.)continue;float d=distance(w,uRip[i].xyz)/uRw.w,e=pow(max(0.,1.-t/uRs.x),uRs.w),x=(d-t*uRs.y)/uRs.z;
a+=uRk.x*e*exp(-x*x*.6/(uRk.y*uRk.y))*cos(x*3.14159)*smoothstep(0.,.12,t);a-=uRk.z*exp(-d*d*60.)*exp(-t*5.)*cos(t*16.);}return a;}
float wob(vec3 w){float a=0.;for(int i=0;i<4;i++){float t=uRip[i].w;if(t<0.)continue;a+=uRw.x*pow(max(0.,1.-t/uRs.x),2.)*smoothstep(0.,.06,t)*sin(dot(w-uRip[i].xyz,vec3(.7,1.,.4))/uRw.w*uRw.y-t*uRw.z);}return a;}`;

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs }, h = k.hero; if (!h?.ok) return { update() {}, hit() {}, hitAt() {}, destroy() {} };
  const T = h.T, N = 4, U = { uRip: { value: Array.from({ length: N }, () => new T.Vector4(0, 0, 0, -1)) }, uRs: { value: new T.Vector4() }, uRw: { value: new T.Vector4() }, uRc: { value: new T.Color() }, uRk: { value: new T.Vector3() } }, live = Array.from({ length: N }, () => ({ t: 1e9, local: new T.Vector3() })), ac = new AbortController(); let next = 0;
  // the height is sampled at two neighbours as well, so the light on the ring is right and not only its outline
  const un = h.patch({ id: "ripple", uniforms: U, vertexHead: FN, normal: "{vec3 rw=(modelMatrix*vec4(position,1.)).xyz;float e=uRw.w*.012;vec3 n=normalize(mat3(modelMatrix)*objectNormal),t1=normalize(cross(n,abs(n.y)<.9?vec3(0.,1.,0.):vec3(1.,0.,0.))),t2=cross(n,t1);float a0=ripAt(rw)+wob(rw),a1=ripAt(rw+t1*e)+wob(rw+t1*e),a2=ripAt(rw+t2*e)+wob(rw+t2*e);vec3 wn=normalize(n-(t1*(a1-a0)+t2*(a2-a0))*uRw.w/e);objectNormal=normalize(transpose(mat3(modelMatrix))*wn);}", displace: "{vec3 rw=(modelMatrix*vec4(transformed,1.)).xyz;float ra=ripAt(rw);vRip=ra/max(.0001,uRk.x);transformed+=normalize(normal)*(ra+wob(rw))*uRw.w/length(modelMatrix[0].xyz);}", fragmentHead: "varying float vRip;uniform vec3 uRc;", fragment: [["#include <emissivemap_fragment>", "totalEmissiveRadiance+=uRc*clamp(vRip,0.,1.);"]] });
  function set() { U.uRs.value.set(k.life, k["ring-speed"], Math.max(.005, k["ring-width"]), k["ring-decay"]); U.uRk.value.set(k["ring-amplitude"], Math.max(.3, k["ring-count"] * .5), k.push); U.uRc.value.set(k["crest-colour"]).multiplyScalar(k["shade-crest"]); } set();
  function hit(p) { if (!p || reducedMotion) return; const s = live[next % Math.max(1, Math.min(N, k["max-rings"]))]; next++; s.t = 0; s.local.copy(h.pivot.worldToLocal(p.clone())); h.box.dispatchEvent(new CustomEvent("ripple", { bubbles: true, detail: { point: p } })); }
  const off = h.onFrame(dt => { U.uRw.value.set(k["wobble-amplitude"], k["wobble-frequency"], k["wobble-speed"], h.viewHeight * .6); live.forEach((s, i) => { s.t += dt; const w = U.uRip.value[i]; if (s.t < k.life) { const p = h.pivot.localToWorld(s.local.clone()); w.set(p.x, p.y, p.z, s.t); } else w.w = -1; }); });
  const el = k.target || h.box, on = (n, f) => el.addEventListener(n, f, { signal: ac.signal, passive: true }); let lastHover = 0, down = null; on("pointerdown", e => { down = [e.clientX, e.clientY]; }); on("pointerup", e => { if (k.trigger === "press" && down && Math.hypot(e.clientX - down[0], e.clientY - down[1]) < 8) { const x = h.hit(e.clientX, e.clientY); if (x) hit(x.point); } down = null; }); on("pointermove", e => { if (k.trigger !== "hover" || performance.now() - lastHover < 260) return; const x = h.hit(e.clientX, e.clientY); if (x) { lastHover = performance.now(); hit(x.point); } });
  return { hit, hitAt(x, y) { const q = h.hit(x, y); if (q) hit(q.point); return !!q; }, update(n) { Object.assign(k, n); set(); }, destroy() { ac.abort(); off(); un(); } };
}
