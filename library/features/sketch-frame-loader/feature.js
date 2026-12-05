// library/features/sketch-frame-loader/feature.js
// A hand-drawn sketch frame that draws itself over a title while the page loads, then hands off to a settled frame.
// Written from the description in library/features/sketch-frame-loader.yaml; no third-party code. SVG + CSS + WAAPI only.
import { } from "../../demo-kit/kit.js";
const css = new URL("./feature.css", import.meta.url).href;

export const defaults = {
  "frame-aspect": "340 x 464", "stroke-colour": "#ffffff", "stroke-width": 1.5,
  "dash-pattern": "dashed-border", "draw-order": "border, ticks, lines", "draw-duration": 1.6,
  "groups": 8, "group-cycle": 4, "handoff-trigger": "scene-ready", "handoff-time": 0.6,
  "persistent": true, "wordmark": "", "corner-ornaments": true,
  target: "[data-sketch-target]", // selector (inside root) of the title block the frame is drawn over
};

const NS = "http://www.w3.org/2000/svg";
const mk = (tag, attrs = {}, parent) => { const e = document.createElementNS(NS, tag); for (const [a, v] of Object.entries(attrs)) e.setAttribute(a, v); parent?.append(e); return e; };
function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

// every group is a handful of construction lines, in a box (w x h) - the working marks of a Renaissance layout sheet
function groupShapes(i, w, h, r) {
  const cx = w / 2, cy = h / 2, m = Math.min(w, h), phi = 0.618;
  switch (i % 8) {
    case 0: return [`M0 0L${w} ${h}`, `M${w} 0L0 ${h}`];                                              // diagonals
    case 1: return [`M${w * phi} 0V${h}`, `M${w * (1 - phi)} 0V${h}`, `M0 ${h * phi}H${w}`, `M0 ${h * (1 - phi)}H${w}`]; // golden section
    case 2: return [circle(cx, cy, m * .46), circle(cx, cy, m * .3)];                                  // inscribed circles
    case 3: return [`M${cx} 0V${h}`, `M0 ${cy}H${w}`, circle(cx, cy, 5)];                               // centre cross
    case 4: return [`M0 ${h}A${w} ${w} 0 0 1 ${w} ${h - w}`, `M${w} ${h}A${w * .7} ${w * .7} 0 0 0 ${w * .3} ${h - w * .45}`]; // compass arcs
    case 5: return [1, 2].flatMap(k => [`M${w * k / 3} 0V${h}`, `M0 ${h * k / 3}H${w}`]);               // thirds
    case 6: { const out = []; for (let k = 1; k < 12; k++) out.push(`M${w - 14 - (k % 3 ? 0 : 8)} ${h * k / 12}H${w - 4}`); return out; } // ruler ticks
    default: { const a = r() * 60 + 20; return [`M0 ${h - a}L${w} ${a}`, `M${w * .2} 0L${w * .2 + 30} ${h}`, circle(w * .75, h * .3, 18)]; }
  }
}
const circle = (x, y, rad) => `M${x - rad} ${y}a${rad} ${rad} 0 1 0 ${rad * 2} 0a${rad} ${rad} 0 1 0 ${-rad * 2} 0`;

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  if (!document.querySelector(`link[href="${css}"]`)) { const l = document.createElement("link"); l.rel = "stylesheet"; l.href = css; document.head.append(l); }
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const host = root.querySelector(k.target) || root;
  if (getComputedStyle(host).position === "static") host.style.position = "relative";
  const svg = mk("svg", { class: "sketch-frame-loader", "aria-hidden": "true", preserveAspectRatio: "none" });
  host.append(svg);
  let readyFlag = false, readyResolve, alive = true, anims = [], ro, timers = [];
  const readyP = new Promise(r => (readyResolve = r));

  function build() {
    anims.forEach(a => a.cancel()); anims = []; svg.replaceChildren();
    const W = host.clientWidth, H = host.clientHeight; if (!W || !H) return;
    svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
    svg.style.setProperty("--sfl-ink", k["stroke-colour"]); svg.style.setProperty("--sfl-w", k["stroke-width"] + "px");
    svg.style.setProperty("--sfl-handoff", k["handoff-time"] + "s"); svg.style.setProperty("--sfl-cycle", k["group-cycle"] + "s");
    const pad = 6;
    const dashedBorder = k["dash-pattern"] !== "solid";
    // loader rect: a dashed pattern marching round the frame while assets arrive
    mk("rect", { class: "sfl-loader", x: -pad, y: -pad, width: W + pad * 2, height: H + pad * 2, pathLength: 100 }, svg);
    // the complete frame (same geometry, solid): the border draws first
    const draws = [];
    const border = mk("rect", { class: "sfl-done" + (dashedBorder && k["dash-pattern"] === "dashed-border" ? " sfl-dashed" : ""), x: 0, y: 0, width: W, height: H, pathLength: 1 }, svg);
    if (!border.classList.contains("sfl-dashed")) draws.push({ el: border, order: 0 });
    else draws.push({ el: border, order: 0, fade: true });
    const ticks = [];
    if (k["corner-ornaments"]) {
      const t = 16;
      for (const [x, y, dx, dy] of [[0, 0, 1, 1], [W, 0, -1, 1], [0, H, 1, -1], [W, H, -1, -1]]) {
        ticks.push(mk("path", { class: "sfl-done", d: `M${x - dx * t} ${y}H${x + dx * 0}M${x} ${y - dy * t}V${y}`, pathLength: 1 }, svg));
        ticks.push(mk("path", { class: "sfl-done", d: circle(x + dx * 10, y + dy * 10, 3), pathLength: 1 }, svg));
      }
    }
    ticks.forEach(el => draws.push({ el, order: 1 }));
    const r = rng(11), gcount = Math.max(0, Math.round(k.groups)), lines = [], gs = [];
    for (let i = 0; i < gcount; i++) {
      const g = mk("g", { class: "sfl-group", "data-active": "" }, svg); g.style.setProperty("--sfl-delay", `${-(i * k["group-cycle"] / Math.max(1, gcount)) * 1.7}s`);
      for (const d of groupShapes(i, W, H, r)) { const p = mk("path", { d, pathLength: 1, class: i % 3 === 0 ? "sfl-dashed" : "" }, g); if (!p.classList.contains("sfl-dashed")) lines.push(p); else lines.push(p); }
      gs.push(g);
    }
    // the draw-in: pathLength=1, dasharray 1, offset 1 -> 0, staggered by the draw order
    const total = k["draw-duration"] * 1000;
    const set = [...draws.filter(d => d.order === 1).map(d => d.el), ...lines.map(l => ({ el: l }))];
    const dFlat = [...draws.map(d => d), ...lines.map(l => ({ el: l, order: 2 }))];
    const order = String(k["draw-order"]).includes("lines, ticks") ? { 0: 0, 1: 2, 2: 1 } : { 0: 0, 1: 1, 2: 2 };
    const starts = { 0: 0, 1: .3, 2: .5 };
    for (const d of dFlat) {
      const el = d.el, idx = order[d.order], start = starts[idx] * total, dur = total * (idx === 0 ? .55 : idx === 1 ? .4 : .5);
      if (reduced) continue;
      if (el.classList.contains("sfl-dashed") && !d.fade) { el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: dur, delay: start, easing: "cubic-bezier(.4,0,.2,1)", fill: "backwards" }); continue; }
      if (d.fade) { anims.push(el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: dur, delay: start, easing: "cubic-bezier(.4,0,.2,1)", fill: "backwards" })); continue; }
      el.style.strokeDasharray = "1"; 
      anims.push(el.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: dur * (el.closest("g") ? 1 : 1), delay: start + (el.closest("g") ? Math.random() * 200 : 0), easing: "cubic-bezier(.65,0,.35,1)", fill: "both" }));
    }
    if (reduced) { svg.dataset.static = ""; svg.dataset.ready = ""; svg.setAttribute("data-ready", ""); }
    else if (readyFlag) svg.setAttribute("data-ready", "");
  }

  const drawDone = () => new Promise(res => timers.push(setTimeout(res, reduced ? 0 : k["draw-duration"] * 1000 + 100)));
  async function run() {
    readyFlag = false; svg.removeAttribute("data-ready"); svg.removeAttribute("data-fading"); build();
    const trig = k["handoff-trigger"];
    const gate = trig === "timer" ? new Promise(r => timers.push(setTimeout(r, k["draw-duration"] * 1000 + 600)))
      : trig === "asset-load" ? new Promise(r => { const imgs = [...document.images]; Promise.all(imgs.map(i => i.decode?.().catch(() => {}))).then(() => (document.readyState === "complete" ? r() : addEventListener("load", r, { once: true }))); })
      : readyP;
    await Promise.all([gate, drawDone()]);
    if (!alive) return;
    readyFlag = true; svg.setAttribute("data-ready", "");
    if (!k.persistent) timers.push(setTimeout(() => svg.setAttribute("data-fading", ""), k["handoff-time"] * 1000 + 1200));
  }
  ro = new ResizeObserver(() => { if (alive) { const was = readyFlag; build(); if (was) svg.setAttribute("data-ready", ""); } });
  ro.observe(host);
  run();

  return {
    svg,
    sceneReady() { readyResolve(); },                 // call when the heavy scene is up (handoff-trigger: scene-ready)
    replay() { timers.forEach(clearTimeout); timers = []; run(); },
    update(next) {
      Object.assign(k, next); if (next.wordmark !== undefined) { /* page owns its text */ }
      svg.style.setProperty("--sfl-ink", k["stroke-colour"]); svg.style.setProperty("--sfl-w", k["stroke-width"] + "px");
      svg.style.setProperty("--sfl-handoff", k["handoff-time"] + "s"); svg.style.setProperty("--sfl-cycle", k["group-cycle"] + "s");
      const was = readyFlag; build(); if (was) svg.setAttribute("data-ready", ""); if (k.persistent) svg.removeAttribute("data-fading");
    },
    destroy() { alive = false; timers.forEach(clearTimeout); ro.disconnect(); anims.forEach(a => a.cancel()); svg.remove(); },
  };
}
