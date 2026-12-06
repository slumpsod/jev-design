// Lower third: a name and a role in the bottom corner, over footage or a scene. An accent bar grows, the two lines
// slide out of it, it holds, and wipes away.
//   await build(film, { name: "Ana Ruiz", role: "Head of design, Halden" }, { at: 2 });
import { css, readTime, below } from "../../core/motion.js";

export const defaults = {
  name: "Ana Ruiz",
  role: "Head of design",
  place: "bottom-left",         // bottom-left | bottom-right | top-left | top-right
  panel: true,                  // a surface-coloured plate behind the text (for busy footage)
  hold: "auto",                 // s shown ("auto" = time to read; null keeps it)
};

css("lower-third", `
.l3{display:flex;align-items:stretch;gap:calc(22*var(--u));padding:calc(22*var(--u)) calc(34*var(--u)) calc(22*var(--u)) calc(22*var(--u))}
.l3.has-panel{background:var(--surface)}
.l3-bar{width:calc(8*var(--u));background:var(--accent);flex:none;transform-origin:50% 100%}
.l3-text{display:flex;flex-direction:column;gap:calc(8*var(--u));text-align:left}
.l3-name{font:600 calc(58*var(--u))/1.05 var(--font-display);white-space:nowrap}
.l3-role{font:500 calc(36*var(--u))/1.2 var(--font-body);color:var(--muted);white-space:nowrap}
.l3-name,.l3-role{overflow:hidden}`);

export async function build(film, knobs = {}, { at = film.tl.end, parent } = {}) {
  const k = { ...defaults, ...knobs }, tl = film.tl, u = film.h / 1080;
  const layer = film.layer(k.place, { parent });
  film.show(layer, at);                 // nothing of it shows before it starts
  const box = film.add(`<div class="l3 ${k.panel ? "has-panel" : ""}"><div class="l3-bar"></div><div class="l3-text">
    <div class="l3-name"><span style="display:inline-block"></span></div><div class="l3-role"><span style="display:inline-block"></span></div></div></div>`, layer);
  const bar = box.querySelector(".l3-bar"), [n, r] = box.querySelectorAll(".l3-text span");
  n.textContent = k.name;
  r.textContent = k.role;
  const right = k.place.endsWith("right");
  tl.to(bar, { scaleY: [0, 1] }, { at, dur: 0.45, ease: "outExpo" });
  if (k.panel) tl.to(box, { inset: [[0, right ? 0 : 100, 0, right ? 100 : 0], [0, 0, 0, 0]] }, { at: at + 0.1, dur: 0.6, ease: "outExpo" });
  tl.to(n, { y: [below(n), 0] }, { at: at + 0.2, dur: 0.6, ease: "outExpo" });
  const shown = tl.to(r, { y: [below(r), 0] }, { at: at + 0.32, dur: 0.6, ease: "outExpo" });
  if (k.hold == null) return { end: shown, shown, el: box, layer };
  const out = shown + (k.hold === "auto" ? Math.max(2, readTime(`${k.name} ${k.role}`.split(/\s+/).length)) : k.hold);
  tl.to(n, { y: -below(n) }, { at: out, dur: 0.35, ease: "inCubic" });
  tl.to(r, { y: -below(r) }, { at: out, dur: 0.35, ease: "inCubic", stagger: 0.05 });
  const end = tl.to(box, { inset: [0, right ? 100 : 0, 0, right ? 0 : 100] }, { at: out + 0.15, dur: 0.4, ease: "inCubic" });
  return { end, shown, el: box, layer };
}
