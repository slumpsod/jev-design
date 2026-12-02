// library/features/pointer-proximity-surface-glow/feature.js
//
// The pointer is a lamp. Where its ray meets the scene, the surfaces within reach light up, and the light stays a moment
// where it has been, so sweeping across leaves a trail that cools. A press sends a ring of light out along the surface.
// It adds to materials you already have (shader patch, one uniform set), so it costs no extra lights or draws.
// Builds in scene-timeline-scroll-rig's world (pass rig). three.js (MIT); code ours.
import { CDN, reducedMotion } from "../../demo-kit/kit.js";

export const defaults = {
  "rig": null, "materials": [], "meshes": [],   // meshes may be a function; they are what the pointer lands on
  "radius": 1.5, "strength": 0.9, "colour": "#a9c8ff", "hot-colour": "#ffffff", "falloff": 2,
  "trail": 0.8,                       // s a place takes to cool
  "ease": 9, "facing": 0.5,           // facing: how much surfaces turned away are spared
  "pattern": "smooth",                // smooth | veins | dots | bands
  "pattern-scale": 4,
  "ring": true, "ring-speed": 5, "ring-width": 0.35, "ring-strength": 1.4, "ring-reach": 7,
  "idle": true, "idle-path": 1.6,     // with no pointer (a phone, a screen nobody touches) it wanders by itself
};
const TRAIL = 8;
export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs }, g = k.rig; if (!g?.ok) return { update() {}, destroy() {}, ring() {} }; const T = g.T, pts = Array.from({ length: TRAIL }, () => new T.Vector4(0, -99, 0, 0)), U = { gP: { value: pts }, gC: { value: new T.Color() }, gH: { value: new T.Color() }, gR: { value: 1 }, gS: { value: 1 }, gF: { value: 2 }, gN: { value: .5 }, gM: { value: 0 }, gK: { value: 4 }, gRing: { value: new T.Vector4(0, 0, 0, -1) }, gRs: { value: new T.Vector2(1, .3) } }, done = new Set(), was = new Map(); let dead = false, at = null, strength = 0, push = 0, ringT = -1, ringAt = new T.Vector3(), away = 9;
  function patch(m) { if (done.has(m)) return; done.add(m); const old = m.onBeforeCompile; was.set(m, old); m.onBeforeCompile = (s, r) => { old?.call(m, s, r); Object.assign(s.uniforms, U); s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vGw;varying vec3 vGn;").replace("#include <project_vertex>", "#include <project_vertex>\n{vec4 gw=vec4(transformed,1.);\n#ifdef USE_INSTANCING\ngw=instanceMatrix*gw;\n#endif\nvGw=(modelMatrix*gw).xyz;vGn=normalize(mat3(modelMatrix)*objectNormal);}"); s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>
varying vec3 vGw,vGn;uniform vec4 gP[${TRAIL}];uniform vec3 gC,gH;uniform float gR,gS,gF,gN,gM,gK;uniform vec4 gRing;uniform vec2 gRs;
float ghs(vec3 p){p=fract(p*.3183+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}float gns(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(ghs(i),ghs(i+vec3(1,0,0)),f.x),mix(ghs(i+vec3(0,1,0)),ghs(i+vec3(1,1,0)),f.x),f.y),mix(mix(ghs(i+vec3(0,0,1)),ghs(i+vec3(1,0,1)),f.x),mix(ghs(i+vec3(0,1,1)),ghs(i+vec3(1,1,1)),f.x),f.y),f.z);}
float gsum(vec3 p,vec3 n){float s=0.;for(int i=0;i<${TRAIL};i++){vec3 d=gP[i].xyz-p;float l=length(d);float a=pow(max(0.,1.-l/gR),gF)*gP[i].w;a*=mix(1.,clamp(dot(n,d/max(l,.001))*.6+.7,0.,1.),gN);s=max(s,a);}return s;}`).replace("#include <opaque_fragment>", `{float gl=gsum(vGw,vGn);float gx=1.;if(gM>2.5)gx=smoothstep(.2,.5,abs(fract(vGw.y*gK)-.5));else if(gM>1.5){vec3 q=fract(vGw*gK)-.5;gx=smoothstep(.36,.26,length(q))*1.3;}else if(gM>.5)gx=.2+1.6*smoothstep(.1,.0,abs(gns(vGw*gK)-.5))+.8*smoothstep(.07,.0,abs(gns(vGw*gK*2.3+4.)-.5));float ri=0.;if(gRing.w>=0.){float dd=abs(distance(vGw,gRing.xyz)-gRing.w)/max(.01,gRs.y);ri=exp(-dd*dd)*gRs.x;}outgoingLight+=mix(gC,gH,smoothstep(.45,1.,gl))*gl*gS*gx+gH*ri;}\n#include <opaque_fragment>`); }; const key = m.customProgramCacheKey?.bind(m); m.customProgramCacheKey = () => (key ? key() : "") + "|glow" + (old || "").toString().length; m.needsUpdate = true; }
  const meshes = () => typeof k.meshes === "function" ? k.meshes() : k.meshes, ac = new AbortController(); function ring(p) { if (!k.ring || reducedMotion) return; ringAt.copy(p); ringT = 0; } g.box.addEventListener("pointerdown", () => { const h = g.cast(meshes(), false); if (h) ring(h.point); }, { signal: ac.signal });
  function set() { (typeof k.materials === "function" ? k.materials() : k.materials).forEach(patch); U.gC.value.set(k.colour); U.gH.value.set(k["hot-colour"]); U.gR.value = k.radius; U.gF.value = k.falloff; U.gN.value = k.facing; U.gM.value = ["smooth", "veins", "dots", "bands"].indexOf(k.pattern); U.gK.value = k["pattern-scale"]; }
  const aim = new T.Vector3();
  const un = g.onFrame((dt, t) => { if (dead) return; const M = meshes(); let h = g.cast(M, false), on = !!h; if (h) { aim.copy(h.point); away = 0; } else { away += dt; if (k.idle && away > 2.5 && M.length) { const ox = g.pointer.x, oy = g.pointer.y, q = reducedMotion ? 0 : t * k["idle-path"] * .45; g.pointer.set(Math.sin(q) * .62, Math.sin(q * 1.7 + .6) * .4); h = g.cast(M, false); g.pointer.set(ox, oy); if (h) { aim.copy(h.point); on = true; } } } if (on && !at) { at = aim.clone(); } if (at) at.lerp(aim, reducedMotion ? 1 : 1 - Math.exp(-dt * k.ease)); strength += ((on ? 1 : 0) - strength) * (1 - Math.exp(-dt * 5)); if (at) { pts[0].set(at.x, at.y, at.z, strength); push -= dt; if (push <= 0 && k.trail > 0) { push = k.trail / (TRAIL - 1) * .55; for (let i = TRAIL - 1; i > 0; i--) pts[i].copy(pts[i - 1]); } for (let i = 1; i < TRAIL; i++) pts[i].w = k.trail > 0 ? Math.max(0, pts[i].w - dt / k.trail) : 0; } U.gS.value = k.strength; if (ringT >= 0) { ringT += dt; const r = ringT * k["ring-speed"]; U.gRing.value.set(ringAt.x, ringAt.y, ringAt.z, r); U.gRs.value.set(k["ring-strength"] * Math.max(0, 1 - r / k["ring-reach"]), k["ring-width"]); if (r > k["ring-reach"]) { ringT = -1; U.gRing.value.w = -1; } } });
  set(); return { ring, get at() { return at; }, update(n) { Object.assign(k, n); set(); }, destroy() { dead = true; un(); ac.abort(); was.forEach((f, m) => { m.onBeforeCompile = f; m.needsUpdate = true; }); } };
}
