// library/features/bracketed-label-columns/feature.js
// No third-party code: the index is a grid built from knob-supplied labels and links, with hover rules and
// phone behaviour living in the feature's own stylesheet. Content comes from knobs, never from the module.
import { reducedMotion } from "../../demo-kit/kit.js";

export const defaults = {
  columns: 4,                        // how many equal columns the index has
  labels: ["heat", "social", "reach", "location"],   // one short lowercase word per column, drawn inside [brackets]
  "bracket-style": "square",        // | none | angle | quoted
  "links-per-column": 3,            // how many links sit under each label
  "link-labels": null,              // an array of arrays, or a flat array read in column order
  "label-size": 13, "link-size": 14,   // px of micro-type
  "label-tone": "muted",            // | ink | accent
  "link-case": "uppercase",         // | lowercase | literal
  "label-tracking": -0.02, "line-gap": 1.8,
  gutter: 28, "edge-inset": 24,      // px between columns, and at the page edge
  "panel-top": "tonal-band",        // | none | hairline
  "divider-height": 12,             // px of the mid-tone band that separates the panel from the work above
  "legal-row": true, "copyright-text": "year range, studio name, rights sentence",
  "legal-links": ["terms of service", "privacy"],
  "hover-treatment": "underline-grow", // | tone-step | strike-through | none
  "hover-rule-thickness": 1, "hit-area": 34,
  "period-pill-row": false,   // a filled pill (a year range, a period) over each column
  "period-pills": [],         // one short range per column; the pill row's content
  "pill-radius": 4,           // px
  "status-dot": false, "dot-size": 8, // a marker beside one column's label (an availability or live-state cue)
  "status-dot-column": 1,
  "phone-layout": "two-by-two",     // | stack | horizontal-scroll
  "panel-colour": "page-bg",        // | ink | accent-tint
};

const wrap = (s, style) => style === "square" ? `[${s}]`
  : style === "angle" ? `<${s}>` : style === "quoted" ? `"${s}"` : s;

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const host = (root && root.dataset) ? root : document.body;

  const panel = document.createElement("div");
  panel.className = "foot-panel";
  panel.classList.add("foot-top-" + k["panel-top"], "foot-cols-" + k.columns, "foot-bracket-" + k["bracket-style"],
    "foot-tone-" + k["label-tone"], "foot-case-" + k["link-case"], "foot-hover-" + k["hover-treatment"],
    "foot-panel-" + k["panel-colour"], "foot-phone-" + k["phone-layout"]);
  panel.style.setProperty("--foot-gutter", k.gutter + "px");
  panel.style.setProperty("--foot-inset", k["edge-inset"] + "px");
  panel.style.setProperty("--foot-label", k["label-size"] + "px");
  panel.style.setProperty("--foot-link", k["link-size"] + "px");
  panel.style.setProperty("--foot-tracking", k["label-tracking"] + "em");
  panel.style.setProperty("--foot-gap", k["line-gap"]);
  panel.style.setProperty("--foot-hit", k["hit-area"] + "px");
  panel.style.setProperty("--foot-rule", k["hover-rule-thickness"] + "px");
  panel.style.setProperty("--foot-divider", k["divider-height"] + "px");
  panel.style.setProperty("--foot-dot", k["dot-size"] + "px");

  if (k["panel-top"] === "tonal-band") {
    const band = document.createElement("div"); band.className = "foot-divider"; band.setAttribute("aria-hidden", "true");
    panel.appendChild(band);
  }

  if (k["period-pill-row"]) {                        /* a row of filled period pills over the columns */
    const row = document.createElement("div"); row.className = "foot-pill-row"; row.setAttribute("aria-hidden", "true");
    row.style.display = "grid";
    row.style.gridTemplateColumns = `repeat(${Math.max(1, +k.columns)}, max-content)`;
    panel.style.setProperty("--foot-pill-radius", Math.max(0, +k["pill-radius"]) + "px");
    const pills = Array.isArray(k["period-pills"]) ? k["period-pills"] : [];
    for (let c = 0; c < k.columns; c++) {
      const p = document.createElement("span"); p.className = "foot-pill";
      p.textContent = pills[c] != null ? String(pills[c]) : String(c + 1).padStart(2, "0");
      row.appendChild(p);
    }
    panel.appendChild(row);
  }

  const grid = document.createElement("nav"); grid.className = "foot-grid";
  grid.setAttribute("aria-label", "site index");
  const flat = Array.isArray(k["link-labels"]) ? k["link-labels"] : null;
  const perColumn = [];
  if (flat && Array.isArray(flat[0])) perColumn.push(...flat);
  else if (flat) for (let c = 0; c < k.columns; c++) perColumn.push(flat.slice(c * k["links-per-column"], (c + 1) * k["links-per-column"]));
  else for (let c = 0; c < k.columns; c++)                      /* placeholder voice so the rhythm can be judged */
    perColumn.push(Array.from({ length: k["links-per-column"] }, (_, i) => `link ${c + 1}-${i + 1}`));

  perColumn.slice(0, k.columns).forEach((links, c) => {
    const col = document.createElement("div"); col.className = "foot-col";
    const label = document.createElement("p"); label.className = "foot-label";
    label.textContent = wrap((k.labels && k.labels[c]) || "", k["bracket-style"]);
    col.appendChild(label);
    if (k["status-dot"] && c === k["status-dot-column"]) {
      const dot = document.createElement("span"); dot.className = "foot-dot"; dot.setAttribute("aria-hidden", "true");
      col.appendChild(dot);
    }
    const ul = document.createElement("ul"); ul.className = "foot-links";
    links.forEach((t) => {
      const li = document.createElement("li"); const a = document.createElement("a");
      a.href = "#index"; a.textContent = t; li.appendChild(a); ul.appendChild(li);
    });
    col.appendChild(ul); grid.appendChild(col);
  });
  panel.appendChild(grid);

  if (k["legal-row"]) {                       /* a bottom row: a colophon at one end, two legal links at the other */
    const row = document.createElement("div"); row.className = "foot-legal";
    const cop = document.createElement("p"); cop.className = "foot-copyright"; cop.textContent = k["copyright-text"];
    const links = document.createElement("div"); links.className = "foot-legal-links";
    (k["legal-links"] || []).forEach((t) => { const a = document.createElement("a"); a.href = "#legal"; a.textContent = t; links.appendChild(a); });
    row.append(cop, links); panel.appendChild(row);
  }

  const setClasses = () => { panel.className = ["foot-panel", "foot-top-" + k["panel-top"], "foot-cols-" + k.columns,
    "foot-bracket-" + k["bracket-style"], "foot-tone-" + k["label-tone"], "foot-case-" + k["link-case"],
    "foot-hover-" + k["hover-treatment"], "foot-panel-" + k["panel-colour"], "foot-phone-" + k["phone-layout"]].join(" "); };
  host.classList.add("foot-host"); host.appendChild(panel);

  return {
    update(next) {
      Object.assign(k, next);
      panel.style.setProperty("--foot-gutter", k.gutter + "px");
      panel.style.setProperty("--foot-inset", k["edge-inset"] + "px");
      panel.style.setProperty("--foot-label", k["label-size"] + "px");
      panel.style.setProperty("--foot-link", k["link-size"] + "px");
      panel.style.setProperty("--foot-gap", k["line-gap"]);
      panel.style.setProperty("--foot-hit", k["hit-area"] + "px");
      panel.style.setProperty("--foot-divider", k["divider-height"] + "px");
      panel.style.setProperty("--foot-dot", k["dot-size"] + "px");
      setClasses();
      const labels = panel.querySelectorAll(".foot-label");
      perColumn && labels.forEach((l, c) => { l.textContent = wrap((k.labels && k.labels[c]) || "", k["bracket-style"]); });
    },
    destroy() { panel.remove(); host.classList.remove("foot-host"); },
  };
}
