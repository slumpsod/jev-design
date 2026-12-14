// Pixel FX: pixel-art effects over the film, drawn on a low-resolution canvas scaled up with crisp pixels: fire,
// sparks, an explosion, confetti, rain, snow, fireflies, and pixel transitions (iris, diamond, blinds, dither,
// crt-off). Ideas from pixelfx (patch-gg/pixelfx, MIT: see NOTICE.md): every effect coloured by a dark-to-bright
// palette ramp, hue-shifted (shadows cooler, highlights warmer), a step picked rather than blended; opaque colour in
// one buffer and additive light in another, put together at the end so glow never darkens. Our own code and colours.
// Every particle is a formula of time from a seed (no simulation to step), so any frame is drawn on its own.
//   await build(film, { effect: "sparks", x: 50, y: 55 }, { at: 2 });
//   const t = await build(film, { effect: "diamond" }, { at: 6 });   // a pixel transition: covers, then uncovers
//   ... build the next scene at t.mid (the frame is fully covered then), and it is uncovered by t.end
import { css, cssColour, hash } from "../../core/motion.js";

export const defaults = {
  effect: "fire",               // fire | sparks | explosion | confetti | rain | snow | fireflies (effects)
                                // iris | diamond | blinds | dither | crt-off (transitions: cover or uncover the frame)
  dur: null,                    // s it runs (an effect's particles finish their lives after it); null: 3 for an effect,
                                // 1.2 for a transition going through, 0.6 for one going out or in
  x: 50, y: 70,                 // where it comes from, % of the frame (fire's base, a burst's centre, an iris's centre)
  size: 20,                     // % of the frame's width: fire's width, a burst's reach
  pixel: 6,                     // screen pixels per art pixel at 1080p (4 fine .. 10 chunky)
  palette: "auto",              // auto (the effect's own) | fire | ember | ice | magic | toxic | gold | accent | ["#hex", ...]
  density: 1,                   // more or fewer particles
  mode: "through",              // transitions: through (covers, then uncovers: build the next scene at r.mid) |
                                // out (covers and holds it until something is built over it) | in (uncovers)
  colour: "accent",             // transitions: what covers. accent: pixels in steps of the accent's ramp (or `palette`'s
                                // if it names one), so a dark scheme never gets a black screen | any CSS colour
  light: 1,                     // glow strength (0 none)
  seed: 7,
};

// Hue-shifted ramps, dark to bright (our own colours, by pixelfx's rule)
export const RAMPS = {
  fire: ["#1a0b12", "#4b1220", "#8e1f1d", "#cf461c", "#f58a24", "#ffc547", "#fff0a8", "#fffbea"],
  ember: ["#170a10", "#3e1216", "#74201a", "#b03a1c", "#e8692a", "#ffa04a", "#ffd88c"],
  ice: ["#0b1330", "#16305e", "#1e5596", "#3186cf", "#5fbbee", "#a3e1ff", "#e2f7ff", "#ffffff"],
  magic: ["#130a28", "#2c1456", "#4b2190", "#7136c6", "#a15ef0", "#cd98ff", "#f0d8ff", "#ffffff"],
  toxic: ["#0b180d", "#173a17", "#27601c", "#408c22", "#70bb2c", "#ade24c", "#e6ff94"],
  gold: ["#1c1107", "#482b0a", "#87520e", "#c78a16", "#f2bb2e", "#ffe271", "#fff7cf", "#ffffff"],
  smoke: ["#0f0d13", "#1e1b24", "#302c37", "#46414e", "#5f5968", "#7e7787"],
  rain: ["#0d1a2e", "#1f3d63", "#3f6f9e", "#7aa7cf", "#c4e0f5"],
  snow: ["#4d5a73", "#8f9bb3", "#c9d2e3", "#ffffff"],
};
const OWN = { fire: "fire", sparks: "gold", explosion: "fire", confetti: "accent", rain: "rain", snow: "snow", fireflies: "toxic" };
const TRANSITIONS = new Set(["iris", "diamond", "blinds", "dither", "crt-off"]);
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

function rgbOf(c) {                     // any CSS colour to [r, g, b]
  const cv = rgbOf.cv ||= document.createElement("canvas").getContext("2d");
  cv.fillStyle = "#000"; cv.fillStyle = cssColour(c) || c;
  const s = cv.fillStyle;
  if (s[0] === "#") return [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16));
  return s.match(/[\d.]+/g).slice(0, 3).map(Number);
}
const hex = h => rgbOf(h);

// A ramp from one colour: dark and cooler below it, light and warmer above (pixelfx's hue shift)
function rampFrom(c) {
  const [r, g, b] = rgbOf(c).map(v => v / 255);
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  let h = d === 0 ? 0 : mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h *= 60;
  const out = [];
  for (let i = 0; i < 7; i++) {
    const q = i / 6, L = 0.08 + 0.88 * q, H = h + (q < 0.5 ? -24 * (0.5 - q) * 2 : 18 * (q - 0.5) * 2), S = s * (1 - Math.abs(q - 0.5));
    const C = (1 - Math.abs(2 * L - 1)) * S, X = C * (1 - Math.abs(((((H % 360) + 360) % 360) / 60) % 2 - 1)), m = L - C / 2;
    const hh = ((H % 360) + 360) % 360;
    const [a, bb, cc] = hh < 60 ? [C, X, 0] : hh < 120 ? [X, C, 0] : hh < 180 ? [0, C, X] : hh < 240 ? [0, X, C] : hh < 300 ? [X, 0, C] : [C, 0, X];
    out.push([a + m, bb + m, cc + m].map(v => Math.round(Math.min(1, Math.max(0, v)) * 255)));
  }
  return out;
}

css("pixel-fx", `.pfx{position:absolute;inset:0;pointer-events:none;z-index:4}
.pfx canvas{position:absolute;inset:0;width:100%;height:100%;image-rendering:pixelated;image-rendering:crisp-edges}`);

export async function build(film, knobs = {}, { at = film.tl.end, parent = film.stage } = {}) {
  const k = { ...defaults, ...knobs }, tl = film.tl;
  const isT = TRANSITIONS.has(k.effect);
  k.dur = +(k.dur ?? (!isT ? 3 : k.mode === "through" ? 1.2 : 0.6));
  const px = Math.max(2, k.pixel * film.h / 1080);
  const w = Math.ceil(film.w / px), h = Math.ceil(film.h / px);
  const el = film.add(`<div class="pfx"><canvas width="${w}" height="${h}"></canvas></div>`, parent);
  const cv = el.querySelector("canvas"), ctx = cv.getContext("2d");
  const img = ctx.createImageData(w, h), out = img.data;
  const col = new Float32Array(w * h * 4);          // opaque colour (r, g, b, a)
  const lit = new Float32Array(w * h * 3);          // additive light
  const pal = Array.isArray(k.palette) ? k.palette.map(hex)
    : (k.palette === "auto" ? OWN[k.effect] : k.palette) === "accent" ? rampFrom("var(--accent)")
    : (RAMPS[k.palette === "auto" ? OWN[k.effect] : k.palette] || RAMPS.fire).map(hex);
  const smoke = RAMPS.smoke.map(hex);
  const confetti = ["var(--accent)", "var(--ink)", "#ff5a7a", "#ffd23c", "#4fd1ff", "#7cf29a"].map(rgbOf);
  const R = (i, j = 0) => hash(i, j, k.seed);       // a fixed random number per particle and property
  const step = (ramp, q) => ramp[Math.min(ramp.length - 1, Math.max(0, Math.floor(q * ramp.length)))];
  const cx = k.x / 100 * w, cy = k.y / 100 * h, reach = k.size / 100 * w;

  const plot = (x, y, c, a = 1) => {
    x |= 0; y |= 0;
    if (x < 0 || y < 0 || x >= w || y >= h || a <= 0) return;
    const i = (y * w + x) * 4;
    col[i] = c[0]; col[i + 1] = c[1]; col[i + 2] = c[2]; col[i + 3] = Math.max(col[i + 3], a);
  };
  const glow = (x, y, c, s = 1) => {               // light: the pixel and a soft halo round it
    s *= k.light;
    if (s <= 0) return;
    x |= 0; y |= 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const xx = x + dx, yy = y + dy;
      if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
      const f = (dx || dy ? (dx && dy ? 0.12 : 0.25) : 0.6) * s, i = (yy * w + xx) * 3;
      lit[i] += c[0] * f; lit[i + 1] += c[1] * f; lit[i + 2] += c[2] * f;
    }
  };

  // each effect: draw(t) for t seconds after it starts; life: how long after dur its particles may still show
  const n = (base) => Math.round(base * k.density);
  const fx = {
    fire(t) {
      const N = n(260), rate = N / 1.1;
      for (let i = 0; i < N * Math.ceil((k.dur + 1.2) / 1.1); i++) {
        const born = i / rate, life = 0.55 + R(i, 1) * 0.7, age = t - born;
        if (age < 0 || age > life || born > k.dur) continue;
        const q = age / life, x0 = cx + (R(i, 2) - 0.5) * reach * (1 - 0.3 * R(i, 3));
        const x = x0 + Math.sin(age * 9 + R(i, 4) * 6) * 1.2 * q + (cx - x0) * q * 0.6, y = cy - age * (h * 0.12 + R(i, 5) * h * 0.06);
        if (q > 0.78) { plot(x, y, step(smoke, 1 - (q - 0.78) / 0.22), 0.7); continue; }
        const c = step(pal, 1 - q * 1.05);
        plot(x, y, c);
        if (q < 0.35) glow(x, y, c, 0.5);
      }
    },
    sparks(t) {
      const bursts = Math.max(1, Math.round(k.dur / 1.5));
      for (let b = 0; b < bursts; b++) {
        const t0 = b * k.dur / bursts, N = n(160);
        for (let i = 0; i < N; i++) {
          const age = t - t0, life = 0.5 + R(i, b * 7 + 1) * 0.8;
          if (age < 0 || age > life) continue;
          const a = R(i, b * 7 + 2) * Math.PI * 2, v = reach * (1.2 + R(i, b * 7 + 3) * 2.4), drag = 2.5;
          const d = (1 - Math.exp(-drag * age)) / drag;
          const x = cx + Math.cos(a) * v * d, y = cy + Math.sin(a) * v * d * 0.8 + 0.5 * h * 0.5 * age * age;
          const q = age / life, c = step(pal, 1 - q);
          plot(x, y, c);
          if (q < 0.4) { plot(x + 1, y, c); plot(x, y + 1, c); plot(x + 1, y + 1, c); }     // a bigger head while hot
          const d2 = (1 - Math.exp(-drag * Math.max(0, age - 0.03))) / drag;   // a one-pixel trail
          plot(cx + Math.cos(a) * v * d2, cy + Math.sin(a) * v * d2 * 0.8 + 0.25 * h * Math.max(0, age - 0.03) ** 2, step(pal, 0.5 - q * 0.5));
          if (q < 0.6) glow(x, y, c, 1.1 * (1 - q / 0.6));
        }
      }
    },
    explosion(t) {
      // a flash ring, debris, then smoke rising
      const ring = t / 0.35;
      if (ring < 1) {
        const r = reach * 0.6 * Math.sqrt(ring), c = step(pal, 1 - ring * 0.6);
        for (let a = 0; a < 360; a += 360 / Math.max(24, r * 6)) { const x = cx + Math.cos(a * Math.PI / 180) * r, y = cy + Math.sin(a * Math.PI / 180) * r * 0.85; plot(x, y, c); glow(x, y, c, 1 - ring); }
        if (t < 0.08) glow(cx, cy, pal[pal.length - 1], 6);
      }
      const N = n(70);
      for (let i = 0; i < N; i++) {
        const life = 0.4 + R(i, 11) * 0.9;
        if (t > life) continue;
        const a = R(i, 12) * Math.PI * 2, v = reach * (1 + R(i, 13) * 1.5), d = (1 - Math.exp(-4 * t)) / 4;
        const x = cx + Math.cos(a) * v * d, y = cy + Math.sin(a) * v * d + 0.3 * h * t * t, c = step(pal, 1 - t / life);
        plot(x, y, c);
        if (t / life < 0.4) glow(x, y, c, 0.5);
      }
      const S = n(40);
      for (let i = 0; i < S; i++) {
        const born = 0.1 + R(i, 21) * 0.4, life = 1.2 + R(i, 22) * 1.2, age = t - born;
        if (age < 0 || age > life) continue;
        const q = age / life, rad = 1 + q * 3 * (0.5 + R(i, 23));
        const x0 = cx + (R(i, 24) - 0.5) * reach * 0.8, y0 = cy - age * h * 0.06 - R(i, 25) * reach * 0.2;
        for (let dy = -rad; dy <= rad; dy++) for (let dx = -rad; dx <= rad; dx++)
          if (dx * dx + dy * dy <= rad * rad && hash(dx + 99, dy + 99, i) > q * 0.9) plot(x0 + dx, y0 + dy, step(smoke, 0.8 - q * 0.6), 0.9 - q * 0.6);
      }
    },
    confetti(t) {
      const N = n(240);
      for (let i = 0; i < N; i++) {
        const born = R(i, 31) * Math.min(0.6, k.dur * 0.3), age = t - born;
        if (age < 0) continue;
        const fall = h * (0.35 + R(i, 32) * 0.25);
        const x = w * R(i, 33) + Math.sin(age * (2 + R(i, 34) * 3) + R(i, 35) * 6) * 5, y = -4 - R(i, 38) * h * 0.35 + age * fall;
        if (y > h + 2) continue;
        const c = confetti[Math.floor(R(i, 36) * confetti.length)], flip = Math.abs(Math.cos(age * (5 + R(i, 37) * 6)));
        plot(x, y, c); plot(x, y + 1, c.map(v => v * 0.8));
        if (flip > 0.4) { plot(x + 1, y, c); plot(x + 1, y + 1, c.map(v => v * 0.8)); }
        if (flip < 0.3) plot(x, y + 2, c.map(v => v * 0.6));
      }
    },
    rain(t) {
      const N = n(220);
      for (let i = 0; i < N; i++) {
        const speed = h * (1.6 + R(i, 41)), period = (h + 20) / speed, ph = R(i, 42) * period;
        const age = (t + ph) % period, y = -10 + age * speed, x = w * R(i, 43) - age * speed * 0.18;
        const c = step(pal, 0.5 + R(i, 44) * 0.5);
        for (let s = 0; s < 3; s++) plot(x + s * 0.18, y - s, c, 0.8);
        if (y > h * (0.82 + R(i, 45) * 0.16) && age * speed % 40 < 4) { plot(x - 1, y, c); plot(x + 1, y, c); }
      }
    },
    snow(t) {
      const N = n(180);
      for (let i = 0; i < N; i++) {
        const speed = h * (0.06 + R(i, 51) * 0.07), period = (h + 10) / speed, age = (t + R(i, 52) * period) % period;
        const x = w * R(i, 53) + Math.sin(age * (0.8 + R(i, 54)) + R(i, 55) * 6) * 5, y = -4 + age * speed;
        plot(x, y, step(pal, 0.6 + R(i, 56) * 0.4));
        if (R(i, 57) > 0.8) plot(x + 1, y, step(pal, 0.7));
      }
    },
    fireflies(t) {
      const N = n(40);
      for (let i = 0; i < N; i++) {
        const x = cx + (R(i, 61) - 0.5) * reach * 2 + Math.sin(t * (0.5 + R(i, 62)) + R(i, 63) * 6) * 8;
        const y = cy + (R(i, 64) - 0.5) * reach * 0.8 + Math.cos(t * (0.4 + R(i, 65)) + R(i, 66) * 6) * 5;
        const pulse = Math.max(0, Math.sin(t * (1.5 + R(i, 67) * 2) + R(i, 68) * 6));
        if (pulse < 0.1) continue;
        const c = step(pal, 0.6 + pulse * 0.4);
        plot(x, y, c, pulse);
        glow(x, y, c, pulse * 1.2);
      }
    },
  };

  // a transition at progress p (0..1): how much of the frame is covered, block by block. The cover is pixels in
  // steps of a ramp (a flat colour if one was given): a cover the colour of a dark page is a black screen
  const flat = k.colour !== "accent" && k.colour !== "ramp";
  const ramp = flat ? null : (Array.isArray(k.palette) || (k.palette !== "auto" && RAMPS[k.palette]) ? pal : rampFrom("var(--accent)"));
  const steps = ramp ? ramp.slice(Math.floor(ramp.length * 0.35), Math.max(Math.floor(ramp.length * 0.35) + 1, ramp.length - 1)) : null;
  const cover = flat ? rgbOf(k.colour) : null;
  const coverAt = (x, y) => cover || steps[Math.floor(hash(Math.floor(x / 4), Math.floor(y / 4), k.seed) * steps.length)];
  if (isT) {
    const bg = rgbOf("var(--bg)"), near = c => Math.hypot(c[0] - bg[0], c[1] - bg[1], c[2] - bg[2]) < 60;
    if (flat ? near(cover) : steps.every(near))
      film.warn(`pixel-fx ${k.effect}: it covers with ${flat ? k.colour : "a ramp"} that is almost the page's background, `
        + `so it plays as a blank screen: use colour "accent" or a colour that stands out`, at);
    if (k.mode === "out")
      film.warn(`pixel-fx ${k.effect} mode "out" holds a full cover until something is built over it: build the next `
        + `scene at r.end, or use mode "through" (covers, then uncovers by itself)`, at + k.dur);
  }
  const trans = p => {
    // how far covered: through rises to full at the middle and falls back; in is out backwards
    const c = k.mode === "in" ? 1 - p : k.mode === "through" ? 1 - Math.abs(2 * p - 1) : p;
    const ccx = k.x / 100 * w, ccy = k.y / 100 * h, far = Math.hypot(Math.max(ccx, w - ccx), Math.max(ccy, h - ccy));
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let on = false;
      if (k.effect === "iris") on = Math.hypot(x - ccx, y - ccy) > far * (1 - c);
      else if (k.effect === "diamond") {
        const cell = 8, lx = x % cell - cell / 2 + 0.5, ly = y % cell - cell / 2 + 0.5;
        const order = (Math.floor(x / cell) + Math.floor(y / cell)) / ((w + h) / cell);     // a diagonal sweep of cells
        const grow = Math.min(1, Math.max(0, c * 2 - order));
        on = Math.abs(lx) + Math.abs(ly) < grow * cell;
      } else if (k.effect === "blinds") on = (y % 10) < c * 10.5;
      else if (k.effect === "dither") on = BAYER[(y % 4) * 4 + (x % 4)] / 16 < c;
      else if (k.effect === "crt-off") {
        // the picture squeezed to a bright line, then to a dot, then dark
        const lineH = Math.max(0, 1 - c * 2) * h / 2, dotW = c < 0.5 ? w / 2 : Math.max(0, 1 - (c - 0.5) * 2.2) * w / 2;
        const inside = Math.abs(y - h / 2) <= Math.max(0.5, lineH) && Math.abs(x - w / 2) <= dotW;
        on = !inside;
        if (inside && c > 0.35 && c < 0.95) { glow(x, y, [255, 255, 255], 0.5); }
      }
      if (on) plot(x, y, coverAt(x, y));
    }
  };

  if (!isT && !fx[k.effect]) throw new Error(`pixel-fx: no effect "${k.effect}" (one of ${[...Object.keys(fx), ...TRANSITIONS].join(", ")})`);
  const tail = isT ? 0 : k.effect === "explosion" ? 2.6 : 1.4;
  const draw = (p, t) => {
    col.fill(0); lit.fill(0);
    const s = t - at;
    if (s >= 0 && s <= k.dur + tail) {
      if (isT) trans(Math.min(1, s / k.dur));
      else fx[k.effect](s);
    } else if (isT && s > k.dur && k.mode === "out") trans(1);
    for (let i = 0, j = 0, q = 0; i < w * h; i++, j += 4, q += 3) {
      // colour, then light added on top; where there is only light, its own alpha (the canvas isn't premultiplied)
      const a = col[j + 3], la = Math.min(1, Math.max(lit[q], lit[q + 1], lit[q + 2]) / 255);
      if (a > 0) {
        out[j] = Math.min(255, col[j] + lit[q]); out[j + 1] = Math.min(255, col[j + 1] + lit[q + 1]);
        out[j + 2] = Math.min(255, col[j + 2] + lit[q + 2]); out[j + 3] = Math.max(a, la) * 255;
      } else if (la > 0) {
        out[j] = Math.min(255, lit[q] / la); out[j + 1] = Math.min(255, lit[q + 1] / la);
        out[j + 2] = Math.min(255, lit[q + 2] / la); out[j + 3] = la * 255;
      } else out[j + 3] = 0;
    }
    ctx.putImageData(img, 0, 0);
  };
  tl.fn(draw, { at: 0, dur: Infinity, grow: false });
  const end = at + k.dur + tail;
  tl.fn(() => {}, { at, dur: end - at });       // the film runs at least until the effect is done
  return { end: isT && k.mode === "out" ? at + k.dur : end, shown: at + k.dur, el,
    mid: isT ? (k.mode === "through" ? at + k.dur / 2 : k.mode === "out" ? at + k.dur : at) : at };
}
