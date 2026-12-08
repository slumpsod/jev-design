// Orbit cards: the photos stand as cards on rings round the centre, the whole set turning slowly, then the rings
// unwind into one rising spiral while the camera drifts; a 3D way to show a lot of pictures at once. 3D, on the
// film's clock (core/stage3d.js), from the website library's ring-spiral-card-carousel.
//   await build(film, { srcs: ["assets/1.jpg", "assets/2.jpg", "assets/3.jpg"], title: "A year of work" }, { at: 0 });
import { photos } from "../../../demo-kit/kit.js";
import { stage3d, caption } from "../../core/stage3d.js";

export const defaults = {
  srcs: [],                     // your pictures (repeated round the rings if there are few); [] uses the library's photos
  category: "food",             // the library's photos when srcs is empty: food | architecture | people | nature | product ...
  rows: 3,                      // rings
  perRing: 14,                  // cards on a ring
  spiral: true,                 // the rings unwind into a spiral half-way
  spin: 1,                      // how fast the set turns (1 = slow)
  background: "var(--bg)",
  dur: 7,                       // s on screen
  kicker: "", title: "", line: "", place: "bottom-left",
  fadeIn: 0.3, fadeOut: 0.4,
  seed: 4,
};

export async function build(film, knobs = {}, { at = film.tl.end, parent = film.stage } = {}) {
  const k = { ...defaults, ...knobs }, d = k.dur;
  const srcs = k.srcs.length ? k.srcs.map(s => new URL(s, location.href).href)
    : (await photos({ n: 14, category: k.category, w: 500, h: 640, seed: k.seed })).map(p => p.src || p);
  const { mount: cards } = await import("../../../features/ring-spiral-card-carousel/feature.js");
  const s = await stage3d(film, {
    at, dur: d, parent, background: k.background, environment: "studio", envIntensity: 0.6, shadows: false, fadeIn: k.fadeIn, fadeOut: k.fadeOut,
    seed: k.seed,
    camera: [{ t: 0, pos: [0, 2.2, 13.5], look: [0, 0.3, 0], fov: 40 }, { t: d, pos: [0, 0.6, 11], look: [0, 0.6, 0], fov: 40 }],
    build: async rig => {
      const api = await cards(null, { rig, "panel-images": srcs, rows: k.rows, "panel-count": k.perRing, "idle-drift": 0.03 * k.spin, "panel-scale": 1.9, "ring-tilt": 0.12,
        drag: false, keyboard: false, seed: k.seed });
      let unwound = false;
      rig.onFrame((_, t) => { if (k.spiral && !unwound && t >= d * 0.45) { unwound = true; api.set("spiral"); } });
      return api;
    },
  });
  const c = caption(film, { ink: "#ffffff", scrim: true, ...k }, at + 1.4, s.end - 0.6, parent);
  return { end: s.end, shown: Math.max(c.shown, at + 1.4), el: s.box };
}
