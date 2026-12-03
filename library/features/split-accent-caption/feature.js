// library/features/split-accent-caption/feature.js
//
// One short sentence broken in two and pushed to the edges of a picture: the first half starts at the left margin, the
// second ends at the right, both on one baseline, in one loud colour. The halves can arrive from anywhere, slide apart
// or together as the band is scrolled through, and the picture under them is measured so the words always read.
// No library. The voice is described in library/sources/sites/heatbureau.yaml (study only).
import { reducedMotion } from "../../demo-kit/kit.js";

export const defaults = {
  "line-a": "first half", "line-b": "second half",
  size: 6.4,                         // vw, between min and max
  "size-min": 30, "size-max": 140,   // px
  colour: "var(--accent, #f54304)",
  case: "as-set",                    // as-set | lowercase | uppercase
  tracking: -0.035, weight: 600, leading: 0.92,
  "split": "edges",                  // edges | diagonal (first high, second low) | centre (the halves meet in the middle) | stacked
  "middle-gap": 4,                   // vw that always stay clear between the halves
  "vertical": 50,                    // percent down the band
  "edge-inset": 2.4,                 // vw
  "contrast-strategy": "measure",    // measure (shades only as much as the photo needs) | scrim | plate | blend-difference | none
  "contrast-floor": 3,               // ratio measure aims for
  "scrim": 0.35,                     // strength of scrim
  "photo": null,                     // selector of the picture inside the band; null finds the first img or background
  "photo-tone": "natural",           // natural | greyscale | duotone
  "duotone": "#1a1030",
  arrival: "rise",                   // rise | letters | wipe | slide-in | none
  "arrival-at": 0.35, "arrival-duration": 0.9, "half-delay": 0.14,
  "replay": true,                    // arrives again every time the band comes back
  "travel": 0,                       // vw each half stands off from its place while the band is away from the middle; + outward, - inward
  "phone": "stack",                  // stack | shrink
  "marker": "", "marker-icon": "none",  // a small label between the halves; icon none | dot | folder | arrow
  "marker-colour": "var(--accent-alt, #6ed4fb)", "marker-size": 30, // px
};

const ICON = { dot: '<circle cx="12" cy="12" r="7"/>', folder: '<path opacity=".72" d="M1.5 5.2Q1.5 4 2.7 4h5.6l1.9 1.8h11.1q1.2 0 1.2 1.2v9h-21z"/><path d="M1.5 8.2Q1.5 7 2.7 7h18.6q1.2 0 1.2 1.2v10.6q0 1.2-1.2 1.2H2.7q-1.2 0-1.2-1.2z"/><path fill="#fff" opacity=".35" d="M2.2 7h19.6q.5.2.6.7H1.6q.1-.5.6-.7z"/>', arrow: '<path d="M11 3h2v13l5-5 1.4 1.4L12 20l-7.4-7.6L6 11l5 5z"/>' };
const lin = v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4, lum = (r, g, b) => .2126 * lin(r / 255) + .7152 * lin(g / 255) + .0722 * lin(b / 255);

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs }, host = root && root.nodeType === 1 ? root : document.body;
  if (getComputedStyle(host).position === "static") host.style.position = "relative"; host.classList.add("cap-host");
  const shade = document.createElement("i"); shade.className = "cap-shade"; shade.setAttribute("aria-hidden", "true"); const box = document.createElement("div"); box.className = "cap-layer"; const p = document.createElement("p"); p.className = "cap-text"; box.append(p); host.append(shade, box);
  let raf = 0, seen = false, shown = false, dead = false, text = "", marker = null;
  function build() {
    const key = [k["line-a"], k["line-b"], k.arrival].join("|"); if (key !== text) { text = key; p.setAttribute("aria-label", `${k["line-a"]} ${k["line-b"]}`); p.replaceChildren(...["a", "b"].map(n => { const half = document.createElement("span"); half.className = `cap-half cap-${n}`; half.setAttribute("aria-hidden", "true"); const inner = document.createElement("span"); inner.className = "cap-in"; if (k.arrival === "letters") { let i = 0; k[`line-${n}`].split(" ").forEach((w, wi) => { if (wi) inner.append(" "); const ws = document.createElement("span"); ws.className = "cap-word"; [...w].forEach(c => { const s = document.createElement("span"); s.textContent = c; s.style.setProperty("--i", i++); ws.append(s); }); inner.append(ws); }); } else inner.textContent = k[`line-${n}`]; half.append(inner); return half; })); }
    marker?.remove(); marker = null; if (k.marker || ICON[k["marker-icon"]]) { marker = document.createElement("span"); marker.className = "cap-marker"; marker.innerHTML = ICON[k["marker-icon"]] ? `<svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">${ICON[k["marker-icon"]]}</svg>` : ""; if (k.marker) marker.append(Object.assign(document.createElement("span"), { textContent: k.marker })); box.append(marker); }
    Object.assign(box.dataset, { split: k.split, arrival: k.arrival, phone: k.phone, contrast: k["contrast-strategy"] }); const s = (n, v) => host.style.setProperty(n, v);
    s("--cap-size", `clamp(${k["size-min"]}px, ${k.size}vw, ${k["size-max"]}px)`); s("--cap-colour", k.colour); s("--cap-case", k.case === "as-set" ? "none" : k.case); s("--cap-track", k.tracking + "em"); s("--cap-weight", k.weight); s("--cap-lead", k.leading); s("--cap-gap", k["middle-gap"] + "vw"); s("--cap-y", k.vertical + "%"); s("--cap-inset", `max(16px, ${k["edge-inset"]}vw)`); s("--cap-ms", k["arrival-duration"] + "s"); s("--cap-half", k["half-delay"] + "s"); s("--cap-marker", k["marker-colour"]); s("--cap-marker-size", k["marker-size"] + "px"); s("--cap-duo", k.duotone);
    host.dataset.capTone = k["photo-tone"]; fitType(); measure();
  }
  function fitType() { if (dead) return; p.style.fontSize = ""; if (k.split === "stacked" || k.split === "diagonal" || (innerWidth < 720 && k.phone === "stack")) { const w = Math.max(...[...p.children].map(h => h.scrollWidth)), room = box.clientWidth - parseFloat(getComputedStyle(box).paddingLeft) * 2; if (w > room) p.style.fontSize = parseFloat(getComputedStyle(p).fontSize) * room / w * .99 + "px"; return; }
    const w = [...p.children].reduce((a, h) => a + h.firstChild.getBoundingClientRect().width, 0), room = box.clientWidth - parseFloat(getComputedStyle(box).paddingLeft) * 2 - innerWidth * k["middle-gap"] / 100; if (w > room && room > 0) p.style.fontSize = parseFloat(getComputedStyle(p).fontSize) * room / w + "px"; }
  // the picture is sampled behind each half; the shade is only as dark (or pale) as the worst spot asks for
  let token = 0; async function measure() {
    const t = ++token; shade.style.background = ""; const mode = k["contrast-strategy"]; if (mode === "scrim") { shade.style.background = `linear-gradient(transparent, rgba(0,0,0,${k.scrim}) 45% 65%, transparent)`; return; } if (mode !== "measure") return;
    const el = k.photo ? host.querySelector(k.photo) : host.querySelector("img"); let src = el?.currentSrc || el?.src; if (!src) { const bg = [...host.querySelectorAll("*")].map(e => getComputedStyle(e).backgroundImage).find(b => b.startsWith("url(")); src = bg?.slice(5, -2); } if (!src) return;
    const im = new Image(); im.crossOrigin = "anonymous"; im.src = src; try { await im.decode(); } catch { return; } if (dead || t !== token) return;
    const b = host.getBoundingClientRect(), c = document.createElement("canvas"); c.width = 96; c.height = Math.max(8, Math.round(96 * b.height / b.width)); const x = c.getContext("2d", { willReadFrequently: true }), z = Math.max(c.width / im.naturalWidth, c.height / im.naturalHeight); x.drawImage(im, (c.width - im.naturalWidth * z) / 2, (c.height - im.naturalHeight * z) / 2, im.naturalWidth * z, im.naturalHeight * z);
    const cx = document.createElement("canvas").getContext("2d"); cx.fillStyle = getComputedStyle(p).color; cx.fillRect(0, 0, 1, 1); const ink = lum(...cx.getImageData(0, 0, 1, 1).data); let need = 0; const dark = ink > .18 || ink > .05 && ink * 2 > .1; let d; try { d = x.getImageData(0, 0, c.width, c.height).data; } catch { return; }
    for (const h of p.children) { const r = h.getBoundingClientRect(), x0 = Math.max(0, (r.left - b.left) / b.width * c.width | 0), x1 = Math.min(c.width - 1, (r.right - b.left) / b.width * c.width | 0), y0 = Math.max(0, (r.top - b.top) / b.height * c.height | 0), y1 = Math.min(c.height - 1, (r.bottom - b.top) / b.height * c.height | 0), L = []; for (let y = y0; y <= y1; y++) for (let q = x0; q <= x1; q++) { const i = (y * c.width + q) * 4; L.push([d[i], d[i + 1], d[i + 2]]); } L.sort((m, n) => lum(...m) - lum(...n)); const worst = L[Math.floor(L.length * (dark ? .9 : .1))]; if (!worst) continue; for (let a = 0; a <= .92; a += .04) { const m = worst.map(v => dark ? v * (1 - a) : v + (255 - v) * a), l = lum(...m), ratio = (Math.max(l, ink) + .05) / (Math.min(l, ink) + .05); if (ratio >= k["contrast-floor"] || a > .88) { need = Math.max(need, a); break; } } }
    const y = k.vertical, col = dark ? "0,0,0" : "255,255,255"; shade.style.background = need < .03 ? "" : `linear-gradient(rgba(${col},${(need * .25).toFixed(2)}), rgba(${col},${need.toFixed(2)}) ${Math.max(0, y - 18)}% ${Math.min(100, y + 18)}%, rgba(${col},${(need * .25).toFixed(2)}))`; host.dataset.capShade = need.toFixed(2);
  }
  function show(on) { if (on === shown || (!on && !k.replay)) return; shown = on; host.classList.toggle("cap-on", on); }
  function tick() { raf = 0; if (!seen || dead) return; if (k.travel && !reducedMotion) { const r = host.getBoundingClientRect(), q = Math.max(-1, Math.min(1, (r.top + r.height / 2 - innerHeight / 2) / innerHeight)); host.style.setProperty("--cap-shift", (Math.abs(q) * k.travel).toFixed(2) + "vw"); } else host.style.setProperty("--cap-shift", "0vw"); raf = requestAnimationFrame(tick); }
  const io = new IntersectionObserver(es => es.forEach(e => { seen = e.isIntersecting; if (seen && !raf) raf = requestAnimationFrame(tick); const at = Math.min(k["arrival-at"], .9); if (!seen) show(false); else if (e.intersectionRatio >= at || e.intersectionRect.height > innerHeight * .5) show(true); }), { threshold: [0, .1, .2, .35, .5, .7, .9] });
  const ro = new ResizeObserver(() => { fitType(); clearTimeout(tm); tm = setTimeout(measure, 160); }); let tm = 0; build(); io.observe(host); ro.observe(host); document.fonts.ready.then(() => { if (!dead) { fitType(); measure(); } }); if (reducedMotion) host.classList.add("cap-on");
  return { update(n) { Object.assign(k, n); build(); if (n["photo"] !== undefined) measure(); }, measure, replay() { shown = false; host.classList.remove("cap-on"); void host.offsetWidth; show(true); }, destroy() { dead = true; cancelAnimationFrame(raf); io.disconnect(); ro.disconnect(); clearTimeout(tm); box.remove(); shade.remove(); host.classList.remove("cap-host", "cap-on"); delete host.dataset.capTone; } };
}
