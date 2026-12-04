// library/features/micro-data-columns/feature.js
// The small print that big type sits among: columns of 13 px labels and values in a muted tone, plus label-over-figure
// pairs whose figure counts up once when it comes into view, and a live local time for a named city. The module
// styles what is already in the markup - [data-micro-col] blocks of lines, [data-figure="120"] values, [data-clock]
// spans - so the text is real, then reveals the columns one after another. No library; code ours (studied:
// fr-mondragon4).

export const defaults = {
  "label-size": 15, "figure-size": 15, "figure-weight": 500, "label-tone": "#6b6b6b", "figure-tone": "#000000",
  "row-gap": 6, "line-height": 1.35, tracking: -1, case: "none", // none | uppercase
  "clock-zone": "Europe/Copenhagen", "clock-format": "12h", "clock-suffix": "GMT+1", // 12h | 24h
  "count-up": true, "count-time": 1.2, reveal: "per-column", "reveal-stagger": 0.08, // per-column | with-section | none
};

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs }, scope = root?.nodeType === 1 ? root : document, css = document.createElement("style"), id = "mdc" + Math.random().toString(36).slice(2, 6);
  document.head.append(css); const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const cols = [...scope.querySelectorAll("[data-micro-col]")], figs = [...scope.querySelectorAll("[data-figure]")], clocks = [...scope.querySelectorAll("[data-clock]")];
  cols.forEach((c) => c.classList.add(id));
  function style() {
    css.textContent = `.${id}{display:grid;align-content:start;gap:${k["row-gap"]}px;font-size:${k["label-size"]}px;line-height:${k["line-height"]};letter-spacing:${k.tracking / 1000}em;color:${k["label-tone"]};${k.case === "uppercase" ? "text-transform:uppercase;" : ""}}
.${id} > *{margin:0}.${id} [data-figure],.${id} .mdc-fig{font-size:${k["figure-size"]}px;font-weight:${k["figure-weight"]};color:${k["figure-tone"]};font-variant-numeric:tabular-nums}
.${id} a{color:inherit;text-decoration:none;display:inline-block;min-height:24px}.${id} a:hover{color:${k["figure-tone"]}}`;
  }
  const fmt = () => { const s = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hour12: k["clock-format"] === "12h", timeZone: k["clock-zone"] }).format(new Date()).toUpperCase(); return k["clock-suffix"] ? `${s} ${k["clock-suffix"]}` : s; };
  const tick = () => clocks.forEach((c) => (c.textContent = fmt())); tick(); const cT = setInterval(tick, 15000);
  function count(el) {
    const raw = el.dataset.figure, n = parseFloat(raw), suf = raw.replace(/^[\d.]+/, ""); if (!k["count-up"] || reduced || !isFinite(n)) return (el.textContent = raw);
    const t0 = performance.now(), T = k["count-time"] * 1000; const step = (now) => { const u = Math.min(1, (now - t0) / T), e = 1 - (1 - u) ** 3; el.textContent = Math.round(n * e) + suf; if (u < 1) requestAnimationFrame(step); }; requestAnimationFrame(step);
  }
  style();
  const io = new IntersectionObserver((es) => es.forEach((e) => {
    if (!e.isIntersecting) return; const c = e.target, i = cols.indexOf(c);
    if (k.reveal !== "none" && !reduced) c.animate([{ opacity: 0, translate: "0 12px" }, { opacity: 1, translate: "0 0" }], { duration: 600, delay: k.reveal === "per-column" ? i * k["reveal-stagger"] * 1000 : 0, easing: "cubic-bezier(.2,.8,.2,1)", fill: "backwards" });
    c.querySelectorAll("[data-figure]").forEach(count); io.unobserve(c);
  }), { threshold: .2 });
  cols.forEach((c) => io.observe(c)); figs.filter((f) => !f.closest("[data-micro-col]")).forEach(count);
  return { ok: true, columns: cols, update(n) { Object.assign(k, n); style(); tick(); }, destroy() { clearInterval(cT); io.disconnect(); css.remove(); cols.forEach((c) => c.classList.remove(id)); } };
}
