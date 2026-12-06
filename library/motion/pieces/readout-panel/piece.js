// Readout panel: a hairline-ruled panel of labels and values, like an instrument's spec sheet: the frame draws, each
// row's rule runs out, its label appears and its value counts up (numbers) or types in (text). From the website
// library's parameter-readout-panel and micro-data-columns.
//   await build(film, { title: "Guji, washed", rows: [["Altitude", "2,100 m"], ["Process", "Washed"], ["Roast", "Light"]] }, { at: 1 });
import { css, readTime } from "../../core/motion.js";

export const defaults = {
  title: "Specification",       // "" for none
  code: "",                     // a small code in the corner, e.g. "No. 04" ("" for none)
  rows: [["Frame rate", "30 fps"], ["Resolution", "1920 × 1080"], ["Pieces", "34"], ["Render", "8 s"]],
  width: 900,                   // px at 1080p
  place: "center",
  mono: true,                   // values in a monospace face
  pace: 0.35,                   // s between rows
  hold: "auto",
};

css("readout-panel", `
.rp{position:relative;padding:calc(40*var(--u)) calc(48*var(--u));text-align:left}
.rp-frame{position:absolute;inset:0;width:100%;height:100%;overflow:visible}
.rp-frame rect{fill:none;stroke:var(--ink);stroke-width:2}
.rp-head{display:flex;justify-content:space-between;align-items:baseline;margin-bottom:calc(26*var(--u))}
.rp-title{font:600 calc(64*var(--u))/1 var(--font-display);letter-spacing:-.01em}
.rp-code{font:500 calc(34*var(--u))/1 ui-monospace,Consolas,monospace;color:var(--accent)}
.rp-row{position:relative;display:flex;justify-content:space-between;align-items:baseline;padding:calc(20*var(--u)) 0}
.rp-rule{position:absolute;left:0;right:0;top:0;height:2px;background:var(--line);transform-origin:0 50%}
.rp-label{font:500 calc(40*var(--u))/1 var(--font-body);color:var(--muted)}
.rp-val{font:600 calc(44*var(--u))/1 var(--font-body);white-space:pre}
.rp.mono .rp-val{font-family:ui-monospace,"Cascadia Mono",Consolas,Menlo,monospace;font-weight:500}`);

export async function build(film, knobs = {}, { at = film.tl.end, parent } = {}) {
  const k = { ...defaults, ...knobs }, tl = film.tl, u = film.h / 1080;
  const layer = parent || film.layer(k.place);
  const width = Math.min(k.width * u, film.w - 2 * 1.6 * Math.round(film.w * 0.05));     // a vertical film is narrower than its --u suggests
  const box = film.add(`<div class="rp ${k.mono ? "mono" : ""}" style="width:${width.toFixed(1)}px">
    <svg class="rp-frame" preserveAspectRatio="none"><rect x="1" y="1" width="calc(100% - 2px)" height="calc(100% - 2px)"/></svg>
    ${k.title || k.code ? `<div class="rp-head"><div class="rp-title"></div><div class="rp-code"></div></div>` : ""}
    ${k.rows.map(() => `<div class="rp-row"><div class="rp-rule"></div><div class="rp-label"></div><div class="rp-val"></div></div>`).join("")}</div>`, layer);
  const rect = box.querySelector("rect");
  const title = box.querySelector(".rp-title"), code = box.querySelector(".rp-code"), rows = [...box.querySelectorAll(".rp-row")];
  if (title) title.textContent = k.title;
  if (code) code.textContent = k.code;
  film.show(box, at);
  tl.to(rect, { draw: [0, 1] }, { at, dur: 0.9, ease: "inOutCubic" });
  if (title) tl.to(title, { opacity: [0, 1], y: [16 * u, 0] }, { at: at + 0.3, dur: 0.5 });
  if (code) tl.to(code, { opacity: [0, 1] }, { at: at + 0.5, dur: 0.4 });
  let t = at + 0.55;
  rows.forEach((row, i) => {
    const [label, val] = k.rows[i], [rule, lab, v] = row.children;
    lab.textContent = label;
    tl.to(rule, { scaleX: [0, 1] }, { at: t, dur: 0.5, ease: "outCubic" });
    tl.to(lab, { opacity: [0, 1], x: [-14 * u, 0] }, { at: t + 0.1, dur: 0.4 });
    const m = String(val).match(/^([^\d-]*)(-?[\d,]*\.?\d+)(.*)$/);
    if (m) {        // a number: count up to it, keeping its prefix, separators, decimals and unit
      const num = +m[2].replace(/,/g, ""), dec = (m[2].split(".")[1] || "").length;
      v.textContent = val;
      v.style.minWidth = v.offsetWidth + "px"; v.style.textAlign = "right";
      tl.to(v, { count: [0, num], opacity: [0, 1] }, { at: t + 0.15, dur: 0.8, ease: "outQuart",
        format: { decimals: dec, prefix: m[1], suffix: m[3], sep: m[2].includes(",") ? "," : "" } });
    } else {        // text: types in
      const s = String(val);
      v.textContent = s; v.style.minWidth = v.offsetWidth + "px"; v.style.textAlign = "right"; v.textContent = "";
      tl.fn((p) => { v.textContent = s.slice(0, Math.round(p * s.length)); }, { at: t + 0.15, dur: Math.min(0.8, 0.04 * s.length + 0.1) });
    }
    t += k.pace;
  });
  rect.setAttribute("width", box.offsetWidth - 2); rect.setAttribute("height", box.offsetHeight - 2);   // now its rows are filled
  const shown = t - k.pace + 0.95;
  if (k.hold == null) return { end: shown, shown, el: box };
  const words = [k.title, ...k.rows.flat()].join(" ").split(/\s+/).filter(Boolean).length;
  const out = shown + (k.hold === "auto" ? readTime(words) : k.hold);
  const end = tl.to(box, { opacity: 0, y: -24 * u }, { at: out, dur: 0.4, ease: "inCubic" });
  return { end, shown, el: box };
}
