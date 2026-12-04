// library/features/measured-ratio-card-shelf/feature.js
// A masonry of media cards whose rows never jump. Column count steps with the window; every card spans a number of
// small grid rows worked out from its media's aspect ratio, and that ratio is learned once (from the image's natural
// size) and kept in localStorage, so a return visit lays out exactly before any media lands. Cold cells are shimmering
// skeletons of the same plate. Cards carry a title, a grey category and a small badge glyph. No library; code ours
// (studied: motionsites).

export const defaults = {
  items: [],                         // [{ id, title, category, poster, clip?, badge?: "crown" | "copy", ratio? }]
  "columns-ladder": "0:2, 900:3, 1200:4, 1600:5", // min window width : columns
  gap: 12, "outer-margin": 16, "auto-row-px": 8, "caption-height": 46,
  "ratio-cache": true, "cache-key": "shelf:card-ratios", "default-ratio": 1.4, // width / height until measured
  "max-media-height": 78,            // vh, a tall poster is capped
  "skeleton-count": 8, "skeleton-shimmer": true, "shimmer-time": 1.8, "shimmer-colour": "rgba(255,255,255,0.10)",
  overlay: null,                     // (item) => html laid over the poster (e.g. a page mock), or null
  "card-fill": "#262626", "corner-radius": 12, "title-size": 18, "category-size": 13,
};
const GLYPH = { crown: '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3 15h14l1-9-4.5 3.5L10 4 6.5 9.5 2 6z" fill="currentColor"/></svg>', copy: '<svg viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="7" y="7" width="10" height="10" rx="2"/><path d="M13 7V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h2"/></svg>' };

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs }, host = root?.nodeType === 1 ? root : document.body, grid = document.createElement("div"), subs = new Set(), ac = new AbortController();
  grid.className = "mrs"; host.append(grid);
  let cache = {}; try { cache = k["ratio-cache"] ? JSON.parse(localStorage.getItem(k["cache-key"]) || "{}") : {}; } catch {}
  const save = () => { if (k["ratio-cache"]) try { localStorage.setItem(k["cache-key"], JSON.stringify(cache)); } catch {} };
  const css = document.createElement("style"); document.head.append(css);
  const ladder = () => String(k["columns-ladder"]).split(",").map((s) => s.split(":").map(Number)).sort((a, b) => a[0] - b[0]);
  const cols = () => { let c = 2; for (const [w, n] of ladder()) if (innerWidth >= w) c = n; return c; };
  function style() { css.textContent = `.mrs{display:grid;grid-template-columns:repeat(${cols()},1fr);grid-auto-rows:${k["auto-row-px"]}px;column-gap:${k.gap}px;padding:0 ${k["outer-margin"]}px}
.mrs-card{display:flex;flex-direction:column;min-width:0;text-decoration:none;color:inherit;cursor:pointer}
.mrs-media{position:relative;flex:1;min-height:0;border-radius:${k["corner-radius"]}px;overflow:hidden;background:${k["card-fill"]}}
.mrs-media img,.mrs-media video{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;display:block}.mrs-media video{opacity:0;transition:opacity .3s}.mrs-over{position:absolute;inset:0;z-index:2;pointer-events:none}.mrs-media video.on{opacity:1}
.mrs-cap{display:flex;align-items:baseline;gap:8px;height:${k["caption-height"]}px;padding-top:12px;box-sizing:border-box}.mrs-cap b{font-size:${k["title-size"]}px;font-weight:700;letter-spacing:-.01em;white-space:nowrap}.mrs-cap span{color:#a3a3a3;font-size:${k["category-size"]}px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.mrs-cap svg{width:18px;height:18px;margin-left:auto;flex:none;color:#bdbdbd;align-self:center}
.mrs-sk .mrs-media::after{content:"";position:absolute;inset:0;translate:-100% 0;background:linear-gradient(90deg,transparent,${k["shimmer-colour"]},transparent);${k["skeleton-shimmer"] ? `animation:mrs-sh ${k["shimmer-time"]}s infinite` : ""}}
.mrs-sk .mrs-cap i{display:block;width:40%;height:12px;border-radius:6px;background:${k["card-fill"]}}@keyframes mrs-sh{to{translate:100% 0}}@media (prefers-reduced-motion:reduce){.mrs-sk .mrs-media::after{animation:none}}`; layout(); }
  function span(card) { const r = cache[card.dataset.id] || +card.dataset.ratio || k["default-ratio"], w = grid.clientWidth ? (grid.clientWidth - 2 * k["outer-margin"] - (cols() - 1) * k.gap) / cols() : 300, h = Math.min(w / r, innerHeight * k["max-media-height"] / 100) + k["caption-height"] + k.gap; card.style.gridRowEnd = `span ${Math.ceil(h / k["auto-row-px"])}`; }
  const layout = () => grid.querySelectorAll(".mrs-card").forEach(span);
  function add(items) {
    grid.querySelectorAll(".mrs-sk").forEach((s) => s.remove());
    for (const it of items) {
      const a = document.createElement("a"); a.className = "mrs-card"; a.href = it.href || `?item=${encodeURIComponent(it.id)}`; a.dataset.id = it.id; if (it.ratio) a.dataset.ratio = it.ratio; if (it.clip) a.dataset.clip = it.clip;
      a.innerHTML = `<div class="mrs-media"><img alt="" loading="lazy" decoding="async">${k.overlay ? `<div class="mrs-over" aria-hidden="true">${k.overlay(it)}</div>` : ""}</div><div class="mrs-cap"><b>${it.title}</b><span>${it.category || ""}</span>${GLYPH[it.badge] || ""}</div>`;
      const img = a.querySelector("img"); img.onload = () => { const r = img.naturalWidth / img.naturalHeight; if (r && Math.abs((cache[it.id] || 0) - r) > .01) { cache[it.id] = +r.toFixed(3); save(); span(a); } }; img.src = it.poster;
      a.addEventListener("click", (e) => { if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); subs.forEach((f) => f(it)); }); span(a); grid.append(a);
    }
  }
  function skeleton(n = k["skeleton-count"]) { for (let i = 0; i < n; i++) { const s = document.createElement("div"); s.className = "mrs-card mrs-sk"; s.setAttribute("aria-hidden", "true"); s.dataset.id = "sk" + i; s.dataset.ratio = [1.5, 1.1, 1.8, .9][i % 4]; s.innerHTML = `<div class="mrs-media"></div><div class="mrs-cap"><i></i></div>`; span(s); grid.append(s); } }
  let lastCols = 0; const ro = new ResizeObserver(() => { const c = cols(); if (c !== lastCols) { lastCols = c; style(); } else layout(); }); ro.observe(grid);
  style(); add(k.items);
  return { ok: true, grid, add, skeleton, onPick(f) { subs.add(f); return () => subs.delete(f); }, get ratios() { return cache; },
    update(n) { Object.assign(k, n); style(); }, destroy() { ro.disconnect(); ac.abort(); css.remove(); grid.remove(); } };
}
