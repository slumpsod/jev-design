// library/features/perspective-lift-appear/feature.js
// Tagged blocks arrive out of depth: parked below and tipped away, near-invisible but live, then one cue stands them up.
// Blocks of one band stagger against each other, media inside waits for its block, an optional shadow lands with it.
// Written from the parked states read in library/sources/sites/thibaut.yaml (study only). The observe-then-cue-once
// structure follows codrops/ScrollAnimationsGrid (MIT, (c) Codrops); nothing is copied from it. No library (WAAPI).
import { reducedMotion } from "../../demo-kit/kit.js";

export const defaults = {
  targets: "[data-appear]",          // each may name its own preset: data-appear="scale-up-half"
  preset: "lift-up",                 // | tip-forward | swing-left | swing-right | scale-up-tiny | scale-up-soft | scale-up-half | scale-nudge | fade-only | slide-only
  "perspective-distance": 1200,      // px
  lift: 150, "phone-lift": 60,       // px
  tilt: 0,                           // deg the parked block is tipped back (or swung); tip and swing presets use at least 35
  depth: 0,                          // px the parked block sits behind the page
  origin: "50% 100%",                // the edge it stands up from
  "scale-start": 0.2, "nudge-scale": 1.06,
  "start-opacity": 0.001,
  "appear-duration": 0.9, "appear-easing": "expo-out", // | quint-out | ease-out | ease-in-out-soft | spring | linear
  stagger: 80,                       // ms
  "stagger-order": "document",       // | from-centre | from-edges | random
  "band-delay-buckets": true,        // data-appear-group; off = one page-wide queue
  scope: "whole-block",              // | per-child | per-line
  "initial-state-in-markup": false,  // the page ships the parked style itself
  "replay-on-scroll-back": false,
  "scrub": false,                    // the block's own scroll position drives it instead of the clock
  "observer-threshold": 0.1, "root-margin": 0,
  "landing-shadow": 0,               // 0..1
  "will-change-count": 6,
  "disable-below-width": 0,
  "gate-media-with-it": true,
};
const EASE = { "expo-out": "cubic-bezier(.16,1,.3,1)", "quint-out": "cubic-bezier(.23,1,.32,1)", "ease-out": "cubic-bezier(.22,.68,.36,1)", "ease-in-out-soft": "cubic-bezier(.65,.05,.36,1)", linear: "linear" };
const SPRING = `linear(${Array.from({ length: 40 }, (_, i) => { const t = i / 39; return (1 - Math.exp(-6.2 * t) * Math.cos(11 * t)).toFixed(4); }).join()})`;

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs }, host = root?.nodeType === 1 ? root : document.body;
  let items = [], io = null, raf = 0;
  const narrow = () => innerWidth < 900;
  function parked(preset) {
    const p = `perspective(${k["perspective-distance"]}px) `, l = narrow() ? k["phone-lift"] : k.lift, z = k.depth ? ` translateZ(${-k.depth}px)` : "", t = k.tilt, big = Math.sign(t || 1) * Math.max(35, Math.abs(t));
    switch (preset) {
      case "fade-only": return "none";
      case "slide-only": return `translateY(${l}px)`;
      case "scale-up-tiny": return p + "scale(.02)";
      case "scale-up-soft": return p + `scale(${k["scale-start"]})`;
      case "scale-up-half": return p + "scale(.6)";
      case "scale-nudge": return p + `scale(${k["nudge-scale"]})`;
      case "tip-forward": return p + `translateY(${l * .4}px)${z} rotateX(${-big}deg)`;
      case "swing-left": return p + `translateX(${-l * .5}px)${z} rotateY(${big}deg)`;
      case "swing-right": return p + `translateX(${l * .5}px)${z} rotateY(${-big}deg)`;
      default: return p + `translateY(${l}px)${z} rotateX(${t}deg)`;
    }
  }
  const rest = (from) => from === "none" ? "none" : from.replace(/translate[XYZ]\([^)]*\)/g, m => m.replace(/-?[\d.]+px/, "0px")).replace(/rotate([XY])\([^)]*\)/g, "rotate$1(0deg)").replace(/scale\([^)]*\)/, "scale(1)");
  const shadow = a => `drop-shadow(0 ${26 * a}px ${32 * a}px rgba(0,0,0,${(.5 * a * k["landing-shadow"]).toFixed(3)}))`;
  function build() {
    io?.disconnect(); cancelAnimationFrame(raf); items.forEach(i => { i.anim?.cancel(); i.el.style.willChange = i.el.style.opacity = i.el.style.transform = ""; });
    let list = [...(host.matches(k.targets) ? [host] : []), ...host.querySelectorAll(k.targets)];
    if (k.scope === "per-child") list = list.flatMap(b => b.children.length ? [...b.children] : [b]);
    if (k.scope === "per-line") list = list.flatMap(b => { const l = [...b.querySelectorAll("[data-line]")]; return l.length ? l : [b]; });
    const old = items; items = list.map(el => ({ el, preset: el.dataset.appear || el.closest(k.targets)?.dataset.appear || k.preset, shown: !!old.find(o => o.el === el && o.shown), group: k["band-delay-buckets"] ? el.closest("[data-appear-group]") || el.parentElement : host }));
    const off = reducedMotion || innerWidth < k["disable-below-width"];
    items.forEach((i, n) => {
      i.from = parked(i.preset); i.el.style.opacity = ""; i.el.style.transform = "";
      if (off) return;
      if (n < k["will-change-count"]) i.el.style.willChange = "transform, opacity"; i.el.style.transformOrigin = i.preset === "swing-left" ? "0 50%" : i.preset === "swing-right" ? "100% 50%" : k.origin;
      const sh = k["landing-shadow"] > 0 && getComputedStyle(i.el).backgroundColor !== "rgba(0, 0, 0, 0)";       // a shadow belongs to a thing with a face, not to bare type
      const kf = [{ opacity: k["start-opacity"], transform: i.from, ...(sh && { filter: shadow(0) }) }, { opacity: 1, offset: .45 }, { opacity: 1, transform: rest(i.from), ...(sh && { filter: shadow(1) }) }];
      i.anim = i.el.animate(kf, { duration: Math.max(50, k["appear-duration"] * 1000), easing: k.scrub ? "linear" : k["appear-easing"] === "spring" ? SPRING : EASE[k["appear-easing"]] || EASE["expo-out"], fill: "both" });
      i.anim.pause(); i.anim.currentTime = i.shown && !k.scrub ? k["appear-duration"] * 1000 : 0;
      if (k["gate-media-with-it"] && !i.shown) i.el.querySelectorAll("video").forEach(v => v.pause());
    });
    if (off) return;
    if (k.scrub) { const tick = () => { raf = requestAnimationFrame(tick); for (const i of items) { const par = i.el.parentElement.getBoundingClientRect(), top = i.el.offsetParent === i.el.parentElement ? par.top + i.el.offsetTop : par.top, p = Math.min(1, Math.max(0, (innerHeight * 1.02 - top) / (innerHeight * .6))); i.anim.currentTime = (1 - (1 - p) ** 3) * k["appear-duration"] * 1000; } }; tick(); return; }
    // the parent's box is watched, not the parked block's: a tipped-away block has no honest rectangle of its own
    io = new IntersectionObserver(es => {
      const inn = []; es.forEach(e => { const i = items.find(x => x.probe === e.target); if (!i) return; if (e.isIntersecting && !i.shown) { i.shown = true; inn.push(i); } else if (!e.isIntersecting && i.shown && k["replay-on-scroll-back"] && e.boundingClientRect.top > 0) { i.shown = false; i.anim.playbackRate = -1.6; i.anim.play(); } });
      const by = new Map(); inn.forEach(i => by.set(i.group, [...(by.get(i.group) || []), i]));
      by.forEach(g => { const m = (g.length - 1) / 2, ord = k["stagger-order"], slot = n => ord === "from-centre" ? Math.abs(n - m) : ord === "from-edges" ? m - Math.abs(n - m) : ord === "random" ? Math.random() * g.length : n; g.forEach((i, n) => cue(i, slot(n) * k.stagger)); });
    }, { threshold: Math.min(.95, k["observer-threshold"]), rootMargin: `0px 0px ${k["root-margin"]}px 0px` });
    items.forEach(i => { if (!i.probe) { i.probe = probe(i.el); } io.observe(i.probe); });
  }
  const probes = new Map();
  function probe(el) {                                              // an untransformed stand-in with the block's own layout box
    if (probes.has(el)) return probes.get(el);
    const p = document.createElement("i"); p.className = "perspective-lift-probe"; p.setAttribute("aria-hidden", "true"); p.style.cssText = "position:absolute;pointer-events:none;visibility:hidden"; (el.offsetParent || document.body).append(p); probes.set(el, p); size(el, p); return p;
  }
  function size(el, p) { const par = el.offsetParent || document.body; if (p.parentNode !== par) par.append(p); Object.assign(p.style, { left: el.offsetLeft + "px", top: el.offsetTop + "px", width: el.offsetWidth + "px", height: Math.max(2, el.offsetHeight) + "px" }); }
  function cue(i, delay) { i.anim.effect.updateTiming({ delay: 0 }); setTimeout(() => { i.anim.playbackRate = 1; i.anim.play(); if (k["gate-media-with-it"]) i.el.querySelectorAll("video").forEach(v => v.play().catch(() => {})); i.anim.finished.then(() => { i.el.style.willChange = ""; }, () => {}); }, delay); }
  const relayout = () => probes.forEach((p, el) => size(el, p)), ro = new ResizeObserver(relayout);
  build(); ro.observe(host); addEventListener("load", relayout); document.fonts?.ready.then(relayout);
  return {
    get elements() { return items.map(i => i.el); },
    replay() { items.forEach(i => { i.shown = false; }); build(); },
    update(next = {}) { const ch = Object.keys(next).filter(n => next[n] !== k[n]); Object.assign(k, next); if (ch.length) { if (ch.length < 4) items.forEach(i => { const r = (i.probe || i.el).getBoundingClientRect(); if (r.bottom > 0 && r.top < innerHeight) i.shown = false; }); build(); } },
    destroy() { io?.disconnect(); cancelAnimationFrame(raf); ro.disconnect(); removeEventListener("load", relayout); probes.forEach(p => p.remove()); items.forEach(i => { i.anim?.cancel(); i.el.style.willChange = i.el.style.transformOrigin = ""; }); },
  };
}
