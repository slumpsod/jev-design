// library/features/inertia-drag-archive-grid/feature.js
// A hairline archive grid deliberately bigger than the window, parked off the edges so its 1px gaps
// cross the page as background; the whole grid is one transform, dragged with velocity and left to
// settle on a single cubic-bezier - that one easing is the feeling of inertia. Cells crossfade a folder
// cover into the object it holds. Content comes from the `cells` knob. Our own build of the technique
// in library/sources/sites/found.yaml (study only). No libraries: DOM, transforms and CSS.

export const defaults = {
  "columns": "333fr 338fr 333fr 330fr 333fr 333fr 333fr 333fr",
  "rows": 5,
  "oversize": 1.4,
  "hairline-colour": "#5e6eeb",
  "cell-fill": "#1129e2",
  "hairline-width": 1,
  "settle-time": 0.8,
  "settle-easing": "cubic-bezier(.2,.8,.2,1)",
  "drag-clamp": 0.25,
  "parallax-opposite-pointer": false,
  "crossfade": 1,
  "lift": 50,
  "reveal-rotate": 8,
  "scale-bump": 1.06,
  "caption-tag": "14 design units, 500 weight, -0.06em, page-colour plate, radius 9",
  "decoy-cells": true,
  "intro-cell": "column 4 span 2, row 3",
  "page-mode": "drift",
  "keyboard-access": true,
  "cells": [],                    // [{folder, object, alt, caption, tag}]
  "anchor-attribute": "data-web-anchor",
  "off-limit-attribute": "data-no-spider",
  "click-opens-card": true,
};

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const stage = (root.matches && root.matches(".viewport-scale-frame-stage")) ? root
    : (root.querySelector(".viewport-scale-frame-stage") || document.body);
  const grid = document.createElement("div");
  grid.className = "archive-grid";
  grid.setAttribute("aria-label", "Archive");
  const caption = document.createElement("div");
  caption.className = "archive-caption";
  stage.appendChild(grid);
  stage.appendChild(caption);
  const state = { x: 0, y: 0, dragging: false, vx: 0, vy: 0, cells: [] };
  const W = () => innerWidth, H = () => innerHeight;
  let raf = 0;

  function size() {                       // oversize takes one number, or [x, y] for a grid that
    const [ox, oy] = Array.isArray(k["oversize"]) ? k["oversize"] : [k["oversize"], k["oversize"]];   // hangs
    grid.style.width = (ox * 100) + "vw";                        // further than it is wide - the studied
    grid.style.height = (oy * 100) + "dvh";                     // page parked 133.3vw x 166.7dvh at
    grid.style.left = (-(ox - 1) / 2 * 100) + "vw";              // -16.65vw / -33.3dvh
    grid.style.top = (-(oy - 1) / 2 * 100) + "dvh";
    grid.style.gridTemplateColumns = k["columns"];
    grid.style.gridTemplateRows = `repeat(${k["rows"]}, 1fr)`;
    grid.style.gap = k["hairline-width"] + "px";
    grid.style.padding = k["hairline-width"] + "px";
    grid.style.background = k["hairline-colour"];
    grid.style.setProperty("--cell-fill", k["cell-fill"]);
    grid.style.setProperty("--lift", k["lift"] + "u");
    grid.style.setProperty("--reveal-rotate", k["reveal-rotate"] + "deg");
    grid.style.setProperty("--scale-bump", k["scale-bump"]);
    grid.style.setProperty("--crossfade", k["crossfade"]);
    grid.style.setProperty("--settle", k["settle-time"] + "s");
    grid.style.setProperty("--settle-ease", k["settle-easing"]);
  }

  function build() {
    grid.textContent = "";
    state.cells = [];
    const cells = k.cells || [];
    cells.forEach((c, i) => {
      const cell = document.createElement("div");
      cell.className = "archive-cell";
      cell.style.background = "var(--cell-fill)";
      if (c.decoy) { cell.setAttribute("aria-hidden", "true"); cell.classList.add("archive-decoy"); }
      const folder = document.createElement("div");
      folder.className = "cell-folder";
      folder.style.backgroundImage = c.folder ? `url("${c.folder}")` : "";
      const obj = document.createElement("div");
      obj.className = "cell-object";
      const im = document.createElement("img");
      im.src = c.object || c.folder || ""; im.alt = c.alt || ""; im.draggable = false;
      obj.append(im);
      const cap = document.createElement("span");
      cap.className = "cell-caption";
      cap.textContent = c.caption || "";
      const tag = document.createElement("span");
      tag.className = "cell-tag";
      tag.textContent = c.tag || "";
      cell.append(folder, obj, cap, tag);
      if (k["keyboard-access"]) {
        cell.setAttribute("role", "button");
        cell.tabIndex = 0;
        cell.setAttribute("aria-label", `${c.caption}, ${c.alt || "archive piece"}`);
      }
      if (k["anchor-attribute"]) cell.setAttribute(k["anchor-attribute"], "");
      if (k["click-opens-card"]) {
        const fire = () => stage.dispatchEvent(new CustomEvent("card-open", { bubbles: true,
          detail: { title: c.caption, note: c.alt, src: c.object || c.folder, alt: c.alt, tag: c.tag } }));
        cell.addEventListener("click", fire);
        cell.addEventListener("keydown", e => { if (e.key === "Enter") fire(); });
      }
      grid.append(cell);
      state.cells.push({ el: cell, data: c });
    });
    if (k["decoy-cells"]) {                       // duplicate cells ringing the edge stop seams showing
      grid.style.setProperty("--decoys", "1");
    }
  }

  function clampMove(nx, ny) {
    const lim = k["drag-clamp"];
    state.x = Math.max(-W() * lim, Math.min(W() * lim, nx));
    state.y = Math.max(-H() * lim, Math.min(H() * lim, ny));
    grid.style.setProperty("--gx", state.x + "px");
    grid.style.setProperty("--gy", state.y + "px");
  }

  function onDown(e) {
    if (k["page-mode"] !== "drift") return;
    if (e.target.closest && !e.target.closest(".archive-cell") && !e.target.closest(".archive-grid")) return;
    state.dragging = true;
    grid.classList.add("archive-dragging");
    startX = e.clientX; startY = e.clientY;
    baseX = state.x; baseY = state.y;
    last = e; lastT = performance.now();
  }
  function onMove(e) {
    if (!state.dragging) {
      if (k["parallax-opposite-pointer"]) clampMove(-(e.clientX / innerWidth - 0.5) * innerWidth * 0.08,
                                                    -(e.clientY / innerHeight - 0.5) * innerHeight * 0.08);
      return;
    }
    const nx = baseX + (e.clientX - startX), ny = baseY + (e.clientY - startY);
    const now = performance.now(), dt = Math.max(1, now - lastT);
    state.vx = (e.clientX - last.clientX) / dt * 16; state.vy = (e.clientY - last.clientY) / dt * 16;
    last = e; lastT = now;
    clampMove(nx, ny);
  }
  function onUp() {
    if (!state.dragging) return;
    state.dragging = false;
    grid.classList.remove("archive-dragging");
    // inertia: carry the release velocity a short way, then let the settle easing do the rest
    const carryX = state.x + Math.max(-160, Math.min(160, state.vx * 0.12));
    const carryY = state.y + Math.max(-160, Math.min(160, state.vy * 0.12));
    clampMove(carryX, carryY);
  }
  let startX = 0, startY = 0, baseX = 0, baseY = 0, last = { clientX: 0, clientY: 0 }, lastT = 0;

  function placeCaption() {                     // the caption block spans the middle cells and never drifts
    const g = grid.getBoundingClientRect();
    caption.style.left = (g.left + g.width * 0.38 - stage.getBoundingClientRect().left) + "px";
    caption.style.top = (g.top + g.height * 0.44 - stage.getBoundingClientRect().top) + "px";
  }

  size(); build(); placeCaption();
  const pd = (e) => onDown(e), pm = (e) => onMove(e), pu = () => onUp();
  addEventListener("pointerdown", pd, true);
  addEventListener("pointermove", pm, true);
  addEventListener("pointerup", pu, true);
  addEventListener("pointercancel", pu, true);
  const onR = () => { size(); placeCaption(); };
  addEventListener("resize", onR, true);

  return {
    update(next) {
      Object.assign(k, next);
      size(); build(); placeCaption();
    },
    destroy() {
      grid.remove(); caption.remove();
      ["pointerdown", "pointermove", "pointerup", "pointercancel", "resize"].forEach(t =>
        removeEventListener(t, t === "resize" ? onR : t === "pointerdown" ? pd : t === "pointermove" ? pm : pu, true));
    },
    state, values: k,
  };
}
