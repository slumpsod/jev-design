// library/features/pointer-steered-css-3d-rig/feature.js
// A DOM object that turns toward the pointer as one group: where the pointer is in the window becomes two angles
// (horizontal travel can half-turn it, vertical travel only tips it), a spring per axis carries them, and they are
// written into one preserve-3d wrapper's transform on top of a base pose. On touch the same angles come from how the
// phone is held (deviceorientation; iOS asks on the first tap), or the object rests / spins slowly. No canvas.
// No library; code ours (studied: fr-juicylads).

export const defaults = {
  "x-range": 180, "y-range": 15, direction: "follow", // follow | away
  "base-pose-x": -12, "base-pose-y": 20, "base-pose-z": -24, "base-offset-y": 0, perspective: 3000,
  stiffness: 100, damping: 35, mass: 0.1,
  "pointer-source": "auto", "gyro-x-range": 20, "gyro-y-range": 20, "gyro-invert": "none", // auto | mouse | gyroscope | still ; none | x | y | both
  "coarse-fallback": "still", "idle-spin": false, "spin-rpm": 2, "start-x": 0.5, "start-y": 0.5, // still | gyroscope | idle-spin
};

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs }, ac = new AbortController(), on = { signal: ac.signal, passive: true };
  const stage = root, rig = stage.firstElementChild || stage, reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const fine = matchMedia("(hover: hover) and (pointer: fine)").matches;
  let src = k["pointer-source"] === "auto" ? (fine ? "mouse" : k["coarse-fallback"]) : k["pointer-source"];
  let tx = k["start-x"], ty = k["start-y"]; // normalised 0..1 targets
  const ax = { v: 0, p: 0 }, ay = { v: 0, p: 0 }; // spring state in degrees
  let spin = 0, raf = 0, last = performance.now();
  const want = () => {
    const s = k.direction === "away" ? -1 : 1;
    if (src === "gyroscope" && gyro) return [gyro[0], gyro[1]];
    return [s * (tx - .5) * k["x-range"], -s * (ty - .5) * k["y-range"]];
  };
  let gyro = null;
  function style() { stage.style.perspective = k.perspective + "px"; rig.style.transformStyle = "preserve-3d"; }
  function frame(now) {
    raf = 0; const dt = Math.min(.04, (now - last) / 1000); last = now;
    const [wy, wx] = want();
    for (const [a, w] of [[ay, wy], [ax, wx]]) {
      if (reduced || src === "still") { a.p = w * (src === "still" ? 0 : 1); a.v = 0; continue; }
      // implicit-Euler substeps: the studied spring (k 100, c 35, m 0.1) is stiff and heavily over-damped
      const h = .002; for (let t = 0; t < dt; t += h) { const kk = k.stiffness / k.mass, cc = k.damping / k.mass; a.v = (a.v - h * kk * (a.p - w)) / (1 + h * cc + h * h * kk); a.p += a.v * h; }
    }
    if (k["idle-spin"] || src === "idle-spin") spin = (spin + k["spin-rpm"] * 6 * dt) % 360;
    rig.style.transform = `translateY(${k["base-offset-y"]}px) rotateZ(${k["base-pose-z"]}deg) rotateX(${(k["base-pose-x"] + ax.p).toFixed(2)}deg) rotateY(${(k["base-pose-y"] + ay.p + spin).toFixed(2)}deg)`;
    const moving = Math.abs(ax.v) + Math.abs(ay.v) > .01 || Math.abs(ax.p - wx) + Math.abs(ay.p - wy) > .02 || k["idle-spin"] || src === "idle-spin";
    if (moving && !reduced) raf = requestAnimationFrame(frame);
  }
  const kick = () => { if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); } };
  addEventListener("pointermove", (e) => { if (src !== "mouse" && e.pointerType !== "mouse") return; if (src !== "mouse" && k["pointer-source"] === "auto" && e.pointerType === "mouse") src = "mouse"; tx = e.clientX / innerWidth; ty = e.clientY / innerHeight; kick(); }, on);
  function listenGyro() {
    addEventListener("deviceorientation", (e) => {
      if (e.beta == null) return; const inv = k["gyro-invert"], ix = inv === "x" || inv === "both" ? -1 : 1, iy = inv === "y" || inv === "both" ? -1 : 1;
      const c = (v) => Math.max(-45, Math.min(45, v)) / 45;
      gyro = [ix * c(e.gamma) * k["gyro-x-range"], iy * c(e.beta - 45) * k["gyro-y-range"]]; kick();
    }, on);
  }
  if (src === "gyroscope") {
    const DOE = window.DeviceOrientationEvent;
    if (DOE?.requestPermission) addEventListener("pointerdown", () => DOE.requestPermission().then((r) => r === "granted" && listenGyro()).catch(() => {}), { once: true, signal: ac.signal });
    else if (DOE) listenGyro();
  }
  style(); kick();
  return {
    ok: true, rig, get source() { return src; }, get angles() { return [ax.p, ay.p]; },
    aim(x, y) { tx = x; ty = y; kick(); },
    update(n) { Object.assign(k, n); if ("pointer-source" in n || "coarse-fallback" in n) src = k["pointer-source"] === "auto" ? (fine ? "mouse" : k["coarse-fallback"]) : k["pointer-source"]; style(); kick(); },
    destroy() { ac.abort(); cancelAnimationFrame(raf); rig.style.transform = ""; },
  };
}
