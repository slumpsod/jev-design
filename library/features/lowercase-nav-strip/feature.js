// library/features/lowercase-nav-strip/feature.js
// One flex row pinned to the top of the page colour: a split-glyph mark and a lowercase wordmark at
// left, a row of one-word section links in the middle, and at right a glass mode pill plus search and
// menu icon buttons. Built from the technique in library/sources/sites/found.yaml (study only).
// Everything it says comes from knobs. No libraries; the icon glyphs are inline SVG the module draws.
//
// What each control does, so none of them is decoration:
//   links      - jump to their section; the one you are in carries the current mark (by scroll, or set by the page)
//   mode pill  - a radiogroup; "mode-change" tells the page which mode was picked
//   search     - find on page: a small glass field that lists the page's headings matching what you type
//   menu       - a full-screen panel (or a dropdown) with the same links, large; it is the only menu on phones
// Events bubble from the strip: mode-change {mode, index}, menu-toggle {open}, search-open, section-change {index, label}.
import { reducedMotion } from "../../demo-kit/kit.js";

export const defaults = {
  "links": ["home", "archive", "oddities", "experiments", "the drawer", "about", "contact"],   // strings or {label, href}
  "link-size": 22, "link-tracking": -0.08, "link-gap": 32,
  "current-section-mark": "strike-through",     // strike-through | underline | weight-only | colour
  "strike-thickness": 0.06,
  "current": 0,                                 // the link marked current at load
  "track-sections": true,                       // move the mark as each linked section scrolls through the middle of the window
  "dim-unbuilt": true,                          // links whose section is not on the page sit at 40 percent ink
  "mode-radio": "two-options",                  // two-options | three-options | none
  "mode-labels": ["silk", "lens"],
  "pill-fill": 0.10, "pill-blur": 8, "pill-ring": 0.30,   // the glass pill: white fill alpha, blur px, ring alpha
  "menu-icon": "full-screen-panel",             // full-screen-panel | dropdown | none
  "search": "find-on-page",                     // find-on-page | event | none
  "end-layout": "spread",                       // spread (pill, search and menu each take a share of the row, as studied) | grouped (they sit together at the right)
  "hide-links-under": 1100,
  "icon-size": 24,
  "focus-ring": "2px solid ink, offset 4px, radius 4px",
  "safe-area": true,
  "hit-area": 40,
  "wordmark": "",
  "position": "absolute",                       // absolute (in its stage) | fixed (pinned to the window) | sticky
  "top-inset": 41,                              // design units from the top edge to the row (the studied row centres ~69 units down)
  "wordmark-size": 36,                          // design units
  "glyph": "folder",                            // folder | split-square | circle-half | none
  "anchor-marks": true,                         // mark links + the mark as cursor-effect anchors
  "anchor-attribute": "data-web-anchor",
  "off-limit-attribute": "data-no-spider",
};

const SVG = {
  "folder": '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2.8 6.2a1.6 1.6 0 0 1 1.6-1.6h4.9l2.1 2.3h8.2a1.6 1.6 0 0 1 1.6 1.6v9.7a1.6 1.6 0 0 1-1.6 1.6H4.4a1.6 1.6 0 0 1-1.6-1.6z M2.8 10h18.4" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg>',
  "split-square": '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M12 3v18" stroke="currentColor" stroke-width="1.6"/></svg>',
  "circle-half": '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor"/></svg>',
  "none": "",
};
const ICON = {
  search: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M15.5 15.5 21 21" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
  menu: '<svg viewBox="0 0 24 24" aria-hidden="true"><path class="m1" d="M3 7h18" /><path class="m2" d="M3 12h18" /><path class="m3" d="M3 17h18" /></svg>',
};
let uid = 0;
const slug = (s) => "#" + String(s).toLowerCase().trim().replace(/\s+/g, "-");
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const id = "lns" + (++uid);
  const stage = (root.matches && root.matches(".viewport-scale-frame-stage")) ? root
    : (root.querySelector && root.querySelector(".viewport-scale-frame-stage")) || (root === document ? document.body : root) || document.body;
  const strip = document.createElement("header");
  strip.className = "nav-strip";
  strip.dataset.lns = id;
  const state = { mode: 0, modes: [], modeLabels: [], menuOpen: false, searchOpen: false, links: [], current: k.current | 0 };
  let io = null, panel = null, finder = null;
  const off = [];
  const listen = (t, ev, fn, o) => { t.addEventListener(ev, fn, o); off.push(() => t.removeEventListener(ev, fn, o)); };
  const fire = (name, detail) => strip.dispatchEvent(new CustomEvent(name, { bubbles: true, detail }));
  const items = () => (k.links || []).map(l => typeof l === "string" ? { label: l, href: slug(l) } : { label: l.label, href: l.href || slug(l.label) });
  const target = (href) => { try { return href && href.startsWith("#") && href.length > 1 ? document.querySelector(href) : null; } catch { return null; } };

  function render() {
    const its = items();
    const radioOn = k["mode-radio"] !== "none";
    const labels = (k["mode-labels"] || []).slice(0, k["mode-radio"] === "three-options" ? 3 : 2);
    state.modeLabels = labels;
    strip.innerHTML = `
      <a class="brand" href="#top">${SVG[k.glyph] || ""}<span class="brand-word">${esc(k.wordmark)}</span></a>
      <nav class="strip-nav" aria-label="Sections">${its.map((l, i) =>
        `<a class="strip-link" href="${esc(l.href)}" data-i="${i}">${esc(String(l.label).toLowerCase())}</a>`).join("")}</nav>
      <div class="strip-end">
        ${radioOn ? `<div class="mode-radio" role="radiogroup" aria-label="Mode">${labels.map((m, i) =>
          `<button type="button" class="mode-pill" role="radio" data-i="${i}">${esc(m)}</button>`).join("")}</div>` : ""}
        ${k.search !== "none" ? `<button type="button" class="strip-icon search" aria-label="Search this page" aria-expanded="false">${ICON.search}</button>` : ""}
        ${k["menu-icon"] !== "none" ? `<button type="button" class="strip-icon menu" aria-label="Menu" aria-expanded="false" aria-controls="${id}-menu">${ICON.menu}</button>` : ""}
      </div>`;
    state.links = [...strip.querySelectorAll(".strip-link")];
    state.modes = [...strip.querySelectorAll(".mode-pill")];
    state.links.forEach((a, i) => {
      if (k["dim-unbuilt"] && !target(its[i].href)) a.setAttribute("data-unbuilt", "");
      a.addEventListener("click", () => setCurrent(i));
    });
    state.modes.forEach((b, i) => b.addEventListener("click", () => setMode(i)));
    strip.querySelector(".strip-icon.menu")?.addEventListener("click", () => toggleMenu());
    strip.querySelector(".strip-icon.search")?.addEventListener("click", () => toggleSearch());
    if (k["anchor-marks"]) {
      strip.querySelectorAll(".strip-link,.brand").forEach(el => el.setAttribute(k["anchor-attribute"], ""));
      strip.querySelectorAll(".mode-radio,.strip-icon").forEach(el => el.setAttribute(k["off-limit-attribute"], ""));
    }
    paintCurrent(true); buildPanel(); paintMode(); track();
  }

  function apply() {
    const r = strip.style;
    r.setProperty("--nav-size", String(k["link-size"]));
    r.setProperty("--nav-top", String(k["top-inset"]));
    r.setProperty("--nav-word", String(k["wordmark-size"]));
    r.setProperty("--nav-track", k["link-tracking"] + "em");
    r.setProperty("--nav-gap", String(k["link-gap"]));
    r.setProperty("--nav-strike", k["strike-thickness"] + "em");
    r.setProperty("--nav-icon", String(k["icon-size"]));
    r.setProperty("--nav-hit", k["hit-area"] + "px");
    r.setProperty("--pill-fill", `rgba(255,255,255,${k["pill-fill"]})`);
    r.setProperty("--pill-blur", k["pill-blur"] + "px");
    r.setProperty("--pill-ring", `rgba(255,255,255,${k["pill-ring"]})`);
    strip.dataset.mark = k["current-section-mark"];
    strip.dataset.position = k.position;
    strip.dataset.end = k["end-layout"];
    strip.classList.toggle("nav-radio-off", k["mode-radio"] === "none");
    strip.classList.toggle("nav-safe", !!k["safe-area"]);
    media.textContent = `@media (max-width: ${k["hide-links-under"] | 0}px) { [data-lns="${id}"] .strip-nav { display: none; } }`;
  }

  // ---- the current section: set by a click, by the page (setCurrent), or by scrolling through the sections
  function setCurrent(i, quiet) {
    const n = state.links.length; if (!n) return;
    if (typeof i === "string") i = state.links.findIndex(a => a.textContent === i.toLowerCase());
    if (i < 0 || i >= n || i === state.current) return;
    state.current = i; paintCurrent();
    if (!quiet) fire("section-change", { index: i, label: state.links[i].textContent });
  }
  function paintCurrent(instant) {
    state.links.forEach((a, i) => {
      const on = i === state.current;
      a.toggleAttribute("data-current", on);
      if (on) a.setAttribute("aria-current", "location"); else a.removeAttribute("aria-current");
      a.classList.toggle("no-anim", !!instant || reducedMotion);
    });
    panel?.querySelectorAll("a").forEach((a, i) => a.toggleAttribute("data-current", i === state.current));
  }
  function track() {
    io?.disconnect(); io = null;
    if (!k["track-sections"]) return;
    const its = items(), els = its.map(l => target(l.href));
    if (!els.some(Boolean)) return;
    const seen = new Map();
    io = new IntersectionObserver((es) => {
      es.forEach(e => seen.set(e.target, e.isIntersecting));
      const i = els.findIndex(el => el && seen.get(el));
      if (i >= 0) setCurrent(i);
    }, { rootMargin: "-45% 0px -54% 0px" });
    els.forEach(el => el && io.observe(el));
  }

  // ---- the mode pill
  function setMode(i) {
    state.mode = i; paintMode();
    fire("mode-change", { mode: state.modeLabels[i], index: i });
  }
  function paintMode() {
    state.modes.forEach((b, j) => { b.setAttribute("aria-pressed", String(j === state.mode)); b.setAttribute("aria-checked", String(j === state.mode)); });
    panel?.querySelectorAll(".nav-strip-menu-modes button").forEach((b, j) => b.setAttribute("aria-checked", String(j === state.mode)));
    const box = strip.querySelector(".mode-radio"), on = state.modes[state.mode];
    if (box && on) { box.style.setProperty("--knob-x", on.offsetLeft + "px"); box.style.setProperty("--knob-w", on.offsetWidth + "px"); }
  }

  // ---- the menu: a full-screen panel or a dropdown holding the same links, large
  function buildPanel() {
    panel?.remove(); panel = null;
    if (k["menu-icon"] === "none") return;
    panel = document.createElement("div");
    panel.id = id + "-menu";
    panel.className = "nav-strip-menu";
    panel.dataset.kind = k["menu-icon"];
    panel.setAttribute("role", "dialog"); panel.setAttribute("aria-label", "Menu"); panel.hidden = true;
    panel.innerHTML = `<nav aria-label="Sections"><ol>${items().map((l, i) =>
      `<li style="--i:${i}"><a href="${esc(l.href)}" data-i="${i}"${k["dim-unbuilt"] && !target(l.href) ? " data-unbuilt" : ""}><span class="n">${String(i + 1).padStart(2, "0")}</span><span class="t">${esc(String(l.label).toLowerCase())}</span></a></li>`).join("")}</ol></nav>
      ${state.modeLabels.length ? `<div class="nav-strip-menu-modes" role="radiogroup" aria-label="Mode">${state.modeLabels.map((m, i) =>
        `<button type="button" role="radio" data-i="${i}">${esc(m)}</button>`).join("")}</div>` : ""}`;
    panel.querySelectorAll(".nav-strip-menu-modes button").forEach(b => b.addEventListener("click", () => setMode(+b.dataset.i)));
    panel.querySelectorAll("a").forEach(a => a.addEventListener("click", () => { setCurrent(+a.dataset.i); toggleMenu(false); }));
    (k["menu-icon"] === "dropdown" ? strip : document.body).appendChild(panel);
    paintCurrent(true);
  }
  function toggleMenu(force) {
    const open = force ?? !state.menuOpen;
    if (open === state.menuOpen) return;
    if (open && state.searchOpen) toggleSearch(false);
    state.menuOpen = open;
    strip.classList.toggle("menu-open", open);
    strip.querySelector(".strip-icon.menu")?.setAttribute("aria-expanded", String(open));
    if (panel) {
      if (open) { panel.hidden = false; requestAnimationFrame(() => panel.classList.add("is-open")); panel.querySelector("a")?.focus({ preventScroll: true, focusVisible: false }); }
      else { panel.classList.remove("is-open"); setTimeout(() => { if (!state.menuOpen) panel.hidden = true; }, reducedMotion ? 0 : 520); }
    }
    fire("menu-toggle", { open });
  }

  // ---- search: find on page. Lists the page's headings that match; Enter or a click jumps to one.
  function toggleSearch(force) {
    const open = force ?? !state.searchOpen;
    if (open === state.searchOpen) return;
    state.searchOpen = open;
    strip.querySelector(".strip-icon.search")?.setAttribute("aria-expanded", String(open));
    if (k.search === "event") { if (open) fire("search-open"); state.searchOpen = false; return; }
    if (open) {
      if (state.menuOpen) toggleMenu(false);
      finder = document.createElement("div");
      finder.className = "nav-strip-find";
      finder.innerHTML = `<label><span class="sr">Find on this page</span><input type="search" placeholder="find on this page" autocomplete="off"></label><ol role="listbox"></ol>`;
      strip.appendChild(finder);
      const input = finder.querySelector("input"), list = finder.querySelector("ol");
      const heads = [...document.querySelectorAll("main h1, main h2, main h3, section h1, section h2, section h3, article h2, article h3")]
        .filter(h => !strip.contains(h) && h.textContent.trim());
      // a heading matches on its own words, or on the short block it heads (a card's line, a row's note)
      const hay = (h) => { const box = h.parentElement, t = box && box.textContent.length < 500 ? box.textContent : h.textContent; return t.toLowerCase(); };
      const show = () => {
        const q = input.value.trim().toLowerCase();
        const hits = heads.filter(h => !q || hay(h).includes(q)).slice(0, 7);
        list.innerHTML = hits.length ? hits.map((h, i) => `<li><button type="button" data-i="${heads.indexOf(h)}"${i === 0 ? ' class="first"' : ""}>${esc(h.textContent.trim().replace(/\s+/g, " ").toLowerCase())}</button></li>`).join("")
          : `<li class="none">nothing on this page</li>`;
        list.querySelectorAll("button").forEach(b => b.addEventListener("click", () => go(heads[+b.dataset.i])));
      };
      const go = (h) => { if (!h) return; toggleSearch(false); h.scrollIntoView({ behavior: reducedMotion ? "auto" : "smooth", block: "start" }); };
      input.addEventListener("input", show);
      input.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); const b = list.querySelector("button"); if (b) go(heads[+b.dataset.i]); } });
      show();
      requestAnimationFrame(() => { finder?.classList.add("is-open"); input.focus({ preventScroll: true }); });
      fire("search-open");
    } else if (finder) {
      const f = finder; finder = null; f.classList.remove("is-open"); setTimeout(() => f.remove(), reducedMotion ? 0 : 300);
    }
  }

  listen(document, "keydown", (e) => { if (e.key === "Escape") { if (state.menuOpen) toggleMenu(false); if (state.searchOpen) toggleSearch(false); } });
  listen(document, "pointerdown", (e) => {
    if (state.searchOpen && finder && !finder.contains(e.target) && !e.target.closest(".strip-icon.search")) toggleSearch(false);
    if (state.menuOpen && k["menu-icon"] === "dropdown" && panel && !panel.contains(e.target) && !e.target.closest(".strip-icon.menu")) toggleMenu(false);
  });
  listen(window, "resize", () => paintMode());

  const media = document.createElement("style");
  media.className = "lowercase-nav-strip-style";
  document.head.appendChild(media);
  stage.appendChild(strip);
  apply(); render();
  document.fonts?.ready.then(paintMode);

  const STRUCT = ["links", "mode-radio", "mode-labels", "menu-icon", "search", "glyph", "wordmark", "dim-unbuilt", "track-sections", "anchor-marks", "*"];
  return {
    update(next) {
      Object.assign(k, next);
      apply();
      if (Object.keys(next).some(key => STRUCT.includes(key))) { if (state.menuOpen) toggleMenu(false); if (state.searchOpen) toggleSearch(false); render(); }
      else if ("current" in next) setCurrent(k.current | 0, true);
    },
    destroy() { io?.disconnect(); off.forEach(f => f()); panel?.remove(); finder?.remove(); strip.remove(); media.remove(); },
    el: strip, setMode, setCurrent, toggleMenu, toggleSearch, state, values: k,
  };
}
