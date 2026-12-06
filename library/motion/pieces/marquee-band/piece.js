// Marquee band: a band of repeated words sliding steadily across the frame, optionally slanted, optionally two bands
// crossing. For energy between scenes, a list of services, an event's name. Not for anything that must be read once.
//   await build(film, { text: "Coffee · Roastery · Antwerp", dur: 4 }, { at: 6 });
import { css } from "../../core/motion.js";

export const defaults = {
  text: "Motion · Titles · Stings · Explainers",
  dur: 4,                       // s on screen
  speed: 260,                   // px a second at 1080p
  angle: -6,                    // deg of slant (0 = level)
  y: 50,                        // where the band sits, % of the frame height
  size: 120,                    // px at 1080p
  cross: false,                 // a second band slanting the other way, moving the other way
  colours: ["var(--accent)", "var(--on-accent)"],   // band, text
  fadeIn: 0.3, fadeOut: 0.3,
};

css("marquee-band", `
.mb{position:absolute;inset:0;pointer-events:none;z-index:4}
.mb-band{position:absolute;left:-20%;width:140%;white-space:nowrap;overflow:hidden;padding:calc(18*var(--u)) 0}
.mb-run{display:inline-block;font:600 calc(var(--mb-size)*var(--u))/1 var(--font-display);letter-spacing:-.01em}`);

export async function build(film, knobs = {}, { at = film.tl.end, parent = film.stage } = {}) {
  const k = { ...defaults, ...knobs }, tl = film.tl, u = film.h / 1080;
  const box = film.add(`<div class="mb" data-check-ignore="all" style="--mb-size:${k.size}"></div>`, parent);
  const band = (angle, dir, bg, fg) => {
    const b = film.add(`<div class="mb-band" style="top:calc(${k.y}% - ${k.size * 0.7}*var(--u));background:${bg};color:${fg};transform:rotate(${angle}deg)">
      <span class="mb-run"></span></div>`, box);
    const run = b.querySelector(".mb-run");
    run.textContent = (k.text + "   ").repeat(14);
    const travel = k.speed * u * k.dur;
    tl.to(run, { x: dir > 0 ? [-travel - 400 * u, -400 * u] : [-400 * u, -travel - 400 * u] }, { at, dur: k.dur, ease: "linear" });
    return b;
  };
  band(k.angle, 1, k.colours[0], k.colours[1]);
  if (k.cross) band(-k.angle, -1, k.colours[1], k.colours[0]);
  film.show(box, at, at + k.dur);
  if (k.fadeIn) tl.to(box, { opacity: [0, 1] }, { at, dur: k.fadeIn, ease: "linear" });
  if (k.fadeOut) tl.to(box, { opacity: 0 }, { at: at + k.dur - k.fadeOut, dur: k.fadeOut, ease: "linear" });
  return { end: at + k.dur, el: box };
}
