// library/features/perspective-lift-appear/feature.js
// Our own DOM reveal, written from the parked appear states the probe read in workspace/probe/thibaut/ (study only
// - none of that site's markup, classes, copy or code is used). The observe-then-cue-once structure follows the
// pattern in codrops/ScrollAnimationsGrid (MIT, (c) Codrops); nothing is copied from it.
import { reducedMotion } from "../../demo-kit/kit.js";

export const defaults = {
  targets: "[data-appear]",            // the markup marks what arrives
  "preset": "lift-up",                // | scale-up-tiny | scale-up-soft | scale-up-half | fade-only | slide-only
  "perspective-distance": 1200,       // px vanishing distance; short is a tip toward the viewer
  "lift": 150,                      // px rise at desktop
  "phone-lift": 60,                  // px rise under 900px
  "scale-start": 0.2,                // scale preset start (tiny = 0.02, half = 0.6)
  "start-opacity": 0.001,            // not 0: keeps the element on its own layer and tweenable
  "appear-duration": 0.55,           // seconds
  "appear-easing": "expo-out",       // | quint-out | ease-out | spring-200-28 | linear
  "stagger": 80,                     // ms between the blocks of one band
  "band-delay-buckets": true,        // blocks share a band counter (data-appear-group) rather than a global one
  "scope": "whole-block",            // | per-child | per-line
  "initial-state-in-markup": true,   // page ships the parked style; false = module parks it from script
  "replay-on-scroll-back": false,    // true = the cue reverses when the block leaves again
  "observer-threshold": 0,           // 0..1 fraction visible before the cue fires
  "root-margin": 0,                  // px of look-ahead
  "will-change-count": 6,            // how many blocks get will-change: transform
  "disable-below-width": 0,          // px width below which everything shows immediately
  "gate-media-with-it": true,        // video inside a parked block stays paused until the block arrives
};

const EASE = {
  "expo-out": "cubic-bezier(.16,1,.3,1)",
  "quint-out": "cubic-bezier(.23,1,.32,1)",
  "ease-out": "cubic-bezier(.22,.68,.36,1)",
  "linear": "linear",
};

function parked(k, narrow) {
  const p = k["perspective-distance"];
  const lift = narrow ? k["phone-lift"] : k["lift"];
  switch (k["preset"]) {
    case "scale-up-tiny":   return `perspective(${p}px) scale(0.02)`;
    case "scale-up-soft":   return `perspective(${p}px) scale(${k["scale-start"]})`;
    case "scale-up-half":   return `perspective(${p}px) scale(0.6)`;
    case "fade-only":       return "none";
    case "slide-only":      return `translateY(${lift}px)`;
    default:                return `perspective(${p}px) translateY(${lift}px)`;
  }
}

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const narrow = matchMedia("(max-width: 899px)").matches;
  let list = Array.from(root.matches(k.targets) ? [root, ...root.querySelectorAll(k.targets)]
                                                  : root.querySelectorAll(k.targets));
  if (k.scope === "per-child")
    list = list.flatMap(b => Array.from(b.children).length ? Array.from(b.children) : [b]);
  if (k.scope === "per-line")
    list = list.flatMap(b => Array.from(b.querySelectorAll("[data-line]")).length
      ? Array.from(b.querySelectorAll("[data-line]")) : [b]);

  const easing = k["appear-easing"] === "spring-200-28" ? EASE["expo-out"] : (EASE[k["appear-easing"]] || EASE["expo-out"]);
  const spring = k["appear-easing"] === "spring-200-28";
  const from = parked(k, narrow);

  if (reducedMotion || (narrow && k["disable-below-width"] > 0) || innerWidth < k["disable-below-width"]) {
    list.forEach(el => { el.style.opacity = "1"; el.style.transform = "none"; });
    return { update(next) { Object.assign(k, next); }, destroy() {} };
  }
  if (!k["initial-state-in-markup"]) {
    list.forEach(el => { el.style.opacity = String(k["start-opacity"]); el.style.transform = from; });
  }
  list.slice(0, k["will-change-count"]).forEach(el => { el.style.willChange = "transform, opacity"; });

  // one counter per band so the blocks of a band stagger against each other, not against the page
  const buckets = new Map();
  const bucketOf = el => k["band-delay-buckets"] ? (el.dataset.appearGroup || "") : "*";
  const nextSlot = (el) => {
    const key = bucketOf(el);
    const n = buckets.get(key) || 0;
    buckets.set(key, n + 1);
    return n;
  };

  const io = new IntersectionObserver((entries) => {
    for (const en of entries) {
      const el = en.target;
      if (en.isIntersecting) {
        if (el.dataset.appeared === "1" && !k["replay-on-scroll-back"]) continue;
        el.dataset.appeared = "1";
        cue(el, true);
      } else if (k["replay-on-scroll-back"] && el.dataset.appeared === "1") {
        el.dataset.appeared = "0";
        cue(el, false);
      }
    }
  }, { threshold: k["observer-threshold"], rootMargin: `${k["root-margin"]}px` });

  function cue(el, on) {
    const dur = (on ? k["appear-duration"] : k["appear-duration"] * 0.6) * 1000;
    const delay = (on ? nextSlot(el) * k["stagger"] : 0);
    const media = Array.from(el.querySelectorAll("video"));
    if (on) media.forEach(m => m.setAttribute("data-reveal-open", "1"));
    if (spring) {
      el.animate([{ opacity: k["start-opacity"], transform: from },
                  { opacity: 1, transform: `perspective(${k["perspective-distance"]}px) translateY(${(narrow ? k["phone-lift"] : k["lift"]) * -0.05}px)`, offset: 0.72 },
                  { opacity: 1, transform: "none" }],
        { duration: dur, delay, easing, fill: "both" });
    } else {
      el.animate([{ opacity: on ? k["start-opacity"] : 1, transform: on ? from : "none" },
                  { opacity: on ? 1 : k["start-opacity"], transform: on ? "none" : from }],
        { duration: dur, delay, easing, fill: "both" });
    }
    if (k["gate-media-with-it"]) {
      if (on) media.forEach(m => { if (m.currentSrc) void m.play().catch(() => {}); });
      else media.forEach(m => m.pause());
    }
    if (!k["replay-on-scroll-back"] && on) io.unobserve(el);
  }

  list.forEach(el => io.observe(el));
  return {
    elements: list,
    update(next) {
      Object.assign(k, next);
      list.forEach(el => { io.unobserve(el); if (k["replay-on-scroll-back"]) cue(el, el.dataset.appeared === "1"); });
      list.forEach(el => io.observe(el));
    },
    destroy() { io.disconnect(); list.forEach(el => el.getAnimations().forEach(a => a.cancel())); },
  };
}
