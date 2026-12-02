// library/features/object-card-modal/feature.js
// Tapping an archive piece opens a scrim over the page and one centred card: a head line, the object
// art rising in on an overshoot curve, a provenance line and a filed-under pill. Our own build of the
// technique in library/sources/sites/found.yaml (study only). No libraries: DOM, transforms and CSS.
import { reducedMotion } from "../../demo-kit/kit.js";

export const defaults = {
  "scrim": "rgba(4,6,31,0.6)",
  "scrim-blur": 0,
  "card-width": 1360, "card-height": 840,
  "corner-radius": 20,
  "rise-time": 0.5,
  "rise-easing": "cubic-bezier(.2,.9,.25,1.1)",
  "art-aspect": "600 / 444",
  "filed-under-row": true,
  "credit-line": true,
  "keyword-row": false,
  "close-button": 48,
  "focus-ring-inside": true,
  "close-on-escape": true,
  "fold-layout": true,
  "open-multiple": false,
  "card-fill": "#ffffff",
  "card-ink": "#1129e2",
  "auto-open-events": true,            // listen for `card-open` events the gallery/keepsakes dispatch
};

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const stage = (root.matches && root.matches(".viewport-scale-frame-stage")) ? root
    : (root.querySelector(".viewport-scale-frame-stage") || document.body);
  const scrim = document.createElement("div");
  scrim.className = "card-scrim";
  const card = document.createElement("div");
  card.className = "object-card";
  card.setAttribute("role", "dialog");
  card.setAttribute("aria-modal", "true");
  card.setAttribute("aria-label", "Object");
  const state = { open: false, last: null };
  let opener = null;

  function build(d) {
    card.textContent = "";
    const head = document.createElement("header");
    head.className = "card-head";
    const h = document.createElement("h3"); h.className = "card-title"; h.textContent = d.title || "";
    head.append(h);
    if (k["credit-line"]) { const c = document.createElement("p"); c.className = "card-credit";
      c.textContent = d.credit || d.note || ""; head.append(c); }
    const art = document.createElement("figure"); art.className = "card-art";
    if (d.src) {
      const im = document.createElement("img");
      im.src = d.src; im.alt = d.alt || d.title || "object";
      art.append(im);
    }
    if (k["keyword-row"] && d.keywords) {
      const kw = document.createElement("p"); kw.className = "card-keywords";
      kw.textContent = d.keywords.join(" · ");
      art.append(kw);
    }
    const filed = document.createElement("div");
    filed.className = "filed-row";
    if (k["filed-under-row"]) {
      const chip = document.createElement("span"); chip.className = "filed-thumb";
      chip.style.backgroundImage = d.folder ? `url("${d.folder}")` : "";
      const lab = document.createElement("span"); lab.className = "filed-label";
      lab.textContent = d.tag || d.filed || "";
      filed.append(chip, lab);
    }
    const close = document.createElement("button");
    close.className = "card-close";
    close.type = "button";
    close.setAttribute("aria-label", "Close");
    close.textContent = "×";
    close.addEventListener("click", () => setOpen(false));
    card.append(head, art, filed, close);
    card.style.setProperty("--card-w", k["card-width"] + "u");
    card.style.setProperty("--card-h", k["card-height"] + "u");
    card.style.setProperty("--card-r", k["corner-radius"] + "u");
    card.style.setProperty("--rise", k["rise-time"] + "s");
    card.style.setProperty("--rise-ease", k["rise-easing"]);
    card.style.setProperty("--art-ar", k["art-aspect"]);
    card.style.setProperty("--close-size", k["close-button"] + "px");
    card.style.setProperty("--card-fill", k["card-fill"]);
    card.style.setProperty("--card-ink", k["card-ink"]);
    scrim.style.setProperty("--scrim", k["scrim"]);
    scrim.style.setProperty("--scrim-blur", k["scrim-blur"] + "px");
    card.classList.toggle("card-fold", !!k["fold-layout"]);
    scrim.style.setProperty("--scrim-focus", k["focus-ring-inside"] ? "-6px" : "4px");
  }

  function setOpen(wantOpen, d) {                       // open/close, keeping the trigger for later
    if (wantOpen && !state.open && d) {
      state.last = document.activeElement;
      build(d);
      stage.append(scrim, card);
      state.open = true;
      card.removeAttribute("inert");
      if (reducedMotion) card.classList.add("card-still");
    } else if (!wantOpen && state.open) {
      state.open = false;
      scrim.remove(); card.remove();
      if (state.last && state.last.focus) { try { state.last.focus(); } catch {} }
      state.last = null;
    }
  }

  const onKey = (e) => {
    if (!k["close-on-escape"]) return;
    if (e.key === "Escape" && state.open) { setOpen(false); e.preventDefault(); }
  };
  addEventListener("keydown", onKey, true);
  const onEvent = (e) => {
    const d = e.detail || {};
    if (state.open && !k["open-multiple"]) return;
    setOpen(true, d);
  };
  if (k["auto-open-events"]) stage.addEventListener("card-open", onEvent, true);

  return {
    update(next) { Object.assign(k, next); if (state.open) build(state.detail || {}); },
    destroy() {
      scrim.remove(); card.remove();
      removeEventListener("keydown", onKey, true);
      if (k["auto-open-events"]) stage.removeEventListener("card-open", onEvent, true);
    },
    open: (detail) => setOpen(true, detail),
    close: () => setOpen(false),
    state, values: k,
  };
}
