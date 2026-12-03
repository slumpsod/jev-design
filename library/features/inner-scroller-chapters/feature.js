// library/features/inner-scroller-chapters/feature.js
//
// The page is one screen tall and never scrolls: the content lives in its own scrollbox under the pinned
// bar, and it moves in staged chapters. A sticky full-screen hero is uncovered by a travelling clip-path
// inset while the incoming panel rises from yPercent 100 to 0 on ONE timeline whose ratio is handed to
// the cloud morph and the colour sync, so a scroll back plays the same move in reverse.
//
// Adapted from lenis packages/core/src/virtual-scroll.ts + lenis.ts (MIT, (c) Barba Inc / the lenis authors) -
//   the wheel/touch delta emitter with LINE_HEIGHT delta multipliers and the touch-delta bookkeeping, used
//   here as the fallback path when the page hands no Lenis instance in.
// Adapted from gsap (kit CDN) Timeline.fromTo with an onUpdate (standard GreenSock no-charge licence) -
//   the one timeline whose progress every other feature reads.
// Our own build of the technique described in library/sources/sites/newmix.yaml (study only - none of that
//   site's markup, copy, code or assets are used).
//
// Published contract (other features read this): window.jevChapters =
//   { count, index, from, to, progress (0..1 handoff ratio), direction, hero, scroller, goTo(i) }
import { CDN, reducedMotion, coarsePointer } from "../../demo-kit/kit.js";

export const defaults = {
  "scroller-inset-top": 72,             // px; 80px at the desktop breakpoint (set in the feature CSS)
  "chapter-fit": "per-chapter",         // per-chapter: a chapter taller than the screen scrolls inside before the
                                        //   next handoff (or mark one data-chapter-fit="tall") | one-viewport
  "handoff-duration": 0.9,
  "handoff-easing": "power3.out",
  "panel-enter": "slide-up",            // | fade-only | wipe-in | scale-up
  "hero-wipe": "wipe-from-left",        // | wipe-from-bottom | iris | none
  "hero-wipe-edge": 60,                 // percent the inset edge travels before the last hard uncover
  "wheel-sensitivity": 1,
  "chevron-affordance": true,
  "chevron-hit-area": 56,
  "chevron-position": "bottom-centre",  // | bottom-left | bottom-right
  "busy-lock": true,
  "reverse-on-up": true,
  "step-keys": ["ArrowDown/PageDown next", "ArrowUp/PageUp previous", "Enter on the focused chevron"],
  "deep-link": true,
  "announce-chapter": true,
  "hide-until-ready": true,
  "preload-next": true,
  "overscroll-contain": true,
  "scrollbar-visible": false,
  "park-other-scenes": true,
  "reduced-motion": "instant-swap",
  "phone-chapter-fit": "allow-overflow",
  lenis: null,                          // kept for older pages; the box is driven by this feature now
  "staging": "stepped",                 // stepped: one wheel gesture = one chapter, tall chapters glide inside |
                                        //   native: the browser scrolls the box and the handoff follows (phones always)
  "step-threshold": 40,                 // px of wheel delta in one gesture before a step
  "glide": 9,                           // how quickly a tall chapter's scroll catches up with the wheel (1/s)
  "opaque-panels": true,                // each chapter after the first paints its own ground, so none shows through
};

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const host = root && root.nodeType === 1 ? root : document.body;
  const gsapMod = await import(CDN.gsap);
  const gsap = gsapMod.gsap || gsapMod.default;

  // ---- the two layers: a fixed scrollbox under the bar, and the pinned hero above it
  const chapters = [...host.querySelectorAll("[data-chapter]")];
  if (!chapters.length) { window.jevChapters = null; return { update: () => {}, destroy: () => {} }; }
  let box = host.querySelector("[data-chapters-scroller]");
  if (!box) {
    box = document.createElement("div");
    box.className = "inner-scroller-chapters-box";
    host.appendChild(box);
    chapters.forEach((c) => box.appendChild(c));
  }
  chapters.forEach((c, i) => {
    c.classList.add("inner-scroller-chapters-chapter");
    c.dataset.chapterIndex = String(i);
    let inner = c.querySelector("[data-chapter-stage]");
    if (!inner) {                                   // the panel the handoff moves, never the pinned frame
      inner = document.createElement("div");
      inner.className = "inner-scroller-chapters-stage";
      while (c.firstChild) inner.appendChild(c.firstChild);
      c.appendChild(inner);
    }
    inner.dataset.stage = "";
  });
  const hero = host.querySelector("[data-chapter-hero]");
  box.classList.add("inner-scroller-chapters-box");
  box.style.setProperty("--inset-top", k["scroller-inset-top"] + "px");
  box.tabIndex = -1;
  if (k["overscroll-contain"]) box.style.overscrollBehaviorY = "contain";
  if (!k["scrollbar-visible"]) box.style.scrollbarWidth = "none";

  // ---- the step control at the bottom edge: furniture and control at once
  let chevron = null;
  function makeChevron() {
    if (!k["chevron-affordance"]) { chevron?.remove(); chevron = null; return; }
    if (chevron) { chevron.dataset.at = k["chevron-position"]; chevron.style.setProperty("--hit", k["chevron-hit-area"] + "px"); return; }
    chevron = document.createElement("button");
    chevron.className = "inner-scroller-chapters-chevron";
    chevron.type = "button";
    chevron.setAttribute("aria-label", "next chapter");
    chevron.innerHTML = `<svg viewBox="0 0 24 16" aria-hidden="true"><path d="M3 5l9 6 9-6M3 11l9 6 9-6" `
      + `fill="none" stroke="currentColor" stroke-width="1.3"/></svg>`;
    host.appendChild(chevron);
    chevron.style.setProperty("--hit", k["chevron-hit-area"] + "px");
    chevron.dataset.at = k["chevron-position"];
    chevron.addEventListener("click", () => goTo(state.index + 1));
  }
  makeChevron();

  // ---- geometry. A chapter is a screen (sticky, one viewport) or tall (its own content height, scrolled through
  //      inside the box before the next handoff). Chapters keep their flow space, so tops add up.
  const vh = () => Math.max(1, box.clientHeight);
  const isTall = (c) => c.dataset.chapterFit === "tall"
    || (k["chapter-fit"] !== "one-viewport" && c.querySelector("[data-stage]").scrollHeight > vh() + 24)
    || (coarsePointer && k["phone-chapter-fit"] === "allow-overflow" && c.querySelector("[data-stage]").scrollHeight > vh() + 24);
  let tops = [];
  const layout = () => {
    box.style.setProperty("--box-h", box.clientHeight + "px");      // a screen is exactly the box, whatever the bar
    chapters.forEach((c) => c.classList.toggle("is-tall", isTall(c)));
    tops = []; let y = 0;
    chapters.forEach((c) => { tops.push(y); y += c.offsetHeight; });
  };
  const range = (i) => {                    // a few px of rounding never make a screen scroll inside itself
    const over = (chapters[i]?.offsetHeight || 0) - vh();
    return [tops[i] ?? 0, (tops[i] ?? 0) + (over > 24 ? over : 0)];
  };
  const indexAt = (y) => { let i = 0; for (let j = 0; j < tops.length; j++) if (tops[j] <= y + 1) i = j; return i; };
  if (k["opaque-panels"]) box.dataset.opaque = "";
  layout();

  // ---- velocity for other features (the lenis wheel/touch emitter shape, MIT: LINE_HEIGHT multipliers + touch
  //      bookkeeping). Stepped mode also owns the wheel: one gesture is one chapter, tall chapters scroll inside.
  const LINE_HEIGHT = 100 / 6;
  const feed = { velocity: 0, t: performance.now(), touch: null };
  window.jevScroll = feed;
  const stepped = k.staging === "stepped" && !coarsePointer;
  let target = 0, cur = 0, tween = null, acc = 0, accT = 0;
  const state = { index: 0, from: 0, to: 0, progress: 1, dir: 1, busy: false, tl: null, ready: false };

  const onWheel = (e) => {
    const mult = e.deltaMode === 1 ? LINE_HEIGHT : e.deltaMode === 2 ? vh() : 1;
    const d = e.deltaY * mult * k["wheel-sensitivity"];
    const now = performance.now();
    feed.velocity = d / (Math.max(1, now - feed.t) / 1000) * 0.5 + feed.velocity * 0.5; feed.t = now;
    if (!stepped) return;
    e.preventDefault();
    if (state.busy) return;
    const i = indexAt(target), [a, b] = range(i);
    if (b > a) {                                       // a tall chapter: travel inside it until an end is reached
      const nt = target + d;
      if ((d > 0 && target < b - 0.5) || (d < 0 && target > a + 0.5)) { target = clamp(nt, a, b); acc = 0; return; }
    }
    if (now - accT > 220) acc = 0;                     // a pause starts a new gesture
    accT = now; acc += d;
    if (Math.abs(acc) >= k["step-threshold"]) { const s = Math.sign(acc); acc = 0; if (s > 0 || k["reverse-on-up"]) goTo(i + s); }
  };
  const onTouchStart = (e) => { feed.touch = { y: e.touches[0].clientY }; };
  const onTouchMove = (e) => {
    if (!feed.touch) return;
    const y = e.touches[0].clientY;
    feed.velocity = (feed.touch.y - y) * Math.max(1, k["wheel-sensitivity"]); feed.touch.y = y;
  };
  const onTouchEnd = () => { feed.touch = null; };
  // stepped: the whole window drives the chapters (the bar and the hero sit outside the box); native: the box only
  const wheelHost = stepped ? window : box;
  wheelHost.addEventListener("wheel", onWheel, { passive: !stepped });
  box.addEventListener("touchstart", onTouchStart, { passive: true });
  box.addEventListener("touchmove", onTouchMove, { passive: true });
  box.addEventListener("touchend", onTouchEnd);
  if (stepped) box.style.overflowY = "hidden";         // the box is driven, not dragged: no native fling past a chapter

  // ---- the hero wipe. `amount` is how far the page has left the hero (0 = whole, 1 = gone).
  const heroClip = (amount) => {
    if (!hero) return;
    if (k["hero-wipe"] === "none") { hero.style.clipPath = "none"; hero.style.visibility = "visible"; return; }
    const e = clamp(amount, 0, 1), edge = clamp(k["hero-wipe-edge"], 0, 100) / 100;
    // the edge covers `edge` of its travel in the first 70% and the rest in the last 30%: the reveal leads
    const W = clamp(100 * (edge * Math.min(1, e / 0.7) + (1 - edge) * clamp((e - 0.7) / 0.3, 0, 1)), 0, 100);
    hero.style.clipPath = k["hero-wipe"] === "wipe-from-bottom" ? `inset(0 0 ${W}% 0)`
      : k["hero-wipe"] === "iris" ? `inset(${W / 2}% ${W / 2}% ${W / 2}% ${W / 2}%)`
      : `inset(0 0 0 ${W}%)`;
    hero.style.visibility = e >= 0.999 ? "hidden" : "visible";
  };
  const heroAmount = () => state.to === 0 && state.from !== 0 ? 1 - state.progress
    : state.from === 0 && state.to !== 0 ? state.progress : (state.index > 0 ? 1 : 0);
  const stageOf = (i) => chapters[i]?.querySelector("[data-stage]") || chapters[i];

  // ---- the handoff timeline: always played forwards, so `progress` reads "how far from -> to has gone".
  //      The panel itself travels with the box (it is sticky, opaque, and rises over the last one); the timeline
  //      lifts the incoming chapter's content in and carries the ratio the morph, the colour and the wipe read.
  const buildTimeline = (to) => {
    const tl = gsap.timeline({ paused: true });
    const inn = stageOf(to), dur = Math.max(0.15, k["handoff-duration"]);
    const instant = k["reduced-motion"] === "instant-swap" && reducedMotion;
    if (!instant && state.dir > 0) {
      const from = k["panel-enter"] === "fade-only" ? { autoAlpha: 0 }
        : k["panel-enter"] === "scale-up" ? { autoAlpha: 0, scale: 1.04 }
        : k["panel-enter"] === "wipe-in" ? { clipPath: "inset(0 100% 0 0)" }
        : { autoAlpha: 0, y: Math.min(80, vh() * 0.08) };
      const toV = k["panel-enter"] === "wipe-in" ? { clipPath: "inset(0 0% 0 0)" } : { autoAlpha: 1, y: 0, scale: 1 };
      tl.fromTo(inn, from, { ...toV, duration: dur, ease: k["handoff-easing"], clearProps: "transform,clipPath" }, dur * 0.25);
    } else gsap.set(inn, { autoAlpha: 1, y: 0, scale: 1, clearProps: "transform,clipPath" });
    tl.to({}, { duration: instant ? 0.12 : dur }, 0);      // the ratio track
    tl.eventCallback("onUpdate", () => { state.progress = tl.progress(); heroClip(heroAmount()); publish(false); });
    return tl;
  };
  const startHandoff = (from, to) => {
    state.tl?.kill();
    state.from = from; state.to = to; state.dir = Math.sign(to - from) || 1; state.index = to; state.progress = 0;
    state.tl = buildTimeline(to);
    state.tl.eventCallback("onComplete", () => { state.progress = 1; heroClip(heroAmount()); publish(true); });
    state.tl.play();
  };

  // ---- moving the box. Stepped: an eased glide to the chapter's entry edge (its top going down, its bottom going
  //      up when it is tall), busy until it lands. Native (phones): the browser scrolls and the watch hands off.
  const goTo = (to, instant = false) => {
    layout();
    to = clamp(to, 0, chapters.length - 1);
    if (to === state.index && state.ready && !instant) return;
    const [a, b] = range(to), dest = to < state.index ? b : a;
    if (instant || !stepped) {
      if (instant) { target = cur = dest; box.scrollTop = dest; startHandoff(state.index, to); state.tl.progress(1); return; }
      const from = box.scrollTop, span = dest - from, d = Math.max(0.2, k["handoff-duration"]) * 1000, t0 = performance.now();
      const walk = (now) => { const p = clamp((now - t0) / d, 0, 1); box.scrollTop = from + span * (1 - Math.pow(1 - p, 3));
        if (p < 1) requestAnimationFrame(walk); };
      requestAnimationFrame(walk);
      return;
    }
    if (k["busy-lock"] && state.busy) return;
    state.busy = true;
    tween?.kill();
    const o = { y: cur }, dur = reducedMotion ? 0.01 : Math.max(0.2, k["handoff-duration"]) * 1.1;
    startHandoff(state.index, to);
    tween = gsap.to(o, { y: dest, duration: dur, ease: k["handoff-easing"],
      onUpdate: () => { cur = target = o.y; box.scrollTop = cur; },
      onComplete: () => { tween = null; target = cur = dest; state.busy = false; } });
  };

  const publish = (settled) => {
    window.jevChapters = Object.assign(window.jevChapters || {}, {
      count: chapters.length, index: state.index, from: state.from, to: state.to,
      progress: state.progress, direction: state.dir, scroller: box, hero, goTo,
    });
    if (!settled) return;
    document.body.dataset.chapter = String(state.index);
    chapters.forEach((c, i) => { if (stepped) c.inert = i !== state.index; });      // what is not on stage cannot be tabbed into
    if (k["announce-chapter"] && state.live) state.live.textContent = chapters[state.index]?.dataset.chapterName
      || chapters[state.index]?.getAttribute("aria-label") || `chapter ${state.index + 1}`;
    if (chevron) chevron.style.opacity = state.index >= chapters.length - 1 ? "0" : "";
    if (k["park-other-scenes"]) {
      const cloud = window.jevCloud?.api;
      if (cloud) (state.index > 0 ? cloud.park() : cloud.resume());
    }
    document.dispatchEvent(new CustomEvent("jev:chapter", { detail: { index: state.index, name: chapters[state.index]?.dataset.chapterName || "" } }));
    if (k["preload-next"]) chapters[state.index + 1]?.querySelectorAll?.("img[loading=lazy]").forEach((m) => { m.loading = "eager"; });
  };

  let live = null;
  if (k["announce-chapter"]) {
    live = document.createElement("div");
    live.className = "inner-scroller-chapters-live";
    live.setAttribute("aria-live", "polite");
    host.appendChild(live);
    state.live = live;
  }

  // ---- step keys and the chevron. In a tall chapter the arrow keys read it first, a screen at a time.
  const keyMap = { ArrowDown: 1, PageDown: 1, ArrowUp: -1, PageUp: -1, " ": 1 };
  const onKey = (e) => {
    if (!k["step-keys"].length || e.target?.closest?.("input,textarea,select,[contenteditable]")) return;
    const step = keyMap[e.key];
    if (!step) return;
    e.preventDefault();
    if (stepped && !state.busy) {
      const [a, b] = range(state.index);
      if (b > a && ((step > 0 && target < b - 0.5) || (step < 0 && target > a + 0.5))) {
        target = clamp(target + step * vh() * 0.8, a, b); return;
      }
    }
    goTo(state.index + step);
  };
  window.addEventListener("keydown", onKey);
  const onResize = () => { layout(); const [a, b] = range(state.index); target = cur = clamp(cur, a, b); box.scrollTop = cur; };
  addEventListener("resize", onResize);

  // ---- the frame loop: stepped mode eases the box toward its target (tall chapters glide); native mode watches
  //      where the reader has scrolled and starts the handoff when a chapter boundary is crossed
  let raf = 0, last = performance.now();
  const loop = (now) => {
    raf = requestAnimationFrame(loop);
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    if (stepped) {
      if (!tween && Math.abs(target - cur) > 0.3) {
        cur += (target - cur) * (1 - Math.exp(-dt * (reducedMotion ? 60 : k["glide"])));
        box.scrollTop = cur;
      }
    } else {
      const i = indexAt(box.scrollTop + vh() * 0.35);
      if (i !== state.index) startHandoff(state.index, i);
    }
  };

  // ---- deep link: a hash per chapter, so a shared URL can open the page already at chapter 3
  if (k["deep-link"]) {
    const m = location.hash.match(/^#chapter-?(\d+)$/);
    if (m) requestAnimationFrame(() => goTo(Math.round(+m[1]) - 1, true));
  }

  // ---- the intro reveals chapter 0's panel only; the hero wipe belongs to the reader's first handoff
  box.style.visibility = k["hide-until-ready"] ? "hidden" : "visible";
  requestAnimationFrame(() => {
    layout(); heroClip(0);
    const done = () => { state.ready = true; box.style.visibility = "visible"; publish(true); };
    if (k["hide-until-ready"] && !reducedMotion) {
      box.style.visibility = "visible";
      gsap.fromTo(stageOf(0), { autoAlpha: 0 }, { autoAlpha: 1, duration: Math.max(0.2, k["handoff-duration"] * 0.55),
        ease: k["handoff-easing"], onComplete: done });
    } else done();
  });
  raf = requestAnimationFrame(loop);

  const api = {
    state: "ready",
    chapters,
    scroller: box,
    hero,
    goTo,
    index: () => state.index,
    progress: () => state.progress,
    update(next) {
      Object.assign(k, next);
      box.style.setProperty("--inset-top", k["scroller-inset-top"] + "px");
      makeChevron(); box.style.overscrollBehaviorY = k["overscroll-contain"] ? "contain" : ""; box.style.scrollbarWidth = k["scrollbar-visible"] ? "" : "none"; box.toggleAttribute("data-opaque", !!k["opaque-panels"]); onResize(); heroClip(heroAmount());
    },
    destroy() {
      cancelAnimationFrame(raf);
      window.removeEventListener("keydown", onKey);
      chevron?.remove(); live?.remove();
      removeEventListener("resize", onResize); tween?.kill();
      wheelHost.removeEventListener("wheel", onWheel); box.removeEventListener("touchstart", onTouchStart);
      box.removeEventListener("touchmove", onTouchMove); box.removeEventListener("touchend", onTouchEnd);
      state.tl?.kill();
      chapters.forEach((c) => host.appendChild(c));
      box.remove();
      window.jevChapters = null;
    },
  };
  window.jevChapters = { count: chapters.length, index: 0, from: 0, to: 0, progress: 1, scroller: box, hero, goTo };
  return api;
}

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
