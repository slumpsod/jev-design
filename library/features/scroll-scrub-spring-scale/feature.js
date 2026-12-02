// library/features/scroll-scrub-spring-scale/feature.js
// Built on GSAP (GreenSock standard licence, (c) Webflow, Inc.) for the rAF loop and tween hygiene; the value
// mapping is our own: a viewport-progress ramp whose easing is a sampled damped spring, the way the studied
// build sampled its spring physics into CSS linear() keyframes. No copied code.
import { CDN, reducedMotion } from "../../demo-kit/kit.js";

export const defaults = {
  targets: null,                 // a selector, or an array of elements: the images of one band (and their wrapper)
  "from-scale": 0.8,             // scale while the element enters
  "to-scale": 1.3,               // scale once it has crossed
  "wrapper-scale": { from: 1, to: 1.4 },   // the wrapper's own ramp, multiplied with the item's
  "composite-cap": 1.5,          // clamp the wrapper * item product, so a band never over-scales its box
  travel: "full-traverse",       // | entering-only | while-pinned
  "per-item-progress": true,     // each target is measured on its own, so items in a band stagger naturally
  "item-offset": 0,              // percent of travel each later item lags by
  "spring-stiffness": 215, "spring-damping": 100,   // the ramp's easing: a damped spring, sampled not solved
  overshoot: 0.06, "curve-samples": 40,
  "fallback-ease": "cubic-bezier(.44,0,.56,1)",     // | expo.out | lerp | linear
  "reseed-on-reversal": true,    // the follower restarts from its current value when the wheel reverses
  "scroll-source": "published-eased-position",     // | native-scrollY
  "write-as": "inline-transform", // | css-variable (the page's CSS then decides what to do with it)
  "value-axis": "scale",         // | translateY | clip-inset | filter-strength
  "offscreen-hold": true, "initial-state": "computed-for-position",
  "motion-blur": 0,              // px of blur proportional to the follower's velocity
};

/* Sample a damped spring into a table of `curve-samples` steps: cheap per frame, and it keeps the spring's weight
   without a solver running on every scroll event. */
function springTable(stiffness, damping, samples) {
  const k = Math.max(1, stiffness), b = Math.max(1, damping), m = 1;
  const disc = b * b - 4 * k * m;
  const r1 = (-b / (2 * m) + Math.sqrt(Math.max(0, disc)) / (2 * m));
  const r2 = (-b / (2 * m) - Math.sqrt(Math.max(0, disc)) / (2 * m));
  const den = (r1 - r2) || 1e-6;
  const x = (t) => (-r2 * Math.exp(r1 * t) + r1 * Math.exp(r2 * t)) / den;   // displacement from rest, x(0)=1
  let T = 0.05; while (T < 6 && Math.abs(x(T)) > 4e-3) T += 0.005;
  const n = Math.max(8, samples | 0), out = new Array(n + 1);
  for (let i = 0; i <= n; i++) out[i] = 1 - x(i / n * T);
  return out;
}
function rampAt(table, p) {                            // sample the table (a CSS linear() lookup)
  const n = table.length - 1, u = Math.min(1, Math.max(0, p)) * n;
  const i = Math.floor(u), f = u - i;
  return i >= n ? table[n] : table[i] + (table[i + 1] - table[i]) * f;
}
function bezEase(spec) {
  const n = (String(spec).match(/[-\d.]+/g) || [0.44, 0, 0.56, 1]).map(Number);
  const bx = t => 3 * (1 - t) * t * t * n[0] + 3 * (1 - t) * (1 - t) * t * n[2] + t * t * t;
  const by = t => 3 * (1 - t) * t * t * n[1] + 3 * (1 - t) * (1 - t) * t * n[3] + t * t * t;
  return (x) => { let lo = 0, hi = 1, t = x;
    for (let i = 0; i < 22; i++) { const b = bx(t); if (b < x) lo = t; else hi = t; t = (lo + hi) / 2; } return by(t); };
}

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const gs = await import(CDN.gsap); const gsap = gs.gsap || gs.default;
  const host = (root && root.dataset) ? root : document.body;
  const list = (typeof k.targets === "string" ? [...host.querySelectorAll(k.targets)]
    : Array.isArray(k.targets) ? k.targets
    : k.targets ? [k.targets] : []);
  if (!list.length) return { update() {}, destroy() {} };
  const easeTable = springTable(k["spring-stiffness"], k["spring-damping"], k["curve-samples"]);
  const fallback = k["fallback-ease"] === "linear" ? (t) => t
    : k["fallback-ease"] === "expo.out" ? (t) => 1 - Math.pow(1 - t, 5)
    : k["fallback-ease"] === "lerp" ? (t) => t
    : bezEase(k["fallback-ease"]);

  const reduced = reducedMotion;
  const followers = list.map((el, i) => ({ el, value: 0, prev: 0, vel: 0, index: i }));
  const wrap = followers.map((f) => f.el.parentElement).filter((w, i, all) => w && all.indexOf(w) === i);
  const writeValue = (f, v) => {
    const axis = k["value-axis"];
    if (axis === "translateY") f.el.style.transform = `translateY(${(1 - v) * 40}px) scale(${1})`;
    else if (axis === "clip-inset") f.el.style.transform = `scale(${Math.min(k["composite-cap"], Math.max(0.2, v))})`;
    else if (axis === "filter-strength") f.el.style.filter = `blur(${Math.max(0, (1 - v) * 8).toFixed(2)}px)`;
    else f.el.style.transform = `scale(${Math.min(k["composite-cap"], Math.max(0.2, v)).toFixed(4)})`;
    if (k["write-as"] === "css-variable") f.el.style.setProperty("--scrub-scale", v.toFixed(4));
    return v;
  };

  function travelOf(el, i) {                       /* 0 when the element enters, 1 once it has crossed the window */
    const r = el.getBoundingClientRect();
    const vh = innerHeight;
    if (k.travel === "entering-only") return (r.bottom - (vh - r.height > 0 ? 0 : 0)) / (vh + r.height);
    const p = k.travel === "while-pinned" ? (vh - r.top) / (vh * 0.6) : (vh - r.top) / (vh + r.height);
    const off = (k["item-offset"] / 100) * i;
    return (p - off) / (1 - off || 1);
  }

  const wrapScale = new Map();
  /* initial-state: the ramp is computed for where the element already is, so a band below the fold does not
     start painted at scale 0 (which is what made the reveal measure a shrunken box). */
  const initialTarget = (el, i) => {
    const from = k["from-scale"], to = k["to-scale"];
    const p = k["initial-state"] === "from-value" ? 0 : Math.min(1, Math.max(0, travelOf(el, i)));
    return from + (to - from) * (reduced ? 1 : (rampAt(easeTable, p) || fallback(p)));
  };
  const initialWrap = (w) => {
    const a = k["wrapper-scale"].from, b = k["wrapper-scale"].to;
    const p = k["initial-state"] === "from-value" ? 0 : Math.min(1, Math.max(0, travelOf(w, 0)));
    return a + (b - a) * (reduced ? 1 : (rampAt(easeTable, p) || fallback(p)));
  };
  followers.forEach((f, i) => { f.value = initialTarget(f.el, i); writeValue(f, Math.min(k["composite-cap"], Math.max(0.2, f.value))); });
  wrap.forEach((w) => wrapScale.set(w, Math.min(k["composite-cap"], Math.max(0.2, initialWrap(w)))));
                       /* the band's own ramp, so the item ramp can be capped against it */
  let raf = 0, lastSign = 0, prev = performance.now();
  function tick(now) {
    raf = requestAnimationFrame(tick);
    const dt = Math.min(4, (now - prev) / (1000 / 60)); prev = now;   /* this frame as a share of a 60 fps frame */
    const scroll = k["scroll-source"] === "native-scrollY" ? scrollY : (window.jevScroll ?? scrollY);
    for (const w of wrap) {                                          /* the band's own ramp first: items cap against it */
      const p = Math.min(1, Math.max(0, travelOf(w, 0)));
      const target = k["wrapper-scale"].from + (k["wrapper-scale"].to - k["wrapper-scale"].from) * rampAt(easeTable, p);
      const cur = (wrapScale.get(w) ?? target) + (target - (wrapScale.get(w) ?? target)) * (1 - Math.pow(0.89, dt));
      wrapScale.set(w, cur);
      const applied = Math.min(k["composite-cap"], Math.max(0.2, cur));
      if (k["write-as"] === "css-variable") w.style.setProperty("--scrub-wrap", applied.toFixed(4));
      else w.style.transform = `scale(${applied.toFixed(4)})`;
    }
    for (const f of followers) {
      const r = f.el.getBoundingClientRect();
      const offscreen = r.bottom < -80 || r.top > innerHeight + 80;
      if (offscreen && k["offscreen-hold"]) continue;              /* hold the end value rather than thrash it */
      const p = Math.min(1, Math.max(0, travelOf(f.el, f.index)));
      const from = k["from-scale"], to = k["to-scale"];
      const target = from + (to - from) * (reduced ? 1 : rampAt(easeTable, p) || fallback(p));
      if (k["reseed-on-reversal"]) {
        const sign = Math.sign(scroll - (f.lastScroll ?? scroll));
        if (sign && lastSign && sign !== lastSign) f.prev = f.value;   /* the follower picks up from where it is */
        lastSign = sign;
      }
      f.lastScroll = scroll;
      const lag = 1 - Math.pow(0.89, dt);                            /* a damped chase: reversals stay smooth */
      f.vel = (target - f.value) * lag;
      f.value += f.vel;
      /* the composite cap is the product of the wrapper's ramp and the item's: an item may never push the band
         past the cap its design set */
      const parentScale = wrapScale.get(f.el.parentElement) ?? 1;
      const cap = Math.min(k["composite-cap"], Math.max(0.2, k["composite-cap"] / parentScale));
      const applied = Math.min(cap, Math.max(0.2, f.value));
      if (k["motion-blur"] > 0) f.el.style.filter = `blur(${Math.min(k["motion-blur"], Math.abs(f.vel) * 24).toFixed(2)}px)`;
      writeValue(f, applied);
    }
  }

  if (!reduced) raf = requestAnimationFrame(tick);
  else for (const f of followers) writeValue(f, k["to-scale"]);      /* reduced motion: land at the end of the ramp */

  return {
    update(next) {
      Object.assign(k, next);
      if (!reduced) { /* next tick picks the new values up */ }
      else for (const f of followers) writeValue(f, k["to-scale"]);
    },
    get values() { return followers.map((f) => +f.value.toFixed(4)); },
    destroy() { cancelAnimationFrame(raf);
      followers.forEach((f) => { f.el.style.transform = ""; f.el.style.filter = ""; f.el.style.removeProperty("--scrub-scale"); });
      wrap.forEach((w) => { w.style.transform = ""; w.style.removeProperty("--scrub-wrap"); }); },
  };
}
