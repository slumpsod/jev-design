// library/features/scroll-visibility-render-gate/feature.js
//
// A long page with several live scenes should only ever pay for the ones being looked at. One IntersectionObserver
// decides who is on, one shared frame loop draws only those, a scene may be built the first time it is needed and
// thrown away when it has been gone a while, and every block's place on the page is published once per frame so no
// scene has to measure the DOM for itself. No library; the idea is read in library/sources/sites/landonorris.yaml
// (study only), the code is ours.
//
// const gate = await mount(document.body)
// gate.claim("hero", { init(el) {}, draw(dt, t, bounds) {}, poster(el) {}, onReturn(el) {}, resize(el, b) {}, dispose() {} })
// Scenes are the [data-gl-scene="id"] blocks. Published for scenes that run their own loop:
//   window.jevGL = { visible: {id: bool}, bounds: {id: {top, height, width, progress}}, light, stats }
import { reducedMotion, coarsePointer } from "../../demo-kit/kit.js";

export const defaults = {
  "pad-viewport": 0.25,               // share of a window's height a scene starts before it arrives and stops after it leaves
  "frame-throttle": 60,               // most frames a second the shared loop draws; 0 = every frame the screen has
  "far-throttle": 0,                  // frames a second for scenes that are only inside the padding; 0 = the same as the rest
  "max-live": 0,                      // only this many scenes draw at once, nearest the middle first; 0 = all that are in view
  "create-on-visible": true,          // call scene.init the first time the scene is needed, not at load
  "dispose-after": 0,                 // seconds a scene may be away before scene.dispose is called; 0 = never
  "poster-when-off": "last-frame",    // last-frame (leave it as it was) | hide | poster (scene.poster)
  "pause-when-hidden": true,          // nothing is drawn while the tab is in the background
  "pause-while-flinging": false,      // holds every scene while the page is thrown past it faster than this many windows a second
  "fling-speed": 4,
  "reduced-motion": "single-frame",   // single-frame (draw once, then hold) | run
  "light-build-fallback": false,      // publishes light = true so a scene can choose its cheap build
  "debug-badge": false,               // a chip per scene, filled while it draws
  "sticky-hero": "none",              // kept for older pages: use position: sticky in the page instead
};

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs }, host = root && root.nodeType === 1 ? root : document.body;
  const jel = window.jevGL = Object.assign(window.jevGL || {}, { visible: {}, bounds: {}, scenes: [], light: !!k["light-build-fallback"] || false, claimed: new Map(), stats: { drawn: 0, skipped: 0, live: 0 } });
  const S = new Map();                                                // id -> { el, id, padded, inView, built, gone, scene, last, held }
  let io = null, ioTight = null, raf = 0, last = 0, dead = false, list = null, lastY = scrollY, speed = 0;

  const scan = () => { for (const el of host.querySelectorAll("[data-gl-scene]")) { const id = el.dataset.glScene; if (S.has(id)) continue; S.set(id, { el, id, padded: false, inView: false, built: false, gone: 0, scene: null, last: 0, held: false, w: 0, h: 0 }); jel.scenes.push(id); jel.visible[id] = false; } };
  function observe() {
    io?.disconnect(); ioTight?.disconnect(); const pad = Math.round(Math.max(0, k["pad-viewport"]) * 100) + "%";
    io = new IntersectionObserver(es => es.forEach(e => { const s = byEl(e.target); if (s) flip(s, e.isIntersecting); }), { rootMargin: `${pad} 0px ${pad} 0px` });
    ioTight = new IntersectionObserver(es => es.forEach(e => { const s = byEl(e.target); if (s) s.inView = e.isIntersecting; }));
    S.forEach(s => { io.observe(s.el); ioTight.observe(s.el); });
  }
  const byEl = el => { for (const s of S.values()) if (s.el === el) return s; };
  function flip(s, on) {
    if (s.padded === on) return; s.padded = on; jel.visible[s.id] = on; s.el.classList.toggle("is-rendering", on); s.held = false;
    if (on) { s.gone = 0; build(s); if (s.built) s.scene?.onReturn?.(s.el); s.el.style.removeProperty("visibility"); }
    else { s.gone = performance.now(); if (k["poster-when-off"] === "poster") s.scene?.poster?.(s.el); else if (k["poster-when-off"] === "hide") s.el.style.visibility = "hidden"; }
    s.el.dispatchEvent(new CustomEvent("scene:toggle", { bubbles: true, detail: { id: s.id, on } })); badges();
  }
  function build(s) { if (s.built || !s.scene) return; s.built = true; s.w = 0; s.scene.init?.(s.el, { light: jel.light, coarse: coarsePointer }); }

  // one read of every block, before anything draws
  function measure() { const y = scrollY, vh = innerHeight; S.forEach(s => { const r = s.el.getBoundingClientRect(); jel.bounds[s.id] = { top: r.top + y, height: r.height, width: r.width, progress: Math.max(0, Math.min(1, (vh - r.top) / (r.height + vh))), off: (r.top + r.height / 2 - vh / 2) / vh }; }); }
  function loop(t) {
    raf = requestAnimationFrame(loop); if (k["pause-when-hidden"] && document.hidden) { last = t; return; }
    const dt = Math.min(.1, (t - last) / 1000 || 0); if (k["frame-throttle"] > 0 && t - last < 1000 / k["frame-throttle"] - 2) return; last = t;
    speed += (Math.abs(scrollY - lastY) / innerHeight / Math.max(.001, dt) - speed) * .4; lastY = scrollY;
    measure(); const fling = k["pause-while-flinging"] && speed > k["fling-speed"];
    let on = [...S.values()].filter(s => s.padded && s.scene); if (k["max-live"] > 0 && on.length > k["max-live"]) on = on.sort((a, b) => Math.abs(jel.bounds[a.id].off) - Math.abs(jel.bounds[b.id].off)).slice(0, k["max-live"]);
    let live = 0;
    for (const s of S.values()) {
      if (!s.scene) continue; const b = jel.bounds[s.id];
      if (!on.includes(s) || fling || (s.held && reducedMotion && k["reduced-motion"] === "single-frame")) { jel.stats.skipped++; s.el.toggleAttribute("data-drawing", false); if (!s.padded && s.built && k["dispose-after"] > 0 && s.gone && t - s.gone > k["dispose-after"] * 1000) { s.scene.dispose?.(s.el); s.built = false; s.gone = 0; } continue; }
      if (k["far-throttle"] > 0 && !s.inView && t - s.last < 1000 / k["far-throttle"]) { jel.stats.skipped++; continue; }
      if (!s.built) build(s); if (b.width !== s.w || b.height !== s.h) { s.w = b.width; s.h = b.height; s.scene.resize?.(s.el, b); }
      s.scene.draw?.(s.last ? Math.min(.1, (t - s.last) / 1000) : 0, t / 1000, b); s.last = t; s.held = true; live++; jel.stats.drawn++; s.el.toggleAttribute("data-drawing", true);
    }
    jel.stats.live = live; if (list) badges();
  }
  function badges() {
    if (!k["debug-badge"]) { list?.remove(); list = null; return; }
    list ||= document.body.appendChild(Object.assign(document.createElement("div"), { className: "scroll-visibility-render-gate-badges", ariaHidden: "true" }));
    if (list.children.length !== S.size) list.replaceChildren(...[...S.keys()].map(id => Object.assign(document.createElement("span"), { textContent: id })));
    [...S.values()].forEach((s, i) => { list.children[i].dataset.on = s.el.hasAttribute("data-drawing") ? "1" : s.padded ? "held" : ""; });
  }
  scan(); measure(); observe(); raf = requestAnimationFrame(loop); badges();
  return {
    stats: jel.stats,
    claim(idOrEl, scene) { scan(); const id = typeof idOrEl === "string" ? idOrEl : idOrEl?.dataset?.glScene, s = S.get(id); if (!s) return; s.scene = scene; jel.claimed.set(id, scene); io.observe(s.el); ioTight.observe(s.el); if (!k["create-on-visible"] || s.padded) build(s); },
    update(n) { Object.assign(k, n); jel.light = !!k["light-build-fallback"]; if ("pad-viewport" in n) observe(); S.forEach(s => { s.held = false; if (k["poster-when-off"] !== "hide") s.el.style.removeProperty("visibility"); }); badges(); },
    destroy() { if (dead) return; dead = true; cancelAnimationFrame(raf); io?.disconnect(); ioTight?.disconnect(); list?.remove(); S.forEach(s => { if (s.built) s.scene?.dispose?.(s.el); s.el.classList.remove("is-rendering"); s.el.removeAttribute("data-drawing"); s.el.style.removeProperty("visibility"); }); jel.claimed.clear(); delete window.jevGL; },
  };
}
