// library/features/photo-pair-caption-row/feature.js
// Work two photographs at a time, edge to edge, nothing framing them: under each frame one caption baseline, the
// title at the left as an italic serif and one tracked micro-caps line of client, discipline and year flush right.
// Rows can be pairs, triples or alternate 2-3, and each row can carry its own inset and aspect so a long list breathes.
// Frames and captions are tagged for reveal-delay-scheduler (or fade on their own). No library; code ours
// (studied: fr-louver).

export const defaults = {
  items: [], // [{ src, alt, title, meta, href, aspect }]
  pairing: "pairs", gutter: 8, "frame-aspect": 1.17, "title-size": 30, "title-face": "serif-italic", "meta-size": 12, "meta-tracking": 0.08, // pairs | triples | alternating-2-3 ; w/h
  "row-gap": 170, "caption-gap": 12, "index-numbers": false, reveal: "scheduler", hover: "tone-step", "row-insets": "0, 0, 96", "captions-rows": "all", // scheduler | fade-only | none ; tone-step | none ; all | first
};

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs }, css = document.createElement("style"), id = "ppc" + Math.random().toString(36).slice(2, 6);
  document.head.append(css); root.classList.add(id);
  function build() {
    const per = (r) => (k.pairing === "triples" ? 3 : k.pairing === "alternating-2-3" ? (r % 2 ? 3 : 2) : 2), rows = [];
    for (let i = 0, r = 0; i < k.items.length; r++) { rows.push(k.items.slice(i, i + per(r))); i += per(r); }
    const ins = String(k["row-insets"]).split(",").map((s) => parseFloat(s) || 0); let n = 0;
    root.innerHTML = rows.map((row, r) => `<div class="ppc-row" style="--cols:${row.length};--inset:${ins[r % ins.length]}px">${row.map((it) => { n++; const cap = k["captions-rows"] === "all" || r === 0; return `<figure class="ppc-f">${it.href ? `<a href="${it.href}">` : ""}<div class="ppc-img" ${k.reveal === "scheduler" ? 'data-reveal="image"' : ""} style="aspect-ratio:${it.aspect || k["frame-aspect"]}"><img src="${it.src}" alt="${it.alt || ""}" loading="lazy"></div>${it.href ? "</a>" : ""}${cap ? `<figcaption ${k.reveal === "scheduler" ? 'data-reveal="copy"' : ""}><span class="ppc-t">${k["index-numbers"] ? `<b>${String(n).padStart(2, "0")}</b> ` : ""}${it.title || ""}</span><span class="ppc-m">${it.meta || ""}</span></figcaption>` : ""}</figure>`; }).join("")}</div>`).join("");
  }
  function style() {
    css.textContent = `.${id}{display:grid;gap:${k["row-gap"]}px}.${id} .ppc-row{display:grid;grid-template-columns:repeat(var(--cols),1fr);gap:${k.gutter}px;padding:0 var(--inset)}
.${id} .ppc-f{margin:0;min-width:0}.${id} .ppc-img{overflow:hidden;background:#22211e}.${id} .ppc-img img{width:100%;height:100%;object-fit:cover;display:block;transition:filter .4s}
.${id} figcaption{display:flex;justify-content:space-between;align-items:baseline;gap:16px;margin-top:${k["caption-gap"]}px;padding:0 4px}
.${id} .ppc-t{font:${k["title-face"] === "serif-italic" ? "italic 400" : "400"} ${k["title-size"]}px/1.05 var(--serif,Georgia,serif);letter-spacing:-.02em}.${id} .ppc-t b{font:500 ${k["meta-size"]}px var(--mono,monospace);vertical-align:middle;opacity:.6}
.${id} .ppc-m{font:500 ${k["meta-size"]}px var(--mono,monospace);letter-spacing:${k["meta-tracking"]}em;text-transform:uppercase;opacity:.6;text-align:right}
${k.hover === "tone-step" ? `.${id} a:hover img,.${id} a:focus-visible img{filter:brightness(1.08) saturate(1.1)}` : ""}
${k.reveal === "fade-only" ? `.${id} .ppc-f{animation:${id}f .9s both}@keyframes ${id}f{from{opacity:0}}` : ""}
@media (max-width:809px){.${id} .ppc-row{grid-template-columns:1fr;padding:0}.${id}{gap:${Math.round(k["row-gap"] / 2)}px}}`;
  }
  build(); style();
  return { ok: true, update(n) { Object.assign(k, n); build(); style(); }, destroy() { css.remove(); root.classList.remove(id); } };
}
