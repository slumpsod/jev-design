// library/features/masked-line-rise/feature.js
// Heading lines that rise out of their own masks every time the heading comes into view, and sink again when it
// leaves, so a long page reads as headings being written as you pass them. Lines are measured from the rendered
// text (no SplitText), each wrapped in a clipping box exactly one line tall, and re-split when the width or the
// font changes. No library; code ours (studied: odama).
import { reducedMotion } from "../../demo-kit/kit.js";

export const defaults = {
  targets: "[data-line-rise]",
  "rise-from": 125,                 // percent of a line the inner text starts below its mask
  duration: 1.05, stagger: 0.09, ease: "0.16, 1, 0.3, 1",
  "start-margin": 14,               // percent of the window from the bottom where it starts (top 86%)
  repeat: true,                     // false = play once
  "leave-to": "below",              // below | above: where lines go when the heading leaves
  "in-view-at-load": "play",        // play | settled
};

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs }, scope = root?.nodeType === 1 ? root : document, els = [...scope.querySelectorAll(k.targets)], ac = new AbortController(), items = [];
  const css = document.createElement("style"); css.textContent = `.mlr-mask{display:block;overflow:clip;overflow-clip-margin:.12em;padding-bottom:.06em;margin-bottom:-.06em}.mlr-in{display:block;will-change:transform}.mlr-mask{text-indent:0}.mlr-mask:first-child{text-indent:inherit}`; document.head.append(css);
  function split(it) {
    const el = it.el; el.innerHTML = it.html; const words = [], walk = (n) => { for (const c of [...n.childNodes]) { if (c.nodeType === 3) { const parts = c.textContent.split(/(\s+)/); const f = document.createDocumentFragment(); for (const w of parts) { if (!w) continue; if (/^\s+$/.test(w)) { f.append(w); continue; } const s = document.createElement("span"); s.textContent = w; s.style.display = "inline-block"; s.style.textIndent = "0"; words.push(s); f.append(s); } c.replaceWith(f); } else if (c.nodeType === 1 && c.tagName !== "BR") walk(c); } }; walk(el);
    const rows = []; let top = null; for (const w of words) { const y = Math.round(w.offsetTop); if (top === null || Math.abs(y - top) > 4) { rows.push([]); top = y; } rows.at(-1).push(w); }
    // rebuild as masks holding the original inline markup per line
    const lines = rows.map((r) => { const range = document.createRange(); range.setStartBefore(r[0]); range.setEndAfter(r.at(-1)); return range.cloneContents(); });
    el.replaceChildren(...lines.map((frag) => { const m = document.createElement("span"), i = document.createElement("span"); m.className = "mlr-mask"; i.className = "mlr-in"; i.append(frag); for (const s of i.querySelectorAll("span[style]")) s.removeAttribute("style"); m.append(i); return m; }));
    it.inner = [...el.querySelectorAll(".mlr-in")]; it.w = el.clientWidth; set(it, it.on ? 0 : k["rise-from"], false);
  }
  function set(it, y, anim, leaving) {
    const n = it.inner.length; it.inner.forEach((s, i) => { const d = (leaving ? n - 1 - i : i) * k.stagger; s.style.transition = anim && !reducedMotion ? `transform ${k.duration}s cubic-bezier(${k.ease}) ${d}s` : "none"; s.style.transform = `translateY(${y}%)`; });
  }
  let io; const watch = () => { io?.disconnect(); io = new IntersectionObserver((es) => { for (const e of es) { const it = items.find((x) => x.el === e.target); if (!it) continue; if (e.isIntersecting && !it.on) { it.on = true; set(it, 0, true); } else if (!e.isIntersecting && it.on && k.repeat) { const above = e.boundingClientRect.top < 0; it.on = false; set(it, k["leave-to"] === "above" || above ? -k["rise-from"] : k["rise-from"], false, true); } } }, { rootMargin: `0px 0px -${k["start-margin"]}% 0px` }); items.forEach((it) => it.inner.length && io.observe(it.el)); };
  for (const el of els) { const it = { el, html: el.innerHTML, on: false, inner: [] }; items.push(it); el.setAttribute("aria-label", el.textContent.trim().replace(/\s+/g, " ")); }
  await document.fonts?.ready; for (const it of items) { const r = it.el.getBoundingClientRect(); if (k["in-view-at-load"] === "settled" && r.top < innerHeight && r.bottom > 0) it.on = true; split(it); } watch();
  let rt = 0; const ro = new ResizeObserver(() => { clearTimeout(rt); rt = setTimeout(() => { for (const it of items) if (Math.abs(it.el.clientWidth - it.w) > 2) { split(it); if (it.on) set(it, 0, false); } }, 120); }); items.forEach((it) => ro.observe(it.el));
  return { ok: true, items, update(n) { Object.assign(k, n); for (const it of items) { split(it); if (it.on) set(it, 0, false); } watch(); },
    destroy() { io.disconnect(); ro.disconnect(); ac.abort(); css.remove(); for (const it of items) it.el.innerHTML = it.html; } };
}
