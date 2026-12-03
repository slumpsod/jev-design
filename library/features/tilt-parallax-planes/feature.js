// library/features/tilt-parallax-planes/feature.js
//
// How the device is held, and where the pointer is, both read as depth: three to five stacked layers each carry an
// intensity from -1 to 1, and one eased value per axis offsets each layer by max-shift * intensity. On a coarse
// pointer the same planes come from the gyroscope, calibrated against a slowly-following baseline (g0 +=
// (gamma - g0) * 0.006) so the way the phone happens to be held when the page opens reads as neutral rather than
// as a tilted composition. The layering itself is authored into the planes' sizes and overlaps, so with motion
// off the depth still reads.
//
// Our own build of the technique recorded in library/sources/sites/petrillo.yaml (study only - none of that
// site's markup, copy, code, fonts or assets are used). No third-party code (the YAML's `needs:` is empty).
import { reducedMotion, coarsePointer } from "../../demo-kit/kit.js";

export const defaults = {
  "input": "pointer",                           // | device-orientation | scroll | false
  "planes": "[data-tilt-plane]",                // selector; each plane carries --tilt-k (or data-intensity)
  "max-shift": 36,                              // px at intensity 1
  "pointer-ease": 0.12,                         // lerp per frame toward the pointer target
  "dt-normalise": true,
  "oversize": 1.2,                              // planes grow by this much so the shift never reveals an edge
  "axes": "xy",                                 // | x-only | y-only
  "gyro-baseline-lerp": 0.006,
  "gyro-dead-zone": 3,                          // deg
  "gyro-clamp": 25,                            // deg
  "permission-fallback": "fall-back-to-pointer", // | fall-back-to-scroll | disable
  "start-after-gesture": true,
  "idle-neutral": 8,                            // s; the baseline re-homes to the current pose
  "phone-planes": 2,
  "park-offscreen": true,
  "layer-order-safe": true,
  "will-change-planes": 3,
};

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const host = (root && root.nodeType === 1) ? root : document.body;
  let planes = [...host.querySelectorAll(k["planes"])];
  if (coarsePointer) planes = planes.slice(0, Math.max(1, +k["phone-planes"]));
  const off = [];
  let tx = 0, ty = 0, cx = 0, cy = 0, raf = 0, seen = 0, started = false;
  let g0 = null, g1 = null, go = null, scrollBase = 0, armed = false, lastAt = 0;
  const useGyro = k["input"] === "device-orientation" && coarsePointer;

  planes.forEach((p, i) => {
    if (!p.style.getPropertyValue("--tilt-k") && !(p.dataset && p.dataset.intensity))
      p.style.setProperty("--tilt-k", (i % 2 ? -1 : 1) * (0.4 + 0.3 * (i % 3)));
    if (i < Math.max(0, +k["will-change-planes"])) p.style.willChange = "transform";
    p.style.setProperty("--tilt-oversize", k["oversize"]);
    p.classList.add("tilt-parallax-planes-plane");
  });

  function apply() {
    const shift = +k["max-shift"];
    const ax = k["axes"], x = (ax === "y-only") ? 0 : cx, y = (ax === "x-only") ? 0 : cy;
    planes.forEach((p) => {
      const kk = parseFloat(p.getPropertyValue?.("--tilt-k") ?? p.style.getPropertyValue("--tilt-k")) ||
        parseFloat(getComputedStyle(p).getPropertyValue("--tilt-k")) || 0;
      p.style.transform = `translate3d(${(x * kk * shift).toFixed(2)}px, ${(y * kk * shift).toFixed(2)}px, 0) scale(${+k["oversize"] || 1})`;
    });
    window.__tilt = { x, y, px: x * shift, py: y * shift, pxFor: (intensity) => x * intensity * shift };
  }

  function loop(now) {
    raf = 0;
    if (!started) return;
    const ease = Math.min(0.6, Math.max(0.02, +k["pointer-ease"]));
    const f = k["dt-normalise"] ? 1 - Math.pow(1 - ease, Math.min(4, Math.max(1, (now - seen) / 16.7))) : ease;
    seen = now;
    cx += (tx - cx) * f; cy += (ty - cy) * f;
    apply();
    if (Math.abs(tx - cx) > 0.0015 || Math.abs(ty - cy) > 0.0015) raf = requestAnimationFrame(loop);
    else if (useGyro) raf = requestAnimationFrame(loop);   // the gyro branch needs a loop; the pointer branch parks
  }
  function start() { if (!raf) { seen = performance.now(); raf = requestAnimationFrame(loop); } }

  const onMove = (e) => {
    armed = true; lastAt = performance.now();
    tx = (e.clientX / innerWidth) * 2 - 1; ty = (e.clientY / innerHeight) * 2 - 1;
    start();
  };
  const onScroll = () => { tx = Math.max(-1, Math.min(1, (scrollY - scrollBase) / innerHeight)); start(); };
  const onOrient = (e) => {
    armed = true; lastAt = performance.now();
    const gamma = e.gamma || 0, beta = e.beta || 0;
    if (g0 === null) { g0 = gamma; g1 = beta; }
    g0 += (gamma - g0) * Math.max(0.001, Math.min(0.05, +k["gyro-baseline-lerp"]));
    g1 += (beta - g1) * Math.max(0.001, Math.min(0.05, +k["gyro-baseline-lerp"]));
    const dz = +k["gyro-dead-zone"], cl = +k["gyro-clamp"];
    const clampd = (v) => Math.max(-cl, Math.min(cl, v));
    tx = clampd(Math.abs(gamma - g0) < dz ? 0 : gamma - g0) / cl;
    ty = clampd(Math.abs(beta - g1) < dz ? 0 : beta - g1) / cl;
    start();
  };

  if (reducedMotion) return { update: () => {}, state: () => ({ planes: planes.length, input: "off (reduced motion)" }),
    destroy: () => {} };                        // fallback: listeners never attached, planes sit at home

  if (useGyro) {
    addEventListener("deviceorientation", onOrient);
    off.push(() => removeEventListener("deviceorientation", onOrient));
    if (typeof DeviceOrientationEvent !== "undefined" && DeviceOrientationEvent.requestPermission) {
      const ask = () => DeviceOrientationEvent.requestPermission().then((s) => {
        if (s !== "granted" && k["permission-fallback"] === "fall-back-to-pointer") {
          addEventListener("pointermove", onMove); off.push(() => removeEventListener("pointermove", onMove));
        }
      }).catch(() => { if (k["permission-fallback"] === "fall-back-to-pointer") {
        addEventListener("pointermove", onMove); off.push(() => removeEventListener("pointermove", onMove)); } });
      addEventListener("pointerup", ask, { once: true }); off.push(() => removeEventListener("pointerup", ask));   // the prompt needs a gesture
    }
  } else if (k["input"] === "scroll") {
    addEventListener("scroll", onScroll); off.push(() => removeEventListener("scroll", onScroll));
  } else if (k["input"] !== false) {
    addEventListener("pointermove", onMove); off.push(() => removeEventListener("pointermove", onMove));
  }
  if (!k["start-after-gesture"]) { started = true; start(); }
  else {
    const arm = () => { if (armed && !started) { started = true; start(); } };
    addEventListener("pointermove", arm); off.push(() => removeEventListener("pointermove", arm));
    addEventListener("deviceorientation", arm); off.push(() => removeEventListener("deviceorientation", arm));
  }
  // idle-neutral: after the visitor stops moving, the neutral point re-homes so a shifted page recentres
  const idle = setInterval(() => {
    if (!useGyro || (performance.now() - lastAt) / 1000 < +k["idle-neutral"]) return;
    g0 = null; g1 = null; tx = 0; ty = 0; start();
  }, 1000);

  return {
    update(next) {
      Object.assign(k, next);
      planes.forEach((p, i) => { if (i >= Math.max(0, +k["will-change-planes"])) p.style.willChange = "auto"; });
      apply();
    },
    reset: () => { tx = ty = cx = cy = 0; planes.forEach((p) => { p.style.transform = ""; }); window.__tilt = { x: 0, y: 0 }; },
    state: () => ({ planes: planes.length, x: +cx.toFixed(3), y: +cy.toFixed(3), input: k["input"], armed }),
    destroy() { off.forEach(f => f()); clearInterval(idle); cancelAnimationFrame(raf);
      planes.forEach((p) => { p.style.transform = ""; p.style.willChange = "auto"; }); delete window.__tilt; },
  };
}
