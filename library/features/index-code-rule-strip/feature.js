// library/features/index-code-rule-strip/feature.js
// The line of codes a printed sheet carries in its margin, kept honest: tokens resolve to real values (the date, the
// time, the scroll, the strip's own number) and changing figures roll like a counter. The rule draws, then the codes
// set themselves letter by letter. Takes its colour from where it sits. Our own build after the print furniture read in
// library/sources/sites/wixtransparent.yaml (study only). No library.
import { reducedMotion } from "../../demo-kit/kit.js";

export const defaults = {
  targets: "[data-index-row]",           // each row may carry its own codes in data-codes="A | B | {time}"
  codes: ["{n}", "{date}", "{time}", "{scroll}%"], // tokens: {n} {date} {iso} {year} {time} {seconds} {scroll} {vw} {section}
  "item-count": 0,                       // 0 = all
  "font-size": 14, tracking: 0, case: "none", // | upper | lower
  "figures": "tabular",                  // | proportional
  face: "", weight: 500,
  colour: "", opacity: 1,
  "accent-item": -1, "accent-colour": "",
  "item-gap": 24, "separator-glyph": "none", // | square | slash | dot | rule
  "rule-above": true, "rule-below": false, "rule-width": 1, "rule-style": "solid", "dash-length": 2, "dash-gap": 4, "rule-colour": "",
  pad: 0.7,                              // em between rule and codes
  align: "spread-edges",                 // | left-edge | centred | columns (every strip shares the same column starts)
  "live-figures": "roll",                // | cut
  reveal: "rule-then-set",               // | fade | none
  "reveal-seconds": 0.9,
  "pad-number": 3,                       // digits of {n}
  "phone-items": 2,                      // how many codes a phone keeps
  sticky: "none",                        // | top: the strip holds the top of the window until its section has passed
};
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"], two = n => String(n).padStart(2, "0"), SEP = { square: "", slash: "/", dot: "·", rule: "" };

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs }, host = root?.nodeType === 1 ? root : document.body, cls = "index-code-rule-strip"; let rows = [], made = [], items = [], io = null, timer = 0, raf = 0, dead = false;
  function find() { rows = host.matches(k.targets) ? [host] : [...host.querySelectorAll(k.targets)]; if (!rows.length) { const r = document.createElement("div"); r.dataset.indexRow = ""; host.append(r); rows = [r]; made.push(r); } rows.forEach(r => { r.dataset.was ??= r.innerHTML; }); }
  function value(t, n, row) { const d = new Date(); return t.replace(/\{(\w+)\}/g, (m, key) => ({ n: () => String(n + 1).padStart(k["pad-number"], "0"), date: () => `${two(d.getDate())} ${MON[d.getMonth()]} ${d.getFullYear()}`, iso: () => d.toISOString().slice(0, 10), year: () => d.getFullYear(), time: () => `${two(d.getHours())}:${two(d.getMinutes())}`, seconds: () => `${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}`, scroll: () => two(Math.round(100 * scrollY / Math.max(1, document.documentElement.scrollHeight - innerHeight))), vw: () => innerWidth, section: () => row.closest("section, article")?.getAttribute("aria-label") || row.closest("section, article")?.id || "" })[key]?.() ?? m); }
  function build() {
    io?.disconnect(); clearInterval(timer); items = []; const phone = innerWidth <= 700;
    io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add("is-in"); io.unobserve(e.target); } }), { threshold: .2 });
    rows.forEach((row, n) => {
      const p = (a, b) => row.style.setProperty(a, b); row.classList.add(cls); Object.assign(row.dataset, { align: k.align, reveal: reducedMotion ? "none" : k.reveal, sticky: k.sticky }); p("--fs", k["font-size"] + "px"); p("--tr", k.tracking + "em"); p("--case", { upper: "uppercase", lower: "lowercase" }[k.case] || "none"); p("--num", k.figures === "tabular" ? "tabular-nums" : "normal"); p("--ff", k.face || "inherit"); p("--fw", k.weight); p("--op", k.opacity); p("--gapx", k["item-gap"] + "px"); p("--rw", k["rule-width"] + "px"); p("--rc", k["rule-colour"] || "currentColor"); p("--pad", k.pad + "em"); p("--acc", k["accent-colour"] || "currentColor"); p("--ms", k["reveal-seconds"] + "s"); p("--ri", k["rule-style"] === "dashed" ? `repeating-linear-gradient(90deg, var(--rc) 0 ${k["dash-length"]}px, transparent ${k["dash-length"]}px ${k["dash-length"] + k["dash-gap"]}px)` : "linear-gradient(var(--rc), var(--rc))"); row.style.color = k.colour || "";
      let list = row.dataset.codes ? row.dataset.codes.split("|").map(s => s.trim()) : Array.isArray(k.codes) ? k.codes : String(k.codes).split("|").map(s => s.trim()); if (k["item-count"] > 0) list = list.slice(0, k["item-count"]); if (phone && k["phone-items"] > 0) list = list.slice(0, k["phone-items"]); p("--n", list.length);
      const line = document.createElement("div"); line.className = "icr-line"; list.forEach((t, i) => { if (i && k["separator-glyph"] !== "none") { const s = document.createElement("i"); s.className = "icr-sep"; s.dataset.glyph = k["separator-glyph"]; s.textContent = SEP[k["separator-glyph"]]; s.setAttribute("aria-hidden", "true"); line.append(s); } const el = document.createElement("span"); el.className = "icr-item"; el.toggleAttribute("data-accent", i === k["accent-item"]); el.style.setProperty("--i", i); line.append(el); const it = { el, t, n, row, live: /\{(time|seconds|scroll|vw)\}/.test(t), was: null }; items.push(it); set(it); });
      row.replaceChildren(...[k["rule-above"] && bar("above"), line, k["rule-below"] && bar("below")].filter(Boolean)); row.classList.toggle("is-in", row.classList.contains("is-in") || row.dataset.reveal === "none"); io.observe(row);
    });
    if (items.some(i => /\{(time|seconds)\}/.test(i.t))) timer = setInterval(tick, 1000);
  }
  function bar(s) { const i = document.createElement("i"); i.className = "icr-rule"; i.dataset.side = s; i.setAttribute("aria-hidden", "true"); return i; }
  function set(it) {
    const v = String(value(it.t, it.n, it.row)); if (v === it.was) return; const old = it.was; it.was = v;
    if (old == null || old.length !== v.length) { let c = 0; it.el.replaceChildren(...v.split(/(\s+)/).map(w => { if (/^\s+$/.test(w)) { c += w.length; return document.createTextNode(" "); } const b = document.createElement("span"); b.className = "icr-word"; for (const ch of w) { const s = document.createElement("span"); s.className = "icr-ch"; s.style.setProperty("--c", c++); const q = document.createElement("span"); q.textContent = ch; s.append(q); b.append(s); } return b; })); it.el.setAttribute("aria-label", v); it.el.setAttribute("role", "text"); return; }
    const chs = [...it.el.querySelectorAll(".icr-ch")]; let j = 0; for (let i = 0; i < v.length; i++) { if (/\s/.test(v[i])) continue; const s = chs[j++]; if (!s || v[i] === old[i]) continue; const q = s.lastElementChild; if (reducedMotion || k["live-figures"] === "cut") { q.textContent = v[i]; continue; } s.querySelectorAll(".out").forEach(o => o.remove()); const out = q.cloneNode(true); out.className = "out"; s.prepend(out); q.textContent = v[i]; q.animate([{ translate: "0 105%" }, { translate: "0 0" }], { duration: 420, easing: "cubic-bezier(.16,1,.3,1)" }); out.animate([{ translate: "0 0" }, { translate: "0 -105%" }], { duration: 420, easing: "cubic-bezier(.16,1,.3,1)" }).onfinish = () => out.remove(); } it.el.setAttribute("aria-label", v);
  }
  const tick = () => items.forEach(i => i.live && set(i)), onScroll = () => { raf ||= requestAnimationFrame(() => { raf = 0; if (!dead) tick(); }); }, onResize = () => build();
  find(); build(); addEventListener("scroll", onScroll, { passive: true }); addEventListener("resize", onResize);
  return { get rows() { return rows; }, replay() { rows.forEach(r => { r.classList.remove("is-in"); void r.offsetWidth; r.classList.add("is-in"); }); }, update(next = {}) { const re = "reveal" in next && next.reveal !== k.reveal; Object.assign(k, next); build(); if (re) this.replay(); }, destroy() { dead = true; clearInterval(timer); io.disconnect(); removeEventListener("scroll", onScroll); removeEventListener("resize", onResize); rows.forEach(r => { r.innerHTML = r.dataset.was; r.classList.remove(cls, "is-in"); r.removeAttribute("style"); }); made.forEach(m => m.remove()); } };
}
