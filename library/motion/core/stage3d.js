// Pantheon motion core: a three.js stage on the film's clock. The website library's 3D features build into a "rig"
// (library/features/scene-timeline-scroll-rig) that runs them from requestAnimationFrame; this is the same rig, but
// every frame is stepped by the film instead: a fixed 1/60 s step, always from the start, so frame N of the film is
// the same picture every time it is asked for, in the renderer and in the preview, however the frames are visited.
//
//   import { stage3d } from "/motion/core/stage3d.js";
//   const s = await stage3d(film, {
//     at: 1, dur: 6, environment: "studio", background: "#101014",
//     camera: [{ t: 0, pos: [0, 0, 9], look: [0, 0, 0], fov: 34 }, { t: 6, pos: [2, 1, 7], look: [0, 0, 0] }],
//     build: async rig => { await glassBall.mount(null, { rig }); },     // any rig-based feature, or your own objects
//   });
//   // s.end: when it ends; s.rig: the rig (s.rig.scene, s.rig.camera, s.rig.T ...)
//   // still: s at the end where nothing moves (a held last frame: the film check counts it as the end hold)
//
// build(rig) runs once now, and again (from scratch) if the film is asked for an earlier moment than the stage has
// reached, so put everything that moves inside it. The pointer stays off the stage unless you script it:
// pointer: t => [x, y] (-1..1, t in the stage's own seconds), for features that answer a hand (tiles knocked loose,
// a light following it). Features read time only from rig.onFrame((dt, t) => ...): dt is always 1/60.
import { CDN, asset, HDRI } from "../../demo-kit/kit.js";
import { css, cssColour } from "./motion.js";

export const STEP = 1 / 60;

// three's addons import "three" by name: the page needs an import map before the first one loads
if (!document.querySelector('script[type="importmap"]')) {
  const s = document.createElement("script");
  s.type = "importmap";
  s.textContent = JSON.stringify({ imports: { three: CDN.three, "three/addons/": CDN.threeAddons("") } });
  document.head.prepend(s);
}

const smooth = u => u * u * u * (u * (u * 6 - 15) + 10);

// Features that scatter things with Math.random() get a seeded one while they build and step, so a stage built
// again (or in another browser) scatters them the same way.
function seeded(seed) {
  let a = seed >>> 0 || 1;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export async function stage3d(film, o = {}) {
  const at = o.at ?? film.tl.end, dur = o.dur ?? 6, fadeIn = o.fadeIn ?? 0.4, fadeOut = o.fadeOut ?? 0.4;
  const parent = o.parent || film.stage, W = film.w, H = film.h;
  const box = film.add(`<div class="stage3d" style="position:absolute;inset:0;overflow:hidden"></div>`, parent);
  const cv = document.createElement("canvas");
  cv.width = W; cv.height = H;
  cv.style.cssText = "position:absolute;inset:0;width:100%;height:100%;display:block";
  box.append(cv);
  const T = await import(CDN.three);
  const R = new T.WebGLRenderer({ canvas: cv, antialias: true, preserveDrawingBuffer: true, alpha: !!o.transparent,
                                  powerPreference: "high-performance" });
  R.setPixelRatio(1);
  R.setSize(W, H, false);
  R.toneMapping = T.ACESFilmicToneMapping;
  R.toneMappingExposure = o.exposure ?? 1;
  R.shadowMap.enabled = o.shadows ?? true;
  R.shadowMap.type = T.PCFSoftShadowMap;
  const scene = new T.Scene(), camera = new T.PerspectiveCamera(38, W / H, 0.05, 400);
  if (!o.transparent) scene.background = new T.Color(cssColour(o.background || "var(--bg)") || "#111");
  if (o.fog) { scene.fog = new T.FogExp2(o.fogColour ? cssColour(o.fogColour) : scene.background || "#000", o.fog); }
  // the environment light, loaded before the first frame (a light that arrives late would change some frames)
  let pmrem = null;
  const envName = o.environment ?? "studio";
  if (envName !== "none") {
    const { HDRLoader } = await import(CDN.threeAddons("loaders/HDRLoader.js"));
    const h = await new HDRLoader().loadAsync(asset(HDRI[envName] || HDRI.studio));
    h.mapping = T.EquirectangularReflectionMapping;
    const g = new T.PMREMGenerator(R);
    pmrem = g.fromEquirectangular(h);
    scene.environment = pmrem.texture;
    scene.environmentIntensity = o.envIntensity ?? 1;
    h.dispose(); g.dispose();
  }

  // the camera: one place, or keys [{ t, pos, look, fov }] eased between (t in the stage's own seconds)
  const keys = (Array.isArray(o.camera) ? o.camera : [{ t: 0, ...(o.camera || { pos: [0, 0, 8], look: [0, 0, 0] }) }])
    .map(k => ({ t: 0, fov: 38, look: [0, 0, 0], ...k })).sort((a, b) => a.t - b.t);
  const V = a => new T.Vector3(...a), P = new T.Vector3(), L = new T.Vector3();
  function place(t) {
    let i = 0;
    while (i < keys.length - 1 && keys[i + 1].t <= t) i++;
    const a = keys[i], b = keys[Math.min(keys.length - 1, i + 1)];
    const f = b === a ? 0 : smooth(Math.max(0, Math.min(1, (t - a.t) / Math.max(1e-6, b.t - a.t))));
    P.copy(V(a.pos)).lerp(V(b.pos), f);
    L.copy(V(a.look)).lerp(V(b.look), f);
    camera.position.copy(P);
    camera.lookAt(L);
    camera.rotateZ(((a.roll || 0) + ((b.roll || 0) - (a.roll || 0)) * f) * Math.PI / 180);
    camera.fov = a.fov + (b.fov - a.fov) * f;
    camera.aspect = W / H;
    camera.updateProjectionMatrix();
  }

  // the rig the features expect (library/features/scene-timeline-scroll-rig), stepped by the film
  let frames = new Set(), hooks = [], sizers = new Set(), render = null, built = [], t = 0, cur = -1, resetting = null;
  const pointer = new T.Vector2(9, 9), ray = new T.Raycaster(), q = new T.Vector3();
  const rig = {
    ok: true, T, scene, camera, renderer: R, box, canvas: cv, progress: 0, travel: 0, film: true,
    get size() { return [W, H]; }, get time() { return t; }, pointer, knobs: { stations: [] },
    onFrame(f) { frames.add(f); return () => frames.delete(f); },
    afterFrame(f) { hooks.push(f); return () => hooks.splice(hooks.indexOf(f), 1); },
    onSize(f) { sizers.add(f); f(W, H); return () => sizers.delete(f); },
    setRender(f) { render = f; },
    near: i => Math.max(0, 1 - Math.abs(rig.travel - i)),
    project(v) { q.copy(v).project(camera); return { x: (q.x + 1) / 2 * W, y: (1 - q.y) / 2 * H, front: q.z < 1 }; },
    cast(objs, rec = true) { if (pointer.x > 2) return null; ray.setFromCamera(pointer, camera); return ray.intersectObjects(objs, rec)[0] || null; },
    go() {}, jump() {}, update() {}, destroy() {},
  };
  const keep = new Set(scene.children);
  let rnd = seeded(o.seed ?? 7);
  const withRandom = f => { const was = Math.random; Math.random = rnd; try { return f(); } finally { Math.random = was; } };
  async function build() {
    place(0);
    rnd = seeded(o.seed ?? 7);
    const was = Math.random;
    Math.random = rnd;
    try { built = [].concat((await o.build?.(rig)) || []).filter(Boolean); }
    finally { Math.random = was; }
    cur = -1; t = 0;
  }
  async function reset() {
    for (const b of built) { try { b.destroy?.(); } catch {} }
    frames = new Set(); hooks = []; sizers = new Set(); render = null;
    for (const c of [...scene.children]) if (!keep.has(c)) scene.remove(c);
    box.querySelectorAll(":scope > :not(canvas)").forEach(el => el.remove());
    await build();
  }
  const step = n => withRandom(() => {
    while (cur < n) {
      cur++;
      t = cur * STEP;
      const p = o.pointer ? o.pointer(t) : null;
      if (p) pointer.set(p[0], p[1]); else pointer.set(9, 9);
      rig.progress = rig.travel = o.travel ? o.travel(t) : 0;
      place(t);
      for (const f of frames) f(STEP, t);
    }
    render ? render(STEP) : R.render(scene, camera);
    for (const f of hooks) f(STEP, t);
  });
  await build();

  const still = Math.min(o.still ?? 0, dur);         // s at the end where nothing moves (a held last frame)
  film.tl.fn(() => {}, { at, dur: dur - still });   // the stage's length counts towards the film's
  if (still) film.tl.fn(() => {}, { at: at + dur - still, dur: still, grow: false });
  film.tl.fn((_, ft) => {
    const lt = ft - at, on = lt >= 0 && lt <= dur;
    box.style.visibility = on ? "visible" : "hidden";
    box.style.opacity = on ? Math.min(1, fadeIn ? lt / fadeIn : 1, fadeOut ? (dur - lt) / fadeOut : 1) : 0;
    if (!on) return;
    const n = Math.round(Math.min(lt, dur) / STEP);
    if (n < cur) {                                    // an earlier moment: build again, then catch up
      if (!resetting) {
        resetting = reset().then(() => { resetting = null; });
        film.pending.push(resetting);
      }
      return;
    }
    if (resetting) return;
    step(n);
  }, { at: 0, dur: Infinity, grow: false });

  return { rig, box, at, end: at + dur, shown: at + Math.min(dur, fadeIn + 0.6) };
}

// A flat word in the 3D world (a canvas texture on a plane), for something to stand behind glass or float in the
// scene. size: the plane's height in world units. Returns the mesh (already in the scene).
export function textPlane(rig, text, { size = 1.2, colour = "#ffffff", weight = 700, font = "", at = [0, 0, -2], opacity = 1 } = {}) {
  const T = rig.T, c = document.createElement("canvas"), g = c.getContext("2d"), px = 256;
  const face = font || getComputedStyle(rig.box).getPropertyValue("--font-display").trim() || "sans-serif";
  g.font = `${weight} ${px}px ${face}`;
  const lines = String(text).split("\n"), w = Math.max(...lines.map(l => g.measureText(l).width));
  c.width = Math.ceil(w + px * 0.4); c.height = Math.ceil(px * 1.15 * lines.length + px * 0.3);
  g.font = `${weight} ${px}px ${face}`; g.fillStyle = colour; g.textAlign = "center"; g.textBaseline = "middle";
  lines.forEach((l, i) => g.fillText(l, c.width / 2, px * 0.15 + px * 1.15 * (i + 0.5)));
  const tex = new T.CanvasTexture(c); tex.colorSpace = T.SRGBColorSpace; tex.anisotropy = 8;
  const h = size * lines.length, m = new T.Mesh(new T.PlaneGeometry(h * c.width / c.height, h * c.height / (px * 1.15 * lines.length)),
    new T.MeshBasicMaterial({ map: tex, transparent: true, opacity, depthWrite: false, toneMapped: false }));
  m.position.set(...at);
  rig.scene.add(m);
  return m;
}

// Words over a 3D scene: a kicker, a title and a line that rise in at `at` (film time) and leave at `leave`.
// place: bottom-left | bottom | center | top-left. Returns { shown } (when the words have landed).
css("stage3d-caption", `
.s3c{position:absolute;inset:0;display:flex;flex-direction:column;text-shadow:0 2px 28px rgba(0,0,0,.35);gap:calc(14*var(--u));padding:calc(var(--safe-y)*1.6) calc(var(--safe-x)*1.6);pointer-events:none;z-index:2}
.s3c.bottom-left{justify-content:flex-end;align-items:flex-start;text-align:left}
.s3c.bottom{justify-content:flex-end;align-items:center;text-align:center}
.s3c.center{justify-content:center;align-items:center;text-align:center}
.s3c.top-left{justify-content:flex-start;align-items:flex-start;text-align:left}
.s3c-k{font:600 calc(30*var(--u))/1 var(--font-body);letter-spacing:.16em;text-transform:uppercase;color:var(--accent)}
.s3c-t{font:600 calc(96*var(--u))/1.02 var(--font-display);letter-spacing:-.02em;max-width:calc(1300*var(--u));color:var(--s3c-ink,var(--ink))}
.s3c-l{font:400 calc(40*var(--u))/1.3 var(--font-body);color:var(--s3c-ink,var(--muted));opacity:.85;max-width:calc(1000*var(--u))}`);
export function caption(film, { kicker = "", title = "", line = "", place = "bottom-left", ink = "", scrim = false } = {}, at = 0.5, leave = null, parent = film.stage) {
  if (!kicker && !title && !line) return { shown: at };
  const esc = s => String(s).replace(/[&<>]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
  const el = film.add(`<div class="s3c ${place}"${ink ? ` style="--s3c-ink:${ink}"` : ""}>${kicker ? `<div class="s3c-k">${esc(kicker)}</div>` : ""}${title ? `<div class="s3c-t">${esc(title)}</div>` : ""}${line ? `<div class="s3c-l">${esc(line)}</div>` : ""}</div>`, parent);
  if (scrim) el.style.background = place.startsWith("bottom") ? "linear-gradient(to top, rgba(0,0,0,.62), transparent 55%)"
    : place.startsWith("top") ? "linear-gradient(to bottom, rgba(0,0,0,.62), transparent 55%)" : "radial-gradient(closest-side, rgba(0,0,0,.5), transparent)";
  const parts = [...el.children], u = film.h / 1080;
  const end = film.tl.to(parts, { y: [40 * u, 0], opacity: [0, 1] }, { at, dur: 0.8, stagger: 0.12 });
  if (leave != null) film.tl.to(parts, { opacity: 0 }, { at: leave, dur: 0.4, grow: false });
  return { shown: end, el };
}
