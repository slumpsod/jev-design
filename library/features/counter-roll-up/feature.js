// library/features/counter-roll-up/feature.js
// A number that counts up from zero to its real figure as its line comes into view, without moving the words around it:
// tabular figures and a width reserved for the final value. Formats: plain, "02 / 05", percent, thousands, one
// decimal. It waits for the shared reveal clock if there is one (--reveal-delay, or a "reveal" event from
// reveal-delay-scheduler), and can draw a row of ticks under itself that fill as it counts. Screen readers get the
// final value. No library; code ours (studied: fr-louver).

export const defaults = {
  targets: "[data-count]", from: 0, duration: 1200, easing: "cubic-out", "zero-pad": true, "pad-to": 2, // cubic-out | expo-out | linear
  format: "plain", "tabular-figures": true, "reserve-width": true, "driven-by": "intersection", "re-run": false, // plain | index-of-total | percent | thousands | decimal-1 ; intersection | reveal-event
  "tick-row": 0, "tick-thickness": 3, "tick-colour": "currentColor",
};
const EASE = { "cubic-out": (t) => 1 - (1 - t) ** 3, "expo-out": (t) => (t >= 1 ? 1 : 1 - 2 ** (-10 * t)), linear: (t) => t };

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs }, scope = root?.nodeType === 1 ? root : document, reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const els = [...scope.querySelectorAll(k.targets)];
  const fmt = (v, el) => {
    const total = +(el.dataset.total || 0), pad = (n) => (k["zero-pad"] ? String(n).padStart(k["pad-to"], "0") : String(n));
    switch (k.format) { case "index-of-total": return `${pad(Math.round(v))} / ${pad(total)}`; case "percent": return `${Math.round(v)}%`; case "thousands": return Math.round(v).toLocaleString("en-GB"); case "decimal-1": return v.toFixed(1); default: return pad(Math.round(v)); }
  };
  function prep(el) {
    const target = +el.dataset.count, txt = document.createElement("span"); el.setAttribute("aria-label", (el.dataset.prefix || "") + fmt(target, el) + (el.dataset.suffix ? " " + el.dataset.suffix : ""));
    el.textContent = ""; txt.setAttribute("aria-hidden", "true"); txt.style.display = "inline-block"; if (k["tabular-figures"]) txt.style.fontVariantNumeric = "tabular-nums";
    if (k["reserve-width"]) { txt.textContent = fmt(target, el); el.append(txt); txt.style.minWidth = txt.getBoundingClientRect().width + "px"; } else el.append(txt);
    txt.textContent = fmt(k.from, el); let ticks = null;
    if (k["tick-row"]) { ticks = document.createElement("span"); ticks.setAttribute("aria-hidden", "true"); ticks.style.cssText = `display:flex;gap:4px;margin-top:6px`; ticks.innerHTML = Array.from({ length: k["tick-row"] }, () => `<i style="flex:1;height:${k["tick-thickness"]}px;background:${k["tick-colour"]};opacity:.25"></i>`).join(""); el.append(ticks); }
    return { el, txt, target, ticks, done: false };
  }
  const items = els.map(prep);
  function run(it, delay = 0) {
    if (it.done && !k["re-run"]) return; it.done = true;
    if (reduced) { it.txt.textContent = fmt(it.target, it.el); return; }
    setTimeout(() => { const t0 = performance.now(); const step = (now) => { const u = Math.min(1, (now - t0) / k.duration), v = k.from + (it.target - k.from) * EASE[k.easing](u); it.txt.textContent = fmt(v, it.el);
      if (it.ticks) [...it.ticks.children].forEach((t, i) => (t.style.opacity = i < Math.round(u * k["tick-row"]) ? 1 : .25)); if (u < 1) requestAnimationFrame(step); }; requestAnimationFrame(step); }, delay);
  }
  const delayOf = (el) => parseFloat(getComputedStyle(el).getPropertyValue("--reveal-delay")) || 0;
  let io;
  if (k["driven-by"] === "reveal-event") items.forEach((it) => it.el.addEventListener("reveal", (e) => run(it, e.detail?.delay || 0)));
  else { io = new IntersectionObserver((es) => es.forEach((e) => { const it = items.find((x) => x.el === e.target); if (e.isIntersecting) run(it, delayOf(it.el)); else if (k["re-run"]) { it.done = false; it.txt.textContent = fmt(k.from, it.el); } }), { threshold: .4 }); items.forEach((it) => io.observe(it.el)); }
  return { ok: true, items, play(i = 0) { const it = items[i]; if (it) { it.done = false; run(it); } }, update(n) { Object.assign(k, n); items.forEach((it) => { it.done = false; run(it); }); }, destroy() { io?.disconnect(); } };
}
