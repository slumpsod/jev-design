// Jev Design print core: business cards, flyers, posters and banners written as one HTML page, sized in mm with bleed,
// and turned into print-ready PDFs by tools/render_print.py. A design is a page of sides (<section class="side">):
//   <section class="side" data-side="front">
//     <div class="full">art to the bleed edge</div>
//     <div class="safe">text and logos, inside the safe area</div>
//   </section>
// Its script sets up the format and fills the words from one CONFIG object, so the person (or Jev) edits the words in
// one place, and anyone can open design.html in an editor and change it by hand:
//   import { design } from "/print/core/print.js";
//   const CONFIG = { format: "card-eu", scheme: "paper-ink", fonts: "editorial", name: "Ada Holt", ... };
//   await design(CONFIG);                     // always last
// Text elements name their field: <b data-k="name"></b> is filled with CONFIG.name (and removed when it is empty).
// data-href="web" sets a link from a field; <img data-src="logo"> a picture; <div data-qr="web"> draws a QR code.
// class="art" marks text that is decoration (a huge letter cropped by the edge): the print check leaves it alone.
// class="spot" marks foil or spot UV: render_print.py also draws those parts black on their own in spot.pdf.
// Sizes: write them in mm times --k (calc(var(--k) * 3mm)), so a design made for one format scales to its others.
// Opened in a browser it shows the sides with their bleed (pink), trim (pink line) and safe area (blue dashes).
import { fonts as kitFonts } from "../../demo-kit/kit.js";

// w, h: the trim (mm). bleed: extra art past the trim, cut off. safe: margin inside the trim for text. base: the
// format a design's mm sizes were drawn at (cards at 55 mm tall; others scale from their own height).
export const FORMATS = {
  "card-eu":     { label: "Business card, EU (85 × 55 mm)", w: 85, h: 55, bleed: 3, safe: 4, kind: "card" },
  "card-us":     { label: "Business card, US (3.5 × 2 in)", w: 88.9, h: 50.8, bleed: 3.175, safe: 3.5, kind: "card" },
  "card-square": { label: "Square card (65 × 65 mm)", w: 65, h: 65, bleed: 3, safe: 4.5, kind: "card" },
  "postcard-a6": { label: "Postcard A6 (148 × 105 mm)", w: 148, h: 105, bleed: 3, safe: 6, kind: "postcard" },
  "flyer-a5":    { label: "Flyer A5 (148 × 210 mm)", w: 148, h: 210, bleed: 3, safe: 8, kind: "flyer" },
  "flyer-dl":    { label: "Flyer DL (99 × 210 mm)", w: 99, h: 210, bleed: 3, safe: 6, kind: "flyer" },
  "poster-a3":   { label: "Poster A3 (297 × 420 mm)", w: 297, h: 420, bleed: 3, safe: 12, kind: "flyer" },
  "rollup":      { label: "Roll-up banner (850 × 2000 mm)", w: 850, h: 2000, bleed: 5, safe: 40, kind: "rollup" },
  "banner-3x1":  { label: "Banner (3000 × 1000 mm)", w: 3000, h: 1000, bleed: 20, safe: 60, kind: "banner" },
};
// how each kind's mm sizes scale: a design is drawn at the base format of its kind, --k = this height / that height
const BASE = { card: 55, postcard: 105, flyer: 210, rollup: 2000, banner: 1000 };

let _schemes;
async function scheme(id) {
  _schemes ??= await (await fetch(new URL("../../schemes.json", import.meta.url))).json();
  return _schemes.find(x => x.id === id);
}

const css = new URL("./print.css", import.meta.url).href;
if (!document.querySelector(`link[href="${css}"]`)) {
  const l = document.createElement("link"); l.rel = "stylesheet"; l.href = css; document.head.appendChild(l);
}

export async function design(config = {}) {
  const q = new URLSearchParams(location.search), mode = q.has("render") ? "render" : "preview";
  const f = FORMATS[config.format] || FORMATS["card-eu"], root = document.documentElement.style;
  // cards never scale down (a US card is a little shorter than an EU one, but its text must stay over 6 pt)
  const k = (config.scale || 1) * (f.kind === "card" ? Math.max(1, f.h / BASE.card) : f.h / (BASE[f.kind] || f.h));
  root.setProperty("--trim-w", f.w + "mm"); root.setProperty("--trim-h", f.h + "mm");
  root.setProperty("--bleed", f.bleed + "mm"); root.setProperty("--safe", f.safe + "mm");
  root.setProperty("--slug", "12mm"); root.setProperty("--k", String(+k.toFixed(4)));
  document.body.dataset.format = config.format || "card-eu";
  document.body.dataset.kind = f.kind;
  if (f.w < f.h) document.body.dataset.portrait = "";
  if (config.scheme) {
    const s = await scheme(config.scheme);
    if (s) for (const [n, v] of Object.entries(s.roles)) root.setProperty("--" + n, v);
    if (s && !config.fonts) config.fonts = s.fonts;
  }
  for (const [n, v] of Object.entries(config.colours || {})) root.setProperty("--" + n, v);
  kitFonts(config.fonts || "studio");
  fill(config);
  await qrCodes(config);
  await Promise.all([...document.images].map(i => i.decode?.().catch(() => {})));
  await document.fonts.ready;
  await Promise.all([...document.fonts].map(ff => ff.status === "unloaded" ? ff.load().catch(() => {}) : null));
  const sides = [...document.querySelectorAll(".side")];
  if (mode === "render") {
    document.body.classList.add("render");
    if (q.has("marks")) marks(sides, f);
    if (q.has("spot")) document.body.classList.add("spot");
  } else preview(sides, f);
  window.__print = { format: config.format || "card-eu", ...f, sides: sides.map(s => s.dataset.side || ""), spot: !!document.querySelector(".side .spot"),
                     ready: true };
}

// the words, links, pictures from CONFIG; an empty field removes its element (and its row, data-row)
function fill(c) {
  for (const el of document.querySelectorAll("[data-k]")) {
    const v = c[el.dataset.k];
    if (v == null || v === "") { (el.closest("[data-row]") || el).remove(); continue; }
    el.textContent = String(v);
  }
  for (const el of document.querySelectorAll("[data-href]")) {
    const v = c[el.dataset.href];
    if (v) el.setAttribute("href", /^(https?:|mailto:|tel:)/.test(v) ? v : el.dataset.href === "email" ? "mailto:" + v
      : el.dataset.href === "phone" ? "tel:" + v.replace(/[^\d+]/g, "") : "https://" + v);
  }
  for (const el of document.querySelectorAll("img[data-src]")) {
    const v = c[el.dataset.src];
    if (v) el.src = v; else (el.closest("[data-row]") || el).remove();
  }
  for (const el of document.querySelectorAll("[data-initials]")) {
    const v = String(c[el.dataset.initials] || "").trim();
    el.textContent = v.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join("").toUpperCase() || "J";
  }
}

// QR codes: data-qr="web" (a link) or data-qr="vcard" (the contact details, so a phone saves the person in one scan)
async function qrCodes(c) {
  const els = [...document.querySelectorAll("[data-qr]")];
  if (!els.length) return;
  if (!window.qrcode) await new Promise(ok => {
    const s = document.createElement("script");
    s.src = "https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.js";       // MIT, Kazuhiko Arase
    s.onload = ok; s.onerror = ok;
    document.head.appendChild(s);
  });
  if (!window.qrcode) {               // offline: a marked box instead, and an error the print check reports
    console.error("print: could not load the QR code library (offline?): the QR codes are placeholders");
    for (const el of els) el.innerHTML = `<svg viewBox="0 0 10 10" style="width:100%;height:100%"><rect x=".5" y=".5" width="9" height="9" fill="none" stroke="currentColor" stroke-width=".4"/><text x="5" y="6" font-size="2.6" text-anchor="middle" fill="currentColor">QR</text></svg>`;
    return;
  }
  for (const el of els) {
    let text = "";
    if (el.dataset.qr === "vcard") {
      const n = String(c.name || "").trim().split(/\s+/);
      text = ["BEGIN:VCARD", "VERSION:3.0", `N:${n.slice(-1)[0] || ""};${n.slice(0, -1).join(" ")}`, `FN:${c.name || ""}`,
              c.company && `ORG:${c.company}`, c.title && `TITLE:${c.title}`, c.phone && `TEL;TYPE=WORK,VOICE:${c.phone}`,
              c.email && `EMAIL:${c.email}`, c.web && `URL:${/^https?:/.test(c.web) ? c.web : "https://" + c.web}`,
              c.address && `ADR;TYPE=WORK:;;${String(c.address).replace(/\n/g, ", ")};;;;`, "END:VCARD"].filter(Boolean).join("\n");
    } else {
      const v = c[el.dataset.qr] || "";
      text = el.dataset.qr === "web" && v && !/^https?:/.test(v) ? "https://" + v : v;
    }
    if (!text) { (el.closest("[data-row]") || el).remove(); continue; }
    const qr = window.qrcode(0, "M");
    qr.addData(unescape(encodeURIComponent(text)));
    qr.make();
    const n = qr.getModuleCount(), quiet = 0;
    let d = "";
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (qr.isDark(y, x)) d += `M${x + quiet} ${y + quiet}h1v1h-1z`;
    el.innerHTML = `<svg viewBox="0 0 ${n} ${n}" shape-rendering="crispEdges" style="width:100%;height:100%"><path d="${d}" fill="currentColor"/></svg>`;
  }
}

// crop marks: each side on a larger sheet, a short line at each corner of the trim, set off past the bleed
function marks(sides, f) {
  document.body.classList.add("marks");
  const slug = 12, W = f.w + 2 * f.bleed + 2 * slug, H = f.h + 2 * f.bleed + 2 * slug, x0 = slug + f.bleed, y0 = slug + f.bleed;
  const x1 = x0 + f.w, y1 = y0 + f.h, off = f.bleed + 1, len = 6;
  const L = (a, b, c, d) => `<line x1="${a}" y1="${b}" x2="${c}" y2="${d}"/>`;
  const lines = [
    L(x0, y0 - off, x0, y0 - off - len), L(x0 - off, y0, x0 - off - len, y0), L(x1, y0 - off, x1, y0 - off - len), L(x1 + off, y0, x1 + off + len, y0),
    L(x0, y1 + off, x0, y1 + off + len), L(x0 - off, y1, x0 - off - len, y1), L(x1, y1 + off, x1, y1 + off + len), L(x1 + off, y1, x1 + off + len, y1)].join("");
  sides.forEach((s, i) => {
    const sheet = document.createElement("div");
    sheet.className = "sheet";
    s.replaceWith(sheet);
    sheet.innerHTML = `<svg class="marks" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none"><g stroke="#000" stroke-width=".25">${lines}</g></svg>
      <div class="label">${f.label} · ${s.dataset.side || "side " + (i + 1)} · trim ${f.w} × ${f.h} mm · bleed ${f.bleed} mm</div>`;
    sheet.prepend(s);
  });
}

// the browser view: each side scaled to fit, with its guides and a bar to turn them off or see the trimmed result
function preview(sides, f) {
  document.body.classList.add("preview");
  const bar = document.createElement("div");
  bar.className = "bar";
  bar.innerHTML = `<b style="color:#eee">${f.label}</b>
    <label><input type="checkbox" id="g" checked> guides: <i style="color:#ff2878"></i> trim, pink = bleed (cut off), <i style="color:#00aaff;border-top-style:dashed"></i> safe area</label>
    <label><input type="checkbox" id="t"> as cut</label>`;
  const wrap = document.createElement("div");
  wrap.className = "sides";
  document.body.prepend(bar, wrap);
  const holders = sides.map((s, i) => {
    const h = document.createElement("div"), sc = document.createElement("div");
    h.className = "holder"; sc.className = "scaler";
    h.append(sc); wrap.append(h);
    sc.append(s);
    s.insertAdjacentHTML("beforeend", `<div class="guides"><div class="bleed"></div><div class="trimline"></div><div class="safeline"></div></div>`);
    h.insertAdjacentHTML("beforeend", `<span class="cap">${(s.dataset.side || "side " + (i + 1)).toUpperCase()}</span>`);
    return [h, sc, s];
  });
  const fit = () => {
    const many = sides.length > 1 && innerWidth > 700 && f.w >= f.h;
    for (const [h, sc, s] of holders) {
      const w = s.offsetWidth, hh = s.offsetHeight;
      // a narrow screen (a phone, the canvas's short stage): the sides one under the other at full width, scrolling
      const k = innerWidth < 700 ? Math.min((innerWidth - 30) / w, 4) : Math.min((innerWidth - 60) / (many ? 2 : 1) / w, (innerHeight - 110) / hh, 4);
      sc.style.transform = `scale(${k})`;
      h.style.width = w * k + "px"; sc.parentElement.style.height = hh * k + 20 + "px";
    }
  };
  fit(); addEventListener("resize", fit);
  bar.querySelector("#g").onchange = e => document.body.classList.toggle("no-guides", !e.target.checked);
  bar.querySelector("#t").onchange = e => document.body.classList.toggle("trimmed", e.target.checked);
}

// ---------------------------------------------------------------- patterns (SVG, drawn the same every time)
const R = seed => { let a = seed >>> 0 || 1; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };

// A guilloche rosette (the engraved line pattern on banknotes and certificates): `loops` closed curves, each a
// circle wobbled by two waves, turned a little from the last. Size in the viewBox's units (default 100 × 100).
export function guilloche({ loops = 36, r = 38, waveA = 7, freqA = 9, waveB = 4, freqB = 23, turn = 2.4, cx = 50, cy = 50, steps = 720 } = {}) {
  let out = "";
  for (let i = 0; i < loops; i++) {
    const ph = i * turn * Math.PI / 180;
    let d = "";
    for (let s = 0; s <= steps; s++) {
      const t = s / steps * Math.PI * 2;
      const rr = r + waveA * Math.sin(freqA * t + ph * 3) + waveB * Math.cos(freqB * t - ph * 2);
      d += `${s ? "L" : "M"}${(cx + rr * Math.cos(t + ph)).toFixed(2)} ${(cy + rr * Math.sin(t + ph)).toFixed(2)}`;
    }
    out += `<path d="${d}Z"/>`;
  }
  return out;
}

// Contour lines like a topographic map: `n` nested closed curves around one or two peaks.
export function contours({ n = 18, w = 100, h = 60, seed = 3, step = 3.2 } = {}) {
  const rnd = R(seed), peaks = [[w * (0.25 + rnd() * 0.5), h * (0.3 + rnd() * 0.4)]];
  const ph = [rnd() * 6, rnd() * 6, rnd() * 6];
  let out = "";
  for (let i = 1; i <= n; i++) {
    const r0 = i * step;
    let d = "";
    for (let s = 0; s <= 240; s++) {
      const t = s / 240 * Math.PI * 2;
      const wob = 1 + 0.16 * Math.sin(3 * t + ph[0] + i * 0.08) + 0.09 * Math.sin(5 * t + ph[1] - i * 0.05) + 0.05 * Math.sin(9 * t + ph[2]);
      d += `${s ? "L" : "M"}${(peaks[0][0] + r0 * wob * 1.25 * Math.cos(t)).toFixed(2)} ${(peaks[0][1] + r0 * wob * Math.sin(t)).toFixed(2)}`;
    }
    out += `<path d="${d}Z"/>`;
  }
  return out;
}

// A halftone: dots on a grid whose size follows a gradient (0 at `from`, full at `to`, in 0..1 across the width).
export function halftone({ w = 100, h = 60, cell = 2.2, angle = 45, from = 0.25, to = 1, max = 0.62 } = {}) {
  let out = "";
  const a = angle * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a), big = Math.hypot(w, h);
  for (let u = -big; u < big; u += cell) for (let v = -big; v < big; v += cell) {
    const x = w / 2 + u * ca - v * sa, y = h / 2 + u * sa + v * ca;
    if (x < -cell || y < -cell || x > w + cell || y > h + cell) continue;
    const g = Math.max(0, Math.min(1, (x / w - from) / Math.max(0.01, to - from)));
    const r = cell * max * Math.sqrt(g);
    if (r > 0.08) out += `<circle cx="${x.toFixed(2)}" cy="${y.toFixed(2)}" r="${r.toFixed(2)}"/>`;
  }
  return out;
}

// Microtext along a rectangle's edge (a security border): `text` repeated round it at `size` (viewBox units).
export function microBorder({ text = "JEV DESIGN", w = 100, h = 60, inset = 3, size = 1.1, id = "microline" } = {}) {   // id must not clash with an element on the page
  const x0 = inset, y0 = inset, x1 = w - inset, y1 = h - inset;
  const per = 2 * (x1 - x0 + y1 - y0), one = (text + "  ·  ");
  const reps = Math.ceil(per / (one.length * size * 0.55)) + 1;
  return `<defs><path id="${id}" d="M${x0} ${y0}H${x1}V${y1}H${x0}Z"/></defs>
    <text font-size="${size}" letter-spacing=".04" font-family="var(--font-body, sans-serif)"><textPath href="#${id}">${one.repeat(reps)}</textPath></text>`;
}
