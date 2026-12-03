// library/features/render-hotspot-glow/feature.js
// The parts of a still render are live: each named region (a rect or a traced outline, in percent of the picture) lights
// its own lamp on the art under the pointer, dims the rest, and reads out its name beside the object on a drawn leader.
// Regions are real links or buttons, reachable by Tab and Arrow keys, mapped through the picture's own object-fit crop.
// Our own layer, written from the overlay and glow pairs read in library/sources/sites/thibaut.yaml (study only).
import { coarsePointer, reducedMotion } from "../../demo-kit/kit.js";

export const defaults = {
  targets: "[data-hotspots]",        // the picture frames; each holds one <img>
  parts: [],                         // names after the objects they cover
  details: [],                       // one short line per part
  "part-rects": [],                  // [x, y, w, h] (percent, x/y the centre) or an outline [[x,y], ...]
  "part-radius": 50,                 // percent corner of a rect part's mask
  "part-tilt": 0,
  links: [],                         // one href per part; empty = a button that stays lit
  "glow-colours": ["#0be369", "#d17d00", "#63e3ff"],
  "glow-size": 1.6, "glow-falloff": 0.35, "glow-strength": 0.9,
  "glow-follow": 0.35,               // 0..1 how far the lamp leans toward the pointer inside its part
  "ramp-in": 0.18, "ramp-out": 0.4, "ramp-easing": "ease-out", // | expo-out | power2-inout | linear
  "glow-blend": "screen",            // | normal | plus-lighter | overlay | color-dodge
  affordance: "glow-disc",           // | spotlight (dims the rest) | outline | none
  "dim-rest": 0.45,                  // how far spotlight dims everything else
  label: "leader",                   // | chip | none
  "label-length": 70,                // px of the leader
  "cursor-mode": "crosshair",        // | pointer | pointer-follow-ring | none
  "min-hit-area": 36,
  "focus-ring": "outline-glow",      // | accent-ring | none
  "hint-part": "none",               // | first-part-lit | pulse-in-turn
  "hint-seconds": 1.4,
  "tap-mode": "glow-then-navigate",  // | glow-instant
  "glow-hold": false,                // a part stays lit until another takes over
};
const EASE = { "ease-out": "cubic-bezier(.22,.68,.36,1)", "expo-out": "cubic-bezier(.16,1,.3,1)", "power2-inout": "cubic-bezier(.46,.03,.52,.96)", linear: "linear" };
const NS = "http://www.w3.org/2000/svg"; let uid = 0;

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs }, host = root?.nodeType === 1 ? root : document.body;
  const frames = [...(host.matches(k.targets) ? [host] : []), ...host.querySelectorAll(k.targets)];
  let made = [], timers = [], ac = new AbortController(), ro = null;
  const box = p => Array.isArray(p[0]) ? (() => { const xs = p.map(q => q[0]), ys = p.map(q => q[1]), a = Math.min(...xs), b = Math.max(...xs), c = Math.min(...ys), d = Math.max(...ys); return [(a + b) / 2, (c + d) / 2, b - a, d - c]; })() : p;
  function build() {
    clear(); ac = new AbortController(); const on = { signal: ac.signal };
    ro = new ResizeObserver(() => made.forEach(place));
    for (const frame of frames) {
      if (getComputedStyle(frame).position === "static") frame.style.position = "relative";
      const img = frame.querySelector("img"), layer = document.createElement("div"); layer.className = "render-hotspot-glow"; layer.dataset.mode = k.affordance;
      layer.style.cssText = `--in:${k["ramp-in"]}s;--out:${k["ramp-out"]}s;--ease:${EASE[k["ramp-easing"]] || EASE["ease-out"]};--len:${k["label-length"]}px;--dim:${k["dim-rest"]}`;
      const id = "rhg" + (++uid), svg = document.createElementNS(NS, "svg"); svg.setAttribute("class", "rhg-svg"); svg.setAttribute("aria-hidden", "true"); svg.setAttribute("viewBox", "0 0 100 100"); svg.setAttribute("preserveAspectRatio", "none");
      svg.innerHTML = `<defs><mask id="${id}"><rect width="100" height="100" fill="#fff"/><g></g></mask></defs><rect class="rhg-dim" width="100" height="100" mask="url(#${id})"/>`; layer.append(svg);
      const f = { frame, img, layer, svg, hole: svg.querySelector("g"), parts: [], lit: -1, ring: null };
      if (k["cursor-mode"] === "pointer-follow-ring" && !coarsePointer) { f.ring = document.createElement("i"); f.ring.className = "rhg-ring"; layer.append(f.ring); }
      k.parts.forEach((name, i) => {
        const raw = k["part-rects"][i]; if (!raw) return; const poly = Array.isArray(raw[0]) ? raw : null, [x, y, w, h] = box(raw), colour = k["glow-colours"][i % Math.max(1, k["glow-colours"].length)] || "#0be369", href = k.links[i];
        const glow = document.createElement("i"); glow.className = "rhg-glow"; glow.style.cssText = `--c:${colour};--fall:${k["glow-falloff"] * 60}%;--a:${k["glow-strength"]};mix-blend-mode:${k["glow-blend"]};left:${x}%;top:${y}%;width:${w * k["glow-size"]}%;height:${h * k["glow-size"]}%`;
        const el = document.createElement(href ? "a" : "button"); if (href) el.href = href; else el.type = "button"; el.className = "rhg-part"; el.dataset.ring = k["focus-ring"]; el.dataset.cursor = k["cursor-mode"];
        el.setAttribute("aria-label", k.details[i] ? `${name}: ${k.details[i]}` : name); el.style.cssText = `--c:${colour};left:${x}%;top:${y}%;width:${w}%;height:${h}%;min-width:${k["min-hit-area"]}px;min-height:${k["min-hit-area"]}px;rotate:${poly ? 0 : k["part-tilt"]}deg`;
        if (!poly) el.style.borderRadius = k["part-radius"] + "%";
        else el.style.clipPath = `polygon(${poly.map(p => `${(p[0] - x + w / 2) / w * 100}% ${(p[1] - y + h / 2) / h * 100}%`).join()})`;
        const hole = document.createElementNS(NS, poly ? "polygon" : "ellipse"); if (poly) hole.setAttribute("points", poly.map(p => p.join()).join(" ")); else { hole.setAttribute("cx", x); hole.setAttribute("cy", y); hole.setAttribute("rx", w / 2); hole.setAttribute("ry", h / 2); } hole.setAttribute("fill", "#000"); hole.setAttribute("class", "rhg-hole"); f.hole.append(hole);
        const line = document.createElementNS(NS, poly ? "polygon" : "ellipse"); for (const a of hole.attributes) if (a.name !== "class" && a.name !== "fill") line.setAttribute(a.name, a.value); line.setAttribute("class", "rhg-line"); line.style.stroke = colour; svg.append(line);
        const side = x > 50 ? "right" : "left", lab = document.createElement("span"); lab.className = "rhg-label"; lab.dataset.kind = k.label; lab.dataset.side = side; lab.setAttribute("aria-hidden", "true"); lab.style.cssText = `--c:${colour};left:${side === "right" ? x + w / 2 : x - w / 2}%;top:${y}%`; lab.innerHTML = `<i></i><span><b></b><em></em></span>`; lab.querySelector("b").textContent = name; lab.querySelector("em").textContent = k.details[i] || "";
        layer.append(glow, el); if (k.label !== "none") layer.append(lab);
        const p = { el, glow, hole, line, lab, i, side, box: [x, y, w, h] }; f.parts.push(p);
        el.addEventListener("pointerenter", e => { if (e.pointerType !== "touch") light(f, p); }, on); el.addEventListener("pointerleave", () => { if (!k["glow-hold"] && !el.matches(":focus-visible")) light(f, null); }, on);
        el.addEventListener("focus", () => { if (el.matches(":focus-visible")) light(f, p); }, on); el.addEventListener("blur", () => { if (!k["glow-hold"]) light(f, null); }, on);
        el.addEventListener("pointermove", e => { const r = el.getBoundingClientRect(), q = k["glow-follow"]; glow.style.translate = `calc(-50% + ${((e.clientX - r.left) / r.width - .5) * r.width * q}px) calc(-50% + ${((e.clientY - r.top) / r.height - .5) * r.height * q}px)`; }, on);
        el.addEventListener("click", e => { const was = f.lit === p.i; if (href && coarsePointer && k["tap-mode"] === "glow-then-navigate" && !was) e.preventDefault(); light(f, !href && was && e.detail ? null : p); }, on);
        el.addEventListener("keydown", e => { const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (d) { e.preventDefault(); f.parts[(f.parts.indexOf(p) + d + f.parts.length) % f.parts.length].el.focus(); } if (e.key === "Escape") light(f, null); }, on);
      });
      if (f.ring) { frame.addEventListener("pointermove", e => { const r = layer.getBoundingClientRect(); f.ring.style.translate = `${e.clientX - r.left}px ${e.clientY - r.top}px`; f.ring.style.opacity = 1; }, on); frame.addEventListener("pointerleave", () => { f.ring.style.opacity = 0; }, on); }
      frame.append(layer); made.push(f); img?.addEventListener("load", () => place(f), on); ro.observe(frame); place(f);
      if (k["hint-part"] === "first-part-lit" && f.parts[0]) light(f, f.parts[0]);
      if (k["hint-part"] === "pulse-in-turn" && !reducedMotion) { let n = 0, done = false; frame.addEventListener("pointerenter", () => { done = true; }, on); timers.push(setInterval(() => { if (done || layer.matches(":focus-within")) return; light(f, f.parts[n++ % f.parts.length]); }, k["hint-seconds"] * 1000)); }
    }
  }
  function light(f, p) { f.lit = p ? p.i : -1; f.layer.classList.toggle("is-lit", !!p); for (const q of f.parts) for (const e of [q.el, q.glow, q.hole, q.line, q.lab]) e.classList.toggle("on", q === p); if (p && k.label !== "none" && innerWidth > 700) { const side = p.side; const put = d => { p.lab.dataset.side = d; p.lab.style.left = d === "right" ? p.box[0] + p.box[2] / 2 + "%" : p.box[0] - p.box[2] / 2 + "%"; }; put(side); const r = p.lab.getBoundingClientRect(); if (side === "right" ? r.right > innerWidth - 8 : r.left < 8) put(side === "right" ? "left" : "right"); }
    f.frame.dispatchEvent(new CustomEvent("hotspot:light", { bubbles: true, detail: { index: f.lit } })); }
  function place(f) {                                              // the layer is laid over the picture as drawn, crop and all
    const m = f.img; if (!m?.naturalWidth) return; const cs = getComputedStyle(m), w = m.offsetWidth, h = m.offsetHeight, nw = m.naturalWidth, nh = m.naturalHeight, pos = cs.objectPosition.split(" ").map(parseFloat);
    const s = cs.objectFit === "cover" ? Math.max(w / nw, h / nh) : cs.objectFit === "contain" ? Math.min(w / nw, h / nh) : 0, iw = s ? nw * s : w, ih = s ? nh * s : h;
    Object.assign(f.layer.style, { left: m.offsetLeft + (w - iw) * pos[0] / 100 + "px", top: m.offsetTop + (h - ih) * pos[1] / 100 + "px", width: iw + "px", height: ih + "px" });
  }
  function clear() { ac.abort(); ro?.disconnect(); timers.forEach(clearInterval); timers = []; made.forEach(f => f.layer.remove()); made = []; }
  build();
  return {
    get frames() { return made; },
    light(i, frame = 0) { const f = made[frame]; if (f) light(f, f.parts.find(p => p.i === i) || null); },
    update(next = {}) { Object.assign(k, next); const lit = made.map(f => f.lit); build(); made.forEach((f, j) => { const p = f.parts.find(q => q.i === lit[j]); if (p) light(f, p); }); },
    destroy: clear,
  };
}
