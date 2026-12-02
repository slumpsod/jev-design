// library/features/inertia-drag-archive-grid/feature.js
//
// A hairline archive grid deliberately built bigger than the window and parked off the edges, so its
// 1px gaps cross the page as background while most cells stay off-screen. The whole grid is ONE transform:
// JS writes two custom properties (--gx/--gy), drops the transition while a pointer owns it, and on
// release the transform transitions back on a single cubic-bezier - that one curve is the whole feeling
// of inertia. Inside a cell, one progress number (--p) crossfades the stack: the folder front fades at
// 1 - p, the print it holds comes in at min(1, 2p) while rising a lift, rotating by its own --rot and
// scaling by scale-bump, with a caption plate riding up on top. A fixed intro block keeps the grid geometry
// at a higher z-index and never moves, so the grid drifts under a set caption.
//
// Adapted from codrops/ConnectedGrid (MIT, (c) Codrops)  - per-cell measured layout, one timeline per grid
//     item with position-derived origins, and the reduced-motion fade fallback (js/index.js, js/utils.js).
// Adapted from codrops/DoubleImageHover (MIT, (c) Codrops) - the enter/leave state machine for a two-layer
//     image swap: an isActive guard so a hover and a focus never play it twice, keyboard focus counted with
//     :focus-visible, and a short crossfade instead of the effect under reduced motion (js/doubleImageEffect.js,
//     js/fx1.js).
// Adapted from codrops/InlineHoverReveals js/follow.js (MIT, (c) Codrops) - pointer velocity, the damped
//     pointer-follow, and GSAP tweens of a CSS custom property (--p here, --tape there).
// Adapted from codrops/ElasticGridScroll + codrops/ConnectedGrid (MIT, (c) Codrops) - the Lenis -> ScrollTrigger
//     wiring and the "only rebuild when the column count changed" resize rule.
// Our own build of the technique described in library/sources/sites/found.yaml: study only, no code, copy or
// images from that site. GSAP comes from the kit's pinned CDN (GreenSock standard no-charge licence).
//
// The module ships no content: every cell, caption and tag comes from the `cells` knob, the fixed caption
// block is left empty for the page to fill (mount returns it as `intro`).
import { CDN, reducedMotion, coarsePointer } from "../../demo-kit/kit.js";

export const defaults = {
  columns: "333fr 338fr 333fr 330fr 333fr 333fr 333fr 333fr",
  rows: 5,
  oversize: 1.4,                       // one factor for both axes, or [x, y] (studied [1.34, 1.67])
  "hairline-colour": "#5e6eeb",
  "cell-fill": "#1129e2",
  "ink-colour": "#ffffff",
  "hairline-width": 1,
  "settle-time": 0.8,
  "settle-easing": "cubic-bezier(.2,.8,.2,1)",
  "drag-clamp": 0.25,
  "parallax-opposite-pointer": false,
  crossfade: 0,                     // the resting bank is closed drawers; 1 is the fully-open end of the scrub
  lift: 50,
  "reveal-rotate": 8,
  "scale-bump": 1.06,
  "caption-tag": "14 design units, 500 weight, -0.06em, page-colour plate, radius 9",
  "decoy-cells": true,
  "intro-cell": "column 4 span 2, row 3",
  "page-mode": "drift",
  "keyboard-access": true,
  cells: [],                           // [{folder, object, alt, caption, tag, id}] - cycled to fill the grid
  "click-opens-card": true,
};

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const _g = await import(CDN.gsap); const gsap = _g.gsap || _g.default;   // GSAP 3.15 from the kit's pinned CDN

  // ---------------------------------------------------------------- the surface
  const field = document.createElement("div");
  field.className = "archive-field";
  field.setAttribute("aria-hidden", "true");
  const grid = document.createElement("div");
  grid.className = "archive-grid";                      // the class all the grid styling hangs off
  grid.setAttribute("aria-label", "Archive");
  const intro = document.createElement("div");
  intro.className = "archive-intro";
  const slot = document.createElement("div");
  slot.className = "intro-slot";                // empty on purpose: the page writes its own caption
  intro.appendChild(slot);
  field.appendChild(grid);
  field.appendChild(intro);
  root.appendChild(field);

  const state = { gx: 0, gy: 0, tx: 0, ty: 0, dragging: false, cells: [], open: [], raf: 0, ring: 0 };
  const bound = [];                               // listeners to remove in destroy()
  const on = (el, type, fn, opts) => { el.addEventListener(type, fn, opts); bound.push([el, type, fn, opts]); };
  let tween = null;


  // ---------------------------------------------------------------- reading the string knobs
  // caption-tag is one spec line; the numbers come out of it so the panel can retype it live.
  function readCaption(spec) {
    const grab = (re, fallback) => { const m = spec.match(re); return m ? parseFloat(m[1]) : fallback; };
    return {
      units: grab(/(-?[0-9.]+)\s*(design units|px)/, 14),
      weight: grab(/([0-9]{3,4})\s*weight/, 500),
      track: grab(/(-?0?\.?[0-9]+)em/, -0.06),
      radius: grab(/radius\s*([0-9.]+)/, 9),
      plate: /page-colour/.test(spec),
    };
  }
  // oversize: one factor for both axes, or [x, y] for a grid that hangs further one way than the other
  function oversizeFactors() {
    const v = Array.isArray(k.oversize) ? k.oversize : [k.oversize, k.oversize];
    return [Math.max(1, +v[0] || 1), Math.max(1, +v[1] || 1)];
  }

  // ---------------------------------------------------------------- geometry
  let mode = k["page-mode"] === "scroll-list" ? "scroll-list" : "drift";

  function trackLists() {
    if (mode === "scroll-list") {                       // the same markup as an ordinary index: 2-4 equal columns
      const n = innerWidth > 980 ? 4 : innerWidth > 620 ? 3 : 2;
      return { cols: `repeat(${n}, 1fr)`, rows: "none", nCols: n, nRows: 0 };
    }
    const cols = (k.columns || "333fr 338fr 333fr 330fr 333fr 333fr 333fr 333fr").split(/\s+/).filter(Boolean);
    const ring = mode === "drift" && !!k["decoy-cells"] ? 1 : 0;
    state.ring = ring;
    // the decoy ring copies the weight of the track it protects, so the hairlines stay honest
    const weights = ring ? [cols[0], ...cols, cols[cols.length - 1]] : cols;
    return { cols: weights.join(" "), rows: `repeat(${Math.max(1, Math.round(+k.rows || 5)) + ring * 2}, 1fr)`,
             nCols: weights.length, nRows: Math.max(1, Math.round(+k.rows || 5)) + ring * 2 };
  }

  function build() {
    grid.textContent = "";
    grid.classList.toggle("archive-list", mode === "scroll-list");
    field.classList.toggle("is-list", mode === "scroll-list");
    const t = trackLists();
    state.nCols = t.nCols; state.nRows = t.nRows;
    field.style.setProperty("--ag-cols", t.cols);     // on the field, so the fixed intro overlay shares the
    field.style.setProperty("--ag-rows", t.rows);     // geometry and the caption lands in a real cell
    const records = k.cells.length ? k.cells : [{}];
    // drift: every track gets a cell (the ring cells are the decoys). list: an index of the pieces.
    const count = mode === "scroll-list"
      ? Math.max(records.length, 6) * t.nCols
      : t.nCols * t.nRows;
    state.cells = [];
    for (let i = 0; i < count; i++) {
      const r = Math.floor(i / state.nCols), c = i % state.nCols;
      const edge = state.ring && (r === 0 || c === 0 || r === state.nRows - 1 || c === state.nCols - 1);
      state.cells.push(addCell(records, i, edge));
    }
    placeIntro();
    measure();
    applyP();
    retab();
  }

  function addCell(records, i, edge) {
    const rec = records[i % records.length];
    const cell = document.createElement("div");
    cell.className = "archive-cell" + (edge ? " archive-decoy" : "");
    cell.style.setProperty("--p", 0);
    cell.style.setProperty("--rot", 0);
    if (edge) {
      cell.setAttribute("aria-hidden", "true");         // decoys ring the outside edge and say nothing
    } else {
      const label = (rec.tag || rec.caption || rec.alt || "archive item") + (rec.id ? ", " + rec.id : "");
      cell.setAttribute("role", "button");
      cell.setAttribute("aria-label", label);
      cell.tabIndex = k["keyboard-access"] ? 0 : -1;
      cell.appendChild(el("archive-plate",
        `<span class="archive-num">${rec.id ?? String(i + 1).padStart(3, "0")}</span>` +
        `<span class="archive-name">${rec.tag ?? rec.caption ?? ""}</span>` +
        (rec.object ? `<span class="archive-print"><img src="${rec.object}" alt="" loading="lazy" decoding="async"></span>` : "")));
      cell.appendChild(el("archive-object", rec.object
        ? `<img src="${rec.object}" alt="${rec.alt ?? rec.tag ?? ""}" loading="lazy" decoding="async">` : ""));
      cell.appendChild(el("archive-caption", rec.caption ?? ""));
      cell.appendChild(el("archive-tag", rec.tag ?? ""));
      // its own --rot, hashed from the index so no two prints settle alike
      cell.dataset.rot = ((Math.sin(i * 12.9898) * 0.5 + 0.5) * 1.4 - 0.7);
    }
    grid.appendChild(cell);
    return cell;
  }

  function el(cls, html) {
    const s = document.createElement("div");
    s.className = cls;
    s.innerHTML = html || "";
    return s;
  }

  // the fixed caption block sits in the grid geometry again (not on the drifting grid), so the grid
  // slides under it. "column 4 span 2, row 3" is read straight out of the knob.
  function placeIntro() {
    slot.style.gridColumn = ""; slot.style.gridRow = "";
    const m = (k["intro-cell"] || "").match(/column\s*(\d+)(?:\s*span\s*(\d+))?[^,]*,?\s*row\s*(\d+)/i);
    if (m) {
      const off = state.ring;                       // the ring shifts every inner index by one track
      slot.style.gridColumn = `${+m[1] + off} / span ${+(m[2] || 1)}`;
      slot.style.gridRow = `${+m[3] + off}`;
    } else {
      slot.style.gridColumn = `${Math.ceil(state.nCols / 2) - 1} / span 2`;
      slot.style.gridRow = `${Math.ceil(state.nRows / 2) || 1}`;
    }
  }

  // A design unit is 1/50 of the measured cell, so the studied lift of 50 raises a print exactly one
  // cell however many columns there are, and the caption scales with its cell instead of with the viewport.
  function measure() {
    const probe = state.cells.find(c => !c.classList.contains("archive-decoy")) || state.cells[0];
    if (!probe) return;
    const r = probe.getBoundingClientRect();
    if (!r.width) return;
    grid.style.setProperty("--ag-cw", r.width.toFixed(2) + "px");
    grid.style.setProperty("--ag-ch", r.height.toFixed(2) + "px");
    const cap = readCaption(k["caption-tag"]);
    const scale = cap.units / 14;                 // the studied spec's 14 design units at the studied cell
    const size = Math.max(10, Math.min(28, r.width * 0.075 * scale));
    grid.style.setProperty("--ag-cap", size.toFixed(2) + "px");
    grid.style.setProperty("--ag-cap-weight", cap.weight);
    grid.style.setProperty("--ag-cap-track", cap.track + "em");
    grid.style.setProperty("--ag-cap-radius", cap.radius + "px");
    grid.style.setProperty("--ag-cap-plate", cap.plate ? "var(--ag-fill)" : "transparent");
    for (const c of state.cells) if (c.dataset.rot) c.style.setProperty("--rot", (+c.dataset.rot * k["reveal-rotate"]).toFixed(2));
  }

  // ---------------------------------------------------------------- the look, live
  function applyVars() {
    const s = field.style;                     // vars live on the field, so the grid and the intro share them
    const [ox, oy] = oversizeFactors();
    s.setProperty("--ag-ox", ox);
    s.setProperty("--ag-oy", oy);
    s.setProperty("--ag-hair", k["hairline-colour"]);
    s.setProperty("--ag-fill", k["cell-fill"]);
    s.setProperty("--ag-ink", k["ink-colour"]);
    s.setProperty("--ag-hairw", Math.max(1, Math.round(k["hairline-width"])) + "px");
    s.setProperty("--ag-settle", (reducedMotion ? 0 : Math.max(0.05, +k["settle-time"] || 0.8)) + "s");
    s.setProperty("--ag-ease", k["settle-easing"] || "cubic-bezier(.2,.8,.2,1)");
    s.setProperty("--ag-lift", Math.max(0, +k.lift || 0));
    s.setProperty("--ag-bump", Math.max(1, +k["scale-bump"] || 1));
    s.setProperty("--ag-clamp", k["drag-clamp"]);
  }

  // ---------------------------------------------------------------- the drift: one transform, two custom props
  const limits = () => [innerWidth * (k["drag-clamp"] || 0), innerHeight * (k["drag-clamp"] || 0)];
  const clampTo = (x, y) => {
    const [lx, ly] = limits();
    return [Math.max(-lx, Math.min(lx, x)), Math.max(-ly, Math.min(ly, y))];
  };
  function writeDrift() {                          // the CSS transition on the transform does the easing
    grid.style.setProperty("--gx", state.gx.toFixed(1) + "px");
    grid.style.setProperty("--gy", state.gy.toFixed(1) + "px");
    grid.style.setProperty("--lx", state.lx.toFixed(1) + "px");
    grid.style.setProperty("--ly", state.ly.toFixed(1) + "px");
  }

  let drag = null, last = { x: 0, y: 0, t: 0 }, vel = { x: 0, y: 0 }, target = { x: 0, y: 0 };

  function endDrag() {
    if (!drag) return;
    // the flick: where the grid would have been if the pointer kept going for another 0.14s, clamped.
    // From here the transform transitions back on settle-time/easing, which is the whole settle.
    const lead = reducedMotion ? 0 : 140;
    const [x, y] = clampTo(state.gx + vel.x * lead, state.gy + vel.y * lead);
    drag = null;
    grid.classList.remove("is-dragging");
    state.gx = x; state.gy = y;
    writeDrift();
    retab();
  }

  function bindPointer() {
    on(grid, "pointerdown", (ev) => {
      if (mode === "scroll-list") return;             // the list variant keeps native scrolling (touch-action: pan-y)
      drag = { x0: ev.clientX, y0: ev.clientY, bx: state.gx, by: state.gy, moved: 0 };
      grid.classList.add("is-dragging");
      try { grid.setPointerCapture(ev.pointerId); } catch {}
      last = { x: ev.clientX, y: ev.clientY, t: performance.now() };
      vel = { x: 0, y: 0 };
    }, { passive: true });
    on(window, "pointermove", (ev) => {
      const t = performance.now(), dt = Math.max(8, t - last.t);
      vel = { x: (ev.clientX - last.x) / dt, y: (ev.clientY - last.y) / dt };   // px per ms
      last = { x: ev.clientX, y: ev.clientY, t };
      pointer.x = ev.clientX; pointer.y = ev.clientY;
      if (!drag) return;
      drag.moved = Math.max(drag.moved, Math.abs(ev.clientX - drag.x0) + Math.abs(ev.clientY - drag.y0));
      const [x, y] = clampTo(drag.bx + ev.clientX - drag.x0, drag.by + ev.clientY - drag.y0);
      state.gx = x; state.gy = y;
      writeDrift();                                       // transition:none while the pointer owns it
    }, { passive: true });
    on(window, "pointerup", endDrag, { passive: true });
    on(window, "pointercancel", endDrag, { passive: true });
  }

  // In lens mode the studied grid drifted against the pointer: a knob here. Damped follow, opposite sign,
  // added to (never replacing) whatever the drag settled on.
  let pointer = { x: innerWidth / 2, y: innerHeight / 2 }, follow = 0;
  function bindParallax() {
    if (reducedMotion) return;
    state.raf = requestAnimationFrame(function loop() {
      const [lx, ly] = limits();
      const nx = (pointer.x / innerWidth - 0.5) * 2, ny = (pointer.y / innerHeight - 0.5) * 2;
      const amp = 0.22;
      target.x = -nx * lx * amp; target.y = -ny * ly * amp;
      const d = Math.abs(target.x - state.lx) + Math.abs(target.y - state.ly);
      if (d > 0.05) {
        state.lx += (target.x - state.lx) * 0.07;      // the lerp from follow.js: motion, never a jump
        state.ly += (target.y - state.ly) * 0.07;
        grid.classList.add("is-parallaxing");
        writeDrift();
      }
      state.raf = requestAnimationFrame(loop);
    });
  }

  // ---------------------------------------------------------------- inside a cell: one number, --p
  // State machine per cell (isActive guard: a hover and a focus must not play it twice), the same shape
  // as doubleImageEffect.js. Enter/leave are delegated on the grid so 40 cells cost four listeners.
  function cellOf(node) {
    if (!node || !node.classList) return null;
    const c = node.closest ? node.closest(".archive-cell") : null;
    return c && !c.classList.contains("archive-decoy") ? c : null;
  }
  function setP(cell, p, dur = 0.55) {
    if (!cell || cell.classList.contains("archive-decoy")) return;
    gsap.to(cell, { "--p": p, duration: reducedMotion ? 0 : dur, ease: "power3.out", overwrite: "auto" });
  }
  function enter(cell) {
    if (cell.classList.contains("is-active")) return;
    cell.classList.add("is-active");
    setP(cell, 1);
  }
  // a pointer leaving a cell returns it to ITS OWN base, not to the page-wide scrub: the page composes some
  // drawers open (and a tapped one stays open), and those must survive a hover crossing them.
  function leave(cell) {
    if (!cell.classList.contains("is-active")) return;
    cell.classList.remove("is-active");
    if (cell.classList.contains("is-open")) return;
    setP(cell, baseOf(cell), 0.7);
  }
  const bases = new Map();                       // per-cell progress base, set by the page or by a tap
  const baseOf = (cell) => (bases.has(cell) ? bases.get(cell) : k.crossfade);
  function openCard(cell) {
    if (!cell) return;
    const detail = {
      id: cell.querySelector(".archive-num")?.textContent ?? "",
      title: cell.querySelector(".archive-tag")?.textContent ?? "",
      caption: cell.querySelector(".archive-caption")?.textContent ?? "",
      alt: cell.querySelector(".archive-object img")?.getAttribute("alt") ?? "",
      src: cell.querySelector(".archive-object img")?.getAttribute("src") ?? "",
    };
    cell.classList.toggle("is-open");
    cell.classList.add("is-active");
    if (cell.classList.contains("is-open")) bases.set(cell, 1); else bases.delete(cell);
    setP(cell, 1, 0.6);
    if (cell.classList.contains("is-open")) {
      cell.dispatchEvent(new CustomEvent("card-open", { detail, bubbles: true }));
    } else {
      cell.dispatchEvent(new CustomEvent("card-close", { detail, bubbles: true }));
    }
    retab();
  }

  function bindCells() {
    on(grid, "pointerover", (ev) => { const c = cellOf(ev.target); if (c) enter(c); }, { passive: true });
    on(grid, "pointerout", (ev) => {                     // leaving for a child of the same cell is not a leave
      const from = cellOf(ev.target), to = cellOf(ev.relatedTarget);
      if (from && from !== to) leave(from);
    }, { passive: true });
    on(grid, "focusin", (ev) => { if (ev.target.matches(":focus-visible")) enter(cellOf(ev.target)); }, { passive: true });
    on(grid, "focusout", (ev) => leave(cellOf(ev.target)), { passive: true });
    on(grid, "click", (ev) => {                        // a tap that was not a drag opens the cell
      const c = cellOf(ev.target);
      if (!c) return;
      if (tapMoved > 8) { tapMoved = 0; return; }
      openCard(c);
    });
    on(grid, "keydown", (ev) => {
      const c = cellOf(ev.target);
      if (!c || (ev.key !== "Enter" && ev.key !== " ")) return;
      ev.preventDefault();
      openCard(c);
    });
    on(grid, "pointerdown", (ev) => { tapMoved = 0; }, { passive: true, capture: true });
    on(window, "pointermove", () => { if (drag) tapMoved = drag.moved; }, { passive: true });
  }
  let tapMoved = 0;

  // the base progress for every cell: the crossfade knob scrubs the whole archive at once
  function applyP() {
    state.cells.forEach((c) => {
      if (c.classList.contains("archive-decoy")) return;
      const p = c.classList.contains("is-active") || c.classList.contains("is-open") ? 1 : baseOf(c);
      setP(c, p, 0.6);
    });
  }

  // only cells on screen are worth a tab stop; the ring and the off-screen drift cells are skipped
  function retab() {
    if (mode === "scroll-list" || !k["keyboard-access"]) {
      state.cells.forEach((c) => { if (!c.classList.contains("archive-decoy")) c.tabIndex = k["keyboard-access"] ? 0 : -1; });
      return;
    }
    requestAnimationFrame(() => {
      for (const c of state.cells) {
        if (c.classList.contains("archive-decoy")) continue;
        const r = c.getBoundingClientRect();
        const on = r.right > 8 && r.bottom > 8 && r.left < innerWidth - 8 && r.top < innerHeight - 8;
        c.tabIndex = on ? 0 : -1;
      }
    });
  }

  // ---------------------------------------------------------------- wiring it up
  applyVars();
  build();
  bindPointer();
  bindCells();
  if (k["parallax-opposite-pointer"]) bindParallax();
  state.lx = state.ly = 0;

  // The studied rule: only rebuild when the track count changed, otherwise re-measure.
  let resizeTimer = 0;
  on(window, "resize", () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      applyVars();
      const t = trackLists();
      if (t.nCols !== state.nCols || t.nRows !== state.nRows) build(); else { measure(); retab(); }
    }, 180);
  });
  const ro = new ResizeObserver(() => measure());
  ro.observe(grid);

  // ---------------------------------------------------------------- the contract
  function update(next) {
    const before = { ...k };
    Object.assign(k, next);
    const structural = ["columns", "rows", "oversize", "decoy-cells", "cells", "page-mode"].some(
      (key) => JSON.stringify(before[key]) !== JSON.stringify(k[key]));
    mode = k["page-mode"] === "scroll-list" ? "scroll-list" : "drift";
    applyVars();
    if (structural) build();
    else if (before["intro-cell"] !== k["intro-cell"]) placeIntro();
    else measure();
    applyP();
    retab();
    const parallaxNow = !!k["parallax-opposite-pointer"];
    if (parallaxNow && !state.raf) bindParallax();
    if (!parallaxNow && state.raf) { cancelAnimationFrame(state.raf); state.raf = 0; state.lx = state.ly = 0; writeDrift(); }
  }

  function destroy() {
    bound.forEach(([el2, type, fn, opts]) => el2.removeEventListener(type, fn, opts));
    bound.length = 0;
    clearTimeout(resizeTimer);
    if (state.raf) cancelAnimationFrame(state.raf);
    ro.disconnect();
    gsap.killTweensOf(state.cells);
    field.remove();
  }

  return {
    update,
    destroy,
    el: field,
    grid,
    intro: slot,                                  // the fixed caption block: the page writes its own copy
    cells: () => state.cells.filter((c) => !c.classList.contains("archive-decoy")),
    state,
    // page-level motion (scroll, an intro drift) belongs to the page: it drives the same transform here.
    driftTo: (x, y, instant = false) => {
      [state.gx, state.gy] = clampTo(x, y);
      if (instant) {
        grid.classList.add("is-still");
        writeDrift();
        requestAnimationFrame(() => grid.classList.remove("is-still"));
      } else writeDrift();
    },
    open: (i) => openCard(state.cells.filter((c) => !c.classList.contains("archive-decoy"))[i]),
    // the page composes the bank: hold a drawer open at a progress of its own
    setBase: (cell, p) => {
      if (p === null || p === undefined) bases.delete(cell); else bases.set(cell, p);
      setP(cell, p ?? k.crossfade, 0.6);
    },
  };
}
