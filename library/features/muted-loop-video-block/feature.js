// library/features/muted-loop-video-block/feature.js
//
// Case chapters carry their own footage: small muted looping clips with a poster and one mono caption, sized from
// the page's unit token. Autoplay is the fragile part of any such page, so the module does not trust it: it gates
// a clip on how far its chapter has arrived (play only once the chapter is really on screen), retries play() on a
// slow 900 ms pulse - the studied "Low Power Mode" nudge - and again on every pointer, keeps a hard cap on how
// many are running at once, and pauses whatever leaves the window.
//
// Our own build of the technique recorded in library/sources/sites/petrillo.yaml (study only - none of that
// site's markup, media, copy, code, fonts or assets are used). No third-party code (the YAML's `needs:` is empty).
// The library has no video assets yet, so when a block is given no sources the module draws its own looping clip
// on a canvas from the page's own colours (knob: no-source-clip) rather than shipping an empty hole: the block keeps
// its rhythm and its caption, and the design can swap real files in with the same knobs.
//
// Published contract: reads window.jevChapters.progress (0..1 of the arriving chapter) when present; writes
// --clip-t (0..1 loop position) on the block, and dispatches "jev:clip-start" on the host.
import { reducedMotion, coarsePointer } from "../../demo-kit/kit.js";

export const defaults = {
  "scope": "[data-video-block]",              // the blocks the page authored
  "sources": null,                            // [{webm, mp4}] in block order, or null to read data attributes
  poster: null,                                // per block: a poster URL, or a colour; null = --skin-ground
  "play-threshold": 4,                         // percent of the block's chapter progress before it switches on
  observe: "chapter-progress",                // | intersection-observer | always-on | click-to-play
  "nudge-interval": 900,                        // ms of the autoplay retry pulse
  "nudge-on-pointer": true,
  "pause-offscreen": true,
  "max-on-screen": 4,
  loop: true,
  "aspect": null,                                // "16/9" default per block; null = the block's own data-aspect
  fit: "cover",                                // | contain | crop-authored
  lazy: true,
  "phone-cut": null,                            // a lower-resolution source used under the phone breakpoint
  "caption-register": "mono",                   // | body - how the caption under the block reads
  "aria-mode": "described-by-caption",          // | decorative-hidden | labelled
  "reduced-motion-playback": "poster-only",     // | one-pass-once | slow-loop
  "playback-rate": 1,
  "poster-colour": null,                        // the block's own ground
  "no-source-clip": "canvas",                   // | poster-only - what a block with no files shows
};

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const host = (root && root.nodeType === 1) ? root : document.body;
  const off = [];
  const blocks = [...host.querySelectorAll(k["scope"])];
  if (!blocks.length) return { update: () => {}, state: () => ({ blocks: 0 }), destroy: () => {} };

  const clips = blocks.map((el, i) => {
    const src = (Array.isArray(k["sources"]) ? k["sources"][i] : null) ||
      (el.dataset ? { webm: el.dataset.srcWebm || null, mp4: el.dataset.srcMp4 || null } : null);
    const poster = k.poster ?? (el.dataset && el.dataset.poster) ?? null;
    const aspect = k["aspect"] ?? (el.dataset && el.dataset.aspect) ?? "16/9";
    const clip = { el, src, poster, aspect, node: null, kind: null, on: false, t: 0, raf: 0 };
    el.style.aspectRatio = String(aspect).replace("/", " / ");
    el.style.objectFit = k.fit === "contain" ? "contain" : "cover";
    el.style.setProperty("--clip-poster", k["poster-colour"] || "transparent");
    const cap = el.querySelector("[data-caption]") || el.querySelector("figcaption");
    if (cap) { cap.classList.add("muted-loop-video-block-caption"); cap.dataset.register = k["caption-register"]; }
    return clip;
  });

  // A real file when the design supplies one...
  function attachVideo(c) {
    const v = document.createElement("video");
    v.muted = true; v.loop = k.loop; v.playsInline = true; v.preload = "none";
    v.setAttribute("autoplay", "");
    if (c.poster) v.poster = String(c.poster);
    if (c.src?.webm) v.appendChild(Object.assign(document.createElement("source"), { src: c.src.webm, type: "video/webm" }));
    if (c.src?.mp4) v.appendChild(Object.assign(document.createElement("source"), { src: c.src.mp4, type: "video/mp4" }));
    if (k["phone-cut"] && matchMedia("(max-width: 700px)").matches && c["phone"]) v.poster = c["phone"];
    v.style.width = v.style.height = "100%"; v.style.objectFit = k.fit === "contain" ? "contain" : "cover";
    if (k["aria-mode"] === "decorative-hidden") { v.setAttribute("aria-hidden", "true"); }
    else if (k["aria-mode"] === "labelled") { v.setAttribute("role", "img");
      v.setAttribute("aria-label", (c.el.dataset.label || "a looping clip")); }
    c.el.appendChild(v); c.node = v; c.kind = "video";
  }
  // ...or our own looping vector clip on a canvas when it does not, drawn in the page's colours.
  function attachCanvas(c, i) {
    if (c.poster && /^https?:|\//.test(String(c.poster))) {          // a photo base frame, drawn cover-fit
      const im = new Image(); im.decoding = "async"; im.src = String(c.poster);
      c.img = im;
    }
    const cv = document.createElement("canvas");
    cv.width = 640; cv.height = Math.round(640 * evalR(c.aspect));
    cv.style.width = cv.style.height = "100%";
    cv.setAttribute("aria-hidden", "true");
    const g = cv.getContext("2d");
    c.el.appendChild(cv);
    c.node = cv; c.kind = "canvas"; c.g = g; c.i = i;
    c.el.style.background = k["poster-colour"] || "transparent";
  }
  function evalR(a) { const p = String(a).split(/[/x]/); return (+p[0] && +p[1]) ? +p[1] / +p[0] : 0.5625; }

  function draw(c, now) {
    const g = c.g, cv = c.node, w = cv.width, h = cv.height;
    const rate = Math.max(0.25, Math.min(2, +k["playback-rate"]));
    const t = (now / 1000) * rate;
    const cs = getComputedStyle(c.el);
    const ink = (cs.getPropertyValue("--skin-ink") || "#fff").trim();
    const acc = (cs.getPropertyValue("--accent") || ink).trim();
    g.clearRect(0, 0, w, h);
    g.fillStyle = k["poster-colour"] || "rgba(0,0,0,0.001)"; g.fillRect(0, 0, w, h);
    if (c.img && c.img.complete && c.img.naturalWidth) {              // the poster frame: cover-fit, no stretch
      const ir = c.img.naturalWidth / c.img.naturalHeight, cr = w / h;
      const sw = cr < ir ? c.img.naturalWidth : c.img.naturalWidth * cr / ir;
      const sh = sw / cr;
      const sx = (c.img.naturalWidth - sw) / 2, sy = (c.img.naturalHeight - sh) / 2;
      g.save(); g.globalAlpha = 0.92; g.drawImage(c.img, sx, sy, sw, sh, 0, 0, w, h); g.restore();
    }
    const n = 9;
    for (let i = 0; i < n; i++) {                       // a drifting contour lattice: enough motion to read as footage
      const ph = t * 0.6 + i * 0.35 + c.i * 0.7;
      const x = ((i / n) + ((t * 0.05) % 1)) % 1 * w;
      g.beginPath();
      for (let y = 0; y <= h; y += 8) {
        const dx = Math.sin(y * 0.02 + ph) * (w * 0.06) + Math.sin(ph * 1.7) * (w * 0.02);
        g.lineTo(x + dx, y);
      }
      g.strokeStyle = (i % 3 === 0) ? acc : ink;
      g.globalAlpha = (i % 3 === 0) ? 0.9 : 0.35;
      g.lineWidth = Math.max(1, w * 0.004);
      g.stroke();
    }
    g.globalAlpha = 1;
    c.t = (t % 1); c.el.style.setProperty("--clip-t", c.t.toFixed(3));
  }

  function shouldPlay(c) {
    if (k.observe === "always-on") return true;
    if (k.observe === "click-to-play") return !!c.manual;
    const J = window.jevChapters;
    if (k.observe === "chapter-progress" && J) {
      const ch = c.el.closest("[data-chapter]");
      const idx = [...host.querySelectorAll("[data-chapter]")].indexOf(ch);
      const here = (idx === J.index) ? J.progress : (idx < J.index ? 1 : 0);
      return here * 100 >= +k["play-threshold"];
    }
    return c.visible !== false;                    // intersection-observer branch
  }

  const io = new IntersectionObserver((es) => {
    es.forEach((e) => { const c = clips.find(x => x.el === e.target); if (c) c.visible = e.isIntersecting; });
    sync();
  }, { rootMargin: "120px" });
  clips.forEach((c) => io.observe(c.el));

  function sync() {
    const want = clips.map((c) => shouldPlay(c) && c.visible !== false);
    let budget = Math.max(1, +k["max-on-screen"]);
    const order = clips.map((c, i) => ({ c, i, a: (c.el.clientWidth * c.el.clientHeight) }))
      .sort((p, q) => q.a - p.a);
    order.forEach(({ c }) => {
      const go = want[clips.indexOf(c)];
      if (go && budget > 0) { budget--; start(c); } else stop(c);
    });
  }

  function start(c) {
    if (c.on) return;
    if (!c.node) {
      const hasFile = !!(c.src && (c.src.webm || c.src.mp4));
      if (hasFile) attachVideo(c);
      else if (k["no-source-clip"] === "canvas") attachCanvas(c, clips.indexOf(c));
      else { c.node = null; c.kind = "poster"; }
    }
    if (reducedMotion && k["reduced-motion-playback"] === "poster-only") { c.on = true; return; }
    if (c.kind === "video") {
      const p = c.node.play(); c.node.playbackRate = Math.max(0.25, Math.min(2, +k["playback-rate"]));
      if (p && p.catch) p.catch(() => { /* autoplay blocked: the nudge pulse will retry */ });
      if (reducedMotion && k["reduced-motion-playback"] === "one-pass-once") {
        c.node.loop = false; c.node.onended = () => { c.node.pause(); }; }
    } else if (c.kind === "canvas") {
      const loop = (now) => { if (!c.on) return; draw(c, now);
        if (!reducedMotion || k["reduced-motion-playback"] === "slow-loop") c.raf = requestAnimationFrame(loop); };
      c.raf = requestAnimationFrame(loop);
    }
    c.on = true;
    c.el.dispatchEvent(new CustomEvent("jev:clip-start", { bubbles: true, detail: { kind: c.kind } }));
  }
  function stop(c) {
    if (!c.on) return;
    if (c.kind === "video") c.node.pause();
    if (c.raf) cancelAnimationFrame(c.raf);
    c.raf = 0; c.on = false;
  }

  // the pulse: an autoplay that failed once is retried, and any pointer is a fresh gesture worth retrying on
  let pulse = setInterval(sync, Math.max(200, +k["nudge-interval"]));
  const nudged = () => { sync(); clips.forEach((c) => { if (c.kind === "video" && c.on && c.node.paused) c.node.play().catch(() => {}); }); };
  host.addEventListener("pointerdown", nudged); off.push(() => host.removeEventListener("pointerdown", nudged));
  const vis = () => { if (document.hidden) clips.forEach(stop); else sync(); };
  document.addEventListener("visibilitychange", vis);
  const resz = () => { clips.forEach((c) => { if (c.kind === "canvas") { c.node.width = 640; c.node.height = Math.round(640 * evalR(c.aspect)); } }); sync(); };
  addEventListener("resize", resz);
  sync();

  return {
    update(next) {
      Object.assign(k, next);
      clearInterval(pulse); pulse = setInterval(sync, Math.max(200, +k["nudge-interval"]));
      clips.forEach((c) => { if (c.kind === "video") c.node.playbackRate = Math.max(0.25, Math.min(2, +k["playback-rate"])); });
      sync();
    },
    playAll: () => clips.forEach((c) => { c.manual = true; start(c); }),
    state: () => ({ blocks: clips.length, playing: clips.filter((c) => c.on).length,
      kinds: clips.map((c) => c.kind || "unbound") }),
    destroy() { clearInterval(pulse); off.forEach(f => f()); document.removeEventListener("visibilitychange", vis);
      removeEventListener("resize", resz); io.disconnect(); clips.forEach((c) => { if (c.raf) cancelAnimationFrame(c.raf); c.node?.remove(); }); },
  };
}
