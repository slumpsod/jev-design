// LED sign: a line of text drawn as a panel of round diodes (unlit beads still faintly visible, lit ones glowing),
// either running across the panel or lighting up column by column and holding. From the website library's
// diode-matrix-marquee, drawn on a canvas from the film's time alone.
//   await build(film, { text: "NOW ROASTING · ETHIOPIA GUJI · ", mode: "scroll", dur: 5 }, { at: 1 });
import { css, cssColour } from "../../core/motion.js";

export const defaults = {
  text: "NOW SHOWING · A SMALL PROJECT · ",
  mode: "scroll",               // scroll: runs right to left | static: lights up, holds, goes dark
  pitch: 22,                    // px per diode at 1080p (letters are 7 diodes tall: 22 makes them about 150 px)
  y: 50,                        // the panel's centre, % of the frame height
  width: 100,                   // % of the frame width the panel spans (static mode fits the text inside it)
  ink: "var(--accent)",         // lit diodes
  ground: "#0b0b0b",            // the panel ("" for none: diodes straight on the scene)
  unlit: 0.12,                  // how visible unlit diodes are, 0..1
  glow: 0.6,
  speed: 30,                    // diode columns a second (scroll mode; a letter is 6 columns)
  dur: "auto",                  // s on screen. "auto": scroll = until the whole text has run across; static = light up, time to read, go dark
  shape: "round",               // round | square
  radius: 16,                   // panel corner radius, px at 1080p
};

css("led-sign", `.ls{position:absolute;left:0;right:0;transform:translateY(-50%);display:flex;justify-content:center;pointer-events:none}
.ls canvas{display:block}`);

// A 5x7 dot-matrix font (each glyph: 7 rows of 5 bits, top row first), so the sign looks the same on any machine.
const G = {
  A: "0E 11 11 1F 11 11 11", B: "1E 11 11 1E 11 11 1E", C: "0E 11 10 10 10 11 0E", D: "1E 11 11 11 11 11 1E",
  E: "1F 10 10 1E 10 10 1F", F: "1F 10 10 1E 10 10 10", G: "0E 11 10 17 11 11 0F", H: "11 11 11 1F 11 11 11",
  I: "0E 04 04 04 04 04 0E", J: "07 02 02 02 02 12 0C", K: "11 12 14 18 14 12 11", L: "10 10 10 10 10 10 1F",
  M: "11 1B 15 15 11 11 11", N: "11 11 19 15 13 11 11", O: "0E 11 11 11 11 11 0E", P: "1E 11 11 1E 10 10 10",
  Q: "0E 11 11 11 15 12 0D", R: "1E 11 11 1E 14 12 11", S: "0F 10 10 0E 01 01 1E", T: "1F 04 04 04 04 04 04",
  U: "11 11 11 11 11 11 0E", V: "11 11 11 11 11 0A 04", W: "11 11 11 15 15 15 0A", X: "11 11 0A 04 0A 11 11",
  Y: "11 11 0A 04 04 04 04", Z: "1F 01 02 04 08 10 1F",
  0: "0E 11 13 15 19 11 0E", 1: "04 0C 04 04 04 04 0E", 2: "0E 11 01 02 04 08 1F", 3: "1F 02 04 02 01 11 0E",
  4: "02 06 0A 12 1F 02 02", 5: "1F 10 1E 01 01 11 0E", 6: "06 08 10 1E 11 11 0E", 7: "1F 01 02 04 08 08 08",
  8: "0E 11 11 0E 11 11 0E", 9: "0E 11 11 0F 01 02 0C",
  " ": "00 00 00 00 00 00 00", ".": "00 00 00 00 00 0C 0C", ",": "00 00 00 00 0C 04 08", ":": "00 0C 0C 00 0C 0C 00",
  "·": "00 00 00 0C 0C 00 00", "-": "00 00 00 1F 00 00 00", "!": "04 04 04 04 04 00 04", "?": "0E 11 01 02 04 00 04",
  "'": "04 04 08 00 00 00 00", "/": "01 01 02 04 08 10 10", "&": "0C 12 14 08 15 12 0D", "+": "00 04 04 1F 04 04 00",
  "#": "0A 0A 1F 0A 1F 0A 0A", "%": "18 19 02 04 08 13 03", "@": "0E 11 17 15 17 10 0F", "▶": "10 18 1C 1E 1C 18 10",
  "(": "02 04 08 08 08 04 02", ")": "08 04 02 02 02 04 08", "*": "00 04 15 0E 15 04 00", "=": "00 00 1F 00 1F 00 00",
};
const ROWS = 7;

function raster(text) {
  const chars = [...text.toUpperCase()], adv = 6, w = Math.max(1, chars.length * adv), bits = new Uint8Array(w * ROWS);
  chars.forEach((c, i) => {
    const g = (G[c] || G["?"]).split(" ").map(h => parseInt(h, 16));
    g.forEach((row, r) => { for (let x = 0; x < 5; x++) if (row & (16 >> x)) bits[r * w + i * adv + x] = 1; });
  });
  return { bits, w };
}

export async function build(film, knobs = {}, { at = film.tl.end, parent = film.stage } = {}) {
  const k = { ...defaults, ...knobs }, tl = film.tl, u = film.h / 1080;
  const p = k.pitch * u, R = ROWS, H = Math.round(R * p + p * 1.4);
  const { bits, w: bw } = raster(k.text);
  const W = k.mode === "static" ? Math.min(Math.round(film.w * k.width / 100), Math.round((bw + 4) * p)) : Math.round(film.w * k.width / 100);
  const C = Math.floor(W / p), lead = k.mode === "static" ? Math.floor((C - bw) / 2) : 0;
  const box = film.add(`<div class="ls" style="top:${k.y}%"><canvas width="${W}" height="${H}"
    style="border-radius:${k.radius * u}px" role="img"></canvas></div>`, parent);
  const cv = box.querySelector("canvas"), cx = cv.getContext("2d");
  cv.setAttribute("aria-label", k.text.trim());
  cv.setAttribute("data-reads", k.text.trim());       // drawn in dots: the film check counts it as words on screen
  const ink = cssColour(k.ink), ground = k.ground ? cssColour(k.ground) : "", rad = p * 0.36, top = (H - R * p) / 2;
  const words = k.text.trim().split(/\s+/).length;
  const start = Math.floor(C * 0.75);                       // scroll: the first letter starts three quarters across, so it reads at once
  const dur = k.dur !== "auto" ? k.dur : k.mode === "static" ? 1.2 + 0.6 + words * 0.3 + 0.8 : +((start - C * 0.1 + bw) / k.speed + 0.3).toFixed(2);
  const draw = (lit) => {
    cx.clearRect(0, 0, W, H);
    if (ground) { cx.fillStyle = ground; cx.fillRect(0, 0, W, H); }
    for (let pass = 0; pass < 2; pass++) {
      cx.fillStyle = ink; cx.globalAlpha = pass ? 1 : k.unlit;
      if (pass) { cx.shadowColor = ink; cx.shadowBlur = rad * 3 * k.glow; }
      cx.beginPath();
      for (let c = 0; c < C; c++) for (let r = 0; r < R; r++) {
        if ((lit(c, r) ? 1 : 0) !== pass) continue;
        const x = c * p + p / 2, y = top + r * p + p / 2;
        if (k.shape === "square") cx.rect(x - rad, y - rad, rad * 2, rad * 2);
        else { cx.moveTo(x + rad, y); cx.arc(x, y, rad, 0, 6.2832); }
      }
      cx.fill(); cx.shadowBlur = 0;
    }
    cx.globalAlpha = 1;
  };
  film.show(box, at, at + dur);
  tl.to(box, { opacity: [0, 1] }, { at, dur: 0.25, ease: "linear" });
  if (k.mode === "static") {
    const on = 1.2, off = 0.8;
    tl.fn((q, t) => {
      const s = t - at, shownCols = s < on ? Math.floor(s / on * C) : C, gone = s > dur - off ? Math.floor((s - (dur - off)) / off * C) : -1;
      draw((c, r) => { const sc = c - lead; return c < shownCols && c > gone && sc >= 0 && sc < bw && bits[r * bw + sc]; });
    }, { at, dur });
    return { end: at + dur, shown: at + on, el: box };
  }
  tl.fn((q, t) => {
    const o = Math.floor((t - at) * k.speed) - start;
    draw((c, r) => { const sc = c + o; return sc >= 0 && sc < bw && bits[r * bw + sc]; });   // once through, no repeat
  }, { at, dur });
  tl.to(box, { opacity: 0 }, { at: at + dur - 0.3, dur: 0.3, ease: "linear" });
  return { end: at + dur, shown: at + 0.3, el: box };
}
