// library/features/reveal-delay-scheduler/feature.js
// One clock for every entrance on the page. One IntersectionObserver watches [data-reveal] nodes; each batch that
// arrives together is sorted top-then-left and handed --reveal-delay = min(i, cap) * step, then armed. CSS by kind
// does the rest: copy rises 40px out of a blur, images open from a clip-path inset, letters (split for you) rise one
// by one, counters just get the delay (counter-roll-up reads it). The page is gated by a class on <html>, and a
// failsafe arms anything left over, so nothing stays hidden. No library; code ours (studied: fr-louver).

export const defaults = {
  targets: "[data-reveal]", threshold: 0.15, "root-margin": "0px 0px -5% 0px", step: 90, cap: 8, order: "top-then-left", // top-then-left | dom
  "copy-ms": 700, "image-ms": 900, "letter-ms": 450, rise: 40, blur: 8, "image-inset": 12, "letter-step": 45,
  "failsafe-ms": 4000, "first-screen": "animate", "re-run": false, // animate | static
};

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs }, scope = root?.nodeType === 1 ? root : document, html = document.documentElement, css = document.createElement("style");
  document.head.append(css); const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const nodes = [...scope.querySelectorAll(k.targets)];
  nodes.filter((n) => n.dataset.reveal === "letters" && !n.querySelector(".rv-l")).forEach((n) => { const t = n.textContent; n.setAttribute("aria-label", t); n.innerHTML = [...t].map((c, i) => `<span class="rv-l" aria-hidden="true" style="--li:${i}">${c === " " ? "&nbsp;" : c}</span>`).join(""); });
  function style() {
    const E = "cubic-bezier(.2,.8,.2,1)";
    css.textContent = `html.rv-js [data-reveal]:not(.rv-in){opacity:0}
html.rv-js [data-reveal="copy"],html.rv-js [data-reveal=""]{transition:opacity ${k["copy-ms"]}ms ${E},translate ${k["copy-ms"]}ms ${E},filter ${k["copy-ms"]}ms ${E};transition-delay:var(--reveal-delay,0ms)}
html.rv-js [data-reveal="copy"]:not(.rv-in),html.rv-js [data-reveal=""]:not(.rv-in){translate:0 ${k.rise}px;filter:blur(${k.blur}px)}
html.rv-js [data-reveal="image"]{transition:opacity 10ms,clip-path ${k["image-ms"]}ms ${E},scale ${k["image-ms"]}ms ${E};transition-delay:var(--reveal-delay,0ms)}
html.rv-js [data-reveal="image"]:not(.rv-in){opacity:1;clip-path:inset(${k["image-inset"]}%);scale:1.04}
html.rv-js [data-reveal="letters"]:not(.rv-in){opacity:1}html.rv-js [data-reveal="letters"] .rv-l{display:inline-block;transition:opacity ${k["letter-ms"]}ms ${E},translate ${k["letter-ms"]}ms ${E};transition-delay:calc(var(--reveal-delay,0ms) + var(--li) * ${k["letter-step"]}ms)}
html.rv-js [data-reveal="letters"]:not(.rv-in) .rv-l{opacity:0;translate:0 .4em}
html.rv-js [data-reveal="counter"]:not(.rv-in){opacity:1}`;
  }
  style(); if (reduced) return { ok: true, nodes, update() {}, destroy() { css.remove(); } };
  html.classList.add("rv-js");
  const arm = (list) => {
    const s = k.order === "dom" ? list : [...list].sort((a, b) => { const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect(); return Math.abs(ra.top - rb.top) > 8 ? ra.top - rb.top : ra.left - rb.left; });
    s.forEach((n, i) => { n.style.setProperty("--reveal-delay", Math.min(i, k.cap) * k.step + "ms"); requestAnimationFrame(() => requestAnimationFrame(() => { n.classList.add("rv-in"); n.dispatchEvent(new CustomEvent("reveal", { detail: { delay: Math.min(i, k.cap) * k.step } })); })); });
  };
  const io = new IntersectionObserver((es) => {
    const inn = es.filter((e) => e.isIntersecting).map((e) => e.target); if (inn.length) arm(inn.filter((n) => !n.classList.contains("rv-in")));
    if (k["re-run"]) es.filter((e) => !e.isIntersecting).forEach((e) => e.target.classList.remove("rv-in")); else inn.forEach((n) => io.unobserve(n));
  }, { threshold: k.threshold, rootMargin: k["root-margin"] });
  if (k["first-screen"] === "static") nodes.filter((n) => n.getBoundingClientRect().top < innerHeight).forEach((n) => n.classList.add("rv-in"));
  nodes.forEach((n) => io.observe(n));
  const fs = setTimeout(() => nodes.filter((n) => !n.classList.contains("rv-in") && n.getBoundingClientRect().top < innerHeight).forEach((n) => n.classList.add("rv-in")), k["failsafe-ms"]);
  return { ok: true, nodes, update(n) { Object.assign(k, n); style(); }, replay() { nodes.forEach((n) => n.classList.remove("rv-in")); nodes.forEach((n) => { io.unobserve(n); io.observe(n); }); }, destroy() { io.disconnect(); clearTimeout(fs); css.remove(); html.classList.remove("rv-js"); } };
}
