// library/features/edge-dissolve-ticker-strip/feature.js
// One band of small cards sliding sideways through a page-wide window, and the ends are not hard crops: a gradient plate
// the colour of the ground covers each end (or a mask fades them), so cards dissolve in and out. The row is the items
// twice, translated by one set's width on a clock (or by scroll); cards first arrive with a small slide, staggered.
// Pauses off screen and on hover; reduced motion parks it. No library; code ours (studied: fr-mondragon4).

export const defaults = {
  items: [], // [{ src, title, note }] or leave the root's own children
  "item-width": 280, "item-height": 180, "item-gap": 20, "item-style": "image-card", // image-card | text-card
  "travel-speed": 30, direction: "right", drive: "clock", "hover-slow": 0.25, // px/s ; right | left ; clock | scroll-linked
  "fade-ends": "both", "fade-width": 14, "fade-colour": "#f4f4f4", "fade-technique": "overlay-plates", // both | left | right | none ; overlay-plates | mask-image
  "entrance-offset": 20, "entrance-time": 0.5, "entrance-stagger": 0.08, "item-ground": "#ffffff", "item-radius": 0, "hover-lift": false, "pause-offscreen": true,
};

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs }, css = document.createElement("style"), id = "eds" + Math.random().toString(36).slice(2, 6), ac = new AbortController();
  document.head.append(css); root.classList.add(id); const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const own = k.items.length ? null : [...root.children].map((c) => c.outerHTML);
  const card = (it) => k["item-style"] === "text-card" ? `<li class="eds-i"><p class="eds-t">${it.title || ""}</p><p class="eds-n">${it.note || ""}</p></li>` : `<li class="eds-i">${it.src ? `<img src="${it.src}" alt="" loading="lazy" draggable="false">` : ""}${it.title ? `<p class="eds-t">${it.title}</p>` : ""}${it.note ? `<p class="eds-n">${it.note}</p>` : ""}</li>`;
  const set = own ? own.join("") : k.items.map(card).join("");
  root.innerHTML = `<div class="eds-win"><ul class="eds-row">${set}</ul><ul class="eds-row" aria-hidden="true">${set}</ul></div><i class="eds-f eds-l" aria-hidden="true"></i><i class="eds-f eds-r" aria-hidden="true"></i>`;
  const win = root.querySelector(".eds-win"), rows = [...root.querySelectorAll(".eds-row")];
  function style() {
    const fw = k["fade-width"], fl = k["fade-ends"] === "both" || k["fade-ends"] === "left", fr = k["fade-ends"] === "both" || k["fade-ends"] === "right", mask = k["fade-technique"] === "mask-image" && k["fade-ends"] !== "none";
    css.textContent = `.${id}{position:relative;overflow:clip}.${id} .eds-win{display:flex;width:max-content;gap:${k["item-gap"]}px;will-change:transform;${mask ? `-webkit-mask:linear-gradient(90deg,${fl ? "transparent" : "#000"},#000 ${fw}%,#000 ${100 - fw}%,${fr ? "transparent" : "#000"});` : ""}}
.${id} .eds-row{display:flex;gap:${k["item-gap"]}px;list-style:none;margin:0;padding:0}
.${id} .eds-i{flex:none;width:${k["item-width"]}px;min-height:${k["item-height"]}px;background:${k["item-ground"]};border-radius:${k["item-radius"]}px;overflow:hidden;box-sizing:border-box;${k["hover-lift"] ? "transition:translate .25s;" : ""}}
${k["hover-lift"] ? `.${id} .eds-i:hover{translate:0 -6px}` : ""}
.${id} .eds-i img{display:block;width:100%;height:${k["item-height"]}px;object-fit:cover}.${id} .eds-t{margin:12px 14px 2px;font-size:15px}.${id} .eds-n{margin:0 14px 14px;font-size:13px;opacity:.6}
.${id} .eds-f{position:absolute;top:0;bottom:0;width:${fw}%;pointer-events:none;z-index:1;display:${k["fade-technique"] === "overlay-plates" ? "block" : "none"}}
.${id} .eds-l{left:0;background:linear-gradient(90deg,${k["fade-colour"]},transparent);${fl ? "" : "display:none"}}.${id} .eds-r{right:0;background:linear-gradient(270deg,${k["fade-colour"]},transparent);${fr ? "" : "display:none"}}`;
  }
  style();
  let x = 0, raf = 0, last = performance.now(), visible = true, hover = false, setW = 0;
  const measure = () => { setW = rows[0].getBoundingClientRect().width + k["item-gap"]; };
  function frame(now) {
    raf = 0; const dt = Math.min(.05, (now - last) / 1000); last = now; if (!setW) measure();
    if (k.drive === "scroll-linked") x = -(scrollY * k["travel-speed"] / 100);
    else x += (k.direction === "right" ? 1 : -1) * k["travel-speed"] * (hover ? k["hover-slow"] : 1) * dt;
    const w = setW || 1, m = ((x % w) + w) % w; win.style.transform = `translate3d(${(-w + m).toFixed(2)}px,0,0)`;
    if (visible && !reduced) raf = requestAnimationFrame(frame);
  }
  const kick = () => { if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); } };
  root.addEventListener("pointerenter", () => (hover = true), { signal: ac.signal }); root.addEventListener("pointerleave", () => (hover = false), { signal: ac.signal });
  addEventListener("resize", measure, { signal: ac.signal, passive: true });
  let io; io = new IntersectionObserver(([e]) => { visible = !k["pause-offscreen"] || e.isIntersecting; if (e.isIntersecting && !root.dataset.in) { root.dataset.in = 1; if (!reduced) root.querySelectorAll(".eds-row:first-child .eds-i").forEach((c, i) => c.animate([{ opacity: 0, translate: `-${k["entrance-offset"]}px 0` }, { opacity: 1, translate: "0 0" }], { duration: k["entrance-time"] * 1000, delay: i * k["entrance-stagger"] * 1000, easing: "ease-out", fill: "backwards" })); } if (visible) kick(); }); io.observe(root);
  document.fonts?.ready.then(measure); measure(); frame(performance.now());
  return { ok: true, get offset() { return x; }, update(n) { Object.assign(k, n); style(); measure(); kick(); }, destroy() { ac.abort(); io.disconnect(); cancelAnimationFrame(raf); css.remove(); root.classList.remove(id); } };
}
