// library/features/pointer-proximity-surface-glow/feature.js
// The pointer is a world position. A ray from the canvas is solved against the exhibit meshes and the hit point
// is fed to the surfaces as a uniform, so nearby pieces light up blue-white as the cursor sweeps across them -
// attenuated by distance from the object centre and by the pointer's height, so a pointer far above the bench
// does nothing. Because the pieces are instances, the nearest piece can also be singled out as a highlight, and
// the strength is allowed to depend on where the tour is: strong at the entrance object, quiet inside the corridor.
//
// Adapted from three.js examples/webgl_raycaster_bvh.html (MIT, (c) three.js authors) for the raycast-against-
// instance-mesh pattern, and from three's own shader-chunk injection in examples/webgl_shaders_ocean.html (MIT).
// Written from the study notes in library/sources/sites/igloo.yaml, which marks the visible glow itself as a guess.
import { coarsePointer, reducedMotion } from "../../demo-kit/kit.js";

export const defaults = {
  "target-meshes": [],                    // meshes to solve the pointer against (page supplies them)
  "glow-radius": 5,                       // world units
  "glow-colour": "#7FA6E6",
  "glow-strength": 0.85,
  "centre-attenuation": true,             // fade with distance from the object centre
  "height-fade": true,                    // smoothstep(-0.5, 2, pointer.y) as the studied shader did
  "interpolate-in": true,                 // the pointer's world point is eased, never teleported
  "pointer-ease": 0.18,                   // chase factor per frame at 60 fps
  "strength-on-press": 1.5,               // multiplier while the pointer is down
  "off-pointer-fade": 0.6,                // seconds it takes to fade out when the pointer leaves
  "nearest-piece-highlight": true,
  "piece-highlight-colour": "#FFFFFF",
  "idle-strength": 0.12,                  // what is left when nothing points
  "native-cursor": "keep",                // | hide | crosshair
  "strength-by-tour": [1, 0.45, 0.2],     // one value per exhibit, eased between
  "idle-breathe": true,
  "cost-guard": 40,                       // raycasts per second ceiling
  "dom-fallback": true,                   // no WebGL: the nearest html card takes the tint instead
  // seam (not a design knob): the uniforms of the patched material + the camera to solve the ray with
  uniforms: null,                       // {uMouse, uGlowRadius, uGlowStrength, uGlowColour, uHighlight,...}
  world: null, canvas: null, pieces: [],
};

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const host = (root && root.nodeType === 1) ? root : document.body;
  const canvas = k.canvas || (host.querySelector && host.querySelector("canvas")) || host;
  const u = k.uniforms;
  if (!u || !k.world || !k["target-meshes"].length) {
    // no WebGL path: keep the register with a css tint on the nearest html card
    if (k["dom-fallback"]) host.classList.add("pointer-proximity-surface-glow-dom");
    return { update() {}, destroy() {}, unsupported: true };
  }
  const THREE = k.THREE;
  const camera = (k.world && k.world.camera) || k.camera;
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const hit = { point: new THREE.Vector3(0, -999, 0), inside: false, press: false, leaving: 0 };
  const cur = { point: new THREE.Vector3(0, -999, 0), strength: 0 };
  let lastRay = 0;
  let pointerSeen = false;

  const toNdc = (e) => {
    const b = canvas.getBoundingClientRect();
    ndc.x = ((e.clientX - b.left) / b.width) * 2 - 1;
    ndc.y = -(((e.clientY - b.top) / b.height) * 2 - 1);
    return ndc;
  };

  function solve(e) {
    const now = performance.now();
    if (now - lastRay < 1000 / Math.max(1, k["cost-guard"])) return;
    lastRay = now;
    ray.setFromCamera(toNdc(e), camera);
    const found = ray.intersectObjects(k["target-meshes"], true);
    if (found.length) {
      hit.point.copy(found[0].point);
      hit.inside = true;
      pointerSeen = true;
      hit.leaving = 0;
      if (k["nearest-piece-highlight"] && k.pieces.length) {
        let best = -1, bestD = Infinity;
        for (let i = 0; i < k.pieces.length; i++) {
          const d = k.pieces[i].centroid.distanceToSquared(hit.point);
          if (d < bestD) { bestD = d; best = i; }
        }
        u.uHighlight.value = best;
      }
    } else {
      hit.inside = false;
      pointerSeen = false;
    }
  }

  const onMove = (e) => { if (e.pointerType === "touch") return; solve(e); };
  const onDown = (e) => { hit.press = true; solve(e); };
  const onUp = () => { hit.press = false; };
  const onLeave = (e) => { hit.leaving = k["off-pointer-fade"]; pointerSeen = false; if (u) u.uHighlight.value = -1; };
  const onTouch = (e) => {
    if (e.touches && e.touches.length) solve({ clientX: e.touches[0].clientX, clientY: e.touches[0].clientY });
  };

  canvas.addEventListener("pointermove", onMove, true);
  canvas.addEventListener("pointerdown", onDown, true);
  canvas.addEventListener("pointerup", onUp, true);
  canvas.addEventListener("pointerleave", onLeave, true);
  canvas.addEventListener("touchstart", onTouch, { passive: true });
  canvas.addEventListener("touchmove", onTouch, { passive: true });
  if (k["native-cursor"] === "hide") canvas.style.cursor = "none";
  else if (k["native-cursor"] === "crosshair") canvas.style.cursor = "crosshair";

  let clock = 0;
  function update(dt, state) {
    clock += dt;
    const chase = reducedMotion ? 1 : 1 - Math.pow(1 - k["pointer-ease"], (dt || 0.016) * 60);
    // where the tour is decides how loud the pointer is
    const idx = state ? Math.max(0, state.exhibit || 0) : 0;
    const list = k["strength-by-tour"];
    const want = (list[idx % list.length] ?? list[0]) * (hit.press ? k["strength-on-press"] : 1);
    const live = (pointerSeen && (hit.inside || hit.leaving > 0)) ? want : k["idle-strength"];
    cur.strength += (live - cur.strength) * chase;
    if (hit.leaving > 0) hit.leaving = Math.max(0, hit.leaving - dt);
    if (k["interpolate-in"] || reducedMotion === false) cur.point.lerp(hit.point, reducedMotion ? 1 : chase);
    u.uMouse.value.copy(cur.point);
    u.uGlowStrength.value = cur.strength * (k["idle-breathe"] && !pointerSeen
      ? 0.6 + 0.4 * Math.sin(clock * 1.6) : 1);
    u.uGlowRadius.value = k["glow-radius"];
    u.uGlowColour.value.set(k["glow-colour"]);
    u.uHighlightColour.value.set(k["piece-highlight-colour"]);
  }

  return {
    update(next) {
      Object.assign(k, next);
      u.uGlowRadius.value = k["glow-radius"];
    },
    destroy() {
      canvas.removeEventListener("pointermove", onMove, true);
      canvas.removeEventListener("pointerdown", onDown, true);
      canvas.removeEventListener("pointerup", onUp, true);
      canvas.removeEventListener("pointerleave", onLeave, true);
      canvas.removeEventListener("touchstart", onTouch);
      canvas.removeEventListener("touchmove", onTouch);
      u.uGlowStrength.value = 0;
      u.uHighlight.value = -1;
    },
    updateLive: update,
    state: hit, values: k,
  };
}
