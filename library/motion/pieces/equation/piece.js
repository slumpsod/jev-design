// Equation: a line of maths written in (each symbol's outline drawn, then filled), then changed into the next line
// step by step, the symbols the two lines share sliding to their new places while the rest fade out and in; a short
// note under each step. The moves of Manim's Write and TransformMatchingTex (ManimCommunity/manim, MIT: see
// NOTICE.md), redone for the film's timeline in HTML, with a small markup instead of LaTeX.
//   await build(film, { lines: ["x^2 + 2x = 3", "x^2 + 2x - 3 = 0", "(x + 3)(x - 1) = 0"] }, { at: 1 });
//
// Markup: x^2 or x^{n+1} (power), a_1 or a_{ij} (index), {a + b}/{2} (a fraction), sqrt{x} (a root), * (·),
// - (−), <=, >=, !=, ~= (≈), -> (→), pi theta alpha beta gamma delta lambda mu sigma omega phi Delta Sigma inf (∞),
// sin cos tan log ln exp lim max min (upright). Letters are variables, each its own symbol.
import { css, cssColour } from "../../core/motion.js";

export const defaults = {
  lines: ["x^2 + 2x = 3", "x^2 + 2x - 3 = 0", "(x + 3)(x - 1) = 0"],   // each a step: a string, or { eq, note }
  notes: [],                    // a note under each step ("subtract 3", ...), same order as lines ("" for none)
  highlight: [],                // symbols in the accent colour on every line, e.g. ["x"]
  size: 140,                    // px at 1080p, the main symbols
  colour: "var(--ink)",
  accent: "var(--accent)",
  write: true,                  // the first line drawn in (outline, then fill); false: it fades up
  hold: 1.6,                    // s each line stays before it changes (and the last one before it goes)
  morph: 1.0,                   // s each change takes
  place: "center",              // center | top | bottom
  exit: true,                   // fade out after the last hold (false: it stays)
};

const GREEK = { pi: "π", theta: "θ", alpha: "α", beta: "β", gamma: "γ", delta: "δ", lambda: "λ", mu: "μ", sigma: "σ",
  omega: "ω", phi: "φ", Delta: "Δ", Sigma: "Σ", inf: "∞", infinity: "∞" };
const FUNCS = new Set(["sin", "cos", "tan", "log", "ln", "exp", "lim", "max", "min", "det"]);
const OPS = [["<=", "≤"], [">=", "≥"], ["!=", "≠"], ["~=", "≈"], ["->", "→"], ["*", "·"], ["-", "−"], ["+", "+"],
  ["=", "="], ["<", "<"], [">", ">"], ["±", "±"], ["×", "×"], ["÷", "÷"], ["/", "/"], [",", ","], ["!", "!"],
  ["(", "("], [")", ")"], ["[", "["], ["]", "]"], ["|", "|"]];
const BINARY = new Set(["≤", "≥", "≠", "≈", "→", "·", "−", "+", "=", "<", ">", "±", "×", "÷"]);

// Parse markup into a tree: [{ t: "sym", s, kind } | { t: "sup"|"sub", body } | { t: "frac", num, den } | { t: "sqrt", body }]
export function parse(src) {
  let i = 0;
  const group = () => {                 // {...} or one symbol
    if (src[i] === "{") {
      let depth = 0, j = i;
      for (; j < src.length; j++) { if (src[j] === "{") depth++; else if (src[j] === "}" && --depth === 0) break; }
      const inner = src.slice(i + 1, j);
      i = j + 1;
      return parse(inner);
    }
    const one = [];
    const save = i;
    const node = next();
    if (node) one.push(node); else i = save + 1;
    return one;
  };
  const next = () => {
    while (src[i] === " ") i++;
    if (i >= src.length) return null;
    const c = src[i];
    if (c === "{") {                    // {num}/{den}, or a plain group
      const a = group();
      while (src[i] === " ") i++;
      if (src[i] === "/" && src[i + 1] === "{") { i++; return { t: "frac", num: a, den: group() }; }
      return { t: "grp", body: a };
    }
    if (c === "^" || c === "_") { i++; return { t: c === "^" ? "sup" : "sub", body: group() }; }
    if (src.startsWith("sqrt", i)) { i += 4; return { t: "sqrt", body: group() }; }
    const num = src.slice(i).match(/^\d+(\.\d+)?/);
    if (num) { i += num[0].length; return { t: "sym", s: num[0], kind: "num" }; }
    const word = src.slice(i).match(/^[A-Za-z]+/);
    if (word) {
      const w = word[0];
      if (GREEK[w]) { i += w.length; return { t: "sym", s: GREEK[w], kind: "var" }; }
      if (FUNCS.has(w)) { i += w.length; return { t: "sym", s: w, kind: "fn" }; }
      i += 1;
      return { t: "sym", s: w[0], kind: "var" };
    }
    for (const [a, b] of OPS) if (src.startsWith(a, i)) { i += a.length; return { t: "sym", s: b, kind: BINARY.has(b) ? "op" : "punct" }; }
    i += 1;
    return { t: "sym", s: c, kind: "punct" };
  };
  const out = [];
  while (i < src.length) { const n = next(); if (n) out.push(n); }
  // a minus at the start or after an operator or "(" is a sign, not a binary minus (no wide spacing)
  out.forEach((n, k) => {
    if (n.t === "sym" && n.s === "−" && (k === 0 || (out[k - 1].t === "sym" && (out[k - 1].kind === "op" || out[k - 1].s === "("))))
      n.kind = "sign";
  });
  return out;
}

const esc = s => String(s).replace(/[&<>]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));

// HTML for a parsed line; every symbol a .eq-s span (data-k: its text), in reading order
function html(nodes) {
  return nodes.map(n => {
    if (n.t === "sym") return `<span class="eq-s eq-${n.kind}" data-k="${esc(n.s)}"><span class="eq-o">${esc(n.s)}</span><span class="eq-f">${esc(n.s)}</span></span>`;
    if (n.t === "sup") return `<span class="eq-sup">${html(n.body)}</span>`;
    if (n.t === "sub") return `<span class="eq-sub">${html(n.body)}</span>`;
    if (n.t === "grp") return html(n.body);
    if (n.t === "frac") return `<span class="eq-frac"><span class="eq-num">${html(n.num)}</span><span class="eq-den">${html(n.den)}</span></span>`;
    if (n.t === "sqrt") return `<span class="eq-sqrt"><span class="eq-s eq-op eq-rad" data-k="√"><span class="eq-o">√</span><span class="eq-f">√</span></span><span class="eq-root">${html(n.body)}</span></span>`;
    return "";
  }).join("");
}

// Pair the symbols of two lines: the same symbol, in order (Manim matches parts by their TeX the same way); returns
// [[a index, b index], ...]
export function match(ka, kb) {
  const used = new Set(), pairs = [];
  kb.forEach((k, j) => {
    // the first unused symbol of a with the same text, nearest in relative position
    let best = -1, bestD = Infinity;
    ka.forEach((x, i) => {
      if (x !== k || used.has(i)) return;
      const d = Math.abs(i / Math.max(1, ka.length - 1) - j / Math.max(1, kb.length - 1));
      if (d < bestD) { bestD = d; best = i; }
    });
    if (best >= 0) { used.add(best); pairs.push([best, j]); }
  });
  return pairs;
}

css("equation", `
.eq{position:absolute;inset:0;pointer-events:none;z-index:3}
.eq-line{position:absolute;left:50%;transform:translate(-50%,-50%);white-space:nowrap}
.eq-row{display:flex;align-items:center;font:400 calc(var(--eq-size)*var(--u))/1 var(--font-display, var(--font-body));color:var(--eq-ink)}
.eq-s{position:relative;display:inline-block}
.eq-o,.eq-f{display:inline-block}
.eq-o{position:absolute;left:0;top:0;opacity:0;color:transparent;-webkit-text-stroke:calc(2.2*var(--u)) var(--eq-ink)}
.eq-var .eq-o,.eq-var .eq-f{font-style:italic}
.eq-var{padding-right:.07em}
.eq-op{margin:0 .22em}
.eq-fn{margin-right:.12em}
.eq-sup{font-size:.58em;align-self:flex-start;margin-top:-.15em;margin-left:.04em;display:inline-flex;align-items:center}
.eq-sub{font-size:.58em;align-self:flex-end;margin-bottom:-.2em;display:inline-flex;align-items:center}
.eq-frac{display:inline-flex;flex-direction:column;align-items:center;font-size:.78em;margin:0 .1em;vertical-align:middle}
.eq-num,.eq-den{display:flex;align-items:center;padding:0 .12em}
.eq-den{border-top:calc(3*var(--u)) solid var(--eq-ink);padding-top:.06em}
.eq-sqrt{display:inline-flex;align-items:center}
.eq-root{display:inline-flex;align-items:center;border-top:calc(3*var(--u)) solid var(--eq-ink);padding:.04em .08em 0;margin-left:-.02em}
.eq-hi .eq-f{color:var(--eq-acc)}.eq-hi .eq-o{-webkit-text-stroke-color:var(--eq-acc)}
.eq-note{position:absolute;left:50%;transform:translateX(-50%);white-space:nowrap;
  font:500 calc(34*var(--u))/1.2 var(--font-body);color:var(--eq-ink);opacity:.75}`);

export async function build(film, knobs = {}, { at = film.tl.end, parent = film.stage } = {}) {
  const k = { ...defaults, ...knobs }, tl = film.tl, H = film.h, u = H / 1080;
  const steps = k.lines.map((l, i) => typeof l === "string" ? { eq: l, note: k.notes[i] || "" } : { note: "", ...l });
  if (!steps.length) throw new Error("equation: give at least one line");
  const top = { center: 50, top: 32, bottom: 66 }[k.place] ?? 50;
  const el = film.add(`<div class="eq" style="--eq-size:${k.size};--eq-ink:${k.colour};--eq-acc:${k.accent}"></div>`, parent);
  const lines = steps.map(s => {
    // the outer box centres; the row inside is what moves (a tween's transform would replace the centring)
    const box = film.add(`<div class="eq-line" style="top:${top}%"><div class="eq-row">${html(parse(s.eq))}</div></div>`, el);
    const ln = box.firstElementChild;
    ln.querySelectorAll(".eq-s").forEach(sp => { if (k.highlight.includes(sp.dataset.k)) sp.classList.add("eq-hi"); });
    const note = s.note ? film.add(`<div class="eq-note" style="top:${top + k.size / 10.8 * 0.95}%"><div>${esc(s.note)}</div></div>`, el).firstElementChild : null;
    return { ln, note, syms: [...ln.querySelectorAll(".eq-s")] };
  });
  // where each symbol sits (and how big it is), measured once with every line in place
  const box = el.getBoundingClientRect();
  for (const L of lines) {
    L.pos = L.syms.map(s => {
      const r = s.getBoundingClientRect();
      return { x: (r.left - box.left) * film.w / box.width, y: (r.top - box.top) * film.h / box.height,
               w: r.width * film.w / box.width, h: r.height * film.h / box.height };
    });
    tl.set(L.ln, { opacity: 0 }, { at: 0 });
    if (L.note) tl.set(L.note, { opacity: 0 }, { at: 0 });
  }
  let t = at;
  // the first line: written (Manim's Write: outline drawn, then filled, symbols staggered by their count) or faded up
  const first = lines[0], n = first.syms.length;
  tl.set(first.ln, { opacity: 1 }, { at: t });
  if (k.write) {
    const run = n < 15 ? 1 : 2, lag = Math.min(4 / Math.max(1, n), 0.2) * run, each = Math.max(0.3, run - lag * (n - 1));
    first.syms.forEach((s, i) => {
      const o = s.querySelector(".eq-o"), f = s.querySelector(".eq-f");
      tl.set(f, { opacity: 0 }, { at: 0 });
      tl.set(o, { opacity: 0 }, { at: 0 });
      const s0 = t + i * lag;
      tl.set(o, { opacity: 1 }, { at: s0 });
      tl.to(o, { inset: [[0, 100, 0, 0], [0, 0, 0, 0]] }, { at: s0, dur: each * 0.55, ease: "inOutCubic" });
      tl.to(f, { opacity: [0, 1] }, { at: s0 + each * 0.45, dur: each * 0.55, ease: "outCubic" });
      tl.to(o, { opacity: [1, 0] }, { at: s0 + each * 0.7, dur: each * 0.3 });
    });
    t += lag * (n - 1) + each;
  } else {
    t = tl.to(first.ln, { opacity: [0, 1], y: [20 * u, 0] }, { at: t, dur: 0.5 });
  }
  if (first.note) tl.to(first.note, { opacity: [0, 0.75], y: [10 * u, 0] }, { at: t - 0.2, dur: 0.4 });
  const shown = t;
  // each change: shared symbols slide (and scale) from their place in this line to theirs in the next; the rest fade
  for (let s = 1; s < lines.length; s++) {
    const A = lines[s - 1], B = lines[s];
    t += k.hold;
    const pairs = match(A.syms.map(x => x.dataset.k), B.syms.map(x => x.dataset.k));
    const movedA = new Set(pairs.map(p => p[0])), cameB = new Set(pairs.map(p => p[1]));
    const m = k.morph;
    A.syms.forEach((sym, i) => {
      if (movedA.has(i)) return;
      tl.to(sym, { opacity: [1, 0], y: [0, -18 * u], scale: [1, 0.8] }, { at: t, dur: m * 0.45, ease: "inCubic" });
    });
    for (const [i, j] of pairs) {
      const a = A.pos[i], b = B.pos[j];
      const sc = b.h / Math.max(1, a.h);
      // centre to centre (the scale is about the symbol's centre)
      const dx = b.x + b.w / 2 - (a.x + a.w / 2), dy = b.y + b.h / 2 - (a.y + a.h / 2);
      tl.to(A.syms[i], { x: [0, dx], y: [0, dy], scale: [1, sc] }, { at: t + m * 0.1, dur: m * 0.75, ease: "inOutCubic" });
    }
    const swap = t + m * 0.85;
    tl.set(A.ln, { opacity: 0 }, { at: swap });
    tl.set(B.ln, { opacity: 1 }, { at: swap });
    B.syms.forEach((sym, j) => {
      if (cameB.has(j)) return;
      tl.to(sym, { opacity: [0, 1], y: [18 * u, 0], scale: [0.8, 1] }, { at: t + m * 0.55, dur: m * 0.45, ease: "outCubic" });
      tl.set(sym, { opacity: 0 }, { at: 0 });
    });
    if (A.note) tl.to(A.note, { opacity: [0.75, 0] }, { at: t, dur: 0.3 });
    if (B.note) tl.to(B.note, { opacity: [0, 0.75], y: [10 * u, 0] }, { at: t + m * 0.6, dur: 0.4 });
    t += m;
  }
  const last = lines[lines.length - 1];
  const end = t + k.hold;
  if (k.exit) {
    tl.to(last.ln, { opacity: [1, 0] }, { at: end, dur: 0.4 });
    if (last.note) tl.to(last.note, { opacity: [0.75, 0] }, { at: end, dur: 0.4 });
  }
  return { end: k.exit ? end + 0.4 : end, shown, el, steps: lines.length };
}
