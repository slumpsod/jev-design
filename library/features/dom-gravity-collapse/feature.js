// library/features/dom-gravity-collapse/feature.js
//
// One key press drops the hero object into a pile: every part becomes a body in a small local physics loop
// (no library), falls onto a floor line the page already draws, bounces (vy *= -0.36) with friction (vx *=
// 0.985), sticks settling flat, each impact firing a sound event. Nobody touching the page for N seconds
// shrinks everything (*0.86 per frame) and then the object is rebuilt and tells its story again - the page can
// never be left looking broken. Bodies are the real elements: their existing transform is kept and composed
// under a translation, so a hand that was rotated stays rotated while it falls.
//
// Our own build of the technique recorded in library/sources/sites/petrillo.yaml (study only - none of that
// site's markup, copy, code, fonts or assets are used). No third-party code (the YAML's `needs:` is empty):
// gravity, bounce and friction are plain per-frame arithmetic normalised by dt; the rebuild is eased with the
// page's shared cubic-bezier, solved locally.
//
// Published contract: fires "jev:impact" CustomEvents on the host with { detail: { strength, body } } - the
// handle synth-oscillator-sfx uses; writes --gravity-t (0..1 collapse progress) on the host.
import { reducedMotion, coarsePointer } from "../../demo-kit/kit.js";

const EASE_HOME = ((x1, y1, x2, y2) => {                 // cubic-bezier(0.16,1,0.3,1) - land flat, no overshoot
  const px = (t) => 3 * (1 - t) * (1 - t) * t * x1 + 3 * (1 - t) * t * t * x2 + t * t * t;
  const py = (t) => 3 * (1 - t) * (1 - t) * t * y1 + 3 * (1 - t) * t * t * y2 + t * t * t;
  return (x) => { let t = x; for (let i = 0; i < 16; i++) { const e = px(t) - x; if (Math.abs(e) < 1e-4) break;
    t = Math.min(1, Math.max(0, t - e * 0.5)); } return py(t); };
})(0.16, 1, 0.3, 1);

export const defaults = {
  "trigger": "escape-key",                     // | click-on-object | dedicated-button | keyboard-combination
  "body-set": "[data-gravity-body]",           // selector for the hero object's parts
  "body-count": 20,
  "gravity": 1.6,                              // px per frame at 60fps, scaled by dt
  "floor-line": "ticker-strip",                // | footer-rule | bottom-edge | custom-y
  "floor-selector": "[data-floor-line]",
  "floor-y": null,                              // px from the viewport top when floor-line is custom-y
  "bounce": 0.36,
  "friction": 0.985,
  "spin": 6,                                   // deg per second at spawn
  "spawn-velocity-source": "last-drag-velocity",  // | random-spread | straight-down
  "side-walls": false,
  "pile": true,                                // bodies come to rest on the ones already settled under them
  "impact-sound": true,
  "squash-on-impact": 0.12,
  "settle-epsilon": 0.2,
  "auto-shrink-after": 6,                      // s of no interaction before the pile shrinks away
  "shrink-factor-per-frame": 0.86,
  "rebuild-duration": 0.7,                     // s
  "idle-home-seconds": 20,                     // s; a slow pass always brings the object home
  "allow-retrigger": true,
  "bodies-are-styled": true,
  "phone-body-count": 10,
};

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const host = (root && root.nodeType === 1) ? root : document.body;
  let bodies = [], running = false, raf = 0, last = 0, idleAt = 0, shrink = 0, lastDrag = { x: 0, y: 0 };
  let homes = [], off = [], keyCombo = 0, stage = null;

  function floorY() {
    if (k["floor-line"] === "custom-y" && k["floor-y"] != null) return +k["floor-y"];
    const sel = k["floor-selector"] || "[data-floor-line]";
    const el = host.querySelector?.(sel);
    const r = el && el.getBoundingClientRect ? el.getBoundingClientRect() : null;
    if (k["floor-line"] === "bottom-edge" || !r || !r.height) return innerHeight - 8;
    return r.top;                                 // the strip the page already draws is the floor
  }

  function pick() {
    const limit = Math.round(coarsePointer ? Math.min(+k["phone-body-count"], +k["body-count"]) : +k["body-count"]);
    const all = [...(host.querySelectorAll(k["body-set"]) || [])];
    return all.slice(0, Math.max(1, limit));
  }

  // A body carries only its own delta: dx/dy/rot/scale, composed OUTSIDE whatever transform the element has.
  function spawn() {
    const els = pick();
    bodies = els.map((el) => {
      const r = el.getBoundingClientRect();
      const u = (el.dataset && el.dataset.dragV) ? el.dataset.dragV : null;
      const v = k["spawn-velocity-source"] === "straight-down" ? { x: 0, y: 2 }
        : k["spawn-velocity-source"] === "random-spread" ? { x: (Math.random() - 0.5) * 7, y: -Math.random() * 3 }
        : { x: lastDrag.x * 0.5, y: lastDrag.y * 0.5 - 1 };
      return { el, home: { x: r.left, y: r.top, w: r.width, h: r.height },
        base: el.style.transform || "", x: 0, y: 0, vx: v.x, vy: v.y, rot: 0, vr: (Math.random() - 0.5) * 2 * +k["spin"],
        s: 1, sq: 1, settled: false, r };
    });
    homes = bodies.map((b) => ({ x: 0, y: 0, rot: 0, s: 1 }));
  }

  function write(b) {
    // the individual properties compose outside the element's own transform, so a part something else keeps turning can still fall
    b.el.style.translate = `${b.x.toFixed(2)}px ${b.y.toFixed(2)}px`; b.el.style.rotate = `${b.rot.toFixed(2)}deg`; b.el.style.scale = `${(b.s * (2 - b.sq)).toFixed(3)} ${(b.s * b.sq).toFixed(3)}`;
  }
  function clear(b) {
    b.el.style.translate = b.el.style.rotate = b.el.style.scale = "";
  }

  function step(now) {
    raf = 0;
    if (!running) return;
    const dt = Math.min(0.05, (now - last) / 1000) || 0.016;
    const g = +k["gravity"] * 60, floor = floorY();                 // px per frame at 60fps -> px per second
    const wallL = k["side-walls"] ? 0 : -Infinity, wallR = k["side-walls"] ? innerWidth : Infinity;
    let moving = 0;
    bodies.forEach((b) => {
      if (b.settled) return;
      b.vy += g * dt;                                // gravity, dt-normalised
      b.x += b.vx * 60 * dt; b.y += b.vy * 60 * dt;
      b.rot += b.vr * dt;
      let fy = floor;
      if (k["pile"]) for (const o of bodies) if (o.settled && o !== b) {
        const ax = b.home.x + b.x, bx = o.home.x + o.x, over = Math.min(ax + b.home.w, bx + o.home.w) - Math.max(ax, bx), top = o.home.y + o.y;
        if (over > Math.min(b.home.w, o.home.w) * .35 && top < fy && b.home.y + b.y + b.home.h - top < b.home.h * .6) fy = top;
      }
      const bottom = b.home.y + b.y + b.home.h;
      if (bottom >= fy) {
        b.y = fy - (b.home.y + b.home.h);
        const hard = Math.abs(b.vy) > (+k["settle-epsilon"]);
        if (hard && b.vy > 3) b.sq = 1 - Math.min(0.4, +k["squash-on-impact"]);
        b.vy *= -(+k["bounce"]); b.vx *= Math.min(+k["friction"], 0.94);
        if (hard) {
          host.dispatchEvent(new CustomEvent("jev:impact", { detail: { strength: Math.min(1, Math.abs(b.vy) / 12), body: b.home.w } }));
        }
      }
      b.sq += (1 - b.sq) * Math.min(1, 8 * dt);
      if (b.x + b.home.x < wallL) { b.x = wallL - b.home.x; b.vx *= -1; }
      if (b.x + b.home.x + b.home.w > wallR) { b.x = wallR - b.home.x - b.home.w; b.vx *= -1; }
      if (Math.abs(b.vx) < 0.4 && Math.abs(b.vy) < 0.9 &&
          Math.abs(b.y - (fy - b.home.y - b.home.h)) < 1) {
        b.settled = true; b.vy = 0; b.vx = 0; b.vr = 0;
      } else moving++;
      if (bottom >= fy) b.vr *= 0.9;
      write(b);
    });
    const sinceIdle = (now - idleAt) / 1000;
    if (sinceIdle > +k["auto-shrink-after"]) {        // nobody touched it: the pile steps aside, then rebuilds
      shrink = Math.max(0.02, shrink * +k["shrink-factor-per-frame"]);
      bodies.forEach((b) => { b.s = shrink; write(b); });
      host.style.setProperty("--gravity-t", shrink.toFixed(3));
      if (shrink < 0.06) rebuild();
      else raf = requestAnimationFrame(step);
      return;
    }
    if (!moving) { if (sinceIdle > +k["idle-home-seconds"]) rebuild(); else raf = requestAnimationFrame(step); return; }
    host.style.setProperty("--gravity-t", "1.000");
    raf = requestAnimationFrame(step);
  }

  // Rebuild: the same elements ease home on the page's shared curve, transforms restored, then physics is
  // re-armed for the next press.
  function rebuild() {
    running = false;
    const t0 = performance.now(), dur = Math.max(0.15, +k["rebuild-duration"]) * 1000;
    const from = bodies.map((b) => ({ x: b.x, y: b.y, rot: b.rot, s: b.s }));
    cancelAnimationFrame(raf); raf = 0;
    const anim = (now) => {
      const p = Math.min(1, (now - t0) / dur), e = EASE_HOME(p);
      bodies.forEach((b, i) => {
        if (p >= 1) { clear(b); return; }
        b.x = from[i].x * (1 - e); b.y = from[i].y * (1 - e); b.rot = from[i].rot * (1 - e);
        b.s = from[i].s + (1 - from[i].s) * e;
        write(b);
      });
      if (p < 1) requestAnimationFrame(anim);
      else { shrink = 1; bodies = []; host.style.setProperty("--gravity-t", "1.000"); host.dispatchEvent(new CustomEvent("jev:rebuilt")); }
    };
    requestAnimationFrame(anim);
  }

  function collapse() {
    if (running) { if (!k["allow-retrigger"]) return; bodies.forEach((b) => { b.settled = false; b.vy = -6 - Math.random() * 8; b.vx = (Math.random() - 0.5) * 10; b.vr = (Math.random() - 0.5) * 60; }); }
    if (!bodies.length) spawn();
    if (reducedMotion) {                    // fallback: nothing falls - the parts fade out in a stagger,
      bodies.forEach((b, i) => setTimeout(() => { b.el.style.opacity = "0"; }, 40 + i * 50));
      setTimeout(() => { bodies.forEach((b) => { b.el.style.opacity = ""; b.settled = false; }); rebuild(); },
        320 + bodies.length * 50);
      host.style.setProperty("--gravity-t", "0.000");
      return;
    }
    idleAt = performance.now();
    if (k["spawn-velocity-source"] === "last-drag-velocity" && !lastDrag.x && !lastDrag.y)
      bodies.forEach((b) => { b.vx = (Math.random() - 0.5) * 6; b.vy = -2 - Math.random() * 4; });
    shrink = 1; running = true; last = performance.now();
    if (!raf) raf = requestAnimationFrame(step);
  }

  // triggers
  const onKey = (e) => {
    if (k["trigger"] !== "escape-key" && k["trigger"] !== "keyboard-combination") return;
    if (k["trigger"] === "escape-key" ? e.key === "Escape" : e.shiftKey && e.key.toLowerCase() === "g") collapse();   // the combination is Shift+G
  };
  const onClick = (e) => {
    if (k["trigger"] !== "click-on-object" && k["trigger"] !== "dedicated-button") return;
    const t = e.target;
    if (t.closest?.(k["trigger"] === "click-on-object" ? k["body-set"] : "[data-gravity-button]")) collapse();
  };
  const onMove = (e) => { lastDrag = { x: e.movementX || 0, y: e.movementY || 0 }; idleAt = performance.now(); };
  const onDown = (e) => { idleAt = performance.now(); };
  addEventListener("keydown", onKey); off.push(() => removeEventListener("keydown", onKey));
  host.addEventListener("pointerdown", onClick); off.push(() => host.removeEventListener("pointerdown", onClick));
  host.addEventListener("pointermove", onMove); off.push(() => host.removeEventListener("pointermove", onMove));
  const onVis = () => { if (document.hidden) { cancelAnimationFrame(raf); running = false; }
    else if (bodies.length && !running) { running = true; last = performance.now(); raf = requestAnimationFrame(step); } };
  document.addEventListener("visibilitychange", onVis);

  return {
    update(next) { Object.assign(k, next); },
    collapse, rebuild,
    state() { return { bodies: bodies.length, running, settled: bodies.filter((b) => b.settled).length }; },
    destroy() { off.forEach(f => f()); document.removeEventListener("visibilitychange", onVis); cancelAnimationFrame(raf); running = false;
      bodies.forEach(clear); },
  };
}
