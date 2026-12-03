// library/features/live-radio-player-card/stations-synth.js
// Generated channels for the radio card: three endless pieces made in Web Audio, for a page (or a demo)
// that has no stream of its own to point at. Each is a station { name, source } where source() starts the
// piece and returns { stream, stop }; the card plays the stream through its one Audio element, so a real
// stream URL and a generated channel behave the same. Nothing is fetched. Our own code, no samples.

let ctx = null;
const ac = () => (ctx ||= new (window.AudioContext || window.webkitAudioContext)());

// a slowly seeded random so a channel sounds the same each visit but never loops audibly
function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

function shell(gainLevel) {
  const c = ac(); if (c.state === "suspended") c.resume();
  const out = c.createMediaStreamDestination();
  const master = c.createGain(); master.gain.value = 0;
  master.gain.setTargetAtTime(gainLevel, c.currentTime, 0.8);          // fade in, never a click
  const comp = c.createDynamicsCompressor(); comp.threshold.value = -18; comp.ratio.value = 3;
  master.connect(comp).connect(out);
  const nodes = [], timers = [];
  return { c, out, master, nodes, timers,
    stop() {
      timers.forEach(t => clearInterval(t)); timers.length = 0;
      master.gain.setTargetAtTime(0, c.currentTime, 0.15);
      setTimeout(() => { nodes.forEach(n => { try { n.stop?.(); } catch {} try { n.disconnect(); } catch {} });
        try { comp.disconnect(); master.disconnect(); } catch {} }, 700);
    } };
}
function noiseBuffer(c, secs = 4) {
  const b = c.createBuffer(1, c.sampleRate * secs, c.sampleRate), d = b.getChannelData(0);
  let last = 0; for (let i = 0; i < d.length; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; d[i] = last * 3.5; }  // brown
  return b;
}
function echo(c, time, fb, wet) {
  const inp = c.createGain(), dly = c.createDelay(2), f = c.createGain(), w = c.createGain(), lp = c.createBiquadFilter();
  dly.delayTime.value = time; f.gain.value = fb; w.gain.value = wet; lp.type = "lowpass"; lp.frequency.value = 2400;
  inp.connect(dly).connect(lp).connect(f).connect(dly); lp.connect(w);
  return { inp, out: w, nodes: [inp, dly, f, w, lp] };
}

// 1 - a low drone and a slow surf of filtered noise: harbour water at night
function drone() {
  const s = shell(0.5), { c, master, nodes, timers } = s;
  const lp = c.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 420; lp.Q.value = 4; lp.connect(master);
  [38, 45, 50, 57].forEach((m, i) => {
    const o = c.createOscillator(); o.type = i % 2 ? "sawtooth" : "triangle"; o.frequency.value = mtof(m); o.detune.value = (i - 1.5) * 6;
    const g = c.createGain(); g.gain.value = i < 2 ? 0.16 : 0.07; o.connect(g).connect(lp); o.start(); nodes.push(o, g);
  });
  const lfo = c.createOscillator(), lg = c.createGain(); lfo.frequency.value = 0.045; lg.gain.value = 260;
  lfo.connect(lg).connect(lp.frequency); lfo.start(); nodes.push(lfo, lg, lp);
  const n = c.createBufferSource(); n.buffer = noiseBuffer(c); n.loop = true;
  const bp = c.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = 650; bp.Q.value = 0.6;
  const sw = c.createGain(); sw.gain.value = 0.0; n.connect(bp).connect(sw).connect(master); n.start(); nodes.push(n, bp, sw);
  const r = rng(11);
  const wave = () => { const t = c.currentTime, len = 4 + r() * 5;
    sw.gain.cancelScheduledValues(t); sw.gain.setValueAtTime(sw.gain.value, t);
    sw.gain.linearRampToValueAtTime(0.18 + r() * 0.2, t + len * 0.45); sw.gain.linearRampToValueAtTime(0.02, t + len);
    bp.frequency.setTargetAtTime(400 + r() * 700, t, len / 3); };
  wave(); timers.push(setInterval(wave, 7000));
  return { stream: s.out.stream, stop: s.stop };
}

// 2 - slow chords that breathe in and out under a long echo: the lamp room
function chords() {
  const s = shell(0.42), { c, master, nodes, timers } = s;
  const e = echo(c, 0.62, 0.42, 0.5); e.out.connect(master); nodes.push(...e.nodes);
  const lp = c.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 1800; lp.connect(master); lp.connect(e.inp); nodes.push(lp);
  const PROG = [[57, 60, 64, 67], [53, 57, 60, 64], [48, 55, 59, 64], [55, 59, 62, 66], [52, 55, 59, 62]];
  let step = 0;
  const play = () => {
    const t = c.currentTime + 0.05, ch = PROG[step++ % PROG.length], dur = 7.5;
    ch.forEach((m, i) => {
      [0, 7].forEach(det => {
        const o = c.createOscillator(); o.type = det ? "sine" : "triangle"; o.frequency.value = mtof(m); o.detune.value = det + (i - 1.5) * 3;
        const g = c.createGain(); g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(0.06, t + 2.6 + i * 0.25); g.gain.setTargetAtTime(0, t + dur - 2.2, 1.1);
        o.connect(g).connect(lp); o.start(t); o.stop(t + dur + 4);
        o.onended = () => { try { g.disconnect(); } catch {} };
      });
    });
  };
  play(); timers.push(setInterval(play, 6500));
  return { stream: s.out.stream, stop: s.stop };
}

// 3 - a soft plucked pattern on a pentatonic scale over a heartbeat: the tide clock
function pulse() {
  const s = shell(0.48), { c, master, nodes, timers } = s;
  const e = echo(c, 0.535, 0.38, 0.42); e.out.connect(master); nodes.push(...e.nodes);
  const SCALE = [62, 64, 67, 69, 71, 74, 76, 79], r = rng(7);
  const beat = 60 / 84 / 2; let next = c.currentTime + 0.1, n = 0;
  const pluck = (t, m, v) => {
    const o = c.createOscillator(), g = c.createGain(), f = c.createBiquadFilter();
    o.type = "triangle"; o.frequency.value = mtof(m); f.type = "lowpass"; f.frequency.setValueAtTime(3200, t); f.frequency.exponentialRampToValueAtTime(500, t + 0.5);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0005, t + 1.1);
    o.connect(f).connect(g); g.connect(master); g.connect(e.inp); o.start(t); o.stop(t + 1.2);
    o.onended = () => { try { g.disconnect(); f.disconnect(); } catch {} };
  };
  const thump = (t) => {
    const o = c.createOscillator(), g = c.createGain(); o.type = "sine";
    o.frequency.setValueAtTime(92, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.22);
    g.gain.setValueAtTime(0.3, t); g.gain.exponentialRampToValueAtTime(0.0005, t + 0.4);
    o.connect(g).connect(master); o.start(t); o.stop(t + 0.45); o.onended = () => { try { g.disconnect(); } catch {} };
  };
  const sched = () => {                                // a look-ahead scheduler, so timers can be late without the beat being late
    while (next < c.currentTime + 0.4) {
      if (n % 8 === 0 || n % 8 === 5) thump(next);
      if (r() < (n % 2 ? 0.32 : 0.62)) pluck(next, SCALE[Math.floor(r() * SCALE.length)] - (r() < 0.2 ? 12 : 0), 0.08 + r() * 0.07);
      next += beat; n++;
    }
  };
  sched(); timers.push(setInterval(sched, 120));
  return { stream: s.out.stream, stop: s.stop };
}

export const SYNTH = { drone, chords, pulse };
// three stations ready to hand to the card; rename them to suit the page
export function synthStations(names = ["Low water", "Lamp room", "Tide clock"]) {
  return [drone, chords, pulse].map((source, i) => ({ name: names[i] || source.name, source }));
}
