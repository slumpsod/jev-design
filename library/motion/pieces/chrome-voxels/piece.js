// Chrome voxels: a small pixel drawing or a short word built as a sculpture of polished bars, each run of cells one
// rounded bar, pushed forward or back by its ring, turning slowly in a studio's reflections. 3D, on the film's clock
// (core/stage3d.js), from the website library's voxel-chrome-sculpture and shared-chrome-env-material.
//   await build(film, { word: "OPEN", material: "chrome", title: "Now open" }, { at: 0 });
import { stage3d, caption } from "../../core/stage3d.js";
import { mount as voxels } from "../../../features/voxel-chrome-sculpture/feature.js";
import { mount as chromeSkin } from "../../../features/shared-chrome-env-material/feature.js";

export const defaults = {
  word: "",                     // a short word (up to ~6 letters) drawn in pixels; "" uses the drawing
  rows: [],                     // or your own pixel drawing: rows of text, a digit 0-9 = a cell on that layer (3 = middle,
                                // higher stands forward), the same digits side by side join into one bar, "." = empty
  drawing: "key",               // when no word or rows: snail | umbrella | key | cup
  material: "chrome",           // chrome | clay | iridescent
  background: "var(--accent)",
  bands: ["#ff8a5c", "#ffd9c9", "#7a0d02"],   // the reflection's colours (chrome): bright, pale, dark
  dur: 6,                       // s on screen
  height: 4.4,                  // world units: how big it stands
  kicker: "", title: "", line: "", place: "bottom-left",
  fadeIn: 0.3, fadeOut: 0.4,
  seed: 1,
};

// a word as rows of cells: drawn small on a canvas and read back pixel by pixel
function wordRows(word) {
  const c = document.createElement("canvas"), g = c.getContext("2d"), px = 11;
  g.font = `bold ${px}px monospace`;
  c.width = Math.ceil(g.measureText(word).width) + 2; c.height = px + 3;
  g.font = `bold ${px}px monospace`; g.textBaseline = "top"; g.fillStyle = "#000"; g.fillText(word, 1, 1);
  const d = g.getImageData(0, 0, c.width, c.height).data, rows = [];
  for (let y = 0; y < c.height; y++) {
    let r = "";
    for (let x = 0; x < c.width; x++) r += d[(y * c.width + x) * 4 + 3] > 110 ? (y % 2 ? "4" : "3") : ".";   // a digit is the bar's layer (depth)
    rows.push(r);
  }
  while (rows.length && !/[0-9]/.test(rows[0])) rows.shift();
  while (rows.length && !/[0-9]/.test(rows[rows.length - 1])) rows.pop();
  return rows;
}

export async function build(film, knobs = {}, { at = film.tl.end, parent = film.stage } = {}) {
  const k = { ...defaults, ...knobs }, d = k.dur;
  const rows = k.word ? wordRows(String(k.word).slice(0, 8)) : k.rows;
  const wide = rows.length ? Math.max(...rows.map(r => r.length)) / rows.length : 1;
  const height = wide > 2 ? Math.min(k.height, 9 / wide) : k.height;
  const s = await stage3d(film, {
    at, dur: d, parent, background: k.background, environment: "studio", shadows: false, fadeIn: k.fadeIn, fadeOut: k.fadeOut, seed: k.seed,
    camera: [{ t: 0, pos: [-1.2, 0.4, 9.4], fov: 36 }, { t: d, pos: [1.2, -0.2, 8.6], fov: 36 }],
    build: async rig => {
      const skin = await chromeSkin(null, { renderer: rig.renderer, "band-a": k.bands[0], "band-c": k.bands[1], "band-d": k.bands[2],
        "band-strength": 0.85, sky: "#e9e6e6", floor: "#2a1512", roughness: 0.06 });
      rig.scene.add(new rig.T.DirectionalLight("#fff", 1.6));
      return [skin, await voxels(null, { rig, materials: skin, rows, drawing: k.drawing, material: k.material, height,
        tilt: [0.15, 0.4, -0.3] })];
    },
  });
  const c = caption(film, k, at + 1.2, s.end - 0.6, parent);
  return { end: s.end, shown: Math.max(c.shown, at + 1.2), el: s.box };
}
