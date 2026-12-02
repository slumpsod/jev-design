// library/features/scroll-visibility-render-gate/feature.js
// Our own render-when-visible plumbing for long WebGL documents: one shared loop, one ScrollTrigger per scene
// flipping an isRendering flag, a pinned hero block, and a shared bounds object. GSAP + ScrollTrigger from the kit's
// pinned CDN (GreenSock standard no-charge licence). The idea is read in library/sources/sites/landonorris.yaml
// (study only); this code is ours.
import { CDN, reducedMotion, coarsePointer } from "../../demo-kit/kit.js";

export const defaults = {
  "pad-viewport": 0.5,                // vh of slack before a scene switches on as it enters
  "scene-ids": [],                    // optional explicit ids; otherwise read from [data-gl-scene]
  "shared-loop": true,                // one rAF drives every claimed scene
  "sticky-hero": "pinned-full-chapter",      // | pinned-first-screen | none
  "sticky-target": "[data-sticky-hero]",
  "poster-when-off": "last-frame",    // | flat-colour | none
  "pause-when-hidden": true,
  "resize-on-return": false,
  "frame-throttle": 60,               // target fps of the shared loop
  "bounds-object": "window.jevGL",    // where DOM block rects are published
  "debug-badge": false,
  "light-build-fallback": false,      // true = publish light=true so heavy scenes can skip WebGL
  "anchor-sync": true,
};

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const _g = await import(CDN.gsap); const gsap = _g.gsap || _g.default;   // the plugin expects the core registered first
  const _st = await import(CDN.gsapPlugin("ScrollTrigger"));
  const ScrollTrigger = _st.ScrollTrigger || _st.default; gsap.registerPlugin(ScrollTrigger);
  const host = document.documentElement;
  const jel = window.jevGL = Object.assign(window.jevGL || {}, {
    visible: {}, bounds: {}, scenes: [], light: !!k["light-build-fallback"], claimed: new Map(),
  });
  const scenes = [...(root?.querySelectorAll?.("[data-gl-scene]") || [])];
  const triggers = [];
  const badges = [];

  for (const el of scenes) {
    const id = el.dataset.glScene;
    jel.visible[id] = false; jel.scenes.push(id);
    const st = ScrollTrigger.create({
      trigger: el,
      start: `top bottom-=${k["pad-viewport"] * 100}%`,
      end: `bottom top+=${k["pad-viewport"] * 100}%`,
      onToggle: (self) => {
        jel.visible[id] = self.isActive;
        if (self.isActive) { jel.claimed.get(id)?.onReturn?.(); }
        else if (k["poster-when-off"] === "flat-colour") jel.claimed.get(id)?.poster?.("flat");
        badges.forEach(b => b.classList.toggle("off", !self.isActive));
      },
    });
    triggers.push(st);
    if (k["debug-badge"]) {
      const b = document.createElement("span");
      b.className = "scroll-visibility-render-gate-badge"; b.textContent = id;
      host.appendChild(b); badges.push(b);
    }
  }

  // The published bounds every scrubbed scene measures itself into.
  const measure = () => {
    for (const el of scenes) {
      const r = el.getBoundingClientRect();
      jel.bounds[el.dataset.glScene] = { top: r.top + scrollY, height: r.height, width: r.width,
        progress: Math.max(0, Math.min(1, (scrollY + innerHeight - r.top) / (r.height + innerHeight))) };
    }
  };
  measure();
  const onResize = () => { measure(); triggers.forEach(t => t.refresh?.()); };
  addEventListener("resize", onResize);

  // Sticky hero: the pinned block stops moving while its chapter scrolls past beneath it.
  const pinEls = [...(root?.querySelectorAll?.(k["sticky-target"]) || [])];
  const pinInfo = new Map();
  const pin = () => {
    for (const el of pinEls) {
      if (k["sticky-hero"] === "none") { el.style.position = el.dataset.wasPinned ? "" : el.style.position; continue; }
      if (!pinInfo.has(el)) {
        const r = el.getBoundingClientRect();
        const chapter = el.closest("[data-chapter]") || document.body;
        const cr = chapter.getBoundingClientRect();
        pinInfo.set(el, { top: r.top + scrollY, h: r.height, chapterEnd: cr.top + scrollY + cr.height });
      }
      const s = pinInfo.get(el);
      const chapterEnd = k["sticky-hero"] === "pinned-first-screen" ? s.top + innerHeight : s.chapterEnd;
      const pinned = scrollY >= s.top - 1 && scrollY < chapterEnd - s.h;
      el.style.position = pinned ? "fixed" : "absolute";
      el.style.top = pinned ? "0px" : s.top + "px";
      el.style.width = pinned ? "100vw" : s.h ? el.style.width : el.style.width;
      el.classList.toggle("pinned", pinned);
    }
  };

  let raf = 0, last = 0, acc = 0;
  const minDt = 1 / Math.max(24, Math.min(60, k["frame-throttle"]));
  const loop = (t) => {
    raf = requestAnimationFrame(loop);
    if (k["pause-when-hidden"] && document.hidden) return;
    const dt = (t - last) / 1000; last = t; acc += dt;
    if (acc < minDt) return; acc = 0;
    measure();
    jel.claimed.forEach((s, id) => { if (jel.visible[id] !== false) s.draw?.(minDt, t); });
    pin();
  };
  if (k["shared-loop"]) raf = requestAnimationFrame(loop);

  if (k["anchor-sync"]) {
    const jump = () => { measure(); triggers.forEach(t => t.update?.()); };
    addEventListener("hashchange", jump); triggers.push({ kill: () => removeEventListener("hashchange", jump) });
  }

  return {
    claim(idOrEl, scene) {                  // a WebGL feature claims its scene so the shared loop drives it
      const id = typeof idOrEl === "string" ? idOrEl : idOrEl?.dataset?.glScene;
      if (!id) return;
      jel.claimed.set(id, scene);
      jel.visible[id] = jel.visible[id] !== undefined ? jel.visible[id] : true;
    },
    update(next) { Object.assign(k, next); if (k["debug-badge"]) measure(); },
    destroy() {
      cancelAnimationFrame(raf); removeEventListener("resize", onResize);
      triggers.forEach(t => t.kill?.()); badges.forEach(b => b.remove());
      jel.claimed.clear(); delete window.jevGL;
    },
  };
}
