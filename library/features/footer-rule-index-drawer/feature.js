
// library/features/footer-rule-index-drawer/feature.js
// Our own build of the archive that hides under the rule at the foot of the page, as described in
// library/sources/sites/laxspace.yaml (study only: no code, copy, images or fonts of that site are used). The
// rule is a real button, and opening it grows the same element into a full-height panel of rows - one element
// family from hairline to archive, which is what makes the interaction read as one move. Row hover is left to
// blend-difference-row-wipe (the drawer only marks the rows), and the page supplies the entries.
export const defaults = {
  "rule-height": 7,                   // px of the closed rule
  "rule-colour": "#000000",
  "rule-width": 100,                 // % of the page width the closed rule spans
  "rule-hit-area": 40,              // px of invisible hit area around the rule, so a phone can reach the archive
  "panel-width": 660,               // px the panel grows to
  "panel-height": "full-height",    // | inset | capped
  "anchor-side": "clicked-side",    // | fixed-left | fixed-right | centred
  "open-time": 0.4,                 // s
  "content-delay": 0.15,            // s, rows fade after the panel starts
  "rows": 13,                       // how many rows the panel holds when `entries` is not supplied
  "entries": [],                    // the page's own rows: [{title, meta, kind}] - kind picks the dot colour
  "row-meta": "// {meta}",           // how the role line is wrapped
  "dot-size": 4,                    // px
  "dot-colours": "#d74848",         // first kind
  "dot-colour-dev": "#4242dd",     // second kind
  "blink-period": 1.2,              // s
  "row-hover": "difference-wipe",   // | colour-shift | none  (difference-wipe = the companion feature's job)
  "page-dim": true,                 // dim the rest of the page while the archive is open
  "close-button-tilt": true,        // the close control tilts on --rx/--ry under a perspective
  "open-by-keyboard": true,         // Enter opens it too
  "hide-rule-under": 0,             // 0 keeps the rule on phones (the template recommends keeping it, see notes)
  "edge-inset": 16,                 // px the rule sits in from both page edges
  "rule-lift": 0,                   // px the rule's hit area sits above the page foot (level it with edge words)
};

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const host = (root && root.nodeType === 1) ? root : document.body;
  const kindColour = (kind) => (kind === "dev" || kind === "code" ? k["dot-colour-dev"] : k["dot-colours"]);

  const rule = document.createElement("button");
  rule.className = "footer-rule";
  rule.type = "button";
  rule.setAttribute("aria-label", "Open the index");
  const panel = document.createElement("div");
  panel.className = "footer-index-panel";
  panel.hidden = true;
  const list = document.createElement("ul");
  list.className = "footer-index-list";
  const closeBtn = document.createElement("button");
  closeBtn.className = "footer-index-close";
  closeBtn.setAttribute("aria-label", "Close the index");
  closeBtn.textContent = "Close";
  panel.appendChild(list); panel.appendChild(closeBtn);

  const entries = () => (k["entries"] && k["entries"].length)
    ? k["entries"].slice(0, 40)
    : Array.from({ length: Math.max(3, Math.min(40, Math.round(k["rows"]))) },
      (_, i) => ({ title: "Entry " + String(i + 1).padStart(2, "0"), meta: "role", kind: i % 2 ? "dev" : "design" }));

  function buildRows() {
    list.textContent = "";
    const rowHover = k["row-hover"] === "difference-wipe" ? " row-wipe-target" : k["row-hover"] === "colour-shift" ? " row-colour-shift" : "";
    entries().forEach((e, i) => {
      const li = document.createElement("li");
      li.className = "footer-index-row" + rowHover;
      const dot = document.createElement("span");
      dot.className = "footer-index-dot";
      dot.style.setProperty("--dot", kindColour(e.kind));
      dot.style.animationDuration = k["blink-period"] + "s";
      dot.setAttribute("aria-hidden", "true");
      const t = document.createElement("span"); t.className = "footer-index-title"; t.textContent = e.title;
      const m = document.createElement("span"); m.className = "footer-index-meta";
      m.textContent = String(k["row-meta"]).replace("{meta}", e.meta || "").replace("{title}", e.title);
      li.append(dot, t, m);
      list.appendChild(li);
    });
  }

  function apply() {
    const s = host.style;
    s.setProperty("--rule-h", k["rule-height"] + "px");
    s.setProperty("--rule-w", k["rule-width"] + "%");
    s.setProperty("--rule-hit", k["rule-hit-area"] + "px");
    s.setProperty("--panel-w", k["panel-width"] + "px");
    s.setProperty("--open", k["open-time"] + "s");
    s.setProperty("--delay", k["content-delay"] + "s");
    s.setProperty("--rule-c", k["rule-colour"]);
    s.setProperty("--dot-size", k["dot-size"] + "px");
    s.setProperty("--blink", k["blink-period"] + "s");
    s.setProperty("--inset", k["edge-inset"] + "px");
    s.setProperty("--rule-lift", k["rule-lift"] + "px");
    rule.style.height = k["rule-hit-area"] + "px";
    rule.classList.toggle("footer-rule-hidden", innerWidth < k["hide-rule-under"]);
    panel.dataset.height = k["panel-height"];
    panel.dataset.inset = k["page-dim"] ? "dim" : "clear";
  }

  const listen = [];
  const L = (t, n, f, o) => { t.addEventListener(n, f, o); listen.push(() => t.removeEventListener(n, f, o)); };
  let open = false, last = 0;
  function setOpen(v, clientX) {
    open = v;
    if (v) {
      buildRows();
      const side = k["anchor-side"] === "clicked-side"
        ? (clientX != null && clientX < innerWidth / 2 ? "left" : "right")
        : k["anchor-side"] === "centred" ? "centre" : k["anchor-side"].replace("fixed-", "");
      panel.dataset.side = side;
      panel.hidden = false;
      host.classList.add("footer-index-open");
      requestAnimationFrame(() => { panel.classList.add("open"); });
      if (k["close-button-tilt"]) {
        const tilt = (e) => {
          const r = closeBtn.getBoundingClientRect();
          closeBtn.style.setProperty("--rx", ((e.clientY - r.top - r.height / 2) / r.height * -14) + "deg");
          closeBtn.style.setProperty("--ry", ((e.clientX - r.left - r.width / 2) / r.width * 14) + "deg");
        };
        L(panel, "pointermove", tilt);
      }
    } else {
      panel.classList.remove("open");
      host.classList.remove("footer-index-open");
      setTimeout(() => { panel.hidden = true; }, k["open-time"] * 1000);
    }
  }
  L(rule, "click", (e) => { if (open) setOpen(false); else setOpen(true, e.clientX); });
  if (k["open-by-keyboard"]) L(window, "keydown", (e) => {
    if (e.key === "Enter" && !e.repeat) { e.preventDefault(); setOpen(!open, innerWidth * 0.5); }
  });
  L(closeBtn, "click", () => setOpen(false));
  apply(); buildRows();
  host.appendChild(rule); host.appendChild(panel);
  if (k["hide-rule-under"]) L(window, "resize", () => apply());

  return {
    update(next) { Object.assign(k, next); apply(); buildRows(); },
    open: () => setOpen(true, innerWidth / 2),
    close: () => setOpen(false),
    isOpen: () => open,
    destroy() { listen.forEach(f => f()); rule.remove(); panel.remove(); },
  };
}
