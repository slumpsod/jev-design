// library/features/hairline-letter-tile-grid/feature.js
// A plate of ruled cells, one glyph to a cell, as on a type specimen. Hairlines never double; paper, ink, accent and
// gradient cells follow a pattern; a cell can hold a cut-out or a keyed clip that breaks out over its neighbours when the
// cell is hovered, focused or tapped. The rules draw themselves in, then the glyphs rise behind them.
// Our own build of the letter plate read in library/sources/sites/wixtransparent.yaml (study only). No library.
import { reducedMotion } from "../../demo-kit/kit.js";

export const defaults = {
  columns: 6, rows: 0, "phone-columns": 3,  // rows 0 = as many as the tiles need
  tiles: [],                             // [{ letter, label, detail, image, href, fill }]; or plain letters below
  letters: "ABCDEF",
  "cell-ratio": "1 / 1",
  "hairline-width": 1, "hairline-colour": "", "hairline-style": "solid", // "" = the text colour; | dashed | none
  "fill-pattern": "all-paper",           // | checker | all-ink | one-accent | authored-list
  "fill-pattern-list": "",               // L paper, D ink, A accent, G gradient
  "paper-colour": "#ffffff", "ink-colour": "#1b1b1b", "accent-colour": "#9eff00",
  "gradient-top": "#ffe3f2", "gradient-bottom": "#c2e6b6", "gradient-angle": 180,
  "letter-size": 70,                     // percent of the cell
  "letter-face": "", "letter-weight": 500, "letter-case": "as-set", // | upper | lower
  "letter-y": 0,                         // percent the glyph is nudged by, for faces that sit high or low
  "label-size": 14,
  "object-size": 120,                    // percent of the cell a tile's picture grows to
  "object-mode": "on-hover",             // | always | with-letter (the letter stays) | none
  "object-tilt": 8,                      // degrees a picture leans toward the pointer
  "hover-mode": "invert-cell",           // | accent-cell | metrics (the drawn guide lines) | none
  "crosshair-marks": true, "crosshair-size": 11, "crosshair-corner": "joints", // | outer | none
  gap: 0,
  reveal: "rules-then-glyphs",           // | cells-stagger | wipe | none
  "reveal-seconds": 1.1,
  "auto-cycle": 0,                       // seconds; an idle plate opens its picture tiles in turn, 0 = never
};
let uid = 0;
export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs }, host = root?.nodeType === 1 ? root : document.body, cls = "hairline-letter-tile-grid"; host.classList.add(cls);
  const given = [...host.querySelectorAll("[data-tile]")].map(el => ({ el, letter: el.dataset.letter || el.textContent.trim().slice(0, 1), label: el.dataset.label, image: el.dataset.image, fill: el.dataset.fill }));
  let ac = new AbortController(), cells = [], timer = 0, io = null, seen = false, cols = 1; const own = given.length > 0;
  const tiles = () => k.tiles.length ? k.tiles : own ? given : [...String(k.letters).replace(/\s/g, "")].map(letter => ({ letter }));
  const fillOf = (i, c, t) => t.fill || ({ "all-paper": "L", "all-ink": "D", "one-accent": i === 0 ? "A" : "L", checker: (Math.floor(i / c) + i % c) % 2 ? "D" : "L", "authored-list": k["fill-pattern-list"][i] || "L" })[k["fill-pattern"]] || "L";
  function build() {
    ac.abort(); ac = new AbortController(); clearInterval(timer); const on = { signal: ac.signal }, p = (n, v) => host.style.setProperty(n, v); cols = Math.max(1, Math.round(innerWidth <= 720 ? k["phone-columns"] : k.columns));
    p("--cols", cols); p("--ratio", k["cell-ratio"]); p("--rw", k["hairline-style"] === "none" ? "0px" : k["hairline-width"] + "px"); p("--rule", k["hairline-colour"] || "currentColor"); p("--ls", k["letter-size"]); p("--lw", k["letter-weight"]); p("--ly", k["letter-y"] + "%"); p("--lab", k["label-size"] + "px"); p("--os", k["object-size"] + "%"); p("--gap", k.gap + "px"); p("--ms", k["reveal-seconds"] + "s"); p("--cross", k["crosshair-size"] + "px"); p("--ga", k["gradient-angle"] + "deg"); p("--gt", k["gradient-top"]); p("--gb", k["gradient-bottom"]); p("--face", k["letter-face"] || "var(--font-display, inherit)"); p("--case", { upper: "uppercase", lower: "lowercase" }[k["letter-case"]] || "none");
    Object.assign(host.dataset, { rules: k["hairline-style"], hover: k["hover-mode"], object: k["object-mode"], reveal: reducedMotion ? "none" : k.reveal, cross: k["crosshair-marks"] ? k["crosshair-corner"] : "none" });
    let list = tiles(); if (k.rows > 0) list = list.slice(0, cols * Math.round(k.rows)); cells = []; const frag = document.createDocumentFragment(), tail = (cols - list.length % cols) % cols;
    [...list, ...Array.from({ length: tail }, () => null)].forEach((t, i) => {
      const el = document.createElement(!t ? "div" : t.href ? "a" : t.image ? "button" : "div"); el.className = "hlk-cell"; if (t?.href) el.href = t.href; if (el.tagName === "BUTTON") { el.type = "button"; el.setAttribute("aria-expanded", "false"); } el.style.setProperty("--i", i); el.style.setProperty("--c", i % cols); el.style.setProperty("--r", Math.floor(i / cols)); frag.append(el); if (!t) { el.dataset.blank = ""; return; }
      const f = fillOf(i, cols, t), D = f === "D"; el.dataset.fill = f; el.style.setProperty("--bg", D ? k["ink-colour"] : f === "A" ? k["accent-colour"] : k["paper-colour"]); el.style.setProperty("--fg", D ? k["paper-colour"] : k["ink-colour"]); el.style.setProperty("--acc", k["accent-colour"]);
      el.innerHTML = `<span class="hlk-glyph"><span></span></span>${t.label ? `<span class="hlk-label"></span>` : ""}${k["hover-mode"] === "metrics" ? `<i class="hlk-metric" aria-hidden="true"></i>` : ""}${t.image && k["object-mode"] !== "none" ? `<img class="hlk-object" alt="" loading="lazy">` : ""}<i class="hlk-cross" aria-hidden="true"></i>`; el.querySelector(".hlk-glyph span").textContent = t.letter; if (t.label) el.querySelector(".hlk-label").textContent = t.label; const im = el.querySelector("img"); if (im) im.src = t.image; if (t.label) el.setAttribute("aria-label", `${t.letter}, ${t.label}`);
      const c = { el, t, im }; cells.push(c); if (!im && k["hover-mode"] === "none") return;
      el.addEventListener("pointerenter", e => { if (e.pointerType !== "touch") open(c); }, on); el.addEventListener("pointerleave", e => { if (e.pointerType !== "touch") open(null); }, on); el.addEventListener("focus", () => el.matches(":focus-visible") && open(c), on); el.addEventListener("blur", () => open(null), on); el.addEventListener("click", e => { if (!t.href) e.preventDefault(); if (e.pointerType === "touch" || e.detail === 0) open(el.classList.contains("is-open") ? null : c); }, on);
      el.addEventListener("pointermove", e => { if (!im || reducedMotion) return; const r = el.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - .5, y = (e.clientY - r.top) / r.height - .5; im.style.setProperty("--rot", x * k["object-tilt"] * 2 + "deg"); im.style.setProperty("--mx", x * 14 + "%"); im.style.setProperty("--my", y * 14 + "%"); }, on);
    });
    host.replaceChildren(frag); host.classList.toggle("is-in", seen || host.dataset.reveal === "none");
    if (k["auto-cycle"] > 0 && !reducedMotion) { let n = 0; timer = setInterval(() => { const pics = cells.filter(c => c.im); if (!pics.length || host.matches(":hover, :focus-within") || !host.classList.contains("is-in")) return; open(pics[n++ % pics.length]); }, k["auto-cycle"] * 1000); }
  }
  function open(c) { cells.forEach(q => { const o = q === c; q.el.classList.toggle("is-open", o); if (q.el.hasAttribute("aria-expanded")) q.el.setAttribute("aria-expanded", o); }); host.dispatchEvent(new CustomEvent("tile:open", { bubbles: true, detail: { index: c ? cells.indexOf(c) : -1, tile: c?.t || null } })); }
  build();
  io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { seen = true; host.classList.add("is-in"); io.disconnect(); } }, { threshold: .15 }); io.observe(host);
  let w = innerWidth; const rz = () => { const c = Math.round(innerWidth <= 720 ? k["phone-columns"] : k.columns); if (innerWidth !== w && c !== cols) build(); w = innerWidth; }; addEventListener("resize", rz);
  return { get cells() { return cells; }, open(i) { open(cells[i] || null); }, replay() { host.classList.remove("is-in"); void host.offsetWidth; host.classList.add("is-in"); }, update(next = {}) { const r = "reveal" in next && next.reveal !== k.reveal; Object.assign(k, next); build(); if (r) this.replay(); }, destroy() { ac.abort(); clearInterval(timer); io.disconnect(); removeEventListener("resize", rz); host.replaceChildren(...given.map(g => g.el)); host.classList.remove(cls, "is-in"); host.removeAttribute("style"); } };
}
