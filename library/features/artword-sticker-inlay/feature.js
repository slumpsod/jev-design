// library/features/artword-sticker-inlay/feature.js
// Small die-cut accents stuck into a poster wordmark - in a counter, on a join, poking out past a stroke - so word and
// props overlap like a paste-up. Each accent is placed in percent of an anchor inside the word (the whole word, or a
// part another module exposes, e.g. a stretched glyph's bottom [data-glyph="5"] [data-part="bot"]) and sized in cqw of
// the word box, so it travels with that part and runs past its cell. Optional jitter and a springy entrance.
// No library; code ours (studied: fr-juicylads).

export const defaults = {
  accents: [], // [{ src, at: "css selector inside the word, or empty for the word", x: 50, y: 50, size: 6, rot: 0, alt: "" }]
  "accent-count": 3, "accent-rotation": 6, "accent-place": "authored", "accent-overflow": true, // authored | random-jitter
  "accent-blend": "normal", "z-above-wordmark": 1, entrance: "spring-in", "entrance-stagger": 120, shadow: true, "counter-scale-y": 1, // undo a squash/stretch on the word (1 / its scaleY)
  // none | spring-in | rise
};

export async function mount(word, knobs = {}) {
  const k = { ...defaults, ...knobs }, css = document.createElement("style"), id = "asi" + Math.random().toString(36).slice(2, 6);
  document.head.append(css); word.classList.add(id); if (getComputedStyle(word).containerType === "normal") word.style.containerType = "inline-size";
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let els = [];
  function place() {
    els.forEach((e) => e.remove()); els = [];
    k.accents.slice(0, k["accent-count"]).forEach((a, i) => {
      const host = (a.at && word.querySelector(a.at)) || word; if (getComputedStyle(host).position === "static") host.style.position = "relative";
      const j = k["accent-place"] === "random-jitter" ? () => (Math.random() - .5) * 8 : () => 0;
      const im = document.createElement("img"); im.className = `${id}-a`; im.src = a.src; im.alt = a.alt || ""; if (!a.alt) im.setAttribute("aria-hidden", "true"); im.draggable = false;
      const rot = (a.rot ?? (i % 2 ? 1 : -1) * k["accent-rotation"]) + j();
      im.style.cssText = `left:${a.x + j()}%;top:${a.y + j()}%;width:${a.size}cqw;--r:${rot}deg`;
      host.append(im); els.push(im);
      if (k.entrance !== "none" && !reduced) im.animate(k.entrance === "rise" ? [{ opacity: 0, translate: "-50% 30%" }, { opacity: 1, translate: "-50% -50%" }] : [{ scale: 0, rotate: `${rot - 40}deg` }, { scale: 1.12, offset: .7 }, { scale: 1, rotate: `${rot}deg` }], { duration: 650, delay: 300 + i * k["entrance-stagger"], easing: "cubic-bezier(.3,1.4,.5,1)", fill: "backwards" });
    });
  }
  function style() {
    css.textContent = `.${id}-a{position:absolute;z-index:${k["z-above-wordmark"]};translate:-50% -50%;rotate:var(--r);transform:scaleY(${k["counter-scale-y"]});height:auto;max-width:none;pointer-events:none;user-select:none;mix-blend-mode:${k["accent-blend"]};${k.shadow ? "filter:drop-shadow(0 3px 0 rgba(0,0,0,.35));" : ""}}${k["accent-overflow"] ? "" : `.${id}{overflow:clip}`}`;
  }
  style(); place();
  return { ok: true, accents: () => els, update(n) { const re = ["accents", "accent-count", "accent-place", "accent-rotation", "entrance"].some((x) => x in n); Object.assign(k, n); style(); if (re) place(); }, destroy() { els.forEach((e) => e.remove()); css.remove(); word.classList.remove(id); } };
}
