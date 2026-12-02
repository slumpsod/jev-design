// library/features/object-card-modal/feature.js
// Tapping an archive piece opens a scrim over the page and one centred card: a head line, the object
// art rising in on an overshoot curve, and a foot row - a hairline pill saying which folder it is filed
// under, with the credit. Our own build of the technique in library/sources/sites/found.yaml (study only).
// No libraries: DOM, transforms and CSS.
//
// It is a real modal dialog: focus moves into the card and stays there (Tab cycles inside it), the page
// behind stops scrolling, Escape, the close button and a click on the scrim close it, and focus goes back
// to whatever opened it. Open it with handle.open(detail) or a bubbling `card-open` event on the stage;
// detail is { title, src, alt, credit | caption | note, filed | tag | kind, folder, keywords, id }.
// It answers with `card-closed` on the stage, so a grid that marked a cell open can unmark it.
import { reducedMotion } from "../../demo-kit/kit.js";

export const defaults = {
  "scrim": "rgba(4,6,31,0.6)",
  "scrim-blur": 0,
  "card-width": 1360, "card-height": 840,   // design units (--u; 1px when the page has none), capped to the window
  "corner-radius": 20,
  "rise-time": 0.5,
  "rise-easing": "cubic-bezier(.2,.9,.25,1.1)",
  "art-aspect": "600 / 444",
  "filed-under-row": true,
  "filed-word": "filed under",
  "credit-line": true,
  "keyword-row": false,
  "close-button": 48,
  "focus-ring-inside": true,
  "close-on-escape": true,
  "close-on-scrim": true,
  "lock-scroll": true,
  "fold-layout": true,
  "open-multiple": false,                    // true: a second open replaces the card; false: it is ignored while one is open
  "card-fill": "#ffffff",
  "card-ink": "#1129e2",
  "auto-open-events": true,                  // listen for `card-open` events the gallery/keepsakes dispatch
};

const X = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 5l10 10M15 5 5 15" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>';
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
let uid = 0;

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const id = "ocm" + (++uid);
  const stage = (root.matches && root.matches(".viewport-scale-frame-stage")) ? root
    : (root.querySelector && root.querySelector(".viewport-scale-frame-stage")) || document.body;
  const layer = document.createElement("div");
  layer.className = "object-card-layer";
  layer.hidden = true;
  layer.innerHTML = `<div class="card-scrim"></div>
    <div class="object-card" role="dialog" aria-modal="true" aria-labelledby="${id}-t"></div>`;
  const scrim = layer.firstElementChild, card = layer.lastElementChild;
  stage.appendChild(layer);
  const state = { open: false, last: null, detail: null };
  let closing = 0, lockStyle = null;

  function style() {
    const p = (n, v) => layer.style.setProperty(n, v);
    p("--card-w", k["card-width"]); p("--card-h", k["card-height"]); p("--card-r", k["corner-radius"]);
    p("--rise", k["rise-time"] + "s"); p("--rise-ease", k["rise-easing"]); p("--art-ar", k["art-aspect"]);
    p("--close-size", k["close-button"]); p("--card-fill", k["card-fill"]); p("--card-ink", k["card-ink"]);
    p("--scrim", k.scrim); p("--scrim-blur", k["scrim-blur"] + "px");
    p("--focus-offset", k["focus-ring-inside"] ? "-4px" : "3px");
    layer.classList.toggle("card-fold", !!k["fold-layout"]);
    layer.classList.toggle("card-still", reducedMotion);
  }

  function build(d) {
    state.detail = d;
    const credit = d.credit || d.caption || d.note || "";
    const filed = d.filed || d.tag || d.kind || "";
    const keys = Array.isArray(d.keywords) ? d.keywords : [];
    card.innerHTML = `
      <header class="card-head">
        ${d.id ? `<span class="card-num">${esc(d.id)}</span>` : ""}
        <h3 class="card-title" id="${id}-t">${esc(d.title || d.alt || "object")}</h3>
        <button type="button" class="card-close" aria-label="Close">${X}</button>
      </header>
      <figure class="card-art">${d.src ? `<img src="${esc(d.src)}" alt="${esc(d.alt || d.title || "")}" decoding="async">` : ""}</figure>
      <footer class="card-foot">
        ${k["filed-under-row"] && (filed || d.folder) ? `<span class="filed-row">${d.folder ? `<span class="filed-thumb" style="background-image:url('${esc(d.folder)}')"></span>` : '<span class="filed-thumb is-empty" aria-hidden="true"></span>'}<span class="filed-label"><span class="filed-word">${esc(k["filed-word"])}</span> ${esc(filed)}</span></span>` : ""}
        ${k["credit-line"] && credit ? `<p class="card-credit">${esc(credit)}</p>` : ""}
        ${k["keyword-row"] && keys.length ? `<p class="card-keywords">${keys.map(esc).join(" · ")}</p>` : ""}
      </footer>`;
    card.querySelector(".card-close").addEventListener("click", () => setOpen(false));
    const img = card.querySelector(".card-art img");
    if (img) { const fit = () => { if (img.naturalWidth) card.style.setProperty("--img-ar", `${img.naturalWidth} / ${img.naturalHeight}`); };
      img.complete ? fit() : img.addEventListener("load", fit, { once: true }); }
  }

  function lock(on) {
    if (!k["lock-scroll"]) return;
    const html = document.documentElement;
    if (on && !lockStyle) {
      const gap = innerWidth - html.clientWidth;
      lockStyle = { o: html.style.overflow, p: html.style.paddingRight };
      html.style.overflow = "hidden"; if (gap > 0) html.style.paddingRight = gap + "px";
      window.lenis?.stop?.();
    } else if (!on && lockStyle) {
      html.style.overflow = lockStyle.o; html.style.paddingRight = lockStyle.p; lockStyle = null;
      window.lenis?.start?.();
    }
  }

  function setOpen(want, d) {
    if (want) {
      if (!d) return;
      if (state.open && !k["open-multiple"]) return;
      clearTimeout(closing);
      if (!state.open) state.last = document.activeElement;
      build(d);
      layer.hidden = false;
      layer.classList.remove("is-open", "is-closing");
      void layer.offsetWidth;                                   // restart the entrance for a replaced card
      layer.classList.add("is-open");
      state.open = true;
      lock(true);
      card.querySelector(".card-close").focus({ preventScroll: true });
    } else if (state.open) {
      state.open = false;
      layer.classList.remove("is-open"); layer.classList.add("is-closing");
      closing = setTimeout(() => { layer.hidden = true; layer.classList.remove("is-closing"); }, reducedMotion ? 0 : 320);
      lock(false);
      const back = state.last; state.last = null;
      if (back && back.focus && document.contains(back)) { try { back.focus({ preventScroll: true }); } catch {} }
      stage.dispatchEvent(new CustomEvent("card-closed", { bubbles: true, detail: state.detail }));
    }
  }

  // keyboard: Escape closes; Tab and Shift+Tab cycle inside the card while it is open
  const onKey = (e) => {
    if (!state.open) return;
    if (e.key === "Escape" && k["close-on-escape"]) { e.preventDefault(); setOpen(false); return; }
    if (e.key !== "Tab") return;
    const f = [...card.querySelectorAll("button, a[href], [tabindex]:not([tabindex='-1'])")].filter(el => !el.disabled);
    if (!f.length) { e.preventDefault(); return; }
    const first = f[0], last = f[f.length - 1];
    if (!card.contains(document.activeElement)) { e.preventDefault(); first.focus(); }
    else if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  };
  addEventListener("keydown", onKey, true);
  scrim.addEventListener("click", () => { if (k["close-on-scrim"]) setOpen(false); });
  const onEvent = (e) => setOpen(true, e.detail || {});
  if (k["auto-open-events"]) stage.addEventListener("card-open", onEvent, true);

  style();
  return {
    update(next) { Object.assign(k, next); style(); if (state.open && state.detail) build(state.detail); },
    destroy() {
      clearTimeout(closing); lock(false); layer.remove();
      removeEventListener("keydown", onKey, true);
      stage.removeEventListener("card-open", onEvent, true);
    },
    open: (detail) => setOpen(true, detail),
    close: () => setOpen(false),
    el: layer, card, state, values: k,
  };
}
