// library/features/full-width-wordmark-band/feature.js
// The name as a band of capitals solved to the width: the module measures the words once at a known size, scales
// the font so the line (or, split in two, the wider half) fills its share of the box, and re-solves on resize and
// when the webfont arrives. Split mode puts one word in each half of the grid - the second one dropped lower and,
// with half-tone on, one step darker than the ground. Optional reveal: each half (or each letter) rises out of its
// own clip mask with a skew that straightens as it lands. Text stays real (aria-label carries the name). No library;
// code ours (studied: fr-nikastern).

export const defaults = {
  fit: "solve-to-width", "fit-width-share": 0.96, "max-size": 260, "bleed-x": 0, // fit: solve-to-width | none
  case: "uppercase", tracking: -4, weight: 700, "line-height": 0.8,
  fill: "ink", "ink-colour": "#151111", "tone-half-colour": "#D32116", "half-tone": false, // fill: ink | outline | tone
  "split-halves": "one-word", drop: 1.15, "phone-stack": true, // one-word | two-columns
  animation: "none", "rise-skew": -16, "rise-time": 1.1, stagger: 60, // none | mask-rise | letter-stagger
};

export async function mount(el, knobs = {}) {
  const k = { ...defaults, ...knobs }, text = el.textContent.trim().replace(/\s+/g, " "), css = document.createElement("style"), cls = "wmb" + Math.random().toString(36).slice(2, 7);
  document.head.append(css); el.classList.add("wmb", cls); el.setAttribute("aria-label", el.getAttribute("aria-label") || text);
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let halves = [], played = false, io;
  function build() {
    const words = k["split-halves"] === "two-columns" ? [text.split(" ")[0], text.split(" ").slice(1).join(" ") || ""] : [text];
    el.innerHTML = words.map((w, i) => `<span class="wm-h wm-h${i}" aria-hidden="true"><span class="wm-clip"><span class="wm-lift">${k.animation === "letter-stagger" ? [...w].map((c) => `<span class="wm-c">${c === " " ? "&nbsp;" : c}</span>`).join("") : w}</span></span></span>`).join("");
    halves = [...el.querySelectorAll(".wm-lift")];
  }
  function style() {
    const two = k["split-halves"] === "two-columns", col = k.fill === "tone" ? k["tone-half-colour"] : k["ink-colour"];
    const fillCss = k.fill === "outline" ? `color:transparent;-webkit-text-stroke:max(1px,.012em) ${k["ink-colour"]}` : `color:${col}`;
    css.textContent = `.${cls}{display:${two ? "grid" : "block"};${two ? "grid-template-columns:1fr 1fr;" : ""}margin-inline:${-k["bleed-x"]}px;font-weight:${k.weight};line-height:${k["line-height"]};letter-spacing:${k.tracking / 100}em;${k.case === "uppercase" ? "text-transform:uppercase;" : ""}${fillCss};white-space:nowrap}
.${cls} .wm-h{display:block;min-width:0}.${cls} .wm-clip{display:inline-block;overflow:clip;padding:.04em .02em .02em;margin:-.04em -.02em -.02em;vertical-align:top}
.${cls} .wm-lift,.${cls} .wm-c{display:inline-block;transform-origin:0 100%}
${two ? `.${cls} .wm-h1{justify-self:end;margin-top:${k.drop}em${k["half-tone"] ? `;color:${k["tone-half-colour"]}` : ""}}` : ""}
${two && k["phone-stack"] ? `@media (max-width:640px){.${cls}{grid-template-columns:1fr}.${cls} .wm-h1{justify-self:start;margin-top:0}}` : ""}`;
  }
  function solve() {
    if (k.fit === "none") return (el.style.fontSize = "");
    el.style.fontSize = "100px";
    const stack = k["phone-stack"] && innerWidth <= 640, two = k["split-halves"] === "two-columns" && !stack;
    const W = el.clientWidth + 2 * k["bleed-x"], target = (two ? W / 2 : W) * k["fit-width-share"];
    const widest = Math.max(1, ...halves.map((h) => h.getBoundingClientRect().width));
    el.style.fontSize = Math.min(k["max-size"], 100 * target / widest).toFixed(2) + "px";
  }
  function play() {
    if (k.animation === "none" || reduced || played) return; played = true;
    const parts = k.animation === "letter-stagger" ? [...el.querySelectorAll(".wm-c")] : halves;
    parts.forEach((p, i) => p.animate([{ transform: `translateY(110%) skewX(${k["rise-skew"]}deg)` }, { transform: "none" }], { duration: k["rise-time"] * 1000, delay: i * k.stagger, easing: "cubic-bezier(.2,1.1,.3,1)", fill: "backwards" }));
  }
  function arm() {
    io?.disconnect(); played = false;
    if (k.animation === "none" || reduced) return;
    const pre = k.animation === "letter-stagger" ? [...el.querySelectorAll(".wm-c")] : halves; pre.forEach((p) => (p.style.transform = `translateY(110%) skewX(${k["rise-skew"]}deg)`));
    io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { pre.forEach((p) => (p.style.transform = "")); play(); io.disconnect(); } }, { threshold: .15 }); io.observe(el);
  }
  build(); style(); solve(); arm();
  document.fonts?.ready.then(solve);
  let lastW = 0; const ro = new ResizeObserver(() => { const w = el.clientWidth; if (Math.abs(w - lastW) > .5) { lastW = w; solve(); } }); ro.observe(el);
  return {
    ok: true, el, get size() { return parseFloat(el.style.fontSize); },
    replay() { played = false; play(); },
    update(n) { const re = ["split-halves", "animation"].some((x) => x in n && n[x] !== k[x]); Object.assign(k, n); if (re) build(); style(); solve(); if (re || "animation" in n) arm(); },
    destroy() { ro.disconnect(); io?.disconnect(); css.remove(); el.textContent = text; el.classList.remove("wmb", cls); },
  };
}
