// library/features/index-code-rule-strip/feature.js
// Our own build of the print furniture recorded in library/sources/sites/wixtransparent.yaml (study only - none of
// that site's codes, copy or code are used): one row of index codes at label size, tabular figures, small square
// separators, a hairline rule above (dashed below where the design asks), one item allowed the accent. Text and
// two background layers only - no library, matching the YAML's empty `needs:`.
export const defaults = {
  codes: ["001 A", "02DEC2026", "BERN", "2026"],
  "item-count": 4,
  "font-size": 13,                     // px at label size
  tracking: 0.1,                       // em
  "case": "upper",                     // | none | lower
  "mono-figures": true,
  "mono-face": null,                   // null = the page's --font-mono
  colour: null,                        // null = currentColor, so the row inverts with the ground
  opacity: 1,
  "accent-item": -1,                   // index of the one item allowed the accent, -1 = none
  "accent-colour": null,               // null = the page accent (--accent)
  "item-gap": 20,
  "separator-glyph": "square",         // | none | slash | dot
  "rule-above": true,
  "rule-below": false,
  "rule-width": 1,
  "rule-style": "solid",                // | dashed
  "dash-length": 2,
  "dash-gap": 4,
  "rule-colour": null,                 // null = currentColor at 50%
  place: "under-heading",              // | spread-top | spread-bottom | beside-grid | footer-row
  align: "spread-edges",                // | left-edge | centred
  "invert-with-ground": true,
  "live-values": false,                // fold a real date or counter in, formatted once at load
  reveal: "none",                      // | fade | letter-crawl
  "clear-from-objects": true,
};

const num = (v, d = 0) => (typeof v === "number" && isFinite(v) ? v : (parseFloat(v) || d));
const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

function stamp(now = new Date()) {                       // one live value, folded in once, never a running clock
  const d = String(now.getDate()).padStart(2, "0");
  return `${d}${MONTHS[now.getMonth()]}${String(now.getFullYear()).slice(-4)}`;
}
function live(codes) {
  return codes.map((c, i) => String(c)
    .replace(/\{date\}/g, stamp())
    .replace(/\{n\}/g, String(i + 1).padStart(3, "0")));
}

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const host = (root && root.nodeType === 1) ? root : document.body;
  const cls = "index-code-rule-strip";

  const rows = (host.classList && host.classList.contains(cls)) ? [host] : Array.from(host.querySelectorAll("[data-index-row]"));
  if (!rows.length) {                                   // nothing authored: one row in the host
    const row = document.createElement("div");
    row.className = cls;
    host.appendChild(row); rows.push(row);
  }
  const made = rows.filter((r) => !r.dataset.indexRow && !r.classList.contains(cls + "-authored") && r.parentNode === host && r.classList.contains(cls));

  let built = [];
  function build(row) {
    row.replaceChildren();          // codes arrive from knobs; any markup in the row is the no-JS fallback
    let items = Array.isArray(k.codes) ? k.codes.slice() : String(k.codes || "").split("|");
    if (k["live-values"]) items = live(items);
    const want = Math.max(0, Math.round(num(k["item-count"], items.length) || items.length));
    if (want && items.length > want) items = items.slice(0, want);
    for (let i = 0; i < items.length; i++) {
      if (i) {
        if (k["separator-glyph"] !== "none") {
          const s = document.createElement("span");
          s.className = "icr-sep" + (k["separator-glyph"] === "slash" ? " icr-sep-slash" : k["separator-glyph"] === "dot" ? " icr-sep-dot" : "");
          s.textContent = k["separator-glyph"] === "slash" ? "/" : k["separator-glyph"] === "dot" ? "\u00b7" : "";
          s.setAttribute("aria-hidden", "true");
          row.appendChild(s);
        }
      }
      const it = document.createElement("span");
      it.className = "icr-item" + (i === num(k["accent-item"], -1) ? " icr-accent" : "");
      it.textContent = items[i];
      row.appendChild(it);
    }
    for (const side of [["above", k["rule-above"]], ["below", k["rule-below"]]]) {
      if (!side[1] || k["rule-style"] !== "dashed") continue;
      const r = document.createElement("span");
      r.className = "icr-rule icr-rule-" + side[0];
      r.setAttribute("aria-hidden", "true");
      if (side[0] === "above") row.prepend(r); else row.appendChild(r);
    }
    built.push(row);
  }
  rows.forEach(build);

  function apply() {
    for (const row of built) {
      row.classList.add(cls);
      row.classList.add(cls + "-" + String(k.place));
      if (!k["clear-from-objects"]) row.classList.remove(cls + "-clear");
      else row.classList.add(cls + "-clear");
      row.style.display = "flex";
      row.style.flexWrap = "wrap";
      row.style.gap = num(k["item-gap"], 20) + "px";
      row.style.justifyContent = k.align === "spread-edges" ? "space-between"
        : k.align === "centred" ? "center" : "flex-start";
      row.style.alignItems = "center";
      row.style.fontSize = num(k["font-size"], 13) + "px";
      row.style.letterSpacing = num(k.tracking, 0.1) + "em";
      row.style.textTransform = k["case"] === "upper" ? "uppercase" : k["case"] === "lower" ? "lowercase" : "none";
      row.style.fontFamily = k["mono-face"] || "var(--font-mono, ui-monospace, monospace)";
      row.style.fontVariantNumbers = k["mono-figures"] ? "tabular-nums" : "normal";
      row.style.opacity = String(Math.min(1, Math.max(0, num(k.opacity, 1))));
      row.style.color = k.colour || "";                                   // null = currentColor: inverts with the ground
      row.style.setProperty("--icr-rule", k["rule-colour"] || "color-mix(in srgb, currentColor 50%, transparent)");
      row.style.setProperty("--icr-accent", k["accent-colour"] || "var(--accent, currentColor)");
      const w = Math.max(1, Math.round(num(k["rule-width"], 1)));
      const dash = `repeating-linear-gradient(90deg, var(--icr-rule) 0 ${num(k["dash-length"], 2)}px, transparent ${num(k["dash-length"], 2)}px ${num(k["dash-length"], 2) + num(k["dash-gap"], 4)}px)`;
      row.style.setProperty("--icr-dash", dash);
      row.style.borderTopWidth = k["rule-above"] && k["rule-style"] === "solid" ? w + "px" : "0";
      row.style.borderBottomWidth = k["rule-below"] && k["rule-style"] === "solid" ? w + "px" : "0";
      row.style.borderTopColor = "var(--icr-rule)";
      row.style.borderBottomColor = "var(--icr-rule)";
    }
    if (k["reveal"] === "fade") for (const row of built) row.classList.add("icr-fade");
    else if (k["reveal"] === "letter-crawl") for (const row of built) row.classList.add("icr-crawl");
  }
  apply();

  const io = new IntersectionObserver((es) => {
    if (!es.some((e) => e.isIntersecting)) return;
    for (const row of built) row.classList.remove("icr-fade", "icr-crawl");
    io.disconnect();
  }, { threshold: 0.1 });
  for (const row of built) io.observe(row);

  const rz = () => apply();
  window.addEventListener("resize", rz);

  const handle = {
    update(next = {}) { Object.assign(k, next); rows.forEach(build); apply(); return { ...k }; },
    destroy() {
      window.removeEventListener("resize", rz); io.disconnect();
      for (const row of built) row.querySelectorAll(".icr-item, .icr-sep, .icr-rule").forEach((n) => n.remove());
      made.forEach((m) => m.remove());
      rows.forEach((r) => { r.classList.remove(cls, cls + "-" + k.place, cls + "-clear"); r.style.cssText = ""; });
    },
    state: () => ({ rows: built.length, items: built.reduce((n, r) => n + r.querySelectorAll(".icr-item").length, 0) }),
  };
  return handle;
}
