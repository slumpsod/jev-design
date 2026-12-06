// Film texture: a finish laid over the whole film: printed grain that changes every frame, optional scanlines and a
// soft vignette, a faint flicker. From the website library's generated-grain-tile and crt-glass-overlay. Build it
// LAST so it sits on top of everything; it runs to the end and doesn't make the film longer.
//   await build(film, { grain: 0.1, vignette: 0.35 });
import { css, hash } from "../../core/motion.js";

export const defaults = {
  grain: 0.08,                  // 0..0.25: how visible the grain is (0 = none)
  scanlines: 0,                 // 0..0.4: horizontal lines, a screen feel (0 = none)
  vignette: 0.3,                // 0..0.7: corners darkened (0 = none)
  flicker: 0,                   // 0..0.08: brightness wobble frame to frame (an old projector)
  from: 0, to: null,            // s it is shown (to: null = to the end)
  seed: 13,
};

css("film-texture", `.ft{position:absolute;inset:0;z-index:80;pointer-events:none}
.ft>div{position:absolute;inset:0}
.ft-grain{inset:-128px!important;mix-blend-mode:overlay;background-size:256px 256px}
.ft-scan{background:repeating-linear-gradient(to bottom,rgba(0,0,0,var(--ft-s)) 0,rgba(0,0,0,var(--ft-s)) calc(2*var(--u)),transparent calc(2*var(--u)),transparent calc(4*var(--u)))}
.ft-vig{background:radial-gradient(ellipse at center,transparent 45%,rgba(0,0,0,var(--ft-v)) 100%)}
.ft-flick{background:#000}`);

let tile;
function grainTile(seed) {            // one 256 px tile of noise, made once; each frame shows it from another offset
  if (tile) return tile;
  const c = document.createElement("canvas"); c.width = c.height = 256;
  const x = c.getContext("2d"), im = x.createImageData(256, 256);
  for (let i = 0; i < 256 * 256; i++) { const v = Math.floor(hash(i, 3, seed) * 255); im.data.set([v, v, v, 255], i * 4); }
  x.putImageData(im, 0, 0);
  return (tile = c.toDataURL());
}

export async function build(film, knobs = {}, { parent = film.stage } = {}) {
  const k = { ...defaults, ...knobs }, tl = film.tl;
  const box = film.add(`<div class="ft" style="--ft-s:${k.scanlines};--ft-v:${k.vignette}">
    ${k.grain ? `<div class="ft-grain" style="background-image:url(${grainTile(k.seed)});opacity:${k.grain * 2.2}"></div>` : ""}
    ${k.scanlines ? `<div class="ft-scan"></div>` : ""}${k.vignette ? `<div class="ft-vig"></div>` : ""}
    ${k.flicker ? `<div class="ft-flick"></div>` : ""}</div>`, parent);
  const grain = box.querySelector(".ft-grain"), flick = box.querySelector(".ft-flick");
  tl.fn((p, t) => {
    const f = Math.floor(t * film.fps);
    if (grain) grain.style.transform = `translate(${Math.floor(hash(f, 1, k.seed) * 128)}px, ${Math.floor(hash(f, 2, k.seed) * 128)}px)`;
    if (flick) flick.style.opacity = (hash(f, 5, k.seed) * k.flicker).toFixed(3);
  }, { at: 0, dur: Infinity, grow: false });
  film.show(box, k.from, k.to ?? undefined);
  return { end: k.from, el: box };
}
