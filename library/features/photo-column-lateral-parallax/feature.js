// library/features/photo-column-lateral-parallax/feature.js
// A centred printed column of photographs, each parked off the axis and drifting sideways with the scrollbar, the
// whole section pulled up into the chapter above so the first frames rise out of it. One transform per item and one
// clip-path per picture, written per frame from measured layout offsets (never from a moving rect).
// Our own build of the technique described in library/sources/sites/newmix.yaml (study only). No library.
// Reads window.jevChapters.scroller (the inner box) when the page pages in chapters, the window otherwise.
import { reducedMotion } from "../../demo-kit/kit.js";

export const defaults = {
  "item-count": 27,                     // how many of the items are shown
  "column-width": 880,                  // px, the printed track
  "item-width": 65,                     // percent of the track
  "frame-aspect": "16/9",
  "aspect-vary": false,                 // cycle 16/9, 3/2, 4/5 instead of one frame
  "resting-offset-min": -15,            // percent of the item's width, off the column axis
  "resting-offset-max": 18,
  "offset-pattern": "authored-per-item",// data-offset-x where the page gives one, else spread | alternate-sides | random-seeded | wave
  "max-drift": 20,                      // percent of the item's width it travels as it passes (data-max-x overrides)
  "drift-direction": "alternate",       // | all-same | converge-to-axis | diverge-from-axis | none
  "vertical-parallax": 0,               // px the item lags behind the scroll across its passage
  "overlap-previous-section": 55,       // vh the section is pulled up into the one above
  gap: 56,
  "scrub-range": [0, 1],                // where inside the item's passage the drift is read from
  "scrub-easing": "none",               // | power1.out | power2.inOut
  "drift-jitter-absorb": 0.35,          // seconds the applied value takes to settle on the target (0 = 1-to-1)
  "group-breaks": "empty-beat",         // | rule | none
  "group-size": 7,
  "clip-to-section": true,              // the drifting frames never widen the page
  reveal: "clip-wipe-staggered",        // | fade-up | none
  "phone-count": 14,
  "reduced-motion-drift": "static-offsets", // | half-drift | none (centred)
  "will-change-all": true,
};
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const EASE = { none: t => t, "power1.out": t => 1 - (1 - t) * (1 - t), "power2.inOut": t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2 };

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const section = root && root.nodeType === 1 ? root : document.body;
  const all = [...section.querySelectorAll("[data-gallery-item], .gallery-item")];
  if (!all.length) return { items: [], state: "no-items", update() {}, destroy() {} };
  const track = section.matches(".photo-column-lateral-parallax-track") ? section : section.querySelector(".photo-column-lateral-parallax-track") || section;
  const clipHost = track.parentElement && track.parentElement !== document.body ? track.parentElement : track;
  const scroller = window.jevChapters?.scroller || null;
  let items = [], breaks = [], raf = 0, last = performance.now(), dead = false;

  function rest(el, i, n, rnd) {
    if (el.dataset.offsetX !== undefined) return parseFloat(el.dataset.offsetX);
    const a = k["resting-offset-min"], b = k["resting-offset-max"];
    switch (k["offset-pattern"]) {
      case "alternate-sides": case "alternate": return i % 2 ? b : a;
      case "wave": return (a + b) / 2 + (b - a) / 2 * Math.sin(i * 0.9);
      case "random-seeded": return a + (b - a) * rnd();
      default: return a + (b - a) * ((i * 0.618034 + 0.12) % 1);       // golden-ratio spread: no two neighbours alike, no clumps
    }
  }
  function build() {
    breaks.forEach(b => b.remove()); breaks = [];
    const phone = innerWidth < 700, n = Math.min(all.length, k["item-count"], phone ? k["phone-count"] : 1e9);
    const set = (p, v) => track.style.setProperty(p, v);
    set("--column-width", k["column-width"] + "px"); set("--item-width", k["item-width"] + "%"); set("--gap", k.gap + "px");
    set("--frame-aspect", String(k["frame-aspect"]).replace("/", " / ")); set("--overlap", `-${clamp(k["overlap-previous-section"], 0, 90)}vh`);
    if (k["clip-to-section"]) clipHost.style.overflowX = "clip"; else clipHost.style.overflowX = "";
    let s = 7; const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
    items = [];
    all.forEach((el, i) => {
      if (i >= n) { el.dataset.galleryHidden = "true"; return; }
      delete el.dataset.galleryHidden;
      const off = rest(el, i, n, rnd), mx = el.dataset.maxX !== undefined ? parseFloat(el.dataset.maxX) : k["max-drift"], side = off >= 0 ? 1 : -1;
      const dir = { alternate: i % 2 ? -1 : 1, "all-same": 1, "converge-to-axis": side, "diverge-from-axis": -side, none: 0 }[k["drift-direction"]] ?? 0;
      el.style.aspectRatio = k["aspect-vary"] ? ["16/9", "3/2", "4/5"][i % 3] : "";
      el.style.willChange = k["will-change-all"] ? "transform" : "";
      items.push({ el, pic: el.querySelector("img, video, canvas, [data-gallery-picture]") || el, off, drift: Math.abs(mx) * (phone ? .5 : 1), dir, x: null, r: null, top: 0, h: 1, i });
    });
    if (k["group-breaks"] === "rule" || k["group-breaks"] === "empty-beat") {
      for (let i = k["group-size"]; i < items.length - 1; i += k["group-size"]) {
        const b = document.createElement("div"); b.className = "photo-column-lateral-parallax-" + (k["group-breaks"] === "rule" ? "rule" : "beat");
        b.setAttribute("aria-hidden", "true"); items[i].el.before(b); breaks.push(b);
      }
    }
    measure();
  }
  // layout offsets, read with the transforms ignored (offsetTop chain), so a drifting frame never measures itself
  function measure() {
    const y0 = scroller ? scroller.getBoundingClientRect().top - scroller.scrollTop : -scrollY;
    const tr = track.getBoundingClientRect().top - y0;
    for (const it of items) {
      let t = 0, e = it.el; while (e && e !== track && track.contains(e)) { t += e.offsetTop; e = e.offsetParent; }
      it.top = e === track ? tr + t : it.el.getBoundingClientRect().top - y0;
      if (e !== track && e) it.top = tr + t - (track.offsetTop || 0);                // track is not positioned: offsets ran past it
      it.h = it.el.offsetHeight || 1;
    }
  }
  const still = reducedMotion;
  function frame(now) {
    if (dead) return;
    raf = requestAnimationFrame(frame);
    const dt = Math.min(.1, (now - last) / 1000); last = now;
    const y = scroller ? scroller.scrollTop : scrollY, vh = scroller ? scroller.clientHeight : innerHeight;
    const ease = EASE[k["scrub-easing"]] || EASE.none, [a, b] = k["scrub-range"];
    const tau = Math.max(0, k["drift-jitter-absorb"]) / 3, s = tau ? 1 - Math.exp(-dt / tau) : 1;
    for (const it of items) {
      const p = clamp((y + vh - it.top) / (vh + it.h), 0, 1);                        // 0 entering at the foot, 1 gone at the head
      if ((p === 0 || p === 1) && it.x !== null && it.p === p) continue;
      it.p = p;
      const t = ease(clamp((p - a) / Math.max(.001, b - a), 0, 1));
      const amt = !still ? 1 : k["reduced-motion-drift"] === "half-drift" ? .5 : 0;
      const want = it.dir * (1 - 2 * t) * it.drift * amt;
      const rw = still || k.reveal === "none" ? 1 : clamp((p - .03 - (it.i % 3) * .025) / .26, 0, 1);
      it.x = it.x === null ? want : it.x + (want - it.x) * s;
      it.r = it.r === null ? rw : it.r + (rw - it.r) * s;
      const e = 1 - Math.pow(1 - it.r, 3), base = still && k["reduced-motion-drift"] === "none" ? 0 : it.off;
      const dy = still ? 0 : k["vertical-parallax"] * (.5 - t) + (k.reveal === "fade-up" ? (1 - e) * 60 : 0);
      it.el.style.transform = `translate3d(${(base + it.x).toFixed(3)}%, ${dy.toFixed(1)}px, 0)`;
      it.el.style.opacity = k.reveal === "fade-up" ? e.toFixed(3) : "";
      const wipe = k.reveal === "clip-wipe-staggered" && e < .999;
      it.pic.style.clipPath = wipe ? (it.i % 2 ? `inset(0 0 0 ${((1 - e) * 100).toFixed(2)}%)` : `inset(0 ${((1 - e) * 100).toFixed(2)}% 0 0)`) : "";
    }
  }
  build();
  const ro = new ResizeObserver(() => measure()); ro.observe(track); ro.observe(document.body);
  let rz = 0; const onResize = () => { clearTimeout(rz); rz = setTimeout(build, 120); };
  addEventListener("resize", onResize);
  raf = requestAnimationFrame(frame);

  return {
    state: "ready", get items() { return items.map(i => i.el); }, measure,
    update(next) { Object.assign(k, next); build(); },
    destroy() {
      dead = true; cancelAnimationFrame(raf); ro.disconnect(); removeEventListener("resize", onResize); clearTimeout(rz);
      all.forEach(el => { el.style.transform = el.style.opacity = el.style.willChange = el.style.aspectRatio = ""; delete el.dataset.galleryHidden; });
      items.forEach(it => { it.pic.style.clipPath = ""; }); breaks.forEach(b => b.remove()); clipHost.style.overflowX = "";
    },
  };
}
