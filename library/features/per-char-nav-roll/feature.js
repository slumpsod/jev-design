// library/features/per-char-nav-roll/feature.js
// Letters roll out of their own little windows one after another while a second copy rolls in, and a dot pops beside
// the word. Plain DOM and CSS transitions. Described in library/sources/sites/k95.yaml (study only); code ours.
export const defaults = {
  "targets": "a", "split": "char",        // char | word
  "stagger": 40, "max-delay": 320, "roll-time": 380, "roll-ease": "cubic-bezier(.65,0,.35,1)", "direction": "up", // up | down | alternate
  "travel": 100, "window-height": 1.1, "weight-swap": 0, "swap-colour": "", // the second copy's weight and colour; 0 and empty keep the first's
  "active-dot": "on-hover-and-current",   // on-hover-and-current | on-current | none
  "dot-size": 12, "dot-colour": "currentColor", "dot-place": "left", // left | right | below
  "dim-others": false,
};
export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs }, host = root?.nodeType === 1 ? root : document.body, items = [];
  function dress(el) {
    const label = el.dataset.roll ?? (el.dataset.roll = el.textContent.trim()), parts = k.split === "word" ? label.split(/(\s+)/) : [...label], n = parts.length, st = Math.min(k.stagger, k["max-delay"] / Math.max(1, n)); el.classList.add("char-roll"); el.setAttribute("aria-label", label); el.replaceChildren();
    const line = document.createElement("span"); line.className = "cr-line"; line.setAttribute("aria-hidden", "true");
    parts.forEach((ch, i) => { const w = document.createElement("span"); w.className = "cr-win"; w.style.setProperty("--i", Math.round(i * st) + "ms"); const up = k.direction === "up" || (k.direction === "alternate" && i % 2 === 0) ? -1 : 1; w.style.setProperty("--d", up * k.travel + "%"); for (const c of ["cr-a", "cr-b"]) { const s = document.createElement("span"); s.className = c; s.textContent = ch.trim() ? ch : "\u00a0"; w.append(s); } line.append(w); });
    const dot = document.createElement("i"); dot.className = "cr-dot"; el.append(line, dot); items.push(el);
  }
  function build() { items.length = 0; host.querySelectorAll(k.targets).forEach(dress); host.classList.toggle("cr-dims", k["dim-others"]); host.dataset.crDot = k["active-dot"]; host.dataset.crPlace = k["dot-place"]; for (const [n, v] of [["time", k["roll-time"] + "ms"], ["ease", k["roll-ease"]], ["h", k["window-height"] + "em"], ["dot", k["dot-size"] + "px"], ["dotc", k["dot-colour"]], ["wght", k["weight-swap"] || "inherit"], ["swap", k["swap-colour"] || "inherit"]]) host.style.setProperty("--cr-" + n, v); }
  build(); return { ok: true, items, roll(el, on = true) { el.classList.toggle("is-rolled", on); }, update(n) { Object.assign(k, n); build(); }, destroy() { items.forEach((e) => { e.textContent = e.dataset.roll; e.classList.remove("char-roll", "is-rolled"); e.removeAttribute("aria-label"); }); host.classList.remove("cr-dims"); } };
}
