// Shape reveal: a picture arrives through a shaped hole instead of a fade (an ellipse rising from the bottom edge, an
// organic blob, a diamond, or vertical bars), then pushes in slowly like photo-push. From the website library's
// clip-path-wipe-reveal and blob-reveal.
//   const s = await build(film, { src: "/film/assets/shop.jpg", shape: "blob", caption: "Open every day" }, { at: 2, dur: 5 });
import { css, readTime } from "../../core/motion.js";

export const defaults = {
  src: "",                      // a picture path; "" picks from the photo catalogue by tags (placeholder only)
  tags: ["interior"],
  seed: 1,
  shape: "ellipse",             // ellipse: grows up from the bottom edge | blob: an organic hole opening | diamond | bars
  bars: 6,                      // how many bars (shape bars)
  reveal: 1.1,                  // s the reveal takes
  push: 0.08,                   // how far it zooms in over its time
  dur: 5,                       // s on screen
  caption: "",                  // "" for none
  fadeOut: 0.5,
};

css("shape-reveal", `
.sr{position:absolute;inset:0;overflow:hidden}
.sr-pic{position:absolute;inset:0;background-size:cover;background-position:center}
.sr-shade{position:absolute;inset:0;background:linear-gradient(to top,rgba(0,0,0,.45),transparent 55%)}
.sr-cap{position:absolute;left:calc(var(--safe-x)*1.6);right:calc(var(--safe-x)*1.6);bottom:calc(var(--safe-y)*1.6);
  font:600 calc(76*var(--u))/1.05 var(--font-display);color:#fff;letter-spacing:-.01em;max-width:calc(1200*var(--u))}`);

const BLOB = "M50 2C70 1 93 15 97 38C101 60 88 77 72 89C56 101 31 100 16 86C2 73-3 51 6 33C14 16 31 3 50 2Z";

export async function build(film, knobs = {}, { at = film.tl.end, dur, parent = film.stage } = {}) {
  const k = { ...defaults, ...knobs, ...(dur != null ? { dur } : {}) }, tl = film.tl, u = film.h / 1080;
  let src = k.src;
  if (!src) {
    const { photos } = await import("../../../demo-kit/kit.js");
    src = (await photos({ n: 1, tags: k.tags, orientation: "landscape", w: film.w, h: film.h, seed: k.seed }))[0]?.src;
  }
  const img = new Image(); img.src = src; film.waits.push(img.decode().catch(() => {}));
  const nb = k.shape === "bars" ? k.bars : 1;
  const box = film.add(`<div class="sr">${Array.from({ length: nb }, () => `<div class="sr-pic" style="background-image:url('${src}')"></div>`).join("")}
    ${k.caption ? `<div class="sr-shade"></div><div class="sr-cap"></div>` : ""}</div>`, parent);
  const pics = [...box.querySelectorAll(".sr-pic")], cap = box.querySelector(".sr-cap"), shade = box.querySelector(".sr-shade");
  if (cap) cap.textContent = k.caption;
  film.show(box, at, at + k.dur);
  const R = k.reveal, end = at + k.dur;
  if (k.shape === "bars") {
    pics.forEach((p, i) => {
      const l = i * 100 / nb, r = 100 - (i + 1) * 100 / nb;
      tl.to(p, { inset: [[100, r - 0.05, 0, l - 0.05], [0, r - 0.05, 0, l - 0.05]] }, { at: at + i * (R * 0.4 / nb), dur: R * 0.6, ease: "outExpo" });
    });
  } else {
    const p = pics[0];
    tl.fn((q, t) => {
      const e = Math.max(0, Math.min(1, (t - at) / R)), s = 1 - (1 - e) ** 4;
      if (k.shape === "blob") {
        p.style.webkitMaskImage = p.style.maskImage = `url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><path d='${BLOB}' transform='rotate(${(1 - s) * 70} 50 50)'/></svg>")`;
        p.style.maskRepeat = p.style.webkitMaskRepeat = "no-repeat";
        p.style.maskPosition = p.style.webkitMaskPosition = "50% 50%";
        const sz = s >= 1 ? "auto" : `${s * 260}vmax ${s * 260}vmax`;
        p.style.maskSize = p.style.webkitMaskSize = sz;
        if (s >= 1) p.style.maskImage = p.style.webkitMaskImage = "none";
      } else if (k.shape === "diamond") {
        const r = s * 101;
        p.style.clipPath = `polygon(50% ${50 - r}%, ${50 + r}% 50%, 50% ${50 + r}%, ${50 - r}% 50%)`;
      } else {
        p.style.clipPath = `ellipse(${20 + s * 100}% ${s * 160}% at 50% 100%)`;
      }
    }, { at, dur: R });
  }
  tl.to(pics, { scale: [1.04 + k.push * 0.3, 1.04 + k.push] }, { at, dur: k.dur, ease: "linear" });
  let shown = at + R;
  if (cap) {
    tl.to(shade, { opacity: [0, 1] }, { at: at + R * 0.6, dur: 0.5, ease: "linear" });
    shown = tl.to(cap, { opacity: [0, 1], y: [40 * u, 0] }, { at: at + R * 0.7, dur: 0.7, ease: "outExpo" });
    const need = readTime(k.caption.split(/\s+/).length);
    if (shown + need > end - k.fadeOut) console.warn(`shape-reveal: "${k.caption}" needs about ${need} s to read; give it more dur`);
  }
  if (k.fadeOut) tl.to(box, { opacity: [1, 0] }, { at: end - k.fadeOut, dur: k.fadeOut, ease: "linear" });
  return { end, shown, el: box };
}
