// library/features/name-year-index-columns/feature.js
// A short list of the work set like a printed index pinned into a corner: names in a left column, years flush right in
// a second column, no rules or thumbnails, and a last row that leads into the archive. On a phone the year drops under
// its name. Optional staggered arrival and a brighten-on-hover. No library; code ours (studied: fr-umbra).

export const defaults = {
  items: [], rows: 4, "archive-row": true, "archive-label": "All work", "archive-href": "#", columns: "name-year", "year-align": "right", // [{ name, year, href }] ; name-year | year-name | name-only
  size: 13, tracking: 0.04, case: "uppercase", weight: 500, "row-gap": 10, "column-gap": 40, "year-colour": "#9d9d9d", "name-colour": "#f3f3f3",
  rules: "none", numbering: false, pin: "none", "max-width": 280, reveal: "none", "stagger-ms": 60, hover: "brighten", "phone-stack": "name-then-year", // none | hairline ; none | bottom-right | bottom-left ; none | rise | fade ; brighten | underline | none ; name-then-year | keep
};

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs }, id = "nyi" + Math.random().toString(36).slice(2, 6), css = document.createElement("style"), reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  document.head.append(css); root.classList.add(id);
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  function build() {
    const rows = k.items.slice(0, k.rows).map((it, i) => { const name = `<span class="n">${k.numbering ? `<b>${String(i + 1).padStart(2, "0")}</b> ` : ""}${esc(it.name)}</span>`, yr = k.columns === "name-only" ? "" : `<span class="y">${esc(it.year || "")}</span>`;
      return `<li style="--i:${i}"><a href="${esc(it.href || "#")}">${k.columns === "year-name" ? yr + name : name + yr}</a></li>`; });
    if (k["archive-row"]) rows.push(`<li class="arch" style="--i:${rows.length}"><a href="${esc(k["archive-href"])}"><span class="n">${esc(k["archive-label"])}</span></a></li>`);
    root.innerHTML = `<ul>${rows.join("")}</ul>`;
    if (k.reveal !== "none" && !reduced) requestAnimationFrame(() => requestAnimationFrame(() => root.classList.add("in"))); else root.classList.add("in");
  }
  function style() {
    const pin = k.pin === "bottom-right" ? "position:absolute;right:20px;bottom:20px;" : k.pin === "bottom-left" ? "position:absolute;left:20px;bottom:20px;" : "";
    css.textContent = `.${id}{${pin}max-width:${k["max-width"]}px;width:100%}.${id} ul{list-style:none;margin:0;padding:0;display:grid;gap:${k["row-gap"]}px}
.${id} a{display:grid;grid-template-columns:${k.columns === "name-only" ? "1fr" : k.columns === "year-name" ? "auto 1fr" : "1fr auto"};column-gap:${k["column-gap"]}px;color:inherit;text-decoration:none;font-weight:${k.weight};font-size:${k.size}px;line-height:1.2;letter-spacing:${k.tracking}em;text-transform:${k.case === "uppercase" ? "uppercase" : "none"};${k.rules === "hairline" ? "border-top:1px solid rgba(255,255,255,.14);padding-top:" + k["row-gap"] + "px;" : ""}transition:opacity .25s}
.${id} .n{color:${k["name-colour"]}}.${id} .n b{font-weight:inherit;color:${k["year-colour"]}}.${id} .y{color:${k["year-colour"]};text-align:${k["year-align"]}}.${id} .arch{margin-top:${k["row-gap"]}px}
${k.hover === "brighten" ? `.${id} ul:hover a{opacity:.5}.${id} ul a:hover,.${id} ul a:focus-visible{opacity:1}` : k.hover === "underline" ? `.${id} a:hover .n{text-decoration:underline;text-underline-offset:3px}` : ""}
${k.reveal !== "none" ? `.${id} li{transition:opacity .6s,translate .6s cubic-bezier(.2,.8,.2,1);transition-delay:calc(var(--i) * ${k["stagger-ms"]}ms)}.${id}:not(.in) li{opacity:0;${k.reveal === "rise" ? "translate:0 10px" : ""}}` : ""}
${k["phone-stack"] === "name-then-year" ? `@media (max-width:809px){.${id} a{grid-template-columns:1fr}.${id} .y{text-align:left}}` : ""}`;
  }
  style(); build();
  return { ok: true, update(n) { Object.assign(k, n); style(); build(); }, destroy() { css.remove(); root.classList.remove(id); } };
}
