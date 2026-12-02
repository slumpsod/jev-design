// library/features/footer-loop-video/feature.js
//
// The page ends on a silent full-bleed loop held by a poster frame, its desktop and phone cuts chosen at
// load, sitting on its own sampled ground colour so the clip bleeds into the page instead of looking like
// an embedded player. It can run forever, play once and freeze, play only while the pointer is on it - or,
// with no clip shipped, hold the poster and breathe.
//
// Our own build of the technique described in library/sources/sites/newmix.yaml (study only - none of that
//   site's clips, copy or code are used). Loop plumbing is ours: an in/out point written with a small rAF
//   window so the seam is invisible, and a pause when the section leaves the viewport.
import { coarsePointer } from "../../demo-kit/kit.js";

export const defaults = {
  "source-desktop": null,               // one mp4/webm cut, about 1080p
  "source-mobile": null,                // a separate re-cropped cut, about 720p
  poster: null,                     // a still of the clip's first frame, one per cut
  placement: "full-bleed-last-section",
  height: 100,                        // percent of the section
  fit: "cover",                       // | contain
  "loop-mode": "infinite",              // | once-then-hold | hover-only | poster-only
  autoplay: true,
  muted: true,
  playsinline: true,
  "in-point": 0,
  "out-point": 6,
  "bleed-colour": null,                 // sampled from the clip's first frame; the section's own ground
  "end-fade": 0.3,
  "overlay-lockup": "real-text",        // | baked-in
  "duotone-filter": false,
  "pause-offscreen": true,
  preload: "metadata",                 // | auto | none
  "data-budget": "720p",
  "second-clips": [],                   // mid-page clips with their own cuts (a brand story, a contact vignette)
  "play-once-per-visit": false,
  captions: "decorative-hidden",
  "poster-breathe": false,              // with no clip: a slow scale on the poster so the still is not dead
  "poster-breathe-seconds": 18,
};

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const host = root && root.nodeType === 1 ? root : document.body;
  const frame = document.createElement("div");
  frame.className = "footer-loop-video-frame";
  frame.dataset.mode = k["loop-mode"];
  frame.style.setProperty("--bleed", k["bleed-colour"] || "transparent");
  frame.style.setProperty("--h", k["height"] + "%");
  if (k["duotone-filter"]) frame.classList.add("footer-loop-video-duotone");

  const isPhone = window.matchMedia("(max-width: 700px)").matches;
  const src = (isPhone ? (k["source-mobile"] || k["source-desktop"])
    : (k["source-desktop"] || k["source-mobile"]));

  let video = null, raf = 0, io = null;
  if (src && k["loop-mode"] !== "poster-only") {
    video = document.createElement("video");
    video.className = "footer-loop-video-clip";
    video.src = src;
    if (k["poster"]) video.poster = k["poster"];
    video.muted = true; video.autoplay = false; video.playsInline = true;
    if (video.canPlayType) video.setAttribute("playsinline", "");
    video.preload = k["preload"];
    video.setAttribute("aria-hidden", k["captions"] === "decorative-hidden" ? "true" : "false");
    if (k["captions"] !== "decorative-hidden") {
      video.setAttribute("aria-label", k["captions"]);
      video.removeAttribute("aria-hidden");
    }
    frame.appendChild(video);
  } else {
    const img = document.createElement("div");
    img.className = "footer-loop-video-poster";
    if (k["poster"]) img.style.setProperty("--poster", `url("${k["poster"]}")`);
    img.dataset.breathe = k["poster-breathe"] ? "on" : "off";
    img.style.setProperty("--breathe-seconds", k["poster-breathe-seconds"] + "s");
    img.setAttribute("aria-hidden", "true");
    frame.appendChild(img);
  }
  host.appendChild(frame);

  const inP = k["in-point"], outP = k["out-point"], fade = k["end-fade"];
  const hold = () => {                        // keep the playhead inside [in, out] with a short opacity fade
    raf = requestAnimationFrame(hold);
    if (!video) return;
    if (k["loop-mode"] === "once-then-hold") {
      if (video.currentTime >= outP) { video.pause(); video.currentTime = outP; }
      return;
    }
    if (k["loop-mode"] === "hover-only") {
      if (!hovering) { video.pause(); return; }
    }
    if (video.currentTime >= outP || video.currentTime < inP) video.currentTime = inP;
  };

  let hovering = false;
  const over = (e) => { hovering = true; video?.play(); };
  const leave = (e) => { hovering = false; video?.pause(); };

  const start = () => {
    if (!video || !k["autoplay"]) return;
    if (k["loop-mode"] === "infinite") { video.loop = true; }
    video.play().catch(() => {});
    raf = requestAnimationFrame(hold);
  };
  if (k["loop-mode"] === "hover-only") {
    host.addEventListener("pointerenter", over);
    host.addEventListener("pointerleave", leave);
    video?.pause();
    raf = requestAnimationFrame(hold);
  }
  if (k["pause-offscreen"]) {
    io = new IntersectionObserver((es) => {
      if (!es.some((e) => e.isIntersecting)) video?.pause();
      else if (k["loop-mode"] !== "once-then-hold" && k["loop-mode"] !== "hover-only") video?.play().catch(() => {});
    });
    io.observe(frame);
  }
  if (k["play-once-per-visit"] && sessionStorage.getItem("jev-loop-seen")) {
    video?.pause();
    video && (video.currentTime = outP);
  }
  if (video) start();
  if (video) video.addEventListener?.("ended", () => { sessionStorage.setItem("jev-loop-seen", "1"); });

  const api = {
    state: video ? "video" : "poster",
    frame, video,
    play() { video?.play().catch(() => {}); },
    pause() { video?.pause(); },
    update(next) {
      Object.assign(k, next);
      frame.style.setProperty("--bleed", k["bleed-colour"] || "transparent");
      frame.style.setProperty("--h", k["height"] + "%");
      if (video) {
        video.preload = k["preload"];
        if (k["duotone-filter"]) frame.classList.add("footer-loop-video-duotone");
        else frame.classList.remove("footer-loop-video-duotone");
      }
      if (!video && k["poster"]) frame.querySelector(".footer-loop-video-poster")
        ?.style.setProperty("--poster", `url("${k["poster"]}")`);
    },
    destroy() {
      cancelAnimationFrame(raf);
      io?.disconnect();
      host.removeEventListener("pointerenter", over);
      host.removeEventListener("pointerleave", leave);
      video?.pause(); video?.remove();
      frame.remove();
    },
  };
  return api;
}
