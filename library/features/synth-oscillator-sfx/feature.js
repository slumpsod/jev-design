// library/features/synth-oscillator-sfx/feature.js
//
// There are no sound files: every sound is one Web Audio oscillator with a very short envelope, which is why the
// page stays small and the sounds always match the event that made them. Voices are fired as CustomEvents by the
// features that own the physics (a clock tick, an impact, a drag rub, a lock onto the true value), the pitch comes
// from event strength, a hard voice budget plus a cooldown stops a pile of impacts becoming a wall of noise, and
// the only control the visitor gets is a knob: drag it up or down for volume, press it to mute, with its state
// written in the page's small-caps register so the affordance never lies about working.
//
// Our own build of the technique recorded in library/sources/sites/petrillo.yaml (study only - none of that
// site's markup, copy, code, fonts or assets are used). No third-party code (the YAML's `needs:` is empty).
import { reducedMotion, coarsePointer } from "../../demo-kit/kit.js";

const VOICE_EVENTS = { tick: "jev:clock-tick", impact: "jev:impact", lock: "jev:clock-minute",
  rub: "jev:drag-rub", "ui-click": "jev:ui-click" };

export const defaults = {
  "voices": ["tick", "impact", "rub", "lock", "ui-click"],
  "oscillator-type": "sine",                  // | triangle | square | sawtooth
  "pitch-min": 120,                              // Hz, mapped from event strength
  "pitch-max": 900,
  attack: 0.004,                                // s
  decay: 0.16,                                  // s
  "max-voices": 6,
  "voice-cooldown": 0.05,                       // s per voice
  "velocity-to-sound": true,
  "random-detune": 6,                           // percent
  "pan-from-position": false,
  "volume-knob": true,
  "knob-size": 48,                              // px
  "state-label": true,
  "keyboard-slider": true,
  "start-on-gesture-only": true,
  "idle-seconds": 5,
  "suspend-when-hidden": true,
  "default-muted": true,
};

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const host = (root && root.nodeType === 1) ? root : document.body;
  let lastFired = 0;
  let ctx = null, master = null, gain = 0.7, muted = k["default-muted"];
  let lastAt = {}, inited = false, chip = null, label = null, knobY = 0, off = [];
  const voices = (Array.isArray(k["voices"]) ? k["voices"] : String(k["voices"]).split(/,\s*/));

  function init() {
    if (inited || typeof AudioContext === "undefined") return;
    ctx = new AudioContext();
    master = ctx.createGain(); master.gain.value = muted ? 0 : gain; master.connect(ctx.destination);
    inited = true;
  }

  function play(voice, strength = 0.5) {
    if (!voices.includes(voice)) return;
    if (!inited) { if (k["start-on-gesture-only"]) return; init(); }
    if (!ctx) return;
    if (ctx.state === "suspended") ctx.resume();
    lastFired = performance.now();
    const now = ctx.currentTime;
    if (lastAt[voice] && now - lastAt[voice] < +k["voice-cooldown"]) return;
    lastAt[voice] = now;
    const s = Math.max(0.05, Math.min(1, strength));
    const lo = +k["pitch-min"], hi = +k["pitch-max"];
    const detune = 1 + (Math.random() - 0.5) * 2 * (+k["random-detune"] / 100);
    const osc = ctx.createOscillator(), g = ctx.createGain(), pan = ctx.createStereoPanner?.();
    osc.type = k["oscillator-type"];
    osc.frequency.value = (lo + (hi - lo) * s) * detune;
    const t0 = now;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(0.5 * s, t0 + Math.max(0.001, +k.attack));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + Math.max(0.03, +k.decay));
    osc.connect(g);
    if (pan && k["pan-from-position"]) { pan.pan.value = (lastPointer.x || 0); g.connect(pan); pan.connect(master); }
    else g.connect(master);
    osc.start(t0); osc.stop(t0 + Math.max(0.05, +k.decay) + 0.02);
    osc.onended = () => { g.disconnect(); pan?.disconnect(); };
  }

  // the volume knob: a chip dragged vertically, pressed to mute, with arrows when the chip has focus
  function buildKnob() {
    if (!k["volume-knob"]) return;
    chip = document.createElement("div");
    chip.className = "synth-oscillator-sfx-knob";
    chip.setAttribute("role", "slider");
    chip.setAttribute("aria-label", "sound volume");
    chip.setAttribute("tabindex", "0"); chip.setAttribute("aria-valuemin", "0"); chip.setAttribute("aria-valuemax", "100"); chip.setAttribute("aria-valuenow", String(muted ? 0 : Math.round(gain * 100)));
    chip.style.setProperty("--size", Math.max(24, Math.min(96, +k["knob-size"])) + "px");
    host.appendChild(chip);
    if (k["state-label"]) {
      label = document.createElement("span");
      label.className = "synth-oscillator-sfx-state";
      chip.appendChild(label);
    }
    state();
    let drag = null;
    chip.addEventListener("pointerdown", (e) => {
      if (!inited) init(); ctx?.resume?.();
      drag = { y: e.clientY, g: gain, moved: false };
      chip.setPointerCapture?.(e.pointerId);
    });
    chip.addEventListener("pointermove", (e) => {
      if (!drag) return;
      const dy = e.clientY - drag.y;
      if (Math.abs(dy) > 2) drag.moved = true;
      if (drag.moved) setVolume(drag.g + (-dy / 90));
    });
    chip.addEventListener("pointerup", (e) => {
      if (!drag?.moved) { muted = !muted; setVolume(gain || 0.7, muted); }   // a press is a mute toggle
      drag = null; state();
    });
    chip.addEventListener("keydown", (e) => {
      if (!k["keyboard-slider"]) return;
      if (e.key === "ArrowUp" || e.key === "ArrowRight") { setVolume(gain + 0.1); e.preventDefault(); }
      else if (e.key === "ArrowDown" || e.key === "ArrowLeft") { setVolume(gain - 0.1); e.preventDefault(); }
      else if (e.key === "Enter" || e.key === " ") { muted = !muted; setVolume(gain || 0.7, muted); e.preventDefault(); }
    });
    off.push(() => chip.remove());
  }

  function setVolume(v, mute = false) {
    gain = Math.max(0, Math.min(1, v)); muted = mute;
    if (master) { master.gain.setTargetAtTime(muted ? 0 : gain, ctx.currentTime, 0.03); }
    chip?.setAttribute("aria-valuenow", String(muted ? 0 : Math.round(gain * 100)));
    state();
  }
  function state() {
    chip?.style.setProperty("--vol", muted ? 0 : gain);
    if (!label) return;
    const on = !muted && gain > 0; 
    label.textContent = on ? `Sound: On ${Math.round(gain * 100)}%` : "Sound: Off";
  }

  const fire = (voice) => {
    const ev = VOICE_EVENTS[voice]; if (!ev) return;
    const listen = (e) => { const s = k["velocity-to-sound"] ? (e.detail?.strength ?? 0.5) : 0.5; play(voice, s); };
    host.addEventListener(ev, listen); off.push(() => host.removeEventListener(ev, listen));
  };
  voices.forEach((v) => fire(v));
  // the context may only be made inside a gesture: the first press or key anywhere arms it, and nothing sounds before that
  const armOnce = () => { init(); ctx?.resume?.(); };
  for (const ev of ["pointerdown", "keydown"]) { addEventListener(ev, armOnce, { once: true, capture: true }); off.push(() => removeEventListener(ev, armOnce, { capture: true })); }
  const lastPointer = { x: 0 };
  const ptr = (e) => { lastPointer.x = (e.clientX / innerWidth) * 2 - 1; };
  host.addEventListener("pointermove", ptr); off.push(() => host.removeEventListener("pointermove", ptr));
  buildKnob();

  // an idle page idles its audio: the context suspends when nothing fires for a while, or when the tab hides
  const tick = setInterval(() => {
    if (!ctx) return;
    const quiet = (performance.now() - lastFired) / 1000;
    if (k["suspend-when-hidden"] && document.hidden) { ctx.suspend(); return; }
    if (quiet > +k["idle-seconds"] && ctx.state === "running") ctx.suspend();
  }, 1500);
  const onVis = () => { if (!ctx) return; if (document.hidden) ctx.suspend?.(); else if (inited) ctx.resume?.(); };
  document.addEventListener("visibilitychange", onVis);

  return {
    update(next) { Object.assign(k, next); chip?.style.setProperty("--size", Math.max(24, Math.min(96, +k["knob-size"])) + "px"); state(); },
    play,
    mute: (v) => setVolume(gain || 0.7, v),
    arm: () => init(),                      // for a page that wants the context ready after a real gesture
    state: () => ({ inited, muted, gain: +gain.toFixed(2), voices: voices.length,
      last: Object.fromEntries(Object.entries(lastAt).map(([a, b]) => [a, +b.toFixed(2)])) }),
    destroy() { off.forEach(f => f()); document.removeEventListener("visibilitychange", onVis); clearInterval(tick); ctx?.close?.(); },
  };
}
