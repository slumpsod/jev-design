// library/features/device-screen-loop/feature.js
// A still picture of a device whose screen is quietly alive: a silent loop is laid into the drawn screen by its four
// corners (so it sits on an angled tube, through the picture's own object-fit crop), blended into the glass so the
// picture's reflections stay on top, with a warm-up, a tube texture, and light that spills out in the clip's own colour.
// Written from the layers probed for library/sources/sites/thibaut.yaml (study only). The request-when-in-view shape
// follows codrops/ScrollAnimationsGrid (MIT, (c) Codrops); no code is copied from it.
import { reducedMotion } from "../../demo-kit/kit.js";

export const defaults = {
  targets: "[data-dsl]",                // the picture frames; each holds an <img> and is positioned by the page
  render: [],                           // [{src, srcPhone, alt}] to fill the frames' pictures; or the page's own <img>
  aperture: [50, 46, 30, 30],           // one per frame: [x, y, w, h] (percent of the frame, x/y the centre) or four
                                        // corners [[x,y] tl, tr, br, bl] in percent of the picture
  "aperture-mobile": null,              // the same for narrow windows, when the phone has its own crop
  "aperture-inset": 0,                  // percent the loop sits inside its aperture
  "corner-radius": 4,                   // percent of the loop's width
  clips: [],                            // [{webm, mp4}]
  poster: [],                           // the clip's first frame
  "request-mode": "in-view-src",        // | preload-metadata | eager
  "pause-offscreen": true,
  fit: "cover",                         // | contain | fill
  "playback-rate": 1,
  "clip-blend": "normal",               // | screen | plus-lighter - screen keeps the glass's own reflections
  brightness: 1,
  "screen-tint": "#0be369", "tint-blend": "screen", "tint-alpha": 0,
  scanlines: "none",                    // | horizontal-lines | dot-matrix | crt-grid
  "scanline-size": 3, "scanline-strength": 0.35,
  vignette: 0.35,                       // how far the tube falls off toward its corners
  "glow-spill": true,
  "glow-colour": "from-clip",           // | screen-tint
  "glow-strength": 0.4, "glow-size": 2,
  "power-on": "crt",                    // | fade | none
  "power-seconds": 0.7,
  "breakpoint-variants": true,
  "click-to-play": false,               // each screen becomes a button that switches it on and off
};
// the projective map that takes a w x h box onto four points, as a CSS matrix3d
function quad(w, h, [p0, p1, p2, p3]) {
  const dx1 = p1[0] - p2[0], dx2 = p3[0] - p2[0], dx3 = p0[0] - p1[0] + p2[0] - p3[0], dy1 = p1[1] - p2[1], dy2 = p3[1] - p2[1], dy3 = p0[1] - p1[1] + p2[1] - p3[1];
  const det = dx1 * dy2 - dx2 * dy1 || 1e-6, g = (dx3 * dy2 - dx2 * dy3) / det, i = (dx1 * dy3 - dx3 * dy1) / det;
  const a = p1[0] - p0[0] + g * p1[0], b = p3[0] - p0[0] + i * p3[0], d = p1[1] - p0[1] + g * p1[1], e = p3[1] - p0[1] + i * p3[1];
  return `matrix3d(${[a / w, d / w, 0, g / w, b / h, e / h, 0, i / h, 0, 0, 1, 0, p0[0], p0[1], 0, 1].map(n => +n.toFixed(8)).join()})`;
}
export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const host = root?.nodeType === 1 ? root : document.body;
  const frames = [...(host.matches(k.targets) ? [host] : []), ...host.querySelectorAll(k.targets)];
  const mq = matchMedia("(max-width: 899px)"), ac = new AbortController();
  const px = document.createElement("canvas").getContext("2d", { willReadFrequently: true }); px.canvas.width = px.canvas.height = 4;

  const pick = (v, i) => { if (!v) return null; const one = typeof v[0] === "number" || (v.length === 4 && typeof v[0]?.[0] === "number" && v[0].length === 2); return one ? v : v[i] ?? v[v.length - 1]; };
  const apOf = i => (k["breakpoint-variants"] && mq.matches && pick(k["aperture-mobile"], i)) || pick(k.aperture, i) || [50, 46, 30, 30];

  const built = frames.map((frame, i) => {
    frame.classList.add("device-screen-loop-frame");
    const img = frame.querySelector("img"), shot = k.render?.[i];
    const spill = document.createElement("div"); spill.className = "device-screen-loop-spill"; spill.setAttribute("aria-hidden", "true");
    const ap = document.createElement("div"); ap.className = "device-screen-loop-aperture";
    ap.innerHTML = '<div class="device-screen-loop-glass"><img class="device-screen-loop-poster" alt=""><video class="device-screen-loop-video" aria-hidden="true"></video><i class="device-screen-loop-tint"></i><i class="device-screen-loop-scan"></i><i class="device-screen-loop-vignette"></i></div>';
    frame.append(spill, ap);
    const video = ap.querySelector("video"), poster = ap.querySelector("img");
    video.muted = video.defaultMuted = video.loop = video.playsInline = true; video.disablePictureInPicture = true;
    const rec = { i, frame, img, spill, ap, glass: ap.firstElementChild, video, poster, spec: null, opened: false, seen: false, on: !k["click-to-play"], btn: null };
    if (img && shot?.src) { img.src = mq.matches && shot.srcPhone ? shot.srcPhone : shot.src; if (shot.alt) img.alt = shot.alt; }
    img?.addEventListener("load", () => place(rec), { signal: ac.signal });
    video.addEventListener("playing", () => { if (!rec.lit) { rec.lit = true; ap.classList.add("is-on"); spill.classList.add("is-on"); } }, { signal: ac.signal });
    return rec;
  });

  function place(r) {
    const a = apOf(r.i), W = r.frame.clientWidth, H = r.frame.clientHeight; if (!W || !H) return;
    let pts;
    if (Array.isArray(a[0])) {                                  // picture percent, through the img's own box and object-fit
      const m = r.img, nw = m?.naturalWidth || 1, nh = m?.naturalHeight || 1, iw = m?.offsetWidth || W, ih = m?.offsetHeight || H, ox = m?.offsetLeft || 0, oy = m?.offsetTop || 0, cs = m ? getComputedStyle(m) : null;
      const f = cs?.objectFit || "fill", pos = (cs?.objectPosition || "50% 50%").split(" ").map(parseFloat), cover = Math.max(iw / nw, ih / nh), con = Math.min(iw / nw, ih / nh);
      const sx = f === "cover" ? cover : f === "contain" ? con : iw / nw, sy = f === "cover" ? cover : f === "contain" ? con : ih / nh, dx = ox + (iw - nw * sx) * pos[0] / 100, dy = oy + (ih - nh * sy) * pos[1] / 100;
      pts = a.map(([x, y]) => [dx + x / 100 * nw * sx, dy + y / 100 * nh * sy]);
    } else { const [x, y, w, h] = a.map(Number), l = (x - w / 2) / 100 * W, t = (y - h / 2) / 100 * H, rr = l + w / 100 * W, b = t + h / 100 * H; pts = [[l, t], [rr, t], [rr, b], [l, b]]; }
    const cx = (pts[0][0] + pts[1][0] + pts[2][0] + pts[3][0]) / 4, cy = (pts[0][1] + pts[1][1] + pts[2][1] + pts[3][1]) / 4, ins = 1 - k["aperture-inset"] * 2 / 100;
    pts = pts.map(([x, y]) => [cx + (x - cx) * ins, cy + (y - cy) * ins]);
    const len = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]), w = Math.max(8, Math.round((len(pts[0], pts[1]) + len(pts[3], pts[2])) / 2)), h = Math.max(8, Math.round((len(pts[0], pts[3]) + len(pts[1], pts[2])) / 2));
    r.ap.style.width = w + "px"; r.ap.style.height = h + "px"; r.ap.style.transform = quad(w, h, pts);
    const s = k["glow-size"]; Object.assign(r.spill.style, { left: cx - w * s / 2 + "px", top: cy - h * s / 2 + "px", width: w * s + "px", height: h * s + "px" });
  }
  function style(r) {
    const p = (n, v) => r.ap.style.setProperty(n, v);
    p("--fit", k.fit); p("--r", k["corner-radius"] + "% / " + k["corner-radius"] * 1.3 + "%"); p("--bright", k.brightness); p("--tint", k["screen-tint"]); p("--tint-a", k["tint-alpha"]); p("--tint-blend", k["tint-blend"]);
    p("--scan", k["scanline-size"] + "px"); p("--scan-a", k["scanline-strength"]); p("--vig", k.vignette); p("--power", k["power-seconds"] + "s");
    r.ap.style.mixBlendMode = k["clip-blend"]; r.ap.dataset.scan = k.scanlines; r.ap.dataset.power = reducedMotion ? "none" : k["power-on"];
    r.spill.style.display = k["glow-spill"] ? "" : "none"; r.spill.style.setProperty("--spill-a", k["glow-strength"]);
    if (k["glow-colour"] === "screen-tint") r.spill.style.setProperty("--spill", k["screen-tint"]);
    r.video.playbackRate = k["playback-rate"];
  }
  function load(r) {                                             // what this screen shows
    r.spec = k.clips?.[r.i] || null; r.opened = r.lit = false; r.ap.classList.remove("is-on"); r.spill.classList.remove("is-on");
    r.video.replaceChildren(); r.video.removeAttribute("src");
    const ps = k.poster?.[r.i]; r.poster.hidden = !ps; if (ps) r.poster.src = ps;
    r.video.preload = k["request-mode"] === "preload-metadata" ? "metadata" : "none";
    if (k["request-mode"] !== "in-view-src") open(r);
    if (reducedMotion && ps) { r.ap.classList.add("is-on"); r.poster.decode?.().then(() => glow(r, r.poster), () => {}); }
  }
  function open(r) {
    if (r.opened || !r.spec || reducedMotion) return; r.opened = true;
    for (const [e, t] of [["webm", "video/webm"], ["mp4", "video/mp4"]]) if (r.spec[e]) { const s = document.createElement("source"); s.type = t; s.src = r.spec[e]; r.video.append(s); }
    r.video.load();
  }
  function sync(r) {
    const go = !reducedMotion && r.on && (r.seen || !k["pause-offscreen"]);
    if (r.seen) open(r);
    if (go && r.opened) { r.video.playbackRate = k["playback-rate"]; if (r.video.paused) r.video.play().catch(() => {}); if (r.video.readyState > 2 && r.lit !== true) { r.lit = true; r.ap.classList.add("is-on"); r.spill.classList.add("is-on"); } }
    else if (!r.video.paused) r.video.pause();
    if (!r.on && !reducedMotion) { r.lit = false; r.ap.classList.remove("is-on"); r.spill.classList.remove("is-on"); }
  }
  function button(r) {
    r.btn?.remove(); r.btn = null; r.ap.style.pointerEvents = k["click-to-play"] ? "auto" : "";
    r.on = !k["click-to-play"] || r.on && r.lit;
    if (!k["click-to-play"] || reducedMotion) return;
    const b = r.btn = document.createElement("button"); b.type = "button"; b.className = "device-screen-loop-play";
    const say = () => { b.setAttribute("aria-label", r.on ? "Switch the screen off" : "Switch the screen on"); b.setAttribute("aria-pressed", String(!!r.on)); };
    b.addEventListener("click", () => { r.on = !r.on; say(); sync(r); }); say(); r.ap.append(b);
  }
  function glow(r, src) { try { px.drawImage(src, 0, 0, 4, 4); const d = px.getImageData(0, 0, 4, 4).data, c = [0, 0, 0]; for (let j = 0; j < 64; j += 4) { c[0] += d[j]; c[1] += d[j + 1]; c[2] += d[j + 2]; } r.spill.style.setProperty("--spill", `rgb(${c.map(n => Math.min(255, Math.round(n / 16 * 1.25))).join()})`); r.spill.classList.add("is-on"); } catch {} }
  const timer = setInterval(() => { if (k["glow-spill"] && k["glow-colour"] === "from-clip") built.forEach(r => r.lit && !r.video.paused && r.video.readyState > 1 && glow(r, r.video)); }, 160);
  const io = new IntersectionObserver(es => es.forEach(e => { const r = built.find(b => b.frame === e.target); if (r) { r.seen = e.isIntersecting; sync(r); } }), { rootMargin: "15% 0px" });
  const ro = new ResizeObserver(() => built.forEach(place));
  const relayout = () => built.forEach(place);
  mq.addEventListener("change", relayout);
  built.forEach(r => { style(r); load(r); button(r); place(r); io.observe(r.frame); ro.observe(r.frame); r.video.addEventListener("loadeddata", () => sync(r), { signal: ac.signal }); });

  return {
    frames: built,
    toggle(i = 0, on) { const r = built[i]; if (r) { r.on = on ?? !r.on; sync(r); } },
    update(next = {}) {
      const ch = Object.keys(next).filter(n => JSON.stringify(next[n]) !== JSON.stringify(k[n])); Object.assign(k, next);
      built.forEach(r => {
        style(r); place(r);
        if (ch.some(n => ["clips", "poster", "request-mode"].includes(n))) load(r);
        if (ch.includes("click-to-play")) button(r);
        if (ch.includes("power-on") || ch.includes("power-seconds")) { r.ap.classList.remove("is-on"); void r.ap.offsetWidth; if (r.on) r.ap.classList.add("is-on"); }
        sync(r);
      });
    },
    destroy() {
      clearInterval(timer); io.disconnect(); ro.disconnect(); ac.abort(); mq.removeEventListener("change", relayout);
      built.forEach(r => { r.video.pause(); r.ap.remove(); r.spill.remove(); r.frame.classList.remove("device-screen-loop-frame"); });
    },
  };
}
