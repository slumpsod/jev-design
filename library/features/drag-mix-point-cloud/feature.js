// library/features/drag-mix-point-cloud/feature.js
//
// The hero you can mix with your hand: a few thousand points standing on the page ground that the
// pointer shears into a stretched wedge, easing back afterwards into whatever shape they were holding.
//
// Build recipe (the YAML `how`): a dumb render - three.js Points with the BUILT-IN material patched
// in place by onBeforeCompile (one extra attribute + varying, one colour-mix uniform and two colour
// uniforms) - and the physics entirely on the CPU behind a coarse neighbour grid that accumulates a
// pressure per cell, integrated with an exponential lerp so 30 fps and 144 fps feel identical.
// Adapted from three.js examples webgl_points_sprites + webgl_points_wavy (MIT, (c) three.js authors) -
//   the patched-material-for-an-extra-attribute pattern and the per-particle CPU update loop.
// Adapted from three.js src/renderers/shaders/ShaderLib/points.glsl.js (MIT, (c) three.js authors) -
//   the exact chunk names this patch keys on: <color_pars_vertex>, <color_vertex>, <color_pars_fragment>,
//   <color_fragment>.
// Our own build of the technique described in library/sources/sites/newmix.yaml (study only - none of
//   that site's code, copy, marks, images or fonts are used). No GSAP here: this loop owns its own clock.
//
// Shared with glyph-cloud-morph-scrub: sampleText() / samplePath() / lerpExp(), and the live arrays
// published on window.jevCloud ({fields, api, morph, colourMix, hooks}) so a scroll feature can write
// the cloud's targets and colour mix from one number.
import { CDN, reducedMotion, coarsePointer } from "../../demo-kit/kit.js";

export const defaults = {
  "point-count": 4000,
  "point-count-phone": 1200,
  "point-size": 0.7,                    // multiplier on min(devicePixelRatio, 2)
  "size-attenuation": false,
  "point-colour": "#ffffff",
  "colour-mix-uniform": true,
  "colour-mix-pair": ["#ffffff", "#000000"],
  "per-point-alpha": true,
  "soft-edge": "round-falloff",         // | hard-square | ring
  "depth-write": false,
  "force-radius": 120,
  "pointer-force": 1.0,
  "grid-cell-size": 90,
  "pressure-decay": 0.86,
  "friction": 0.82,
  "return-rate": 2.2,
  "modes": "combined",
  "mode-weights": "drift 0.35, breath 0.2, wind 0.15",
  "idle-motion": true,
  "shape-source": "sampled glyph or mark target positions (see glyph-cloud-morph-scrub) or a random blob",
  "scatter-jitter": 0,
  "drag-affordance": "label-plus-icon",  // | icon-only | none
  "affordance-text": "drag to mix",
  "affordance-tone": "#a4a4a4",
  "touch-drag": "drag-on-hero-only",
  "park-when-hidden": true,
  "frame-rate-cap": 60,
  "entrance": "gather-from-noise",      // | rise-from-baseline | fade-in | none
  "background-colour": "#000000",
  "trail-alpha": 0,
};

const norm = (base, over) => {           // knobs may be written "point-count" or pointCount; both work
  const out = {};
  for (const key in over) {
    const dashed = key.replace(/[A-Z]/g, (c) => "-" + c.toLowerCase());
    if (dashed in base) out[dashed] = over[key]; else out[key] = over[key];
  }
  return { ...base, ...out };
};

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const lerpExp = (rate, dt) => 1 - Math.exp(-clamp(rate, 0, 40) * clamp(dt, 0, 0.1));
const easeOut3 = (p) => 1 - Math.pow(1 - clamp(p, 0, 1), 3);

// ---------------------------------------------------------------- sampling: type or mark -> targets
export async function sampleText({ text = "", font = "", tracking = -0.02, step = 4, fill = 0.35,
  size = 200, lines = 1, weight = 700 } = {}) {
  const rows = (Array.isArray(text) ? text : String(text).split("\n")).slice(0, Math.max(1, lines));
  const fam = (font || getComputedStyle(document.documentElement).getPropertyValue("--font-display")
    || "system-ui").trim();
  if (document.fonts) { try { await document.fonts.ready; } catch (e) {} }
  const px = Math.max(10, Math.round(size / rows.length));
  const probe = document.createElement("canvas").getContext("2d");
  probe.font = `${weight} ${px}px ${fam}`;
  let wMax = 0;
  rows.forEach((ln) => { wMax = Math.max(wMax, probe.measureText(ln).width * (1 + tracking)); });
  const pad = px * 0.4;
  const cw = Math.ceil(wMax + pad * 2), ch = Math.ceil(px * rows.length * 1.18 + pad * 2);
  const cv = document.createElement("canvas"); cv.width = cw; cv.height = ch;
  const g = cv.getContext("2d");
  g.font = probe.font; g.fillStyle = "#fff"; g.textBaseline = "middle";
  rows.forEach((ln, li) => {
    let x = (cw - probe.measureText(ln).width * (1 + tracking)) / 2;
    const y = pad + px * (li + 0.5) * 1.18;
    for (const chr of ln) { g.fillText(chr, x, y); x += probe.measureText(chr).width * (1 + tracking); }
  });
  return harvest(g.getImageData(0, 0, cw, ch).data, cw, ch, step, fill, cw / 2, ch / 2, 1);
}

export function samplePath({ d = "", step = 4, fill = 0.35, size = 200, viewBox = [0, 0, 34, 34] } = {}) {
  const [vx, vy, vw, vh] = viewBox;
  const sc = size / Math.max(vw, vh);
  const cw = Math.ceil(vw * sc) + 8, ch = Math.ceil(vh * sc) + 8;
  const cv = document.createElement("canvas"); cv.width = cw; cv.height = ch;
  const g = cv.getContext("2d");
  g.translate(4 - vx * sc, 4 - vy * sc); g.scale(sc, sc);
  g.fillStyle = "#fff"; g.fill(new Path2D(d), "nonzero");
  return harvest(g.getImageData(0, 0, cw, ch).data, cw, ch, step, fill, cw / 2, ch / 2, 1 / sc);
}

function harvest(px, cw, ch, step, fill, ox, oy, scale) {
  const solid = (x, y) => x >= 0 && y >= 0 && x < cw && y < ch && px[(y * cw + x) * 4 + 3] > 127;
  const out = [];
  for (let y = 0; y < ch; y += step) for (let x = 0; x < cw; x += step) {
    if (!solid(x, y)) continue;
    const edge = !solid(x + step, y) || !solid(x - step, y) || !solid(x, y + step) || !solid(x, y - step);
    if (edge || Math.random() < fill) out.push((x - ox) * scale, (y - oy) * scale);
  }
  return { positions: new Float32Array(out), width: cw, height: ch };
}

// ---------------------------------------------------------------- the ambient mode table
const MODES = {
  drift: (n, t, x, y) => [Math.sin(t * 0.35 + n * 6.283) * 7, Math.cos(t * 0.27 + n * 5.1) * 7],
  wind: (n, t, x, y) => [14 + Math.sin(t * 0.6 + n * 6.283) * 5, Math.sin(t * 0.5 + x * 0.004) * 9],
  breath: (n, t, x, y) => { const r = Math.hypot(x, y) || 1, s = Math.sin(t * 0.9) * 9; return [x / r * s, y / r * s]; },
  spiral: (n, t, x, y) => { const r = Math.hypot(x, y) || 1; return [-y / r * 4, x / r * 4]; },
  wave: (n, t, x, y) => [0, Math.sin(x * 0.012 + t * 1.4) * 10],
  "wind-gather": (n, t, x, y) => { const r = Math.hypot(x, y) || 1; return [x / r * -4 + 10, y / r * -4]; },
  "wave-reveal": (n, t, x, y) => [Math.sin(t * 2 + n * 3) * 3, Math.cos(x * 0.02 + t) * 4],
  "layered-wind": (n, t, x, y) => [10 + Math.sin(t + n * 6.283) * 6 + Math.sin(t * 3.1 + y * 0.01) * 4,
    Math.sin(t * 1.2 + x * 0.006) * 8],
};
const parseWeights = (s) => {
  const w = {};
  String(s).replace(/\s+/g, " ").split(",").forEach((pair) => {
    const m = pair.trim().match(/^([a-z][a-z-]*)\s+(-?[0-9.]+)$/i);
    if (m && MODES[m[1]]) w[m[1]] = parseFloat(m[2]);
  });
  return w;
};

// ---------------------------------------------------------------- mount
export async function mount(root, knobs = {}) {
  const k = norm(defaults, knobs);
  const host = root && root.nodeType === 1 ? root : document.body;
  const canvas = document.createElement("canvas");
  canvas.className = "drag-mix-point-cloud-stage";
  host.appendChild(canvas);

  let THREE = null;
  try { THREE = await import(CDN.three); } catch (e) { THREE = null; }
  let renderer = null;
  if (THREE) { try { renderer = new THREE.WebGLRenderer({ canvas, alpha: false, antialias: false }); }
    catch (e) { renderer = null; } }
  if (!renderer) {                                        // no_webgl: a plate, not a fake 3D
    canvas.remove();
    const plate = document.createElement("div");
    plate.className = "drag-mix-point-cloud-plate"; plate.dataset.state = "no-webgl";
    plate.textContent = k["affordance-text"];
    host.appendChild(plate);
    window.jevCloud = { webgl: false, state: "no-webgl" };
    return { state: "no-webgl", update: () => {}, destroy: () => plate.remove() };
  }

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  renderer.setPixelRatio(dpr);
  renderer.setClearColor(new THREE.Color(k["background-colour"]), 1);
  renderer.autoClear = true;
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -4000, 4000);

  let w = 0, h = 0;
  let fields = null, geometry = null, material = null, points = null, unis = null;
  let cell = 90, gw = 0, gh = 0;
  let press = null, fxs = null, fys = null, dens = null;
  const hooks = [];

  const ptr = { x: 0, y: 0, ex: 0, ey: 0, vx: 0, vy: 0, evx: 0, evy: 0, down: false, over: false, amp: 0 };

  const build = () => {
    w = Math.max(1, canvas.clientWidth || window.innerWidth);
    h = Math.max(1, canvas.clientHeight || window.innerHeight);
    const phone = window.innerWidth < 700;
    const count = Math.round(clamp(k[phone ? "point-count-phone" : "point-count"], 50, 60000));
    renderer.setSize(w, h, false);
    camera.left = -w / 2; camera.right = w / 2; camera.top = h / 2; camera.bottom = -h / 2;
    camera.updateProjectionMatrix();
    cell = Math.max(10, k["grid-cell-size"]);
    gw = Math.ceil(w / cell) + 2; gh = Math.ceil(h / cell) + 2;
    press = new Float32Array(gw * gh); fxs = new Float32Array(gw * gh);
    fys = new Float32Array(gw * gh); dens = new Float32Array(gw * gh);

    if (points) { scene.remove(points); geometry.dispose(); }
    const hx = new Float32Array(count), hy = new Float32Array(count);
    const px = new Float32Array(count), py = new Float32Array(count);
    const vx = new Float32Array(count), vy = new Float32Array(count);
    const ax = new Float32Array(count), ay = new Float32Array(count);   // arrangement A (the arrival shape)
    const bx = new Float32Array(count), by = new Float32Array(count);   // arrangement B (the morph target)
    const base = new Float32Array(count), n = new Float32Array(count), stagger = new Float32Array(count);
    const buf = new Float32Array(count * 3), alphaBuf = new Float32Array(count);
    const blobR = Math.min(w, h) * 0.36;
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * blobR * (w > h ? 1.4 : 1);
      ax[i] = hx[i] = Math.cos(a) * r; ay[i] = hy[i] = Math.sin(a) * r;
      if (k["entrance"] === "gather-from-noise") { px[i] = (Math.random() - 0.5) * w; py[i] = (Math.random() - 0.5) * h; }
      else { px[i] = hx[i]; py[i] = hy[i]; }
      base[i] = 0.5 + Math.random() * 0.5; n[i] = Math.random();
      stagger[i] = k["entrance"] === "gather-from-noise" ? Math.random() * 0.6 : 0;
    }
    const geo = new THREE.BufferGeometry();
    const posAttr = new THREE.BufferAttribute(buf, 3);
    const alphaAttr = new THREE.BufferAttribute(alphaBuf, 1);
    geo.setAttribute("position", posAttr);
    geo.setAttribute("aAlpha", alphaAttr);
    const mat = new THREE.PointsMaterial({
      color: new THREE.Color(k["point-colour"]),
      size: clamp(k["point-size"], 0.05, 8) * dpr,
      sizeAttenuation: !!k["size-attenuation"],
      transparent: true, depthWrite: !!k["depth-write"], depthTest: false,
    });
    const u = { uColorA: { value: new THREE.Color(k["colour-mix-pair"][0]) },
                uColorB: { value: new THREE.Color(k["colour-mix-pair"][1]) },
                uColorMix: { value: 0 } };
    mat.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader
        .replace("#include <color_pars_vertex>",
          "#include <color_pars_vertex>\nattribute float aAlpha;\nvarying float vAlpha;")
        .replace("#include <color_vertex>", "#include <color_vertex>\nvAlpha = aAlpha;");
      let edgeChunk = "";                        // how each point sprite is drawn: soft dot, ring or hard square
      if (k["soft-edge"] === "round-falloff")
        edgeChunk = "\n{ float d = length( gl_PointCoord - vec2( 0.5 ) ); if ( d > 0.5 ) discard;"
          + " diffuseColor.a *= smoothstep( 0.5, 0.22, d ); }";
      else if (k["soft-edge"] === "ring")
        edgeChunk = "\n{ float d = length( gl_PointCoord - vec2( 0.5 ) );"
          + " diffuseColor.a *= smoothstep( 0.5, 0.44, d ) * smoothstep( 0.26, 0.36, d ); }";
      sh.fragmentShader = sh.fragmentShader
        .replace("#include <color_pars_fragment>",
          "#include <color_pars_fragment>\nuniform vec3 uColorA;\nuniform vec3 uColorB;\nuniform float uColorMix;\nvarying float vAlpha;")
        .replace("#include <color_fragment>",
          "diffuseColor.rgb = mix(uColorA, uColorB, uColorMix);\ndiffuseColor.a *= vAlpha;" + edgeChunk);
      Object.assign(sh.uniforms, u);
      mat.userData.unis = u;
    };
    const pts = new THREE.Points(geo, mat);
    scene.add(pts);
    geometry = geo; material = mat; points = pts; unis = u;
    fields = { count, hx, hy, px, py, vx, vy, ax, ay, bx, by, base, n, stagger, posAttr, alphaAttr, buf, alphaBuf };
    const stats = () => renderer ? { frames: framesSeen, parked: parked, points: renderer.info.render.points,
                                 calls: renderer.info.render.calls, size: mat.size, dpr: dpr,
                                 w: renderer.domElement.width, h: renderer.domElement.height } : null;
  window.jevCloud = Object.assign(window.jevCloud || {}, { fields, api: null, morph: 0, colourMix: 0, hooks, webgl: true, stats });
  };
  build();

  const onMove = (e) => {
    const r = canvas.getBoundingClientRect();
    const cx = e.clientX - r.left - r.width / 2, cy = -(e.clientY - r.top - r.height / 2);
    ptr.vx += cx - ptr.x; ptr.vy += cy - ptr.y;
    ptr.x = cx; ptr.y = cy; ptr.over = true;
  };
  const onDown = (e) => { if (coarsePointer && k["touch-drag"] === "drag-on-hero-only") {
      const r = canvas.getBoundingClientRect();
      if (e.clientY < r.top || e.clientY > r.bottom) return;
    }
    ptr.down = true; onMove(e); };
  const onUp = () => { ptr.down = false; };
  const onLeave = () => { ptr.over = false; ptr.down = false; };
  const evs = [["pointermove", onMove], ["pointerdown", onDown], ["pointerup", onUp],
    ["pointerleave", onLeave], ["blur", onUp]];
  for (const [t, o] of evs) window.addEventListener(t, o, { passive: true });

  let aff = null;
  if (k["drag-affordance"] !== "none") {
    aff = document.createElement("div");
    aff.className = "drag-mix-point-cloud-affordance";
    aff.innerHTML = `<svg viewBox="0 0 40 16" aria-hidden="true"><path d="M3 8h34M10 3.2 4 8l6 4.8M30 3.2 36 8l-6 4.8" `
      + `fill="none" stroke="currentColor" stroke-width="1.4"/></svg>`
      + (k["drag-affordance"] === "label-plus-icon" ? `<span>${k["affordance-text"]}</span>` : "");
    aff.style.setProperty("--affordance-tone", k["affordance-tone"]);
    host.appendChild(aff);
  }

  let raf = 0, parked = false, last = performance.now(), t0 = performance.now();
  let weights = parseWeights(k["mode-weights"]);

  let framesSeen = 0;
  const frame = (now) => {
    raf = requestAnimationFrame(frame);
    const minStep = 1000 / clamp(k["frame-rate-cap"], 20, 120);
    if (now - last < minStep - 1.5) return;
    const dt = clamp((now - last) / 1000, 0, 0.05); last = now;
    if (parked || !fields) return;
    framesSeen++;
    const t = (now - t0) / 1000;

    // 1) the pointer, damped twice: position fast, strength slow
    const pe = lerpExp(24, dt), ae = lerpExp(4.5, dt);
    ptr.ex += (ptr.x - ptr.ex) * pe; ptr.ey += (ptr.y - ptr.ey) * pe;
    ptr.evx += (ptr.vx - ptr.evx) * pe; ptr.evy += (ptr.vy - ptr.evy) * pe;
    const want = (ptr.down ? 1 : ptr.over ? 0.45 : 0) * (coarsePointer ? 1 : 1);
    ptr.amp += (want - ptr.amp) * ae;
    ptr.vx *= 0.55; ptr.vy *= 0.55;

    // 2) the neighbour grid: decay, then inject the pointer's own velocity around where it is
    const decay = Math.pow(clamp(k["pressure-decay"], 0.3, 0.995), dt * 60);
    for (let i = 0; i < press.length; i++) { press[i] *= decay; fxs[i] *= decay; fys[i] *= decay; dens[i] = 0; }
    if (ptr.amp > 0.01) {
      const rad = clamp(k["force-radius"], 20, 900) / cell;
      const cx = (ptr.ex + w / 2) / cell, cy = (h / 2 - ptr.ey) / cell;
      const ri = Math.ceil(rad);
      for (let gy = Math.floor(cy - ri); gy <= cy + ri; gy++) for (let gx = Math.floor(cx - ri); gx <= cx + ri; gx++) {
        if (gx < 0 || gy < 0 || gx >= gw || gy >= gh) continue;
        const d = Math.hypot(gx - cx, gy - cy) / rad; if (d > 1) continue;
        const fall = 1 - d * d, id = gy * gw + gx;
        press[id] += ptr.amp * fall * (0.5 + Math.hypot(ptr.evx, ptr.evy) * 0.05);
        fxs[id] += ptr.evx * fall * 0.07; fys[id] += -ptr.evy * fall * 0.07;
      }
    }

    // 3) the homes: a second arrangement (if one was published) is mixed in with a per-particle lag,
    //    unless a hook (glyph-cloud-morph-scrub) writes the homes itself
    const f = fields;
    const jc = window.jevCloud;
    const morphP = clamp(jc?.morph ?? 0, 0, 1);
    const hookRan = hooks.some((fn) => { fn(t, dt, f); return true; });
    if (f.bx.some((v) => v !== 0) && !hookRan) {
      for (let i = 0; i < f.count; i++) {
        const lag = easeOut3(clamp(morphP * 1.3 - f.n[i] * 0.3, 0, 1));
        f.hx[i] = f.ax[i] + (f.bx[i] - f.ax[i]) * lag;
        f.hy[i] = f.ay[i] + (f.by[i] - f.ay[i]) * lag;
      }
    }
    for (let i = 0; i < f.count; i++) {
      const gx = ((f.px[i] + w / 2) / cell) | 0, gy = ((h / 2 - f.py[i]) / cell) | 0;
      if (gx >= 0 && gy >= 0 && gx < gw && gy < gh) dens[gy * gw + gx]++;
    }

    // 4) integrate
    const fr = Math.pow(clamp(k["friction"], 0.2, 0.995), dt * 60);
    const retBase = lerpExp(clamp(k["return-rate"], 0.05, 20), dt);
    const idle = reducedMotion ? 0 : (k["idle-motion"] ? 1 : 0);
    const named = MODES[k["modes"]] ? MODES[k["modes"]] : null;
    const singleW = named ? (weights[k["modes"]] ?? 1) : 0;
    for (let i = 0; i < f.count; i++) {
      const ent = k["entrance"] === "none" ? 1 : easeOut3((t - f.stagger[i]) / 1.25);
      const gx = ((f.px[i] + w / 2) / cell) | 0, gy = ((h / 2 - f.py[i]) / cell) | 0;
      let fx = 0, fy = 0;
      if (gx >= 0 && gy >= 0 && gx < gw && gy < gh) {
        const id = gy * gw + gx;
        const pf = press[id] * (1 + dens[id] * 0.05) * clamp(k["pointer-force"], 0, 8);
        fx += fxs[id] * pf; fy += fys[id] * pf;
      }
      if (idle) {
        if (named) { const a = named(f.n[i], t, f.px[i], f.py[i]); fx += a[0] * singleW; fy += a[1] * singleW; }
        else for (const [nm, wt] of Object.entries(weights)) {
          const mfn = MODES[nm]; if (!mfn) continue;
          const a = mfn(f.n[i], t, f.px[i], f.py[i]); fx += a[0] * wt; fy += a[1] * wt;
        }
      }
      let tgtX = f.hx[i] + k["scatter-jitter"] * (f.n[i] - 0.5) * 2;
      let tgtY = f.hy[i];
      if (k["entrance"] === "rise-from-baseline") {
        tgtY += -(h / 2) * (1 - clamp((t - f.stagger[i]) / 1.3, 0, 1));
      }
      const ret = retBase * (k["entrance"] === "gather-from-noise" ? 1 + 2.2 * (1 - ent) : 1);
      f.vx[i] = f.vx[i] * fr + fx * dt; f.vy[i] = f.vy[i] * fr + fy * dt;
      f.px[i] += (tgtX - f.px[i]) * ret + f.vx[i] * dt;
      f.py[i] += (tgtY - f.py[i]) * ret + f.vy[i] * dt;
      f.buf[i * 3] = f.px[i]; f.buf[i * 3 + 1] = f.py[i];
      f.alphaBuf[i] = f.base[i] * (k["entrance"] === "none" ? 1 : clamp(ent * (reducedMotion ? 3 : 1), 0, 1));
    }
    f.posAttr.needsUpdate = true; f.alphaAttr.needsUpdate = true;

    if (unis) {
      const cm = jc?.colourMix ?? morphP;
      unis.uColorMix.value = clamp(k["colour-mix-uniform"] ? cm : 0, 0, 1);
      unis.uColorA.value.set(k["colour-mix-pair"][0]);
      unis.uColorB.value.set(k["colour-mix-pair"][1]);
    }
    if (k["trail-alpha"] > 0) { renderer.autoClear = false; }
    renderer.render(scene, camera);
  };
  const start = () => { if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); } };
  start();

  const ro = new ResizeObserver(() => {
    if (canvas.clientWidth !== w || canvas.clientHeight !== h) build();
  });
  ro.observe(canvas);
  const io = new IntersectionObserver((es) => {
    parked = k["park-when-hidden"] && !es.some((e) => e.isIntersecting && e.intersectionRatio > 0.02);
  });
  io.observe(canvas);

  const api = {
    state: "ready",
    update(next) {
      const prev = { ...k };
      Object.assign(k, norm(k, next));
      if (k["point-count"] !== prev["point-count"] || k["point-count-phone"] !== prev["point-count-phone"]
        || k["grid-cell-size"] !== prev["grid-cell-size"] || k["entrance"] !== prev["entrance"]) { build(); }
      if (material) {
        material.size = clamp(k["point-size"], 0.05, 8) * dpr;
        material.color.set(k["point-colour"]);
        if (material.userData.unis) {
          material.userData.unis.uColorA.value.set(k["colour-mix-pair"][0]);
          material.userData.unis.uColorB.value.set(k["colour-mix-pair"][1]);
        }
      }
      weights = parseWeights(k["mode-weights"]);
      if (aff) {
        aff.style.setProperty("--affordance-tone", k["affordance-tone"]);
        const sp = aff.querySelector("span"); if (sp) sp.textContent = k["affordance-text"];
      }
    },
    setLayout(which, arr) {                       // arr: flat x,y pairs in CSS px around the canvas centre
      const f = fields; if (!f) return;
      const src = arr.length >= 2 ? arr : [];
      const tgt = which === "A" ? [f.ax, f.ay] : [f.bx, f.by];
      for (let i = 0; i < f.count; i++) {
        tgt[0][i] = src[(i % (src.length / 2)) * 2] ?? 0;
        tgt[1][i] = src[(i % (src.length / 2)) * 2 + 1] ?? 0;
      }
      if (which === "A") for (let i = 0; i < f.count; i++) { f.hx[i] = f.ax[i]; f.hy[i] = f.ay[i]; }
    },
    setMorph(p) { if (window.jevCloud) window.jevCloud.morph = clamp(p, 0, 1); },
    setColourMix(v) { if (window.jevCloud) window.jevCloud.colourMix = clamp(v, 0, 1); },
    onFrame(fn) { hooks.push(fn); return () => { const i = hooks.indexOf(fn); if (i >= 0) hooks.splice(i, 1); }; },
    park() { parked = true; },
    resume() { parked = false; start(); },
    stats: () => renderer ? { points: renderer.info.render.points, calls: renderer.info.render.calls,
                             dpr: dpr, size: k["point-size"] * Math.min(dpr || 1, 2),
                             prog: renderer.info.programs && renderer.info.programs.length } : null,
    fields: () => fields,
    update2: null,
    destroy() {
      cancelAnimationFrame(raf); ro.disconnect(); io.disconnect();
      for (const [t, o] of evs) window.removeEventListener(t, o);
      canvas.remove(); aff && aff.remove();
      if (geometry) geometry.dispose(); if (material) material.dispose();
      if (window.jevCloud && window.jevCloud.fields === fields) window.jevCloud = null;
    },
  };
  if (window.jevCloud) window.jevCloud.api = api;
  return api;
}
