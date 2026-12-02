// library/features/bracketed-label-columns/feature.js
//
// An index set in columns, each under a one-word label in brackets. The brackets are working parts: a column's pair
// opens when you are in it, and a pair can slide in to hold whichever link you are on. The panel closes with a legal
// row. Content always comes from the page. No library; the layout is described in library/sources/sites/heatbureau.yaml
// (study only).
import { reducedMotion } from "../../demo-kit/kit.js";

export const defaults = {
  columns: [],                        // [{ label, links: ["Text" | { text, href, note }], dot: true }]
  "labels": null, "link-labels": null, // the older shape: label per column, list of links per column
  "bracket-style": "square",          // square | round | curly | angle | none
  "label-size": 15, "link-size": 22,  // px
  "label-weight": 500, "link-weight": 500,
  "link-face": "",                    // font family of the links; empty inherits
  "label-colour": "inherit", "label-fade": 0.62,
  "case": "as-set",                   // as-set | uppercase | lowercase
  "line-gap": 1.35, gutter: 28, "edge-inset": 24, "pad": 48,   // px
  "hover": "bracket",                 // bracket (a pair closes round the link) | underline | strike | indent | none
  "dim-others": 0.35,                 // opacity of everything you are not on
  "label-open": 10,                   // px a column's brackets spread when you are in it
  "rule-thickness": 1,
  "panel-top": "hairline",            // hairline | band | none
  "band-height": 12, "band-colour": "#6a6a6a",
  "column-rules": false,
  "dot-colour": "#3ddc84",
  "legal": "", "legal-links": [],
  "copyright-text": "",               // older name of legal
  "reveal": "rise",                   // rise | type | none
  "reveal-seconds": 0.8,
  "phone": "two-by-two",              // two-by-two | stack | fold (labels open their own list)
};

const PAIR = { square: "[]", round: "()", curly: "{}", angle: "<>", none: ["", ""] };

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs }, host = root && root.nodeType === 1 ? root : document.body, panel = document.createElement("div"); panel.className = "brl-panel"; host.classList.add("foot-host"); host.append(panel);
  const el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x !== undefined) e.textContent = x; return e; };
  const cols = () => k.columns?.length ? k.columns : (k.labels || []).map((label, i) => ({ label, links: k["link-labels"]?.[i] || [] }));
  let io = null, sig = ""; const ac = new AbortController();
  function link(t) { const o = typeof t === "string" ? { text: t } : t, a = el(o.href === null ? "span" : "a", "brl-link"); if (o.href !== null) a.href = o.href || "#" + o.text.toLowerCase().replace(/[^a-z0-9]+/g, "-"); if (/^https?:/.test(o.href || "")) { a.target = "_blank"; a.rel = "noopener"; } const w = el("span", "brl-word", o.text); w.dataset.t = o.text; a.append(w); if (o.note) a.append(el("small", "brl-note", o.note)); return a; }
  function build() {
    const s = JSON.stringify([cols(), k.legal, k["copyright-text"], k["legal-links"], k["bracket-style"]]); if (s === sig) return; sig = s; const [L, R] = PAIR[k["bracket-style"]] || PAIR.square; panel.style.setProperty("--brl-l", JSON.stringify(L)); panel.style.setProperty("--brl-r", JSON.stringify(R));
    const nav = el("nav", "brl-grid"); nav.setAttribute("aria-label", "Site index"); nav.style.setProperty("--brl-n", cols().length); let n = 0;
    cols().forEach((c, i) => { const col = el("div", "brl-col"), id = "brl-" + i + "-" + Math.random().toString(36).slice(2, 6), head = el("button", "brl-label"); head.type = "button"; head.append(el("i", "brl-b brl-open", L), el("span", "", c.label), el("i", "brl-b brl-close", R)); if (c.dot) head.append(el("b", "brl-dot")); head.setAttribute("aria-controls", id); head.setAttribute("aria-expanded", "false"); head.addEventListener("click", () => { if (panel.dataset.phone !== "fold" || innerWidth >= 720) return; const on = col.toggleAttribute("data-open"); head.setAttribute("aria-expanded", String(on)); }); const ul = el("ul", "brl-links"); ul.id = id; const inner = el("div", "brl-fold"); c.links.forEach(t => { const li = el("li"); li.style.setProperty("--i", n++); li.append(link(t)); ul.append(li); }); inner.append(ul); head.style.setProperty("--i", i); col.append(head, inner); nav.append(col); });
    panel.replaceChildren(el("i", "brl-top"), nav); const legal = k.legal || k["copyright-text"]; if (legal || k["legal-links"]?.length) { const row = el("div", "brl-legal"); row.append(el("p", "", legal)); const ls = el("div", "brl-legal-links"); (k["legal-links"] || []).forEach(t => ls.append(link(t))); row.append(ls); panel.append(row); }
  }
  function style() {
    const s = (n, v) => panel.style.setProperty(n, v); s("--brl-ls", k["label-size"] + "px"); s("--brl-ks", k["link-size"] + "px"); s("--brl-lw", k["label-weight"]); s("--brl-kw", k["link-weight"]); s("--brl-face", k["link-face"] || "inherit"); s("--brl-lc", k["label-colour"]); s("--brl-fade", k["label-fade"]); s("--brl-case", k.case === "as-set" ? "none" : k.case); s("--brl-gap", k["line-gap"]); s("--brl-gut", k.gutter + "px"); s("--brl-in", k["edge-inset"] + "px"); s("--brl-pad", k.pad + "px"); s("--brl-dim", k["dim-others"]); s("--brl-spread", k["label-open"] + "px"); s("--brl-rule", k["rule-thickness"] + "px"); s("--brl-band", k["band-height"] + "px"); s("--brl-bandc", k["band-colour"]); s("--brl-dot", k["dot-colour"]); s("--brl-ms", k["reveal-seconds"] + "s");
    Object.assign(panel.dataset, { hover: k.hover, top: k["panel-top"], phone: k.phone, reveal: reducedMotion ? "none" : k.reveal }); panel.toggleAttribute("data-rules", !!k["column-rules"]);
  }
  build(); style(); io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { panel.classList.add("is-in"); io.disconnect(); } }), { threshold: .12 }); io.observe(panel);
  return { update(n) { Object.assign(k, n); build(); style(); if ("reveal" in n && n.reveal !== panel.dataset.was) { panel.classList.remove("is-in"); void panel.offsetWidth; panel.classList.add("is-in"); } panel.dataset.was = k.reveal; }, destroy() { ac.abort(); io.disconnect(); panel.remove(); host.classList.remove("foot-host"); } };
}
