// Card ring: pictures standing on a circle in 3D, the ring turning slowly, the far cards darker; it spins up into
// place and lifts away (from the website library's css-3d-card-ring / ring-spiral-card-carousel, on the film's clock).
//   await build(film, { tags: ["architecture"], n: 12, title: "Selected work" }, { at: 1, dur: 6 });
import { css, readTime } from "../../core/motion.js";

export const defaults = {
  srcs: [],                     // picture paths; [] picks from the photo catalogue by tags (placeholder only)
  tags: ["architecture"],
  n: 12,                        // cards on the ring (8-20)
  card: [300, 400],             // card size in px at 1080p
  radius: "auto",               // px at 1080p ("auto" = just enough for the cards to stand side by side)
  tilt: -10,                    // deg the ring leans towards us (negative = seen from a little above)
  turn: 0.25,                   // turns of the ring over its time on screen
  title: "",                    // a headline over the ring ("" for none)
  dur: 6,                       // s on screen
  y: 54,                        // the ring's centre, % of the frame height
  seed: 3,
};

css("card-ring", `
.cr{position:absolute;inset:0;perspective:calc(2200*var(--u));perspective-origin:50% 40%;overflow:hidden}
.cr-ring{position:absolute;left:50%;width:0;height:0;transform-style:preserve-3d}
.cr-card{position:absolute;left:calc(var(--cw)*-.5*var(--u));top:calc(var(--ch)*-.5*var(--u));width:calc(var(--cw)*var(--u));
  height:calc(var(--ch)*var(--u));border-radius:calc(14*var(--u));overflow:hidden;background:var(--surface);backface-visibility:visible}
.cr-card img{width:100%;height:100%;object-fit:cover;display:block}
.cr-title{position:absolute;left:0;right:0;top:calc(var(--safe-y)*1.6);text-align:center;font:600 calc(96*var(--u))/1 var(--font-display);
  letter-spacing:-.02em;z-index:2}`);

export async function build(film, knobs = {}, { at = film.tl.end, dur, parent = film.stage } = {}) {
  const k = { ...defaults, ...knobs, ...(dur != null ? { dur } : {}) }, tl = film.tl, u = film.h / 1080;
  let srcs = k.srcs;
  if (!srcs.length) {
    const { photos } = await import("../../../demo-kit/kit.js");
    srcs = (await photos({ n: k.n, tags: k.tags, w: k.card[0] * 2, h: k.card[1] * 2, seed: k.seed })).map(p => p.src);
  }
  const n = k.n, R = Math.min((k.radius === "auto" ? (k.card[0] * 1.12 * n) / (2 * Math.PI) : k.radius) * u, film.w * 0.62);
  const box = film.add(`<div class="cr">${k.title ? `<div class="cr-title"></div>` : ""}<div class="cr-ring" style="top:${k.y}%">
    ${Array.from({ length: n }, (_, i) => `<div class="cr-card" style="--cw:${k.card[0]};--ch:${k.card[1]}"><img src="${srcs[i % srcs.length]}" alt=""></div>`).join("")}
    </div></div>`, parent);
  const ring = box.querySelector(".cr-ring"), cards = [...ring.children], title = box.querySelector(".cr-title");
  if (title) title.textContent = k.title;
  film.show(box, at, at + k.dur);
  const spin = 0.9, out = 0.6;
  // the ring: it unfolds from a tight spin (radius grows, cards fade up), turns, then lifts away
  tl.fn((p, t) => {
    const s = Math.max(0, t - at), a = Math.min(1, s / spin), e = 1 - (1 - a) ** 4;
    const x = Math.max(0, (s - (k.dur - out)) / out), ex = x * x;
    const ang = -360 * k.turn * (s / k.dur) - 120 * (1 - e);
    ring.style.transform = `translateY(${-ex * 200 * u}px) rotateX(${k.tilt}deg) rotateY(${ang}deg)`;
    cards.forEach((c, i) => {
      const th = i * 360 / n;
      c.style.transform = `rotateY(${th}deg) translateZ(${R * (0.35 + 0.65 * e)}px)`;
      const facing = Math.cos((th + ang) * Math.PI / 180);          // 1 = facing us, -1 = the far side
      c.style.filter = `brightness(${(0.45 + 0.55 * (facing + 1) / 2).toFixed(3)})`;
      c.style.opacity = String(e * (1 - ex));
    });
  }, { at, dur: k.dur });
  let shown = at + spin;
  if (title) {
    tl.to(title, { opacity: [0, 1], y: [30 * u, 0] }, { at: at + 0.3, dur: 0.6 });
    tl.to(title, { opacity: 0 }, { at: at + k.dur - out, dur: 0.35, ease: "inCubic" });
    if (readTime(k.title.split(/\s+/).length) > k.dur - out - 0.9) console.warn(`card-ring: give "${k.title}" more dur to be read`);
    shown = at + 0.9;
  }
  return { end: at + k.dur, shown, el: box };
}
