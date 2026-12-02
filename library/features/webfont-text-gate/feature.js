// library/features/webfont-text-gate/feature.js
//
// Type arrives in its own faces or, after a cap, in a fallback that has been stretched to the same size, so nothing on
// the page moves when the real face lands. Text is held with visibility (the layout is already right), then shown one
// way: at once, faded, or lit line by line. What happened is on <html data-type> and in one event. No library.
// Described in library/sources/sites/rolfjensen.yaml (study only); this code is ours.
import { reducedMotion } from "../../demo-kit/kit.js";

export const defaults = {
  "faces": [],                       // ["800 1em 'Cabinet Grotesk'", ...] the faces the first screen paints in
  "targets": "[data-gate]",
  "cap": 1500,                       // ms, never later than this
  "match-fallback": true,            // sizes the fallback to the real face's width and line height (once it is known)
  "fallback": "Arial",
  "reveal": "fade",                  // none | fade | rise | light
  "reveal-time": 0.6, "reveal-stagger": 0.06, "rise": 16,
  "late": "swap",                    // swap (the real face comes in when it lands) | keep (stays in fallback this visit)
  "hold": 0,                         // s, for showing it: pretends the faces are this slow
};
export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs }, host = root && root.nodeType === 1 ? root : document.body, html = document.documentElement, style = document.createElement("style"); document.head.append(style); let dead = false, run = 0, state = "waiting", ms = 0; const T = () => [...host.querySelectorAll(k.targets)], wait = t => new Promise(r => setTimeout(r, t));
  const fam = f => f.match(/["']([^"']+)["']/)?.[1] || f.split(/\s+/).pop(), key = f => "jev-gate:" + fam(f);
  function metrics(f) { const c = document.createElement("canvas").getContext("2d"), s = "Hamburgefonstiv 0123 ampersand", w = ff => { c.font = f.replace(/\d+(\.\d+)?em.*$/, "100px ") + ff; const m = c.measureText(s); return { w: m.width, a: m.fontBoundingBoxAscent, d: m.fontBoundingBoxDescent }; }, a = w(`"${fam(f)}"`), b = w(k.fallback); return { size: a.w / b.w, a: a.a / 100, d: a.d / 100 }; }
  function dress() { if (!k["match-fallback"]) { style.textContent = ""; return; } let css = ""; for (const f of k.faces) { let m = null; try { m = JSON.parse(localStorage.getItem(key(f))); } catch { /* private mode */ } if (m) css += `@font-face{font-family:"${fam(f)} fallback";src:local("${k.fallback}");size-adjust:${(m.size * 100).toFixed(2)}%;ascent-override:${(m.a / m.size * 100).toFixed(2)}%;descent-override:${(m.d / m.size * 100).toFixed(2)}%;line-gap-override:0%}`; } style.textContent = css; }
  function show() { T().forEach((e, i) => { e.style.visibility = ""; if (k.reveal === "none" || reducedMotion) return; const o = { duration: k["reveal-time"] * 1000, delay: i * k["reveal-stagger"] * 1000, easing: "cubic-bezier(.16,1,.3,1)", fill: "backwards" }; if (k.reveal === "fade") e.animate([{ opacity: 0 }, { opacity: 1 }], o); else if (k.reveal === "rise") e.animate([{ opacity: 0, translate: `0 ${k.rise}px` }, { opacity: 1, translate: "0 0" }], o); else e.animate([{ clipPath: "inset(-20% 100% -20% -5%)" }, { clipPath: "inset(-20% -5% -20% -5%)" }], o); }); }
  async function play() { const id = ++run, t0 = performance.now(); state = "waiting"; html.dataset.type = "waiting"; html.classList.remove("fonts-ready"); dress(); T().forEach(e => { e.style.visibility = "hidden"; }); const load = Promise.all([...k.faces.map(f => document.fonts.load(f, "Hamburg").catch(() => [])), wait(k.hold * 1000)]).then(() => "ready"), first = await Promise.race([load, wait(k.cap).then(() => "capped")]); if (dead || id !== run) return; const done = s => { state = s; ms = Math.round(performance.now() - t0); html.dataset.type = s; html.classList.add("fonts-ready"); window.dispatchEvent(new CustomEvent("type-gate", { detail: { state: s, ms } })); }; done(first === "ready" ? "ready" : "fallback"); show(); if (first === "capped") { await load; if (dead || id !== run || k.late === "keep") return; done("swapped"); } for (const f of k.faces) { try { if (document.fonts.check(f)) localStorage.setItem(key(f), JSON.stringify(metrics(f))); } catch { /* private mode */ } } }
  play(); return { update(n) { Object.assign(k, n); dress(); }, play, state: () => ({ state, ms }), destroy() { dead = true; style.remove(); T().forEach(e => { e.style.visibility = ""; }); delete html.dataset.type; } };
}
