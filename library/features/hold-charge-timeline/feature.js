// library/features/hold-charge-timeline/feature.js
//
// One loud gesture. A raycast against an invisible proxy decides when the hero is grabbable; while it is held, ONE
// paused timeline feeds two surfaces at the same number - the hairline bar in the caption row and the object's own
// scale - and the cursor swaps to a two-line instruction. Letting go drains it back. Completing it fires: a one-shot
// sound, and an event the rest of the stage can take as an impulse. Holding the space bar does exactly the same
// thing, so the gesture has a keyboard path the source page never had.
// Ours after the study in library/sources/sites/noomo.yaml (study only: none of its code, copy, models or sounds
// are used). three.js and GSAP come from the kit's pinned CDN; the sound is synthesised, not sampled.
import { CDN, reducedMotion } from "../../demo-kit/kit.js";

export const defaults = {
  "rig": null,                              // scene-timeline-scroll-rig: the world the proxy lives in
  "target": null,                             // the mesh whose scale charges (or api.target(mesh))
  "pick-proxy": "sphere",                     // sphere | dom-disc | none  (dom-disc = no WebGL, centre disc)
  "proxy-radius": 1.2, "proxy-at": [0, 0, 0],
  "hold-time": 3, "min-hold": 0.15, "charge-easing": "linear",
  "progress-target": [".progress-bar"], "track-height": 13, "border-width": 2,
  "bar-fill-colour": "#000000", "bar-track-colour": "rgba(0, 0, 0, 0.25)",
  "object-scale-from": 3.4, "object-scale-to": 6.185,
  "drain-on-release": true, "drain-time": 0.6,
  "instruction-text": ["Click", "and hold"], "instruction-style": "cursor-label",   // cursor-label | disc | fixed-caption | none (disc: the cursor itself, a dot that opens into a disc over the object)
  "disc-size": 114, "dot-size": 26, "disc-fill": "radial-gradient(circle at 34% 30%, #fff, #d9d5e0 55%, #b9b4c4)", "disc-ink": "#000000",
  "cursor-mode": "hide",                      // hide | custom-pill | default
  "success-sound": "",                        // a URL to play; empty = a synthesised one-shot
  "impulse": 1.5, "gravity-fling": [0, 8, -10], "gravity-rest": [0, 2, 0],
  "gravity-ease-time": 3, "drift-time": 15,
  "repeat": "once-per-act", "keyboard-hold": true, "readout-a11y": true, "arm-hint": true,
  "act-of": -1,                             // which act owns the gesture, when repeat is once-per-act
};
const clamp01 = (t) => Math.max(0, Math.min(1, t));

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const host = root && root.nodeType === 1 ? root : document.body;
  const G = await import(CDN.gsap), gsap = G.gsap || G.default || G;
  const rig = k["rig"];
  const has3d = !!(rig && rig.ok);

  // -- the caption-row bar: a hairline track whose fill is the charge number ---------------------------
  let bar = document.querySelector([].concat(k["progress-target"])[0] || "");
  if (!bar) { bar = document.createElement("div"); bar.className = "hold-charge-timeline-bar"; host.prepend(bar); }
  bar.classList.add("hold-charge-timeline-bar");
  const fill = document.createElement("i"); bar.appendChild(fill);
  const styleBar = () => {
    for (const [n, v] of [["disc", k["disc-size"] + "px"], ["dot-n", k["dot-size"] / k["disc-size"]], ["disc-fill", k["disc-fill"]], ["disc-ink", k["disc-ink"]]]) host.style.setProperty("--hct-" + n, v);
    bar.style.setProperty("--hct-height", k["track-height"] + "px");
    bar.style.setProperty("--hct-border", k["border-width"] + "px");
    bar.style.setProperty("--hct-fill", k["bar-fill-colour"]);
    bar.style.setProperty("--hct-track", k["bar-track-colour"]);
  };
  styleBar();

  // -- the cursor label: two lines, only while the gesture is armed ---------------------------------
  const label = document.createElement("div");
  label.className = "hold-charge-timeline-label";
  label.setAttribute("aria-hidden", "true");
  label.innerHTML = [].concat(k["instruction-text"]).map((l) => `<span>${l}</span>`).join("<br>");
  if (k["instruction-style"] === "cursor-label") host.appendChild(label);
  else if (k["instruction-style"] === "fixed-caption") { label.classList.add("hct-caption"); host.appendChild(label); }
  const disc = k["instruction-style"] === "disc" && !matchMedia("(hover: none)").matches ? document.createElement("div") : null;
  if (disc) { disc.className = "hold-charge-timeline-disc"; disc.setAttribute("aria-hidden", "true"); disc.append(label); label.classList.add("in-disc"); host.appendChild(disc); disc.style.left = "50%"; disc.style.top = "50%"; }
  const pill = document.createElement("div");
  pill.className = "hold-charge-timeline-pill"; pill.style.display = "none";
  if (k["cursor-mode"] === "custom-pill") host.appendChild(pill);
  const hint = document.createElement("span");
  hint.className = "hold-charge-timeline-hint";
  if (k["arm-hint"] && k["instruction-style"] !== "none") host.appendChild(hint);
  const live = document.createElement("div");
  live.className = "hold-charge-timeline-live"; live.setAttribute("aria-live", "polite");
  if (k["readout-a11y"]) host.appendChild(live);

  // -- what charges: the bar's fill, and the object's scale, off the same paused timeline --------------
  let mesh = k["target"];          // the mesh whose scale charges
  let scaleFrom = k["object-scale-from"], scaleTo = k["object-scale-to"];
  const setScale = (s) => {
    if (!mesh) return;
    if (mesh.scale) mesh.scale.setScalar(s);
    else if (mesh.scale != null) mesh.scale = s;
  };
  const charges = [];
  const setBar = (p) => {
    charges.forEach((f) => f(p));
    fill.style.transform = `scaleX(${p})`;
    bar.style.setProperty("--hct-charge", Math.round(p * 100) + "%");
    if (k["readout-a11y"] && Math.round(p * 20) !== S.pctTick) { S.pctTick = Math.round(p * 20); live.textContent = `charge ${Math.round(p * 100)} percent`; }
  };
  const S = { armed: null, holding: false, started: 0, p: 0, fired: 0, act: -1, pctTick: -1, x: 0, y: 0 };
  const EASES = { "linear": (t) => t, "power1.inOut": (t) => t < .5 ? 2 * t * t : 1 - 2 * (1 - t) * (1 - t),
    "sine.out": (t) => Math.sin(Math.PI * clamp01(t) / 2) };
  const ease = (t) => (EASES[k["charge-easing"]] || EASES.linear)(t);        // read live, so the knob works without a remount

  // -- a proxy the ray can hit: a sphere in the scene, or a disc in the middle of the window -----------
  let proxy = null;
  if (has3d && k["pick-proxy"] === "sphere") {
    const T = rig.T;
    proxy = new T.Mesh(new T.SphereGeometry(k["proxy-radius"], 12, 10), new T.MeshBasicMaterial({ visible: false }));
    proxy.position.set(...(k["proxy-at"] || [0, 0, 0]));
    rig.scene.add(proxy);
  }
  const inDisc = (x, y) => {                                   // no WebGL, or the page asked for a DOM proxy
    const w = innerWidth * 0.34, h = innerHeight * 0.34;
    return Math.hypot(x - innerWidth / 2, y - innerHeight / 2) < Math.min(w, h) / 2;
  };
  const hit3d = () => (proxy && rig?.cast) ? rig.cast([proxy], false) : null;
  const grabbable = (x, y) => {
    if (k["pick-proxy"] === "none") return false;
    if (has3d && proxy) return !!hit3d();
    return inDisc(x, y);
  };

  // -- arm, hold, drain, fire ------------------------------------------------------------------
  const fires = [], proxyKind = k["pick-proxy"];
  function arm(on) {
    if (S.armed === on) return;
    S.armed = on;
    label.style.display = on && k["instruction-style"] !== "none" ? "block" : "none";
    if (disc) { label.style.display = "block"; disc.classList.toggle("is-armed", on); }
    hint.style.display = on || !k["arm-hint"] || disc ? "none" : "block";
    if (disc) host.classList.add("hold-charge-hides-cursor"); else if (k["cursor-mode"] === "hide") document.body.style.cursor = on ? "none" : "";
    if (k["cursor-mode"] === "custom-pill") pill.style.display = on ? "block" : "none";
  }
  function start() {
    if (S.holding || (k["repeat"] === "once" && S.fired)) return;
    gsap.killTweensOf(S); S.holding = true; S.started = performance.now();
    if (k["readout-a11y"]) live.textContent = "hold started";
  }
  function releaseNow() {
    if (!S.holding) return;
    S.holding = false;
    const p = S.p;
    if (p >= 0.999) { fire(); return; }
    if (k["drain-on-release"] && !reducedMotion) {
      gsap.to(S, { p: 0, duration: Math.max(0.15, k["drain-time"] * Math.sqrt(p)), ease: "power2.inOut",
        onUpdate: () => { setBar(ease(S.p)); setScale(scaleFrom + (scaleTo - scaleFrom) * ease(S.p)); }, onComplete: () => { if (k["readout-a11y"]) live.textContent = "released"; } });
    } else { S.p = 0; setBar(0); setScale(scaleFrom); }
  }
  function fire() {
    S.fired++; S.holding = false;
    setBar(1);
    if (k["readout-a11y"]) live.textContent = "fired";
    sound();
    const fling = k["gravity-fling"], rest = k["gravity-rest"];
    fires.forEach((f) => { try { f({ impulse: k["impulse"], gravity: fling, rest, easeTime: k["gravity-ease-time"], driftTime: k["drift-time"] }); } catch (e) { console.warn("hold fire:", e); } });
    gsap.fromTo(fill, { opacity: 1 }, { opacity: 0.35, duration: 1.2, ease: "sine.inOut", yoyo: true, repeat: 1,
      onComplete: () => { gsap.set(fill, { opacity: 1 }); gsap.to(S, { p: 0, duration: 0.4, onUpdate: () => { setBar(ease(S.p)); setScale(scaleFrom + (scaleTo - scaleFrom) * ease(S.p)); } }); } });
  }
  let ac = null;
  function sound() {
        if (k["success-sound"]) { try { new Audio(k["success-sound"]).play().catch(() => {}); } catch {} return; }
    ac = ac || new (window.AudioContext || window.webkitAudioContext)();
    const t = ac.currentTime, o = ac.createOscillator(), g = ac.createGain();
    o.type = "triangle"; o.frequency.setValueAtTime(160, t); o.frequency.exponentialRampToValueAtTime(70, t + .35);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(.5, t + .02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + .5);
    o.connect(g).connect(ac.destination); o.start(t); o.stop(t + .55);
  }
  function step() {
    if (!S.holding) return;
    const held = (performance.now() - S.started) / 1000;
    const p = held / k["hold-time"];
    if (p >= 1) { S.p = 1; setBar(1); setScale(scaleFrom + (scaleTo - scaleFrom) * ease(1)); fire(); return; }
    if (held < k["min-hold"]) return;
    S.p = p;
    setBar(ease(p)); setScale(scaleFrom + (scaleTo - scaleFrom) * ease(p));
  }
  let dead = false;
  const un = has3d ? rig.onFrame(step)
    : (() => { let id = 0; const l = () => { step(); id = requestAnimationFrame(l); }; id = requestAnimationFrame(l);
        return () => { dead = true; cancelAnimationFrame(id); }; })();

  const on = (n, f, o) => { host.addEventListener(n, f, o); off.push(() => host.removeEventListener(n, f, o)); };
  const off = [];
  on("pointermove", (e) => {
    S.x = e.clientX; S.y = e.clientY;
    if (k["instruction-style"] === "cursor-label") { label.style.left = e.clientX + "px"; label.style.top = e.clientY + "px"; }
    if (disc) { disc.style.left = e.clientX + "px"; disc.style.top = e.clientY + "px"; disc.classList.toggle("is-away", e.pointerType === "touch" || !!e.target.closest?.("a,button,input")); }
    if (k["cursor-mode"] === "custom-pill") { pill.style.left = e.clientX + "px"; pill.style.top = e.clientY + "px"; }
    arm(grabbable(e.clientX, e.clientY));
    if (S.holding) step();
  }, { passive: true });
  on("pointerdown", (e) => { if (e.target.closest?.("a,button,input")) return; if (grabbable(e.clientX, e.clientY)) start(); });
  on("pointerup", () => releaseNow()); on("pointercancel", () => releaseNow());
  on("pointerleave", () => { arm(false); releaseNow(); });
  if (k["keyboard-hold"]) {
    const kd = (e) => { if (e.code !== "Space" || e.repeat) return; if (/^(INPUT|TEXTAREA|SELECT|BUTTON|A)$/.test(e.target?.tagName || "") || k["pick-proxy"] === "none") return; e.preventDefault(); start(); };
    const ku = (e) => { if (e.code === "Space") releaseNow(); };
    addEventListener("keydown", kd, false); addEventListener("keyup", ku, false);
    off.push(() => { removeEventListener("keydown", kd, false); removeEventListener("keyup", ku, false); });
  }

  const api = {
    ok: true, bar, label, proxy,
    setTarget(m) { mesh = m; if (mesh) setScale(scaleFrom + (scaleTo - scaleFrom) * ease(S.p)); return api; },
    arm(on) { arm(on); return api; }, set enabled(v) { k["pick-proxy"] = v ? proxyKind : "none"; if (!v) { arm(false); releaseNow(); } },
    charge() { start(); return api; },
    release() { releaseNow(); return api; },
    fire() { fire(); return api; },
    onCharge(f) { charges.push(f); return () => charges.splice(charges.indexOf(f), 1); },
    onFire(f) { fires.push(f); return () => fires.splice(fires.indexOf(f), 1); },
    armed: () => S.armed, holding: () => S.holding, chargeProgress: () => S.p, firedCount: () => S.fired,
    update(next) { Object.assign(k, next); styleBar(); scaleFrom = k["object-scale-from"]; scaleTo = k["object-scale-to"];
      if (next && "instruction-text" in next) { const t = [].concat(typeof next["instruction-text"] === "string" ? next["instruction-text"].split("/").map((x) => x.trim()) : next["instruction-text"]);
        label.innerHTML = t.map((l) => `<span>${l}</span>`).join("<br>"); }
      if (proxy) { proxy.geometry.dispose(); proxy.geometry = new rig.T.SphereGeometry(k["proxy-radius"], 12, 10); }
      if (k["target"]) { mesh = k["target"]; setScale(scaleFrom + (scaleTo - scaleFrom) * ease(S.p)); }
      return api; },
    destroy() { off.forEach((f) => f()); try { un(); } catch {} label.remove(); disc?.remove(); host.classList.remove("hold-charge-hides-cursor"); pill.remove(); hint.remove();
      live.remove(); if (bar.parentNode && bar.classList.contains("hold-charge-timeline-bar") && !k["progress-target"]) bar.remove();
      if (proxy) { rig.scene.remove(proxy); proxy.geometry.dispose(); } document.body.style.cursor = ""; },
  };
  setBar(0); setScale(scaleFrom); arm(!!disc);
  return api;
}
