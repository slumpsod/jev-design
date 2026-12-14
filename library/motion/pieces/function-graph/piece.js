// Function graph: axes draw themselves, then each curve is drawn along its length, a dot rides one curve with its
// value read out beside it, the area under a stretch fills in, a tangent line grows at a point, and the slope is
// shown as rise over run (a right-angle step between two points, each side labelled). The graph moves of
// Manim (ManimCommunity/manim, MIT: Axes, plot drawn with Create, a dot driven by a ValueTracker, get_area,
// tangent lines; see NOTICE.md), redone on the film's timeline in SVG.
//   await build(film, { curves: [{ fn: "x^2 - 1", label: "y = x² − 1" }], tracer: { from: -2, to: 2 } }, { at: 1 });
//
// fn is a formula in x: + - * / ^ (power), sin cos tan exp log sqrt abs, pi, e; "2x" is 2*x.
import { css } from "../../core/motion.js";

export const defaults = {
  x: [-3, 3],                   // the x range shown
  y: [-2, 6],                   // the y range shown
  step: null,                   // [x, y] between tick marks (null: about 6 a side)
  grid: true,                   // faint grid lines at the ticks
  labels: ["x", "y"],           // the axes' names ("" for none)
  curves: [{ fn: "x^2 - 1", colour: "var(--accent)", label: "y = x² − 1" }],
  tracer: { curve: 0, from: -2, to: 2, dur: 2.5, readout: true, decimals: 1 },   // a dot riding a curve (null for none)
  area: null,                   // { curve: 0, from: -1, to: 1, label: "" }: the area under a stretch fills in
  tangent: { curve: 0, at: 1.5, length: 2.5 },   // a tangent at x = at: a tangent line grows at x = at, its slope beside it
  points: [],                   // [{ x, y, label }]: marked points that pop in after the curves
  riseRun: null,                // { curve: 0, from: 0, to: 1, run: "run = {dx}", rise: "rise = {dy}",
                                //   slope: "slope = {dy} / {dx} = {m}" }: the slope as a step between the points at
                                //   x = from and x = to: across (the run), then up (the rise), each side labelled
                                //   ({dx} {dy} {m} are filled in; "" leaves a label out; "across {dx}" / "up {dy}" read plainer)
  title: "",
  box: [14, 12, 72, 76],        // the graph's box in % of the frame [left, top, width, height]
  colour: "var(--ink)",
  draw: 1.2,                    // s each curve takes to draw
  hold: 2.5,                    // s it stays after the last move (null keeps it)
};

// A formula in x as a function (the film's own code: films are code, this is not user input from a page)
export function compile(src) {
  let s = String(src).replace(/\s+/g, "")
    .replace(/(\d)([a-z(])/gi, "$1*$2")            // 2x, 3sin(x), 2(x+1)
    .replace(/\)([a-z0-9(])/gi, ")*$1")             // (x+1)(x-1), (x)2
    .replace(/\^/g, "**")
    .replace(/\b(sin|cos|tan|exp|log|sqrt|abs|asin|acos|atan|floor|ceil|min|max)\b/g, "Math.$1")
    .replace(/\bpi\b/gi, "Math.PI").replace(/\be\b/g, "Math.E");
  let f;
  try { f = new Function("x", `return (${s});`); } catch { throw new Error(`function-graph: can't read the formula "${src}"`); }
  return x => { const v = f(x); return Number.isFinite(v) ? v : NaN; };
}

function niceStep(span) {
  const raw = span / 6, p = 10 ** Math.floor(Math.log10(raw)), m = raw / p;
  return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p;
}
const fmt = v => (Math.abs(v) < 1e-9 ? 0 : +v.toFixed(2)).toString().replace("-", "−");

css("function-graph", `
.fg{position:absolute;inset:0;pointer-events:none;z-index:3}
.fg svg{position:absolute;inset:0;width:100%;height:100%;overflow:visible}
.fg-t{position:absolute;font:500 calc(26*var(--u))/1 var(--font-body);color:var(--fg-ink);opacity:.7;white-space:nowrap}
.fg-name{position:absolute;font:italic 600 calc(36*var(--u))/1 var(--font-body);color:var(--fg-ink)}
.fg-lab{position:absolute;font:600 calc(38*var(--u))/1.1 var(--font-body);white-space:nowrap;
  padding:calc(4*var(--u)) calc(10*var(--u));background:color-mix(in srgb,var(--bg) 75%,transparent);border-radius:calc(6*var(--u))}
.fg-title{position:absolute;font:700 calc(48*var(--u))/1.1 var(--font-display, var(--font-body));color:var(--fg-ink)}
.fg-read{position:absolute;font:600 calc(32*var(--u))/1 var(--font-body);color:var(--fg-ink);white-space:pre;
  font-variant-numeric:tabular-nums;padding:calc(6*var(--u)) calc(12*var(--u));background:color-mix(in srgb,var(--bg) 80%,transparent);
  border-radius:calc(8*var(--u))}`);

export async function build(film, knobs = {}, { at = film.tl.end, parent = film.stage } = {}) {
  const k = { ...defaults, ...knobs }, tl = film.tl, W = film.w, H = film.h, u = H / 1080;
  const [bl, bt, bw, bh] = k.box.map((v, i) => v / 100 * (i % 2 ? H : W));
  const [x0, x1] = k.x, [y0, y1] = k.y;
  const px = x => bl + (x - x0) / (x1 - x0) * bw, py = y => bt + bh - (y - y0) / (y1 - y0) * bh;
  const [sx, sy] = k.step || [niceStep(x1 - x0), niceStep(y1 - y0)];
  const el = film.add(`<div class="fg" style="--fg-ink:${k.colour}"><svg viewBox="0 0 ${W} ${H}"></svg></div>`, parent);
  const svg = el.querySelector("svg");
  const add = (h) => { svg.insertAdjacentHTML("beforeend", h); return svg.lastElementChild; };
  const div = (cls, text, x, y, tx = "-50%", ty = "-50%", style = "") => {
    const d = film.add(`<div class="${cls}" style="left:${x / W * 100}%;top:${y / H * 100}%;transform:translate(${tx},${ty});${style}"><div>${text}</div></div>`, el);
    return d.firstElementChild;
  };
  let t = at;
  if (k.title) tl.to(div("fg-title", k.title, bl, bt - 40 * u, "0", "-100%"), { opacity: [0, 1], y: [12 * u, 0] }, { at: t, dur: 0.5 });
  // the axes (through 0 where 0 is in range, else along the box's edge), with ticks and numbers
  const ax = Math.min(Math.max(0, y0), y1), ay = Math.min(Math.max(0, x0), x1);
  const stroke = `stroke="${k.colour}" stroke-width="${2.5 * u}" stroke-linecap="round" fill="none"`;
  const ticks = [];
  for (let v = Math.ceil(x0 / sx) * sx; v <= x1 + 1e-9; v += sx) if (Math.abs(v - ay) > 1e-9) ticks.push(["x", v]);
  for (let v = Math.ceil(y0 / sy) * sy; v <= y1 + 1e-9; v += sy) if (Math.abs(v - ax) > 1e-9) ticks.push(["y", v]);
  if (k.grid) {
    const g = add(`<g opacity="0">${ticks.map(([a, v]) => a === "x"
      ? `<line x1="${px(v)}" y1="${bt}" x2="${px(v)}" y2="${bt + bh}" ${stroke} stroke-width="${1 * u}" opacity=".18"/>`
      : `<line x1="${bl}" y1="${py(v)}" x2="${bl + bw}" y2="${py(v)}" ${stroke} stroke-width="${1 * u}" opacity=".18"/>`).join("")}</g>`);
    tl.to(g, { opacity: [0, 1] }, { at: t + 0.4, dur: 0.6 });
  }
  const xa = add(`<path d="M${bl},${py(ax)} L${bl + bw},${py(ax)}" ${stroke}/>`);
  const ya = add(`<path d="M${px(ay)},${bt + bh} L${px(ay)},${bt}" ${stroke}/>`);
  tl.to([xa, ya], { draw: [0, 1] }, { at: t, dur: 0.8, ease: "inOutCubic", stagger: 0.15 });
  const tk = ticks.map(([a, v]) => {
    const m = a === "x" ? add(`<line x1="${px(v)}" y1="${py(ax) - 8 * u}" x2="${px(v)}" y2="${py(ax) + 8 * u}" ${stroke}/>`)
      : add(`<line x1="${px(ay) - 8 * u}" y1="${py(v)}" x2="${px(ay) + 8 * u}" y2="${py(v)}" ${stroke}/>`);
    const n = a === "x" ? div("fg-t", fmt(v), px(v), py(ax) + 30 * u) : div("fg-t", fmt(v), px(ay) - 18 * u, py(v), "-100%");
    return [m, n];
  });
  tl.to(tk.flat(), { opacity: [0, 1] }, { at: t + 0.5, dur: 0.3, stagger: 0.02 });
  if (k.labels[0]) tl.to(div("fg-name", k.labels[0], bl + bw + 24 * u, py(ax), "0"), { opacity: [0, 1] }, { at: t + 0.7, dur: 0.4 });
  if (k.labels[1]) tl.to(div("fg-name", k.labels[1], px(ay), bt - 24 * u, "-50%", "-100%"), { opacity: [0, 1] }, { at: t + 0.7, dur: 0.4 });
  t += 1.0;
  // the curves, each drawn along its length (broken where it leaves the range, so a 1/x doesn't join its two arms)
  const fns = k.curves.map(c => compile(c.fn));
  const inY = y => y >= y0 - (y1 - y0) * 0.02 && y <= y1 + (y1 - y0) * 0.02;
  k.curves.forEach((c, i) => {
    const f = fns[i], N = 600;
    let d = "", pen = false;
    for (let j = 0; j <= N; j++) {
      const x = x0 + (x1 - x0) * j / N, y = f(x);
      if (!Number.isFinite(y) || !inY(y)) { pen = false; continue; }
      d += `${pen ? "L" : "M"}${px(x).toFixed(1)},${py(y).toFixed(1)} `;
      pen = true;
    }
    const col = c.colour || "var(--accent)";
    const path = add(`<path d="${d}" fill="none" stroke="${col}" stroke-width="${(c.width ?? 5) * u}" stroke-linecap="round" stroke-linejoin="round"/>`);
    const drawn = tl.to(path, { draw: [0, 1] }, { at: t, dur: k.draw, ease: "inOutSine" });
    if (c.label) {
      // the label beside the curve's last point in range
      let lx = x1, ly = f(x1);
      for (let j = N; j >= 0 && !(Number.isFinite(ly) && inY(ly)); j--) { lx = x0 + (x1 - x0) * j / N; ly = f(lx); }
      const right = px(lx) > bl + bw * 0.8;
      const lab = div("fg-lab", c.label, px(lx) + (right ? -14 : 14) * u, Math.max(bt + 20 * u, py(ly)), right ? "-100%" : "0", "-120%", `color:${col}`);
      tl.to(lab, { opacity: [0, 1], y: [10 * u, 0] }, { at: drawn - 0.2, dur: 0.4 });
    }
    t = drawn + 0.15;
  });
  let last = t;
  // the area under a stretch: filled from left to right (Manim's get_area)
  if (k.area) {
    const a = k.area, f = fns[a.curve || 0], N = 200;
    let d = `M${px(a.from)},${py(ax)} `;
    for (let j = 0; j <= N; j++) { const x = a.from + (a.to - a.from) * j / N, y = Math.min(y1, Math.max(y0, f(x))); d += `L${px(x).toFixed(1)},${py(y).toFixed(1)} `; }
    d += `L${px(a.to)},${py(ax)} Z`;
    const col = a.colour || k.curves[a.curve || 0].colour || "var(--accent)";
    const area = add(`<path d="${d}" fill="${col}" fill-opacity=".28" stroke="none"/>`);
    const l = 100 * (px(a.from) - 0) / W, r = 100 * (W - px(a.to)) / W;
    tl.set(area, { opacity: 0 }, { at: 0 });
    tl.set(area, { opacity: 1 }, { at: last });
    last = tl.to(area, { inset: [[0, 100 - l, 0, l], [0, r, 0, l]] }, { at: last, dur: 1.0, ease: "inOutCubic" });
    if (a.label) tl.to(div("fg-lab", a.label, px((a.from + a.to) / 2), py(ax) - 60 * u, "-50%", "-100%", `color:${col}`), { opacity: [0, 1] }, { at: last - 0.3, dur: 0.4 });
    last += 0.3;
  }
  // a tangent at a point, growing out both ways from it, with its slope
  if (k.tangent) {
    const g = k.tangent, f = fns[g.curve || 0], x = g.at, y = f(x), h = 1e-4;
    const m = (f(x + h) - f(x - h)) / (2 * h), half = (g.length ?? 2) / 2;
    const xa_ = x - half / Math.sqrt(1 + m * m), xb = x + half / Math.sqrt(1 + m * m);
    const line = add(`<path d="M${px(x)},${py(y)} L${px(xb)},${py(y + m * (xb - x))} M${px(x)},${py(y)} L${px(xa_)},${py(y + m * (xa_ - x))}" stroke="${g.colour || k.colour}" stroke-width="${3.5 * u}" stroke-linecap="round" fill="none"/>`);
    const dot = add(`<circle cx="${px(x)}" cy="${py(y)}" r="${10 * u}" fill="${g.colour || k.colour}" style="transform-origin:${px(x)}px ${py(y)}px"/>`);
    tl.to(dot, { scale: [0, 1] }, { at: last, dur: 0.35, ease: "outBack" });
    last = tl.to(line, { draw: [0, 1] }, { at: last + 0.2, dur: 0.7, ease: "outCubic" });
    tl.to(div("fg-read", `slope ${fmt(m)}`, px(xb) + 16 * u, py(y + m * (xb - x)), "0"), { opacity: [0, 1] }, { at: last - 0.2, dur: 0.4 });
    last += 0.3;
  }
  // rise over run: the two points, a line across from the first (the run), then up to the second (the rise), a
  // right-angle mark in the corner, each side labelled, then the slope
  if (k.riseRun) {
    const g = { curve: 0, from: 0, to: 1, run: "run = {dx}", rise: "rise = {dy}", slope: "slope = {dy} / {dx} = {m}", ...k.riseRun };
    const f = fns[g.curve || 0], xa_ = g.from, xb = g.to, ya_ = f(xa_), yb = f(xb), dx = xb - xa_, dy = yb - ya_;
    const fill = s_ => String(s_).replaceAll("{dx}", fmt(dx)).replaceAll("{dy}", fmt(dy)).replaceAll("{m}", fmt(dy / dx));
    const col = g.colour || "var(--accent)", sw = 4 * u;
    const pts = [[xa_, ya_], [xb, yb]].map(([x, y]) =>
      add(`<circle cx="${px(x)}" cy="${py(y)}" r="${11 * u}" fill="${k.colour}" style="transform-origin:${px(x)}px ${py(y)}px"/>`));
    tl.to(pts, { scale: [0, 1] }, { at: last, dur: 0.35, ease: "outBack", stagger: 0.15 });
    last += 0.6;
    const run = add(`<path d="M${px(xa_)},${py(ya_)} L${px(xb)},${py(ya_)}" stroke="${col}" stroke-width="${sw}" stroke-linecap="round" fill="none"/>`);
    const rise = add(`<path d="M${px(xb)},${py(ya_)} L${px(xb)},${py(yb)}" stroke="${col}" stroke-width="${sw}" stroke-linecap="round" fill="none"/>`);
    const c = 18 * u * Math.sign(dx || 1), cv = 18 * u * Math.sign(dy || 1);
    const mark = add(`<path d="M${px(xb) - c},${py(ya_)} L${px(xb) - c},${py(ya_) - cv} L${px(xb)},${py(ya_) - cv}" stroke="${col}" stroke-width="${2 * u}" fill="none" opacity="0"/>`);
    last = tl.to(run, { draw: [0, 1] }, { at: last, dur: 0.7, ease: "inOutCubic" });
    // the run's label under (or over, when the step goes down) its middle; the rise's beside it, away from the curve
    if (g.run) tl.to(div("fg-lab", fill(g.run), (px(xa_) + px(xb)) / 2, py(ya_) + (dy >= 0 ? 34 : -34) * u, "-50%", dy >= 0 ? "0" : "-100%",
      `color:${col}`), { opacity: [0, 1] }, { at: last - 0.25, dur: 0.35 });
    last = tl.to(rise, { draw: [0, 1] }, { at: last + 0.35, dur: 0.7, ease: "inOutCubic" });
    tl.to(mark, { opacity: [0, 1] }, { at: last - 0.2, dur: 0.3 });
    if (g.rise) tl.to(div("fg-lab", fill(g.rise), px(xb) + (dx >= 0 ? 22 : -22) * u, (py(ya_) + py(yb)) / 2, dx >= 0 ? "0" : "-100%", "-50%",
      `color:${col}`), { opacity: [0, 1] }, { at: last - 0.25, dur: 0.35 });
    last += 0.45;
    if (g.slope) {
      // top left of the graph: the curves' own labels sit at their right-hand ends
      tl.to(div("fg-lab", fill(g.slope), bl + 16 * u, bt + 10 * u, "0", "0", `color:${k.colour}`), { opacity: [0, 1], y: [10 * u, 0] },
        { at: last, dur: 0.45 });
      last += 0.6;
    }
  }
  for (const p of k.points) {
    const dot = add(`<circle cx="${px(p.x)}" cy="${py(p.y)}" r="${11 * u}" fill="${p.colour || k.colour}" style="transform-origin:${px(p.x)}px ${py(p.y)}px"/>`);
    tl.to(dot, { scale: [0, 1] }, { at: last, dur: 0.35, ease: "outBack" });
    if (p.label) tl.to(div("fg-lab", p.label, px(p.x) + 18 * u, py(p.y), "0", "-110%", `color:${p.colour || k.colour}`), { opacity: [0, 1] }, { at: last + 0.15, dur: 0.35 });
    last += 0.35;
  }
  // a dot riding a curve, its x and y read out beside it (Manim's ValueTracker and an updater)
  if (k.tracer) {
    const r = { curve: 0, from: x0, to: x1, dur: 2.5, readout: true, decimals: 1, ...k.tracer }, f = fns[r.curve];
    // a readout that changes every frame is noise at 2 decimals ("x = −0.89 y = −0.79"): 1 by default, whole
    // numbers where the numbers are large
    const num = v => { const d = Math.abs(v) >= 100 ? 0 : r.decimals, q = +v.toFixed(d); return (Object.is(q, -0) ? 0 : q).toFixed(d).replace("-", "−"); };
    const col = k.curves[r.curve]?.colour || "var(--accent)";
    const dot = add(`<circle r="${13 * u}" fill="${col}" stroke="${k.colour}" stroke-width="${3 * u}"/>`);
    const drop = add(`<line ${stroke} stroke-width="${1.5 * u}" stroke-dasharray="${6 * u} ${6 * u}" opacity=".6"/>`);
    const read = r.readout ? div("fg-read", "", 0, 0, "0", "-130%") : null;
    tl.set([dot, drop], { opacity: 0 }, { at: 0 });
    tl.to([dot, drop], { opacity: [0, 1] }, { at: last, dur: 0.3 });
    if (read) { tl.set(read, { opacity: 0 }, { at: 0 }); tl.to(read, { opacity: [0, 1] }, { at: last, dur: 0.3 }); }
    const start = last;
    tl.fn(p => {
      const x = r.from + (r.to - r.from) * p, y = f(x);
      const yy = Number.isFinite(y) ? Math.min(y1, Math.max(y0, y)) : y0;
      dot.setAttribute("cx", px(x)); dot.setAttribute("cy", py(yy));
      drop.setAttribute("x1", px(x)); drop.setAttribute("x2", px(x)); drop.setAttribute("y1", py(yy)); drop.setAttribute("y2", py(ax));
      if (read) {
        read.parentElement.style.left = `${(px(x) + 22 * u) / W * 100}%`;
        read.parentElement.style.top = `${py(yy) / H * 100}%`;
        read.textContent = `x = ${num(x)}   y = ${Number.isFinite(y) ? num(y) : "—"}`;
      }
    }, { at: start, dur: r.dur, ease: "inOutSine" });
    last = start + r.dur;
  }
  if (k.hold != null) tl.to(el, { opacity: [1, 0] }, { at: last + k.hold, dur: 0.5 });
  return { end: k.hold != null ? last + k.hold + 0.5 : last, shown: last, el };
}
