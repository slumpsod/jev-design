// library/features/vcr-static-intro/feature.js
// A veil of grey TV static with a VCR tracking band drifting over it and a pixel-font label; it fades out when the
// hero's media is ready. Written from library/features/vcr-static-intro.yaml. No third-party code: one low-resolution
// 2D canvas, a noise tile drawn at random offsets each frame, scaled up with image-rendering: pixelated.
const css = new URL("./feature.css", import.meta.url).href;
const font = "https://fonts.googleapis.com/css2?family=Press+Start+2P&display=swap";

export const defaults = {
  scope: "hero", "noise-scale": 0.25, "pixel-size": 3, "noise-contrast": 0.8, tint: "#808080", "tracking-band": true,
  "band-height": 80, "band-speed": 40, "band-brightness": 0.5, label: "Loading tape", "label-size": 16, "label-colour": "#ffffff",
  gate: "media-ready", hold: 900, "max-wait": 4000, "fade-time": 450, skippable: true, "once-per-visit": false,
  osd: true, "await-page": false,   // true: the page calls mediaReady() itself instead of the module watching the hero's img/video
};

const hex = (h) => { const n = parseInt(h.replace("#", "").padEnd(6, "0").slice(0, 6), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  for (const [rel, href] of [["stylesheet", css], ["stylesheet", font]]) if (!document.querySelector(`link[href="${href}"]`)) { const l = document.createElement("link"); l.rel = rel; l.href = href; document.head.append(l); }
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (k["once-per-visit"] && sessionStorage.getItem("vcr-static-intro")) return { update() {}, replay() {}, mediaReady() {}, destroy() {}, skipped: true };
  let veil, cv, g, tile, raf = 0, t0 = 0, last = 0, bandY = 0, done = false, mediaOk = false, holdOk = false, timers = [], dead = false, W = 0, H = 0, res = 0;
  const T = (fn, ms) => { const id = setTimeout(fn, ms); timers.push(id); return id; };
  const pos = getComputedStyle(root).position; if (k.scope === "hero" && pos === "static") root.style.position = "relative";

  function makeTile() {
    const s = 256, c = document.createElement("canvas"); c.width = c.height = s; const x = c.getContext("2d"), im = x.createImageData(s, s), [r, gg, b] = hex(k.tint), blk = Math.max(1, Math.round(k["pixel-size"] / 3)), con = k["noise-contrast"];
    for (let y = 0; y < s; y += blk) for (let xx = 0; xx < s; xx += blk) { const v = 0.5 + (Math.random() - 0.5) * con * 1.6, f = Math.max(0, Math.min(1.6, v * 1.3)); for (let j = 0; j < blk; j++) for (let i = 0; i < blk; i++) { const p = ((y + j) * s + xx + i) * 4; if (p >= im.data.length) continue; im.data[p] = r * f; im.data[p + 1] = gg * f; im.data[p + 2] = b * f; im.data[p + 3] = 255; } }
    x.putImageData(im, 0, 0); tile = c;
  }
  function size() {
    const w = k.scope === "full-page" ? innerWidth : root.clientWidth, h = k.scope === "full-page" ? innerHeight : root.clientHeight;
    W = w; H = h; res = Math.max(0.05, k["noise-scale"] * 3 / Math.max(1, k["pixel-size"]) * (k["pixel-size"] > 3 ? 1 : 1));
    cv.width = Math.max(8, Math.ceil(w * Math.min(res, 1))); cv.height = Math.max(8, Math.ceil(h * Math.min(res, 1)));
  }
  function frame(now) {
    raf = requestAnimationFrame(frame); if (!t0) t0 = last = now; const dt = Math.min(0.1, (now - last) / 1000); last = now;
    const w = cv.width, h = cv.height, sc = w / Math.max(1, W);
    // noise: the tile at a random offset, covering the buffer
    for (let ty = -((Math.random() * 256) | 0); ty < h; ty += 256) for (let tx = -((Math.random() * 256) | 0); tx < w; tx += 256) g.drawImage(tile, tx, ty);
    if (k["tracking-band"]) {
      bandY = (bandY + k["band-speed"] * dt) % (H + k["band-height"]); const bh = k["band-height"] * sc, y = (bandY - k["band-height"]) * sc;
      // the band: jittered, brighter rows with a thin bright leading edge
      for (let i = 0; i < 6; i++) { const ry = y + (bh / 6) * i, off = ((Math.random() - 0.5) * 36 * (1 - Math.abs(i - 2.5) / 3)) | 0; g.drawImage(cv, 0, ry, w, bh / 6, off, ry, w, bh / 6); }
      const gr = g.createLinearGradient(0, y, 0, y + bh); gr.addColorStop(0, "rgba(255,255,255,0)"); gr.addColorStop(.12, `rgba(255,255,255,${k["band-brightness"] * 0.55})`); gr.addColorStop(.7, `rgba(255,255,255,${k["band-brightness"] * 0.28})`); gr.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = gr; g.fillRect(0, y, w, bh); g.fillStyle = `rgba(255,255,255,${Math.min(1, k["band-brightness"] * 1.1)})`; g.fillRect(0, y + bh * 0.1, w, Math.max(1, sc * 2));
    }
    // a faint scan roll and edge darkening so it reads as glass, not a flat fill
    g.fillStyle = "rgba(0,0,0,.18)"; for (let y = 0; y < h; y += 3) g.fillRect(0, y, w, 1);
    if (veil.querySelector(".vcr-osd.br")) veil.querySelector(".vcr-osd.br").textContent = "SP  0:00:" + String(Math.floor((now - t0) / 1000) % 60).padStart(2, "0");
  }
  function build() {
    veil = document.createElement("div"); veil.className = "vcr-static-intro"; veil.dataset.scope = k.scope; veil.setAttribute("role", "status"); veil.setAttribute("aria-label", "Loading");
    cv = document.createElement("canvas"); veil.append(cv); g = cv.getContext("2d"); g.imageSmoothingEnabled = false;
    const lab = document.createElement("div"); lab.className = "vcr-label"; lab.textContent = k.label; veil.append(lab);
    if (k.osd) { const a = document.createElement("div"); a.className = "vcr-osd tl"; a.textContent = "PLAY ▶"; const b = document.createElement("div"); b.className = "vcr-osd br"; veil.append(a, b); }
    style(); (k.scope === "full-page" ? document.body : root).append(veil); makeTile(); size();
    if (reduced) { veil.dataset.still = ""; cv.style.display = "none"; veil.style.background = "#0c0c0d"; } else raf = requestAnimationFrame(frame);
    if (k.skippable) { veil.addEventListener("pointerdown", skip); addEventListener("keydown", skip); }
  }
  function style() { veil.style.setProperty("--vcr-fade", k["fade-time"] + "ms"); veil.style.setProperty("--vcr-label", k["label-colour"]); veil.style.setProperty("--vcr-label-size", k["label-size"] + "px"); veil.dataset.scope = k.scope; veil.querySelector(".vcr-label").textContent = k.label; }
  function gateCheck() {
    if (done) return; const g2 = k.gate, ok = g2 === "media-ready" ? mediaOk : g2 === "min-time" ? holdOk : (mediaOk && holdOk); if (ok) exit();
  }
  function exit() {
    if (done) return; done = true; cancel(); veil.dataset.out = ""; if (k["once-per-visit"]) sessionStorage.setItem("vcr-static-intro", "1");
    T(() => { cancelAnimationFrame(raf); veil.remove(); root.dispatchEvent(new CustomEvent("vcr:done", { bubbles: true })); }, k["fade-time"] + 30);
  }
  const skip = (e) => { if (e.type === "keydown" && e.key === "Tab") return; exit(); };
  function cancel() { removeEventListener("keydown", skip); }
  function watchMedia() {
    const els = [...root.querySelectorAll("video, img")]; if (!els.length || k.gate === "min-time") { if (k.gate !== "min-time") mediaOk = true; return; }
    Promise.all(els.map(e => e.tagName === "VIDEO" ? (e.readyState >= 2 ? 0 : new Promise(r => e.addEventListener("loadeddata", r, { once: true }))) : e.decode().catch(() => {}))).then(() => { /* the page may still call mediaReady() later: it is the stronger signal */ if (!k["await-page"]) { mediaOk = true; gateCheck(); } });
  }
  function start() {
    done = false; mediaOk = false; holdOk = false; t0 = 0; bandY = 0; build();
    T(() => { holdOk = true; gateCheck(); }, k.hold); T(exit, k["max-wait"]);
    if (!k["await-page"]) watchMedia();
  }
  start();

  return {
    mediaReady() { mediaOk = true; gateCheck(); },
    replay() { done = true; timers.forEach(clearTimeout); timers = []; cancelAnimationFrame(raf); veil?.remove(); cancel(); start(); },
    update(next) { const re = ["noise-contrast", "tint", "pixel-size"].some(n => n in next); Object.assign(k, next); if (veil && !done) { style(); makeTile(); size(); } },
    destroy() { dead = true; timers.forEach(clearTimeout); cancelAnimationFrame(raf); cancel(); veil?.remove(); },
  };
}
