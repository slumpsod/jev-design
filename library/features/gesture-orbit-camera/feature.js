// library/features/gesture-orbit-camera/feature.js
// Built from the technique recorded in library/sources/sites/twomuch.yaml (study only; none of its code). three.js
// MIT (c) three.js authors. No smooth scroll on top of this: the gesture decays on its own (x0.98 per frame),
// and a second damper on the same number makes the camera late.
import { CDN } from "../../demo-kit/kit.js";

export const defaults = {
  camera: null,                        // the field's camera; null = make one and return it
  "sensitivity-divisor": 800,
  "axis-weight": 0.75,
  "power-clamp": 0.5,
  "coast-damping": 0.98,
  "orbit-radius": 10,
  "vertical-rate": 0.628,
  bank: true,
  "bank-max": 60,                      // degrees the view may bank
  "view-aim": "centre",                // | studied-raw | none - where the view points as the camera rides the circle
  "zoom-divisor": 4.5,
  "clamp-range": "none",               // "a,b" in angle units for a bounded orbit
  invert: false,
  "debounce-ms": 500,
  "listen-on": "window",
  "touch-map": "vertical-drag",
  "touch-sensitivity-divisor": 600,
  "keyboard-keys": "none",             // "arrows" for a keyboard-driven orbit
  "reset-on-load": true,
  "document-hold": true,               // lock the document so wheel gestures never move it
  "debug-readout": false,
  "design-viewport": [1440, 900],      // the frame the zoom formula was measured at
};

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const THREE = await import(CDN.three);
  const camera = k.camera || new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.1, 300);
  const html = document.documentElement;
  const style = k["document-hold"] ? Object.assign(document.createElement("style"), { id: "goc-hold" }) : null;
  if (style) {
    style.textContent = "html,body{height:100dvh;overflow:hidden;overscroll-behavior:none}";
    document.head.appendChild(style);
  }

  const target = (k["listen-on"] === "root" && root?.nodeType === 1) ? root : window;
  const state = { angle: 0, power: 0, scrolling: false, mode: "idle" };
  let lastWheel = 0;
  const clamp = k["clamp-range"] !== "none"
    ? (String(k["clamp-range"]).match(/-?[\d.]+/g) || []).map(Number) : null;

  function addPower(px, py, div = k["sensitivity-divisor"]) {
    const raw = -Math.max(Math.abs(py), k["axis-weight"] * Math.abs(px)) / div;
    const lim = k["power-clamp"];
    state.power += (k.invert ? -1 : 1) * Math.max(-lim, Math.min(lim, raw));
    state.power = Math.max(-lim, Math.min(lim, state.power));
    lastWheel = performance.now();
    state.scrolling = true;
    html.classList.add("goc-scrolling");
    html.dataset.scrolling = "yes";
  }

  const on = [];
  const bind = (t, ev, f, o) => { t.addEventListener(ev, f, o); on.push([t, ev, f, o]); };
  bind(target, "wheel", (e) => addPower(e.deltaX ?? 0, e.deltaY), { passive: true });
  let touchY = null;
  bind(target, "touchstart", (e) => { touchY = e.touches[0]?.clientY ?? null; }, { passive: true });
  bind(target, "touchmove", (e) => {
    const y = e.touches[0]?.clientY; if (y == null || touchY == null) return;
    addPower(0, -(y - touchY), k["touch-sensitivity-divisor"]);   // one-finger vertical drag
    touchY = y;
  }, { passive: true });
  bind(target, "touchend", () => { touchY = null; }, { passive: true });
  if (k["keyboard-keys"] === "arrows") {
    bind(window, "keydown", (e) => {
      if (e.key === "ArrowDown" || e.key === "ArrowRight") addPower(0, 120);
      else if (e.key === "ArrowUp" || e.key === "ArrowLeft") addPower(0, -120);
      else return;
      e.preventDefault();
    });
  }

  const zoomAt = (k["design-viewport"][0] + k["design-viewport"][1]) / 2 / k["zoom-divisor"];
  function zoom() {
    const z = ((innerWidth + innerHeight) / 2) / k["zoom-divisor"] / zoomAt;
    camera.zoom = Math.max(0.4, Math.min(2.2, z));
    camera.updateProjectionMatrix();
  }
  zoom();
  bind(window, "resize", () => zoom());

  let rafHint = null;
  function step(dtms) {
    const dt = Math.min(0.05, (dtms || 16.7) / 1000);
    const R = k["orbit-radius"];
    state.angle += state.power;
    state.power *= Math.pow(k["coast-damping"], dt * 60);
    if (clamp) {                                   // bounded orbit eases at the ends instead of bouncing
      const lo = clamp[0], hi = clamp[1];
      if (state.angle > hi) { state.angle = hi; state.power *= -0.2; }
      if (state.angle < lo) { state.angle = lo; state.power *= -0.2; }
    }
    if (Math.abs(state.power) < 1e-4) state.power = 0;
    const a = state.angle;
    camera.position.set(0, R * Math.sin(Math.PI + k["vertical-rate"] * a), R * Math.cos(a));
    // Where the view points as the camera rides the circle is a decision, and it decides whether the
    // field stays in frame. The entry read rotation.x = -a directly, while the position goes round at
    // vertical-rate on y and 1 on z: the two rates do not share a circle, so a single tip cannot be both
    // exact and keep the subject. Options, one switch:
    //   "centre"  (ours) - look at the middle of the arena, then roll with the swing, bounded by bank-max:
    //                the ring keeps its centre and the frame banks and eases back, which is what the
    //                frames show (a loose circle, nearly head-on, a shallow elliptical read of it).
    //   "studied-raw" - rotation.x = -a exactly as read; the view drifts off the tangent and the field
    //                can leave the frame. Keep it only where losing the subject is the point.
    //   "none"    - no rotation at all: a diorama on a stick.
    if (k["view-aim"] === "studied-raw") {
      camera.rotation.set(-a, 0, 0);
    } else if (k["view-aim"] === "none") {
      camera.rotation.set(0, 0, 0);
    } else {
      camera.up.set(0, 1, 0);
      camera.lookAt(0, 0, 0);
      if (k.bank) {                                  // the bank: one swing out and back, never upside-down
        const limit = k["bank-max"] * Math.PI / 180;
        camera.rotateZ(limit * Math.sin(a));
      }
    }
    if (performance.now() - lastWheel > k["debounce-ms"] && state.scrolling) {
      state.scrolling = false;
      html.classList.remove("goc-scrolling");
      html.dataset.scrolling = "no";
      html.dispatchEvent(new CustomEvent("orbit:idle", { detail: state }));
    }
    if (k["debug-readout"]) {
      html.dataset.orbitAngle = a.toFixed(3);
      html.dataset.orbitPower = state.power.toFixed(4);
    }
  }

  if (k["reset-on-load"]) { state.angle = 0; state.power = 0; }
  step(0);

  return {
    camera, state,
    step,
    update(next) {
      Object.assign(k, next);
      if (style) style.textContent = k["document-hold"] ? style.textContent : "";
      zoom();
    },
    destroy() {
      on.forEach(([t, ev, f, o]) => t.removeEventListener(ev, f, o));
      style?.remove();
      html.classList.remove("goc-scrolling");
      delete html.dataset.scrolling; delete html.dataset.orbitAngle; delete html.dataset.orbitPower;
    },
  };
}
