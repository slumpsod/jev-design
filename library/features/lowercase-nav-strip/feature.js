// library/features/lowercase-nav-strip/feature.js
// One flex row pinned to the top of the page colour: a split-glyph mark and a lowercase wordmark at
// left, a row of one-word section links in the middle, and at right a glass mode pill plus search and
// menu icon buttons. Built from the technique in library/sources/sites/found.yaml (study only).
// Everything it says comes from knobs. No libraries; the icon glyphs are inline SVG the module draws.
import { coarsePointer } from "../../demo-kit/kit.js";

export const defaults = {
  "links": ["home", "archive", "oddities", "experiments", "the drawer", "about", "contact"],
  "link-size": 22, "link-tracking": -0.08, "link-gap": 32,
  "current-section-mark": "strike-through",     // strike-through | underline | weight-only | colour
  "strike-thickness": 0.06,
  "dim-unbuilt": true,
  "mode-radio": "two-options",                  // two-options | three-options | none
  "mode-labels": ["silk", "lens"],
  "pill-style": "fill 10% white, blur 8px, 1px ring at 30%, radius 999px",
  "menu-icon": "full-screen-panel",
  "hide-links-under": 1100,
  "icon-size": 24,
  "focus-ring": "2px solid ink, offset 4px, radius 4px",
  "safe-area": true,
  "hit-area": 40,
  "wordmark": "",
  "top-inset": 41,                              // design units from the top edge to the row (the studied row centres ~69 units down)
  "wordmark-size": 36,                          // design units
  "glyph": "folder",                            // folder | split-square | circle-half | none
  "anchor-marks": true,                         // mark links + the mark as cursor-effect anchors
  "anchor-attribute": "data-web-anchor",
  "off-limit-attribute": "data-no-spider",
};

const SVG = {
  "folder": '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2.8 6.2a1.6 1.6 0 0 1 1.6-1.6h4.9l2.1 2.3h8.2a1.6 1.6 0 0 1 1.6 1.6v9.7a1.6 1.6 0 0 1-1.6 1.6H4.4a1.6 1.6 0 0 1-1.6-1.6z M2.8 10h18.4" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg>',
  "split-square": '<svg viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M12 3v18" stroke="currentColor" stroke-width="1.6"/></svg>',
  "circle-half": '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor"/></svg>',
  "none": "",
};
const GLASS = (s) => `background: rgba(255,255,255,.10); backdrop-filter: blur(8px);
  box-shadow: inset 0 0 0 1px rgba(255,255,255,.30); border-radius: 999px;`;

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const stage = (root.matches && root.matches(".viewport-scale-frame-stage")) ? root
    : (root.querySelector(".viewport-scale-frame-stage") || document.body);
  const strip = document.createElement("header");
  strip.className = "nav-strip";
  const state = { mode: 0, modes: [], menuOpen: false, links: [] };

  function glyph() {
    const a = document.createElement("a");
    a.className = "brand";
    a.href = "#top";
    a.innerHTML = (SVG[k.glyph] || "") + `<span class="brand-word">${k.wordmark}</span>`;
    return a;
  }
  function linksRow() {
    const nav = document.createElement("nav");
    nav.className = "strip-nav";
    nav.setAttribute("aria-label", "Sections");
    nav.textContent = "";
    state.links = [];
    (k.links || []).forEach((label, i) => {
      const a = document.createElement("a");
      a.textContent = String(label).toLowerCase();
      a.href = "#" + String(label).toLowerCase().replace(/\s+/g, "-");
      a.className = "strip-link";
      if (i === 0) a.setAttribute("data-current", "");      // the section you are in
      if (k["dim-unbuilt"] && i !== 0) a.setAttribute("data-unbuilt", "");   // the current section is never dimmed
      state.links.push(a);
      nav.append(a);
    });
    return nav;
  }
  function radio() {
    if (k["mode-radio"] === "none") return null;
    const box = document.createElement("div");
    box.className = "mode-radio";
    box.setAttribute("role", "radiogroup");
    box.setAttribute("aria-label", "Cursor mode");
    const labels = (k["mode-labels"] || []).slice(0, k["mode-radio"] === "three-options" ? 3 : 2);
    state.modeLabels = labels;
    state.modes = labels.map((label, i) => {
      const b = document.createElement("button");
      b.className = "mode-pill";
      b.type = "button";
      b.setAttribute("aria-pressed", i === state.mode ? "true" : "false");
      b.textContent = label;
      b.addEventListener("click", () => setMode(i));
      box.append(b);
      return b;
    });
    return box;
  }
  function icon(kind) {
    const b = document.createElement("button");
    b.className = "strip-icon " + kind;
    b.type = "button";
    b.setAttribute("aria-label", kind === "search" ? "Search" : "Menu");
    b.innerHTML = kind === "search"
      ? '<svg viewBox="0 0 24 24"><circle cx="10.5" cy="10.5" r="6.5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M15.5 15.5 21 21" stroke="currentColor" stroke-width="1.8"/></svg>'
      : '<svg viewBox="0 0 24 24"><path d="M3 6h18M3 12h18M3 18h18" stroke="currentColor" stroke-width="1.8"/></svg>';
    return b;
  }

  const menuBtn = icon("menu"), searchBtn = icon("search");
  menuBtn.addEventListener("click", () => {
    state.menuOpen = !state.menuOpen;
    strip.dispatchEvent(new CustomEvent("menu-toggle", { bubbles: true, detail: { open: state.menuOpen } }));
  });
  searchBtn.addEventListener("click", () => {
    strip.dispatchEvent(new CustomEvent("search-open", { bubbles: true }));
  });
  strip.append(glyph(), linksRow(), radio() || document.createElement("span"), searchBtn, menuBtn);
  stage.appendChild(strip);

  function setMode(i) {
    state.mode = i;
    state.modes.forEach((b, j) => b.setAttribute("aria-pressed", j === i ? "true" : "false"));
    strip.dispatchEvent(new CustomEvent("mode-change", { bubbles: true,
      detail: { mode: (state.modeLabels || [])[i], index: i } }));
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
    r.setProperty("--nav-mark", k["current-section-mark"]);
    strip.setAttribute("data-hide-links-at", String(k["hide-links-under"]));
    strip.classList.toggle("nav-radio-off", k["mode-radio"] === "none");
    if (k["safe-area"]) {
      strip.style.paddingTop = "var(--u-safe-top, 0px)";
      strip.style.paddingLeft = "var(--u-safe-left, 0px)";
      strip.style.paddingRight = "var(--u-safe-right, 0px)";
    }
    if (k["anchor-marks"]) {
      strip.querySelectorAll(".strip-link,.brand").forEach(el => el.setAttribute(k["anchor-attribute"], ""));
      strip.querySelectorAll(".mode-radio,.strip-icon").forEach(el => el.setAttribute(k["off-limit-attribute"], ""));
    }
    const mq = `max-width:${k["hide-links-under"]}px`;
    strip.dataset.hideLinksAt = mq;
    applyMedia();
  }

  const mediaStyle = document.createElement("style");
  mediaStyle.className = "lowercase-nav-strip-style";
  document.head.appendChild(mediaStyle);
  function applyMedia() {
    mediaStyle.textContent = `
      @media (max-width: ${k["hide-links-under"]}px) { .nav-strip .strip-nav { display: none; } }
      @media (prefers-reduced-motion: no-preference) { .nav-strip { transition: none; } }
      .nav-strip .mode-radio { ${GLASS()} padding: calc(4 * var(--u)); }
    `;
  }
  apply();
  const onR = () => apply();
  addEventListener("resize", onR, true);

  return {
    update(next) {
      Object.assign(k, next);
      const n = linksRow();
      strip.querySelector(".strip-nav") && strip.querySelector(".strip-nav").replaceWith(n);
      if (next["mode-radio"] !== undefined || next["mode-labels"] !== undefined) {
        const old = strip.querySelector(".mode-radio");
        old && old.replaceWith(radio() || document.createElement("span"));
      }
      apply();
    },
    destroy() { strip.remove(); mediaStyle.remove(); removeEventListener("resize", onR, true); },
    el: strip, setMode, state, values: k,
  };
}
