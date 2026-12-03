// library/features/spider-silk-weaver/feature.js
// Our own retelling of found's cursor spider (library/sources/sites/found.yaml - study only; none of
// its code, photos or copy is used). The spider, the routing maths and the knob names are this library's own.
// sprite "3d" (default): an articulated jumping spider modelled in code and rendered by three.js into a small
// offscreen canvas (./spider3d.js), stamped onto the 2D silk layer each frame; "drawn": the flat 2D sprite (also
// the no-WebGL fallback); or an image url.
import { reducedMotion, coarsePointer } from "../../demo-kit/kit.js";
import { createSpider3D } from "./spider3d.js";

export const defaults = {                     // every knob in the YAML, same names
  "anchor-every": 120, "snap-distance": 70, "max-threads": 140, "thread-life": 90,
  "silk-colour": "#ece8ff", "silk-alpha": 0.6, "silk-thickness": 1, "slack": 1.7,
  "spider-size": 1.63, "spider-speed": 760,
  "sprite": "3d",                     // 3d | drawn | an image url
  "anchor-attribute": "data-web-anchor", "off-limit-attribute": "data-no-spider",
  "collision": "glyph-and-photo-masks", "show-web": true, "jump-on-click": true,
  "clear-on-delete": true, "sleep-after": 8, "nudge-images": false, "catch-fly": false,
  "intro-delay": 0,
  "intro-tie": "farthest",
  "hang-to-edge": false,
  "lace": false,                      // true: the pointer strings sagging silk between the letters' own ink and the
                                      //   pictures it passes, and the spider walks with it
  "lace-every": 46,                   // px of travel per strand
  "lace-sag": 0.22,                   // how far a strand hangs, as a share of its length
};

// root: the page's stage (a .stage element, or document.body); it creates its own full-viewport canvas
// and re-reads the page's [data-*-anchor] boxes on resize. Honouring reduced motion = no loop, no canvas.
export async function mount(root, knobs = {}) {
  const K = { ...defaults, ...knobs };
  const state = { cleared: null, armed: false, asleep: false, threads: 0 };
  const cleanup = [];
  // module-scope shadow of the global: every listener the effect adds is remembered so destroy() can drop it
  function addEventListener(type, fn, opts) {
    window.addEventListener(type, fn, opts);
    cleanup.push(() => window.removeEventListener(type, fn, opts));
  }
const stage = (root.matches && root.matches(".stage")) ? root : (root.querySelector(".stage") || root);
const canvas = document.createElement("canvas");
 canvas.className = "spider-silk-weaver-canvas";
 stage.appendChild(canvas);
const cx = canvas.getContext("2d");
const topCanvas = document.createElement("canvas");            /* the spider walks over everything; the silk may weave under a letter */
 topCanvas.className = "spider-silk-weaver-canvas spider-silk-weaver-top";
 stage.appendChild(topCanvas);
const tx2 = topCanvas.getContext("2d");
const DPR = Math.min(2, window.devicePixelRatio || 1);

/* =========================================================================== canvas size + the page's own grabbable boxes */
function fit() {
  canvas.width = Math.round(innerWidth * DPR);
  canvas.height = Math.round(innerHeight * DPR);
  canvas.style.width = innerWidth + "px";
  canvas.style.height = innerHeight + "px";
  cx.setTransform(DPR, 0, 0, DPR, 0, 0);
  cx.lineCap = "round"; cx.lineJoin = "round";
  topCanvas.width = canvas.width; topCanvas.height = canvas.height; topCanvas.style.width = canvas.style.width; topCanvas.style.height = canvas.style.height; tx2.setTransform(DPR, 0, 0, DPR, 0, 0);
}
function placeOver() {                        /* headline letter that sits above the silk */
  const h = stage.querySelector(".hero") || document.querySelector(".hero");
  const w = stage.querySelector(".over-wrap") || document.querySelector(".over-wrap");
  if (!h || !w) return;
  const r = h.getBoundingClientRect(), s = stage.getBoundingClientRect();
  w.style.left = (r.left - s.left) + "px";
  w.style.top = (r.top - s.top) + "px";
  w.style.width = r.width + "px";
}
const CELL = 48;                              /* bucket size for the obstacle index */
let ink = [], anchors = [], gridIdx = new Map(), snapAt = new Map();

function glyphBoxes(el, r) {                  /* per-character boxes, element-relative */
  const out = [], walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), range = document.createRange();
  let n, count = 0;
  while ((n = walker.nextNode())) {
    const txt = n.nodeValue;
    for (let i = 0; i < txt.length && count < 420; i++) {
      if (!/\S/.test(txt[i])) continue;
      range.setStart(n, i); range.setEnd(n, i + 1);
      const b = range.getBoundingClientRect();
      if (b.width < 1 || b.height < 1) continue;
      out.push({ x: b.left - r.left, y: b.top - r.top, w: b.width, h: b.height });
      count++;
    }
  }
  return out;
}
function photoMask(img, r) {
  /* alpha occupancy grid of a real picture: draw it small, read the alpha, and let silk dodge the
     opaque pixels. A picture served without CORS taints the read-off canvas, so the mask comes back
     null and that anchor falls back to its element box (the "element-boxes" rule for just that one). */
  if (!img || !img.complete || !img.naturalWidth) return null;
  const ir = img.getBoundingClientRect(), cell = 7;
  const cols = Math.max(1, Math.ceil(ir.width / cell)), rows = Math.max(1, Math.ceil(ir.height / cell));
  let d;
  try {
    const oc = document.createElement("canvas"); oc.width = cols; oc.height = rows;
    const g = oc.getContext("2d");
    g.drawImage(img, 0, 0, cols, rows);
    d = g.getImageData(0, 0, cols, rows).data;
  } catch (e) { return null; }
  const grid = new Uint8Array(cols * rows);
  for (let i = 0; i < grid.length; i++) grid[i] = d[i * 4 + 3] > 24 ? 1 : 0;
  return { ox: ir.left - r.left, oy: ir.top - r.top, w: ir.width, h: ir.height, cell, cols, rows, grid };
}
function scanAnchors() {
  ink = [];
  const want = K["anchor-attribute"], off = K["off-limit-attribute"];
  const nodes = [...document.querySelectorAll("[" + want + "]")].filter(el => !el.closest("[" + off + "]"));
  anchors = nodes.map((el, i) => {
    const r = el.getBoundingClientRect();
    const img = el.matches("img") ? el : el.querySelector("img");
    const kind = img ? "img" : "text";
    return { id: i, el, img, kind,
             glyph: kind === "text" ? glyphBoxes(el, r) : [],
             mask: img ? photoMask(img, r) : null,
             l: r.left + scrollX, t: r.top + scrollY, w: r.width, h: r.height, sx0: scrollX, sy0: scrollY };
  });
  gridIdx = new Map();
  const pushBox = (b) => {
    for (let c = Math.floor(b.x / CELL); c <= Math.floor((b.x + b.w) / CELL); c++)
      for (let r = Math.floor(b.y / CELL); r <= Math.floor((b.y + b.h) / CELL); r++) {
        const key = c + "," + r;
        let arr = gridIdx.get(key); if (!arr) gridIdx.set(key, arr = []);
        arr.push(b);
      }
  };
  /* silk dodges the page's real ink, not just the grabbable elements' ink */
  const offAttr = K["off-limit-attribute"], grabbed = new Set(anchors.map(a => a.el));
  for (const el of stage.querySelectorAll("*")) {
    if (grabbed.has(el) || el.closest("[" + offAttr + "]")) continue;
    let inked = false;
    for (const n of el.childNodes) if (n.nodeType === 3 && /\S/.test(n.nodeValue)) inked = true;
    if (!inked) continue;
    const r = el.getBoundingClientRect();
    const ghost = { id: -1, sx0: scrollX, sy0: scrollY };
    for (const g of glyphBoxes(el, r)) pushBox({ a: ghost, x: r.left + scrollX + g.x, y: r.top + scrollY + g.y, w: g.w, h: g.h });
  }
  for (const a of anchors) {
    const boxes = K["collision"] === "element-boxes"
      ? [{ a, x: a.l, y: a.t, w: a.w, h: a.h }]
      : (a.kind === "img" && !a.mask)
        ? [{ a, x: a.l, y: a.t, w: a.w, h: a.h }]      /* no mask (CORS-tainted): its own box instead */
        : a.glyph.map(g => ({ a, x: a.l + g.x, y: a.t + g.y, w: g.w, h: g.h }));
    for (const b of boxes) pushBox(b);
  }
  snapAt = new Map();
  for (const t of threads) {                    /* re-point old threads at their element in the new scan */
    const i = anchors.findIndex(a => a.el === t.el);
    t.target = i < 0 ? -1 : i;
    reroute(t);
  }
}
function anchorNow(a) {                       /* anchors slide with scroll: keep them in page coords */
  return { x: a.l + (scrollX - a.sx0), y: a.t + (scrollY - a.sy0), w: a.w, h: a.h };
}

/* =========================================================================== routing: silk bends around ink, sags where it can */
function segHitsRect(x0, y0, x1, y1, r) {
  const dx = x1 - x0, dy = y1 - y0;
  const p = [-dx, dx, -dy, dy];
  const q = [x0 - r.x, r.x + r.w - x0, y0 - r.y, r.y + r.h - y0];
  let t0 = 0, t1 = 1;
  for (let i = 0; i < 4; i++) {
    if (p[i] === 0) { if (q[i] < 0) return false; continue; }
    const t = q[i] / p[i];
    if (t > t1) return false;
    if (t > t0) t0 = t;
  }
  return true;
}
function hitsRects(x0, y0, x1, y1, skip) {
  const l = Math.min(x0, x1) - 1, r = Math.max(x0, x1) + 1, t = Math.min(y0, y1) - 1, b = Math.max(y0, y1) + 1;
  let checked = 0;
  for (let c = Math.floor(l / CELL); c <= Math.floor(r / CELL); c++)
    for (let row = Math.floor(t / CELL); row <= Math.floor(b / CELL); row++) {
      const arr = gridIdx.get(c + "," + row);
      if (!arr) continue;
      for (const box of arr) {
        if (skip >= 0 && box.a.id === skip) continue;
        const rr = { x: box.x + (scrollX - box.a.sx0), y: box.y + (scrollY - box.a.sy0), w: box.w, h: box.h };
        if (segHitsRect(x0, y0, x1, y1, rr)) return true;
        if (++checked > 800) return true;
      }
    }
  return false;
}
function hitsMasks(x0, y0, x1, y1, skip) {
  for (const a of anchors) {
    if (!a.mask || (skip >= 0 && a.id === skip)) continue;
    const r = anchorNow(a), m = a.mask, ox = r.x + m.ox, oy = r.y + m.oy;
    const dx = x1 - x0, dy = y1 - y0, len = Math.hypot(dx, dy) || 1, step = m.cell / 2;
    for (let s = 0; s <= len; s += step) {
      const px = x0 + dx * (s / len) - ox, py = y0 + dy * (s / len) - oy;
      if (px < 0 || py < 0 || px >= m.w || py >= m.h) continue;
      if (m.grid[Math.floor(py / m.cell) * m.cols + Math.floor(px / m.cell)]) return true;
    }
  }
  return false;
}
function blocked(x0, y0, x1, y1, skip) {
  const mode = K["collision"];
  if (mode === "off") return false;
  if (mode === "element-boxes") {
    for (const a of anchors) {
      if (a.id === skip) continue;
      const r = anchorNow(a);
      if (segHitsRect(x0, y0, x1, y1, r)) return true;
    }
    return false;
  }
  if (hitsRects(x0, y0, x1, y1, skip)) return true;
  if (mode === "glyph-and-photo-masks" && hitsMasks(x0, y0, x1, y1, skip)) return true;
  return false;
}
function nearestBorder(r, p) {
  if (p.x > r.x && p.x < r.x + r.w && p.y > r.y && p.y < r.y + r.h) {
    const edges = [[r.x, p.y], [r.x + r.w, p.y], [p.x, r.y], [p.x, r.y + r.h]];
    let best = edges[0], bd = Math.hypot(p.x - edges[0][0], p.y - edges[0][1]);
    for (const e of edges) { const d = Math.hypot(p.x - e[0], p.y - e[1]); if (d < bd) { bd = d; best = e; } }
    return { x: best[0], y: best[1] };
  }
  return { x: Math.max(r.x, Math.min(r.x + r.w, p.x)), y: Math.max(r.y, Math.min(r.y + r.h, p.y)) };
}
function slackify(a, b) {                     /* studied build: a random slack point 1.7 * anchorEvery away, ~3/4 of the time */
  if (Math.random() > 0.75) return [a, b];
  const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
  const ang = Math.atan2(b.y - a.y, b.x - a.x) + (Math.random() < .5 ? -1 : 1) * (0.5 + Math.random() * 0.9);
  const rad = K["slack"] * K["anchor-every"] * 0.5;
  const p = { x: mx + Math.cos(ang) * rad, y: my + Math.sin(ang) * rad };
  return [a, { x: Math.max(14, Math.min(innerWidth + 100, p.x - scrollX)) + scrollX,
               y: Math.max(-40, Math.min(innerHeight + 220, p.y - scrollY)) + scrollY }, b];
}
function route(a, b, skip) {
  if (K["collision"] === "off") return slackify(a, b);
  const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
  const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len, ny = dx / len;
  const big = Math.round(K["slack"] * K["anchor-every"] * 0.4);
  const offs = [0, -12, 12, -26, 26, -54, 54, -big, big];
  let tries = 0;
  for (const o of offs) {
    let p = { x: mx + nx * o + (Math.random() - .5) * 10, y: my + ny * o + (Math.random() - .5) * 10 };
    p = { x: Math.max(14, Math.min(innerWidth - 14, p.x - scrollX)) + scrollX,
          y: Math.max(10, Math.min(innerHeight + 180, p.y - scrollY)) + scrollY };
    if (!blocked(a.x, a.y, p.x, p.y, skip) && !blocked(p.x, p.y, b.x, b.y, skip) && ++tries < 3) return [a, p, b];
  }
  return slackify(a, b);                      /* stubborn silk crosses the ink anyway */
}
function reroute(t) { t.pts = route(t.a, t.b, t.target); }

/* =========================================================================== sprites, drawn in code (no photos from the source site) */
let body1 = null, body2 = null, idle = null, fly = null, customSprite = null, s3d = null, s3dSpeed = 0;
function spiderSprite(idleHead, step) {       /* step 0 | 1 = the mirrored halves, so legs alternate */
  const S = K["spider-size"], side = Math.ceil(104 * S);
  const c = document.createElement("canvas");
  c.width = c.height = Math.max(8, Math.round(side * DPR));
  const g = c.getContext("2d");
  g.setTransform(DPR, 0, 0, DPR, 0, 0);
  g.translate(side / 2, side / 2);
  g.lineCap = "round"; g.lineJoin = "round";
  if (idleHead) { g.scale(1.7 * S, 1.7 * S); g.translate(-8, 0); } else g.scale(S, S);
  for (let s = 0; s < 2; s++) {               /* four legs each side, mirrored, lifting in turn */
    g.save(); if (s) g.scale(1, -1);
    for (let i = 0; i < 4; i++) {
      const lift = ((i + step + s) % 2) ? 1 : 0;
      const bx = 8 - i * 6, by = 3;
      const a = (-70 + i * 40) * Math.PI / 180 + (lift ? -0.18 : 0.12);
      const kx = bx + Math.cos(a) * 13, ky = by + Math.sin(a) * 13;
      const a2 = a + (lift ? -1.15 : -0.5);
      const fx = kx + Math.cos(a2) * 15, fy = ky + Math.sin(a2) * 15;
      g.strokeStyle = "#241b14"; g.lineWidth = 1.9;
      g.beginPath(); g.moveTo(bx, by); g.lineTo(kx, ky); g.lineTo(fx, fy); g.stroke();
      g.strokeStyle = "rgba(222,205,170,.8)"; g.lineWidth = .9;
      g.beginPath(); g.moveTo(kx, ky - 1.4); g.lineTo(kx, ky + 1.4); g.stroke();
    }
    g.restore();
  }
  g.fillStyle = "#3f2d1c"; g.beginPath(); g.ellipse(-13, 0, 13, 11, 0, 0, 7); g.fill();
  g.setLineDash([1.6, 2.2]); g.strokeStyle = "rgba(214,196,162,.45)"; g.lineWidth = 1;
  g.beginPath(); g.ellipse(-13, 0, 13, 11, 0, 0, 7); g.stroke(); g.setLineDash([]);
  g.fillStyle = "rgba(216,199,166,.8)"; g.beginPath(); g.ellipse(-15, 0, 6.5, 4.5, 0, 0, 7); g.fill();
  g.fillStyle = "#57402a"; g.beginPath(); g.ellipse(4, 0, 9, 8, 0, 0, 7); g.fill();
  g.fillStyle = "rgba(238,228,205,.35)"; g.beginPath(); g.ellipse(6, -2, 5, 3.4, 0, 0, 7); g.fill();
  g.strokeStyle = "#241b14"; g.lineWidth = 1.6;
  for (const s of [-1, 1]) { g.beginPath(); g.moveTo(11, s * 4); g.lineTo(17, s * 3); g.stroke(); }
  for (const s of [-1, 1]) {
    g.fillStyle = "#0d0b09"; g.beginPath(); g.arc(11, s * 3.4, 3.1, 0, 7); g.fill();
    g.fillStyle = "rgba(255,255,255,.85)"; g.beginPath(); g.arc(12, s * 3.4 - .9, .9, 0, 7); g.fill();
    g.fillStyle = "#191410"; g.beginPath(); g.arc(7, s * 6.6, 1.5, 0, 7); g.fill();
  }
  if (idleHead) {                             /* resting head close-up: big eyes, chelicerae */
    for (const s of [-1, 1]) {
      g.fillStyle = "#0d0b09"; g.beginPath(); g.arc(12, s * 4.2, 4.4, 0, 7); g.fill();
      g.fillStyle = "rgba(255,255,255,.9)"; g.beginPath(); g.arc(13.4, s * 4.2 - 1.3, 1.3, 0, 7); g.fill();
      g.strokeStyle = "#3a2a1b"; g.lineWidth = 1.4;
      g.beginPath(); g.moveTo(15, s * 2); g.lineTo(20, s * 1); g.stroke();
    }
  }
  return { c, side };
}
function flySprite() {
  const S = K["spider-size"], side = Math.ceil(28 * S);
  const c = document.createElement("canvas");
  c.width = c.height = Math.max(8, Math.round(side * DPR));
  const g = c.getContext("2d");
  g.setTransform(DPR, 0, 0, DPR, 0, 0);
  g.translate(side / 2, side / 2); g.scale(S, S); g.lineCap = "round";
  g.fillStyle = "rgba(190,205,235,.5)";
  for (const s of [-1, 1]) { g.beginPath(); g.ellipse(-2, s * 4, 7, 3.4, s * .5, 0, 7); g.fill(); }
  g.fillStyle = "#181618";
  g.beginPath(); g.ellipse(-3, 0, 6, 2.6, 0, 0, 7); g.fill();
  g.beginPath(); g.arc(4, 0, 2.6, 0, 7); g.fill();
  g.strokeStyle = "#181618"; g.lineWidth = .8;
  for (const s of [-1, 1]) { g.beginPath(); g.moveTo(0, s * 2); g.lineTo(4, s * 5); g.stroke(); }
  return { c, side };
}
function buildSprites() {
  body1 = spiderSprite(false, 0); body2 = spiderSprite(false, 1);
  idle = spiderSprite(true, 0); fly = flySprite();
}
function applySpriteSpec() {
  customSprite = null;
  const s = K["sprite"];
  if (typeof s === "string" && /^(https?:|data:image)/.test(s)) {
    const im = new Image();
    im.onload = () => { customSprite = im; };
    im.src = s;
  }
}

/* =========================================================================== state */
let threads = [], trail = [], travel = 0;
let lastInput = performance.now(), readyAt = performance.now(), clearedAt = -9999;
const spider = { x: 0, y: 0, head: 0, stepPhase: 0, asleep: false, pounce: null, caught: 0 };
const ptr = { x: 0, y: 0, vx: 0, vy: 0, seen: false, down: false };
const flier = { x: 0, y: 0, t: 0, eaten: 0 };

function silkRGBA() {                 /* the panel's colour, multiplied by the silk-alpha factor */
  const c = K["silk-colour"];
  let r = 236, g = 232, b = 255, a = 1;
  if (typeof c === "string") {
    const m = /rgba?\(([^)]+)\)/.exec(c);
    if (m) { const p = m[1].split(",").map(Number); [r, g, b] = p; a = p.length > 3 ? p[3] : 1; }
    else { const h = /^#?([0-9a-f]{6})$/i.exec(c.trim());
      if (h) { const n = parseInt(h[1], 16); r = n >> 16 & 255; g = n >> 8 & 255; b = n & 255; } }
  } else if (c && typeof c === "object") {
    const rgb = c.rgb || [c.r, c.g, c.b];
    r = rgb[0]; g = rgb[1]; b = rgb[2];
    a = (c.rgba && c.rgba[3]) != null ? c.rgba[3] : (c.a != null ? c.a : 1);
  }
  return { r, g, b, a: a * K["silk-alpha"] };
}
function reactive() { return performance.now() >= readyAt + K["intro-delay"] * 1000; }
function nearestAnchor(x, y, d) {
  let bi = -1, bd = Infinity;
  anchors.forEach((a, i) => {
    const r = anchorNow(a);
    const px = Math.max(r.x, Math.min(r.x + r.w, x)), py = Math.max(r.y, Math.min(r.y + r.h, y));
    const dist = Math.hypot(x - px, y - py);
    if (dist < bd) { bd = dist; bi = i; }
  });
  return bd <= d ? bi : -1;
}
function settleTie() {
  /* what the spider's own first lines tie to: "farthest" throws a line across the page so a fresh
     load reads as a web; "nearest" keeps the spider over whatever it is already sitting on */
  let far = -1, fd = 60, near = -1, nd = Infinity;
  anchors.forEach((a, i) => {
    const r = anchorNow(a);
    if (r.y > innerHeight + scrollY || r.y + r.h < scrollY) return;
    const d = Math.hypot(r.x + r.w / 2 - spider.x, r.y + r.h / 2 - spider.y);
    if (d < Math.max(innerWidth, 760) && d > fd) { fd = d; far = i; }
    if (d > 60 && d < nd) { nd = d; near = i; }
  });
  tie(K["intro-tie"] === "nearest" ? near : far);
}
function tie(j) {
  if (K["lace"]) return;                              /* one sticky line from the spider to a marked element */
  if (j < 0 || !K["show-web"]) return;
  const a = anchors[j]; if (!a) return;
  const r = anchorNow(a);
  const from = { x: spider.x + scrollX, y: spider.y + scrollY };
  let b = nearestBorder(r, from);
  const cxr = r.x + r.w / 2, cyr = r.y + r.h / 2;                    /* pull off the ink by 4px */
  const dd = Math.hypot(b.x - cxr, b.y - cyr) || 1;
  b = { x: b.x + (b.x - cxr) / dd * 4, y: b.y + (b.y - cyr) / dd * 4 };
  threads.push({ a: from, b, pts: route(from, b, j), age: 0, th: .45 + Math.random() * .55, target: j, el: a.el });
  if (threads.length > K["max-threads"]) threads.splice(0, threads.length - K["max-threads"]);
}
function onKnob(name) {
  if (name === "anchor-attribute" || name === "off-limit-attribute" || name === "collision") scanAnchors();
  else if (name === "sprite" || name === "spider-size") {
    applySpriteSpec(); buildSprites();
    if (s3d && (name === "spider-size" || K["sprite"] !== "3d")) { s3d.dispose(); s3d = null; }
    if (K["sprite"] === "3d" && !s3d) {            /* the modelled spider is built on demand and rebuilt at a new size */
      createSpider3D({ size: 112 * K["spider-size"], dpr: DPR }).then(x => { s3d = x; }).catch(() => {});
    }
  }
  else if (name === "show-web") { if (!K["show-web"]) threads.length = 0; }
  else if (name === "max-threads" && threads.length > K["max-threads"]) threads.splice(0, threads.length - K["max-threads"]);
}

/* =========================================================================== input */
addEventListener("pointermove", e => {
  if (reducedMotion) return;
  if (e.pointerType === "touch" && !ptr.down) return;      /* touch: silk only while dragging */
  const x = e.clientX + scrollX, y = e.clientY + scrollY;
  ptr.x = x; ptr.y = y; ptr.vx = e.clientX; ptr.vy = e.clientY; ptr.seen = true;
  if (!reactive()) return;                                /* intro-delay: first paint stays calm */
  lastInput = performance.now();
  if (K["lace"] && K["show-web"]) { if (!ink.length) scanInk(); laceAcc += Math.hypot(e.movementX, e.movementY); while (laceAcc > K["lace-every"]) { laceAcc -= K["lace-every"]; weave(x, y); if (Math.random() < .5) weave(x, y); } }
  const prevp = trail[trail.length - 1];
  trail.push({ x, y }); if (trail.length > 48) trail.shift();
  if (prevp) travel += Math.hypot(x - prevp.x, y - prevp.y);
  const now = performance.now();
  const near = nearestAnchor(x, y, K["snap-distance"]);
  if (near >= 0 && now - (snapAt.get(near) || 0) > 340) { tie(near); snapAt.set(near, now); }
  if (travel >= K["anchor-every"]) {
    travel = 0;
    const j = nearestAnchor(x, y, 2 * K["anchor-every"]);
    if (j >= 0) tie(j);
  }
}, true);
addEventListener("pointerdown", e => {
  if (reducedMotion) return;
  ptr.down = true; ptr.seen = true; ptr.vx = e.clientX; ptr.vy = e.clientY;
  lastInput = performance.now();
  const p = { x: e.clientX + scrollX, y: e.clientY + scrollY };
  if (e.pointerType === "touch" || e.pointerType === "pen" || coarsePointer) {
    try { if (navigator.vibrate) navigator.vibrate(30); } catch (err) {}
    spider.x = e.clientX; spider.y = e.clientY;           /* touch/pen: leave silk, no pounce */
    const j = nearestAnchor(p.x, p.y, K["snap-distance"] * 1.5);
    if (j >= 0) tie(j);
  } else if (K["jump-on-click"]) {
    spider.asleep = false;
    spider.pounce = { x0: spider.x, y0: spider.y, x: e.clientX, y: e.clientY, t: 0, dur: .26 };
  }
}, true);
addEventListener("pointerup", () => { ptr.down = false; }, true);
addEventListener("keydown", e => {
  if (!K["clear-on-delete"] || reducedMotion) return;
  if (e.key === "Backspace" || e.key === "Delete") {
    threads.length = 0; lace.length = 0; trail.length = 0; travel = 0; clearedAt = performance.now();
    state.cleared = "web cleared (Del)";
  }
}, true);
let rzT = 0;
addEventListener("resize", () => {
  clearTimeout(rzT);
  rzT = setTimeout(() => { fit(); placeOver(); scanAnchors(); }, 120);
});

/* =========================================================================== drawing */
function drawThreads() {
  const silk = silkRGBA(), life = Math.max(1, K["thread-life"]);
  for (const t of threads) {
    const fade = 1 - t.age / life;
    if (fade <= 0) continue;
    const pts = t.pts.map(p => ({ x: p.x - scrollX, y: p.y - scrollY }));
    const w = 4 * t.th * K["silk-thickness"];
    const p0 = pts[0], pn = pts[pts.length - 1];
    const span = Math.hypot(pn.x - p0.x, pn.y - p0.y);
    const rgba = (a) => "rgba(" + silk.r + "," + silk.g + "," + silk.b + "," + a.toFixed(3) + ")";
    const a2 = silk.a * fade;
    for (const [wm, am] of [[1.6, .28], [.7, .7], [.28, 1]]) {      /* stacked strokes: halo, body, core */
      cx.beginPath();
      cx.moveTo(pts[0].x, pts[0].y);
      if (pts.length === 2) cx.lineTo(pts[1].x, pts[1].y);
      else {
        for (let i = 1; i < pts.length - 1; i++)
          cx.quadraticCurveTo(pts[i].x, pts[i].y, (pts[i].x + pts[i + 1].x) / 2, (pts[i].y + pts[i + 1].y) / 2);
        cx.lineTo(pts[pts.length - 1].x, pts[pts.length - 1].y);
      }
      const a = silk.a * fade * am;
      if (span > 6) {                 /* soft at the free (spider) end, sticky at the anchor end */
        const grad = cx.createLinearGradient(p0.x, p0.y, pn.x, pn.y);
        grad.addColorStop(0, rgba(0));
        grad.addColorStop(.16, rgba(a));
        grad.addColorStop(1, rgba(a));
        cx.strokeStyle = grad;
      } else cx.strokeStyle = rgba(a);
      cx.lineWidth = Math.max(.35, w * wm);
      cx.stroke();
    }
    cx.beginPath();                                /* the sticky tie point */
    cx.arc(pn.x, pn.y, Math.max(.9, w * .16), 0, 7);
    cx.fillStyle = rgba(Math.min(1, a2 * 1.15));
    cx.fill();
  }
}
function drawSuspension() {                   /* the line the spider hangs from: tied above, never orphaned */
  const silk = silkRGBA(), S = K["spider-size"];
  const px = ptr.seen ? ptr.vx : spider.x, py = ptr.seen ? ptr.vy : spider.y;
  const j = K["hang-to-edge"] ? -1 : nearestAnchor(px + scrollX, -400 + scrollY, 1e9);
  let top;
  if (j >= 0) {                                   /* tie the hang-line to a marked element that is on screen */
    const r = anchorNow(anchors[j]);
    const rv = { x: r.x - scrollX, y: r.y - scrollY, w: r.w, h: r.h };
    if (rv.y + rv.h > -40 && rv.y < py - 40 && rv.x < innerWidth + 160 && rv.x + rv.w > -160) {
      let t = nearestBorder(r, { x: px + scrollX, y: -400 + scrollY });
      top = { x: t.x - scrollX, y: Math.max(-4, Math.min(py - 70 * S, t.y - scrollY)) };
    } else top = { x: px, y: -4 };
  } else top = { x: px, y: -4 };
  const back = { x: spider.x - Math.cos(spider.head) * 13 * S, y: spider.y - Math.sin(spider.head) * 13 * S };
  cx.beginPath();
  cx.moveTo(top.x, top.y);
  cx.quadraticCurveTo((top.x + back.x) / 2 + 10, (top.y + back.y) / 2, back.x, back.y);
  cx.strokeStyle = "rgba(" + silk.r + "," + silk.g + "," + silk.b + "," + (silk.a).toFixed(3) + ")";
  cx.lineWidth = Math.max(.5, 4 * .45 * K["silk-thickness"]);
  cx.stroke();
}
/* =========================================================================== lace: strands strung from ink to ink */
let lace = [], laceAcc = 0;
function scanInk() {                           /* edge points of the big letters and of the pictures, in page coords */
  ink = [];
  anchors.forEach((a, id) => {
    const r = anchorNow(a);
    if (a.mask) { const m = a.mask; for (let y = 1; y < m.rows - 1; y += 2) for (let x = 1; x < m.cols - 1; x += 2) { const at = (i, j) => m.grid[j * m.cols + i]; if (at(x, y) && !(at(x - 1, y) && at(x + 1, y) && at(x, y - 1) && at(x, y + 1))) ink.push({ x: r.x + m.ox + m.w / 2 + (x * m.cell - m.w / 2) * .7, y: r.y + m.oy + m.h / 2 + (y * m.cell - m.h / 2) * .7, g: "i" + id }); } return; }
    if (a.kind !== "text") return;
    const tw = document.createTreeWalker(a.el, NodeFilter.SHOW_TEXT); let nd, n = 0; const range = document.createRange();
    const c = document.createElement("canvas"), g = c.getContext("2d", { willReadFrequently: true });
    while ((nd = tw.nextNode())) { const st = getComputedStyle(nd.parentElement), fs = parseFloat(st.fontSize); if (fs < 90) continue;
      for (let i = 0; i < nd.nodeValue.length; i++) { const ch = nd.nodeValue[i]; if (!/\S/.test(ch)) continue; range.setStart(nd, i); range.setEnd(nd, i + 1); const b = range.getBoundingClientRect(); n++;
        c.width = Math.ceil(b.width) + 80; c.height = Math.ceil(b.height); g.font = `${st.fontWeight} ${fs}px ${st.fontFamily}`; g.textBaseline = "alphabetic";
        const m = g.measureText(ch), asc = m.fontBoundingBoxAscent, desc = m.fontBoundingBoxDescent; g.fillText(ch, 40, b.height * asc / (asc + desc));
        const d = g.getImageData(0, 0, c.width, c.height).data, on = (x, y) => d[(y * c.width + x) * 4 + 3] > 120;
        for (let y = 4; y < c.height - 4; y += 5) for (let x = 4; x < c.width - 4; x += 5) if (on(x, y) && !(on(x - 4, y) && on(x + 4, y) && on(x, y - 4) && on(x, y + 4))) ink.push({ x: b.left + scrollX + x - 40, y: b.top + scrollY + y, g: "t" + id + "_" + n });
      } }
  });
}
function weave(x, y) {                         /* one strand: an ink point near the pointer to one on another letter or picture */
  const near = ink.filter(p => Math.hypot(p.x - x, p.y - y) < 130); if (!near.length) return;
  const a = near[Math.random() * near.length | 0], far = ink.filter(p => { if (p.g === a.g) return false; const d = Math.hypot(p.x - a.x, p.y - a.y); return d > 46 && d < (p.g[0] === "i" || a.g[0] === "i" ? 420 : 300); }); if (!far.length) return;
  let b = null; for (let i = 0; i < 4; i++) { const q = far[Math.random() * far.length | 0]; if (!b || Math.abs(q.y - a.y) < Math.abs(b.y - a.y)) b = q; }
  if ((a.g[0] === "i" || b.g[0] === "i") && Math.random() > .22) return;      /* the pictures get the odd line, the word gets the web */
  const len = Math.hypot(b.x - a.x, b.y - a.y), barbs = [];
  for (let i = 0; i < len / 13; i++) barbs.push([Math.random(), (Math.random() - .5) * 9, (Math.random() - .5) * 9]);
  lace.push({ a, b, sag: len * K["lace-sag"] * (.5 + Math.random()), w: .7 + Math.random() * .9, born: 0, off: (Math.random() - .5) * 5, barbs, drops: Math.random() < .4 ? [[.25 + Math.random() * .5, 1.5 + Math.random() * 2.5]] : [] });
  if (lace.length > K["max-threads"]) lace.splice(0, lace.length - K["max-threads"]);
}
function drawLace(dt) {
  if (!K["lace"]) return;
  const c = silkRGBA(), col = (a) => "rgba(" + c.r + "," + c.g + "," + c.b + "," + a.toFixed(3) + ")", now = performance.now() / 1000;
  for (const l of lace) {
    l.born = Math.min(1, l.born + dt * 2.4); const e = 1 - (1 - l.born) ** 3, ax = l.a.x - scrollX, ay = l.a.y - scrollY, bx = ax + (l.b.x - l.a.x) * e, by = ay + (l.b.y - l.a.y) * e;
    const sag = l.sag * (1 + (1 - e) * 1.5) + Math.sin(now * 1.3 + l.a.x) * 1.5, mx = (ax + bx) / 2 + l.off, my = (ay + by) / 2 + sag * 2, q = (t) => [(1 - t) ** 2 * ax + 2 * (1 - t) * t * mx + t * t * bx, (1 - t) ** 2 * ay + 2 * (1 - t) * t * my + t * t * by];
    cx.lineCap = "round";
    for (const [w, al, o] of [[4.5, .13, 0], [l.w, c.a, 0], [.7, c.a * .8, l.off]]) { cx.beginPath(); cx.moveTo(ax, ay); cx.quadraticCurveTo(mx + o, my + o * 1.4, bx, by); cx.lineWidth = w * K["silk-thickness"]; cx.strokeStyle = col(al); cx.stroke(); }
    cx.beginPath(); for (const [t, x, y] of l.barbs) { const p = q(t); cx.moveTo(p[0] - x * .4, p[1] - y * .4); cx.lineTo(p[0] + x, p[1] + y); } cx.lineWidth = .6; cx.strokeStyle = col(c.a * .75); cx.stroke();
    for (const [t, r] of l.drops) { const p = q(t), g = cx.createRadialGradient(p[0] - r * .3, p[1] + r * .7, 0, p[0], p[1] + r, r * 1.3); g.addColorStop(0, "rgba(255,255,255,.95)"); g.addColorStop(.6, "rgba(190,200,255,.45)"); g.addColorStop(1, "rgba(255,255,255,.75)"); cx.fillStyle = g; cx.beginPath(); cx.ellipse(p[0], p[1] + r, r, r * 1.25, 0, 0, 7); cx.fill(); }
  }
}
function drawSpider(dt) {
  if (!spider.pounce && !spider.asleep) {
    let tx = ptr.seen ? ptr.vx : spider.x, ty = ptr.seen ? ptr.vy : spider.y;
    if (K["show-web"] && threads.length) {                /* it walks to its newest anchor, standing off */
      const p = threads[threads.length - 1].b;
      const pv = { x: p.x - scrollX, y: p.y - scrollY };
      const px = ptr.seen ? ptr.vx : pv.x, py = ptr.seen ? ptr.vy : pv.y;
      const dx2 = px - pv.x, dy2 = py - pv.y, d2 = Math.hypot(dx2, dy2) || 1;
      const stand = 52 * K["spider-size"] + 14;
      const on = pv.x > -60 && pv.x < innerWidth + 60 && pv.y > -60 && pv.y < innerHeight + 60;
      if (on) { tx = pv.x + dx2 / d2 * Math.min(stand, d2); ty = pv.y + dy2 / d2 * Math.min(stand, d2); }
    }
    const dx = tx - spider.x, dy = ty - spider.y, d = Math.hypot(dx, dy);
    if (d > 2) {
      const spd = reactive() ? K["spider-speed"] : 200;
      const step = Math.min(d, spd * dt);
      spider.x += dx / d * step; spider.y += dy / d * step;
      spider.head = Math.atan2(dy, dx);
      spider.stepPhase += step / 9;
    }
  }
  if (spider.pounce) {
    const p = spider.pounce; p.t += dt;
    const u = Math.min(1, p.t / p.dur), iu = 1 - u;
    const span = Math.hypot(p.x - p.x0, p.y - p.y0);
    const mx = (p.x0 + p.x) / 2, my = (p.y0 + p.y) / 2 - span * .18;
    spider.x = iu * iu * p.x0 + 2 * iu * u * mx + u * u * p.x;
    spider.y = iu * iu * p.y0 + 2 * iu * u * my + u * u * p.y;
    spider.head = Math.atan2(p.y - p.y0, p.x - p.x0);
    if (u >= 1) spider.pounce = null;
  }
  if (s3d && K["sprite"] === "3d") {                  /* the modelled spider: legs step with the distance walked */
    const moving = Math.min(1, Math.hypot(spider.x - (spider.px ?? spider.x), spider.y - (spider.py ?? spider.y)) / Math.max(1e-3, dt) / 260);
    s3dSpeed += (moving - s3dSpeed) * Math.min(1, dt * 8);
    spider.px = spider.x; spider.py = spider.y;
    const side = 112 * K["spider-size"];
    const c = s3d.render({ phase: spider.stepPhase / 4, speed: spider.pounce ? 0.2 : s3dSpeed, asleep: spider.asleep,
      crouch: spider.pounce ? 1 : 0 });
    tx2.save();
    tx2.translate(spider.x, spider.y + 6 * K["spider-size"]);      /* a soft shadow under the body */
    tx2.rotate(spider.head + Math.PI / 2);
    const sh = tx2.createRadialGradient(0, 4, 2, 0, 4, side * 0.3);
    sh.addColorStop(0, "rgba(0,0,20,.32)"); sh.addColorStop(1, "rgba(0,0,20,0)");
    tx2.fillStyle = sh; tx2.beginPath(); tx2.ellipse(0, 4, side * 0.22, side * 0.3, 0, 0, 7); tx2.fill();
    tx2.restore();
    tx2.save();
    tx2.translate(spider.x, spider.y);
    tx2.rotate(spider.head + Math.PI / 2);             /* the model faces up its canvas; heading 0 is +x */
    if (spider.caught > 0) tx2.scale(1 + spider.caught * .12, 1 + spider.caught * .12);
    tx2.drawImage(c, -side / 2, -side / 2, side, side);
    tx2.restore();
    if (spider.caught > 0) spider.caught = Math.max(0, spider.caught - dt * 2);
    return;
  }
  const spr = spider.asleep ? idle
    : (customSprite ? { c: customSprite, side: 96 * K["spider-size"] }
      : (Math.floor(spider.stepPhase) % 2 ? body2 : body1));
  tx2.save();
  tx2.translate(spider.x, spider.y);
  tx2.rotate(spider.head);
  if (spider.caught > 0) tx2.scale(1 + spider.caught * .12, 1 + spider.caught * .12);
  tx2.drawImage(spr.c, -spr.side / 2, -spr.side / 2, spr.side, spr.side);
  tx2.restore();
  if (spider.caught > 0) spider.caught = Math.max(0, spider.caught - dt * 2);
}
function drawZzz() {                          /* asleep: a small z-z over the head */
  const S = K["spider-size"], p = (performance.now() / 1100) % 1;
  cx.font = Math.round(12 * S) + "px 'JetBrains Mono', ui-monospace, monospace";
  cx.textBaseline = "middle";
  for (let i = 0; i < 3; i++) {
    const q = (p + i * .3) % 1;
    cx.fillStyle = "rgba(236,232,255," + (.75 * (1 - q)).toFixed(3) + ")";
    cx.fillText("z", spider.x + 12 * S + i * 9, spider.y - 10 * S - i * 8 - q * 6);
  }
}
function drawFly(dt) {
  if (flier.eaten > 0) { flier.eaten -= dt; return; }
  flier.t += dt;
  flier.x = innerWidth / 2 + Math.cos(flier.t * .9) * innerWidth * .3 + Math.sin(flier.t * 3.1) * 22;
  flier.y = innerHeight / 2 + Math.sin(flier.t * 1.3) * innerHeight * .28 + Math.cos(flier.t * 4.4) * 16;
  if (reactive() && !spider.asleep && Math.hypot(flier.x - spider.x, flier.y - spider.y) < 22 * K["spider-size"]) {
    flier.eaten = 3.2; spider.caught = 1;
  }
  cx.save(); cx.translate(flier.x, flier.y); cx.rotate(flier.t);
  cx.drawImage(fly.c, -fly.side / 2, -fly.side / 2, fly.side, fly.side);
  cx.restore();
}
function nudgeImages() {
  for (const a of anchors) {
    if (a.kind !== "img") continue;
    const r = anchorNow(a);
    const rx = r.x - scrollX, ry = r.y - scrollY;
    let busy = false;
    for (const t of threads) if (Math.hypot(t.b.x - r.x, t.b.y - r.y) < 240) busy = true;
    const near = Math.hypot(spider.x - (rx + r.w / 2), spider.y - (ry + r.h / 2)) < 150;
    if (busy && near) {
      const dx = rx + r.w / 2 - spider.x, dy = ry + r.h / 2 - spider.y, d = Math.hypot(dx, dy) || 1;
      a.el.style.transform = "translate(" + (dx / d * 12).toFixed(1) + "px," + (dy / d * 12).toFixed(1) + "px)";
    } else a.el.style.transform = "";
  }
}
function drawCleared() {
  const u = (performance.now() - clearedAt) / 700;
  if (u > 1) return;
  cx.beginPath(); cx.arc(spider.x, spider.y, 24 + u * 110, 0, 7);
  cx.strokeStyle = "rgba(255,90,90," + (.55 * (1 - u)).toFixed(3) + ")";
  cx.lineWidth = 1.4; cx.stroke();
}

let prevT = performance.now();
function frame() {
  const now = performance.now(), dt = Math.min(.05, (now - prevT) / 1000);
  prevT = now;
  cx.clearRect(0, 0, innerWidth, innerHeight); tx2.clearRect(0, 0, innerWidth, innerHeight);
  spider.asleep = (now - lastInput) / 1000 > K["sleep-after"];
  if (K["show-web"] && threads.length) {          /* the newest line is still wet: it follows the spider */
    const t = threads[threads.length - 1];
    t.a = { x: spider.x + scrollX, y: spider.y + scrollY };
    t.pts[0] = t.a;
  }
  if (K["nudge-images"]) nudgeImages();
  drawThreads(); drawLace(dt);
  for (const t of threads) t.age++;
  threads = threads.filter(t => t.age < K["thread-life"]);
  if (threads.length > K["max-threads"]) threads.splice(0, threads.length - K["max-threads"]);
  drawSuspension();
  drawSpider(dt);
  if (K["catch-fly"]) drawFly(dt);
  if (spider.asleep) drawZzz();
  drawCleared();
  requestAnimationFrame(frame);
}

/* =========================================================================== 
  /* ==================================================================== boot: the module owns its own canvas and rAF */
  let running = true, rafId = 0;
  function requestAnimationFrame(fn) {                    // shadowed so destroy() can stop the loop
    if (!running) return 0;
    rafId = window.requestAnimationFrame(fn);
    return rafId;
  }
  fit();
  await Promise.all([...stage.querySelectorAll("img")].map(im => im.decode().catch(() => null)));
  scanAnchors(); buildSprites(); applySpriteSpec();
  if (K["sprite"] === "3d") s3d = await createSpider3D({ size: 112 * K["spider-size"], dpr: DPR }).catch(() => null);
  spider.x = innerWidth / 2; spider.y = innerHeight * 0.6; if (K["lace"]) { spider.y = innerHeight * 0.5; spider.head = Math.PI / 2; }
  let bookie = 0;
  if (reducedMotion) {                                  // fallback in the YAML: no silk, no walking
    stage.classList.add("spider-silk-weaver-reduced");
    cx.clearRect(0, 0, canvas.width, canvas.height);
  } else {
    readyAt = performance.now();
    state.armed = true;
    requestAnimationFrame(frame);
    for (let i = 0; i < 3; i++) setTimeout(() => settleTie(), 160 + i * 230);
    bookie = setInterval(() => {                    // live readouts a page can show in its legend
      state.threads = threads.length;
      state.asleep = !!spider.asleep;
      state.travel = trail.length;
    }, 250);
  }
  return {
    update(next) {                                          // live, no remount
      for (const pair of Object.entries(next)) { K[pair[0]] = pair[1]; onKnob(pair[0]); }
    },
    destroy() {
      running = false; cancelAnimationFrame(rafId); clearTimeout(rzT); clearInterval(bookie);
      cleanup.forEach(f => f());
      canvas.remove(); topCanvas.remove();
      if (s3d) { s3d.dispose(); s3d = null; }
    },
    state, values: K,
  };
}
