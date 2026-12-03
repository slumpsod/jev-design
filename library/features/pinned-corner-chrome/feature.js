// library/features/pinned-corner-chrome/feature.js
// Our own DOM fixture after reading the pinned corner blocks in workspace/probe/landonorris/ (study only - none of
// that site's markup, marks, copy or fonts are used). Pure DOM + CSS custom properties: nothing here needs a
// library, and the blocks read their colours from the section state the palette scrub writes (--ink, --ground,
// --accent; the bar reads --bg, --ink, --muted), so a page that tweens those recolours the chrome in the same frame.
//
// Two shapes: corner-blocks (a wordmark, a monogram, a control pair and an info card, each nailed to a corner)
// and full-width-bar (one bar across the top: mark, menu, locale codes or a short statement). Both publish what
// they cover as CSS variables on <html> (--chrome-top-band, --chrome-bottom-band, --chrome-bar-height), measured,
// so a page can keep its copy out from under them and anchor jumps land below the bar.
import { reducedMotion } from "../../demo-kit/kit.js";

export const defaults = {
  blocks: ["wordmark", "monogram", "control-pair", "info-card"],
  corners: { "wordmark": "top-left", "monogram": "top-centre", "control-pair": "top-right", "info-card": "bottom-left" },
  "monogram-mark": "twin-strokes",   // | notched-frame
  inset: 24,                          // px, one shared inset for every corner (clamped down on small screens)
  "wordmark": ["Name", "Surname"],    // 1-3 stacked lines (array, or one string split on newlines)
  "wordmark-lines": 2,
  "wordmark-size": 44,                // px at desktop; CSS clamps it down on phones
  "wordmark-tone": "ink",             // | muted - the pinned mark sits nearer the ground than the ink
  "trademark-mark": false,            // a small raised mark after the wordmark, out of its accessible name
  "control-pair": "accent-fill-plus-outline",   // | both-outline | single-outline | none
  "pill-labels": { primary: "Store", secondary: "Menu" },
  "pill-links": { primary: "#", secondary: "#" },
  "pill-icon": true,                  // a tiny glyph inside each pill
  "pill-height": 40,                  // px the pills look; the hit area may be larger
  "onPill": null,                     // (name, event) => {} ; call event.preventDefault() to keep the link from following
  "card-notch-size": 18,              // px of the cut corner the caption sits on
  "card-width": 210,
  "card-lines": { title: "Next fixture", lines: ["Team", "Since 2019"] },
  "card-mark": null,                  // an SVG path (34 x 34 box, our own line art), a mark url (a file of library/assets/marks), or null
  "card-emblem": null,                // a second mark url, standing under the rule between two leaves
  "card-shape": "notch",              // | tab - a folder: the title sits on the step of its own outline
  "card-rules": 2,                    // hairline rules inside the card
  "card-fill": "transparent",         // | ground - the card carries the section ground, so copy passing under it stays out of the way
  "invert-with-section": true,        // colours ease to the section's --ink/--ground; false = they set instantly
  "accent-on-card": false,            // the card wearing the page's single accent
  "unpin-at": 1,                      // scroll fraction where the chrome releases and scrolls away (1 = never)
  "hit-area": 40,                     // px minimum target for the pills (min-hit-area is read too)
  "clear-band": 140,                  // px each top corner reserves at least; the measured band wins when larger
  "phone-hide": [],                   // block names dropped under the phone breakpoint (e.g. ["monogram"])
  "phone-breakpoint": 700,
  "chrome-shape": "corner-blocks",    // | full-width-bar | pinned-panel (a small outlined box of section names)
  "panel-labels": [],                 // [{label, id, href?}] - the panel's anchors, in reading order
  "panel-corner": "top-left",         // | top-right
  "panel-outline": true,
  "outline-colour": "rgba(255,255,255,0.3)",
  "outline-radius": 10,
  "menu-orientation": "column",       // | row
  "menu-label-size": 15,
  "active-marker": "bullet-dot",      // | bracket | prefix-rule | none
  "active-marker-size": 7,
  "active-marker-colour": "#0be369",
  "active-follows-scroll": true,
  "active-section-ids": [],           // ids the marker walks, when the labels do not carry their own
  "active-label-tone": "ink-step",    // | colour-shift | same
  "label-links": "in-page-anchors",   // | page-routes | mixed
  "panel-over-content": "slide-under",// | inset-below
  "phone-panel-mode": "stay-pinned-shrunk", // | top-strip | hide
  "inset-above": null, "inset-side": null,  // px; null = inset
  "bar-height": 72,                   // px; 80 at the desktop breakpoint
  "bar-wordmark": null,               // the mark at the bar's left edge (falls back to the wordmark's first line)
  "bar-links": [],                    // section labels: strings, or {label, href}
  "bar-wordmark-face": "display",     // | micro - the mark in the labels' uppercase micro voice
  "bar-nav-align": null,              // far-end | centred | after-wordmark; null = centred when there is a corner statement, else far-end
  "menu-label-case": "sentence-case", // | uppercase | lowercase
  "menu-collapse-below": 700,         // px under which the menu row is dropped
  "corner-statement": "",             // a short statement at the far end (a year range, a status line)
  "locale-codes": [],                 // short language codes as real buttons
  "locale-active": 0,
  "current-locale-mark": "full-opacity-among-dimmed",   // | underline | caret-next-to | none
  "onLocale": null,                   // (index, code) => {} ; swap the page's labels on the same DOM
  "bar-link-tone": "muted",           // | ink
  "bar-invert": "follow-page",        // | fixed-dark - the bar keeps its own dark plate as the ground inverts
  "bar-fill": "page-ground-opaque",   // | transparent | blurred-glass | hairline-bottom-rule
  "bar-over-content": "slide-under",  // | inset-below - the page's first block starts under the bar's height
  "measured-bar-height": true,        // publish the measured height as --chrome-bar-height and scroll-padding-top
};

const MONOGRAMS = {
  "notched-frame": "M6 28 L6 6 L20 6 L20 13 L28 13 L28 28 Z",   // one outlined step; reads as a page glyph at 34px
  "twin-strokes": "M7 27 L13.5 7 L20 27 M14 27 L20.5 7 L27 27", // two angular strokes: a mark, not an icon
};
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const lines = (w) => (Array.isArray(w) ? w : String(w ?? "").split("\n")).filter(l => l !== "");

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  if (knobs["min-hit-area"] != null && knobs["hit-area"] == null) k["hit-area"] = knobs["min-hit-area"];
  const html = document.documentElement;
  const off = [];
  const listen = (t, ev, fn, o) => { t.addEventListener(ev, fn, o); off.push(() => t.removeEventListener(ev, fn, o)); };
  let ro = null;

  return k["chrome-shape"] === "full-width-bar" ? bar() : k["chrome-shape"] === "pinned-panel" ? panelShape() : corners();

  // ------------------------------------------------------------------------------------------- the bar
  function bar() {
    const el = document.createElement("header");
    el.className = "pinned-corner-chrome-bar";
    el.dataset.chrome = "1";                                  // other features (a trail, a slide-over) measure the chrome by this hook
    const h = { state: "full-width-bar", bar: el, wrap: el, mark: null, nav: null, locale: null };
    let mq = null;

    function build() {
      const word = k["bar-wordmark"] ?? lines(k.wordmark)[0] ?? "";
      const links = (k["bar-links"] || []).map(l => typeof l === "string" ? { label: l, href: "#" } : l);
      const codes = k["locale-codes"] || [];
      el.dataset.align = k["bar-nav-align"] || (k["corner-statement"] ? "centred" : "far-end");
      el.dataset.fill = k["bar-fill"];
      el.dataset.case = k["menu-label-case"];
      el.dataset.tone = k["bar-link-tone"];
      el.dataset.localeMark = k["current-locale-mark"];
      el.dataset.invert = k["bar-invert"];
      el.innerHTML = `
        <a class="pinned-corner-chrome-bar-mark${k["bar-wordmark-face"] === "micro" ? " pinned-corner-chrome-bar-mark-micro" : ""}" href="#top" aria-label="${esc(word)}">${esc(word)}${k["trademark-mark"] ? '<sup aria-hidden="true">&trade;</sup>' : ""}</a>
        <nav class="pinned-corner-chrome-bar-nav" aria-label="Sections">${links.map(l =>
          `<a class="pinned-corner-chrome-bar-link" href="${esc(l.href || "#")}">${esc(l.label)}</a>`).join("")}</nav>
        <div class="pinned-corner-chrome-bar-end">
          ${k["corner-statement"] ? `<span class="pinned-corner-chrome-bar-statement">${esc(k["corner-statement"])}</span>` : ""}
          ${codes.length ? `<div class="pinned-corner-chrome-bar-locale" role="group" aria-label="Language">${codes.map((c, i) =>
            `<button type="button" class="pinned-corner-chrome-bar-locale-code" data-i="${i}" lang="${esc(c).toLowerCase().slice(0, 2)}">${esc(c)}</button>`).join("")}
            <span class="pinned-corner-chrome-bar-caret" aria-hidden="true"></span></div>` : ""}
        </div>`;
      h.mark = el.querySelector(".pinned-corner-chrome-bar-mark");
      h.nav = el.querySelector(".pinned-corner-chrome-bar-nav");
      h.locale = el.querySelector(".pinned-corner-chrome-bar-locale");
      el.querySelectorAll(".pinned-corner-chrome-bar-locale-code").forEach(b => b.addEventListener("click", () => {
        k["locale-active"] = +b.dataset.i; markLocale();
        if (typeof k.onLocale === "function") k.onLocale(+b.dataset.i, b.textContent);
      }));
      markLocale();
      el.style.setProperty("--bar-height", k["bar-height"] + "px");
      el.classList.toggle("is-static", !k["invert-with-section"] || reducedMotion);
      collapse();
      measure();
    }
    function markLocale() {
      el.querySelectorAll(".pinned-corner-chrome-bar-locale-code").forEach((b, i) => {
        const on = i === k["locale-active"];
        b.dataset.active = String(on); b.setAttribute("aria-pressed", String(on));
        const caret = el.querySelector(".pinned-corner-chrome-bar-caret");
        if (on && caret && k["current-locale-mark"] === "caret-next-to") b.after(caret);
      });
    }
    function collapse() {
      mq && mq.removeEventListener("change", onMq);
      mq = matchMedia(`(max-width: ${k["menu-collapse-below"]}px)`);
      mq.addEventListener("change", onMq);
      el.classList.toggle("is-collapsed", mq.matches);
    }
    function onMq() { el.classList.toggle("is-collapsed", mq.matches); measure(); }
    function measure() {
      const hgt = Math.round(el.getBoundingClientRect().height);
      if (k["measured-bar-height"]) { html.style.setProperty("--chrome-bar-height", hgt + "px"); html.style.setProperty("--chrome-measured", hgt + "px"); html.style.scrollPaddingTop = hgt + "px"; }
      document.body.style.paddingTop = k["bar-over-content"] === "inset-below" ? hgt + "px" : "";
      html.style.setProperty("--chrome-top-band", hgt + "px");
    }

    document.body.appendChild(el);
    build();
    ro = new ResizeObserver(measure); ro.observe(el);
    window.jevChrome = h;
    return Object.assign(h, {
      update(next) { Object.assign(k, next); build(); },
      setLocale(i) { k["locale-active"] = i; markLocale(); },
      destroy() {
        ro?.disconnect(); mq?.removeEventListener("change", onMq); el.remove();
        html.style.removeProperty("--chrome-bar-height"); html.style.removeProperty("--chrome-measured"); html.style.removeProperty("--chrome-top-band");
        html.style.scrollPaddingTop = ""; document.body.style.paddingTop = "";
        if (window.jevChrome === h) window.jevChrome = null;
      },
    });
  }

  // ------------------------------------------------------------------------------- the pinned panel
  // One small outlined box of the document's own section names; a marker shows where the reader is. Written from
  // the fixed menu panel read in workspace/probe/thibaut/ (study only: none of its labels or markup).
  function panelShape() {
    const wrap = document.createElement("div");
    wrap.className = "pinned-corner-chrome"; wrap.dataset.chrome = "1";
    const panel = document.createElement("nav"); panel.setAttribute("aria-label", "Sections");
    wrap.append(panel); document.body.append(wrap);
    let items = [];
    function build() {
      panel.className = ["", k["panel-outline"] ? "" : "-bare", k["menu-orientation"] === "row" ? "-row" : "", "-" + k["phone-panel-mode"]]
        .filter((x, i) => !i || x).map(x => "pinned-corner-chrome-panel" + x).join(" ");
      Object.assign(panel.dataset, { corner: k["panel-corner"], case: k["menu-label-case"], marker: k["active-marker"], tone: k["active-label-tone"] });
      const px = { "--label-size": k["menu-label-size"], "--marker-size": k["active-marker-size"], "--outline-radius": k["outline-radius"],
        "--inset-above": k["inset-above"] ?? k.inset, "--inset-side": k["inset-side"] ?? k.inset, "--hit-area": k["hit-area"] };
      for (const v in px) panel.style.setProperty(v, px[v] + "px");
      panel.style.setProperty("--marker-colour", k["active-marker-colour"]);
      panel.style.setProperty("--outline-colour", k["outline-colour"]);
      panel.innerHTML = (k["panel-labels"] || []).map((l, i) => {
        const id = l.id ?? (k["active-section-ids"] || [])[i] ?? "";
        const href = k["label-links"] === "page-routes" ? (l.href ?? "/" + (l.id || l.label)) : (k["label-links"] === "mixed" && l.href) || "#" + id;
        return `<a class="pinned-corner-chrome-panel-item" href="${esc(href)}" data-id="${esc(id)}">${esc(l.label)}</a>`;
      }).join("");
      items = [...panel.children];
      document.body.style.paddingTop = k["panel-over-content"] === "inset-below" ? Math.round(panel.getBoundingClientRect().bottom + 12) + "px" : "";
      mark();
    }
    function mark() {
      let on = 0;
      if (k["active-follows-scroll"]) {
        items.forEach((a, i) => {
          const t = a.dataset.id && document.getElementById(a.dataset.id);
          if (t && t.getBoundingClientRect().top <= innerHeight * 0.34) on = i;
        });
        if (scrollY > 0 && innerHeight + scrollY >= html.scrollHeight - 2) on = items.length - 1;   // the last section may be short
      }
      items.forEach((a, i) => { a.dataset.active = String(i === on); i === on ? a.setAttribute("aria-current", "location") : a.removeAttribute("aria-current"); });
    }
    listen(window, "scroll", mark, { passive: true });
    listen(window, "resize", mark);
    build();
    return {
      state: "pinned-panel", panel, wrap, get items() { return items; },
      update(next) { Object.assign(k, next); build(); },
      destroy() { off.forEach(f => f()); wrap.remove(); document.body.style.paddingTop = ""; },
    };
  }

  // ------------------------------------------------------------------------------------- the corners
  function corners() { let outline = null;
    const wrap = document.createElement("div");
    wrap.className = "pinned-corner-chrome";
    wrap.dataset.chrome = "1";
    const els = {};
    let unpinTop = null;

    function build() {
      wrap.innerHTML = ""; for (const key in els) delete els[key];
      const hide = new Set(k["phone-hide"] || []);
      const mk = (cls, name, inner) => {
        const el = document.createElement("div");
        el.className = "pinned-corner-chrome-" + cls;
        el.dataset.corner = (k.corners || {})[name] || defaults.corners[name] || "top-left";
        if (hide.has(name)) el.dataset.phoneHide = "";
        el.innerHTML = inner; wrap.appendChild(el); return el;
      };
      for (const b of k.blocks || []) {
        if (b === "wordmark") {
          const ls = lines(k.wordmark).slice(0, Math.max(1, k["wordmark-lines"]));
          const el = mk("wordmark", b, ls.map((l, i) => `<span class="l${i}">${esc(l)}${k["trademark-mark"] && i === ls.length - 1 ? '<sup aria-hidden="true">&trade;</sup>' : ""}</span>`).join(""));
          el.setAttribute("role", "img"); el.setAttribute("aria-label", ls.join(" "));
          el.dataset.tone = k["wordmark-tone"];
          els.wordmark = el;
        } else if (b === "monogram") {
          els.monogram = mk("monogram", b, `<svg viewBox="0 0 34 34" aria-hidden="true"><path d="${MONOGRAMS[k["monogram-mark"]] || MONOGRAMS["twin-strokes"]}"/></svg>`);
        } else if (b === "control-pair" && k["control-pair"] !== "none") {
          const L = k["pill-labels"] || {}, H = k["pill-links"] || {};
          const el = mk("control-pair", b, `
            <a class="pill" href="${esc(H.primary || "#")}" data-pill="primary">${k["pill-icon"] ? '<span class="ic" aria-hidden="true"></span>' : ""}<span>${esc(L.primary)}</span></a>
            <a class="pill" href="${esc(H.secondary || "#")}" data-pill="secondary">${k["pill-icon"] ? '<span class="ic" aria-hidden="true"></span>' : ""}<span>${esc(L.secondary)}</span></a>`);
          el.dataset.pair = k["control-pair"];
          if (k["control-pair"] === "single-outline") el.querySelector('[data-pill="primary"]').hidden = true;
          el.querySelectorAll(".pill").forEach(p => p.addEventListener("click", (e) => {
            if (typeof k.onPill === "function") k.onPill(p.dataset.pill, e);
            else if (p.getAttribute("href") === "#") e.preventDefault();
          }));
          els.controls = el;
        } else if (b === "info-card") {
          const c = k["card-lines"] || {};
          const rules = Array.from({ length: Math.max(0, k["card-rules"] | 0) }, () => '<span class="rule"></span>').join("");
          const ls = (c.lines || []).map((l, i) => `<span class="card-line${i % 2 ? "b" : ""}">${esc(l)}</span>`).join("");
          const el = mk("info-card", b, `<span class="card-title">${esc(c.title)}</span>${rules}
            ${/\.svg$/.test(k["card-mark"] || "") ? `<i class="card-mark card-sign" style="--sign:url('${esc(k["card-mark"])}')" aria-hidden="true"></i>` : k["card-mark"] ? `<svg class="card-mark" viewBox="0 0 34 34" aria-hidden="true"><path d="${esc(k["card-mark"])}"/></svg>` : ""}
            <span class="card-lines">${ls}</span>
            ${k["card-emblem"] ? `<i class="card-emblem" style="--sign:url('${esc(k["card-emblem"])}')" aria-hidden="true"><b></b></i>` : ""}
            ${k["card-shape"] === "tab" ? '<svg class="card-outline" aria-hidden="true"><path/></svg>' : ""}`);
          el.dataset.shape = k["card-shape"];
          if (k["card-shape"] === "tab") outline = new ResizeObserver(() => { // the step: title on the left, the panel's own edge rising past it
            const w = el.offsetWidth - 1, h = el.offsetHeight - 1, t = el.querySelector(".card-title"), tw = Math.min(w * .72, t.offsetWidth + 2), s = t.offsetHeight + 4, r = 7;
            el.querySelector(".card-outline path").setAttribute("d", `M.5 ${s + r}a${r} ${r} 0 0 1 ${r}-${r}H${tw - 6}c10 0 10-${s} 20-${s}H${w - r}a${r} ${r} 0 0 1 ${r} ${r}V${h - r}a${r} ${r} 0 0 1-${r} ${r}H${r}a${r} ${r} 0 0 1-${r}-${r}Z`);
          }), outline.observe(el);
          el.setAttribute("role", "note");
          if (k["accent-on-card"]) el.dataset.accent = "1";
          el.dataset.fill = k["card-fill"];
          els.card = el;
        }
      }
      style();
    }
    function style() {
      const inset = Math.max(8, +k.inset || 24);
      wrap.style.setProperty("--chrome-inset", `clamp(${Math.min(16, inset)}px, ${(inset * 0.075).toFixed(3)}vw, ${inset}px)`);
      wrap.style.setProperty("--hit-area", k["hit-area"] + "px");
      wrap.style.setProperty("--pill-h", k["pill-height"] + "px");
      wrap.style.setProperty("--wordmark-size", k["wordmark-size"] + "px");
      wrap.style.setProperty("--card-width", k["card-width"] + "px");
      wrap.style.setProperty("--notch", k["card-notch-size"] + "px");
      wrap.style.setProperty("--phone-bp", k["phone-breakpoint"] + "px");
      wrap.classList.toggle("static", !k["invert-with-section"] || reducedMotion);
      wrap.classList.toggle("phone", matchMedia(`(max-width: ${k["phone-breakpoint"]}px)`).matches);
      if (els.wordmark) els.wordmark.dataset.tone = k["wordmark-tone"];
      requestAnimationFrame(measure);
    }
    // what the top and bottom blocks cover, so a page can keep its copy (and anchor jumps) out from under them
    function measure() {
      let top = 0, bottom = 0;
      for (const el of wrap.children) {
        if (!el.offsetParent && getComputedStyle(el).display === "none") continue;
        const r = el.getBoundingClientRect(), c = el.dataset.corner || "";
        if (c.startsWith("top")) top = Math.max(top, r.bottom);
        else bottom = Math.max(bottom, innerHeight - r.top);
      }
      const band = (v) => Math.round(Math.max(v ? v + 12 : 0, k["clear-band"] || 0)) + "px";
      html.style.setProperty("--chrome-top-band", band(top));
      html.style.setProperty("--chrome-bottom-band", band(bottom));
      html.style.setProperty("--chrome-clear-band", (k["clear-band"] || 0) + "px");
    }

    // the card's live lines: a page can write the fixture at load without remounting
    const setCard = ({ title, lines: ls } = {}) => {
      if (!els.card) return;
      if (title != null) { els.card.querySelector(".card-title").textContent = title; (k["card-lines"] ||= {}).title = title; }
      if (ls) { k["card-lines"].lines = ls;
        els.card.querySelector(".card-lines").innerHTML = ls.map((l, i) => `<span class="card-line${i % 2 ? "b" : ""}">${esc(l)}</span>`).join(""); }
    };

    // the unpin point: past it the layer stops being fixed and leaves with the page, from where it stood
    const onScroll = () => {
      const max = Math.max(1, document.documentElement.scrollHeight - innerHeight);
      const p = window.jevScrollProgress ?? (scrollY / max);
      const past = k["unpin-at"] < 1 && p >= k["unpin-at"];
      if (past && unpinTop == null) unpinTop = Math.round(k["unpin-at"] * max);
      if (!past) unpinTop = null;
      wrap.classList.toggle("unpinned", past);
      wrap.style.top = past ? unpinTop + "px" : "";
    };
    listen(window, "scroll", onScroll, { passive: true });
    listen(window, "resize", style);

    document.body.appendChild(wrap);
    build(); onScroll();
    document.fonts?.ready.then(measure);
    ro = new ResizeObserver(measure); ro.observe(wrap);

    const STRUCT = ["blocks", "corners", "wordmark", "wordmark-lines", "trademark-mark", "control-pair", "pill-labels", "pill-links",
      "pill-icon", "card-lines", "card-mark", "card-emblem", "card-shape", "card-rules", "card-fill", "accent-on-card", "monogram-mark", "phone-hide"];
    return {
      blocks: els, wrap, setCard,
      update(next) {
        if (next["min-hit-area"] != null) next = { ...next, "hit-area": next["min-hit-area"] };
        Object.assign(k, next);
        if (Object.keys(next).some(key => STRUCT.includes(key) || key === "*")) build(); else style();
        onScroll();
      },
      measure,
      destroy() {
        off.forEach(f => f()); ro?.disconnect(); wrap.remove();
        ["--chrome-top-band", "--chrome-bottom-band", "--chrome-clear-band"].forEach(v => html.style.removeProperty(v));
      },
    };
  }
}
