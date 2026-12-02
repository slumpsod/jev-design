// library/features/spark-arc-burst/feature.js
//
// A click throws a storm of sparks and a few electric arcs over the object, burning through both.
//
// Recipe (the YAML `how`): one Points object over a hand-written BufferGeometry, built once and reused,
// each point carrying aKind/aVel/aSeed/aSize/aWarm attributes rather than being told apart in code; one
// time uniform uT reset to 0 on the tap and driven to 1 over the burst clock. The vertex stage does the
// motion: dust drifts through a low-frequency curl noise with a buoyant lift and an outward kick, arcs
// get a high-frequency perpendicular kink inside a near-instant time-to-live. The fragment stage composites
// a bright core over a soft halo, ramped cool-white -> accent by the warmth attribute, additively and with
// depth testing off, so sparks behind the object still burn. Arcs are drawn as line geometry here (rather
// than as stretched points) because a line can streak along its own velocity, which is what the motion
// blur in the note asks for.
// Adapted from three.js examples webgl_points_sprites + webgl_line_continuous_shader (MIT, (c) three.js
// authors) for the attribute-per-point + hand-written ShaderMaterial pattern, and three's postprocessing
// package README for the additive-in-the-same-buffer render state (MIT, (c) the three.js authors). Written
// from the study notes in library/sources/sites/rolfjensen.yaml (study only: none of its code or model).
import { CDN, reducedMotion, coarsePointer } from "../../demo-kit/kit.js";

export const defaults = {
  "spark-count": 1200,
  "arc-count": 6,
  "arc-points": 120,
  life: 2.6,
  "arc-ttl": 0.12,
  "burst-radius": 1.5,
  spread: 2.5,
  "curl-frequency": 0.8,
  "buoyant-lift": 0.4,
  "arc-kink-frequency": 24,
  "arc-kink-amplitude": 0.18,
  "point-size-min": 1,
  "point-size-max": 5,
  "core-colour": "#F9F9F9",
  "warm-colour": "#B91C1C",
  "halo-alpha": 0.35,
  additive: true,
  "depth-test": false,
  "streak-scale": 2,
  "rearm-on-tap": true,
  "max-bursts": 1,
};

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const T3 = window.jevSteeredHero?.three, hero = window.jevSteeredHero;

  // ---- the no_webgl answer: css dots outwards and one zigzag path drawing itself
  if (!T3 || !hero?.scene) {
    const host = document.createElement("div");
    host.className = "jevs-still";
    host.style.cssText = "position:absolute;left:50%;top:50%;width:0;height:0;pointer-events:none;z-index:3";
    (root.querySelector(".pshg-stage") || root).appendChild(host);
    let dots = [];
    const fire = () => {
      dots.forEach((d) => d.remove()); dots = [];
      for (let i = 0; i < 10; i++) {
        const d = document.createElement("i");
        const a = (i / 10) * Math.PI * 2;
        d.style.cssText = `display:block;position:absolute;width:5px;height:5px;border-radius:50%;
          background:radial-gradient(circle,#f9f9f9 0,rgba(185,28,28,0) 70%);mix-blend-mode:screen;
          transform:translate(${Math.cos(a) * 8}px,${Math.sin(a) * 8}px);
          transition:transform ${k.life}s cubic-bezier(.16,1,.3,1),opacity ${k.life}s linear;opacity:0`;
        host.appendChild(d); dots.push(d);
        requestAnimationFrame(() => {
          d.style.transform = `translate(${Math.cos(a) * 120}px,${Math.sin(a) * 120}px)`; d.style.opacity = "1";
        });
      }
      requestAnimationFrame(() => dots.forEach((d) => (d.style.opacity = "0")));
    };
    const off0 = hero.canvas ? hero.canvas.addEventListener("pointerdown", fire) : null;
    return { update(n) { Object.assign(k, n); }, destroy() { host.remove(); off0; } };
  }

  const C = (hex) => new T3.Color(hex);
  const U = {
    uT: { value: 2 },                          // >1 means "no burst running"
    uLife: { value: k.life },
    uCore: { value: C(k["core-colour"]) },
    uWarm: { value: C(k["warm-colour"]) },
    uHalo: { value: k["halo-alpha"] },
    uCurl: { value: k["curl-frequency"] },
    uLift: { value: k["buoyant-lift"] },
    uSpread: { value: k.spread },
    uSizeMin: { value: k["point-size-min"] },
    uSizeMax: { value: k["point-size-max"] },
    uArcTtl: { value: k["arc-ttl"] / k.life },
    uKinkFreq: { value: k["arc-kink-frequency"] },
    uKinkAmp: { value: k["arc-kink-amplitude"] },
    uNow: { value: 0 },
  };

  // ---- one buffer, built once: dust as points, arcs as line segments
  const n = Math.max(16, Math.round(k["spark-count"]));
  const g = new T3.BufferGeometry();
  const pos = new Float32Array(n * 3), seed = new Float32Array(n * 3), vel = new Float32Array(n * 3);
  const sizer = new Float32Array(n), warm = new Float32Array(n), kind = new Float32Array(n);
  let rnd = 1234;
  const rr = () => ((rnd = (rnd * 1103515203) % 2147483647) / 2147483647);
  for (let i = 0; i < n; i++) {
    const a = rr() * Math.PI * 2, b = (rr() - 0.5) * Math.PI, r = k["burst-radius"] * (0.25 + rr() * 0.75);
    const dx = Math.cos(a) * Math.cos(b), dy = Math.sin(b), dz = Math.sin(a) * Math.cos(b);
    pos[i * 3] = dx * r; pos[i * 3 + 1] = dy * r; pos[i * 3 + 2] = dz * r;
    seed[i * 3] = rr(); seed[i * 3 + 1] = rr(); seed[i * 3 + 2] = rr();
    vel[i * 3] = dx * (0.4 + rr() * 0.8); vel[i * 3 + 1] = dy * (0.3 + rr() * 0.7) + 0.25; vel[i * 3 + 2] = dz * (0.4 + rr() * 0.8);
    sizer[i] = k["point-size-min"] + rr() * (k["point-size-max"] - k["point-size-min"]);
    warm[i] = rr();                                   // the temperature ramp: 0 cool core, 1 accent edge
    kind[i] = 0;
  }
  g.setAttribute("position", new T3.BufferAttribute(pos, 3));
  g.setAttribute("aSeed", new T3.BufferAttribute(seed, 3));
  g.setAttribute("aVel", new T3.BufferAttribute(vel, 3));
  g.setAttribute("aSize", new T3.BufferAttribute(sizer, 1));
  g.setAttribute("aWarm", new T3.BufferAttribute(warm, 1));
  g.setAttribute("aKind", new T3.BufferAttribute(kind, 1));

  const VERT = `
attribute vec3 aSeed; attribute vec3 aVel; attribute float aSize; attribute float aWarm; attribute float aKind;
uniform float uT, uNow, uCurl, uLift, uSpread, uSizeMin, uSizeMax, uArcTtl, uKinkFreq, uKinkAmp;
varying float vFade; varying float vWarm; varying float vCore;
vec3 jevNoise3(vec3 p) {                   // cheap three-axis noise standing in for curl noise at low frequency
  return vec3(sin(p.x*1.7+p.z*0.9)+sin(p.z*2.3-p.y*1.1), sin(p.y*1.9+p.x*1.3)+sin(p.x*0.7-p.z*1.7),
              sin(p.z*1.5+p.y*2.1)+sin(p.y*0.9-p.x*1.9)) * 0.5;
}
void main() {
  float p = clamp(uT, 0.0, 1.0);
  vec3 drift = jevNoise3(position * uCurl + vec3(uNow * 0.12, uNow * 0.07, uNow * 0.05)) * uCurl;
  vec3 mot = aVel * p * uSpread + drift * p + vec3(0.0, uLift * p * p, 0.0);
  vec3 q = position + mot;
  vWarm = aWarm;
  vCore = clamp(1.0 - p * 1.15, 0.0, 1.0);
  vFade = pow(1.0 - p, 1.15) * (0.6 + 0.4 * aSeed.x);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(q, 1.0);
  // screen-space streak without a post pass: a faster spark gets a longer sprite
  float speed = length(aVel * uSpread);
  gl_PointSize = max(1.0, aSize * (1.0 + speed * uSizeMax * 0.35 * (0.5 + vFade)));
}`;
  const FRAG = `
precision mediump float;
uniform vec3 uCore, uWarm; uniform float uHalo;
varying float vFade; varying float vWarm; varying float vCore;
void main() {
  vec2 uv = gl_PointCoord - 0.5;
  float d = length(uv) * 2.0;
  if (d > 1.0) discard;
  float halo = smoothstep(1.0, 0.0, d) * uHalo;
  float core = pow(max(0.0, 1.0 - d), 2.6);
  vec3 col = mix(uCore, uWarm, vWarm * 0.85 + (1.0 - vCore) * 0.25);
  float a = (core * 1.2 + halo) * vFade;
  gl_FragColor = vec4(col * (core * 2.2 + halo * 1.6), clamp(a, 0.0, 1.0));
}`.replace(/attribute aSizeT;/g, "");

  const mat = new T3.ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: FRAG,
    uniforms: U, transparent: true, blending: T3.AdditiveBlending, depthTest: k["depth-test"], depthWrite: false,
  });
  const pts = new T3.Points(g, mat);
  pts.renderOrder = 10;
  hero.scene.add(pts);

  // ---- the arcs: each one is a polyline of segments, kinked and lit inside a near-instant ttl
  const arcs = new T3.Group();
  const aN = Math.max(0, Math.round(k["arc-count"]));
  const segs = [];
  for (let a = 0; a < aN; a++) {
    const m2 = Math.max(8, Math.round(k["arc-points"]));
    const gg = new T3.BufferGeometry();
    const pa = new Float32Array((m2 - 1) * 2 * 3), pb = new Float32Array((m2 - 1) * 2 * 3);
    const run = new Float32Array((m2 - 1) * 2), arcid = new Float32Array((m2 - 1) * 2), seedA = new Float32Array((m2 - 1) * 2 * 3);
    const a0 = new T3.Vector3(rr() - 0.5, rr() - 0.3, rr() - 0.5).normalize().multiplyScalar(k["burst-radius"] * 0.6);
    const a1 = new T3.Vector3(rr() - 0.5, rr() - 0.1, rr() - 0.5).normalize().multiplyScalar(k["burst-radius"] * (1.1 + rr() * 0.6));
    let vi = 0;
    for (let i = 0; i < m2 - 1; i++) {
      for (let e = 0; e < 2; e++) {
        const t0 = i / (m2 - 1), t1 = (i + 1) / (m2 - 1);
        const t = e ? t1 : t0;
        const p = a0.clone().lerp(a1, t);
        pa[vi * 3] = a0.x; pa[vi * 3 + 1] = a0.y; pa[vi * 3 + 2] = a0.z;
        pb[vi * 3] = a1.x; pb[vi * 3 + 1] = a1.y; pb[vi * 3 + 2] = a1.z;
        run[vi] = t; arcid[vi] = a;
        seedA[vi * 3] = rr(); seedA[vi * 3 + 1] = rr(); seedA[vi * 3 + 2] = rr();
        vi++;
      }
    }
    gg.setAttribute("position", new T3.BufferAttribute(pa, 3));
    gg.setAttribute("aB", new T3.BufferAttribute(pb, 3));
    gg.setAttribute("aRun", new T3.BufferAttribute(run, 1));
    gg.setAttribute("aArc", new T3.BufferAttribute(arcid, 1));
    gg.setAttribute("aSeedA", new T3.BufferAttribute(seedA, 3));
    const am = new T3.ShaderMaterial({
      uniforms: { ...U, uArcIndex: { value: a }, uArcStart: { value: (a / Math.max(1, aN)) * 0.35 } },
      vertexShader: `
attribute vec3 aB; attribute float aRun; attribute float aArc; attribute vec3 aSeedA;
uniform float uT, uArcTtl, uKinkFreq, uKinkAmp, uArcStart; uniform float uArcIndex;
varying float vA; varying float vWarmA;
void main() {
  float age = uT - uArcStart;
  float live = step(0.0, age) * (1.0 - step(uArcTtl, age));
  vec3 dir = aB - position;
  float L = max(0.001, length(dir));
  vec3 tg = dir / L;
  vec3 side = normalize(cross(tg, vec3(0.0, 0.0, 1.0)) + vec3(0.001, 0.0, 0.0));
  float kink = sin((aRun + aSeedA.x) * uKinkFreq * 6.2831 + aArc * 2.1) * uKinkAmp * (0.35 + 0.65 * sin(aRun * 3.1415));
  vec3 p = mix(position, aB, aRun) + side * kink + tg * aSeedA.y * 0.08;
  vA = live * (1.0 - abs(aRun - 0.5) * 0.8);
  vWarmA = aSeedA.z;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`,
      fragmentShader: `
uniform vec3 uCore, uWarm; varying float vA; varying float vWarmA;
void main() { gl_FragColor = vec4(mix(uCore, uWarm, vWarmA * 0.7), vA); }`,
      transparent: true, blending: T3.AdditiveBlending, depthTest: k["depth-test"], depthWrite: false,
    });
    const line = new T3.LineSegments(gg, am);
    line.renderOrder = 11;
    arcs.add(line);
    segs.push({ line, geo: gg, mat: am });
  }
  hero.scene.add(arcs);

  // ---- the tap arms one clock; a burst never allocates
  const canvas = hero.canvas;
  let clock = 2;
  let running = false;
  const arm = (e) => {
    window.jevSparkTaps = (window.jevSparkTaps || 0) + 1;
    if (reducedMotion) return;                       // the reduced-motion answer is one held static frame
    if (!k["rearm-on-tap"] && U.uT.value < 1) return;
    clock = 0; running = true;
    U.uT.value = 0;
    root.dispatchEvent(new CustomEvent("spark:burst", { bubbles: true }));
  };
  canvas?.addEventListener("pointerdown", arm, false);
  window.jevSparkBurst = { uT: U.uT, uniforms: U, points: pts, arcs, get running() { return running; } };
  const off = (hero.addFrameTask || hero.api?.addFrameTask)?.((t, dt) => {
    U.uNow.value = t;
    if (running) {
      clock += dt / Math.max(0.2, k.life);
      if (clock >= 1.001) { running = false; clock = 2; }
      U.uT.value = clock;
    }
  });

  // reduced motion: one static frame at about a third of the burst, dimmed, no clock
  if (reducedMotion) {
    running = false;
    U.uT.value = 0.34;
    U.uHalo.value = k["halo-alpha"] * 0.5;
  }

  return {
    update(nn) {
      const kk = { ...defaults, ...nn };
      Object.assign(k, kk);
      U.uLife.value = k.life; U.uCurl.value = k["curl-frequency"]; U.uLift.value = k["buoyant-lift"];
      U.uSpread.value = k.spread; U.uSizeMin.value = k["point-size-min"]; U.uSizeMax.value = k["point-size-max"];
      U.uArcTtl.value = Math.max(0.01, k["arc-ttl"]) / k.life; U.uKinkFreq.value = k["arc-kink-frequency"];
      U.uKinkAmp.value = k["arc-kink-amplitude"]; U.uCore.value = C(k["core-colour"]); U.uWarm.value = C(k["warm-colour"]);
      U.uHalo.value = k["halo-alpha"];
      pts.material.blending = k.additive ? T3.AdditiveBlending : T3.NormalBlending;
      pts.material.depthTest = k["depth-test"];
      for (const s of segs) { s.line.material.depthTest = k["depth-test"]; }
    },
    destroy() {
      canvas?.removeEventListener("pointerdown", arm);
      off?.();
      pts.geometry.dispose?.(); pts.material.dispose?.();
      hero.scene?.remove(pts);
      for (const s of segs) { s.geo.dispose?.(); s.mat.dispose?.(); }
      arcs.parent?.remove(arcs); arcs.clear?.();
    },
  };
}
