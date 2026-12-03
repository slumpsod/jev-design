// library/features/pinned-corner-chrome/feature.js
// Our own DOM fixture after reading the pinned corner blocks in workspace/probe/landonorris/ (study only - none of
// that site's markup, marks, copy or fonts are used). Pure DOM + CSS custom properties: nothing here needs a
// library, and the blocks read their colours from the section state the palette scrub writes.
import { reducedMotion, coarsePointer } from "../../demo-kit/kit.js";

export const defaults = {
  blocks: ["wordmark", "monogram", "control-pair", "info-card"],
  corners: { "wordmark": "top-left", "monogram": "top-centre", "control-pair": "top-right", "info-card": "bottom-left" },
  "monogram-mark": "twin-strokes",   // | notched-frame
  inset: 24,                          // px, one shared inset for every corner (clamped by CSS)
  "wordmark": ["Name", "Surname"],    // 1-3 stacked lines; the only display type in the chrome
  "wordmark-lines": 2,
  "wordmark-size": 44,                // px at desktop; CSS clamps it down on phones
  "wordmark-tone": "ink",             // | muted - the pinned mark sits nearer the ground than the ink
  "control-pair": "accent-fill-plus-outline",   // | both-outline | single-outline
  "pill-labels": { primary: "Store", secondary: "Menu" },
  "pill-icon": true,                  // a tiny glyph inside the filled pill
  "card-notch-size": 18,              // px of the cut corner the caption sits on
  "card-width": 210,
  "card-lines": { title: "Next fixture", lines: ["Team", "Since 2019"] },
  "card-mark": null,                  // an inline SVG path string (our own line art), or null
  "card-rules": 2,                    // hairline rules inside the card
  "invert-with-section": true,        // colours follow --ink/--ground; false = fixed colours
  "accent-on-card": false,            // the card wearing the page's single accent border
  "unpin-at": 1,                      // scroll fraction where the chrome becomes an ordinary header (1 = never)
  "hit-area": 40,                     // px minimum touch/click target for the pills
  "clear-band": 140,                  // px of clear space reserved under the top blocks
  "chrome-shape": "corner-blocks",    // | full-width-bar - one opaque bar across the top of the page
  "bar-height": 72,                   // px; 80px at the desktop breakpoint (feature CSS)
  "bar-wordmark": null,              // the single mark at the bar's left edge
  "bar-links": [],                    // four or five section labels, sentence case, no pills
  "locale-codes": [],                // a row of short language codes; the active one at full opacity
  "locale-active": 0,
  "bar-link-tone": "muted",          // | ink - labels sit one step below the mark
  "bar-invert": "follow-page",       // | fixed-dark - the bar keeps its own dark plate as the ground inverts
  "corner-statement": null,          // one short statement at the bar's far end: a year range, a status line
  "trademark-mark": false,           // a raised superscript mark on the bar wordmark, kept out of its name
  "measured-bar-height": true,       // publish the bar's real height as --chrome-measured for the page to use
  "bar-wordmark-face": "display",    // | micro - the mark in the bar's own uppercase micro voice, not the display face
};

const MARK = "M4 22 L4 8 L18 8 L18 14 L30 14 L30 30 L4 30 Z M10 14 L10 24 L24 24";   // our own line-art glyph

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const host = document.body;
  const wrap = document.createElement("div");
  wrap.className = "pinned-corner-chrome";
  wrap.dataset.chrome = "1";                       /* other features (trail, smooth scroll) measure the chrome */
  wrap.style.setProperty("--chrome-inset", `clamp(16px, ${k["inset"] / 16}vw, ${k["inset"]}px)`);
  wrap.style.setProperty("--chrome-clear-band", k["clear-band"] + "px");
  const els = {};

  // ---- pinned-panel: one small hairline-outlined box pinned at a corner carrying the document's own section
  //      names as in-page anchors, and a small accent dot marking where the reader is. Written from the fixed
  //      menu panel the probe read in workspace/probe/thibaut/ (study only - its labels and markup are not used).
  if (k["chrome-shape"] === "pinned-panel") {
    const panel = document.createElement("nav");
    panel.className = "pinned-corner-chrome-panel";
    panel.dataset.corner = k["panel-corner"] || "top-left";
    panel.dataset.case = k["menu-label-case"] || "sentence-case";
    panel.dataset.marker = k["active-marker"] || "bullet-dot";
    panel.style.setProperty("--label-size", k["menu-label-size"] + "px");
    panel.style.setProperty("--marker-size", k["active-marker-size"] + "px");
    panel.style.setProperty("--marker-colour", k["active-marker-colour"]);
    panel.style.setProperty("--outline-radius", k["outline-radius"] + "px");
    panel.style.setProperty("--outline-colour", k["outline-colour"]);
    panel.style.setProperty("--inset-above", k["inset-above"] ?? k["inset"] + "px");
    panel.style.setProperty("--inset-side", k["inset-side"] ?? k["inset"] + "px");
    panel.style.setProperty("--hit-area", k["min-hit-area"] + "px");
    if (!k["panel-outline"]) panel.classList.add("pinned-corner-chrome-panel-bare");
    if (k["menu-orientation"] === "row") panel.classList.add("pinned-corner-chrome-panel-row");
    panel.classList.add("pinned-corner-chrome-panel-" + (k["phone-panel-mode"] || "stay-pinned-shrunk"));
    panel.classList.add("pinned-corner-chrome-panel-over-" + (k["panel-over-content"] || "slide-under"));
    panel.dataset.tone = k["active-label-tone"] || "ink-step";
    panel.style.setProperty("--collapse-below", (k["menu-collapse-below"] || 700) + "px");
    const items = [];
    const labels = k["panel-labels"] || [];
    labels.forEach((spec) => {
      const a = document.createElement("a");
      a.className = "pinned-corner-chrome-panel-item";
      a.textContent = spec.label;
      const id = spec.id ?? (k["active-section-ids"] || [])[labels.indexOf(spec)] ?? "";
      if (k["label-links"] === "page-routes") a.href = (spec.href ?? "/" + (spec.id || spec.label));
      else a.href = "#" + (id || "");
      a.dataset.id = id;
      a.style.setProperty("--line-order", String(items.length));
      panel.append(a);
      items.push(a);
    });
    wrap.append(panel);
    document.body.append(wrap);   // the wrap is the fixed layer every shape lives in
    const ids = items.map(a => a.dataset.id).filter(Boolean);
    const setActive = () => {
      let active = 0;
      ids.forEach((id, i) => {
        const el = document.getElementById(id);
        if (!el) return;
        if (scrollY >= el.getBoundingClientRect().top - innerHeight * 0.34) active = i;
      });
      items.forEach((a, i) => {
        a.dataset.active = i === active ? "true" : "false";
        a.style.setProperty("--active-step", String(i === active ? 1 : 0));
      });
    };
    const onPanelScroll = () => setActive();
    if (k["active-follows-scroll"]) addEventListener("scroll", onPanelScroll, { passive: true });
    else items.forEach((a, i) => { a.dataset.active = i === 0 ? "true" : "false"; });
    setActive();
    return {
      state: "pinned-panel",
      panel, items, wrap,
      update(next) {
        Object.assign(k, next);
        panel.style.setProperty("--label-size", k["menu-label-size"] + "px");
        panel.style.setProperty("--marker-size", k["active-marker-size"] + "px");
        panel.style.setProperty("--marker-colour", k["active-marker-colour"]);
        panel.style.setProperty("--outline-radius", k["outline-radius"] + "px");
        panel.style.setProperty("--outline-colour", k["outline-colour"]);
        panel.style.setProperty("--inset-above", (k["inset-above"] ?? k["inset"]) + "px");
        panel.style.setProperty("--inset-side", (k["inset-side"] ?? k["inset"]) + "px");
        panel.dataset.case = k["menu-label-case"] || "sentence-case";
        panel.dataset.marker = k["active-marker"] || "bullet-dot";
        (k.panel-labels || []).forEach((spec, i) => { if (items[i]) items[i].textContent = spec.label; });
        setActive();
      },
      destroy() { removeEventListener("scroll", onPanelScroll, { passive: true }); wrap.remove(); },
    };
  }

  // ---- full-width-bar: one opaque bar pinned across the top, mark left, whole menu plus a locale
  //      switch right. The studied page's chrome is a bar rather than corner blocks, and the bar has to
  //      invert with the page in the same frame as the colour sync, so the bar reads --bg/--ink/--muted.
  if (k["chrome-shape"] === "full-width-bar") {
    const bar = document.createElement("header");
    bar.className = "pinned-corner-chrome-bar";
    bar.style.setProperty("--bar-height", k["bar-height"] + "px");
    const mark = document.createElement("a");
    mark.className = "pinned-corner-chrome-bar-mark";
    mark.href = "#";
    mark.textContent = k["bar-wordmark"] ?? (Array.isArray(k["wordmark"]) ? k["wordmark"][0] : k["wordmark"]);
    if (k["bar-wordmark-face"] === "micro") mark.classList.add("pinned-corner-chrome-bar-mark-micro");
    if (k["trademark-mark"]) {                       /* the mark wears a raised mark of its own, out of the a11y name */
      const sup = document.createElement("span");
      sup.className = "pinned-corner-chrome-bar-tm"; sup.setAttribute("aria-hidden", "true"); sup.textContent = "tm";
      mark.appendChild(sup);
    }
    bar.appendChild(mark);
    const nav = document.createElement("nav");
    nav.className = "pinned-corner-chrome-bar-nav";
    (k["bar-links"] || []).forEach((label) => {
      const a = document.createElement("a");
      a.className = "pinned-corner-chrome-bar-link";
      a.href = "#"; a.textContent = label;
      nav.appendChild(a);
    });
    bar.appendChild(nav);
    if (k["corner-statement"]) {                     /* one short statement pinned to the bar's far end */
      const st = document.createElement("p");
      st.className = "pinned-corner-chrome-bar-statement"; st.textContent = k["corner-statement"];
      bar.appendChild(st);
    }
    const loc = document.createElement("div");
    loc.className = "pinned-corner-chrome-bar-locale";
    (k["locale-codes"] || []).forEach((code, i) => {
      const b = document.createElement("button");
      b.className = "pinned-corner-chrome-bar-locale-code";
      b.type = "button";
      b.textContent = code;
      b.dataset.active = i === k["locale-active"] ? "true" : "false";
      b.setAttribute("aria-label", `${code}${i === k["locale-active"] ? " (current language)" : ""}`);
      loc.appendChild(b);
    });
    if ((k["locale-codes"] || []).length) {
      const caret = document.createElement("span");
      caret.className = "pinned-corner-chrome-bar-caret";
      caret.setAttribute("aria-hidden", "true");
      loc.appendChild(caret);
    }
    bar.appendChild(loc);
    if (k["bar-invert"] === "fixed-dark") {          // the studied bar keeps its black plate while the page
      bar.style.background = "#000000";              // ground flips to off-white beneath it
      bar.style.color = "#ffffff";
      bar.querySelectorAll(".pinned-corner-chrome-bar-link").forEach((a) => { a.style.color = "#a4a4a4"; });
      bar.querySelectorAll(".pinned-corner-chrome-bar-locale-code").forEach((b, i) => {
        if (b.dataset.active !== "true") b.style.color = "rgba(255,255,255,.34)";
      });
    }
    document.body.appendChild(bar);
    bar.dataset.chrome = "1";                     /* the trail and the slide-over measure the bar with this hook */
    const measureBar = () => {                       /* publish the bar's real height for the page to pad against */
      const h = Math.round(bar.getBoundingClientRect().height) + "px";
      bar.style.setProperty("--chrome-measured", h);
      document.documentElement.style.setProperty("--chrome-measured", h);
    };
    if (k["measured-bar-height"]) { measureBar(); addEventListener("resize", measureBar, { passive: true }); }
    window.jevChrome = { bar, mark, nav, locale: loc };
    return {
      state: "full-width-bar",
      bar, mark, nav, locale: loc, wrap,
      update(next) {
        Object.assign(k, next);
        bar.style.setProperty("--bar-height", k["bar-height"] + "px");
        if (k["bar-wordmark"]) mark.textContent = k["bar-wordmark"];
        if (k["bar-invert"] === "fixed-dark") { bar.style.background = "#000000"; bar.style.color = "#ffffff"; }
        loc.querySelectorAll(".pinned-corner-chrome-bar-locale-code").forEach((b, i) => {
          b.dataset.active = i === k["locale-active"] ? "true" : "false";
        });
      },
      destroy() { removeEventListener("resize", measureBar, { passive: true }); bar.remove(); if (window.jevChrome) window.jevChrome = null; },
    };
  }

  const mk = (cls, corner, html) => {
    const el = document.createElement("div");
    el.className = "pinned-corner-chrome-" + cls;
    el.dataset.corner = corner;
    el.innerHTML = html;
    wrap.appendChild(el);
    return el;
  };

  for (const b of k.blocks) {
    const corner = k.corners[b] || "top-left";
    if (b === "wordmark") {
      const lines = (Array.isArray(k["wordmark"]) ? k["wordmark"] : String(k["wordmark"]).split("\n"))
        .slice(0, k["wordmark-lines"]);
      const el = mk("wordmark", corner, lines.map((l, i) => `<span class="l${i}">${l}</span>`).join(""));
      el.style.setProperty("--wordmark-size", k["wordmark-size"] + "px");
      el.dataset.tone = k["wordmark-tone"];
      els.wordmark = el;
    } else if (b === "monogram") {
      const marks = {
        "notched-frame": "M6 28 L6 6 L20 6 L20 13 L28 13 L28 28 Z",   // one outlined step; reads as a page glyph at 34px
        "twin-strokes": "M7 27 L13.5 7 L20 27 M14 27 L20.5 7 L27 27", // two angular strokes: a mark, not an icon
      };
      mk("monogram", corner, `<svg viewBox="0 0 34 34" aria-hidden="true"><path d="${(marks[k["monogram-mark"]] || marks["twin-strokes"])}"/></svg>`);
    } else if (b === "control-pair") {
      const el = mk("control-pair", corner, `
        <a class="pill" href="#" data-pill="primary"><span class="ic"></span><span>${k["pill-labels"].primary}</span></a>
        <a class="pill" href="#" data-pill="secondary" aria-label="${k["pill-labels"].secondary}"><span class="ic"></span><span>${k["pill-labels"].secondary}</span></a>`);
      el.style.setProperty("--hit-area", k["hit-area"] + "px");
      if (k["control-pair"] === "both-outline") el.dataset.pair = "both-outline";
      if (k["control-pair"] === "single-outline") { el.dataset.pair = "single-outline";
        el.querySelector('[data-pill="secondary"]')?.setAttribute("hidden", ""); }
      els.controls = el;
    } else if (b === "info-card") {
      const rules = Array.from({ length: Math.max(0, k["card-rules"]) }, () => '<span class="rule"></span>').join("");
      const lines = (k["card-lines"].lines || []).map((l, i) =>
        `<span class="card-line${i % 2 ? "b" : ""}">${l}</span>`).join("");
      const el = mk("info-card", corner, `
        <span class="card-title">${k["card-lines"].title}</span>${rules}
        ${k["card-mark"] ? `<svg class="card-mark" viewBox="0 0 34 34" aria-hidden="true"><path d="${k["card-mark"]}"/></svg>` : ""}
        ${lines}`);
      el.style.setProperty("--card-width", k["card-width"] + "px");
      el.style.setProperty("--notch", k["card-notch-size"] + "px");
      if (k["accent-on-card"]) el.dataset.accent = "1";
      els.card = el;
    }
  }
  host.appendChild(wrap);

  // Live-data hook: a page can write the card's fixture lines at load without remounting.
  const setCard = ({ title, lines }) => {
    if (!els.card) return;
    if (title) els.card.querySelector(".card-title").textContent = title;
    if (lines) els.card.querySelectorAll(".card-line, .card-lineb").forEach((el, i) => { el.textContent = lines[i] ?? el.textContent; });
  };

  // Unpin decision: after `unpin-at`, the layer stops being fixed and scrolls with the page.
  const onScroll = () => {
    const p = window.jevScrollProgress ?? (scrollY / Math.max(1, document.body.scrollHeight - innerHeight));
    const past = p >= k["unpin-at"] && k["unpin-at"] < 1;
    wrap.classList.toggle("unpinned", past);
  };
  addEventListener("scroll", onScroll, { passive: true });

  if (!k["invert-with-section"] || reducedMotion) wrap.dataset.static = "1";   // colours stop tweening, they just set
  // ---- corner credits: the footer register the template asks for. One short line per bottom corner - a maker
  // ---- credit at one end, a run of small real links at the other - in the page's mid grey at half ink.
  if (k["credit-lines"]) {
    const spec = typeof k["credit-lines"] === "string" ? { left: k["credit-lines"], right: "" }
      : Array.isArray(k["credit-lines"]) ? { left: k["credit-lines"][0], right: k["credit-lines"][1] }
      : k["credit-lines"];
    for (const side of ["left", "right"]) {
      const content = spec[side];
      if (!content) continue;
      const box = document.createElement("div");
      box.className = "pcc-credits pcc-credits-" + side;
      const items = Array.isArray(content) ? content : [content];
      items.forEach((item, i) => {
        if (i) box.appendChild(document.createTextNode(" "));
        if (item && typeof item === "object") {
          const a = document.createElement("a");
          a.className = "pcc-credit-link";
          a.href = item.href || "#";
          a.target = "_blank";
          a.rel = "noopener";
          a.textContent = item.label || item.text || "";
          box.appendChild(a);
        } else {
          const span = document.createElement("span");
          span.className = "pcc-credit-text";
          span.textContent = String(item);
          box.appendChild(span);
        }
      });
      box.style.setProperty("--credit-alpha", String(k["credit-tone-alpha"]));
      box.style.setProperty("--credit-side", side);
      if (k["clear-from-object"]) box.style.setProperty("--credit-clear", k["clear-from-object"] + "px");
      wrap.appendChild(box);
    }
  }

  const handle = {
    blocks: els, wrap, setCard,
    update(next) {
      Object.assign(k, next);
      if (k["card-lines"].title) setCard({ title: k["card-lines"].title, lines: k["card-lines"].lines });
      wrap.style.setProperty("--chrome-inset", `clamp(16px, 3vw, 40px)`);
      wrap.style.setProperty("--chrome-clear-band", k["clear-band"] + "px");
      if (els.wordmark) { els.wordmark.style.setProperty("--wordmark-size", k["wordmark-size"] + "px");
        els.wordmark.dataset.tone = k["wordmark-tone"]; }
      if (els.card) { els.card.style.setProperty("--card-width", k["card-width"] + "px");
        els.card.style.setProperty("--notch", k["card-notch-size"] + "px"); }
      if (els.controls) els.controls.style.setProperty("--hit-area", k["hit-area"] + "px");
      handle.wrap.classList.toggle("static", !k["invert-with-section"] || reducedMotion);
      onScroll();
    },
    destroy() { removeEventListener("scroll", onScroll, { passive: true });
      removeEventListener("resize", measureBar, { passive: true }); wrap.remove(); },
  };
  const measureBar = () => {
    const b = wrap.querySelector(".pinned-corner-chrome-bar");
    if (b) wrap.style.setProperty("--chrome-measured", Math.round(b.getBoundingClientRect().height) + "px");
  };
  if (k["measured-bar-height"]) { measureBar(); addEventListener("resize", measureBar, { passive: true }); }
  handle.update({});     // apply once so the CSS vars exist before first paint
  handle.measure = measureBar;
  return handle;
}
