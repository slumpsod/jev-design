// library/features/css-3d-face-packshot/feature.js
// A product carton standing in the page, built from DOM: six absolutely placed panels in one preserve-3d box (front
// and back at half the depth, flanks hinged a quarter turn, lid and creased base). The wrap-art is either your own
// images or panels we draw here as inline SVG - loud risograph blocks, an eye, stars, stripes, halftone - whose fills
// read --accent-1..4, so a scheme swap repaints the carton too. Optional frost: a backdrop blur over each panel's art.
// Pair with pointer-steered-css-3d-rig to turn it. No library; code ours (studied: fr-juicylads).

export const defaults = {
  width: 232, height: 745, depth: 212, radius: 6, faces: [], // image urls; empty = drawn riso panels
  "art-seed": 3, "frost-blur": 0, "face-border": "1px solid #222222", "panel-ink": "#222222", "base-colour": "#ffffff",
  "static-pose-x": 16, "static-pose-y": -7, "base-plate": true, lid: true, "glyph-rendering": "smooth", // smooth | pixelated
  "ground-shadow": false, "scale-on-phone": 0.62,
};
const A = (i, d) => `var(--accent-${i},${d})`, C = [A(1, "#fb1825"), A(2, "#fbf002"), A(3, "#053a96"), A(4, "#6f8f1c")];
function rnd(a) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export function risoPanel(seed, w = 300, h = 900) {
  const r = rnd(seed), s = [], pick = () => C[Math.floor(r() * 4)], f = (c) => `style="fill:${c}"`;
  const bg = C[seed % 4]; s.push(`<rect width="${w}" height="${h}" ${f(bg)}/>`);
  // a big off-register block and a stripe band
  s.push(`<rect x="${-20 + r() * 60}" y="${h * (.1 + r() * .2)}" width="${w * .9}" height="${h * .34}" rx="${r() * 60}" ${f(pick())} transform="rotate(${-12 + r() * 24} ${w / 2} ${h / 2})"/>`);
  const sy = h * (.55 + r() * .2), sc = pick(); for (let i = 0; i < 7; i++) s.push(`<rect x="0" y="${sy + i * 18}" width="${w}" height="9" ${f(sc)} opacity=".95"/>`);
  // an eye: three discs, slightly off-centre
  const ex = w * (.3 + r() * .4), ey = h * (.22 + r() * .2), er = w * (.18 + r() * .1);
  s.push(`<circle cx="${ex}" cy="${ey}" r="${er}" style="fill:#fff"/><circle cx="${ex + er * .15}" cy="${ey}" r="${er * .62}" ${f(C[2])}/><circle cx="${ex + er * .25}" cy="${ey - er * .05}" r="${er * .3}" style="fill:#0c0c0c"/><circle cx="${ex + er * .35}" cy="${ey - er * .2}" r="${er * .1}" style="fill:#fff"/>`);
  // stars and squiggles
  for (let i = 0; i < 6; i++) { const x = r() * w, y = r() * h, R = 8 + r() * 16, pts = Array.from({ length: 8 }, (_, j) => { const a = j * Math.PI / 4, q = j % 2 ? R * .4 : R; return `${(x + Math.cos(a) * q).toFixed(1)},${(y + Math.sin(a) * q).toFixed(1)}`; }).join(" "); s.push(`<polygon points="${pts}" ${f(pick())}/>`); }
  for (let i = 0; i < 4; i++) { const x = r() * w, y = r() * h; s.push(`<path d="M${x} ${y}c12 -18 24 18 36 0s24 18 36 0" fill="none" style="stroke:${pick()}" stroke-width="6" stroke-linecap="round"/>`); }
  // halftone patch
  const hx = r() * w * .5, hy = h * (.78 + r() * .1), hc = pick(); for (let i = 0; i < 8; i++) for (let j = 0; j < 6; j++) s.push(`<circle cx="${hx + i * 14}" cy="${hy + j * 14}" r="${2 + (i + j) / 3}" ${f(hc)}/>`);
  // a checker strip
  const cy = h * (.04 + r() * .05); for (let i = 0; i < w / 16; i++) s.push(`<rect x="${i * 16}" y="${cy + (i % 2) * 8}" width="8" height="8" style="fill:#0c0c0c"/>`);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${s.join("")}</svg>`;
}
const BASE = (w, d, ink) => `<svg viewBox="0 0 ${w} ${d}" preserveAspectRatio="none" aria-hidden="true"><path d="M0 0L${w / 2} ${d * .55}L${w} 0M0 ${d}L${w / 2} ${d * .55}L${w} ${d}" fill="none" stroke="${ink}" stroke-width="1.2" vector-effect="non-scaling-stroke"/></svg>`;

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs }, css = document.createElement("style"), id = "pk" + Math.random().toString(36).slice(2, 6);
  document.head.append(css);
  const box = document.createElement("div"); box.className = `${id} pk`; root.append(box);
  function build() {
    const W = k.width, H = k.height, D = k.depth, art = (i) => (k.faces.length ? `<img src="${k.faces[i % k.faces.length]}" alt="" draggable="false">` : risoPanel(k["art-seed"] * 10 + i, i % 2 ? Math.round(300 * D / W) : 300, 900));
    const face = (cls, w, h, t, inner) => `<div class="pk-f ${cls}" style="width:${w}px;height:${h}px;left:${(W - w) / 2}px;top:${(H - h) / 2}px;transform:${t}">${inner}</div>`;
    box.innerHTML = face("pk-front", W, H, `translateZ(${D / 2}px)`, art(0)) + face("pk-right", D, H, `rotateY(90deg) translateZ(${W / 2}px)`, art(1)) + face("pk-back", W, H, `rotateY(180deg) translateZ(${D / 2}px)`, art(2)) + face("pk-left", D, H, `rotateY(-90deg) translateZ(${W / 2}px)`, art(3))
      + (k.lid ? face("pk-top", W, D, `rotateX(90deg) translateZ(${H / 2}px)`, `<div class="pk-lid"></div>`) : "") + (k["base-plate"] ? face("pk-base", W, D, `rotateX(-90deg) translateZ(${H / 2}px)`, BASE(W, D, k["panel-ink"])) : "");
  }
  function style() {
    css.textContent = `.${id}{position:relative;width:${k.width}px;height:${k.height}px;transform-style:preserve-3d;transform:rotateX(${k["static-pose-x"]}deg) rotateY(${k["static-pose-y"]}deg)}
.${id} .pk-f{position:absolute;overflow:hidden;box-sizing:border-box;border:${k["face-border"]};border-radius:${k.radius}px;backface-visibility:hidden;background:${k["base-colour"]}}
.${id} .pk-f>svg,.${id} .pk-f>img{display:block;width:100%;height:100%;object-fit:cover;image-rendering:${k["glyph-rendering"] === "pixelated" ? "pixelated" : "auto"}}
${k["frost-blur"] ? `.${id} .pk-f::after{content:"";position:absolute;inset:0;backdrop-filter:blur(${k["frost-blur"]}px)}` : ""}
.${id} .pk-lid{position:absolute;inset:0;background:linear-gradient(90deg,${C[0]} 0 50%,${C[1]} 50%);box-shadow:inset 0 0 0 10px ${k["base-colour"]}}
.${id} .pk-base{background:${k["base-colour"]}}.${id} .pk-base svg{width:100%;height:100%}
${k["ground-shadow"] ? `.${id}::after{content:"";position:absolute;left:-20%;right:-20%;bottom:-${k.depth / 2}px;height:40px;border-radius:50%;background:radial-gradient(closest-side,rgba(0,0,0,.45),transparent);transform:rotateX(90deg)}` : ""}
@media (max-width:809px){.${id}{scale:${k["scale-on-phone"]}}}`;
  }
  build(); style();
  return { ok: true, el: box, update(n) { Object.assign(k, n); build(); style(); }, destroy() { box.remove(); css.remove(); } };
}
