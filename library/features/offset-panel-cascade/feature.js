// library/features/offset-panel-cascade/feature.js
// A services list as a stack of printed slips: each row is one wide panel - a display-size name and one micro line,
// on alternating sides - shifted sideways from the row above and overlapping it, later rows on top. One row can be
// inverted into the page ink. Rows slide in from their own side when the list scrolls in. The markup stays a plain
// list in reading order; CSS does the displacement. No library; code ours (studied: fr-mondragon).

export const defaults = {
  targets: ":scope > *", offsets: "0, 9, 24, 9, 0, 16", "offset-unit": "%", overlap: 0.02, "row-height": 155,
  "display-size": 72, "micro-size": 13, "micro-placement": "alternate", "pad-x": 52, gap: 48, // alternate | after-name | before-name
  "invert-rows": "3", "ink-fill": "#1a1a1a", "ink-type": "#000000", "ground-type": "#f4f4f4", "row-fill": "#f2f2f2",
  radius: 4, rules: false, reveal: "slide", "reveal-order": "reading-order", "row-stagger": 90, "slide-distance": 80, // slide | fade | none ; reading-order | bottom-up
  "phone-collapse": "flush",
};

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs }, css = document.createElement("style"), id = "opc" + Math.random().toString(36).slice(2, 6);
  document.head.append(css); root.classList.add(id);
  const rows = [...root.querySelectorAll(k.targets)]; rows.forEach((r, i) => { r.classList.add("opc-row"); r.dataset.i = i; });
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  function style() {
    const off = String(k.offsets).split(",").map((s) => parseFloat(s) || 0), inv = String(k["invert-rows"]).split(",").map((s) => parseInt(s)).filter((n) => n >= 0);
    css.textContent = `.${id}{list-style:none;margin:0;padding:0;position:relative}
.${id} .opc-row{position:relative;display:flex;align-items:center;gap:${k.gap}px;width:max-content;max-width:calc(100% - var(--o,0%));box-sizing:border-box;height:${k["row-height"]}px;padding:0 ${k["pad-x"]}px;margin-left:var(--o,0%);margin-top:${-k.overlap * k["row-height"]}px;background:${k["row-fill"]};color:${k["ink-type"]};border-radius:${k.radius}px;${k.rules ? "box-shadow:inset 0 0 0 1px rgba(0,0,0,.12);" : ""}}
.${id} .opc-row:first-child{margin-top:0}
.${id} .opc-row > :first-child{margin:0;font-size:${k["display-size"]}px;line-height:1;white-space:nowrap}
.${id} .opc-row > :not(:first-child){margin:0;font-size:${k["micro-size"]}px;white-space:nowrap}
${k["micro-placement"] === "alternate" ? `.${id} .opc-row:nth-child(even){flex-direction:row-reverse}` : k["micro-placement"] === "before-name" ? `.${id} .opc-row{flex-direction:row-reverse}` : ""}
${rows.map((r, i) => `.${id} .opc-row[data-i="${i}"]{--o:${off[i % off.length]}${k["offset-unit"]};z-index:${i + 1}}`).join("")}
${inv.map((i) => `.${id} .opc-row[data-i="${i}"]{background:${k["ink-fill"]};color:${k["ground-type"]}}`).join("")}
@media (max-width:809px){.${id} .opc-row{${k["phone-collapse"] === "keep" ? "" : `--o:${k["phone-collapse"] === "flush" ? 0 : 8}px!important;`}width:100%;height:auto;min-height:${Math.round(k["row-height"] * .6)}px;padding:18px;flex-wrap:wrap;gap:6px 16px;flex-direction:column!important;align-items:flex-start}.${id} .opc-row > :first-child{font-size:${Math.round(k["display-size"] * .5)}px;white-space:normal}.${id} .opc-row > :not(:first-child){white-space:normal}}`;
  }
  style();
  let io;
  if (k.reveal !== "none" && !reduced) {
    const order = k["reveal-order"] === "bottom-up" ? [...rows].reverse() : rows;
    order.forEach((r, j) => { r.style.opacity = 0; r.dataset.j = j; });
    io = new IntersectionObserver((es) => es.forEach((e) => {
      if (!e.isIntersecting) return; const r = e.target, i = +r.dataset.i, j = +r.dataset.j, dx = (i % 2 ? 1 : -1) * k["slide-distance"];
      r.animate(k.reveal === "fade" ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 0, translate: `${dx}px 0` }, { opacity: 1, translate: "0 0" }], { duration: 750, delay: (j % 6) * k["row-stagger"], easing: "cubic-bezier(.2,.8,.2,1)", fill: "both" });
      r.style.opacity = ""; io.unobserve(r);
    }), { threshold: .2 });
    rows.forEach((r) => io.observe(r));
  }
  return { ok: true, rows, update(n) { Object.assign(k, n); style(); }, destroy() { io?.disconnect(); css.remove(); root.classList.remove(id); } };
}
