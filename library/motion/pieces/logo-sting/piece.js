// Logo sting: a mark springs in through a round reveal, the wordmark slides out from behind it, a light sweeps
// across, and it all settles (or leaves). The mark is a library mark (marks() in the kit) or your own SVG/image.
//   const s = await build(film, { name: "Halden", mark: "monogram" }, { at: 0.2 });
import { css, readTime } from "../../core/motion.js";

export const defaults = {
  name: "Studio",               // the wordmark ("" for the mark alone)
  tagline: "",                  // a small line under it ("" for none)
  mark: "round",                // a marks() tag (round, angular, monogram, organic, letter, ring, star, arrow), a mark id,
                                // a path to an .svg/.png (e.g. "/film/assets/logo.svg"), or "" for no mark
  size: 180,                    // mark size in px at 1080p
  place: "center",
  sweep: true,                  // a band of light crosses the wordmark once it is out
  hold: "auto",                 // s shown before it leaves ("auto" = time to read; null keeps it)
  exit: "shrink",               // shrink | fade | none
};

css("logo-sting", `
.ls{display:flex;align-items:center;gap:calc(var(--ls-size)*.22*var(--u))}
.ls-mark{width:calc(var(--ls-size)*var(--u));height:calc(var(--ls-size)*var(--u));color:var(--accent);flex:none}
.ls-mark svg,.ls-mark img{width:100%;height:100%;display:block}
.ls-mark svg path{fill:currentColor}
.ls-text{display:flex;flex-direction:column;gap:calc(14*var(--u));overflow:hidden;position:relative}
.ls-name{font:600 calc(var(--ls-size)*.62*var(--u))/1 var(--font-display);letter-spacing:-.02em;white-space:nowrap;position:relative}
.ls-tag{font:500 calc(36*var(--u))/1.2 var(--font-body);color:var(--muted);letter-spacing:.06em}
.ls-sweep{position:absolute;inset:-20% auto -20% 0;width:30%;pointer-events:none;
  background:linear-gradient(100deg,transparent,rgba(255,255,255,.55),transparent);mix-blend-mode:overlay}`);

async function markHTML(mark) {
  if (!mark) return "";
  if (/\.(svg|png|webp|jpe?g)$/i.test(mark)) return `<img src="${mark}" alt="">`;
  const { marks } = await import("../../../demo-kit/kit.js");
  let m = (await marks({ ids: [mark] }))[0] || (await marks({ n: 1, tags: [mark] }))[0];
  return m ? m.svg() : "";
}

export async function build(film, knobs = {}, { at = film.tl.end, parent } = {}) {
  const k = { ...defaults, ...knobs }, tl = film.tl, u = film.h / 1080;
  const layer = film.layer(k.place, { parent });
  film.show(layer, at);                 // nothing of it shows before it starts
  const box = film.add(`<div class="ls" style="--ls-size:${k.size}">
    ${k.mark ? `<div class="ls-mark">${await markHTML(k.mark)}</div>` : ""}
    ${k.name ? `<div class="ls-text"><div class="ls-name"></div>${k.tagline ? `<div class="ls-tag"></div>` : ""}
      ${k.sweep ? `<div class="ls-sweep"></div>` : ""}</div>` : ""}</div>`, layer);
  const mark = box.querySelector(".ls-mark"), text = box.querySelector(".ls-text"),
    name = box.querySelector(".ls-name"), tag = box.querySelector(".ls-tag"), sweep = box.querySelector(".ls-sweep");
  if (name) name.textContent = k.name;
  if (tag) tag.textContent = k.tagline;

  let t = at;
  if (mark) {
    tl.to(mark, { scale: [0.4, 1], rotate: [-25, 0] }, { at: t, dur: 1.0, ease: "spring" });
    tl.to(mark, { circle: [0, 75] }, { at: t, dur: 0.6, ease: "outCubic" });
    t += 0.45;
  }
  if (text) {
    const w = k.size * 0.62 * Math.max(3, k.name.length) * 0.6 * u;     // about the wordmark's width
    tl.to(text, { inset: [[0, 100, 0, 0], [0, 0, 0, 0]] }, { at: t, dur: 0.7, ease: "outExpo" });
    tl.to(name, { x: [-w * 0.35, 0] }, { at: t, dur: 0.9, ease: "outExpo" });
    if (tag) tl.to(tag, { opacity: [0, 1], y: [16 * u, 0] }, { at: t + 0.35, dur: 0.5 });
    if (sweep) tl.set(sweep, { opacity: 0 }, { at: 0 });
    if (sweep) tl.to(sweep, { x: [-w * 0.5, w * 1.4], opacity: [1, 1] }, { at: t + 0.6, dur: 0.9, ease: "inOutCubic" });
    t += 0.9;
  }
  const shown = t;
  if (k.hold == null || k.exit === "none") return { end: t, shown, el: box, layer };
  const out = t + (k.hold === "auto" ? Math.max(1.4, readTime([k.name, k.tagline].join(" ").trim().split(/\s+/).length)) : k.hold);
  const end = k.exit === "fade" ? tl.to(box, { opacity: 0 }, { at: out, dur: 0.4, ease: "inCubic" })
    : tl.to(box, { scale: 0.85, opacity: 0 }, { at: out, dur: 0.45, ease: "inBack" });
  return { end, shown, el: box, layer };
}
