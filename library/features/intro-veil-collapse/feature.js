// library/features/intro-veil-collapse/feature.js
//
// The page opens behind one flat sheet with one line on it. The sheet shrinks to a band, then the band becomes a rule
// the page really has, so the cover was the page's own furniture all along. It can wait for what it is hiding (files or
// a promise), shows how far that has got, can be skipped, and only plays once a visit if you say so. One element and
// clip-path; no library. The hand-off is described in library/sources/sites/laxspace.yaml (study only).
import { reducedMotion } from "../../demo-kit/kit.js";

export const defaults = {
  "label": "View the work", "hide-label": false, "label-case": "upper",  // upper | as-written
  "label-size": 16, "label-tracking": 0.3, "label-font": "inherit", "label-weight": 500,
  "veil-colour": "#000000", "label-colour": "#ffffff",
  "hold-time": 1.4,                 // s; with gate-on-assets this is the least it stays
  "gate-on-assets": false, "until": null, "max-wait": 6,   // wait for images and fonts, or your own promise
  "progress": "none",               // none | line | fill (the label's own ink fills as it waits)
  "collapse-time": 0.9,
  "collapse-easing": "cubic-bezier(.7,0,.2,1)",
  "band-height": 40, "band-width": 0,   // px; 0 = full width
  "band-anchor": "bottom-centre",   // bottom-centre | bottom-left | bottom-right | top-centre | centre
  "band-pause": 0.08,               // s it rests as a band
  "hands-off-to-rule": true, "rule-height": 2,
  "rule-target": null,              // selector: the band lands exactly on this element, which then takes over
  "reveal-at": 0.4,                 // share of the collapse at which the page is told it may arrive
  "reveal-targets": null, "reveal-rise": 40, "reveal-stagger": 0.07,
  "skippable": true, "once-per-visit": true, "replay-on-route": false,
  "done-hook": null,
};

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs }, host = root && root.nodeType === 1 ? root : document.body, veil = document.createElement("div"), lab = document.createElement("span"), bar = document.createElement("i"), rule = document.createElement("div"), key = "jev-veil:" + k.label + location.pathname; veil.className = "intro-veil"; veil.setAttribute("aria-hidden", "true"); lab.className = "intro-veil-label"; bar.className = "intro-veil-progress"; rule.className = "intro-veil-rule"; veil.append(lab, bar);
  let run = 0, anims = [], raf = 0, dead = false, skipNow = null; const ac = new AbortController(), wait = ms => new Promise(r => setTimeout(r, ms)), html = document.documentElement;
  function apply() { const s = (n, v) => { veil.style.setProperty(n, v); rule.style.setProperty(n, v); }; s("--veil", k["veil-colour"]); s("--ink", k["label-colour"]); s("--track", k["label-tracking"] + "em"); s("--lsize", Math.max(14, k["label-size"]) + "px"); s("--lfont", k["label-font"]); s("--lweight", k["label-weight"]); s("--rh", k["rule-height"] + "px"); lab.textContent = k["hide-label"] ? "" : k.label; veil.dataset.case = k["label-case"]; veil.dataset.progress = k.progress; rule.hidden = !k["hands-off-to-rule"] || !!k["rule-target"]; }
  function rects() { const W = innerWidth, H = innerHeight, bw = Math.min(W, k["band-width"] || W), bh = Math.min(H, k["band-height"]), a = k["band-anchor"], x = /left/.test(a) ? 0 : /right/.test(a) ? W - bw : (W - bw) / 2, t = k["rule-target"] && document.querySelector(k["rule-target"])?.getBoundingClientRect(), y = /top/.test(a) ? 0 : a === "centre" ? (H - bh) / 2 : H - bh, rh = k["hands-off-to-rule"] ? k["rule-height"] : 0, band = { x, y, w: bw, h: bh }, end = t ? { x: t.left, y: t.top, w: t.width, h: Math.max(1, t.height) } : { x, y: /top/.test(a) ? 0 : a === "centre" ? (H - rh) / 2 : H - rh, w: rh ? bw : 0, h: rh }; if (!rh && !t) end.x = x + bw / 2; if (t) { const cy = t.top + t.height / 2; band.y = Math.max(0, Math.min(H - bh, cy - bh / 2)); band.x = t.left; band.w = t.width; } const ins = r => `inset(${r.y.toFixed(1)}px ${Math.max(0, W - r.x - r.w).toFixed(1)}px ${Math.max(0, H - r.y - r.h).toFixed(1)}px ${r.x.toFixed(1)}px)`; return { band, end, W, H, ins }; }
  function ready(report) {
    if (k.until) return Promise.race([Promise.resolve(typeof k.until === "function" ? k.until(report) : k.until).catch(() => {}), wait(k["max-wait"] * 1000)]);
    if (!k["gate-on-assets"]) return Promise.resolve(); const imgs = [...document.images].filter(i => i.loading !== "lazy"), jobs = [document.fonts.ready, ...imgs.map(i => i.complete ? 1 : new Promise(r => { i.addEventListener("load", r, { once: true }); i.addEventListener("error", r, { once: true }); }))]; let n = 0; return Promise.race([Promise.all(jobs.map(j => Promise.resolve(j).then(() => report(++n / jobs.length)))), wait(k["max-wait"] * 1000)]);
  }
  async function play() {
    const id = ++run; anims.forEach(a => a.cancel()); anims = []; cancelAnimationFrame(raf); apply(); veil.hidden = false; veil.style.cssText += ";opacity:1"; host.append(veil, rule); rule.style.opacity = 0; html.dataset.veil = "closed"; const tgt = k["rule-target"] && document.querySelector(k["rule-target"]); if (tgt) tgt.style.visibility = "hidden"; const els = k["reveal-targets"] && !reducedMotion ? [...document.querySelectorAll(k["reveal-targets"])] : []; els.forEach(e => { e.style.opacity = 0; });
    let seen = false; try { seen = k["once-per-visit"] && sessionStorage.getItem(key); sessionStorage.setItem(key, 1); } catch { /* private mode */ }
    const quick = new Promise(r => { skipNow = r; }), min = reducedMotion ? 120 : k["hold-time"] * 1000, t0 = performance.now(); let p = 0, shown = 0; const gated = k["gate-on-assets"] || k.until; (function tick(t) { if (id !== run || dead) return; const want = gated ? p : 1, tm = Math.min(1, (performance.now() - t0) / Math.max(1, min)); shown += (Math.min(want, tm) - shown) * .12; veil.style.setProperty("--p", shown.toFixed(4)); raf = requestAnimationFrame(tick); })();
    if (!seen) await Promise.race([quick, Promise.all([wait(min), ready(v => { p = v; }).then(() => { p = 1; })])]); if (id !== run || dead) return; cancelAnimationFrame(raf); veil.style.setProperty("--p", 1);
    const reveal = () => { html.dataset.veil = "open"; host.dispatchEvent(new CustomEvent("veil:reveal", { bubbles: true })); els.forEach((e, i) => { e.style.opacity = ""; anims.push(e.animate([{ opacity: 0, translate: `0 ${k["reveal-rise"]}px` }, { opacity: 1, translate: "0 0" }], { duration: 900, delay: i * k["reveal-stagger"] * 1000, easing: "cubic-bezier(.16,1,.3,1)", fill: "backwards" })); }); };
    if (seen || reducedMotion) { const a = veil.animate([{ opacity: 1 }, { opacity: 0 }], { duration: reducedMotion ? 200 : 250, fill: "forwards" }); anims.push(a); reveal(); await a.finished.catch(() => {}); if (id === run) finish(tgt); return; }
    const { band, end, W, H, ins } = rects(), T = k["collapse-time"] * 1000, t1 = T * .62, t2 = T * .38, ease = k["collapse-easing"]; setTimeout(() => { if (id === run && !dead) reveal(); }, T * Math.min(1, Math.max(0, k["reveal-at"])));
    const a = veil.animate([{ clipPath: `inset(0px 0px 0px 0px)` }, { clipPath: ins(band) }], { duration: t1, easing: ease, fill: "forwards" }); anims.push(a, lab.animate([{ translate: "-50% -50%" }, { translate: `calc(-50% + ${(band.x + band.w / 2 - W / 2).toFixed(1)}px) calc(-50% + ${(band.y + band.h / 2 - H / 2).toFixed(1)}px)`, scale: Math.min(1, band.h / (Math.max(14, k["label-size"]) * 1.5)) }], { duration: t1, easing: ease, fill: "forwards" }), bar.animate([{ opacity: 1 }, { opacity: 0 }], { duration: t1 * .4, fill: "forwards" })); await a.finished.catch(() => {}); if (id !== run || dead) return; await wait(k["band-pause"] * 1000); if (id !== run || dead) return;
    anims.push(lab.animate([{ opacity: 1 }, { opacity: 0 }], { duration: t2 * .5, fill: "forwards" })); const b = veil.animate([{ clipPath: ins(band) }, { clipPath: ins(end) }], { duration: t2, easing: "cubic-bezier(.3,0,.1,1)", fill: "forwards" }); anims.push(b); await b.finished.catch(() => {}); if (id === run && !dead) finish(tgt);
  }
  function finish(tgt) { const { end } = rects(); if (tgt) tgt.style.visibility = ""; Object.assign(rule.style, { left: end.x + "px", top: "", width: end.w + "px", opacity: 1 }); rule.style[/top/.test(k["band-anchor"]) ? "top" : "bottom"] = k["band-anchor"] === "centre" ? `calc(50% - ${k["rule-height"] / 2}px)` : 0; if (!k["band-width"]) { rule.style.left = 0; rule.style.width = "100%"; } veil.hidden = true; html.dataset.veil = "open"; host.dispatchEvent(new CustomEvent("veil:done", { bubbles: true })); k["done-hook"]?.(); }
  const on = (t, n, f) => t.addEventListener(n, f, { signal: ac.signal }); on(veil, "pointerdown", () => { if (k.skippable) skipNow?.(); }); on(window, "keydown", e => { if (k.skippable && !veil.hidden && /Escape|Enter| /.test(e.key)) skipNow?.(); }); on(window, "popstate", () => { if (k["replay-on-route"]) play(); });
  play();
  return { update(n) { Object.assign(k, n); apply(); }, replay() { try { sessionStorage.removeItem(key); } catch { /* private mode */ } return play(); }, skip() { skipNow?.(); }, done(f) { k["done-hook"] = f; }, isOpen: () => veil.hidden, destroy() { dead = true; run++; cancelAnimationFrame(raf); anims.forEach(a => a.cancel()); ac.abort(); veil.remove(); rule.remove(); delete html.dataset.veil; } };
}
