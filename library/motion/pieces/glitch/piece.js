// Glitch: the whole frame (or one element) tears for a moment and heals: it jolts sideways, splits into red and cyan,
// torn bands flash across, then it is clean again. From the website library's one-shot-glitch-pass. Use it as a hard
// cut between two scenes (cut at r.cover) or as a hit on a single moment.
//   const g = await build(film, {}, { at: 4 });  film.show(sceneA, 0, g.cover); film.show(sceneB, g.cover);
import { css, hash } from "../../core/motion.js";

export const defaults = {
  dur: 0.6,                     // s the tear lasts
  strength: 1,                  // 0.5 = a flicker, 1 = a tear, 1.5 = violent
  bands: 7,                     // torn bands flashing across
  colours: ["var(--accent)", "#00e5ff", "#ff2a6d"],   // the bands
  target: null,                 // an element to tear (null = the whole frame)
  seed: 9,
};

css("glitch", `.gl{position:absolute;inset:0;pointer-events:none;z-index:70;overflow:hidden}
.gl-band{position:absolute;left:0;right:0;mix-blend-mode:difference}`);

export async function build(film, knobs = {}, { at = film.tl.end, parent = film.stage } = {}) {
  const k = { ...defaults, ...knobs }, tl = film.tl, u = film.h / 1080;
  const target = k.target || film.stage;
  const box = film.add(`<div class="gl">${Array.from({ length: k.bands }, (_, i) =>
    `<div class="gl-band" style="background:${k.colours[i % k.colours.length]}"></div>`).join("")}</div>`, parent);
  const bands = [...box.children];
  const fps = film.fps, end = at + k.dur, me = Symbol();   // several glitches may share a target: each undoes only its own
  tl.fn((p, t) => {
    const on = t >= at && t < end;
    if (!on) {
      if (target.__glitched === me) { target.style.translate = ""; target.style.filter = ""; target.__glitched = false; }
      box.style.display = "none";
      return;
    }
    const f = Math.floor(t * fps), q = (t - at) / k.dur, env = Math.sin(Math.PI * q) * k.strength;   // strongest mid-way
    const h = (i) => hash(f, i, k.seed);
    const live = h(99) < 0.8;                        // some frames are clean: it stutters rather than shakes
    const dx = live ? (h(1) - 0.5) * 60 * u * env : 0, dy = live ? (h(2) - 0.5) * 12 * u * env : 0;
    const sp = (6 + h(3) * 14) * u * env;
    target.style.translate = `${dx.toFixed(1)}px ${dy.toFixed(1)}px`;
    target.style.filter = live ? `drop-shadow(${sp.toFixed(1)}px 0 0 rgba(255,0,60,.75)) drop-shadow(${(-sp).toFixed(1)}px 0 0 rgba(0,229,255,.75))` : "";
    target.__glitched = me;
    box.style.display = "";
    bands.forEach((b, i) => {
      const show = live && h(10 + i) < 0.55 * env + 0.1;
      b.style.opacity = show ? String(0.5 + h(20 + i) * 0.5) : "0";
      b.style.top = (h(30 + i) * 100).toFixed(2) + "%";
      b.style.height = ((2 + h(40 + i) * 50) * u).toFixed(1) + "px";
      b.style.transform = `translateX(${((h(50 + i) - 0.5) * 300 * u).toFixed(1)}px) scaleX(${(0.3 + h(60 + i)).toFixed(2)})`;
    });
  }, { at, dur: k.dur });
  return { cover: at + k.dur / 2, end, el: box };
}
