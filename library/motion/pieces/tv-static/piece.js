// TV static: the frame fills with grey television snow and a slow rolling tracking band, then clears: an opening, or
// a transition between two scenes (cut at r.cover). From the website library's vcr-static-intro, drawn from the
// film's frame number (the same snow every render).
//   const s = await build(film, { dur: 1.2 }, { at: 0 });  film.show(firstScene, s.cover);
import { css, hash } from "../../core/motion.js";

export const defaults = {
  dur: 1.2,                     // s on screen
  fadeIn: 0.15, fadeOut: 0.35,  // s
  tint: "",                     // a colour laid over the snow ("" for plain grey; e.g. "var(--accent)")
  label: "",                    // a small on-screen-display word in a corner, e.g. "PLAY ▶" ("" for none)
  seed: 11,
};

css("tv-static", `.ts{position:absolute;inset:0;z-index:65;pointer-events:none;background:#111}
.ts canvas{position:absolute;inset:0;width:100%;height:100%;image-rendering:pixelated}
.ts-tint{position:absolute;inset:0;mix-blend-mode:multiply}
.ts-band{position:absolute;left:0;right:0;height:14%;background:linear-gradient(to bottom,transparent,rgba(255,255,255,.18) 40%,rgba(255,255,255,.3) 50%,transparent)}
.ts-osd{position:absolute;top:calc(var(--safe-y)*1.4);left:calc(var(--safe-x)*1.4);font:700 calc(54*var(--u))/1 ui-monospace,Consolas,monospace;
  color:#fff;letter-spacing:.06em;text-shadow:0 0 calc(10*var(--u)) rgba(255,255,255,.6)}`);

export async function build(film, knobs = {}, { at = film.tl.end, parent = film.stage } = {}) {
  const k = { ...defaults, ...knobs }, tl = film.tl;
  const W = 480, H = Math.round(480 * film.h / film.w);
  const box = film.add(`<div class="ts"><canvas width="${W}" height="${H}"></canvas>${k.tint ? `<div class="ts-tint" style="background:${k.tint}"></div>` : ""}
    <div class="ts-band"></div>${k.label ? `<div class="ts-osd" data-check-ignore="timing"></div>` : ""}</div>`, parent);
  const cv = box.querySelector("canvas"), cx = cv.getContext("2d"), band = box.querySelector(".ts-band"), osd = box.querySelector(".ts-osd");
  if (osd) osd.textContent = k.label;
  const img = cx.createImageData(W, H), d = img.data;
  film.show(box, at, at + k.dur);
  tl.fn((p, t) => {
    if (t < at || t >= at + k.dur) return;
    const f = Math.floor(t * film.fps);
    let s = (hash(f, 1, k.seed) * 4294967296) >>> 0;
    for (let i = 0; i < W * H; i++) {
      s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0;       // xorshift: fast, seeded by the frame
      const row = Math.floor(i / W), v = (s & 255) * (0.75 + 0.25 * Math.sin(row * 0.9 + f));
      d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = v; d[i * 4 + 3] = 255;
    }
    cx.putImageData(img, 0, 0);
    band.style.top = `${(((t - at) * 45 + hash(0, 2, k.seed) * 100) % 115) - 15}%`;
    if (osd) osd.style.opacity = Math.floor((t - at) / 0.4) % 2 ? "0.35" : "1";
  }, { at, dur: k.dur });
  if (k.fadeIn) tl.to(box, { opacity: [0, 1] }, { at, dur: k.fadeIn, ease: "linear" });
  if (k.fadeOut) tl.to(box, { opacity: [1, 0] }, { at: at + k.dur - k.fadeOut, dur: k.fadeOut, ease: "linear" });
  return { cover: at + k.fadeIn + 0.05, end: at + k.dur, el: box };
}
