// library/features/dated-media-card-deck/feature.js
// Notes or insights as a row of equal cards: a picture across the head of each (here hung off the card's top-left so
// the plate starts lower and the date and tags sit beside the picture), one micro date line, one tags line, a title,
// and an arrow action link at the foot - the only focusable thing in the card. Hover grows the underline, nudges the
// arrow or scales the picture; cards scale in, staggered, when the deck enters. No library; code ours (studied:
// fr-mondragon4).

export const defaults = {
  cards: [], // [{ src, date, tags, title, href }]
  "cards-per-row": 3, gutter: 10, "card-ground": "#ffffff", "card-border": "none", // none | hairline
  "image-share": 0.64, "image-aspect": 1.34, "plate-drop": 52, "title-size": 1.6, "micro-size": 15, // image width share, w/h
  "action-label": "Read article", "arrow-glyph": "→", "underline-action": true, "hover-action": "underline-grows", // underline-grows | arrow-nudge | image-scale | none
  "arrow-nudge-px": 4, reveal: "scale-in", "reveal-stagger": 0.1, "date-format": "as-given", // scale-in | rise | none ; as-given | iso
};

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs }, css = document.createElement("style"), id = "dmc" + Math.random().toString(36).slice(2, 6);
  document.head.append(css); root.classList.add(id); const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const date = (d) => (k["date-format"] === "iso" && !isNaN(Date.parse(d)) ? new Date(d).toISOString().slice(0, 10) : d);
  function build() {
    root.innerHTML = k.cards.map((c) => `<article class="dmc-c"><div class="dmc-head"><div class="dmc-img">${c.src ? `<img src="${c.src}" alt="" loading="lazy">` : ""}</div><p class="dmc-m"><time>${date(c.date || "")}</time><span>${c.tags || ""}</span></p></div><h3 class="dmc-t">${c.title || ""}</h3><a class="dmc-a" href="${c.href || "#"}"><span aria-hidden="true">${k["arrow-glyph"]}</span> ${k["action-label"]}<span class="sr"> - ${c.title || ""}</span></a></article>`).join("");
  }
  function style() {
    const s = k["image-share"] * 100;
    css.textContent = `.${id}{display:grid;grid-template-columns:repeat(${k["cards-per-row"]},1fr);gap:${k.gutter}px}
.${id} .dmc-c{position:relative;display:flex;flex-direction:column;padding:0 60px 60px;margin-top:0;background:linear-gradient(${k["card-ground"]},${k["card-ground"]}) 0 ${k["plate-drop"]}px/100% calc(100% - ${k["plate-drop"]}px) no-repeat;${k["card-border"] === "hairline" ? "box-shadow:inset 0 0 0 1px rgba(0,0,0,.1);" : ""}}
.${id} .dmc-head{display:grid;grid-template-columns:${s}% 1fr;margin:0 -60px;align-items:end}
.${id} .dmc-img{aspect-ratio:${k["image-aspect"]};overflow:hidden;background:#ddd}.${id} .dmc-img img{width:100%;height:100%;object-fit:cover;display:block;transition:scale .6s cubic-bezier(.2,.8,.2,1)}
.${id} .dmc-m{display:grid;gap:18px;margin:0;padding:0 24px 0 34px;font-size:${k["micro-size"]}px;line-height:1.3}.${id} .dmc-m span{opacity:.55}
.${id} .dmc-t{margin:56px 0 0;font-size:${k["title-size"]}rem;font-weight:500;line-height:1.15;letter-spacing:-.02em;flex:1}
.${id} .dmc-a{align-self:flex-start;margin-top:100px;padding-bottom:10px;font-size:1.25rem;color:inherit;text-decoration:none;position:relative}
.${id} .dmc-a::after{content:"";position:absolute;left:0;right:0;bottom:0;height:1px;background:currentColor;${k["underline-action"] ? "" : "display:none;"}transform-origin:left;transition:transform .35s}
${k["hover-action"] === "underline-grows" ? `.${id} .dmc-a::after{transform:scaleX(.35)}.${id} .dmc-a:hover::after,.${id} .dmc-a:focus-visible::after{transform:none}` : ""}
${k["hover-action"] === "arrow-nudge" ? `.${id} .dmc-a span:first-child{display:inline-block;transition:translate .25s}.${id} .dmc-a:hover span:first-child{translate:${k["arrow-nudge-px"]}px 0}` : ""}
${k["hover-action"] === "image-scale" ? `.${id} .dmc-c:hover .dmc-img img{scale:1.06}` : ""}
.${id} .sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
@media (max-width:809px){.${id}{grid-template-columns:1fr}.${id} .dmc-c{padding:0 24px 30px}.${id} .dmc-head{margin:0 -24px}.${id} .dmc-t{margin-top:30px}.${id} .dmc-a{margin-top:30px}}`;
  }
  build(); style();
  let io;
  if (k.reveal !== "none" && !reduced) {
    const cs = [...root.children]; cs.forEach((c) => (c.style.opacity = 0));
    io = new IntersectionObserver((es) => es.forEach((e) => { if (!e.isIntersecting) return; const i = cs.indexOf(e.target); e.target.style.opacity = ""; e.target.animate(k.reveal === "rise" ? [{ opacity: 0, translate: "0 40px" }, { opacity: 1, translate: "0 0" }] : [{ opacity: 0, scale: .9 }, { opacity: 1, scale: 1 }], { duration: 700, delay: (i % k["cards-per-row"]) * k["reveal-stagger"] * 1000, easing: "cubic-bezier(.2,.8,.2,1)", fill: "backwards" }); io.unobserve(e.target); }), { threshold: .15 });
    cs.forEach((c) => io.observe(c));
  }
  return { ok: true, update(n) { const re = "cards" in n || "action-label" in n || "arrow-glyph" in n || "date-format" in n; Object.assign(k, n); if (re) build(); style(); }, destroy() { io?.disconnect(); css.remove(); root.classList.remove(id); } };
}
