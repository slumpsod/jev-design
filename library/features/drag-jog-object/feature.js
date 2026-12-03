// library/features/drag-jog-object/feature.js
//
// The hero object is an instrument. Every part that can be held is a pair: the true value the page computes and the
// offset the visitor added. Only true plus offset is ever drawn, so the object stays itself, bent. While held the part
// follows with a scratch-like lag; let go, and the same loop that drew the drag damps the offset home and locks it.
//
// Our own build of the technique recorded in library/sources/sites/petrillo.yaml (study only). No third-party code.
//
// A part is any DOM or SVG node marked [data-jog], its value the mode (angular | axis-x | axis-y | radial | free; empty =
// the drag-mode-per-handle knob). Inside it, optional: [data-jog-grip] is what is grabbed (default: the part itself) and
// [data-jog-pivot] a node whose centre the part turns about (default: the part's centre). data-jog-min / -max clamp the
// offset, data-jog-label names it. The module writes the individual properties rotate / translate / scale, and --jog-a,
// --jog-x, --jog-y, --jog-r on the part. The page's own motion comes in through `truth`: (part element, seconds) =>
// { a, x, y, r }. Events on the host: jev:drag-rub, jev:drag-lock, jev:jog-auto, jev:jog-mod, all { detail: { strength } };
// synth-oscillator-sfx listens for the first with its "rub" voice.
import { reducedMotion, coarsePointer } from "../../demo-kit/kit.js";

export const defaults = {
  "handles": "[data-jog]",                      // which parts are grabbable
  "grab-radius": 22,                            // px
  "min-hit-area": 44,                           // px
  "drag-mode-per-handle": "angular",            // | axis-x | axis-y | radial | free - for parts that do not name one
  "scratch-decay": 0.9,
  "return-offset-decay": 0.86,
  "return-velocity-decay": 0.82,
  "lock-epsilon": 0.4,                          // px, or deg for angular parts
  "return-on-release": true,
  "idle-return-seconds": 20,
  "auto-event-seconds": 6,
  "show-selection-box": true,
  "affordance-hint": "one-short-line",          // | cursor-change-only | accessible-name-only | none
  "hint-copy": "Take hold of it",
  "modulation-knob": true,
  "modulation-range": "0.7 to 1.4",
  "modulation-label": "Size",
  "keyboard-jog": true,
  "multi-touch": 1,
  "jog-sound": false,
  "aria-state": "one polite announcement on lock",   // "none" keeps it silent
  "park-when-offscreen": true,
  "truth": null,
};

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const host = root?.nodeType === 1 ? root : document.body;
  const off = [], sessions = new Map();
  const on = (t, type, fn, o) => { t.addEventListener(type, fn, o); off.push(() => t.removeEventListener(type, fn, o)); };
  const fire = (name, strength, extra) => host.dispatchEvent(new CustomEvent(name, { detail: { strength, ...extra } }));
  const zero = () => ({ a: 0, x: 0, y: 0, r: 0 }), keys = ["a", "x", "y", "r"];
  const AXES = { angular: ["a"], "axis-x": ["x"], "axis-y": ["y"], radial: ["r"], free: ["x", "y"] };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  const parts = [...host.querySelectorAll(k.handles)].map((el) => {
    const grip = [...el.querySelectorAll("[data-jog-grip]")].find((g) => g.closest(k.handles) === el) || el;   // parts may nest: an arm holds the next arm
    const p = { el, grip, off: zero(), vel: zero(), target: zero(), held: false, pinned: false, home: true,
      pivot: el.querySelector(":scope > [data-jog-pivot]") || el, min: +(el.dataset.jogMin ?? -Infinity), max: +(el.dataset.jogMax ?? Infinity),
      label: el.dataset.jogLabel || grip.getAttribute("aria-label") || "part", had: { label: grip.getAttribute("aria-label"), tab: grip.getAttribute("tabindex"), role: grip.getAttribute("role") } };
    grip.style.touchAction = "none"; grip.classList.add("drag-jog-grip");
    return p;
  });
  const mode = (p) => p.el.dataset.jog || k["drag-mode-per-handle"];
  const centre = (p) => { const b = p.pivot.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; };

  // ---- the foreground: selection box, hint, announcement, modulation knob
  const box = document.createElement("div"); box.className = "drag-jog-box"; box.innerHTML = "<i></i><i></i><i></i><i></i>"; box.setAttribute("aria-hidden", "true"); host.append(box);
  const hint = document.createElement("p"); hint.className = "drag-jog-hint"; host.append(hint);
  const live = document.createElement("p"); live.className = "drag-jog-live"; live.setAttribute("aria-live", "polite"); host.append(live);
  const dial = document.createElement("div"); dial.className = "drag-jog-mod"; dial.tabIndex = 0; dial.setAttribute("role", "slider"); dial.innerHTML = "<b></b><span></span>"; host.append(dial);
  let factor = 1;
  const range = () => { const m = String(k["modulation-range"]).match(/[\d.]+/g) || [.7, 1.4]; return [+m[0], +m[1]]; };
  function setFactor(v) {
    const [lo, hi] = range(); factor = clamp(v, lo, hi);
    host.style.setProperty("--jog-mod", factor.toFixed(3)); dial.style.setProperty("--at", ((factor - lo) / (hi - lo || 1)).toFixed(3));
    dial.setAttribute("aria-valuemin", lo); dial.setAttribute("aria-valuemax", hi); dial.setAttribute("aria-valuenow", factor.toFixed(2));
    dial.lastChild.textContent = `${k["modulation-label"]} ${Math.round(factor * 100)}%`;
  }
  let turn = null;
  on(dial, "pointerdown", (e) => { turn = { y: e.clientY, f: factor }; try { dial.setPointerCapture(e.pointerId); } catch {} e.stopPropagation(); });
  on(dial, "pointermove", (e) => { if (!turn) return; const [lo, hi] = range(); setFactor(turn.f + (turn.y - e.clientY) / 160 * (hi - lo)); fire("jev:jog-mod", .3, { factor }); });
  for (const t of ["pointerup", "pointercancel"]) on(dial, t, () => { turn = null; });
  on(dial, "dblclick", () => setFactor(1));
  on(dial, "keydown", (e) => { const d = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 }[e.key]; if (d) { const [lo, hi] = range(); setFactor(factor + d * (hi - lo) / 20); fire("jev:jog-mod", .3, { factor }); e.preventDefault(); } });

  // ---- what the pointer is near: the grip itself, or any grip whose padded box it falls in
  function find(e) {
    const direct = e.target.closest?.(".drag-jog-grip");
    const p = direct && parts.find((q) => q.grip === direct); if (p) return p;
    if (e.target.closest?.("a,button,input,.drag-jog-mod")) return null;
    let best = null, near = Infinity;
    for (const q of parts) {
      const b = q.grip.getBoundingClientRect(), g = +k["grab-radius"], mx = Math.max(g, (k["min-hit-area"] - b.width) / 2), my = Math.max(g, (k["min-hit-area"] - b.height) / 2);
      if (e.clientX < b.left - mx || e.clientX > b.right + mx || e.clientY < b.top - my || e.clientY > b.bottom + my) continue;
      const d = Math.hypot(e.clientX - b.left - b.width / 2, e.clientY - b.top - b.height / 2); if (d < near) { near = d; best = q; }
    }
    return best;
  }
  const limit = (p, n, v) => AXES[mode(p)].includes(n) ? clamp(v, p.min, p.max) : 0;
  let idle = performance.now(), autoFired = false, rubAt = 0, hovered = null, lastPart = null;
  const awake = () => { idle = performance.now(); autoFired = false; start(); };

  function down(e) {
    awake();
    if (e.button || sessions.size >= k["multi-touch"]) return;
    const p = find(e); if (!p || p.held) return;
    const c = centre(p);
    p.held = true; p.home = p.pinned = false; lastPart = p; p.vel = zero(); p.target = { ...p.off };
    sessions.set(e.pointerId, { p, x: e.clientX, y: e.clientY, ang: Math.atan2(e.clientY - c.y, e.clientX - c.x), rad: Math.hypot(e.clientX - c.x, e.clientY - c.y) || 1, from: { ...p.off }, c });
    try { p.grip.setPointerCapture(e.pointerId); } catch {}
    host.classList.add("drag-jog-holding"); hint.classList.add("gone");
    if (e.pointerType !== "touch" && p.grip.tabIndex >= 0) p.grip.focus?.({ preventScroll: true });
    e.preventDefault();
  }
  function move(e) {
    const s = sessions.get(e.pointerId);
    if (!s) { if (e.pointerType === "mouse") { const h = find(e); if (h !== hovered) { hovered = h; host.style.cursor = h && k["affordance-hint"] !== "none" ? "grab" : ""; } } return; }
    awake();
    const { p } = s, m = mode(p);
    if (m === "angular") { let a = (Math.atan2(e.clientY - s.c.y, e.clientX - s.c.x) - s.ang) * 180 / Math.PI + s.from.a; a -= Math.round((a - p.target.a) / 360) * 360; p.target.a = limit(p, "a", a); }
    if (m === "axis-x" || m === "free") p.target.x = limit(p, "x", s.from.x + e.clientX - s.x);
    if (m === "axis-y" || m === "free") p.target.y = limit(p, "y", s.from.y + e.clientY - s.y);
    if (m === "radial") p.target.r = limit(p, "r", s.from.r + Math.hypot(e.clientX - s.c.x, e.clientY - s.c.y) - s.rad);
    const now = performance.now();
    if (k["jog-sound"] && now - rubAt > 90) { rubAt = now; fire("jev:drag-rub", clamp(Math.hypot(e.movementX || 0, e.movementY || 0) / 30, .1, 1), { x: e.clientX }); }
  }
  function up(e) {
    const s = sessions.get(e.pointerId); if (!s) return;
    sessions.delete(e.pointerId); s.p.held = false; if (!k["return-on-release"]) s.p.pinned = true;
    if (!sessions.size) host.classList.remove("drag-jog-holding");
    awake();
  }
  on(host, "pointerdown", down); on(window, "pointermove", move, { passive: true }); on(window, "pointerup", up); on(window, "pointercancel", up);

  function key(e) {
    const p = parts.find((q) => q.grip === e.target); if (!p || !k["keyboard-jog"]) return;
    const m = mode(p), d = { ArrowRight: [1, 1, 0], ArrowDown: [1, 0, 1], ArrowLeft: [-1, -1, 0], ArrowUp: [-1, 0, -1] }[e.key];
    if (d) {
      const step = e.shiftKey ? 3 : 1; p.pinned = true; p.home = false; lastPart = p;
      if (m === "angular") p.target.a = limit(p, "a", p.target.a + d[0] * 6 * step); else if (m === "radial") p.target.r = limit(p, "r", p.target.r - d[2] * 10 * step + d[1] * 10 * step);
      else { p.target.x = limit(p, "x", p.target.x + d[1] * 10 * step); p.target.y = limit(p, "y", p.target.y + d[2] * 10 * step); }
      if (k["jog-sound"]) fire("jev:drag-rub", .3);
    } else if (e.key === "Enter" || e.key === " ") { p.pinned = true; p.target = { ...p.off }; p.vel = zero(); lock(p); }
    else if (e.key === "Escape") { p.pinned = false; }
    else return;
    e.preventDefault(); e.stopPropagation(); awake();
  }
  on(host, "keydown", key);

  function lock(p) { fire("jev:drag-lock", .5, { part: p.label }); if (k["aria-state"] !== "none") live.textContent = `${p.label} locked`; }

  // ---- one loop: follow while held, damp home while not
  let raf = 0, last = 0, seen = true, t0 = performance.now();
  function frame(now) {
    raf = 0; const dt = clamp((now - last) / 1000 || 1 / 60, .001, .05), f = dt * 60; last = now;
    const still = (now - idle) / 1000;
    if (still > k["idle-return-seconds"]) for (const p of parts) if (!p.held) p.pinned = false;
    if (still > k["auto-event-seconds"] && !autoFired) { autoFired = true; fire("jev:jog-auto", .4); }
    for (const p of parts) {
      if (p.held || p.pinned) {
        for (const n of keys) {
          const lag = p.target[n] - p.off[n];
          if (reducedMotion) { p.off[n] = p.target[n]; continue; }
          p.vel[n] = (p.vel[n] + lag * .035 * f) * Math.pow(k["scratch-decay"], f);
          p.off[n] += lag * (1 - Math.pow(.72, f)) + p.vel[n] * f * .35;
        }
      } else if (!p.home) {
        let far = 0;
        for (const n of keys) {
          if (reducedMotion) p.off[n] = p.vel[n] = 0;
          p.vel[n] *= Math.pow(k["return-velocity-decay"], f); p.off[n] = p.off[n] * Math.pow(k["return-offset-decay"], f) + p.vel[n] * f * .35;
          far = Math.max(far, Math.abs(p.off[n]), Math.abs(p.vel[n]));
        }
        p.target = { ...p.off };
        if (far < k["lock-epsilon"]) { p.off = zero(); p.vel = zero(); p.target = zero(); p.home = true; lock(p); }
      }
      const t = (k.truth && k.truth(p.el, (now - t0) / 1000, reducedMotion)) || {}, v = {}; for (const n of keys) v[n] = (t[n] || 0) + p.off[n];
      const st = p.el.style;
      st.setProperty("--jog-a", v.a.toFixed(2) + "deg"); st.setProperty("--jog-x", v.x.toFixed(1) + "px"); st.setProperty("--jog-y", v.y.toFixed(1) + "px"); st.setProperty("--jog-r", v.r.toFixed(1) + "px");
      st.rotate = `${v.a.toFixed(2)}deg`; st.translate = `${v.x.toFixed(1)}px ${v.y.toFixed(1)}px`; if (v.r || st.scale) st.scale = Math.max(.2, 1 + v.r / 120).toFixed(3);
    }
    // the box is drawn round whatever is held, or focused from the keyboard
    const h = parts.find((p) => p.held) || parts.find((p) => p.grip === document.activeElement && p.grip.matches(":focus-visible"));
    box.classList.toggle("on", !!(h && k["show-selection-box"]));
    if (h) { const b = h.grip.getBoundingClientRect(), o = host.getBoundingClientRect(); box.style.cssText = `left:${b.left - o.left - 10}px;top:${b.top - o.top - 10}px;width:${b.width + 20}px;height:${b.height + 20}px`; }
    if (seen && (k.truth || h || still < Math.max(k["idle-return-seconds"], k["auto-event-seconds"]) + 1 || parts.some((p) => !p.home && !p.pinned))) raf = requestAnimationFrame(frame);
  }
  function start() { if (!raf && seen) { last = performance.now(); raf = requestAnimationFrame(frame); } }
  const io = new IntersectionObserver(([e]) => { seen = !k["park-when-offscreen"] || e.isIntersecting; seen ? start() : (cancelAnimationFrame(raf), raf = 0); }); io.observe(host);

  function dress() {
    host.classList.add("drag-jog-host"); hint.textContent = k["hint-copy"]; hint.hidden = k["affordance-hint"] !== "one-short-line"; dial.hidden = !k["modulation-knob"];
    dial.setAttribute("aria-label", k["modulation-label"]); setFactor(factor);
    for (const p of parts) {
      if (k["keyboard-jog"]) p.grip.setAttribute("tabindex", "0"); else p.grip.removeAttribute("tabindex");
      p.grip.setAttribute("role", "button"); p.grip.setAttribute("aria-label", k["affordance-hint"] === "none" ? p.label : `${p.label}: drag it${k["keyboard-jog"] ? ", or use the arrow keys; Escape lets go" : ""}`);
      p.grip.style.cursor = k["affordance-hint"] === "none" ? "" : "grab";
    }
  }
  dress(); start();

  return {
    update(next) { Object.assign(k, next); dress(); awake(); },
    home() { for (const p of parts) { p.pinned = p.held = false; p.home = false; } sessions.clear(); awake(); },
    state: () => ({ parts: parts.map((p) => ({ label: p.label, mode: mode(p), ...p.off, held: p.held, home: p.home })), factor }),
    destroy() {
      off.forEach((f) => f()); io.disconnect(); cancelAnimationFrame(raf); box.remove(); hint.remove(); live.remove(); dial.remove(); host.classList.remove("drag-jog-host", "drag-jog-holding"); host.style.cursor = "";
      for (const p of parts) { for (const n of ["rotate", "translate", "scale"]) p.el.style[n] = ""; for (const n of keys) p.el.style.removeProperty("--jog-" + n); p.grip.classList.remove("drag-jog-grip"); p.grip.style.touchAction = p.grip.style.cursor = "";
        for (const [a, v] of [["aria-label", p.had.label], ["tabindex", p.had.tab], ["role", p.had.role]]) v === null ? p.grip.removeAttribute(a) : p.grip.setAttribute(a, v); }
    },
  };
}
