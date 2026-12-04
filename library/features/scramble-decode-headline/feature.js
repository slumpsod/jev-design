// library/features/scramble-decode-headline/feature.js
// A heading that assembles itself out of filler glyphs. The real words stay in the element for readers, search and
// copy (the animated layer is aria-hidden); what you see is rebuilt from the target strings by a progress number -
// the element's own scroll position, a timer, or a number the page hands in - so scrolling back re-scrambles it.
// The filler is seeded per line and only resampled every few frames, so it reads as decoding, not static. Swapping
// to new lines scrambles out and decodes the new ones. No library; code ours (studied: odama).
import { reducedMotion } from "../../demo-kit/kit.js";

export const defaults = {
  lines: [],                                  // target strings; empty = the element's own lines (split on <br> or \n)
  source: "time",                             // time | scroll | manual
  duration: 1.4, delay: 0.1,                  // s, for time
  start: 0.92, end: 0.55,                     // scroll: element top at this share of the window -> fully decoded at end
  charset: "#%&*+=<>/\\[]{}01?!@$",
  order: "left",                              // left | centre | random
  "resample-every": 3,                        // frames between filler changes
  "extra-length": 0,                          // filler past the target while unresolved
  "unresolved-colour": "",                    // e.g. the page accent; empty = same ink, .45 opacity
  "line-stagger": 0.18,                       // share of progress each next line starts later
};

export async function mount(el, knobs = {}) {
  const k = { ...defaults, ...knobs }, ac = new AbortController();
  const real = document.createElement("span"), vis = document.createElement("span"); real.className = "sdh-real"; vis.className = "sdh-vis"; vis.setAttribute("aria-hidden", "true");
  let lines = k.lines.length ? k.lines.slice() : el.innerHTML.split(/<br\s*\/?>|\n/i).map((s) => s.replace(/<[^>]+>/g, "").trim()).filter(Boolean);
  const css = document.createElement("style"); css.textContent = ".sdh-real{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}.sdh-vis{display:block}.sdh-vis>span{display:block;white-space:pre}.sdh-vis i{font-style:normal;opacity:.45}"; document.head.append(css);
  el.replaceChildren(real, vis);
  let p = 0, shown = -1, frame = 0, raf = 0, t0 = 0, seeds = [], orders = [], from = null, fp = 1;
  function setup() { real.textContent = lines.join(" "); vis.replaceChildren(...lines.map(() => document.createElement("span"))); seeds = lines.map((_, i) => 9301 * (i + 1)); orders = lines.map((s) => { const n = s.length, idx = [...Array(n).keys()]; if (k.order === "centre") idx.sort((a, b) => Math.abs(a - n / 2) - Math.abs(b - n / 2)); else if (k.order === "random") { let r = 7; idx.sort(() => ((r = (r * 16807) % 2147483647) / 2147483647) - .5); } const rank = new Array(n); idx.forEach((v, i) => (rank[v] = i)); return rank; }); }
  const ch = (i, j) => { const s = Math.sin((seeds[i] + j * 78.233 + Math.floor(frame / Math.max(1, k["resample-every"])) * 12.9898) * 43758.5453); return k.charset[Math.floor((s - Math.floor(s)) * k.charset.length)]; };
  function paint(force) {
    if (!force && Math.abs(p - shown) < 1e-4 && (p >= 1 || p <= 0) && !from) return; shown = p; frame++;
    const done = p >= 1 && !from; [...vis.children].forEach((span, i) => {
      const s = lines[i], n = s.length, st = Math.min(.8, i * k["line-stagger"]), lp = Math.max(0, Math.min(1, (p - st) / (1 - st))), rev = Math.round(lp * n), extra = lp < 1 ? Math.round(k["extra-length"] * (1 - lp)) : 0;
      if (done || reducedMotion) { span.textContent = s; return; }
      let out = "", fill = ""; const old = from?.[i] || ""; for (let j = 0; j < n + extra; j++) { const r = j < n ? orders[i][j] < rev : false; if (r) { if (fill) { out += `<i${k["unresolved-colour"] ? ` style="opacity:1;color:${k["unresolved-colour"]}"` : ""}>${fill}</i>`; fill = ""; } out += esc(s[j]); } else fill += s[j] === " " && lp === 0 && !old ? " " : esc(j < old.length && fp < 1 && Math.random() > fp ? old[j] : ch(i, j)); }
      if (fill) out += `<i${k["unresolved-colour"] ? ` style="opacity:1;color:${k["unresolved-colour"]}"` : ""}>${fill}</i>`; span.innerHTML = out; });
  }
  const esc = (c) => c.replace(/[&<>]/g, (x) => `&#${x.charCodeAt(0)};`);
  function fromScroll() { const r = el.getBoundingClientRect(), a = innerHeight * k.start, b = innerHeight * k.end; return Math.max(0, Math.min(1, (a - r.top) / Math.max(1, a - b))); }
  function tick(now) { raf = 0; if (from) { fp = Math.min(1, fp + .06); if (fp >= 1) from = null; } if (k.source === "time") { if (!t0) t0 = now; p = Math.max(0, Math.min(1, ((now - t0) / 1000 - k.delay) / k.duration)); } else if (k.source === "scroll") p = fromScroll(); paint(); if ((k.source === "time" && p < 1) || from) raf = requestAnimationFrame(tick); }
  const kick = () => { if (!raf) raf = requestAnimationFrame(tick); };
  if (k.source === "scroll") addEventListener("scroll", kick, { passive: true, signal: ac.signal });
  setup(); if (reducedMotion) p = 1; paint(true); kick();
  return { ok: true, get progress() { return p; }, get lines() { return lines; },
    set(v) { p = Math.max(0, Math.min(1, v)); paint(); },
    replay() { t0 = 0; p = 0; kick(); },
    swap(next, { replay = true } = {}) { from = [...vis.children].map((s) => s.textContent); fp = 0; lines = next.slice(); setup(); if (replay && k.source === "time") { t0 = 0; p = 0; } paint(true); kick(); },
    update(n) { Object.assign(k, n); if (n.lines) { lines = n.lines.slice(); } setup(); if (k.source === "time") { t0 = 0; p = 0; } paint(true); kick(); },
    destroy() { cancelAnimationFrame(raf); ac.abort(); css.remove(); el.textContent = lines.join("\n"); } };
}
