// library/features/analyser-band-scene-drive/feature.js
// The page's own sound drives its props. One AudioContext, made on the first gesture that wants sound; every cue
// goes source -> gain -> analyser -> out, the analyser's spectrum is cut into bands by Hz (converted to bins at the
// context's real sample rate), each band is peak and mean mixed, squared and clamped, and the numbers go to whoever
// listens - a dial turns, a lamp glows, a strip brightens. Cues are short synthesised blips (no sound files) or files
// you give it; mute is remembered. No library; code ours (studied: odama - its band cuts and analyser settings).

export const defaults = {
  cuts: [50, 140, 340, 800, 1800, 4000, 9000], // Hz edges; bands = cuts - 1... plus one above the last
  "fft-size": 1024, "min-db": -85, "max-db": -22, smoothing: 0.55,
  peak: 0.6, mean: 0.4, gain: 1.6, volume: 0.5,
  "start-muted": true, "storage-key": "abd-muted",
  cues: {},                                     // { name: url } for files; names without a file are synthesised
  "idle-pulse": 0,                              // 0..1: when muted, a scripted pulse feeds the bands instead
};
// our own cue shapes: [frequency, end frequency, seconds, wave, level]
const SYNTH = { step: [[660, 880, .08, "square", .25]], next: [[520, 780, .07, "square", .22], [780, 1040, .06, "square", .15]], prev: [[780, 520, .07, "square", .22], [520, 390, .06, "square", .15]],
  select: [[392, 392, .09, "triangle", .35], [523, 523, .09, "triangle", .3], [784, 784, .16, "triangle", .3]], send: [[300, 1200, .35, "sawtooth", .12]], success: [[523, 523, .1, "sine", .4], [659, 659, .1, "sine", .4], [1046, 1046, .25, "sine", .35]],
  error: [[220, 160, .25, "square", .25]], reset: [[880, 220, .3, "triangle", .2]], power: [[60, 900, .5, "sawtooth", .15], [900, 900, .3, "sine", .1]] };

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs }, ac = new AbortController(), subs = new Set(), msubs = new Set(), buffers = new Map();
  let ctx = null, gain = null, an = null, data = null, raf = 0, t = 0, last = 0, pulse = 0;
  let muted = (() => { try { const v = localStorage.getItem(k["storage-key"]); return v === null ? k["start-muted"] : v === "1"; } catch { return k["start-muted"]; } })();
  const bands = new Float32Array(k.cuts.length);
  function graph() {
    if (ctx) return ctx; const A = window.AudioContext || window.webkitAudioContext; if (!A) return null; ctx = new A(); gain = ctx.createGain(); an = ctx.createAnalyser();
    Object.assign(an, { fftSize: +k["fft-size"], minDecibels: k["min-db"], maxDecibels: k["max-db"], smoothingTimeConstant: k.smoothing }); gain.gain.value = muted ? 0 : k.volume; gain.connect(an); an.connect(ctx.destination); data = new Uint8Array(an.frequencyBinCount);
    for (const [n, url] of Object.entries(k.cues)) fetch(url).then((r) => r.arrayBuffer()).then((b) => ctx.decodeAudioData(b)).then((b) => buffers.set(n, b)).catch(() => {});
    return ctx;
  }
  const unlock = () => { if (!muted) { graph(); ctx?.state === "suspended" && ctx.resume(); } };
  for (const ev of ["pointerdown", "keydown", "touchend"]) addEventListener(ev, unlock, { signal: ac.signal, capture: true });
  function read() {
    if (!an) return bands.fill(0); an.getByteFrequencyData(data); const hz = ctx.sampleRate / an.fftSize;
    for (let b = 0; b < k.cuts.length; b++) { const lo = Math.max(1, Math.floor(k.cuts[b] / hz)), hi = Math.min(data.length - 1, Math.max(lo + 1, Math.floor((k.cuts[b + 1] || ctx.sampleRate / 2.2) / hz))); let pk = 0, sum = 0; for (let i = lo; i < hi; i++) { pk = Math.max(pk, data[i]); sum += data[i]; } const v = (k.peak * pk + k.mean * sum / (hi - lo)) / 255; bands[b] = Math.min(1, v * v * k.gain); }
    return bands;
  }
  function tick(now) {
    raf = requestAnimationFrame(tick); const dt = Math.min(.1, (now - last) / 1000 || 0); last = now; t += dt;
    if (muted) { pulse *= Math.exp(-dt * 5); for (let b = 0; b < bands.length; b++) bands[b] = Math.min(1, pulse * (1 - b / bands.length * .6) + k["idle-pulse"] * (Math.sin(t * 2 + b) * .5 + .5) * .4); }
    else read();
    subs.forEach((f) => f(bands));
  }
  function play(name) {
    pulse = 1; if (muted) return; const c = graph(); if (!c) return; if (c.state === "suspended") c.resume();
    const buf = buffers.get(name); if (buf) { const s = c.createBufferSource(); s.buffer = buf; s.connect(gain); s.start(); return; }
    let at = c.currentTime + .01; for (const [f0, f1, d, wave, lvl] of SYNTH[name] || SYNTH.step) { const o = c.createOscillator(), g = c.createGain(); o.type = wave; o.frequency.setValueAtTime(f0, at); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), at + d); g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(lvl, at + .008); g.gain.exponentialRampToValueAtTime(.001, at + d); o.connect(g); g.connect(gain); o.start(at); o.stop(at + d + .02); at += d * .9; }
  }
  function setMuted(v) { muted = !!v; try { localStorage.setItem(k["storage-key"], muted ? "1" : "0"); } catch {} if (!muted) { graph(); ctx?.resume(); } if (gain) gain.gain.linearRampToValueAtTime(muted ? 0 : k.volume, ctx.currentTime + .15); msubs.forEach((f) => f(muted)); }
  raf = requestAnimationFrame(tick);
  return { ok: true, bands, get muted() { return muted; }, play, setMuted, toggle() { setMuted(!muted); if (!muted) play("power"); return muted; },
    on(f) { subs.add(f); return () => subs.delete(f); }, onMuted(f) { msubs.add(f); f(muted); return () => msubs.delete(f); },
    update(n) { Object.assign(k, n); if (an) { if (an.fftSize !== +k["fft-size"]) { an.fftSize = +k["fft-size"]; data = new Uint8Array(an.frequencyBinCount); } } if (an) Object.assign(an, { minDecibels: k["min-db"], maxDecibels: k["max-db"], smoothingTimeConstant: k.smoothing }); if (gain && !muted) gain.gain.value = k.volume; },
    destroy() { cancelAnimationFrame(raf); ac.abort(); ctx?.close(); } };
}
