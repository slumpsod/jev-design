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
  "throw-axes": "random-all",            | "random-all"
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
  sound: false,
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
  function targets(pw) {
    const live = bodies.filter(b => b.mass !== 0 && b.type !== CANNON.Body.STATIC);
    if (k["press-target"] === "nearest-n") {
      return live.map(b => [b.position.distanceTo(pw), b]).sort((x, y) => x[0] - y[0]).slice(0, k["nearest-n"]).map(x => x[1]);
    }
    if (k["press-target"] === "inside-radius") {
      return live.filter(b => b.position.distanceTo(pw) <= k["inside-radius"]);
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
    for (const b of bodies) {
      if (b.mass === 0 || b.type === CANNON.Body.STATIC) continue;
      const v = new CANNON.Vector3
        ? null : null;
      const ax = (rnd() * 2 - 1) * mag, ay = (rnd() * 2 - 1) * mag, az = (rnd() * 2 - 1) * mag;
      b.applyCentralImpulse(new CANNON.Vec3(ax, ay, az));   // random per axis: no two presses look alike
    }
  }
  bind(window, "mouseup", release);
  bind(window, "click", (e) => { if (k["throw-on"] === "click") { if (performance.now() - lastThrow > k["throw-cooldown"]) { lastThrow = performance.now(); throwField(k["throw-magnitude"]); } } });
  bind(window, "touchstart", (e) => { pressed = true; downAt = [e.touches[0].clientX, e.touches[0].clientY]; px = downAt[0]; py = downAt[1]; }, { passive: true });
  bind(window, "touchmove", (e) => { px = e.touches[0].clientX; py = e.touches[0].clientY; if (downAt) moved = Math.max(moved, Math.hypot(px - downAt[0], py - downAt[1])); }, { passive: true });
  bind(window, "touchend", (e) => {
    if (!pressed) return; pressed = false;
    if (moved > k["press-threshold"]) return;
    const now = performance.now();
    if (now - lastThrow < k["throw-cooldown"]) return;
    lastThrow = now;
    throwField(k["touch-invert"] ? k["throw-magnitude"] : k["throw-magnitude"]);   // touch gets the same throw
  }, { passive: true });

  const V = new CANNON.Vec3();
  function shove() {                                        // continuous force while the button is down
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
      b.applyCentralImpulse(V);                             // zero torque: pushed, not kicked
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
