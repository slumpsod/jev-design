// library/features/rigid-body-collision-swarm/feature.js
//
// The act where the scene comes apart: N copies of one object become rigid bodies in one shared world - gravity,
// damping, an optional floor and walls at the bounds - and every frame copies each body into its mesh, the
// orientation slerped so the pile turns as if it has weight. An impulse arrives from a point in the scene, bodies
// knock into each other (a knock can be heard, one per contact cooldown), and a long sine drift walks the whole
// gravity vector over, so debris leaves slowly instead of piling up. The integrator is our own, written from the
// behaviour the study records in library/sources/sites/noomo.yaml (gravity (0,2,0), solver.iterations 5,
// linearDamping .65, impulse 1.5); no physics library is vendored, so every number here is ours. three.js from
// the kit's pinned CDN; the collision sound is synthesised unless the page supplies a file.
import { CDN, reducedMotion } from "../../demo-kit/kit.js";

export const defaults = {
  "rig": null,                              // scene-timeline-scroll-rig: the world the bodies live in
  "count": 40, "model": "box",              // box | sphere | (api.model(mesh) for the page's own geometry)
  "spawn-band": [7000, 10000], "auto-spawn": true,   // scroll px that owns the act, or call api.spawn()
  "spawn-at": [3.5, 1.5, -1], "spawn-offset": 5, "cluster-scale": 12.5, "base-size": 0.6,
  "scale-jitter": [0.95, 0.8, 0.75, 0.6],
  "mass": 0.5, "linear-damping": 0.65, "angular-damping": 0.1,
  "gravity": [0, 2, 0], "solver-iterations": 5, "quaternion-lerp": 0.4,
  "floor": "none",                          // none | plane | box
  "bounds": [-20, -20, -20, 20, 20, 20],
  "impulse": 1.5, "self-collide": true,
  "contact-sound": "", "contact-cooldown": 0.12, "max-contacts-per-frame": 3,
  "drift-time": 15, "drift-easing": "sine.inOut",
  "shadows": false, "half-when-slow": true, "dispose-offscreen": true,
  "debug-wire": false, "seed": 1, "sound": true,         // sound: false mutes the synthesised tick (the page can gate it behind consent)
  "material": { colour: "#dfe6f2", metalness: 0.85, roughness: 0.22 },
};
const rnd = (s) => { let x = (s || 1) * 9301 + 49297; return () => ((x = (x * 9301 + 49297) % 233280) / 233280); };
const EASE = { "sine.inOut": (t) => .5 - .5 * Math.cos(Math.PI * t),
  "power1.inOut": (t) => t < .5 ? 2 * t * t : 1 - 2 * (1 - t) * (1 - t), "linear": (t) => t };

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const rig = k["rig"];
  if (!rig || rig.ok === false) return { ok: false, why: "needs a WebGL rig", spawn() {}, impulse() {}, update() {}, destroy() {} };
  const T = rig.T;
  const G = await import(CDN.gsap), gsap = G.gsap || G.default || G;
  let rand = rnd(k["seed"]);
  const kill = [];
  const B = [];                                            // one entry per body: {mesh, vel, spin, r, mass, hit}
  const makeGeo = (m) => m === "sphere" ? new T.SphereGeometry(0.6, 32, 24) : m === "box" ? new T.BoxGeometry(1, 1, 1) : null;
  let geo = makeGeo(k["model"]);
  const matProps = (o) => { const { colour, ...rest } = o || {}; return colour ? { ...rest, color: colour } : rest; };   // "colour" is ours, three wants "color"
  let mat = new T.MeshStandardMaterial(matProps(k["material"]));
  if (k["debug-wire"]) mat = new T.MeshBasicMaterial({ wireframe: true, color: "#101010" });
  const g = { vec: new T.Vector3(...k["gravity"]), rest: new T.Vector3(...k["gravity"]) };
  const tmp = new T.Vector3(), tmp2 = new T.Vector3();
  const damp = (v, d, dt) => v.multiplyScalar(Math.pow(Math.max(0, 1 - d), Math.max(0.001, dt * 60)));

  function build(n = k["count"]) {
    clear();
    const jit = k["scale-jitter"], at = k["spawn-at"], spread = k["cluster-scale"];
    for (let i = 0; i < n; i++) {
      const s = Math.max(0.05, k["base-size"] * jit[i % jit.length] * (0.7 + 0.6 * rand()));
      const mesh = new T.Mesh(geo, mat);
      mesh.scale.setScalar(s);
      mesh.position.set(at[0] + (rand() - .5) * spread * .5, at[1] + (rand() - .5) * spread * .3,
        at[2] + (rand() - .5) * spread * .5);
      mesh.quaternion.setFromEuler(new T.Euler(rand() * 6.28, rand() * 6.28, rand() * 6.28));
      mesh.castShadow = !!k["shadows"];
      rig.scene.add(mesh);
      B.push({ mesh, vel: new T.Vector3((rand() - .5) * 2, (rand() - .5) * 2, (rand() - .5) * 2),
        spin: new T.Vector3((rand() - .5) * 1.6, (rand() - .5) * 1.6, (rand() - .5) * 1.6),
        r: s * 0.58, mass: k["mass"] * (s / k["base-size"]), hit: 0 });
    }
  }
  function clear() { B.forEach((b) => rig.scene.remove(b.mesh)); B.length = 0; }

  function stepBody(b, dt) {
    damp(b.vel, k["linear-damping"], dt); damp(b.spin, k["angular-damping"], dt);
    b.vel.addScaledVector(g.vec, dt * (2.2 * b.mass));
    b.mesh.position.addScaledVector(b.vel, dt);
    const q = new T.Quaternion().setFromEuler(new T.Euler(b.spin.x * dt, b.spin.y * dt, b.spin.z * dt));
    b.mesh.quaternion.slerp(q.multiply(b.mesh.quaternion), k["quaternion-lerp"]);
    const [x0, y0, z0, x1, y1, z1] = k["bounds"], on = k["floor"];
    const wall = (ax, lo, hi) => {
      if (b.mesh.position[ax] < lo + b.r) { b.mesh.position[ax] = lo + b.r; b.vel[ax] = Math.abs(b.vel[ax]) * 0.58; knock(b); }
      else if (b.mesh.position[ax] > hi - b.r) { b.mesh.position[ax] = hi - b.r; b.vel[ax] = -Math.abs(b.vel[ax]) * 0.58; knock(b); }
    };
    if (on === "plane" || on === "box") {
      wall("y", y0, on === "plane" ? 1e9 : y1);
      if (on === "box") { wall("x", x0, x1); wall("z", z0, z1); }
    }
    if (k["dispose-offscreen"] && Math.abs(b.mesh.position.y) > 400) b.mesh.visible = false;
  }
  function pairs() {
    if (!k["self-collide"] || B.length < 2) return;
    let heard = 0;
    for (let it = 0; it < Math.max(1, k["solver-iterations"]); it++)
      for (let i = 0; i < B.length; i++)
        for (let j = i + 1; j < B.length; j++) {
          const a = B[i], c = B[j];
          tmp.subVectors(c.mesh.position, a.mesh.position);
          const d = tmp.length(), need = a.r + c.r;
          if (d >= need || d < 1e-5) continue;
          tmp.multiplyScalar(((d - need) / d) * 0.5);
          a.mesh.position.sub(tmp); c.mesh.position.add(tmp);
          a.vel.sub(tmp); c.vel.add(tmp);
          const heard2 = knock(a) + knock(c);
          if (heard2) heard += 1;
        }
  }
  let ac = null;
  let voices = 0;                                           // sound voices used this frame; the solver itself is never cut short
  function knock(b) {
    const now = performance.now() / 1000;
    if (now - b.hit < k["contact-cooldown"] || voices >= k["max-contacts-per-frame"]) return 0;
    b.hit = now; voices++;
    if (!k["contact-sound"]) { beep(); return 1; }
    if (!k["sound"]) return 1;
    try { new Audio(k["contact-sound"]).play().catch(() => {}); } catch {}
    return 1;
  }
  function beep() {                                              // a dry tick, made on the spot, never a sample
    if (reducedMotion || !k["sound"] || !window.AudioContext) return;
    ac = ac || new AudioContext();
    if (ac.state === "suspended") { ac.resume().catch(() => {}); return; }
    const t = ac.currentTime, o = ac.createOscillator(), gn = ac.createGain(), f = ac.createBiquadFilter();
    o.type = "square"; o.frequency.setValueAtTime(2200, t); o.frequency.exponentialRampToValueAtTime(420, t + .09);
    f.type = "lowpass"; f.frequency.value = 3200; gn.gain.setValueAtTime(.16, t);
    gn.gain.exponentialRampToValueAtTime(.0001, t + .12);
    o.connect(f).connect(gn).connect(ac.destination); o.start(t); o.stop(t + .13);
  }
  let last = performance.now(), tick = 0, budget = 1;
  function frame() {
    const now = performance.now(), dt = Math.min(0.05, (now - last) / 1000); last = now;
    voices = 0;
    if (!B.length) return;
    if (k["half-when-slow"] && (++tick % 60) === 0) budget = dt > 0.033 ? 2 : 1;
    const n = Math.max(1, Math.ceil(B.length / budget));
    for (let i = 0; i < n; i++) stepBody(B[i % B.length], dt);
    for (let i = n; i < B.length; i++) stepBody(B[i], dt * 0.4);   // the cheap half still moves, just less often
    pairs();
  }
  kill.push(rig.onFrame(frame));

  // -- how the act arrives: a band of the scroll, then one impulse and one long drift of gravity --------
  let spawned = false;
  if (k["auto-spawn"]) {
    const onScroll = () => {
      const [s, e] = k["spawn-band"];
      const inside = scrollY >= s && scrollY <= e;
      if (inside && !spawned) { spawned = true; build(); impulse(k["impulse"]); drift(); }
      else if (!inside && spawned) { spawned = false; clear(); }
    };
    addEventListener("scroll", onScroll, { passive: true }); onScroll();
    kill.push(() => removeEventListener("scroll", onScroll));
  }
  function impulse(v = k["impulse"], from = k["spawn-at"]) {
    const o = new T.Vector3(...from);
    B.forEach((b) => { tmp2.subVectors(b.mesh.position, o); if (tmp2.lengthSq() < 1e-8) tmp2.set(0, 1, 0);
      b.vel.addScaledVector(tmp2.normalize(), v * (0.6 + 0.8 * rand())); });
  }
  function drift() {
    const ease = EASE[k["drift-easing"]] || EASE["sine.inOut"];
    const from = g.rest.clone(), to = new T.Vector3(k["gravity"][0] * 0.15, k["gravity"][1] * 0.15, k["gravity"][2] * 0.15);
    gsap.killTweensOf(g); g.e = 0; gsap.to(g, { e: 1, duration: k["drift-time"], ease: "sine.inOut", onStart: () => g.vec.copy(from),
      onUpdate: () => g.vec.lerpVectors(from, to, ease(g.e || 0)) });
  }
  function flingTo(vec, time = 3, rest = k["gravity"]) {
    const from = g.vec.clone(), to = new T.Vector3(...vec), back = new T.Vector3(...rest);
    g.rest.copy(back);
    gsap.killTweensOf(g); g.e = 0; gsap.to(g, { e: 1, duration: time * 0.35, ease: "power2.out", onStart: () => g.vec.copy(from),
      onUpdate: () => g.vec.lerpVectors(from, to, g.e) });
    gsap.to(g, { e: 0, duration: time * 0.65, delay: time * 0.35, ease: "sine.inOut",
      onUpdate: () => g.vec.lerpVectors(to, back, 1 - g.e) });
  }

  const api = {
    ok: true, bodies: B, gravity: g,
    spawn(n) { spawned = true; build(n ?? k["count"]); return api; },
    clear() { clear(); spawned = false; return api; },
    impulse(v, from) { impulse(v, from); return api; },
    gravityTo(vec, time, rest) { flingTo(vec, time, rest); return api; },
    drift() { drift(); return api; },
    model(mesh) {                                          // the page's own geometry instead of a box
      if (geo) geo.dispose(); geo = mesh.geometry; build(k["count"]); return api;
    },
    state() { return { count: B.length, gravity: g.vec.toArray().map((x) => +x.toFixed(2)), damping: k["linear-damping"] }; },
    update(next) {
      const prev = { ...k }; Object.assign(k, next);
      if (next["count"] != null && (prev["count"] !== next["count"] || B.length !== next["count"])) { if (spawned) build(); }
      if (next["gravity"]) { g.rest.fromArray(next["gravity"]); g.vec.copy(g.rest); }
      if (next["material"]) { const m = matProps(next["material"]); if (m.color) mat.color.set(m.color); delete m.color; Object.assign(mat, m); }
      if (next["model"] != null && next["model"] !== prev["model"] && makeGeo(next["model"])) { geo?.dispose(); geo = makeGeo(next["model"]); if (spawned) build(); }
      if (next["seed"] != null && next["seed"] !== prev["seed"]) { rand = rnd(next["seed"]); if (spawned) build(); }
      if (next["debug-wire"] != null && next["debug-wire"] !== prev["debug-wire"]) mat.wireframe = next["debug-wire"];
      return api;
    },
    destroy() { kill.forEach((f) => { try { f(); } catch {} }); clear();
      if (k["model"] !== "model" && geo) geo.dispose(); mat?.dispose(); ac?.close?.(); },
  };
  if (k["count"] > 0 && !k["auto-spawn"]) build();           // a page that drives the act itself, from the playhead
  return api;
}
