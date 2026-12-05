// Canvas 2D post-processing chain over video: a clip is repainted every frame through a stack of switchable effects
// (vignette, scanlines, CRT curvature, chromatic aberration, noise, bloom, film grain, glitch, RGB split, blur,
// halftone, pixelate, film dust, colour overlay) with a toggle + intensity row per effect.
// Written from the YAML recipe with plain Canvas 2D (no library). Original code, no third-party source adapted.
import { clips } from "../../demo-kit/kit.js";

export const EFFECTS = [
  // name, default intensity (0-100), default on
  ["vignette", 55, true], ["scanlines", 40, true], ["crt-curvature", 35, false], ["chromatic-ab", 45, true],
  ["noise", 25, false], ["bloom", 60, true], ["film-grain", 50, true], ["glitch", 50, false],
  ["rgb-split", 40, false], ["blur", 30, false], ["halftone", 70, false], ["pixelate", 50, false],
  ["film-dust", 45, false], ["color-overlay", 35, false],
];
// the order the chain runs in (colour/geometry first, texture last)
export const ORDER = ["blur", "pixelate", "halftone", "rgb-split", "chromatic-ab", "bloom", "glitch", "color-overlay",
  "noise", "crt-curvature", "scanlines", "vignette", "film-grain", "film-dust"];

export const defaults = {
  source: null,                       // an HTMLVideoElement, a URL string, or null (first bundled clip)
  poster: null,
  effects: EFFECTS.map(([name, value, on]) => ({ name, value, on })),
  "effect-order": ORDER,
  "control-panel": "overlay-left",    // overlay-left | bar-below | corner-pill
  sliders: true,
  "work-scale": 0.75,
  "fps-cap": 30,
  "canvas-size": "860x754",
  "pixelate-cell": 8,
  "scanline-pitch": 3,
  "bloom-threshold": 0.7,
  "bloom-radius": 12,
  "grain-opacity": 0.12,
  "grain-tile": 128,
  "glitch-frequency": 2000,
  "rgb-split-px": 3,
  "halftone-cell": 6,
  tint: "none",
  "pixelated-render": true,
  "pause-offscreen": true,
};

const label = n => n.replace(/-/g, " ").replace(/\b(ab)\b/, "aberration");
const mk = (tag, cls, parent) => { const e = document.createElement(tag); if (cls) e.className = cls; parent?.append(e); return e; };
const cv = (w, h) => { const c = document.createElement("canvas"); c.width = Math.max(1, w | 0); c.height = Math.max(1, h | 0); return c; };

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  k.effects = (knobs.effects || defaults.effects).map(e => ({ ...e }));
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const state = new Map(k.effects.map(e => [e.name, e]));

  // ---- DOM
  const wrap = mk("div", "cpfx", root);
  const stage = mk("div", "cpfx-stage", wrap);
  const canvas = mk("canvas", "cpfx-canvas", stage);
  const panel = mk("div", "cpfx-panel", wrap);
  const pillBtn = mk("button", "cpfx-pill", wrap);
  pillBtn.type = "button"; pillBtn.textContent = "Effects"; pillBtn.setAttribute("aria-expanded", "false");
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  const rows = new Map();
  function buildPanel() {
    panel.textContent = "";
    rows.clear();
    for (const e of k.effects) {
      const row = mk("div", "cpfx-row", panel);
      const b = mk("button", "cpfx-toggle", row);
      b.type = "button"; b.textContent = label(e.name); b.setAttribute("aria-pressed", String(!!e.on));
      const r = mk("input", "cpfx-range", row);
      r.type = "range"; r.min = 0; r.max = 100; r.value = e.value; r.setAttribute("aria-label", label(e.name) + " intensity");
      r.style.setProperty("--v", e.value + "%");
      b.onclick = () => set(e.name, { on: !state.get(e.name).on });
      r.oninput = () => set(e.name, { value: +r.value, ...(state.get(e.name).on ? {} : { on: true }) });
      rows.set(e.name, { row, b, r });
    }
    applyPanelMode();
  }
  function applyPanelMode() {
    wrap.dataset.panel = k["control-panel"];
    for (const { r } of rows.values()) r.hidden = !k.sliders;
  }
  pillBtn.onclick = () => { const o = wrap.classList.toggle("cpfx-open"); pillBtn.setAttribute("aria-expanded", String(o)); };
  function set(name, patch) {
    const e = state.get(name); if (!e) return;
    Object.assign(e, patch);
    const ui = rows.get(name);
    if (ui) { ui.b.setAttribute("aria-pressed", String(!!e.on)); ui.r.value = e.value; ui.r.style.setProperty("--v", e.value + "%"); }
    kick();
  }
  buildPanel();
  [...panel.querySelectorAll(".cpfx-range")].forEach(r => r.addEventListener("pointerdown", e => e.stopPropagation()));

  // ---- source
  let video = k.source instanceof HTMLVideoElement ? k.source : null;
  let ownVideo = false;
  function makeVideo(src) {
    const v = document.createElement("video");
    v.muted = true; v.loop = true; v.playsInline = true; v.crossOrigin = "anonymous"; v.preload = "auto";
    v.setAttribute("muted", ""); v.src = src; return v;
  }
  async function setSource(src) {
    if (ownVideo && video) { video.pause(); video.removeAttribute("src"); video.load(); }
    if (src instanceof HTMLVideoElement) { video = src; ownVideo = false; }
    else { video = makeVideo(src || (await clips({ ids: ["bust_turn"] }))[0].mp4); ownVideo = true; }
    await new Promise(res => { if (video.readyState >= 2) res(); else { video.addEventListener("loadeddata", res, { once: true }); video.addEventListener("error", res, { once: true }); setTimeout(res, 4000); } });
    sizeCanvases();
    if (reduce) { try { video.currentTime = Math.min(2, (video.duration || 4) / 3); } catch {} video.pause(); await new Promise(r => setTimeout(r, 250)); }
    else video.play().catch(() => {});
    kick();
  }

  // ---- buffers, allocated once per size
  let W = 0, H = 0, work, wctx, tmp, tctx, small, sctx, bl, blctx, grainTile, dustSeed = 0, scanTile = null, scanPitch = 0, grainSize = 0;
  function parseSize() { const [w, h] = String(k["canvas-size"]).toLowerCase().split("x").map(Number); return [w || 860, h || 754]; }
  function sizeCanvases() {
    const [aw, ah] = parseSize();
    wrap.style.setProperty("--cpfx-w", aw + "px"); stage.style.aspectRatio = `${aw} / ${ah}`;
    const s = Math.min(1, Math.max(0.25, k["work-scale"]));
    const nw = Math.round(aw * s), nh = Math.round(ah * s);
    if (nw === W && nh === H && work) return;
    W = nw; H = nh;
    canvas.width = W; canvas.height = H;
    work = cv(W, H); wctx = work.getContext("2d", { willReadFrequently: true });
    tmp = cv(W, H); tctx = tmp.getContext("2d");
    small = cv(Math.ceil(W / 4), Math.ceil(H / 4)); sctx = small.getContext("2d", { willReadFrequently: true });
    bl = cv(small.width, small.height); blctx = bl.getContext("2d");
    ch = [cv(W, H), cv(W, H), cv(W, H)];
    makeGrain();
  }
  let ch = [];
  function makeGrain() {
    const n = Math.round(k["grain-tile"]); if (n === grainSize && grainTile) return;
    grainSize = n; grainTile = cv(n, n);
    const g = grainTile.getContext("2d"), d = g.createImageData(n, n);
    for (let i = 0; i < d.data.length; i += 4) { const v = 80 + Math.random() * 175; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 255; }
    g.putImageData(d, 0, 0);
  }
  function makeScan() {
    const p = Math.round(k["scanline-pitch"]); if (p === scanPitch && scanTile) return;
    scanPitch = p; scanTile = cv(4, p);
    const g = scanTile.getContext("2d"); g.fillStyle = "#000"; g.fillRect(0, 0, 4, Math.max(1, Math.floor(p / 3)));
  }

  // ---- effects: each reads and writes `work` through wctx, `a` = intensity 0..1
  function copyToTmp() { tctx.globalCompositeOperation = "copy"; tctx.drawImage(work, 0, 0); tctx.globalCompositeOperation = "source-over"; }
  function channels(src) {
    const cols = ["#ff0000", "#00ff00", "#0000ff"];
    for (let i = 0; i < 3; i++) {
      const g = ch[i].getContext("2d");
      g.globalCompositeOperation = "copy"; g.drawImage(src, 0, 0);
      g.globalCompositeOperation = "multiply"; g.fillStyle = cols[i]; g.fillRect(0, 0, W, H);
      g.globalCompositeOperation = "source-over";
    }
  }
  const FX = {
    blur(a) { copyToTmp(); wctx.save(); wctx.filter = `blur(${(a * 7 * W / 640).toFixed(1)}px)`; wctx.drawImage(tmp, 0, 0); wctx.restore(); },
    pixelate(a) {
      const cell = Math.max(2, Math.round(k["pixelate-cell"] * (0.4 + a * 1.2) * W / 640));
      const sw = Math.max(1, Math.ceil(W / cell)), sh = Math.max(1, Math.ceil(H / cell));
      tctx.imageSmoothingEnabled = true; tctx.clearRect(0, 0, W, H); tctx.drawImage(work, 0, 0, sw, sh);
      wctx.imageSmoothingEnabled = false; wctx.drawImage(tmp, 0, 0, sw, sh, 0, 0, sw * cell, sh * cell); wctx.imageSmoothingEnabled = true;
    },
    halftone(a) {
      const cell = Math.max(3, Math.round(k["halftone-cell"] * W / 640));
      const sw = Math.ceil(W / cell), sh = Math.ceil(H / cell);
      const s = cv(sw, sh), sg = s.getContext("2d", { willReadFrequently: true });
      sg.drawImage(work, 0, 0, sw, sh);
      const px = sg.getImageData(0, 0, sw, sh).data;
      tctx.fillStyle = "#0b0b0d"; tctx.fillRect(0, 0, W, H);
      for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) {
        const i = (y * sw + x) * 4, l = (0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2]) / 255;
        const r = Math.sqrt(l) * cell * 0.62; if (r < 0.4) continue;
        tctx.fillStyle = `rgb(${Math.min(255, px[i] * 1.2)},${Math.min(255, px[i + 1] * 1.2)},${Math.min(255, px[i + 2] * 1.2)})`;
        tctx.beginPath(); tctx.arc(x * cell + cell / 2, y * cell + cell / 2, r, 0, 6.2832); tctx.fill();
      }
      wctx.globalAlpha = Math.min(1, a * 1.2); wctx.drawImage(tmp, 0, 0); wctx.globalAlpha = 1;
    },
    "rgb-split"(a) {
      const d = k["rgb-split-px"] * (0.3 + a * 1.7) * W / 640; copyToTmp(); channels(tmp);
      wctx.fillStyle = "#000"; wctx.fillRect(0, 0, W, H); wctx.globalCompositeOperation = "lighter";
      wctx.drawImage(ch[0], -d, -d * 0.4); wctx.drawImage(ch[1], 0, 0); wctx.drawImage(ch[2], d, d * 0.4);
      wctx.globalCompositeOperation = "source-over";
    },
    "chromatic-ab"(a) {
      const z = 0.006 + a * 0.02; copyToTmp(); channels(tmp);
      wctx.fillStyle = "#000"; wctx.fillRect(0, 0, W, H); wctx.globalCompositeOperation = "lighter";
      const zoom = (c, f) => wctx.drawImage(c, -W * f / 2, -H * f / 2, W * (1 + f), H * (1 + f));
      zoom(ch[0], z); zoom(ch[1], 0); zoom(ch[2], -z);
      wctx.globalCompositeOperation = "source-over";
    },
    bloom(a) {
      sctx.drawImage(work, 0, 0, small.width, small.height);
      const img = sctx.getImageData(0, 0, small.width, small.height), d = img.data, t = k["bloom-threshold"] * 255, sc = 1 / (255 - t);
      for (let i = 0; i < d.length; i += 4) {
        const l = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2], m = l > t ? (l - t) * sc * 2.2 : 0;
        d[i] *= m; d[i + 1] *= m; d[i + 2] *= m;
      }
      sctx.putImageData(img, 0, 0);
      blctx.clearRect(0, 0, bl.width, bl.height); blctx.filter = `blur(${Math.max(1, k["bloom-radius"] * W / 640 / 4)}px)`;
      blctx.drawImage(small, 0, 0); blctx.filter = "none";
      wctx.globalCompositeOperation = "lighter"; wctx.globalAlpha = Math.min(1, a * 1.6); wctx.drawImage(bl, 0, 0, W, H);
      wctx.drawImage(bl, 0, 0, W, H); wctx.globalAlpha = 1; wctx.globalCompositeOperation = "source-over";
    },
    glitch(a, now) {
      const period = k["glitch-frequency"], t = now % period;
      if (t > 260 && !(a > 0.85 && Math.random() < 0.02)) return;
      copyToTmp(); const n = 3 + Math.round(a * 9);
      for (let i = 0; i < n; i++) {
        const y = Math.random() * H, h = 4 + Math.random() * H * 0.08 * (0.4 + a), dx = (Math.random() - 0.5) * W * 0.14 * (0.3 + a);
        wctx.drawImage(tmp, 0, y, W, h, dx, y, W, h);
        if (Math.random() < 0.4) { wctx.globalCompositeOperation = "screen"; wctx.fillStyle = Math.random() < .5 ? "rgba(255,0,60,.22)" : "rgba(0,200,255,.22)"; wctx.fillRect(dx, y, W, h); wctx.globalCompositeOperation = "source-over"; }
      }
    },
    "color-overlay"(a) {
      const c = k.tint && k.tint !== "none" ? k.tint : "#ff6a2b";
      wctx.globalCompositeOperation = "soft-light"; wctx.globalAlpha = Math.min(1, a * 1.4); wctx.fillStyle = c; wctx.fillRect(0, 0, W, H);
      wctx.globalCompositeOperation = "multiply"; wctx.globalAlpha = a * 0.35; wctx.fillRect(0, 0, W, H);
      wctx.globalAlpha = 1; wctx.globalCompositeOperation = "source-over";
    },
    noise(a) {
      const o = [Math.random() * grainSize | 0, Math.random() * grainSize | 0];
      wctx.save(); wctx.globalCompositeOperation = "overlay"; wctx.globalAlpha = a * 0.7;
      wctx.fillStyle = wctx.createPattern(grainTile, "repeat"); wctx.translate(-o[0], -o[1]); wctx.fillRect(0, 0, W + grainSize, H + grainSize); wctx.restore();
    },
    "crt-curvature"(a) {
      copyToTmp(); wctx.fillStyle = "#000"; wctx.fillRect(0, 0, W, H);
      const slices = 72, k1 = 0.07 * a;
      for (let i = 0; i < slices; i++) {
        const x0 = i * W / slices, u = ((i + 0.5) / slices) * 2 - 1, f = 1 - k1 * u * u * 2.2, sw = W / slices;
        const dh = H * f; wctx.drawImage(tmp, x0, 0, sw + 1, H, x0 - u * W * k1 * 0.25 * 0 , (H - dh) / 2, sw + 1, dh);
      }
      const g = wctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.42, W / 2, H / 2, Math.max(W, H) * 0.78);
      g.addColorStop(0, "rgba(0,0,0,0)"); g.addColorStop(1, `rgba(0,0,0,${0.55 * a + 0.2})`); wctx.fillStyle = g; wctx.fillRect(0, 0, W, H);
    },
    scanlines(a) { makeScan(); wctx.save(); wctx.globalAlpha = Math.min(1, a * 0.9); wctx.fillStyle = wctx.createPattern(scanTile, "repeat"); wctx.fillRect(0, 0, W, H); wctx.restore(); },
    vignette(a) {
      const g = wctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.25, W / 2, H / 2, Math.hypot(W, H) * 0.55);
      g.addColorStop(0, "rgba(0,0,0,0)"); g.addColorStop(1, `rgba(0,0,0,${Math.min(0.95, a * 1.1)})`);
      wctx.fillStyle = g; wctx.fillRect(0, 0, W, H);
    },
    "film-grain"(a) {
      const o = [Math.random() * grainSize | 0, Math.random() * grainSize | 0];
      wctx.save(); wctx.globalCompositeOperation = "soft-light"; wctx.globalAlpha = Math.min(1, k["grain-opacity"] * 4 * a + 0.05);
      wctx.fillStyle = wctx.createPattern(grainTile, "repeat"); wctx.translate(-o[0], -o[1]); wctx.fillRect(0, 0, W + grainSize, H + grainSize); wctx.restore();
    },
    "film-dust"(a) {
      wctx.save(); const n = 3 + Math.round(a * 16);
      for (let i = 0; i < n; i++) {
        const x = Math.random() * W, y = Math.random() * H, r = Math.random() * 1.6 * W / 640 + 0.3;
        wctx.fillStyle = `rgba(255,250,235,${0.25 + Math.random() * 0.5})`; wctx.beginPath(); wctx.arc(x, y, r, 0, 6.2832); wctx.fill();
        if (Math.random() < 0.12) { wctx.strokeStyle = "rgba(255,250,235,.35)"; wctx.lineWidth = .7; wctx.beginPath(); wctx.moveTo(x, y); wctx.quadraticCurveTo(x + 10 * Math.random(), y + 8, x + 18 * Math.random(), y + 14 * Math.random()); wctx.stroke(); }
      }
      wctx.restore();
    },
  };

  // ---- loop
  let raf = 0, last = 0, visible = true, destroyed = false, needStill = true;
  function frame(now) {
    raf = 0; if (destroyed) return;
    const min = 1000 / Math.max(1, k["fps-cap"]);
    if (!(reduce && !needStill)) {
      if (now - last >= min - 1) { last = now; draw(now); needStill = false; }
    }
    schedule();
  }
  function schedule() {
    if (raf || destroyed) return;
    if (reduce && !needStill) return;
    if (k["pause-offscreen"] && !visible) return;
    raf = requestAnimationFrame(frame);
  }
  function kick() { needStill = true; last = 0; schedule(); }
  function draw(now) {
    if (!video || !work) return;
    const vw = video.videoWidth || 16, vh = video.videoHeight || 9, s = Math.max(W / vw, H / vh);
    wctx.globalCompositeOperation = "source-over"; wctx.fillStyle = "#000"; wctx.fillRect(0, 0, W, H);
    if (video.readyState >= 2) wctx.drawImage(video, (W - vw * s) / 2, (H - vh * s) / 2, vw * s, vh * s);
    for (const name of k["effect-order"]) {
      const e = state.get(name), fx = FX[name];
      if (e && e.on && e.value > 0 && fx) fx(e.value / 100, now);
    }
    ctx.drawImage(work, 0, 0);
  }
  const io = new IntersectionObserver(es => { visible = es[0].isIntersecting; if (visible) { if (video && !reduce) video.play().catch(() => {}); schedule(); } else if (k["pause-offscreen"] && video && !reduce) video.pause(); }, { threshold: 0.05 });
  io.observe(stage);

  function applyStatic() {
    canvas.style.imageRendering = k["pixelated-render"] ? "pixelated" : "auto";
    applyPanelMode();
  }
  await setSource(k.source instanceof HTMLVideoElement ? k.source : typeof k.source === "string" ? k.source : null);
  applyStatic(); kick();

  return {
    set, setSource,
    get state() { return k.effects.map(e => ({ ...state.get(e.name) })); },
    setAll(map) { for (const e of k.effects) set(e.name, map[e.name] ? { on: true, value: map[e.name] } : { on: false }); },
    update(next = {}) {
      const { effects, source, ...rest } = next;
      Object.assign(k, rest);
      if (effects) for (const e of effects) if (state.has(e.name)) set(e.name, e);
      if ("work-scale" in rest || "canvas-size" in rest) { W = 0; sizeCanvases(); }
      if ("grain-tile" in rest) makeGrain();
      if ("scanline-pitch" in rest) makeScan();
      applyStatic(); kick();
    },
    destroy() { destroyed = true; cancelAnimationFrame(raf); io.disconnect(); if (ownVideo && video) { video.pause(); video.removeAttribute("src"); } wrap.remove(); },
  };
}
