// library/features/footer-rule-index-drawer/feature.js
//
// The thick rule along the foot of the page is a button. Opening it does not bring on a panel: the rule itself slides
// to the side you pressed, shortens, and stands up into a full-height index. Closing lays it down again. It is a real
// dialog: focus goes in and comes back, Escape and the page behind close it, and rows are links or buttons.
// No library. The idea is described in library/sources/sites/laxspace.yaml (study only); this code is ours.
import { reducedMotion } from "../../demo-kit/kit.js";

export const defaults = {
  "rule-height": 7, "rule-colour": "#000000", "rule-width": 100,   // px, colour, % of the host
  "rule-hit-area": 40, "rule-lift": 0, "edge-inset": 16,
  "rule-hover": 4,                  // px the rule fattens by under the pointer
  "panel-width": 660, "panel-height": "full-height",  // full-height | inset | capped
  "panel-colour": "var(--panel-bg, var(--rule-c))", "panel-ink": "var(--panel-ink, #fff)",
  "anchor-side": "clicked-side",    // clicked-side | fixed-left | fixed-right | centred
  "open-time": 0.75, "content-delay": 0.28, "row-stagger": 0.028,
  "entries": [], "rows": 0,         // entries: [{ title, meta, kind, href }]; rows > 0 shows only that many
  "row-meta": "{meta}", "row-size": 24,
  "number-rows": false,
  "dot-size": 8, "dot-colours": "#d74848", "dot-colour-dev": "#4242dd", "blink-period": 0,  // s, 0 = steady
  "row-hover": "invert",            // invert | shift | difference-wipe (leaves it to blend-difference-row-wipe) | none
  "page-dim": true, "dim": 0.5, "dim-colour": "var(--field, #cbcbcb)",
  "title": "Index",
  "close-button-tilt": true,
  "open-by-keyboard": true,         // "i" opens it when nothing else has focus
  "hide-rule-under": 0,
};

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs }, host = root && root.nodeType === 1 ? root : document.body, el = (t, c, a = {}) => { const e = document.createElement(t); if (c) e.className = c; for (const n in a) e.setAttribute(n, a[n]); return e; };
  const ac = new AbortController(), on = (t, n, f, o = {}) => t.addEventListener(n, f, { signal: ac.signal, ...o }); if (getComputedStyle(host).position === "static") host.style.position = "relative";
  const id = "fri-" + Math.random().toString(36).slice(2, 7), rule = el("button", "footer-rule", { type: "button", "aria-label": `Open the ${k.title.toLowerCase()}`, "aria-expanded": "false", "aria-controls": id }), veil = el("div", "footer-index-veil"), panel = el("div", "footer-index-panel", { id, role: "dialog", "aria-modal": "true", "aria-label": k.title }), list = el("ul", "footer-index-list"), close = el("button", "footer-index-close", { type: "button", "aria-label": "Close" });
  close.innerHTML = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3 3l14 14M17 3L3 17" stroke="currentColor" stroke-width="2" fill="none"/></svg>'; panel.append(close, list); panel.hidden = true; host.append(veil, rule, panel);
  let open = false, anims = [], sig = "", back = null, side = "right"; const fill = t => t.replace(/\{(\w+)\}/g, (_, n) => cur?.[n] ?? ""); let cur = null;
  function build() {
    const E = (k.entries || []).slice(0, k.rows > 0 ? k.rows : 80), s = JSON.stringify([E, k["row-meta"], k["number-rows"], k["row-hover"]]); if (s === sig) return; sig = s;
    list.replaceChildren(...E.map((e, i) => { cur = e; const li = el("li", "footer-index-row" + (k["row-hover"] === "difference-wipe" ? " row-wipe-target" : "")), a = el(e.href ? "a" : "button", "footer-index-hit", e.href ? { href: e.href } : { type: "button" }); li.style.setProperty("--i", i); const dot = el("span", "footer-index-dot", { "aria-hidden": "true" }); dot.style.setProperty("--dot", /dev|code/.test(e.kind || "") ? k["dot-colour-dev"] : k["dot-colours"]); const t = el("span", "footer-index-title"), m = el("span", "footer-index-meta"); t.textContent = (k["number-rows"] ? String(i + 1).padStart(2, "0") + "  " : "") + e.title; m.textContent = fill(k["row-meta"]); a.append(dot, t, m); a.addEventListener("click", ev => { const go = host.dispatchEvent(new CustomEvent("index:pick", { bubbles: true, cancelable: true, detail: { index: i, entry: e } })); if (!go) ev.preventDefault(); else if (e.href) set(false); }); li.append(a); return li; }));
  }
  function apply() { const s = (n, v) => host.style.setProperty(n, v); s("--rule-h", k["rule-height"] + "px"); s("--rule-w", k["rule-width"] + "%"); s("--rule-hit", Math.max(44, k["rule-hit-area"]) + "px"); s("--rule-grow", k["rule-hover"] + "px"); s("--panel-w", k["panel-width"] + "px"); s("--rule-c", k["rule-colour"]); s("--fri-bg", k["panel-colour"]); s("--fri-ink", k["panel-ink"]); s("--fri-row", k["row-size"] + "px"); s("--dot-size", k["dot-size"] + "px"); s("--blink", k["blink-period"] + "s"); s("--inset", k["edge-inset"] + "px"); s("--rule-lift", k["rule-lift"] + "px"); s("--fri-delay", k["content-delay"] + "s"); s("--fri-stag", k["row-stagger"] + "s"); s("--fri-dim", k["page-dim"] ? k.dim : 0); s("--fri-dimc", k["dim-colour"]); panel.dataset.height = k["panel-height"]; panel.dataset.hover = k["row-hover"]; rule.hidden = innerWidth < k["hide-rule-under"]; panel.toggleAttribute("data-blink", k["blink-period"] > 0); build(); }
  // the panel's clip is animated from exactly where the rule lies to the whole panel: lie, slide, stand
  function frames() { const r = panel.getBoundingClientRect(), q = rule.getBoundingClientRect(), vis = { l: q.left + (q.width - q.width * k["rule-width"] / 100) / 2, w: q.width * k["rule-width"] / 100, y: q.top + q.height / 2, h: k["rule-height"] }, ins = (t, rg, b, l) => `inset(${t.toFixed(1)}px ${rg.toFixed(1)}px ${b.toFixed(1)}px ${l.toFixed(1)}px)`, t = vis.y - vis.h / 2 - r.top, b = r.bottom - vis.y - vis.h / 2; return [ins(t, r.right - vis.l - vis.w, b, vis.l - r.left), ins(t, 0, b, 0), ins(0, 0, 0, 0)]; }
  function set(v, x = null) {
    if (v === open) return; open = v; const ms = reducedMotion ? 1 : Math.max(50, k["open-time"] * 1000); anims.forEach(a => a.cancel()); anims = []; rule.setAttribute("aria-expanded", String(v));
    if (v) { side = k["anchor-side"] === "clicked-side" ? x !== null && x < host.getBoundingClientRect().left + host.clientWidth / 2 ? "left" : "right" : k["anchor-side"] === "centred" ? "centre" : k["anchor-side"].replace("fixed-", ""); panel.dataset.side = side; panel.hidden = false; const f = frames(); host.classList.add("footer-index-open"); rule.style.visibility = "hidden"; anims.push(panel.animate([{ clipPath: f[0], easing: "cubic-bezier(.65,0,.25,1)" }, { clipPath: f[1], offset: .42, easing: "cubic-bezier(.16,1,.3,1)" }, { clipPath: f[2] }], { duration: ms, fill: "both" })); panel.classList.add("open"); back = document.activeElement; list.scrollTop = 0; close.focus({ preventScroll: true }); }
    else { const f = frames(); panel.classList.remove("open"); host.classList.remove("footer-index-open"); const a = panel.animate([{ clipPath: f[2], easing: "cubic-bezier(.6,0,.2,1)" }, { clipPath: f[1], offset: .55, easing: "cubic-bezier(.5,0,.2,1)" }, { clipPath: f[0] }], { duration: ms * .8, fill: "both" }); anims.push(a); a.onfinish = () => { panel.hidden = true; rule.style.visibility = ""; a.cancel(); if (back && (document.activeElement === document.body || panel.contains(document.activeElement))) (back === document.body ? rule : back).focus?.({ preventScroll: true }); }; }
    host.dispatchEvent(new CustomEvent("index:toggle", { bubbles: true, detail: { open: v } }));
  }
  on(rule, "click", e => set(true, e.detail ? e.clientX : null)); on(close, "click", () => set(false)); on(veil, "click", () => set(false));
  on(window, "keydown", e => { if (open) { if (e.key === "Escape") { e.preventDefault(); set(false); } else if (e.key === "Tab") { const f = [...panel.querySelectorAll("button,a[href]")], i = f.indexOf(document.activeElement); if (e.shiftKey && i <= 0) { e.preventDefault(); f.at(-1).focus(); } else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); } } else if (e.key === "ArrowDown" || e.key === "ArrowUp") { const f = [...list.querySelectorAll(".footer-index-hit")], i = f.indexOf(document.activeElement); e.preventDefault(); f[(i + (e.key === "ArrowDown" ? 1 : -1) + f.length) % f.length]?.focus(); } } else if (k["open-by-keyboard"] && e.key === "i" && !e.metaKey && !e.ctrlKey && !e.altKey && document.activeElement === document.body) set(true); });
  on(panel, "pointermove", e => { if (!k["close-button-tilt"] || reducedMotion) return; const r = close.getBoundingClientRect(), d = Math.hypot(e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2), n = Math.max(0, 1 - d / 160); close.style.rotate = (n * 90).toFixed(1) + "deg"; }); on(window, "resize", apply); apply();
  return { update(n) { Object.assign(k, n); apply(); }, open: (x = null) => set(true, x), close: () => set(false), isOpen: () => open, destroy() { ac.abort(); anims.forEach(a => a.cancel()); rule.remove(); panel.remove(); veil.remove(); host.classList.remove("footer-index-open"); } };
}
