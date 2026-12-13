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
  layout: "beside",             // beside: the mark left of the name | stacked: the mark above the name, all centred |
                                // name: the name alone, big (the mark, if any, small above it)
  reveal: "spring",             // how the name arrives: spring: it slides out from behind the mark | decode: it decodes
                                // out of random letters (tech, data, audio) | letters: letters drop in from a blur, one by
                                // one (calm, premium) | split: it opens from a hairline, top and bottom halves parting (bold)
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
.ls.stacked,.ls.name{flex-direction:column;text-align:center}
.ls.stacked .ls-text,.ls.name .ls-text{align-items:center}
.ls.name .ls-mark{width:calc(var(--ls-size)*.45*var(--u));height:calc(var(--ls-size)*.45*var(--u))}
.ls.name .ls-name{font-size:calc(var(--ls-size)*.95*var(--u))}
.ls-hair{position:absolute;left:0;right:0;top:50%;height:2px;margin-top:-1px;background:var(--accent)}
.ls-dec{color:var(--accent)}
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
  const box = film.add(`<div class="ls ${k.layout}" style="--ls-size:${k.size}">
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
    if (k.reveal === "decode") {
      const N = k.name, G = "ABCDEFGHJKLMNPQRSTUVWXYZ0123456789#%&*+=/<>", d = Math.max(0.8, N.length * 0.09);
      const esc = c => c === "<" ? "&lt;" : c === "&" ? "&amp;" : c === ">" ? "&gt;" : c;
      const t0 = t, STEP = 2 / 30;    // t moves on below: the callback needs the start; letters change every 2 frames
      // hold the name's box at its final width, so the random letters (often wider) don't shove it about
      const fw = name.getBoundingClientRect().width * film.w / film.stage.getBoundingClientRect().width;
      Object.assign(name.style, { width: fw + "px", textAlign: "left", overflow: "visible" });
      tl.fn((_, ft) => {
        if (ft < t0) { name.textContent = ""; return; }
        // everything changes on one grid of steps, each a cut (below), so motion blur never blends two sets of letters
        const step = Math.floor((ft - t0) / STEP + 1e-6), done = Math.floor(N.length * Math.min(1, step * STEP / d));
        let rest = "";
        for (let i = done; i < N.length; i++) rest += N[i] === " " ? " " : esc(G[(i * 7 + step * 13) % G.length]);
        name.innerHTML = N.slice(0, done).split("").map(esc).join("") + (rest ? `<span class="ls-dec" data-check-ignore="timing">${rest}</span>` : "");
      }, { at: 0, dur: t0 + d + 0.05 });
      for (let i = 0; i * STEP <= d + STEP; i++) film.cut(t0 + i * STEP, { sync: false });
      tl.to(name, { opacity: [0, 1] }, { at: t, dur: 0.15 });
      t += d - 0.9;
    } else if (k.reveal === "letters") {
      const parts = film.split(name, "chars");
      const e = tl.to(parts, { y: [-0.3 * k.size * u, 0], opacity: [0, 1], blur: [12, 0] }, { at: t, dur: 0.7, stagger: 0.045, ease: "outCubic" });
      t = e - 0.9;
    } else if (k.reveal === "split") {
      const hair = film.add(`<div class="ls-hair"></div>`, text);
      tl.to(hair, { scaleX: [0, 1] }, { at: t, dur: 0.45, ease: "outExpo" });
      tl.to(name, { inset: [[50, 0, 50, 0], [0, 0, 0, 0]] }, { at: t + 0.3, dur: 0.6, ease: "outExpo" });
      tl.to(hair, { opacity: [1, 0] }, { at: t + 0.55, dur: 0.35 });
      t += 0.15;
    } else {
      tl.to(text, { inset: [[0, 100, 0, 0], [0, 0, 0, 0]] }, { at: t, dur: 0.7, ease: "outExpo" });
      tl.to(name, { x: [-w * 0.35, 0] }, { at: t, dur: 0.9, ease: "outExpo" });
    }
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
