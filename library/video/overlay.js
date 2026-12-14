// Pantheon video editing: the graphics layer drawn over a person's footage (captions from their words, titles and
// lower thirds from the motion pieces, photo inserts), on a transparent stage. tools/video_edit.py writes a page that
// calls build(config) and renders it with a see-through background, then lays it over the cut footage with FFmpeg.
// Every frame is a function of time (library/motion/core/motion.js), so it renders the same on any machine.
//
// config: { w, h, fps, duration, scheme, fonts, accent,
//           captions: { style, size, place, groups: [{ start, end, words: [{ id, text, start, end }] }], emphasis: [ids] },
//           titles: [{ piece, at, knobs, avoid: [x0, y0, x1, y1] }], photos: [{ src, at, dur, move, fade }],
//           clear: [{ from, to, top }] (text burned into the footage from `top` px down: captions stay above it) }
//
// Caption styles (the ideas, numbers and rules follow HyperFrames' caption skill and catalogue, Apache 2.0, HeyGen;
// NOTICE.md): one screen at a time with a hard end, fitted to the safe width (1600 px wide, 900 px tall frames),
// placed clear of the platforms' UI (9:16: the bottom edge at least 672 px up), a plate sized to the text, never a
// full-width bar. The code is ours.
import { Film, css } from "../motion/core/motion.js";

export const STYLES = {
  pop:       "Bold capitals, 2-3 words a screen; the word being said jumps up in the accent colour (social, high energy)",
  karaoke:   "Sentence case on a soft plate; words light up as they are said (conversational, the safe default)",
  highlight: "Bold capitals; a block of accent colour sweeps behind the word being said (TikTok-style)",
  clean:     "Plain subtitles on a plate sized to the text, no motion (interviews, accessibility, long talks)",
  editorial: "Display serif feel, calm fade up; emphasis words in the accent colour, italic (documentary, story)",
};

css("video-captions", `
html,body{background:transparent!important}
.film-stage{background:transparent!important}
.vc-group{position:absolute;left:0;right:0;display:flex;justify-content:center;pointer-events:none}
.vc-line{display:inline-block;text-align:center;white-space:nowrap;color:#fff;line-height:1.12;max-width:var(--vc-max)}
.vc-line.wrap{white-space:normal}
.vc-w{display:inline-block;position:relative;transform-origin:50% 60%}
.vc-pop .vc-line,.vc-highlight .vc-line{font-family:var(--font-display,system-ui);font-weight:800;text-transform:uppercase;letter-spacing:.01em;
  -webkit-text-stroke:calc(var(--vc-fs)*.11) rgba(0,0,0,.92);paint-order:stroke fill;text-shadow:0 calc(var(--vc-fs)*.06) calc(var(--vc-fs)*.25) rgba(0,0,0,.55)}
.vc-karaoke .vc-line,.vc-clean .vc-line{font-family:var(--font-body,system-ui);font-weight:600;background:rgba(10,10,12,.62);
  padding:.16em .48em .2em;border-radius:.32em;-webkit-box-decoration-break:clone;box-decoration-break:clone}
.vc-clean .vc-line{font-weight:500;background:rgba(10,10,12,.72)}
.vc-editorial .vc-line{font-family:var(--font-display,Georgia,serif);font-weight:500;text-shadow:0 2px 18px rgba(0,0,0,.75),0 0 2px rgba(0,0,0,.6)}
.vc-editorial .vc-w.em{color:var(--vc-accent);font-style:italic}
.vc-highlight .vc-bg{position:absolute;inset:-.04em -.14em -.02em;background:var(--vc-accent);border-radius:.16em;z-index:-1;transform-origin:0 50%}
.vc-highlight .vc-w{margin:0 .12em;isolation:isolate}
.vc-pop .vc-w{margin:0 .16em}
.vc-photo{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
`);

// Words that deserve emphasis on their own: numbers, ALL CAPS, money and percentages.
const AUTO_EM = /^\W*(\d[\d,.:%]*|[$£€]\d.*|[A-Z]{2,}[A-Z\d]*)\W*$/;

function place(cfg, o) {
  // the caption's bottom edge, in px from the frame's bottom
  const tall = cfg.h > cfg.w * 1.2, u = cfg.h / 1080;
  if (o.place === "center") return { center: true };
  if (o.place === "top") return { top: Math.round((tall ? 260 : 90) * u) };
  if (tall) return { bottom: Math.round(672 * cfg.h / 1920) };
  return { bottom: Math.round((o.place === "low" ? 70 : 100) * u) };
}

// Shrink a line until it fits maxWidth (HyperFrames' fitTextFontSize rule: base, minimum, step 2); still too wide at
// the minimum, it wraps onto two lines.
function fit(line, base, min, maxW) {
  let s = base;
  line.style.fontSize = s + "px";
  while (line.scrollWidth > maxW && s > min) { s -= 2; line.style.fontSize = s + "px"; }
  if (line.scrollWidth > maxW) line.classList.add("wrap");
  line.parentElement.style.setProperty("--vc-fs", s + "px");
  return s;
}

// lift: [{ from, to, px }]: stretches where something else sits at the bottom (a lower third), so the captions
// showing then move up by px instead of covering it
export function captions(film, cfg, lift = []) {
  const o = { style: "karaoke", size: 1, place: "auto", ...cfg.captions };
  const style = STYLES[o.style] ? o.style : "karaoke";
  const tl = film.tl, tall = cfg.h > cfg.w * 1.2, u = Math.min(cfg.w, cfg.h) / 1080;
  const maxW = Math.round((tall ? 900 : 1600) * cfg.w / (tall ? 1080 : 1920));
  const base = Math.round((style === "clean" ? 54 : style === "karaoke" ? 60 : style === "editorial" ? 66 : 78) * u * o.size * (tall ? 1.05 : 1));
  const min = Math.round(42 * u * Math.min(1, o.size));
  const em = new Set(o.emphasis || []);
  const pos = place(cfg, o);
  // a real colour (the timeline mixes colours): theirs, else the scheme's accent, else a caption yellow
  const accent = cfg.accent || getComputedStyle(film.stage).getPropertyValue("--accent").trim() || "#ffd23f";
  film.stage.style.setProperty("--vc-accent", accent);
  film.stage.style.setProperty("--vc-max", maxW + "px");
  const out = [];
  for (const g of o.groups || []) {
    const el = film.add(`<div class="vc-group vc-${style}"><span class="vc-line"></span></div>`);
    if (pos.center) { el.style.top = "0"; el.style.bottom = "0"; el.style.alignItems = "center"; }
    else if (pos.top != null) el.style.top = pos.top + "px";
    else {
      const up = Math.max(0, ...lift.filter(x => x.from < g.end && x.to > g.start).map(x => x.px));
      el.style.bottom = pos.bottom + up + "px";
    }
    const line = el.firstElementChild;
    const spans = g.words.map((w, i) => {
      const s = document.createElement("span");
      s.className = "vc-w" + (em.has(w.id) || AUTO_EM.test(w.text) ? " em" : "");
      s.textContent = w.text;
      if (style === "highlight") { const bg = document.createElement("span"); bg.className = "vc-bg"; s.prepend(bg); }
      line.appendChild(s);
      if (i < g.words.length - 1) line.appendChild(document.createTextNode(" "));
      return s;
    });
    // fit with the emphasis scale's headroom (a 1.12 pop needs maxW / 1.12)
    const fs = fit(line, base, min, style === "pop" ? maxW / 1.12 : maxW);
    if (style === "pop") {
      // the word being said grows 1.12x from its middle: 6% of its width each side, which on a long word ate the
      // space after it ("SCIENTISTSKNOW"). Each word gets that much more margin (in em, so it scales with the font),
      // then the line is fitted again.
      let wider = false;
      for (const s of spans) {
        const grow = 0.06 * s.offsetWidth / fs - 0.12;
        if (grow > 0) { s.style.margin = `0 ${(0.16 + grow).toFixed(3)}em`; wider = true; }
      }
      if (wider) fit(line, base, min, maxW / 1.12);
    }
    film.show(el, g.start, g.end);                   // one screen at a time, and a hard end: never left on screen
    out.push(el);
    if (style === "pop") {
      tl.to(line, { scale: [0.86, 1] }, { at: g.start, dur: 0.16, ease: "outBack", grow: false });
      g.words.forEach((w, i) => {
        const s = spans[i], c0 = s.classList.contains("em") ? accent : "#ffffff";
        tl.to(s, { color: [c0, c0] }, { at: 0, dur: 0.001, grow: false });
        tl.to(s, { color: accent, scale: [1, 1.12] }, { at: w.start, dur: 0.08, ease: "outCubic", grow: false });
        tl.to(s, { color: c0, scale: 1 }, { at: Math.max(w.start + 0.09, w.end), dur: 0.08, ease: "outCubic", grow: false });
      });
    } else if (style === "highlight") {
      g.words.forEach((w, i) => {
        const bg = spans[i].firstElementChild;
        tl.to(bg, { scaleX: [0, 1], opacity: [0, 1] }, { at: w.start, dur: 0.12, ease: "outCubic", grow: false });
        tl.to(bg, { opacity: 0 }, { at: Math.max(w.start + 0.13, w.end), dur: 0.08, grow: false });
      });
    } else if (style === "karaoke") {
      g.words.forEach((w, i) => {
        const s = spans[i], lit = s.classList.contains("em") ? accent : "#ffffff";
        tl.to(s, { color: ["rgba(255,255,255,0.5)", lit] }, { at: w.start, dur: 0.1, ease: "outCubic", grow: false });
      });
    } else if (style === "editorial") {
      tl.to(line, { y: [18 * u, 0], opacity: [0, 1] }, { at: g.start, dur: 0.35, ease: "outCubic", grow: false });
    }
  }
  return out;
}

export function photos(film, cfg) {
  for (const p of cfg.photos || []) {
    const src = p.src.startsWith("/") || /^https?:/.test(p.src) ? p.src : "/film/" + p.src;
    const img = film.add(`<img class="vc-photo" src="${src}" alt="">`);
    film.show(img, p.at, p.at + p.dur);
    const move = p.move || "push";
    const [a, b] = move === "pull" ? [1.1, 1.0] : move === "still" ? [1, 1] : [1.0, 1.08];
    film.tl.to(img, { scale: [a, b] }, { at: p.at, dur: p.dur, ease: "linear", grow: false });
    if (p.fade) {
      film.tl.to(img, { opacity: [0, 1] }, { at: p.at, dur: p.fade, grow: false });
      film.tl.to(img, { opacity: 0 }, { at: p.at + p.dur - p.fade, dur: p.fade, grow: false });
    }
  }
}

// The box an element and everything in it take up in the frame, in frame px, from layout (offsets, not the
// timeline's transforms, which change from frame to frame).
function contentRect(root, stage) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const el of [root, ...root.querySelectorAll("*")]) {
    if (!(el instanceof HTMLElement) || !el.offsetWidth || !el.offsetHeight) continue;
    let x = 0, y = 0, n = el;
    while (n && n !== stage) { x += n.offsetLeft; y += n.offsetTop; n = n.offsetParent; }
    if (n !== stage) continue;
    x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x + el.offsetWidth); y1 = Math.max(y1, y + el.offsetHeight);
  }
  return x1 > x0 ? { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0 } : null;
}

// A title piece sized for 16:9 can be wider than a 9:16 frame ("aboard the IS"): shrink it (every piece sizes
// itself in var(--u)) until it fits the frame less a 5% margin each side, and if `room` is given, that height too.
function fitTitle(el, stage, cfg, room) {
  const mx = cfg.w * 0.05, u0 = cfg.h / 1080;
  let f = 1, r = contentRect(el, stage);
  for (let i = 0; r && i < 10; i++) {
    const wide = r.w / (cfg.w - 2 * mx), off = Math.max(0, r.x1 - (cfg.w - mx)) + Math.max(0, mx - r.x0);
    const tall = room ? r.h / room : 0;
    const k = Math.max(wide, tall, off > 0.5 ? (r.w + off) / r.w : 0);
    if (k <= 1.001) break;
    f *= 0.98 / k;
    el.style.setProperty("--u", (u0 * f).toFixed(4) + "px");
    r = contentRect(el, stage);
  }
  // still past an edge after fitting (a left-placed box pushed by its layer's padding): slide it in
  if (r && r.x1 > cfg.w - mx && r.w <= cfg.w - 2 * mx) el.style.translate = `${-(r.x1 - (cfg.w - mx))}px 0`;
  return { f, r: contentRect(el, stage) };
}

// Keep a title off the speaker's face (avoid: [x0, y0, x1, y1] in frame px, the face over the title's time): move it
// above the face, or below it when there is more room there, shrinking it to the room if it must.
function avoidFace(el, layer, stage, cfg, a) {
  let r = contentRect(el, stage);
  if (!r || !a) return r;
  const pad = cfg.h * 0.02, top = cfg.h * 0.04, bottom = cfg.h * 0.04;
  const hit = (q) => q.x0 < a[2] && q.x1 > a[0] && q.y0 < a[3] + pad && q.y1 > a[1] - pad;
  if (!hit(r)) return r;
  const up = a[1] - pad - top, down = cfg.h - bottom - (a[3] + pad);
  const side = up >= r.h ? "up" : down >= r.h ? "down" : up >= down ? "up" : "down";
  const room = side === "up" ? up : down;
  if (r.h > room && room > 0) r = fitTitle(el, stage, cfg, room).r;
  const dy = side === "up" ? (a[1] - pad) - r.y1 : (a[3] + pad) - r.y0;
  layer.style.translate = `0 ${Math.round(dy)}px`;
  return { ...r, y0: r.y0 + dy, y1: r.y1 + dy };
}

// Titles and lower thirds from the motion pieces, fitted to the frame and kept off the face. Returns where each sits
// along the bottom (lift): the captions showing meanwhile move above it.
export async function titles(film, cfg) {
  const out = [], lift = [];
  await document.fonts.ready;                       // sizes are measured: the fonts must be there first
  const stage = film.stage, bottomEdge = (cfg.h > cfg.w * 1.2 ? 672 * cfg.h / 1920 : 100 * cfg.h / 1080);
  for (const t of cfg.titles || []) {
    const mod = await import(`../motion/pieces/${t.piece}/piece.js`);
    const r = await mod.build(film, t.knobs || {}, { at: t.at });
    out.push(r);
    if (!r?.el) continue;
    const layer = r.layer || r.el;
    let box = fitTitle(r.el, stage, cfg).r;
    if (t.avoid) box = avoidFace(r.el, layer, stage, cfg, t.avoid) || box;
    // a title in the lower part of the frame (a lower third, a bottom title): captions go above it meanwhile
    if (box && box.y1 > cfg.h * 0.62)
      lift.push({ from: t.at, to: r.end ?? cfg.duration, px: Math.max(0, cfg.h - box.y0 + 16 * cfg.h / 1080 - bottomEdge) });
  }
  return { out, lift };
}

export async function build(cfg) {
  const film = await Film.create({ w: cfg.w, h: cfg.h, fps: cfg.fps, duration: cfg.duration, scheme: cfg.scheme || undefined,
                                    fonts: cfg.fonts || undefined, bg: "transparent", shutter: 0 });
  photos(film, cfg);                 // bottom: full-frame inserts
  const { lift } = await titles(film, cfg);   // then titles and lower thirds
  // text already in the footage along the bottom (burned-in names, a station's bar): captions go above it
  const bottomEdge = cfg.h > cfg.w * 1.2 ? 672 * cfg.h / 1920 : 100 * cfg.h / 1080;
  for (const c of cfg.clear || [])
    lift.push({ from: c.from, to: c.to, px: Math.max(0, cfg.h - c.top + 16 * cfg.h / 1080 - bottomEdge) });
  captions(film, cfg, lift);                  // captions on top of everything, above a lower third while it shows
  await film.ready();
  return film;
}
