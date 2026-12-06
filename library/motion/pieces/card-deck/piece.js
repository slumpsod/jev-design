// Card deck: two to four cards in a row (a picture, a small dated line, a title) that lift into place one after
// another, tipped back in 3D as they come; they hold, then drop away. From the website library's
// dated-media-card-deck and perspective-lift-appear.
//   await build(film, { cards: [{ kicker: "Spring", title: "Ethiopia Guji" }, { kicker: "Summer", title: "Kenya Nyeri" }] }, { at: 1 });
import { css, readTime } from "../../core/motion.js";

export const defaults = {
  heading: "",                  // a line above the row ("" for none)
  cards: [{ kicker: "01 · Brand", title: "A name people repeat" }, { kicker: "02 · Web", title: "A site that sells" },
          { kicker: "03 · Film", title: "A story in 30 seconds" }],   // each { kicker, title, src } (src: a picture path)
  tags: ["interior"],           // catalogue photos for cards without src (placeholder only)
  ratio: 0.75,                  // picture height / width
  width: 470,                   // card width in px at 1080p
  place: "center",
  stagger: 0.18,
  hold: "auto",
  seed: 4,
};

css("card-deck", `
.cd{display:flex;flex-direction:column;gap:calc(40*var(--u));align-items:inherit}
.cd-head{font:600 calc(70*var(--u))/1 var(--font-display);letter-spacing:-.015em}
.cd-row{display:flex;gap:calc(36*var(--u));perspective:calc(1600*var(--u))}
.cd-card{background:var(--surface);border-radius:calc(18*var(--u));overflow:hidden;text-align:left;
  transform-origin:50% 100%;transform:rotateX(calc(var(--rx,0)*1deg));box-shadow:0 calc(20*var(--u)) calc(50*var(--u)) rgba(0,0,0,.18)}
.cd.tall .cd-row{flex-direction:column;gap:calc(28*var(--u))}
.cd.tall .cd-card{display:flex;align-items:center;transform-origin:0 50%}
.cd.tall .cd-card img{width:40%;flex:none}
.cd-card img{width:100%;aspect-ratio:1/var(--cd-r);object-fit:cover;display:block}
.cd-body{padding:calc(26*var(--u)) calc(28*var(--u)) calc(30*var(--u));display:flex;flex-direction:column;gap:calc(12*var(--u))}
.cd-kicker{font:600 calc(32*var(--u))/1 var(--font-body);letter-spacing:.12em;text-transform:uppercase;color:var(--accent)}
.cd-title{font:600 calc(44*var(--u))/1.1 var(--font-display);letter-spacing:-.01em}`);

export async function build(film, knobs = {}, { at = film.tl.end, parent } = {}) {
  const k = { ...defaults, ...knobs }, tl = film.tl, u = film.h / 1080;
  const missing = k.cards.filter(c => !c.src).length;
  let pics = [];
  if (missing) {
    const { photos } = await import("../../../demo-kit/kit.js");
    pics = (await photos({ n: missing, tags: k.tags, w: k.width * 2, h: Math.round(k.width * 2 * k.ratio), seed: k.seed })).map(p => p.src);
  }
  let pi = 0;
  const layer = parent || film.layer(k.place);
  const n = k.cards.length, gap = 36 * u;
  const avail = film.w - 2 * 1.6 * Math.round(film.w * 0.05), tall = film.h > film.w;
  // a tall frame stacks the cards, picture beside text; a wide one sets them in a row that fits the frame
  const cw = tall ? avail : Math.min(k.width * u, (avail - gap * (n - 1)) / n);
  const box = film.add(`<div class="cd ${tall ? "tall" : ""}">${k.heading ? `<div class="cd-head"></div>` : ""}<div class="cd-row">
    ${k.cards.map(c => `<div class="cd-wrap"><div class="cd-card" style="width:${cw.toFixed(1)}px;--cd-r:${k.ratio}"><img src="${c.src || pics[pi++ % Math.max(1, pics.length)]}" alt="">
      <div class="cd-body">${c.kicker ? `<div class="cd-kicker"></div>` : ""}<div class="cd-title"></div></div></div></div>`).join("")}</div></div>`, layer);
  const head = box.querySelector(".cd-head"), wraps = [...box.querySelectorAll(".cd-wrap")];
  if (head) head.textContent = k.heading;
  wraps.forEach((w, i) => {
    const ki = w.querySelector(".cd-kicker"); if (ki) ki.textContent = k.cards[i].kicker;
    w.querySelector(".cd-title").textContent = k.cards[i].title;
  });
  film.show(box, at);
  let t = at;
  if (head) { tl.to(head, { opacity: [0, 1], y: [24 * u, 0] }, { at, dur: 0.6 }); t += 0.3; }
  const cards = wraps.map(w => w.firstElementChild);
  tl.to(wraps, { y: [160 * u, 0], opacity: [0, 1] }, { at: t, dur: 0.9, stagger: k.stagger, ease: "outExpo" });
  const shown = tl.to(cards, { "--rx": [38, 0] }, { at: t, dur: 1, stagger: k.stagger, ease: "outCubic" });
  if (k.hold == null) return { end: shown, shown, el: box };
  const words = [k.heading, ...k.cards.map(c => `${c.kicker || ""} ${c.title}`)].join(" ").split(/\s+/).filter(Boolean).length;
  const out = shown + (k.hold === "auto" ? readTime(words) : k.hold);
  tl.to(cards, { "--rx": -20 }, { at: out, dur: 0.5, stagger: 0.06, ease: "inCubic" });
  let end = tl.to(wraps, { y: 120 * u, opacity: 0 }, { at: out, dur: 0.5, stagger: 0.06, ease: "inCubic" });
  if (head) end = Math.max(end, tl.to(head, { opacity: 0 }, { at: out, dur: 0.35 }));
  return { end, shown, el: box };
}
