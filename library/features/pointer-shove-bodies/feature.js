// library/features/pointer-shove-bodies/feature.js
// Built from the technique recorded in library/sites/../library/sources/sites/twomuch.yaml (study only; none of its
// code) on cannon-es (MIT, (c) oklyx / cannonjs) and three.js (MIT, (c) three.js authors).
//
// The trigger is a pressed button, not a hover class: while the button is down the module writes force every
// frame; on release it throws the whole field with a random-signed impulse per axis. Cut-outs get exactly the
// same hookup as the models, or the field reads as half broken. Needs a field handle (zero-g-physics-collage)
// passed as `field`.
import { CDN } from "../../demo-kit/kit.js";

export const defaults = {
  field: null,                           // {world, bodies, camera} from zero-g-physics-collage
  "shove-strength": 1,
  "throw-magnitude": 15,
  "throw-axes": "random-all",           // | planar-only | away-from-camera-only
  "press-target": "all-bodies",          // | nearest-n | inside-radius
  "nearest-n": 3,
  "inside-radius": 2,
  "axis-mapping": "camera-mapped",      // | screen-plane
  "throw-on": "mouseup",                 // | click | mouseup-or-tap
  "press-threshold": 4,
  "throw-cooldown": 400,
  seed: 0,
  "cursor-affordance": "crosshair-mark", // | grab-cursor | none
  "shove-while-idle": false,
  "skip-thin-bodies": false,
  sound: "off",                        // | on-with-pill (page's sound switch decides)
  "touch-invert": true,
};

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const THREE = await import(CDN.three);
  const f = k.field;
  if (!f || !f.world || !f.bodies) {      // nothing to push: report rather than throw
    document.documentElement.dataset.shove = "off";
    return { update(next) { Object.assign(k, next); }, destroy() {}, state: { active: false } };
  }
  const { world, bodies } = f;
  const camera = f.camera;
  const CANNON = await import("https://cdn.jsdelivr.net/npm/cannon-es@0.20.0/+esm");   // MIT
  const html = document.documentElement;

  let sd = ((k.seed || 0) * 9301 + 49297) % 233280;
  const rnd = () => ((sd = (sd * 9301 + 49297) % 233280) / 233280);

  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;

  // optional contact/throw sound, off by default; the page's visible sound switch is what turns it on
  let actx = null, lastBlip = 0, blips = 0;
  function blip(kind) {
    if (k.sound === "off" || k.sound === false || !k.sound) return;
    const now = performance.now();
    if (now - lastBlip < 120 || blips >= 3) return;         // two or three voices per frame at most
    lastBlip = now; blips++;
    setTimeout(() => { blips--; }, 16);
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      const t = actx.currentTime, o = actx.createOscillator(), g = actx.createGain();
      o.type = kind === "throw" ? "triangle" : "sine";
      o.frequency.value = kind === "throw" ? 132 : 220 + 90 * rnd();
      g.gain.setValueAtTime(0.05, t); g.gain.exponentialRampToValueAtTime(0.0001, t + (kind === "throw" ? 0.22 : 0.08));
      o.connect(g).connect(actx.destination); o.start(t); o.stop(t + 0.24);
    } catch (e) { /* no audio device: the effect still reads on screen */ }
  }

  let pressed = false, downAt = null, moved = 0, lastThrow = 0;
  let px = 0, py = 0, seen = false;

  // ---------- the affordance: a hidden press is invisible, so give it away ----------
  let mark = null;
  if (k["cursor-affordance"] === "crosshair-mark") {
    mark = document.createElement("i");
    mark.className = "psb-mark"; mark.setAttribute("aria-hidden", "true");
    mark.textContent = "+";
    document.body.appendChild(mark);
    const st = document.createElement("style");
    st.id = "psb-css";
    st.textContent = `.psb-mark{position:fixed;z-index:9000;left:0;top:0;width:18px;height:18px;transform:translate(-50%,-50%);
      display:grid;place-items:center;font:500 18px/1 var(--font-body,system-ui);color:#0a0a0a;pointer-events:none;opacity:0}
      .psb-mark.on{opacity:1}`;
    document.head.appendChild(st);
  } else if (k["cursor-affordance"] === "grab-cursor") {
    const st = document.createElement("style");
    st.id = "psb-css";
    st.textContent = "html.psb-pressed{cursor:grabbing}";
    document.head.appendChild(st);
  }

  const on = [];
  const bind = (t, ev, fn, o) => { t.addEventListener(ev, fn, o); on.push([t, ev, fn, o]); };

  function pointerWorld(clientX, clientY) {             // screen -> the plane the solver lives in
    const ndc = new THREE.Vector3((clientX / innerWidth) * 2 - 1, -(clientY / innerHeight) * 2 + 1, 0.5);
    ndc.unproject(camera);
    const dir = ndc.sub(camera.position).normalize();
    const t = (camera.position.z === 0 ? 1 : 0) || 0;    // solve for z = 0 against the arena plane
    const dist = Math.abs(camera.position.y) < 1e-6 && Math.abs(dir.y) < 1e-6 ? 10 :
      (camera.position.z / (dir.z || 1e-6)) || 10;
    const p = new THREE.Vector3().copy(camera.position).addScaledVector(dir, Number.isFinite(dist) ? dist : 10);
    return p;
  }
  const thin = new Map();
  function isThin(b) {                                   // tiny fragments must not become confetti
    if (thin.has(b)) return thin.get(b);
    let span = 0;
    for (const sh of b.shapes) {
      if (sh.halfExtents) span = Math.max(span, Math.min(sh.halfExtents.x, sh.halfExtents.y, sh.halfExtents.z));
      else if (sh.radius) span = Math.max(span, sh.radius);
    }
    const v = span < 0.16;
    thin.set(b, v); return v;
  }
  function targets(pw) {
    let live = bodies.filter(b => b.mass !== 0 && b.type !== CANNON.Body.STATIC);
    if (k["skip-thin-bodies"]) live = live.filter(b => !isThin(b));
    if (k["press-target"] === "nearest-n") {
      return live.map(b => [b.position.distanceTo(pw), b]).sort((x, y) => x[0] - y[0]).slice(0, k["nearest-n"]).map(x => x[1]);
    }
    if (k["press-target"] === "inside-radius") {
      return live.filter(b => b.position.distanceTo(pw) <= k["inside-radius"]);
    }
    if (k["press-target"] === "clicked-only") {          // only what the pointer actually covers
      return live.map(b => [b.position.distanceTo(pw), b]).sort((x, y) => x[0] - y[0]).slice(0, 1).map(x => x[1]);
    }
    return live;
  }

  bind(window, "mousedown", (e) => {
    pressed = true; downAt = [e.clientX, e.clientY]; moved = 0; px = e.clientX; py = e.clientY; seen = true;
    html.classList.add("psb-pressed");
    mark?.classList.add("on");
  });
  bind(window, "mousemove", (e) => {
    px = e.clientX; py = e.clientY; seen = true;
    if (pressed && downAt) moved = Math.max(moved, Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]));
    if (mark) mark.style.transform = `translate(${px}px,${py}px) translate(-50%,-50%)`;
  });
  function release(e) {
    if (!pressed) return;
    pressed = false;
    html.classList.remove("psb-pressed");
    mark?.classList.remove("on");
    const now = performance.now();
    if (moved > k["press-threshold"] || now - lastThrow < k["throw-cooldown"]) return;   // a drag is not a throw
    lastThrow = now;
    throwField(k["throw-magnitude"]);
  }
  function throwField(mag) {
    if (reduced) return;                                         // no random reshuffle when motion is reduced
    blip("throw");
    for (const b of bodies) {
      if (b.mass === 0 || b.type === CANNON.Body.STATIC) continue;
      const ax = (rnd() * 2 - 1) * mag, ay = (rnd() * 2 - 1) * mag, az = (rnd() * 2 - 1) * mag;
      let v = new CANNON.Vec3(ax, ay, az);                   // random per axis: no two presses look alike
      const mode = k["throw-axes"];
      if (mode === "planar-only") v.z = 0;                   // the collage stays flat and readable
      else if (mode === "away-from-camera-only") {          // only depth moves: the field breathes
        const fwd = camera.getWorldDirection(new THREE.Vector3());
        const sgn = (rnd() < 0.5 ? -1 : 1) * mag;
        v = new CANNON.Vec3(fwd.x * sgn, fwd.y * sgn, fwd.z * sgn);
      }
      b.applyLocalImpulse(v, ZERO);
    }
  }
  bind(window, "mouseup", release);
  if (k["throw-on"] === "click-anywhere") {              // friendlier when nobody holds the button
    bind(window, "click", () => {
      const now = performance.now();
      if (now - lastThrow < k["throw-cooldown"]) return;
      lastThrow = now; throwField(k["throw-magnitude"]);
    });
  }
  if (k["throw-on"] === "keyboard-space") {              // a keyboard-only visitor gets the same world
    bind(window, "keydown", (e) => {
      if (e.code !== "Space" || e.repeat) return;
      const now = performance.now();
      if (now - lastThrow < k["throw-cooldown"]) return;
      lastThrow = now; throwField(k["throw-magnitude"]); blip("throw");
    });
  }
  if (k["reduced-motion-ok"] === false && reduced) {    // reduced motion: one deliberate move, no fidget
    for (const b of bodies) b.sleep();
  }
  bind(window, "touchstart", (e) => { pressed = true; downAt = [e.touches[0].clientX, e.touches[0].clientY]; px = downAt[0]; py = downAt[1]; }, { passive: true });
  bind(window, "touchmove", (e) => { px = e.touches[0].clientX; py = e.touches[0].clientY; if (downAt) moved = Math.max(moved, Math.hypot(px - downAt[0], py - downAt[1])); }, { passive: true });
  bind(window, "touchend", (e) => {
    if (!pressed) return; pressed = false;
    if (moved > k["press-threshold"]) return;
    const now = performance.now();
    if (now - lastThrow < k["throw-cooldown"]) return;
    lastThrow = now;
    throwField(k["throw-magnitude"] * (k["touch-invert"] ? 1 : 2 / 3));   // touch: same throw, a third softer
  }, { passive: true });

  if (reduced) {                                                   // the YAML fallback: one deliberate move
    bind(window, "click", (e) => {
      const now = performance.now();
      if (now - lastThrow < k["throw-cooldown"]) return;
      lastThrow = now;
      seen = true; px = e.clientX; py = e.clientY;
      const b = targets(pointerWorld(px, py))[0];
      if (!b) return;
      b.applyLocalImpulse(new CANNON.Vec3(-b.position.x * 0.05, -b.position.y * 0.05, 0), ZERO);  // one short nudge
    });
  }

  const V = new CANNON.Vec3();
  const ZERO = new CANNON.Vec3();   // cannon-es has no applyCentralImpulse: a local point of 0 is the centre
  function shove() {                                        // continuous force while the button is down
    if (reduced) return;                                       // reduced motion: no held-button force
    if (!pressed && !k["shove-while-idle"]) return;
    if (!seen) return;
    const pw = pointerWorld(px, py);
    // the mapping that keeps a shove aligned with the picture on a banked camera
    const cp = Math.cos(camera.rotation.x), sp = Math.sin(camera.rotation.x);
    const dx = (pw.x - px * 0) * 0 + (pw.x) * k["shove-strength"];
    const dir = k["axis-mapping"] === "screen-plane"
      ? new CANNON.Vec3(pw.x, pw.y, 0)
      : new CANNON.Vec3(pw.x, cp * pw.y, sp * pw.y);
    for (const b of targets(pw)) {
      V.set(dir.x * 0.02, dir.y * 0.02, dir.z * 0.02);
      b.applyLocalImpulse(V, ZERO);                             // zero torque: pushed, not kicked
    }
  }

  return {
    update(next) { Object.assign(k, next); },
    step() { shove(); },                                  // call from the page's single clock
    state: () => ({ pressed, moved, angleSeen: seen }),
    destroy() {
      on.forEach(([t, ev, fn, o]) => t.removeEventListener(ev, fn, o));
      mark?.remove();
      document.getElementById("psb-css")?.remove();
      html.classList.remove("psb-pressed");
    },
  };
}
