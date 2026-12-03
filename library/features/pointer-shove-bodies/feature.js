// library/features/pointer-shove-bodies/feature.js
// Hold the button and move: the things near the pointer are pushed the way it is going. Let go and they are thrown.
// Needs a physics handle with { bodies:[{body, object, fixed}], camera, canvas, size, zoom, onFrame, throwAll, wake }
// (zero-g-physics-collage). Described in library/sources/sites/twomuch.yaml (study only); code ours.
import { reducedMotion } from "../../demo-kit/kit.js";
export const defaults = {
  "world": null,
  "shove-strength": 1, "throw-magnitude": 2.4, "throw-axes": "random-all", // random-all | planar-only | away-from-pointer
  "press-target": "inside-radius",        // all-bodies | nearest-n | inside-radius | clicked-only
  "nearest-n": 3, "inside-radius": 1.3, "throw-target": "all-bodies",      // all-bodies | same
  "throw-cooldown": 400, "shove-while-idle": 0.15, // a share of the push even when no button is held
  "cursor-affordance": "crosshair-mark",  // crosshair-mark | grab-cursor | none
  "mark-colour": "#0a0a0a", "mark-size": 16, "keyboard": true,
};
export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs }, w = k.world, ac = new AbortController(), el = root?.nodeType === 1 ? root : w?.canvas;
  if (!w?.ok || !el) return { ok: false, update() {}, destroy() {}, throwNow() {} };
  const T = w.T, p = new T.Vector3(), d = new T.Vector3(), n = new T.Vector3(), v = new T.Vector2(), last = new T.Vector2(); let down = null, threw = 0, have = false, id = null;
  const mark = document.createElement("i"); mark.setAttribute("aria-hidden", "true"); mark.style.cssText = "position:fixed;left:0;top:0;pointer-events:none;z-index:5;opacity:0;transition:opacity .2s,scale .2s;"; document.body.append(mark);
  function look() { const s = k["mark-size"], on = k["cursor-affordance"] === "crosshair-mark" && matchMedia("(hover: hover)").matches; mark.style.display = on ? "" : "none"; mark.style.width = mark.style.height = s + "px"; mark.style.margin = -s / 2 + "px 0 0 " + -s / 2 + "px"; mark.style.background = `linear-gradient(${k["mark-colour"]} 0 0) center/100% 1.5px no-repeat, linear-gradient(${k["mark-colour"]} 0 0) center/1.5px 100% no-repeat`; el.style.cursor = on ? "none" : k["cursor-affordance"] === "grab-cursor" ? "grab" : ""; }
  const loose = () => w.bodies.filter((b) => !b.fixed), dist = (b) => { n.copy(b.object.position).project(w.camera); const [W, H] = w.size; return Math.hypot((n.x - w.pointer.x) * W, (n.y - w.pointer.y) * H) / 2 / w.zoom; };
  function targets(mode = k["press-target"]) { if (mode === "all-bodies") return loose().map((b) => [b, 1]); if (mode === "clicked-only") return down ? [[down, 1]] : []; const l = loose().map((b) => [b, dist(b)]).sort((a, b) => a[1] - b[1]); if (mode === "nearest-n") return l.slice(0, k["nearest-n"]).map(([b]) => [b, 1]); const r = k["inside-radius"]; return l.filter((x) => x[1] < r).map(([b, q]) => [b, 1 - q / r]); }
  function throwNow() { const now = performance.now(); if (now - threw < k["throw-cooldown"]) return; threw = now; const m = k["throw-magnitude"], list = (k["throw-target"] === "same" ? targets().map((x) => x[0]) : loose()); if (reducedMotion) { const b = w.cast?.(); if (b) w.throwAll(.5, [b]); return; }
    if (k["throw-axes"] === "random-all") w.throwAll(m, list); else { w.throwAll(m * .3, list); const R = new T.Vector3(1, 0, 0).applyQuaternion(w.camera.quaternion), U = new T.Vector3(0, 1, 0).applyQuaternion(w.camera.quaternion); for (const b of list) { let x = Math.random() * 2 - 1, y = Math.random() * 2 - 1; if (k["throw-axes"] === "away-from-pointer") { n.copy(b.object.position).project(w.camera); const [W, H] = w.size; x = (n.x - w.pointer.x) * W; y = (n.y - w.pointer.y) * H; const l = Math.hypot(x, y) || 1; x /= l; y /= l; } d.copy(R).multiplyScalar(x * m).addScaledVector(U, y * m); b.body.velocity.set(b.body.velocity.x + d.x, b.body.velocity.y + d.y, b.body.velocity.z + d.z); } } }
  el.addEventListener("pointerdown", (e) => { if (e.target.closest?.("a,button,input,[data-no-shove]")) return; down = w.cast?.() || true; id = e.pointerId; mark.style.scale = "1.8"; if (k["cursor-affordance"] === "grab-cursor") el.style.cursor = "grabbing"; w.wake?.(3); }, { signal: ac.signal });
  for (const ev of ["pointerup", "pointercancel"]) addEventListener(ev, (e) => { if (!down || e.pointerId !== id) return; mark.style.scale = "1"; if (ev === "pointerup") throwNow(); down = null; look(); }, { signal: ac.signal });
  addEventListener("pointermove", (e) => { mark.style.translate = `${e.clientX}px ${e.clientY}px`; mark.style.opacity = e.pointerType === "mouse" && el.contains(e.target) && !e.target.closest?.("a,button,input,[data-no-shove]") ? 1 : 0; }, { signal: ac.signal, passive: true });
  document.addEventListener("pointerleave", () => { mark.style.opacity = 0; have = false; }, { signal: ac.signal });
  addEventListener("keydown", (e) => { if (k.keyboard && e.key === " " && !e.target.closest?.("a,button,input,select,textarea")) { e.preventDefault(); throwNow(); } }, { signal: ac.signal });
  const off = w.onFrame((dt) => {
    if (w.pointer.x > 2) { have = false; return; } if (!have) { last.copy(w.pointer); have = true; }
    const [W, H] = w.size; v.set((w.pointer.x - last.x) * W / 2, (w.pointer.y - last.y) * H / 2).divideScalar(w.zoom * Math.max(dt, .004)); last.copy(w.pointer);
    const gain = reducedMotion ? 0 : down ? 1 : k["shove-while-idle"]; if (!gain || v.lengthSq() < 1e-4) return; v.clampLength(0, 8);
    p.set(1, 0, 0).applyQuaternion(w.camera.quaternion).multiplyScalar(v.x); d.set(0, 1, 0).applyQuaternion(w.camera.quaternion).multiplyScalar(v.y).add(p);
    for (const [b, s] of targets()) { if (b === true || b.fixed) continue; const g = s * gain * k["shove-strength"] * (1 - Math.exp(-dt * 9)) / Math.max(.4, b.body.mass), q = b.body.velocity; q.set(q.x + (d.x - q.x) * g, q.y + (d.y - q.y) * g, q.z + (d.z - q.z) * g); const o = b.body.angularVelocity; o.set(o.x - d.y * g * .25, o.y + d.x * g * .25, o.z); }
  });
  look();
  return { ok: true, throwNow, update(x) { Object.assign(k, x); look(); }, destroy() { off(); ac.abort(); mark.remove(); el.style.cursor = ""; } };
}
