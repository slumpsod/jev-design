// library/features/photo-column-lateral-parallax/feature.js
//
// A centred printed column of photographs, each one parked off the axis and drifting sideways
// 1-to-1 with the scrollbar, the whole section pulled up into the chapter above so the first frames
// rise out of the dark. Everything is one transform plus one clip-path per item, written per frame from
// the scroll position the inner scroller reports.
//
// Our own build of the technique described in library/sources/sites/newmix.yaml (study only - none of that
//   site's markup, copy, images or code are used). No library is needed: the numbers are ours; the
//   per-frame scrub follows the lenis-style "read the scroll, write the transform" pattern (MIT).
// Reads: window.jevChapters.scroller (the inner box) when this page pages in chapters, window.scrollY otherwise.
import { CDN, reducedMotion } from "../../demo-kit/kit.js";

export const defaults = {
  "item-count": 27,
  "column-width": 880,                  // px, the printed track
  "item-width": 65,                     // percent of the track
  "frame-aspect": "16/9",
  "aspect-vary": false,
  "resting-offset-min": -15,            // percent off the column axis, per item
  "resting-offset-max": 18,
  "offset-pattern": "authored-per-item",// | seeded | alternate | converge-to-axis
  "max-drift": 20,                      // percent of the track the item travels as it passes
  "drift-direction": "alternate",       // | converge-to-axis | all-same | none
  "vertical-parallax": 0,               // px of extra vertical offset speed
  "overlap-previous-section": 55,       // vh the section is pulled up into the one above
  "gap": 56,
  "scrub-range": [0, 1],                // where inside the item's travel the drift is read from
  "scrub-easing": "none",
  "drift-jitter-absorb": 0.35,          // seconds the applied value takes to settle on the target
  "group-breaks": "empty-beat",         // | rule | caption-row | none
  "caption-style": "11px uppercase tracked label in muted ink, set outside the frame",
  "clip-to-section": true,
  "lazy-window": 4,
  "reveal": "clip-wipe-staggered",      // | fade | none
  "phone-count": 14,
  "alt-text": "one short caption per photo",
  "reduced-motion-drift": "static-offsets",
  "will-change-all": true,
};

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const section = root && root.nodeType === 1 ? root : document.body;
  let items = [...section.querySelectorAll("[data-gallery-item], .gallery-item")];
  if (!items.length) return { update: () => {}, destroy: () => {} };
  const phone = window.innerWidth < 700;
  if (phone && items.length > k["phone-count"]) {          // half the column survives a narrow screen
    items.slice(k["phone-count"]).forEach((el) => { el.dataset.galleryHidden = "true"; });
    items = items.slice(0, k["phone-count"]);
  }
  section.style.setProperty("--column-width", k["column-width"] + "px");
  section.style.setProperty("--item-width", k["item-width"] + "%");
  section.style.setProperty("--frame-aspect", String(k["frame-aspect"]).replace("/", " / "));
  section.style.setProperty("--gap", k["gap"] + "px");
  section.style.setProperty("--overlap", `-${clamp(k["overlap-previous-section"], 0, 90)}vh`);

  // ---- authored per-item resting offsets: read the page's vars, or fall back to the knob range
  let seed = 1;
  const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
  const rest = [], drift = [], sign = [];
  items.forEach((el, i) => {
    let off = el.dataset.offsetX !== undefined ? parseFloat(el.dataset.offsetX)
      : (k["offset-pattern"] === "authored-per-item"
        ? k["resting-offset-min"] + (k["resting-offset-max"] - k["resting-offset-min"]) * rnd()
        : k["offset-pattern"] === "alternate" ? (i % 2 ? k["resting-offset-max"] : k["resting-offset-min"])
          : k["offset-pattern"] === "converge-to-axis" ? (i % 2 ? 1 : -1) * (8 + (i % 3) * 3)
          : 0);
    let mx = el.dataset.maxX !== undefined ? parseFloat(el.dataset.maxX) : k["max-drift"];
    const s = (k["drift-direction"] === "alternate" ? (i % 2 ? -1 : 1)
      : k["drift-direction"] === "all-same" ? 1
      : k["drift-direction"] === "converge-to-axis" ? (off > 0 ? -1 : 1)
      : 0);
    el.style.setProperty("--offset-x", off + "%");
    el.dataset.maxX = String(mx);
    el.style.willChange = k["will-change-all"] ? "transform, clip-path" : "auto";
    rest.push(off); drift.push(Math.abs(mx) * (phone ? 0.5 : 1)); sign.push(s);
    if (k["aspect-vary"]) el.style.aspectRatio = ["16/9", "3/2", "4/5"][i % 3];
  });

  // ---- group breaks: a beat or a hairline every 6-9 items, never invented copy
  let breaks = [];
  if (k["group-breaks"] === "rule" || k["group-breaks"] === "empty-beat") {
    for (let i = 7; i < items.length - 1; i += 7) {
      const b = document.createElement("div");
      b.className = "photo-column-lateral-parallax-" + (k["group-breaks"] === "rule" ? "rule" : "beat");
      items[i].parentNode.insertBefore(b, items[i]);
      breaks.push(b);
    }
  }

  // ---- the scrub: where the item is inside the viewport window, read from the inner scroller when there is one
  const scroller = window.jevChapters?.scroller || null;
  let raf = 0;
  const cur = items.map(() => 0), curR = items.map(() => 0);
  const scrollY = () => (scroller ? scroller.scrollTop : window.scrollY);
  const frame = (now) => {
    raf = requestAnimationFrame(frame);
    const y = scrollY();
    const vh = window.innerHeight;
    const absorb = clamp(k["drift-jitter-absorb"], 0, 2);
    const smoothing = 1 - Math.exp(-clamp(1 / Math.max(0.02, absorb / 8), 0.2, 30) * 0.016);
    items.forEach((el, i) => {
      if (el.dataset.galleryHidden === "true") return;
      if (!el._top) { el._top = el.getBoundingClientRect().top + y; }     // its offset inside the box
      const r = el._top - y;                                             // its distance from the box top
      let p = clamp((vh - r + el.offsetHeight) / (vh + el.offsetHeight), 0, 1);
      const inRange = (p - k["scrub-range"][0]) / Math.max(0.001, k["scrub-range"][1] - k["scrub-range"][0]);
      const t = clamp(inRange, 0, 1);
      const want = sign[i] * (1 - 2 * t) * drift[i];
      cur[i] += (want - cur[i]) * smoothing;
      const rv = k["reveal"] === "clip-wipe-staggered"
        ? clamp((p - 0.02 - (i % 7) * 0.035) / 0.34, 0, 1)
        : k["reveal"] === "fade" ? clamp(p / 0.3, 0, 1) : 1;
      curR[i] += (rv - curR[i]) * smoothing;
      const e = 1 - Math.pow(1 - curR[i], 2);
      const dy = k["vertical-parallax"] * (t - 0.5);
      el.style.transform = `translateX(${(rest[i] + cur[i])}%, ${dy}px)`;
      el.style.clipPath = `inset(-1px ${(1 - e) * 100}% -1px ${k["clip-to-section"] ? 0 : -1}px)`;
      el.style.opacity = k["reveal"] === "fade" ? String(e) : String(clamp(p * 12, 0, 1));
    });
  };
  raf = requestAnimationFrame(frame);

  const api = {
    items,
    update(next) { Object.assign(k, next); },
    destroy() {
      cancelAnimationFrame(raf);
      items.forEach((el) => { el.style.transform = ""; el.style.clipPath = ""; delete el._top; });
      breaks.forEach((b) => b.remove());
    },
    state: "ready",
  };
  return api;
}
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
