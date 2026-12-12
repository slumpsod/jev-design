// Particle morph: tens of thousands of glowing points gather out of a drifting cloud into a word, a logo or a
// picture, hold, then stream along bowed paths into the next shape, neighbours travelling together; at the end they
// scatter again. The points stand a little off the plane, so the camera's slow swing shows them in depth. 3D, on the
// film's clock (core/stage3d.js); from the website library's particle-image-solid and glyph-cloud-morph-scrub.
//   await build(film, { shapes: [{ src: "assets/logo.png" }, { text: "Halden" }] }, { at: 0 });
import { cssColour } from "../../core/motion.js";
import { stage3d, caption } from "../../core/stage3d.js";

export const defaults = {
  shapes: [{ text: "Jev" }, { text: "Design" }],   // in order: { text } a word, or { src } a logo (PNG with transparency:
                                                   // its shape, in its colours) or a photo (points in its colours)
  points: 40000,
  colour: "var(--accent)",      // the words' colour (logos and photos keep their own)
  size: 3.4,                    // a point's size, px at 1080p (at the shape's depth)
  background: "var(--bg)",
  hold: 1.4,                    // s each shape holds
  morph: 1.6,                   // s each move takes
  scatter: true,                // they scatter back into a cloud at the end
  depth: 0.5,                   // how far the points stand off the plane
  swing: 12,                    // deg the camera swings across the piece
  kicker: "", title: "", line: "", place: "bottom-left",
  fadeIn: 0.3, fadeOut: 0.4,
  dur: null,                    // s on screen in all; longer than its moves need = the last shape holds (a sting's end
                                // lockup); null = just long enough for its moves and holds
  seed: 1,
};

const CW = 640, CH = 360, WORLD = 12;          // the sampling canvas, and its width in world units

function rng(seed) {
  let a = seed >>> 0 || 1;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// one shape as N points: positions (x, y, z) and colours (r, g, b), sorted left to right so neighbours travel together
async function sample(shape, n, k, rnd, ink, aspect) {
  const c = document.createElement("canvas"), g = c.getContext("2d", { willReadFrequently: true });
  const ch = Math.round(CW / aspect);
  c.width = CW; c.height = ch;
  if (shape.src) {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.src = new URL(shape.src, location.href).href;
    await img.decode();
    const f = Math.min(CW * 0.78 / img.naturalWidth, ch * 0.72 / img.naturalHeight), w = img.naturalWidth * f, h = img.naturalHeight * f;
    g.drawImage(img, (CW - w) / 2, (ch - h) / 2, w, h);
  } else {
    const face = getComputedStyle(document.querySelector(".film-stage")).getPropertyValue("--font-display").trim() || "sans-serif";
    let px = ch * 0.42;
    g.font = `700 ${px}px ${face}`;
    const w = g.measureText(shape.text).width;
    px = Math.min(px, px * CW * 0.82 / Math.max(1, w));
    g.font = `700 ${px}px ${face}`; g.fillStyle = "#fff"; g.textAlign = "center"; g.textBaseline = "middle";
    g.fillText(shape.text, CW / 2, ch / 2);
  }
  const d = g.getImageData(0, 0, CW, ch).data, cand = [];
  for (let i = 0; i < CW * ch; i++) if (d[i * 4 + 3] > 128) cand.push(i);
  if (!cand.length) throw new Error(`particle-morph: nothing to draw in ${JSON.stringify(shape)}`);
  const pts = [];
  for (let j = 0; j < n; j++) {
    const i = cand[Math.floor(rnd() * cand.length)], px = i % CW, py = Math.floor(i / CW);
    const r = d[i * 4] / 255, gg = d[i * 4 + 1] / 255, b = d[i * 4 + 2] / 255, lum = 0.3 * r + 0.59 * gg + 0.11 * b;
    const col = shape.src ? [r, gg, b] : ink;
    pts.push([(px + rnd() - CW / 2) / CW * WORLD, -(py + rnd() - ch / 2) / CW * WORLD,
              (shape.src ? lum - 0.5 : rnd() - 0.5) * k.depth, ...col]);
  }
  pts.sort((a, b) => a[0] - b[0]);
  return pts;
}

export async function build(film, knobs = {}, { at = film.tl.end, parent = film.stage } = {}) {
  const k = { ...defaults, ...knobs }, n = Math.max(1000, Math.min(150000, k.points | 0)), shapes = k.shapes.length ? k.shapes : defaults.shapes;
  const step = k.morph + k.hold, moves = shapes.length * step + (k.scatter ? k.morph : 0) + 0.2, dur = Math.max(moves, k.dur || 0);
  const rnd = rng(k.seed), aspect = film.w / film.h;
  const hex = cssColour(k.colour), ink = [1, 3, 5].map(i => parseInt((hex.startsWith("#") ? hex : "#ffffff").padEnd(7, "f").slice(i, i + 2), 16) / 255);
  const sets = [];
  for (const s of shapes) sets.push(await sample(s, n, k, rnd, ink, aspect));
  // the cloud they come from and go back to; each point's own lag and the side its path bows to
  const cloud = [], lag = new Float32Array(n), bow = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const u = rnd() * 2 - 1, th = rnd() * Math.PI * 2, r = 5 + rnd() * 5, s = Math.sqrt(1 - u * u);
    cloud.push([Math.cos(th) * s * r * 1.4, u * r * 0.7, Math.sin(th) * s * r - 2, ...ink.map(c => c * 0.6)]);
    lag[i] = rnd() * 0.45;
    bow[i * 3] = (rnd() - 0.5) * 1.6; bow[i * 3 + 1] = (rnd() - 0.5) * 1.6; bow[i * 3 + 2] = (rnd() - 0.2) * 2.2;
  }
  const bg = cssColour(k.background), light = /^#/.test(bg) && parseInt(bg.slice(1, 3), 16) * 0.3 + parseInt(bg.slice(3, 5), 16) * 0.59 + parseInt(bg.slice(5, 7), 16) * 0.11 > 140;
  const dist = 10.5;
  const sw = k.swing / 2 * Math.PI / 180;
  const s = await stage3d(film, {
    at, dur, still: dur - moves, parent, background: k.background, environment: "none", shadows: false, fadeIn: k.fadeIn, fadeOut: k.fadeOut,
    camera: [{ t: 0, pos: [Math.sin(-sw) * dist, 0.4, Math.cos(-sw) * dist], fov: 40 }, { t: moves, pos: [Math.sin(sw) * dist, -0.2, Math.cos(sw) * dist], fov: 40 },
             ...(dur > moves ? [{ t: dur, pos: [Math.sin(sw) * dist, -0.2, Math.cos(sw) * dist], fov: 40 }] : [])],
    build: async rig => {
      const T = rig.T, geo = new T.BufferGeometry(), pos = new Float32Array(n * 3), col = new Float32Array(n * 3);
      geo.setAttribute("position", new T.BufferAttribute(pos, 3));
      geo.setAttribute("color", new T.BufferAttribute(col, 3));
      const dot = document.createElement("canvas"); dot.width = dot.height = 64;
      const dg = dot.getContext("2d"), grad = dg.createRadialGradient(32, 32, 0, 32, 32, 32);
      grad.addColorStop(0, "rgba(255,255,255,1)"); grad.addColorStop(0.45, "rgba(255,255,255,.85)"); grad.addColorStop(1, "rgba(255,255,255,0)");
      dg.fillStyle = grad; dg.fillRect(0, 0, 64, 64);
      const mat = new T.PointsMaterial({ size: k.size * dist / 540, map: new T.CanvasTexture(dot), vertexColors: true, toneMapped: false,   // px = size * (h / 2) / depth
        transparent: true, depthWrite: false, blending: light ? T.NormalBlending : T.AdditiveBlending, opacity: light ? 0.95 : 0.9 });
      const pts = new T.Points(geo, mat);
      pts.frustumCulled = false;
      rig.scene.add(pts);
      // the stops: cloud, shape 1, shape 2 ... (cloud again); each move starts `step` after the last
      const stops = [cloud, ...sets, ...(k.scatter ? [cloud] : [])];
      rig.onFrame((_, t) => {
        let seg = Math.min(stops.length - 2, Math.max(0, Math.floor(t / step)));
        const lt = t - seg * step, A = stops[seg], B = stops[seg + 1], drift = t * 0.25;
        for (let i = 0; i < n; i++) {
          const u = Math.max(0, Math.min(1, (lt / k.morph - lag[i]) / (1 - 0.45))), e = u < 0.5 ? 4 * u * u * u : 1 - (-2 * u + 2) ** 3 / 2;
          const a = A[i], b = B[i], arc = Math.sin(Math.PI * e), j = i * 3;
          const wob = (A === cloud ? 1 - e : 0) + (B === cloud ? e : 0);           // only the cloud drifts
          pos[j] = a[0] + (b[0] - a[0]) * e + bow[j] * arc + Math.sin(drift + i) * 0.25 * wob;
          pos[j + 1] = a[1] + (b[1] - a[1]) * e + bow[j + 1] * arc + Math.cos(drift * 1.3 + i) * 0.25 * wob;
          pos[j + 2] = a[2] + (b[2] - a[2]) * e + bow[j + 2] * arc;
          col[j] = a[3] + (b[3] - a[3]) * e; col[j + 1] = a[4] + (b[4] - a[4]) * e; col[j + 2] = a[5] + (b[5] - a[5]) * e;
        }
        geo.attributes.position.needsUpdate = true;
        geo.attributes.color.needsUpdate = true;
      });
      return { destroy() { geo.dispose(); mat.dispose(); } };
    },
  });
  const c = caption(film, k, at + k.morph + 0.4, s.end - 0.6, parent);
  return { end: s.end, shown: Math.max(c.shown, at + k.morph), formed: shapes.map((_, i) => at + i * step + k.morph), el: s.box };
}
