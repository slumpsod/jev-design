// library/features/strike-through-link-hover/feature.js
//
// A link is marked the way you would mark it on paper: a line is pulled through it and carries on out of the other side
// when you leave. The line follows the words over as many rows as they take, in the link's own ink. It can also
// underline, highlight or scribble, and it can stay, which makes a list you cross things off.
// One generated stylesheet and an SVG line; no library. The plain strike is described in
// library/sources/sites/found.yaml (study only).
import { reducedMotion } from "../../demo-kit/kit.js";

export const defaults = {
  "targets": ".strip-link, .panel-link, .card-link, .legend-link",
  "mark": "strike-through",          // strike-through | underline | double | highlight | scribble | none
  "thickness": 0.06,                 // em
  "position": 0.54,                  // share of the line's height the strike sits at
  "strike-colour": "inherit",
  "time": 0.32,
  "exit": "through",                 // through (leaves where it was heading) | retract | fade
  "overshoot": 0.06,                 // em it starts and ends outside the word
  "wobble": 0.5,                     // scribble's shake
  "also-on-current": true,           // [aria-current], [data-current] keep the mark
  "hover-persist": false,            // stays once drawn (a click takes it off again)
  "fade-text": 1,                    // strength of the words while marked
  "button-alpha-steps": "",          // ".pill 0.05 to 0.10, ..." glass controls only step their white
  "button-time": 0.15,
  "tap-highlight": true,
};

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs }, scope = root && root.nodeType === 1 ? root : document, style = document.createElement("style"), ac = new AbortController(), marks = new Map(); style.className = "strike-through-link-hover-style"; document.head.append(style);
  const NS = "http://www.w3.org/2000/svg", sel = () => String(k.targets || "").split(",").map(s => s.trim()).filter(Boolean).join(", ") || ":not(*)";
  // the mark is drawn in an overlay inside the link, one path per row of text, so it wraps with the words
  function rows(el) { const r = document.createRange(); r.selectNodeContents(el); const base = el.getBoundingClientRect(), out = []; for (const q of r.getClientRects()) { if (q.width < 2) continue; const l = out.at(-1); if (l && Math.abs(l.y - (q.top - base.top)) < q.height * .5) { l.x1 = Math.max(l.x1, q.right - base.left); l.x0 = Math.min(l.x0, q.left - base.left); l.h = Math.max(l.h, q.height); } else out.push({ x0: q.left - base.left, x1: q.right - base.left, y: q.top - base.top, h: q.height }); } return out; }
  function draw(el) {
    let m = marks.get(el); m?.svg.remove(); const fs = parseFloat(getComputedStyle(el).fontSize), o = k.overshoot * fs, t = Math.max(1, k.thickness * fs); if (getComputedStyle(el).position === "static") el.style.position = "relative";
    const R = rows(el), svg = document.createElementNS(NS, "svg"); svg.setAttribute("class", "stl-mark"); svg.setAttribute("aria-hidden", "true"); let total = 0; const P = [];
    R.forEach((q, ri) => { const add = (d, w) => { const p = document.createElementNS(NS, "path"); p.setAttribute("d", d); p.setAttribute("stroke-width", w); svg.append(p); P.push(p); }; const y = q.y + q.h * k.position, a = q.x0 - o, b = q.x1 + o; if (k.mark === "underline") add(`M${a} ${q.y + q.h * .5 + fs * .48}H${b}`, t); else if (k.mark === "double") { add(`M${a} ${y - t * 1.6}H${b}`, t); add(`M${a} ${y + t * 1.6}H${b}`, t); } else if (k.mark === "highlight") add(`M${a} ${q.y + q.h * .5 + fs * .12}H${b}`, fs * .7); else if (k.mark === "scribble") { const n = Math.max(6, Math.round((b - a) / (fs * .34))), amp = fs * .2 * (.5 + k.wobble); let d = `M${a} ${y}`; for (let i = 1; i <= n; i++) { const s = Math.sin(i * 12.9 + ri * 7) * .5; d += `Q${(a + (b - a) * (i - .5) / n + s * fs * .18 * k.wobble).toFixed(1)} ${(y + (i % 2 ? -1 : 1) * amp * (1 + s)).toFixed(1)} ${(a + (b - a) * i / n).toFixed(1)} ${(y + Math.sin(i * 5.3) * amp * .4).toFixed(1)}`; } add(d, t); } else add(`M${a} ${y + Math.sin(ri * 3) * 0}H${b}`, t); });
    el.append(svg); P.forEach(p => { const L = p.getTotalLength ? p.getTotalLength() : 100; total += L; p.L = L; }); m = { svg, P, total, on: !!m?.on, w: el.offsetWidth }; marks.set(el, m); P.forEach(p => { p.style.strokeDasharray = `${p.L} ${p.L + 2}`; p.style.strokeDashoffset = m.on ? 0 : p.L + 1; p.style.opacity = m.on ? 1 : 0; }); return m;
  }
  function set(el, on) {
    if (k.mark === "none") return; let m = marks.get(el); if (!m || m.w !== el.offsetWidth || !m.svg.isConnected) m = draw(el); if (m.on === on) return; m.on = on; el.classList.toggle("is-struck", on); const ms = reducedMotion ? 1 : k.time * 1000; let t0 = 0;
    m.P.forEach(p => { const d = ms * Math.max(.35, p.L / m.total); p.getAnimations().forEach(a => a.cancel()); const from = p.style.strokeDashoffset; if (on) { p.style.opacity = 1; p.style.strokeDashoffset = 0; p.animate([{ strokeDashoffset: p.L + 1, opacity: 1 }, { strokeDashoffset: 0, opacity: 1 }], { duration: d, delay: t0, easing: "cubic-bezier(.5,0,.1,1)", fill: "backwards" }); } else { const end = k.exit === "through" ? -p.L - 1 : p.L + 1; p.style.opacity = 0; p.style.strokeDashoffset = p.L + 1; p.animate(k.exit === "fade" ? [{ opacity: 1, strokeDashoffset: 0 }, { opacity: 0, strokeDashoffset: 0 }] : [{ strokeDashoffset: 0, opacity: 1 }, { strokeDashoffset: end, opacity: 1 }], { duration: d * .9, delay: t0 * .5, easing: "cubic-bezier(.5,0,.1,1)", fill: "backwards" }); } t0 += d * .8; });
    el.dispatchEvent(new CustomEvent("strike", { bubbles: true, detail: { on } }));
  }
  const current = el => k["also-on-current"] && (el.hasAttribute("data-current") || (el.hasAttribute("aria-current") && el.getAttribute("aria-current") !== "false")), hit = e => e.target?.closest?.(sel());
  const enter = e => { const el = hit(e); if (!el || !scope.contains(el) || (e.relatedTarget && el.contains(e.relatedTarget)) || e.pointerType === "touch") return; set(el, true); }, leave = e => { const el = hit(e); if (!el || (e.relatedTarget && el.contains(e.relatedTarget))) return; if (!k["hover-persist"] && !current(el)) set(el, false); };
  const L = (n, f) => scope.addEventListener(n, f, { signal: ac.signal }); L("pointerover", enter); L("pointerout", leave); L("focusin", e => { const el = hit(e); if (el?.matches(":focus-visible")) set(el, true); }); L("focusout", e => { const el = hit(e); if (el && !k["hover-persist"] && !current(el)) set(el, false); }); L("click", e => { const el = hit(e); if (el && k["hover-persist"]) set(el, e.pointerType === "touch" || !e.detail ? !marks.get(el)?.on : false); });
  const sync = () => scope.querySelectorAll(sel()).forEach(el => { if (current(el)) set(el, true); else if (marks.get(el)?.on && !el.matches(":hover, :focus-visible") && !k["hover-persist"]) set(el, false); }); const mo = new MutationObserver(sync); mo.observe(scope === document ? document.documentElement : scope, { subtree: true, attributes: true, attributeFilter: ["aria-current", "data-current"] });
  let tm = 0; addEventListener("resize", () => { clearTimeout(tm); tm = setTimeout(() => marks.forEach((m, el) => { if (m.on) draw(el); }), 150); }, { signal: ac.signal });
  function apply() {
    let btn = ""; for (const s of String(k["button-alpha-steps"] || "").split(",")) { const m = s.trim().match(/^(\S+)\s+([\d.]+)\s+to\s+([\d.]+)$/); if (m) btn += `${m[1]}{transition:background ${k["button-time"]}s,color ${k["button-time"]}s}${m[1]}:is(:hover,:focus-visible){background:rgba(255,255,255,${m[3]})}`; }
    const s = sel(); style.textContent = `.stl-mark{position:absolute;inset:0;width:100%;height:100%;overflow:visible;pointer-events:none;${k.mark === "highlight" ? "mix-blend-mode:multiply;" : ""}}.stl-mark path{fill:none;stroke:${k["strike-colour"] === "inherit" ? "currentColor" : k["strike-colour"]};stroke-linecap:${k.mark === "scribble" ? "round" : "butt"};stroke-linejoin:round}:is(${s}){transition:color .3s,opacity .3s}:is(${s}).is-struck{opacity:${k["fade-text"]}}:is(${s}):focus-visible{outline:2px solid currentColor;outline-offset:4px}${k["tap-highlight"] ? "*{-webkit-tap-highlight-color:transparent}" : ""}${btn}`;
    marks.forEach((m, el) => draw(el)); document.fonts.ready.then(sync);
  }
  apply();
  return { update(n) { Object.assign(k, n); apply(); }, mark: set, isMarked: el => !!marks.get(el)?.on, destroy() { ac.abort(); mo.disconnect(); clearTimeout(tm); style.remove(); marks.forEach((m, el) => { m.svg.remove(); el.classList.remove("is-struck"); }); }, state: marks, values: k };
}
