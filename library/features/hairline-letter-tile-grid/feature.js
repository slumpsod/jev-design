// library/features/hairline-letter-tile-grid/feature.js
// Our own build of the hairline letter plate recorded in library/sources/sites/wixtransparent.yaml (study only -
// none of that site's code, glyphs, clips or copy are used): a grid of square cells ruled in 1 px hairlines,
// paper and ink cells alternating, one glyph per cell, one cell carrying a pastel gradient and a much larger
// script letter, registration crosses at the corners, and - where the design wants them - keyed alpha clips
// sharing a cell with the type. No third-party code, matching the YAML's empty `needs:`.
export const defaults = {
  columns: 3, rows: 2,
  "cell-ratio": "1 / 1",
  "hairline-width": 1,
  "hairline-colour": null,               // null = the section's ink, so the rules invert with the ground
  "hairline-style": "solid",             // | dashed | mixed | none
  "fill-pattern": "checker",             // | authored-list | all-paper | all-ink | one-accent
  "fill-pattern-list": "LDDLDD",         // L = paper (light), D = ink (dark), A = accent, G = gradient
  "paper-colour": "#FFFFFF", "ink-colour": "#1B1B1B",
  letters: "ABCDEF",
  "letter-size": 70,                   // percent of the cell
  "letter-face": null,                 // null = the page's display face (--font-display)
  "letter-weight": 400,
  "keyed-clips": [],                   // one square alpha clip per lettered tile, from keyed-alpha-video
  "keyed-mode": "alternating",          // | none | all-tiles | one-per-row
  "crosshair-marks": true,
  "crosshair-size": 60,
  "crosshair-corner": "both",           // | top-left | top-right | all-corners | none
  "gradient-cells": 1,
  "gradient-top": "#FFE3F2", "gradient-bottom": "#C2E6B6", "gradient-angle": 180,
  "card-span": 1,
  "card-letter-face": null,              // null = --font-script, the page's own script face
  "tint-on-ink": "tint-to-paper",        // | none | tint-to-ink | separate-cut
  "reveal": "none",                    // | rows | cells-stagger | wipe
  "hover-mode": "none",                  // | invert-cell | swap-letters
  gap: 0,
  "phone-columns": 2,
};

const num = (v, d = 0) => (typeof v === "number" && isFinite(v) ? v : (parseFloat(v) || d));
const ratio = (s, d = [1, 1]) => { const m = /([0-9.]+)\s*[x\/]\s*([0-9.]+)/.exec(String(s || "")); return m ? [+m[1], +m[2]] : d; };

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const host = (root && root.nodeType === 1) ? root : document.body;
  const cls = "hairline-letter-tile-grid";
  host.classList.add(cls);
  if (k["debug-outline"]) host.classList.add(cls + "-debug");

  // ---- build or adopt the cells --------------------------------------------------
  let cells = Array.from(host.querySelectorAll("[data-tile]"));
  const total = Math.max(1, Math.round(num(k.columns, 3)) * Math.round(num(k.rows, 2)));
  if (!cells.length) {
    for (let i = 0; i < total; i++) {
      const cell = document.createElement("div");
      cell.setAttribute("data-tile", "");
      cell.className = cls + "-cell";
      host.appendChild(cell);
    }
    cells = Array.from(host.querySelectorAll("[data-tile]"));
  }
  const letters = String(k.letters || "").toUpperCase().replace(/\s+/g, "");
  const list = String(k["fill-pattern-list"] || "").toUpperCase();
  const accent = getComputedStyle(host).getPropertyValue("--accent").trim() || "#9EFF00";

  function pattern(i) {
    if (k["fill-pattern"] === "authored-list") return (list[i] || "L");
    if (k["fill-pattern"] === "all-paper") return "L";
    if (k["fill-pattern"] === "all-ink") return "D";
    if (k["fill-pattern"] === "one-accent") return i === 0 ? "A" : (i % 2 ? "D" : "L");
    return i % 2 ? "D" : "L";                                    // checker
  }

  let g = 0;
  const gradientFirst = (() => {
    for (let i = 0; i < cells.length; i++) if (pattern(i) === "G") return i;
    const authored = cells.findIndex((c) => c.hasAttribute("data-gradient"));
    return authored >= 0 ? authored : (k["gradient-cells"] > 0 ? Math.min(3, cells.length - 1) : -1);
  })();
  const gi = [];
  for (let i = 0; i < cells.length; i++) if (pattern(i) === "G") gi.push(i);
  if (gradientFirst >= 0 && !gi.length) gi.push(gradientFirst);
  if (gi.length > Math.round(num(k["gradient-cells"], 1))) gi.length = Math.max(0, Math.round(num(k["gradient-cells"], 1)));

  cells.forEach((cell, i) => {
    const p = pattern(i);
    const card = gi.includes(i);
    cell.dataset.fill = card ? "G" : p;
    cell.style.setProperty("--cell-bg", p === "D" ? k["ink-colour"] : p === "A" ? accent : k["paper-colour"]);
    cell.style.setProperty("--cell-ink", p === "D" ? k["paper-colour"] : p === "A" ? k["ink-colour"] : k["ink-colour"]);
    if (card) {
      cell.style.setProperty("--card-top", k["gradient-top"]);
      cell.style.setProperty("--card-bottom", k["gradient-bottom"]);
      cell.style.setProperty("--card-angle", num(k["gradient-angle"], 180) + "deg");
      cell.style.gridColumn = `span ${Math.max(1, Math.round(num(k["card-span"], 1)))}`;
    }
    if (!cell.querySelector(".hlk-glyph")) {
      const gl = document.createElement("span");
      gl.className = "hlk-glyph";
      gl.textContent = (letters[i] || (cell.dataset.letter || ""));
      cell.appendChild(gl);
    }
    if (cell.dataset.letter) gl_last(cell).textContent = cell.dataset.letter;
    gl_last(cell).setAttribute("aria-hidden", "true");
    // keyed tiles share the cell with the type; the tint rides on the host's own colour so a dark cell gets
    // paper letters and a paper cell gets ink ones.
    const keyed = k["keyed-mode"] !== "none" && k["keyed-clips"].length &&
      (k["keyed-mode"] === "all-tiles" || (k["keyed-mode"] === "alternating" ? i % 2 === 0 : i % Math.max(1, Math.round(num(k.columns, 3))) === 0));
    if (keyed) {
      const idx = gi.includes(i) ? 0 : i;
      const box = document.createElement("div");
      box.setAttribute("data-keyed-clip", "");
      box.className = "hlk-keyed";
      box.dataset.keyedSrc = k["keyed-clips"][idx % k["keyed-clips"].length];
      box.dataset.keyedPoster = (k["keyed-clips-poster"] || [])[idx] || box.dataset.keyedSrc.replace(/\.mp4$/, ".png");
      box.dataset.keyedSize = (() => { const [w, h] = ratio(k["cell-ratio"], [1, 1]); return `${w * 420}x${h * 420}`; })();
      box.dataset.keyedLabel = (cell.dataset.label || `${letters[i] || ""} keyed glyph`);
      box.style.setProperty("color", p === "D" ? (k["tint-on-ink"] === "tint-to-paper" ? k["paper-colour"] : k["ink-colour"])
                                : k["ink-colour"]);
      cell.appendChild(box);
      // the clip keys the same glyph the cell is set with: hide the set letter so the cell holds one of them.
      // The glyph stays in the markup as the no-JS and no-WebGL answer.
      const gl2 = cell.querySelector(".hlk-glyph");
      if (gl2) gl2.style.visibility = "hidden";
    }
  });
  function gl_last(cell) { return cell.querySelector(".hlk-glyph") || cell; }

  // ---- hairlines, size, marks ----------------------------------------------------
  function apply() {
    const phone = innerWidth < 720;
    const cols = Math.max(1, Math.round(num(phone ? k["phone-columns"] : k.columns, 3)));
    host.style.display = "grid";
    host.style.gridTemplateColumns = `repeat(${cols}, 1fr)`;
    host.style.gap = num(k.gap) + "px";
    const [rw, rh] = ratio(k["cell-ratio"], [1, 1]);
    const ruleW = Math.max(1, Math.round(num(k["hairline-width"], 1)));
    host.style.borderTop = (num(k.gap) ? "0" : `${ruleW}px`) + " " + k["hairline-style"] + " var(--hlk-rule)";
    host.style.borderLeft = (num(k.gap) ? "0" : `${ruleW}px`) + " " + k["hairline-style"] + " var(--hlk-rule)";
    host.style.setProperty("--hlk-rule", k["hairline-colour"] || "currentColor");
    host.style.setProperty("--hlk-rule-style", k["hairline-style"]);
    const w = host.clientWidth || innerWidth;
    const cellW = w / cols;
    const cellH = cellW * (rh / rw);
    for (let i = 0; i < cells.length; i++) {
      const cell = cells[i];
      cell.style.aspectRatio = (num(k.gap) ? "auto" : `${rw} / ${rh}`);
      cell.style.borderRight = `${ruleW}px ${k["hairline-style"] === "mixed" ? (i % 2 ? "dashed" : "solid") : k["hairline-style"]} var(--hlk-rule)`;
      cell.style.borderBottom = `${ruleW}px ${k["hairline-style"] === "mixed" ? (Math.floor(i / cols) % 2 ? "dashed" : "solid")  : k["hairline-style"]} var(--hlk-rule)`;
      const card = cells[i].dataset.fill === "G";
      const gl = cell.querySelector(".hlk-glyph");
      if (gl) {
        const pct = num(k["letter-size"], 70) / 100 * (card ? 1.55 : 1);
        gl.style.fontSize = Math.round(cellW * Math.min(1.9, pct)) + "px";
        gl.style.fontFamily = (card ? (k["card-letter-face"] || "var(--font-script, cursive)")
                                    : (k["letter-face"] || "var(--font-display, inherit)"));
        gl.style.fontWeight = String(num(k["letter-weight"], 400));
        gl.style.lineHeight = "1";
      }
    }
    if (k["crosshair-marks"] && innerWidth >= 650) {
      const s = num(k["crosshair-size"], 60);
      for (const cell of cells) {
        cell.querySelectorAll(".hlk-mark").forEach((m) => m.remove());
        if (k["crosshair-corner"] === "none") continue;
        const corners = k["crosshair-corner"] === "all-corners" ? ["tl", "tr", "bl", "br"]
          : k["crosshair-corner"] === "top-left" ? ["tl"] : k["crosshair-corner"] === "top-right" ? ["tr"] : ["tl", "br"];
        for (const c of corners) {
          const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
          svg.setAttribute("class", "hlk-mark hlk-mark-" + c);
          svg.setAttribute("width", s); svg.setAttribute("height", s);
          svg.setAttribute("viewBox", "0 0 60 60");
          svg.innerHTML = '<path d="M30 4 V56 M4 30 H56" stroke="currentColor" stroke-width="1" fill="none"/>' +
                          '<circle cx="30" cy="30" r="10" stroke="currentColor" stroke-width="1" fill="none"/>';
          svg.setAttribute("aria-hidden", "true");
          cell.appendChild(svg);
        }
      }
    } else for (const cell of cells) cell.querySelectorAll(".hlk-mark").forEach((m) => m.remove());

    if (k["reveal"] === "cells-stagger") {
      cells.forEach((cell, i) => {
        cell.style.setProperty("--hlk-delay", (i * 0.06).toFixed(2) + "s");
        cell.classList.add("hlk-hidden");
      });
    } else if (k["reveal"] === "rows") {
      cells.forEach((cell, i) => { cell.style.setProperty("--hlk-delay", (Math.floor(i / cols) * 0.14).toFixed(2) + "s"); cell.classList.add("hlk-hidden"); });
    } else if (k["reveal"] === "wipe") {
      host.classList.add("hlk-wipe");
    } else cells.forEach((cell) => cell.classList.remove("hlk-hidden"));
  }
  apply();

  const io = new IntersectionObserver((es) => {
    if (!es.some((e) => e.isIntersecting)) return;
    cells.forEach((c) => c.classList.remove("hlk-hidden"));
    host.classList.remove("hlk-wipe");
    io.disconnect();
  }, { threshold: 0.2 });
  if (k["reveal"] !== "none") cells.forEach((c) => io.observe(c)); else io.observe(host);

  let swap = null;
  if (k["hover-mode"] === "invert-cell") cells.forEach((c) => c.classList.add("hlk-invertible"));
  if (k["hover-mode"] === "swap-letters") {
    swap = (e) => {
      const cell = e.currentTarget;
      const i = cells.indexOf(cell), j = (i + 1) % cells.length;
      const a = cells[i].querySelector(".hlk-glyph"), b = cells[j].querySelector(".hlk-glyph");
      if (a && b) [a.textContent, b.textContent] = [b.textContent, a.textContent];
    };
    cells.forEach((c) => c.addEventListener("pointerenter", swap));
  }

  const rz = () => apply();
  window.addEventListener("resize", rz);

  const handle = {
    update(next = {}) { Object.assign(k, next); apply(); return { ...k }; },
    destroy() {
      window.removeEventListener("resize", rz); io.disconnect();
      cells.forEach((c) => {
        c.querySelectorAll(".hlk-mark").forEach((m) => m.remove());
        c.querySelectorAll(".hlk-keyed").forEach((m) => m.remove());
        c.style.cssText = ""; c.classList.remove("hlk-hidden", "hlk-invertible");
      });
      host.style.cssText = ""; host.classList.remove(cls, cls + "-debug", "hlk-wipe");
    },
    state: () => ({ cells: cells.length, gradient: gi.length, keyed: cells.filter((c) => c.querySelector(".hlk-keyed")).length }),
  };
  return handle;
}
