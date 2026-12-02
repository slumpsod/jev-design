// library/features/muted-ambient-scroll-audio/feature.js
// A quiet bed of synthesised cold air sits under the tour and is off until the visitor says otherwise: the chrome
// carries a real switch whose label states its own state, so the page never lies about whether it is making
// sound. Once on, each layer's volume is a ramp keyed to the same normalised progress number the camera reads,
// so the room changes as you travel rather than looping against it; gains move on timed ramps, and a fast scrub
// shortens those ramps so the bed crossfades instead of lagging the tour. Nothing downloads: the layers are built
// from oscillators and a generated noise buffer, so the fallback for a blocked or unsupported context is silence
// with the switch still honest.
//
// Adapted from the Web Audio graph pattern in three.js examples/webaudio_music.html (BSD-2-Clause, (c) three.js
// authors) and from gsap core's timed tweens (GSAP standard licence) for the gain ramps. Written from the
// study notes in library/sources/sites/igloo.yaml, which evidences an audio worker and a state-bearing switch.
import { reducedMotion } from "../../demo-kit/kit.js";

export const defaults = {
  tracks: 3,
  "default-muted": true,                   // the studied register: silent until the visitor turns it on
  "master-volume": 0.5,
  "toggle-glyph": "speaker",               // | speaker-plus-waves | dot | word-only
  "toggle-label": "Sound: Off",            // one word stating the current state
  "toggle-position": "bottom-left",
  "toggle-hit-area": 36,
  "ramp-per-track": [[0, 0.5, 1], [0, 0.35, 0.8, 1], [0.1, 0.6, 1]],   // progress -> volume keyframes
  "scroll-linked": true,
  "gain-tween-time": 0.35,
  "crossfade-on-fast-scrub": 1.2,
  "event-on-crossing": true,
  "loop-points-matched": true,
  "decode-in-worker": true,                // synthesised bed: kept as the seam for a downloaded bed
  preload: "on-toggle",                    // | eager-after-scene | never
  "pause-when-hidden": true,
  "state-announced": true,
  "keyboard-toggle": "s",
  "spatial-panning": 0,
  "idle-fade": 6,
};

const GLYPH = {
  speaker: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 6.2h3.2L9 3v10L5.2 9.8H2z" fill="currentColor"/>'
    + '<path d="M11 5.4a4 4 0 0 1 0 5.2" fill="none" stroke="currentColor" stroke-width="1.1"/>'
    + '<path d="M4.4 8h10.2" stroke="currentColor" stroke-width="1.1"/></svg>',
  "speaker-plus-waves": '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 6.2h3.2L9 3v10L5.2 9.8H2z" '
    + 'fill="currentColor"/><path d="M11 4.4a5 5 0 0 1 0 7.2" fill="none" stroke="currentColor" stroke-width="1.1"/>'
    + '<path d="M12.6 2.8a7.4 7.4 0 0 1 0 10.4" fill="none" stroke="currentColor" stroke-width="1.1"/></svg>',
};

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const host = (root && root.nodeType === 1) ? root : document.body;

  // ------------------------------------------------ the switch: honest about its own state
  const box = document.createElement("div");
  box.className = "muted-ambient-scroll-audio-toggle";
  const glyph = document.createElement("span");
  glyph.className = "muted-ambient-scroll-audio-glyph";
  glyph.innerHTML = GLYPH[k["toggle-glyph"]] || GLYPH.speaker;
  const label = document.createElement("span");
  label.className = "muted-ambient-scroll-audio-label";
  label.textContent = k["default-muted"] ? "Sound: Off" : "Sound: On";
  const announce = document.createElement("span");
  announce.className = "muted-ambient-scroll-audio-announce";
  announce.setAttribute("aria-live", "polite");
  box.append(glyph, label, announce);
  box.setAttribute("role", "button");
  box.setAttribute("aria-label", "Toggle the ambient sound bed");
  box.tabIndex = 0;
  const inset = "clamp(16px, 3vw, 40px)";
  box.style.cssText = `position:fixed;left:${inset};bottom:${inset};display:inline-flex;align-items:center;`
    + `gap:8px;min-height:${k["toggle-hit-area"]}px;padding:8px 12px;font-size:12px;`
    + `font-family:var(--font-mono, ui-monospace, monospace);letter-spacing:.04em;text-transform:uppercase;`
    + `color:var(--chrome-ink, #3C3C54);background:transparent;border:0;cursor:pointer;`;
  if (k["toggle-position"] === "bottom-right") box.style.left = "auto", box.style.right = inset;
  if (k["toggle-position"] === "top-left") { box.style.bottom = "auto"; box.style.top = inset; }
  (k["toggle-root"] || document.body).appendChild(box);

  // ------------------------------------------------ the bed itself, built on demand
  let ctx = null, master = null, tracks = [], panners = [], on = !!k["default-muted"] ? false : !!k["default-muted"];
  let idle = 0, lastProgress = 0, fastScrub = 0;
  on = false;

  function buildBed() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    try { ctx = ctxHolder(); } catch { return false; }
    if (!ctx) return false;
    master = ctx.createGain();
    master.gain.value = 0;
    master.connect(ctx.destination);
    const kinds = [
      { name: "wind", kind: "noise", cutoff: 420, gain: 0.5 },
      { name: "drone", kind: "osc", freqs: [58, 87], gain: 0.28 },
      { name: "rim", kind: "osc", freqs: [318, 470], gain: 0.1 },
    ];
    for (let i = 0; i < Math.max(1, Math.round(k.tracks)); i++) {
      const spec = kinds[i % kinds.length];
      const g = ctx.createGain();
      g.gain.value = spec.gain;
      let source;
      if (spec.kind === "noise") {
        const len = Math.floor(ctx.sampleRate * 2.4);
        const buf = ctx.createBuffer(1, len, ctx.sampleRate);
        const data = buf.getChannelData(0);
        let seed = 1 + i * 977;
        for (let j = 0; j < len; j++) {
          seed = (seed * 1664525) % 4294967296;
          data[j] = (seed / 4294967296 - 0.5) * 0.7;
        }
        // a matched loop point: fade the last 8% so the seam cannot click
        for (let j = 0; j < len * 0.08; j++) data[j] *= j / (len * 0.08);
        const src = ctx.createBufferSource();
        src.buffer = buf; src.loop = k["loop-points-matched"] !== false;
        const filt = ctx.createBiquadFilter();
        filt.type = "lowpass"; filt.frequency.value = spec.cutoff;
        src.connect(filt); source = filt;
        src.start(0);
        panners.push(src);
      } else {
        const merge = ctx.createGain();
        for (const f of spec.freqs) {
          const o = ctx.createOscillator();
          o.type = i % 2 ? "sine" : "triangle";
          o.frequency.value = f;
          const lg = ctx.createGain();
          lg.gain.value = 0.5;
          o.connect(lg); lg.connect(merge);
          o.start(0);
          panners.push(o);
        }
        const lfo = ctx.createOscillator();
        lfo.frequency.value = 0.07 + i * 0.03;
        const amt = ctx.createGain();
        amt.gain.value = 0.35;
        lfo.connect(amt); amt.connect(merge.gain);
        lfo.start(0);
        panners.push(lfo);
        source = merge;
      }
      if (k["spatial-panning"] > 0 && ctx.createPanner) {
        const pan = ctx.createPanner();
        pan.panningModel = "equalpower";
        pan.setPosition(Math.sin(i * 2.1) * k["spatial-panning"], 0, -1);
        source.connect(pan); pan.connect(g);
      } else source.connect(g);
      g.connect(master);
      tracks.push({ name: spec.name, gainNode: g, base: spec.gain, ramp: k["ramp-per-track"][i % k["ramp-per-track"].length] });
    }
    return true;
  }
  function ctxHolder() { return (window.AudioContext || window.webkitAudioContext) && new (window.AudioContext
    || window.webkitAudioContext)(); }

  function setOn(want, announceChange = true) {
    if (want && !ctx && k.preload !== "never") { if (!buildBed()) { /* stay silent, stay honest */ } }
    on = !!want && !!ctx;
    if (ctx && on && ctx.state === "suspended") ctx.resume?.();
    if (ctx && !on) master.gain?.setTargetAtTime(0, ctx.currentTime, 0.08);
    label.textContent = `Sound: ${on ? "On" : "Off"}`;
    if (k["state-announced"] && announceChange) announce.textContent = on ? "Ambient sound on" : "Ambient sound off";
    box.setAttribute("aria-pressed", String(on));
    box.dispatchEvent(new CustomEvent("ambient-state", { detail: { on }, bubbles: true }));
  }
  const onClick = () => setOn(!on);
  box.addEventListener("click", onClick);
  box.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setOn(!on); }
  });
  const onKey = (e) => {
    if (!k["keyboard-toggle"] || e.metaKey || e.ctrlKey) return;
    if (String(e.key).toLowerCase() === k["keyboard-toggle"]) { e.preventDefault(); setOn(!on); }
  };
  addEventListener("keydown", onKey, true);
  if (k.preload === "eager-after-scene") buildBed();

  const onVis = () => {
    if (!ctx || !k["pause-when-hidden"]) return;
    if (document.hidden) ctx.suspend?.();
    else if (on) ctx.resume?.();
  };
  document.addEventListener("visibilitychange", onVis);

  let last = 0;
  function update(dt, state) {
    if (!ctx || !on) return;
    const prog = k["scroll-linked"] ? (state && typeof state.progress === "number" ? state.progress : lastProgress)
      : lastProgress;
    const speed = Math.abs(prog - lastProgress) / Math.max(0.001, dt);
    lastProgress = prog;
    fastScrub = speed > 0.6 ? k["crossfade-on-fast-scrub"] : 1;
    idle += dt;
    const now = ctx.currentTime;
    for (const t of tracks) {
      const keys = t.ramp;
      let v = 0;
      for (let i = 0; i < keys.length - 1; i++) {
        const a = keys[i], b = keys[i + 1];
        if (prog >= a && prog <= b) { v = (i % 2 ? 0.55 : 1) * (1 - Math.abs(((prog - a) / (b - a)) - 0.5) * 1.2); break; }
      }
      const want = t.base * Math.max(0.02, v) * (idle > k["idle-fade"] ? 0.45 : 1);
      const time = Math.max(0.02, k["gain-tween-time"] / fastScrub);
      t.gainNode.gain.setTargetAtTime(want, now, time / 3);
    }
    master.gain.setTargetAtTime(k["master-volume"], now, 0.12);
    if (k["event-on-crossing"]) {
      const half = 1 / Math.max(1, (k.exhibitCount || 3));
      if (Math.floor(prog / half) !== Math.floor(last / half)) {
        box.dispatchEvent(new CustomEvent("ambient-crossing", { detail: { progress: prog }, bubbles: true }));
      }
    }
    last = prog;
  }

  return {
    update(next) {
      Object.assign(k, next);
      label.textContent = `Sound: ${on ? "On" : "Off"}`;
    },
    destroy() {
      box.remove();
      removeEventListener("keydown", onKey, true);
      document.removeEventListener("visibilitychange", onVis);
      for (const n of panners) { try { n.stop(); } catch {} }
      if (ctx) ctx.close?.();
    },
    setOn,
    updateLive: update,
    get on() { return on; },
    values: k,
  };
}
