// library/features/svg-line-draw-arrow-labels/feature.js
// A hairline connector draws itself between two things on the page, an arrowhead rides its tip turned along the
// line's own tangent, short labels rise beside it in the order the line reaches them, and the thing it points at is
// told when the line arrives. Our own build of the technique in library/sources/sites/newmix.yaml (study only).
// A dashed line is drawn by opening a solid mask over it, so the dashes never crawl. No library.
//
// Two ways to give it lines inside `root`:
//   <svg><path data-line-path data-labels="roast, pour" d="..."></svg>           an authored path
//   <i data-line-connector data-from="#a" data-to="#b" data-shape="s-bend"></i>  a path built between two elements,
//      rebuilt on resize. data-from-at / data-to-at ("right", "50% 20%") say where on the element it attaches.
// The target element gets .is-reached while the line touches it, and `line-reached` bubbles from it once per arrival.
import { reducedMotion } from "../../demo-kit/kit.js";

export const defaults = {
  "path-source": "authored-path",       // default shape for connectors: straight | vertical-drop | curved-arc | s-bend | elbow
  "line-colour": "currentColor",
  "line-weight": 1,
  "line-dash": "dashed",                // | solid | dotted
  "dash-pattern": "6 6",
  "draw-source": "scroll-scrub",        // | timeline-once | hover | load
  "draw-easing": "none",                // | power2.out | power1.inOut | power3.inOut
  "draw-duration": 1.1,
  "draw-delay": 0,                      // s between one line and the next when they are not scrubbed
  "draw-start": 0.15,                   // scroll: where in the line's own passage up the window it starts ...
  "draw-end": 0.85,                     // ... and where it has arrived
  "scrub-smoothing": 0.12,              // s the scrubbed line trails the scrollbar
  "head-shape": "chevron",              // | triangle | dot | square | none
  "head-size": 10,
  "head-lead": 0,                       // px the head runs ahead of the drawn tip
  "head-steps-behind": 12,              // px behind the tip the tangent is read from (longer = calmer turns)
  "head-enters-at": 0.06,
  "start-mark": "none",                 // | dot | ring - a mark where the line leaves
  labels: ["coffee", "culture", "life", "journeys", "rituals"],
  "label-order-by-path": true,
  "label-stagger": 0.08,
  "label-rise": 12,
  "label-offset": 14,                   // px off the line, along its normal
  "label-size": 11,
  "label-case": "uppercase",            // | none | lowercase
  "label-tracking": 0.08,
  "final-raster-crossfade": false,
  "final-raster-file": null,
  "restart-on-reenter": true,
  "corner-behaviour": "hard-corner",    // | smooth-round
  "phone-path": null,
  "aria-treatment": "decorative-hidden",// | labelled-figure
};
const NS = "http://www.w3.org/2000/svg";
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const EASE = { none: t => t, "power2.out": t => 1 - Math.pow(1 - t, 3), "power1.inOut": t => t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2,
  "power3.inOut": t => t < .5 ? 8 * t ** 4 : 1 - Math.pow(-2 * t + 2, 4) / 2 };
const mk = (tag, cls, parent) => { const e = document.createElementNS(NS, tag); if (cls) e.setAttribute("class", cls); parent?.append(e); return e; };
let uid = 0;

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const host = root && root.nodeType === 1 ? root : document.body;
  const scroller = window.jevChapters?.scroller || null;
  const lines = [], off = [];
  let overlay = null, raster = null, raf = 0, last = performance.now(), dead = false;

  // ------------------------------------------------------------------ collect the lines
  const authored = [...host.querySelectorAll("path[data-line-path]")];
  const conns = [...host.querySelectorAll("[data-line-connector]")];
  if (conns.length) {
    if (getComputedStyle(host).position === "static") host.style.position = "relative";
    overlay = mk("svg", "svg-line-draw-arrow-labels-svg", host);
  }
  authored.forEach(p => lines.push({ path: p, svg: p.closest("svg"), el: p, own: p.getAttribute("d"), conn: null }));
  conns.forEach(c => lines.push({ path: mk("path", "", overlay), svg: overlay, el: c, own: null, conn: c,
    from: document.querySelector(c.dataset.from), to: document.querySelector(c.dataset.to) }));
  if (!lines.length) return { state: "no-path", lines, update() {}, destroy() {}, progress: () => 0, length: () => 0 };
  const targetOf = (ln) => ln.to || document.querySelector(ln.el.dataset.to || "___") || null;

  function attach(el, at, other) {                       // a point on an element's box, in host coordinates
    const h = host.getBoundingClientRect(), r = el.getBoundingClientRect();
    const named = { top: [.5, 0], bottom: [.5, 1], left: [0, .5], right: [1, .5], centre: [.5, .5], center: [.5, .5] };
    let f = named[at];
    if (!f && at && /%/.test(at)) f = at.split(/\s+/).map(v => parseFloat(v) / 100);
    if (!f) {                                             // the side that faces the other end
      const o = other.getBoundingClientRect(), dx = o.left + o.width / 2 - r.left - r.width / 2, dy = o.top + o.height / 2 - r.top - r.height / 2;
      f = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? named.right : named.left) : (dy > 0 ? named.bottom : named.top);
    }
    return { x: r.left - h.left + r.width * f[0], y: r.top - h.top + r.height * f[1] };
  }
  function shapeOf(ln) {
    const a = attach(ln.from, ln.el.dataset.fromAt, ln.to), b = attach(ln.to, ln.el.dataset.toAt, ln.from);
    const dx = b.x - a.x, dy = b.y - a.y, s = ln.el.dataset.shape || k["path-source"];
    if (s === "s-bend") return Math.abs(dy) > Math.abs(dx)
      ? `M${a.x} ${a.y}C${a.x} ${a.y + dy * .55} ${b.x} ${b.y - dy * .55} ${b.x} ${b.y}`
      : `M${a.x} ${a.y}C${a.x + dx * .55} ${a.y} ${b.x - dx * .55} ${b.y} ${b.x} ${b.y}`;
    if (s === "curved-arc") { const n = Math.hypot(dx, dy) * .22, l = Math.hypot(dx, dy) || 1; return `M${a.x} ${a.y}Q${a.x + dx / 2 - dy / l * n} ${a.y + dy / 2 + dx / l * n} ${b.x} ${b.y}`; }
    if (s === "vertical-drop") return `M${a.x} ${a.y}L${a.x} ${b.y}L${b.x} ${b.y}`;
    if (s === "elbow") { const m = Math.abs(dx) * .35 * Math.sign(dx); return `M${a.x} ${a.y}L${a.x + m} ${a.y}L${b.x - m * .4} ${b.y}L${b.x} ${b.y}`; }
    return `M${a.x} ${a.y}L${b.x} ${b.y}`;
  }

  // ------------------------------------------------------------------ build and restyle
  function build() {
    const phone = innerWidth < 700;
    lines.forEach((ln) => {
      ln.extra?.forEach(e => e.remove()); ln.extra = []; ln.labels = [];
      const { path, svg } = ln;
      path.classList.add("svg-line-draw-arrow-labels-path");
      if (k["aria-treatment"] === "decorative-hidden") svg.setAttribute("aria-hidden", "true");
      else { svg.removeAttribute("aria-hidden"); svg.setAttribute("role", "img"); }
      svg.style.overflow = "visible";
      // px in the svg's own units, so weights and heads stay true on a scaled viewBox
      ln.u = ln.conn ? 1 : 1 / (Math.abs(svg.getScreenCTM()?.a || 1) || 1);
      const u = ln.u, round = k["corner-behaviour"] === "smooth-round";
      Object.assign(path.style, { fill: "none", stroke: k["line-colour"], strokeWidth: k["line-weight"] * u,
        strokeLinejoin: round ? "round" : "miter", strokeLinecap: k["line-dash"] === "dotted" || round ? "round" : "butt" });
      path.style.strokeDasharray = k["line-dash"] === "solid" ? "none" : k["line-dash"] === "dotted" ? `${.01 * u} ${k["line-weight"] * 4 * u}`
        : String(k["dash-pattern"]).split(/[\s,]+/).map(n => parseFloat(n) * u).join(" ");
      ln.maskId = ln.maskId || "sld" + (++uid);
      const mask = mk("mask", "", svg); mask.id = ln.maskId; mask.setAttribute("maskUnits", "userSpaceOnUse"); ln.extra.push(mask);
      for (const [a, v] of [["x", -1e4], ["y", -1e4], ["width", 2e4], ["height", 2e4]]) mask.setAttribute(a, v);
      ln.cover = mk("path", "", mask);
      Object.assign(ln.cover.style, { fill: "none", stroke: "#fff", strokeWidth: Math.max(6, k["line-weight"] * 4) * u, strokeLinejoin: "round" });
      path.setAttribute("mask", `url(#${ln.maskId})`);
      ln.head = null;
      if (k["head-shape"] !== "none") {
        ln.head = mk("g", "svg-line-draw-arrow-labels-head", svg); ln.extra.push(ln.head);
        const s = k["head-size"] * u, p = mk("path", "", ln.head), solid = k["head-shape"] !== "chevron";
        p.setAttribute("d", { triangle: `M${-s * .8} ${-s * .5}L${-s * .8} ${s * .5}L${s * .2} 0Z`, chevron: `M${-s * .7} ${-s * .6}L0 0L${-s * .7} ${s * .6}`,
          dot: `M${-s * .4} 0a${s * .4} ${s * .4} 0 1 0 ${s * .8} 0a${s * .4} ${s * .4} 0 1 0 ${-s * .8} 0`, square: `M${-s * .4} ${-s * .4}H${s * .4}V${s * .4}H${-s * .4}Z` }[k["head-shape"]] || "");
        Object.assign(p.style, { fill: solid ? k["line-colour"] : "none", stroke: solid ? "none" : k["line-colour"], strokeWidth: Math.max(1.2, k["line-weight"]) * u, strokeLinejoin: round ? "round" : "miter", strokeLinecap: round ? "round" : "butt" });
        ln.head.style.opacity = 0;
      }
      if (k["start-mark"] !== "none") {
        ln.start = mk("circle", "", svg); ln.extra.push(ln.start); ln.start.setAttribute("r", k["head-size"] * .32 * u);
        Object.assign(ln.start.style, { fill: k["start-mark"] === "dot" ? k["line-colour"] : "none", stroke: k["line-colour"], strokeWidth: Math.max(1, k["line-weight"]) * u });
      } else ln.start = null;
      const own = ln.el.dataset.labels;
      const words = own !== undefined ? own.split(",").map(s => s.trim()).filter(Boolean) : ln.conn ? [] : (k.labels || []).slice(0, 6);
      words.forEach((w) => {
        const t = mk("text", "svg-line-draw-arrow-labels-label", svg); ln.extra.push(t); t.textContent = w;
        Object.assign(t.style, { fontSize: k["label-size"] * u + "px", textTransform: k["label-case"] === "uppercase" ? "uppercase" : k["label-case"] === "lowercase" ? "lowercase" : "none",
          letterSpacing: k["label-tracking"] + "em", fill: ln.conn ? "" : "", opacity: 0 });
        ln.labels.push({ el: t });
      });
      if (!ln.conn) path.setAttribute("d", (phone && k["phone-path"]) || ln.own);
    });
    layout();
    if (k["final-raster-crossfade"] && k["final-raster-file"]) {
      raster = raster || Object.assign(document.createElement("img"), { className: "svg-line-draw-arrow-labels-raster", alt: "" });
      if (raster.getAttribute("src") !== k["final-raster-file"]) raster.src = k["final-raster-file"];
      if (!raster.isConnected) host.append(raster);
    } else { raster?.remove(); raster = null; }
  }
  function layout() {
    lines.forEach(ln => {
      if (ln.conn) { if (!ln.from || !ln.to) return; ln.path.setAttribute("d", shapeOf(ln)); }
      ln.cover.setAttribute("d", ln.path.getAttribute("d"));
      ln.L = ln.path.getTotalLength() || 1;
      if (ln.start) { const s = ln.path.getPointAtLength(0); ln.start.setAttribute("cx", s.x); ln.start.setAttribute("cy", s.y); }
      const n = ln.labels.length;
      ln.labels.forEach((lb, i) => {
        lb.f = n > 1 ? .14 + (.66 * i) / (n - 1) : .5;
        const p = ln.path.getPointAtLength(ln.L * lb.f), q = ln.path.getPointAtLength(Math.min(ln.L, ln.L * lb.f + 1));
        let nx = q.y - p.y, ny = -(q.x - p.x); const l = Math.hypot(nx, ny) || 1; nx /= l; ny /= l;
        if (nx < -.1) { nx = -nx; ny = -ny; }
        lb.el.setAttribute("x", p.x + nx * k["label-offset"] * ln.u); lb.el.setAttribute("y", p.y + ny * k["label-offset"] * ln.u);
        lb.el.setAttribute("dominant-baseline", "middle");
        lb.el.setAttribute("text-anchor", Math.abs(nx) < .35 ? "middle" : "start");
      });
      ln.drawn = -1;
    });
  }

  // ------------------------------------------------------------------ drawing
  function paint(ln, p) {
    if (Math.abs(p - ln.drawn) < 1e-4) return;
    ln.drawn = p;
    const d = ln.L * p;
    ln.cover.style.strokeDasharray = `${d} ${ln.L + 10}`;
    if (ln.head) {
      const on = p > k["head-enters-at"], at = clamp(d + k["head-lead"] * ln.u, 0, ln.L);
      if (on) {
        const tip = ln.path.getPointAtLength(at), back = ln.path.getPointAtLength(Math.max(0, at - Math.max(1, k["head-steps-behind"]) * ln.u));
        ln.head.setAttribute("transform", `translate(${tip.x} ${tip.y}) rotate(${Math.atan2(tip.y - back.y, tip.x - back.x) * 180 / Math.PI})`);
      }
      ln.head.style.opacity = on ? clamp((p - k["head-enters-at"]) * 10) : 0;
    }
    if (ln.start) ln.start.style.opacity = clamp(p * 20);
    const n = ln.labels.length;
    ln.labels.forEach((lb, i) => {
      const from = k["label-order-by-path"] ? lb.f : .1 + (n - 1 - i) * k["label-stagger"];
      const q = clamp((p - Math.min(.8, from + (k["label-order-by-path"] ? i * k["label-stagger"] * .15 : 0))) / .16), e = 1 - Math.pow(1 - q, 3);
      lb.el.style.opacity = e; lb.el.setAttribute("transform", `translate(0 ${(1 - e) * k["label-rise"] * ln.u})`);
    });
    const hit = p >= .985, t = targetOf(ln);
    if (t && hit !== ln.hit) { t.classList.toggle("is-reached", hit); if (hit) t.dispatchEvent(new CustomEvent("line-reached", { bubbles: true, detail: { line: ln.el } })); }
    ln.hit = hit;
    if (raster && ln === lines[lines.length - 1]) raster.style.opacity = clamp((p - .82) / .18);
  }
  // where the line sits in its own passage up the window
  function scrollP(ln) {
    const r = ln.conn ? ln.path.getBoundingClientRect() : ln.svg.getBoundingClientRect();
    const vh = scroller ? scroller.clientHeight : innerHeight, top = scroller ? scroller.getBoundingClientRect().top : 0;
    const raw = (top + vh - r.top) / (vh + Math.min(r.height, vh * .6));
    return clamp((raw - k["draw-start"]) / Math.max(.001, k["draw-end"] - k["draw-start"]));
  }
  function frame(now) {
    if (dead) return; raf = requestAnimationFrame(frame);
    const dt = Math.min(.1, (now - last) / 1000); last = now;
    const ease = EASE[k["draw-easing"]] || EASE.none;
    for (const ln of lines) {
      if (!ln.L) continue;
      if (reducedMotion) { paint(ln, 1); continue; }
      if (k["draw-source"] === "scroll-scrub") {
        const want = scrollP(ln), tau = k["scrub-smoothing"];
        ln.p = ln.p === undefined || !tau ? want : ln.p + (want - ln.p) * (1 - Math.exp(-dt / tau));
        paint(ln, ease(Math.abs(ln.p - want) < .0005 ? want : ln.p));
      } else {
        ln.t = clamp((ln.t || 0) + (ln.want ? dt : -dt * 1.4) / Math.max(.05, k["draw-duration"]));
        paint(ln, ease(ln.t));
      }
    }
  }
  function source() {
    off.splice(0).forEach(f => f());
    const s = k["draw-source"];
    lines.forEach((ln, i) => {
      ln.want = false; ln.t = 0; ln.p = undefined; ln.drawn = -1;
      const go = (v, d = 0) => { clearTimeout(ln.timer); ln.timer = setTimeout(() => { ln.want = v; }, d * 1000); };
      off.push(() => clearTimeout(ln.timer));
      if (s === "load") go(true, i * k["draw-delay"]);
      else if (s === "timeline-once") {
        const el = ln.conn ? ln.from : ln.svg;
        const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) go(true, i * k["draw-delay"]); else if (k["restart-on-reenter"]) go(false); }, { rootMargin: "0px 0px -18% 0px" });
        io.observe(el); off.push(() => io.disconnect());
      } else if (s === "hover") {
        for (const el of ln.conn ? [ln.from, ln.to] : [host]) {
          const on = () => go(true), out = () => go(false);
          for (const [ev, f] of [["pointerenter", on], ["focusin", on], ["pointerdown", on], ["pointerleave", out], ["focusout", out]]) { el.addEventListener(ev, f); off.push(() => el.removeEventListener(ev, f)); }
        }
      }
    });
  }
  build(); source();
  let rz = 0; const relayout = () => { cancelAnimationFrame(rz); rz = requestAnimationFrame(() => { if (!dead) layout(); }); };
  const ro = new ResizeObserver(relayout); ro.observe(host);
  lines.forEach(ln => { ln.from && ro.observe(ln.from); ln.to && ro.observe(ln.to); });
  document.fonts?.ready.then(relayout);
  raf = requestAnimationFrame(frame);

  return {
    state: "ready", lines, layout: relayout,
    length: (i = 0) => lines[i].L, progress: (i = 0) => Math.max(0, lines[i].drawn),
    replay() { lines.forEach(ln => { ln.t = 0; ln.p = 0; }); source(); },
    update(next) { const s = "draw-source" in next && next["draw-source"] !== k["draw-source"]; Object.assign(k, next); build(); if (s) source(); },
    destroy() {
      dead = true; cancelAnimationFrame(raf); ro.disconnect(); off.forEach(f => f()); raster?.remove();
      lines.forEach(ln => { ln.extra?.forEach(e => e.remove()); ln.path.removeAttribute("mask"); targetOf(ln)?.classList.remove("is-reached"); if (ln.own) ln.path.setAttribute("d", ln.own); });
      overlay?.remove();
    },
  };
}
