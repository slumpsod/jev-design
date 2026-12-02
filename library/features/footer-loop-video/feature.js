// library/features/footer-loop-video/feature.js
// The page ends on a silent full-bleed loop held by a poster, its desktop and phone cuts chosen at load, sitting on
// a ground colour sampled from the clip's own edge so it bleeds into the page instead of looking like an embedded
// player. Infinite, once then hold, while hovered, on click, or poster only. Our own build of the technique in
// library/sources/sites/newmix.yaml (study only). No library. Reduced motion and Save-Data keep the poster.
import { reducedMotion, coarsePointer } from "../../demo-kit/kit.js";

export const defaults = {
  "source-desktop": null,               // one mp4/webm url (or an array of urls, best first)
  "source-mobile": null,                // a separate re-cropped cut; chosen under 700px or in portrait
  poster: null,                         // a still of the first frame; a string, or {desktop, mobile}
  placement: "full-bleed-last-section", // | band-above-footer-rules | inset-card
  height: 100,                          // percent of the section the frame fills
  fit: "cover",                         // | contain | none
  position: "50% 50%",
  "loop-mode": "infinite",              // | once-then-hold | hover-only | click-plays | poster-only
  autoplay: true,
  "playback-rate": 1,
  "in-point": 0,                        // s
  "out-point": 0,                       // s; 0 = the clip's own end
  "end-fade": 0.3,                      // s the clip dips to its ground before the seam and back after it (0 = hard loop)
  "bleed-colour": "auto",               // auto = sampled from the poster's edge; or a CSS colour
  "bleed-edge": 0,                      // percent of the frame's top that dissolves into the ground above it
  "overlay-lockup": "real-text",        // | none - hides the page's own .footer-loop-video-lockup
  "duotone-filter": false,
  "duotone-dark": "#14110f", "duotone-light": "#f3e9d8",
  dim: 0,                               // 0..1 of the ground laid over the clip, for type on top
  "pause-offscreen": true,
  preload: "metadata",                  // | auto | none
  "play-once-per-visit": false,
  control: true,                        // a small pause/play button (a loop longer than 5 s needs one)
  captions: "decorative-hidden",        // or one sentence describing the loop
  "poster-breathe": false,
  "poster-breathe-seconds": 18,
};
let uid = 0;

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const host = root && root.nodeType === 1 ? root : document.body;
  if (getComputedStyle(host).position === "static") host.style.position = "relative";
  const id = "flv" + (++uid);
  const frame = document.createElement("div");
  frame.className = "footer-loop-video-frame";
  frame.innerHTML = `<div class="footer-loop-video-media"><div class="footer-loop-video-poster" aria-hidden="true"></div></div><div class="footer-loop-video-shade" aria-hidden="true"></div>
    <svg width="0" height="0" aria-hidden="true" style="position:absolute"><filter id="${id}" color-interpolation-filters="sRGB"><feColorMatrix type="saturate" values="0"/><feComponentTransfer><feFuncR type="table"/><feFuncG type="table"/><feFuncB type="table"/></feComponentTransfer></filter></svg>`;
  host.prepend(frame);
  const media = frame.firstElementChild, poster = media.firstElementChild;
  const saveData = !!navigator.connection?.saveData;
  const mq = matchMedia("(max-width: 700px), (max-aspect-ratio: 3/4)");
  let video = null, btn = null, raf = 0, onScreen = false, hovering = false, wants = false, done = false, dead = false, ground = null;

  const still = () => reducedMotion || saveData || k["loop-mode"] === "poster-only";
  const posterSrc = () => k.poster && typeof k.poster === "object" ? (mq.matches ? k.poster.mobile || k.poster.desktop : k.poster.desktop) : k.poster;
  const sources = () => [].concat((mq.matches ? k["source-mobile"] || k["source-desktop"] : k["source-desktop"] || k["source-mobile"]) || []);
  const inP = () => Math.max(0, k["in-point"]);
  const outP = () => { const d = video?.duration || 0; return k["out-point"] > inP() ? Math.min(k["out-point"], d || k["out-point"]) : d; };

  // the ground: the mean of the picture's outer 4 percent, so the page's own colour meets the clip's edge
  async function sample(src) {
    try {
      const im = new Image(); im.crossOrigin = "anonymous"; im.src = src; await im.decode();
      const c = document.createElement("canvas"); c.width = 64; c.height = 64; const x = c.getContext("2d", { willReadFrequently: true });
      x.drawImage(im, 0, 0, 64, 64); const d = x.getImageData(0, 0, 64, 64).data; let r = 0, g = 0, b = 0, n = 0;
      for (let yy = 0; yy < 64; yy++) for (let xx = 0; xx < 64; xx++) if (yy < 3 || (xx < 3 || xx > 60) && yy < 40) { const i = (yy * 64 + xx) * 4; r += d[i]; g += d[i + 1]; b += d[i + 2]; n++; }
      return `rgb(${Math.round(r / n)}, ${Math.round(g / n)}, ${Math.round(b / n)})`;
    } catch { return null; }
  }
  async function setGround() {
    const want = k["bleed-colour"];
    ground = want && want !== "auto" ? want : (posterSrc() && await sample(posterSrc())) || "transparent";
    if (dead) return;
    host.style.setProperty("--bleed", ground);
    host.dispatchEvent(new CustomEvent("bleed-colour", { bubbles: true, detail: { colour: ground } }));
  }
  function style() {
    frame.dataset.placement = k.placement; frame.dataset.lockup = k["overlay-lockup"];
    const p = (n, v) => frame.style.setProperty(n, v);
    p("--h", k.height + "%"); p("--fit", k.fit); p("--pos", k.position); p("--dim", k.dim); p("--edge", k["bleed-edge"] + "%");
    p("--breathe", k["poster-breathe-seconds"] + "s");
    poster.style.backgroundImage = posterSrc() ? `url("${posterSrc()}")` : "";
    poster.dataset.breathe = k["poster-breathe"] && !reducedMotion ? "on" : "off";
    host.querySelectorAll(".footer-loop-video-lockup").forEach(el => { el.style.visibility = k["overlay-lockup"] === "none" ? "hidden" : ""; });
    const hex = (c) => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16) / 255), a = hex(k["duotone-dark"]), b = hex(k["duotone-light"]);
    frame.querySelectorAll("feFuncR, feFuncG, feFuncB").forEach((f, i) => f.setAttribute("tableValues", `${a[i]} ${b[i]}`));
    media.style.filter = k["duotone-filter"] ? `url(#${id})` : "";
    if (video) video.playbackRate = k["playback-rate"];
  }
  function makeVideo() {
    video?.remove(); video = null; btn?.remove(); btn = null; frame.classList.remove("is-playing");
    const src = sources();
    if (!src.length || still()) { frame.dataset.state = "poster"; return; }
    video = document.createElement("video");
    Object.assign(video, { className: "footer-loop-video-clip", muted: true, playsInline: true, preload: k.preload, disablePictureInPicture: true });
    video.setAttribute("muted", ""); video.setAttribute("playsinline", "");
    if (k.captions === "decorative-hidden") video.setAttribute("aria-hidden", "true"); else { video.setAttribute("role", "img"); video.setAttribute("aria-label", k.captions); }
    src.forEach(s => { const e = document.createElement("source"); e.src = s; e.type = /\.webm(\?|$)/.test(s) ? "video/webm" : "video/mp4"; video.append(e); });
    media.append(video);
    video.addEventListener("loadedmetadata", () => { video.playbackRate = k["playback-rate"]; if (inP()) video.currentTime = inP(); });
    video.addEventListener("playing", () => frame.classList.add("is-playing"));
    frame.dataset.state = "video";
    const needsButton = k.control || k["loop-mode"] === "click-plays";
    if (needsButton) {
      btn = document.createElement("button"); btn.type = "button"; btn.className = "footer-loop-video-control";
      btn.innerHTML = '<svg viewBox="0 0 20 20" aria-hidden="true"><path class="pl" d="M7 4.5v11l9-5.5z"/><path class="pa" d="M6 4.5h2.8v11H6zM11.2 4.5H14v11h-2.8z"/></svg>';
      btn.addEventListener("click", () => { wants = !(wants && !video.paused); if (wants && done) { done = false; video.currentTime = inP(); } sync(); });
      frame.append(btn);
    }
    done = k["play-once-per-visit"] && !!sessionStorage.getItem("jev-loop-seen");
    wants = k.autoplay && !["hover-only", "click-plays"].includes(k["loop-mode"]) && !done;
    if (done) video.addEventListener("loadedmetadata", () => { video.currentTime = outP(); frame.classList.add("is-playing"); }, { once: true });
    sync();
  }
  function sync() {
    if (!video) return;
    const go = !done && (onScreen || !k["pause-offscreen"]) && (k["loop-mode"] === "hover-only" ? hovering || wants : wants);
    if (go && video.paused) video.play().catch(() => {}); else if (!go && !video.paused) video.pause();
    if (btn) { btn.dataset.playing = String(go); btn.setAttribute("aria-label", go ? "Pause the film" : "Play the film"); }
    cancelAnimationFrame(raf); if (go) raf = requestAnimationFrame(tick);
  }
  function tick() {
    raf = requestAnimationFrame(tick);
    if (!video || !video.duration) return;
    const a = inP(), b = outP(), t = video.currentTime, f = Math.min(k["end-fade"], (b - a) / 3);
    if (t < a - .05) video.currentTime = a;
    if (t >= b - .04) {
      if (k["loop-mode"] === "once-then-hold" || k["play-once-per-visit"]) {
        done = true; video.pause(); video.style.opacity = ""; sessionStorage.setItem("jev-loop-seen", "1"); sync(); return;
      }
      video.currentTime = a; video.play().catch(() => {});
    }
    const hold = k["loop-mode"] === "once-then-hold" || k["play-once-per-visit"];
    video.style.opacity = f > 0 && !hold ? Math.min(1, Math.max(.0, Math.min((t - a) / f + .0, (b - t) / f))).toFixed(3) : "";
    frame.classList.toggle("is-faded", f > 0 && !hold);
  }
  const over = () => { hovering = true; sync(); }, out = () => { hovering = false; sync(); };
  host.addEventListener("pointerenter", over); host.addEventListener("pointerleave", out);
  if (coarsePointer) host.addEventListener("pointerdown", over);
  const io = new IntersectionObserver(([e]) => { onScreen = e.isIntersecting; sync(); }, { threshold: .05 });
  io.observe(frame);
  const onCut = () => { style(); makeVideo(); setGround(); };
  mq.addEventListener("change", onCut);
  style(); makeVideo(); await setGround();

  const REMAKE = ["source-desktop", "source-mobile", "loop-mode", "autoplay", "preload", "control", "play-once-per-visit", "captions"];
  return {
    get state() { return video ? "video" : "poster"; }, frame, get video() { return video; }, get ground() { return ground; },
    play() { wants = true; done = false; sync(); }, pause() { wants = false; sync(); },
    update(next) {
      const ch = Object.keys(next).filter(n => next[n] !== k[n]); Object.assign(k, next); style();
      if (ch.some(n => REMAKE.includes(n))) makeVideo();
      if (ch.some(n => ["in-point", "out-point", "end-fade"].includes(n)) && video) { done = false; video.style.opacity = ""; if (video.duration) video.currentTime = inP(); sync(); }
      if (ch.includes("bleed-colour") || ch.includes("poster")) setGround();
    },
    destroy() {
      dead = true; cancelAnimationFrame(raf); io.disconnect(); mq.removeEventListener("change", onCut);
      host.removeEventListener("pointerenter", over); host.removeEventListener("pointerleave", out); host.removeEventListener("pointerdown", over);
      video?.pause(); frame.remove(); host.style.removeProperty("--bleed");
    },
  };
}
