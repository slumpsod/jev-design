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
  "chapter-count": 5,
  "scroller-inset-top": 72,             // px; 80px at the desktop breakpoint (set in the feature CSS)
  "chapter-fit": "one-viewport",        // | taller-than-viewport | per-chapter
  "handoff-duration": 0.9,
  "handoff-easing": "power3.out",
  "panel-enter": "slide-up",            // | fade-only | wipe-in | scale-up
  "hero-wipe": "inset-open",            // | inset-close | none
  "hero-wipe-edge": 60,                 // percent the inset edge travels before the last hard uncover
  "wheel-sensitivity": 1,
  "chevron-affordance": true,
  "chevron-hit-area": 56,
  "chevron-position": "bottom-centre",
  "busy-lock": true,
  "reverse-on-up": true,
  "step-keys": ["ArrowDown/PageDown next", "ArrowUp/PageUp previous", "Enter on the focused chevron"],
  "deep-link": true,
  "announce-chapter": true,
  "hide-until-ready": true,
  "preload-next": true,
  "overscroll-contain": true,
  "scrollbar-visible": false,
  "touch-step": "both",
  "park-other-scenes": true,
  "reduced-motion": "instant-swap",
  "phone-chapter-fit": "allow-overflow",
  lenis: null,                          // the page's one Lenis instance, or null to use the fallback emitter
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
  if (k["chevron-affordance"]) {
    chevron = document.createElement("button");
    chevron.className = "inner-scroller-chapters-chevron";
    chevron.type = "button";
    chevron.setAttribute("aria-label", "next chapter");
    chevron.innerHTML = `<svg viewBox="0 0 24 16" aria-hidden="true"><path d="M3 5l9 6 9-6M3 11l9 6 9-6" `
      + `fill="none" stroke="currentColor" stroke-width="1.3"/></svg>`;
    host.appendChild(chevron);
    chevron.style.setProperty("--hit", k["chevron-hit-area"] + "px");
    chevron.style.touchAction = "pan-y";
  }

  const stepH = () => Math.max(1, box.clientHeight);
  const maxPos = () => Math.max(0, (chapters.length - 1) * stepH());

  // ---- the wheel/touch feed. The document never scrolls, so the inner box is the scroller: we let the
  //      browser move it (native wheel and touch on an overflow-y box) and only *measure* the deltas, in the
  //      shape the lenis wheel/touch emitter uses (MIT) - LINE_HEIGHT delta multipliers plus touch bookkeeping -
  //      so other features can read the velocity and this feature can decide when a chapter boundary is crossed.
  let lenis = k.lenis || window.lenis || null, vs = null;
  {
    const LINE_HEIGHT = 100 / 6;
    const feed = { velocity: 0, lastY: box.scrollTop, t: performance.now(), touch: null };
    window.jevScroll = feed;
    const onWheel = (e) => {
      const mult = e.deltaMode === 1 ? LINE_HEIGHT : e.deltaMode === 2 ? stepH() : 1;
      const now = performance.now();
      const dt = Math.max(1, now - feed.t) / 1000;
      feed.velocity = (e.deltaY * mult) / dt * 0.5 + feed.velocity * 0.5;
      feed.t = now;
    };
    const onTouchStart = (e) => { feed.touch = { y: e.touches[0].clientY }; };
    const onTouchMove = (e) => {
      if (!feed.touch) return;
      const y = e.touches[0].clientY;
      feed.velocity = (feed.touch.y - y) * Math.max(1, k["wheel-sensitivity"]);
      feed.touch.y = y;
    };
    const onTouchEnd = () => { feed.touch = null; };
    box.addEventListener("wheel", onWheel, { passive: true });
    box.addEventListener("touchstart", onTouchStart, { passive: true });
    box.addEventListener("touchmove", onTouchMove, { passive: true });
    box.addEventListener("touchend", onTouchEnd);
    vs = { destroy() {
      box.removeEventListener("wheel", onWheel); box.removeEventListener("touchstart", onTouchStart);
      box.removeEventListener("touchmove", onTouchMove); box.removeEventListener("touchend", onTouchEnd);
    } };
  }

  // ---- handoff: one timeline, one ratio
  const state = { index: 0, from: 0, to: 0, progress: 0, dir: 1, busy: false, tl: null, ready: false };
  // The hero layer carries the first chapter. progress 0 = the hero whole and the page in its
  // dark resting colours; progress 1 = the hero eaten away by the inset and the next chapter landed.
  // The same number drives the cloud morph and the colour sync, so a scroll back unmakes the
  // move along the identical path.
  const heroClip = (p) => {
    if (!hero) return;
    if (k["hero-wipe"] === "none") { hero.style.clipPath = "none"; hero.style.visibility = "visible"; return; }
    const e = clamp(p, 0, 1);
    const edge = clamp(k["hero-wipe-edge"], 0, 100) / 100;
    // the wipe covers `edge` of its distance on the first 70% of the progress and closes the
    // remaining distance in the last 30%, so the reveal leads and the incoming panel lands with it
    const x = 100 * (edge * (e / 0.7) + (1 - edge) * clamp((e - 0.7) / 0.3, 0, 1));
    const W = Math.min(100, Math.max(0, x));
    hero.style.clipPath = k["hero-wipe"] === "wipe-from-left" ? `inset(0 0 0 ${W}%)`
      : k["hero-wipe"] === "wipe-from-bottom" ? `inset(0 0 ${W}% 0)`
      : k["hero-wipe"] === "iris" ? `inset(${W / 2}% ${W / 2}% 0 ${W / 2}%)`
      : `inset(0 0 0 ${W}%)`;
    hero.style.visibility = e >= 0.999 ? "hidden" : "visible";
  };
  const stageOf = (i) => chapters[i]?.querySelector("[data-stage]") || chapters[i];
  if (hero) { hero.style.clipPath = "inset(0 0 0 0%)"; hero.style.visibility = "visible"; }

  // One timeline per step, always written forwards; a step back plays the SAME timeline backwards
  // (a reversed tween, as the studied page does it), so progress runs 1 -> 0 and the morph, the
  // colour and the wipe all retrace themselves.
  const buildTimeline = (to, dir) => {
    const tl = gsap.timeline({ paused: true });
    const inn = stageOf(to);
    const dur = Math.max(0.15, k["handoff-duration"]);
    const instant = k["reduced-motion"] === "instant-swap" || reducedMotion;
    if (instant) {                                   // chapters still change, they simply do not travel
      gsap.set(inn, { yPercent: 0, autoAlpha: 1, scale: 1 });
      tl.to({}, { duration: 0.12 });
    } else {
      gsap.set(inn, { yPercent: k["panel-enter"] === "fade-only" ? 0 : 100,
        autoAlpha: k["panel-enter"] === "fade-only" ? 0 : 1 });
      if (k["panel-enter"] === "slide-up")
        tl.fromTo(inn, { yPercent: 100 }, { yPercent: 0, duration: dur, ease: k["handoff-easing"] }, 0);
      else if (k["panel-enter"] === "fade-only")
        tl.fromTo(inn, { autoAlpha: 0 }, { autoAlpha: 1, duration: dur * 0.7, ease: k["handoff-easing"] }, 0);
      else if (k["panel-enter"] === "scale-up")
        tl.fromTo(inn, { yPercent: 0, scale: 1.06 }, { yPercent: 0, scale: 1, duration: dur, ease: k["handoff-easing"] }, 0);
      else
        tl.fromTo(inn, { clipPath: "inset(0 100% 0 0)" },
          { clipPath: "inset(0 0% 0 0)", duration: dur, ease: k["handoff-easing"] }, 0);
      tl.to({}, { duration: dur }, 0);               // the ratio track: morph, colour and hero wipe read it
      if (dir < 0) { tl.progress(1); tl.timeScale(-1); }
    }
    tl.eventCallback("onUpdate", () => {
      state.progress = tl.progress();
      heroClip(tl.progress());
    });
    return tl;
  };

  const goTo = (to, instant = false) => {
    to = clamp(to, 0, chapters.length - 1);
    if (to === state.index && state.ready) return;
    const y = to * stepH();
    if (instant) {
      box.scrollTop = y; if (lenis) { lenis.scrollTo(y, { immediate: true }); }
      return;
    }
    if (k["busy-lock"] && state.busy) return;
    state.from = state.index; state.to = to; state.dir = Math.sign(to - state.index) || 1;
    state.busy = true;
    if (state.tl) state.tl.kill();
    state.tl = buildTimeline(to, state.dir);
    const move = () => {
      if (lenis && typeof lenis.scrollTo === "function") {
        lenis.scrollTo(y, { duration: Math.max(0.2, k["handoff-duration"]) * 1.05,
          easing: (t) => 1 - Math.pow(1 - t, 3) });
      } else {                                   // no Lenis: one eased write of the box position
        const from = box.scrollTop, span = y - from, d = Math.max(0.2, k["handoff-duration"]) * 1000;
        const t0 = performance.now();
        const walk = (now) => {
          const p = clamp((now - t0) / d, 0, 1), e = 1 - Math.pow(1 - p, 3);
          box.scrollTop = from + span * e;
          if (p < 1) requestAnimationFrame(walk);
        };
        requestAnimationFrame(walk);
      }
    };
    move();
    state.tl.eventCallback("onComplete", () => {
      state.busy = false; state.index = to; state.progress = state.dir < 0 ? 0 : 1;
      heroClip(state.progress);
      publish();
    });
    state.tl.play();
  };

  const publish = () => {
    const j = window.jevChapters = Object.assign(window.jevChapters || {}, {
      count: chapters.length, index: state.index, from: state.from, to: state.to,
      progress: state.progress, direction: state.dir, scroller: box, hero: hero, goTo,
    });
    document.body.dataset.chapter = String(state.index);
    chapters[state.index]?.setAttribute("aria-hidden", "false");
    if (k["announce-chapter"]) {
      const name = chapters[state.index]?.dataset.chapterName || chapters[state.index]?.getAttribute("aria-label")
        || `chapter ${state.index + 1}`;
      if (state.live) state.live.textContent = name;
    }
    if (k["park-other-scenes"]) {
      const cloud = window.jevCloud?.api;
      if (cloud) (state.index > 0 ? cloud.park() : cloud.resume());
      document.dispatchEvent(new CustomEvent("jev:chapter", { detail: { index: state.index, name: chapters[state.index]?.dataset.chapterName || "" } }));
    }
    if (k["preload-next"]) {
      const nx = chapters[state.index + 1];
      nx?.querySelectorAll?.("img,video").forEach((m) => {
        if (m.tagName === "IMG" && !m.complete) m.decoding = "async", m.loading = "lazy";
        if (m.tagName === "VIDEO" && m.preload !== "auto") m.preload = "auto", m.load?.();
      });
    }
  };

  let live = null;
  if (k["announce-chapter"]) {
    live = document.createElement("div");
    live.className = "inner-scroller-chapters-live";
    live.setAttribute("aria-live", "polite");
    host.appendChild(live);
    state.live = live;
  }

  // ---- step keys and the chevron
  const keyMap = { ArrowDown: 1, PageDown: 1, ArrowUp: -1, PageUp: -1, Enter: 1 };
  const onKey = (e) => {
    if (!k["step-keys"].length) return;
    const step = keyMap[e.key];
    if (!step) return;
    if (e.target?.classList?.contains("inner-scroller-chapters-chevron") && e.key !== "Enter") return;
    goTo(state.index + step);
    e.preventDefault();
  };
  window.addEventListener("keydown", onKey);
  const onChevron = () => { if (chevron) goTo(state.index + 1); };
  chevron?.addEventListener("click", onChevron);

  // ---- deep link: a hash per chapter so a shared URL can open a page already at chapter 3
  if (k["deep-link"]) {
    const m = location.hash.match(/^#chapter-?(\d+)$/);
    if (m) goTo(Math.round(+m[1]) - 1, true);
  }

  // ---- the boundary watch: the box reports where it is, the feature decides when a chapter changes
  let raf = 0, prevY = 0, prevT = performance.now();
  const watch = (now) => {
    raf = requestAnimationFrame(watch);
    const y = box.scrollTop;
    const i = Math.round(y / stepH());
    if (i !== state.index && (!k["busy-lock"] || !state.busy)) {
      if (state.tl) state.tl.kill();
      state.tl = buildTimeline(i, Math.sign(y - prevY) || 1);
      state.from = state.index; state.to = i; state.dir = Math.sign(y - prevY) || 1;
      state.index = i;
      state.tl.eventCallback("onComplete", () => {
        state.progress = state.dir < 0 ? 0 : 1; heroClip(state.progress); publish();
      });
      state.tl.play();
    } else if (state.tl && state.tl.isActive()) {           // a finished timeline must not keep
      state.progress = state.tl.progress();                 // rewriting the page ratio every frame
      heroClip(state.tl.progress());
    }
    prevY = y; prevT = now;
    if (!state.ready && y > 0) {                       // hide-until-ready: reveal with the first handoff
      state.ready = true;
      box.style.visibility = "visible";
    }
  };
  if (k["hide-until-ready"]) box.style.visibility = "hidden";
  else box.style.visibility = "visible";
  // The intro reveals chapter 0's panel only. The hero wipe belongs to the FIRST handoff the
  // reader makes, not to the intro: progress stays 0, so the hero layer (the point-cloud hero)
  // is whole and the page is in its dark resting colours while the loader hands over.
  requestAnimationFrame(() => {
    state.progress = 0; heroClip(0);
    if (k["hide-until-ready"] && !reducedMotion) {
      const tl = gsap.timeline({ paused: true });
      tl.fromTo(stageOf(0), { autoAlpha: 0 },
        { autoAlpha: 1, duration: Math.max(0.2, k["handoff-duration"] * 0.55), ease: k["handoff-easing"] }, 0);
      tl.to({}, { duration: Math.max(0.2, k["handoff-duration"] * 0.55) }, 0);
      tl.eventCallback("onComplete", () => {
        state.ready = true; box.style.visibility = "visible"; state.progress = 0; heroClip(0); publish();
      });
      tl.play();
    } else { state.ready = true; box.style.visibility = "visible"; heroClip(0); publish(); }
  });
  raf = requestAnimationFrame(watch);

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
      if (chevron) chevron.style.setProperty("--hit", k["chevron-hit-area"] + "px");
      if (k["chevron-affordance"] && !chevron) { /* rebuilt on remount */ }
    },
    destroy() {
      cancelAnimationFrame(raf);
      window.removeEventListener("keydown", onKey);
      chevron?.remove(); live?.remove();
      vs?.destroy?.();
      state.tl?.kill();
      chapters.forEach((c) => host.appendChild(c));
      box.remove();
      window.jevChapters = null;
    },
  };
  window.jevChapters = { count: chapters.length, index: state.index, progress: 0, scroller: box, hero, goTo };
  return api;
}

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
