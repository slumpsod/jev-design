// Bar chart: a title, then bars growing one after another with their values counting up, category labels under
// them, and one bar picked out in the accent colour. For 2-6 numbers the brief gave you.
//   await build(film, { title: "Cups a day", data: [{ label: "Mon", value: 120 }, { label: "Sat", value: 340 }], highlight: "Sat" }, { at: 1 });
import { css, readTime } from "../../core/motion.js";

export const defaults = {
  title: "Visitors who stay past the first screen",   // "" for none
  data: [{ label: "Before", value: 38 }, { label: "After", value: 71 }],
  suffix: "%", prefix: "", decimals: 0,
  highlight: "After",           // the label of the bar in the accent colour ("" for none: all bars ink-coloured)
  max: null,                    // what the full height means (null = the biggest value)
  direction: "vertical",        // vertical | horizontal
  place: "center",
  hold: "auto",
};

css("bar-chart", `
.bc{display:flex;flex-direction:column;gap:calc(46*var(--u));align-items:inherit;width:min(100%,calc(1400*var(--u)))}
.bc-title{font:600 calc(64*var(--u))/1.1 var(--font-display);letter-spacing:-.01em;margin:0;max-width:calc(1300*var(--u))}
.bc-plot{display:flex;align-items:flex-end;justify-content:center;gap:calc(48*var(--u));height:calc(500*var(--u));width:100%;border-bottom:calc(3*var(--u)) solid var(--line)}
.bc-col{display:flex;flex-direction:column;align-items:center;justify-content:flex-end;gap:calc(14*var(--u));height:100%;flex:1;max-width:calc(220*var(--u))}
.bc-val{font:600 calc(48*var(--u))/1 var(--font-display);font-variant-numeric:tabular-nums}
.bc-bar{width:100%;background:var(--muted);border-radius:calc(10*var(--u)) calc(10*var(--u)) 0 0;transform-origin:50% 100%}
.bc-col.hi .bc-bar{background:var(--accent)}.bc-col.hi .bc-val{color:var(--accent)}
.bc-labels{display:flex;justify-content:center;gap:calc(48*var(--u));width:100%;margin-top:calc(-28*var(--u))}
.bc-label{flex:1;max-width:calc(220*var(--u));text-align:center;font:500 calc(36*var(--u))/1.2 var(--font-body);color:var(--muted)}
.bc.h .bc-plot{flex-direction:column;align-items:stretch;height:auto;border:0;gap:calc(28*var(--u))}
.bc.h .bc-col{flex-direction:row;justify-content:flex-start;max-width:none;height:calc(70*var(--u))}
.bc.h .bc-bar{height:100%;flex:none;border-radius:0 calc(10*var(--u)) calc(10*var(--u)) 0;transform-origin:0 50%}
.bc.h .bc-label{flex:none;width:calc(360*var(--u));text-align:right;max-width:none}`);

export async function build(film, knobs = {}, { at = film.tl.end, parent } = {}) {
  const k = { ...defaults, ...knobs }, tl = film.tl, u = film.h / 1080;
  const layer = film.layer(k.place, { parent });
  film.show(layer, at);                 // nothing of it shows before it starts
  const H = k.direction === "horizontal";
  const max = k.max || Math.max(...k.data.map(d => d.value));
  const fmt = { decimals: k.decimals, prefix: k.prefix, suffix: k.suffix };
  const col = d => `<div class="bc-col ${d.label === k.highlight ? "hi" : ""}">${H ? `<div class="bc-label"></div>` : ""}
    ${H ? "" : `<div class="bc-val film-count"></div>`}<div class="bc-bar"></div>
    ${H ? `<div class="bc-val film-count"></div>` : ""}</div>`;
  const box = film.add(`<div class="bc ${H ? "h" : ""}">${k.title ? `<h2 class="bc-title"></h2>` : ""}
    <div class="bc-plot">${k.data.map(col).join("")}</div>
    ${H ? "" : `<div class="bc-labels">${k.data.map(() => `<div class="bc-label"></div>`).join("")}</div>`}</div>`, layer);
  if (k.title) box.querySelector(".bc-title").textContent = k.title;
  box.querySelectorAll(".bc-label").forEach((l, i) => l.textContent = k.data[i].label);
  let t = at;
  if (k.title) { tl.to(box.querySelector(".bc-title"), { opacity: [0, 1], y: [30 * u, 0] }, { at: t, dur: 0.6 }); t += 0.5; }
  tl.to(box.querySelectorAll(".bc-label"), { opacity: [0, 1] }, { at: t, dur: 0.5, stagger: 0.08 });
  const cols = [...box.querySelectorAll(".bc-col")];
  let shown = t;
  cols.forEach((c, i) => {
    const s = t + 0.2 + i * 0.25;
    // grow the bar's real size (not a scale), so the value next to it rides along with its end
    const full = (k.data[i].value / max) * (H ? 70 : 100);
    tl.to(c.querySelector(".bc-bar"), { [H ? "width" : "height"]: ["0%", full + "%"] }, { at: s, dur: 1.1, ease: "outQuart" });
    tl.to(c.querySelector(".bc-val"), { opacity: [0, 1] }, { at: s, dur: 0.3 });
    shown = Math.max(shown, tl.to(c.querySelector(".bc-val"), { count: [0, k.data[i].value] }, { at: s, dur: 1.1, ease: "outQuart", format: fmt }));
  });
  tl.to(box, { scale: [1, 1.02] }, { at, dur: shown - at + 6, ease: "linear", grow: false });
  if (k.hold == null) return { end: shown, shown, el: box, layer };
  const words = (k.title + " " + k.data.map(d => d.label).join(" ")).trim().split(/\s+/).length;
  const out = shown + (k.hold === "auto" ? Math.max(2, readTime(words) * 0.8) : k.hold);
  const end = tl.to(box, { opacity: 0, y: -30 * u }, { at: out, dur: 0.45, ease: "inCubic" });
  return { end, shown, el: box, layer };
}
