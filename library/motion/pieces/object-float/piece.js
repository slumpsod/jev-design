// Object float: a cut-out object (a product shot with no background) rises in with a soft shadow under it, hovers
// and turns a little while its name and a line about it slide out beside it. Pictures: your own cut-outs (PNG/WebP
// with transparency), or the library's cutouts() / inked() catalogues (CC0 photoscans and their inked drawings).
//   await build(film, { src: "/film/assets/bag.png", name: "Guji, washed", line: "Peach, jasmine, black tea" }, { at: 1 });
import { css, readTime } from "../../core/motion.js";

export const defaults = {
  src: "",                      // a cut-out picture path; "" picks from the catalogue below
  ids: ["camera_01"],           // catalogue ids; [] picks by tags (then name it to match what is picked)
  tags: ["retro"],
  pack: "cutouts",              // cutouts (photoreal) | inked (hand-inked drawings)
  name: "Camera 01",            // "" for no text (the object alone, centred)
  line: "",                     // a short line under the name ("" for none)
  kicker: "",                   // a small line above the name ("" for none)
  side: "right",                // which side of the object the text goes: right | left
  height: 640,                  // the object's height in px at 1080p
  turn: 6,                      // deg it rocks back and forth
  shadow: true,
  hold: "auto",                 // s after the text lands ("auto" = time to read; null keeps it)
  seed: 2,
};

css("object-float", `
.of{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;gap:calc(110*var(--u));padding:0 calc(var(--safe-x)*1.6)}
.of.left{flex-direction:row-reverse}
.of.tall{flex-direction:column;gap:calc(90*var(--u))}
.of.tall .of-text{text-align:center;align-items:center}
.of-obj{position:relative;height:calc(var(--of-h)*var(--u));display:flex;align-items:flex-end;justify-content:center}
.of-obj img{height:100%;width:auto;max-width:min(calc(900*var(--u)),100%);object-fit:contain;position:relative;z-index:1}
.of-shadow{position:absolute;bottom:calc(-34*var(--u));left:15%;right:15%;height:calc(46*var(--u));border-radius:50%;
  background:radial-gradient(closest-side,rgba(0,0,0,.45),transparent)}
.of-text{display:flex;flex-direction:column;gap:calc(18*var(--u));max-width:min(calc(720*var(--u)),100%)}
.of.left .of-text{text-align:right}
.of-kicker{font:600 calc(32*var(--u))/1 var(--font-body);letter-spacing:.14em;text-transform:uppercase;color:var(--accent)}
.of-name{font:600 calc(104*var(--u))/1 var(--font-display);letter-spacing:-.02em}
.of-line{font:400 calc(46*var(--u))/1.3 var(--font-body);color:var(--muted)}`);

export async function build(film, knobs = {}, { at = film.tl.end, parent = film.stage } = {}) {
  const k = { ...defaults, ...knobs }, tl = film.tl, u = film.h / 1080;
  let src = k.src;
  if (!src) {
    const kit = await import("../../../demo-kit/kit.js");
    const pick = await kit[k.pack === "inked" ? "inked" : "cutouts"]({ n: 1, ids: k.ids, tags: k.tags, seed: k.seed });
    if (!pick.length) throw new Error(`object-float: nothing in ${k.pack} for ids ${k.ids} / tags ${k.tags}`);
    src = pick[0].src;
  }
  const text = k.name || k.line || k.kicker;
  const tall = film.h > film.w;                              // vertical: the text goes under the object
  const oh = tall ? Math.min(k.height * u, film.h * 0.36) : k.height * u;
  const box = film.add(`<div class="of ${k.side === "left" ? "left" : ""} ${tall ? "tall" : ""}" style="--of-h:${(oh / u).toFixed(1)}">
    <div class="of-obj">${k.shadow ? `<div class="of-shadow"></div>` : ""}<img src="${src}" alt=""></div>
    ${text ? `<div class="of-text">${k.kicker ? `<div class="of-kicker"></div>` : ""}${k.name ? `<div class="of-name"></div>` : ""}${k.line ? `<div class="of-line"></div>` : ""}</div>` : ""}</div>`, parent);
  const obj = box.querySelector(".of-obj img"), sh = box.querySelector(".of-shadow"), parts = [...box.querySelectorAll(".of-text > *")];
  for (const [sel, v] of [[".of-kicker", k.kicker], [".of-name", k.name], [".of-line", k.line]]) { const e = box.querySelector(sel); if (e) e.textContent = v; }
  film.show(box, at);
  const dir = k.side === "left" ? -1 : 1;
  const dx = tall ? 0 : 1;
  tl.to(obj, { y: [260 * u, 0], opacity: [0, 1], rotate: [-dir * 10, 0] }, { at, dur: 1, ease: "outExpo" });
  if (sh) tl.to(sh, { opacity: [0, 1], scaleX: [0.4, 1] }, { at: at + 0.2, dur: 0.9, ease: "outCubic" });
  let shown = at + 1;
  if (parts.length) shown = tl.to(parts, { x: [-dir * 60 * u * dx, 0], y: [tall ? 30 * u : 0, 0], opacity: [0, 1] }, { at: at + 0.45, dur: 0.7, stagger: 0.12, ease: "outExpo" });
  const words = [k.kicker, k.name, k.line].join(" ").trim().split(/\s+/).filter(Boolean).length;
  const out = k.hold == null ? null : shown + (k.hold === "auto" ? readTime(Math.max(2, words)) : k.hold);
  // hover and rock, from the landing until it leaves (or a while, if it stays)
  const until = out ?? shown + 8, land = at + 1;
  tl.fn((p, t) => {
    if (t < land) return;
    const s = t - land, e = Math.min(1, s / 0.8);
    obj.style.translate = `0 ${(-Math.sin(s * 1.6) * 14 * u * e).toFixed(2)}px`;
    obj.style.rotate = `${(Math.sin(s * 0.9) * k.turn * 0.5 * e).toFixed(3)}deg`;
    if (sh) sh.style.scale = String(1 + Math.sin(s * 1.6) * 0.06 * e);
  }, { at: land, dur: until - land, grow: out != null });
  if (out == null) return { end: shown, shown, el: box };
  let end = tl.to(obj, { y: -80 * u, opacity: 0 }, { at: out, dur: 0.5, ease: "inCubic" });
  if (sh) tl.to(sh, { opacity: 0 }, { at: out, dur: 0.4, ease: "inCubic" });
  if (parts.length) end = Math.max(end, tl.to(parts, { x: dir * 40 * u * dx, opacity: 0 }, { at: out, dur: 0.35, stagger: 0.05, ease: "inCubic" }));
  return { end, shown, el: box };
}
