// Physics drop: things fall into the frame, bounce off each other and the floor, and settle: balls, blocks, or the
// letters of a word on blocks that land in a row so the word reads at the end. Real rigid-body physics
// (core/physics.js), baked once from the start so every frame is the same picture however the film is visited, on
// the film's 3D stage; every hard impact gets a sound (wood, plastic or rubber), spaced so a pile of hits rattles
// instead of firing like a machine gun. Ideas from react-three-rapier (MIT) and video-shotcraft (Apache-2.0).
//   await build(film, { items: "letters", word: "LAUNCH" }, { at: 1 });
//   await build(film, { items: "balls", count: 30, material: "rubber", tray: true }, { at: 0 });
import { stage3d, caption } from "../../core/stage3d.js";
import { World, impactSounds, letterDrop } from "../../core/physics.js";
import { CDN } from "../../../demo-kit/kit.js";
import { cssColour, rand } from "../../core/motion.js";

export const defaults = {
  items: "letters",             // letters (the word on blocks) | blocks | balls | mixed
  word: "HELLO",                // letters: the word (up to about 10 letters)
  count: 18,                    // blocks, balls or mixed: how many
  material: "wood",             // wood | plastic | rubber: how they bounce and sound ("none" for silence)
  colours: ["var(--accent)", "var(--ink)", "var(--muted)"],   // the bodies' colours, in turn
  letterColour: "var(--bg)",    // letters: the letter on each block
  tray: false,                  // walls round the floor, so a pile stays in frame
  spread: 1,                    // how widely they fall (1 = the frame's width)
  drop: 1.4,                    // s over which they're dropped, one after another
  dur: 6,                       // s on screen
  background: "var(--bg)",
  floor: null,                  // the floor's colour (null: the background's, so the floor has no edge)
  kicker: "", title: "", line: "", place: "top-left",
  fadeIn: 0.3, fadeOut: 0.4,
  seed: 5,
};

// one light sound a material: tools/sound.py varies the pitch and level of a run of the same sound by itself
const MATERIAL = {
  wood: { bounce: 0.25, friction: 0.6, rough: 0.55, light: ["foley-wood-touch"], heavy: "impact-heavy-firm" },
  plastic: { bounce: 0.4, friction: 0.4, rough: 0.25, light: ["foley-plastic-touch"], heavy: "impact-heavy-firm" },
  rubber: { bounce: 0.7, friction: 0.8, rough: 0.7, light: ["foley-plastic-touch"], heavy: "impact-heavy-firm" },
};

function letterTexture(T, ch, bg, ink, font) {
  const c = document.createElement("canvas"), g = c.getContext("2d"), s = 256;
  c.width = c.height = s;
  g.fillStyle = bg; g.fillRect(0, 0, s, s);
  g.fillStyle = ink; g.font = `800 ${s * 0.68}px ${font}`; g.textAlign = "center"; g.textBaseline = "middle";
  g.fillText(ch, s / 2, s * 0.54);
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

export async function build(film, knobs = {}, { at = film.tl.end, parent = film.stage } = {}) {
  const k = { ...defaults, ...knobs }, M = MATERIAL[k.material] || MATERIAL.wood, rnd = rand(k.seed);
  // the world, set up and baked here, so the sounds are known before the film plays
  const word = String(k.word || "").toUpperCase().replace(/\s+/g, "").slice(0, 12);
  const letters = k.items === "letters" && word.length;
  // as wide as the frame shows at the floor (a 9:16 film sees a third of a 16:9 one), less a margin
  const width = 0.62 * 2 * 10.5 * Math.tan(17 * Math.PI / 180) * (film.w / film.h) * k.spread;
  const world = new World({ floor: 0, walls: k.tray ? [width / 2 + 0.4, 1.6] : null, floorBounce: M.bounce, floorFriction: M.friction });
  const specs = [];
  let baked;
  if (letters) {
    // a word must read at the end: each letter falls in its own slot, in order, and settles upright on one baseline
    // (letterDrop, worked out rather than simulated: the solver landed them turned and out of order)
    const s = Math.min(1.1, width / (word.length * 1.25));
    [...word].forEach(ch => specs.push({ kind: "box", ch, size: [s, s, s] }));
    baked = letterDrop(word.length, { size: s, gap: s * 0.25, height: 2.4 + s, dur: k.dur, fps: 60, seed: k.seed,
      bounce: Math.min(0.35, M.bounce + 0.05), from: specs.map((_, i) => i / Math.max(1, word.length - 1) * k.drop) });
  } else {
    for (let i = 0; i < k.count; i++) {
      const ball = k.items === "balls" || (k.items === "mixed" && rnd() < 0.5), sz = 0.35 + rnd() * 0.35;
      specs.push({ kind: ball ? "sphere" : "box", size: [sz, sz * (ball ? 1 : 0.8 + rnd() * 0.5), sz], radius: sz / 2,
        pos: [(rnd() - 0.5) * width * 0.8, 4 + rnd() * 3, (rnd() - 0.5) * 1.6], rot: [rnd() * 90, rnd() * 90, rnd() * 90],
        spin: [(rnd() - 0.5) * 6, (rnd() - 0.5) * 6, (rnd() - 0.5) * 6], vel: [(rnd() - 0.5) * 2, 0, 0], from: rnd() * k.drop });
    }
  }
  if (!baked) {
    for (const s of specs) world.add({ shape: s.kind, size: s.size, radius: s.radius, pos: s.pos, rot: s.rot, spin: s.spin,
      vel: s.vel, from: s.from, bounce: s.bounce ?? M.bounce, friction: M.friction, steady: s.steady });
    baked = world.bake(k.dur, 60);
  }
  if (k.material !== "none") for (const s of impactSounds(baked.events, { light: M.light, heavy: M.heavy, at, min: 1.2 }))
    film.sound(s.sound, s.at, { gain_db: s.gain_db });

  const cols = k.colours.map(c => cssColour(c) || c), bg = cssColour(k.background) || k.background;
  const st = await stage3d(film, {
    at, dur: k.dur, parent, background: bg, environment: "studio", envIntensity: 0.55, fadeIn: k.fadeIn, fadeOut: k.fadeOut, seed: k.seed,
    camera: [{ t: 0, pos: [0, 3.2, 10.5], look: [0, 1.0, 0], fov: 34 }, { t: k.dur, pos: [0.6 * Math.min(1, film.w / film.h / 1.78), 2.8, 9.6], look: [0, 0.8, 0], fov: 33 }],
    build: async rig => {
      const T = rig.T;
      const { RoundedBoxGeometry } = await import(CDN.threeAddons("geometries/RoundedBoxGeometry.js"));
      const sun = new T.DirectionalLight("#ffffff", 2.2);
      sun.position.set(3, 8, 5); sun.castShadow = true;
      sun.shadow.mapSize.set(2048, 2048);
      Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8, near: 1, far: 30 });
      sun.shadow.bias = -0.0004;
      rig.scene.add(sun, new T.AmbientLight("#ffffff", 0.25));
      const ground = new T.Mesh(new T.PlaneGeometry(60, 60), new T.MeshStandardMaterial({ color: cssColour(k.floor || k.background) || k.floor || bg, roughness: 0.9 }));
      ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true;
      rig.scene.add(ground);
      const font = getComputedStyle(rig.box).getPropertyValue("--font-display").trim() || "sans-serif";
      const ink = cssColour(k.letterColour) || k.letterColour;
      const meshes = specs.map((s, i) => {
        const col = cols[i % cols.length];
        let geo, mat;
        if (s.kind === "sphere") {
          geo = new T.SphereGeometry(s.radius, 48, 32);
          mat = new T.MeshPhysicalMaterial({ color: col, roughness: M.rough, clearcoat: k.material === "plastic" ? 0.6 : 0 });
        } else {
          geo = new RoundedBoxGeometry(...s.size, 3, Math.min(...s.size) * 0.08);
          mat = s.ch ? new T.MeshStandardMaterial({ map: letterTexture(T, s.ch, col, ink, font), roughness: M.rough })
            : new T.MeshStandardMaterial({ color: col, roughness: M.rough });
        }
        const m = new T.Mesh(geo, mat);
        m.castShadow = m.receiveShadow = true;
        rig.scene.add(m);
        return m;
      });
      // play the baked world: frame n of the stage is frame n of the bake
      let n = 0;
      const pose = () => {
        const f = baked.frames[Math.min(baked.frames.length - 1, n)];
        meshes.forEach((m, i) => { m.position.set(...f[i][0]); m.quaternion.set(f[i][1][1], f[i][1][2], f[i][1][3], f[i][1][0]); });
      };
      pose();
      rig.onFrame((dt, t) => { n = Math.round(t * baked.fps); pose(); });
      return [];
    },
  });
  const c = caption(film, k, at + 0.4, st.end - 0.6, parent);
  return { end: st.end, shown: Math.max(c.shown, at + k.drop + 1.2), el: st.box, events: baked.events };
}
