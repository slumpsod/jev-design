// library/features/device-screen-loop/feature.js
// Our own DOM fixture for "a still render whose screen is quietly alive", written from the layers the probe read in
// workspace/probe/thibaut/ (study only: none of that site's markup, media, copy or code is used). The lazy
// request-when-in-view shape follows the structure of codrops/ScrollAnimationsGrid (MIT, (c) Codrops); no code is
// copied from it.
import { reducedMotion, coarsePointer } from "../../demo-kit/kit.js";

export const defaults = {
  render: [],                        // [{src, srcPhone}] one still render per band, in mount order
  aperture: [50, 46, 30, 30],       // x, y, w, h as percent of the render box (x/y are the centre). One set per
  //                                     frame is also accepted: [[50,15,76,26], [36,45,30,44]]
  "aperture-mobile": [50, 42, 46, 46],
  "aperture-inset": 3,              // % the clip sits inside its aperture box
  "corner-radius": 6,               // px of screen glass
  clips: [],                        // [{webm, mp4}] one silent 6-12 s loop per screen
  poster: [],                       // the clip's first frame, or a crop of the render's dark screen
  "request-mode": "in-view-src",    // | preload-metadata | eager
  "pause-offscreen": true,
  fit: "cover",                    // | contain | fill
  "playback-rate": 1,
  "screen-tint": "#0be369", "tint-blend": "screen", "tint-alpha": 0.14,
  scanlines: "none",                // | horizontal-lines | dot-matrix | crt-grid
  "scanline-size": 3,
  "glow-spill": true,               // the screen appears to light the bezel it sits in
  "breakpoint-variants": true,      // its own box (and crop) per breakpoint, as the studied build re-authors
  "click-to-play": false,           // gate the loop behind a click/focus, with a visible affordance
  targets: "[data-dsl]",
};

function addSources(v, spec) {
  for (const [ext, type] of [["webm", "video/webm"], ["mp4", "video/mp4"]]) {
    if (spec?.[ext]) {
      const s = document.createElement("source");
      s.type = type; s.src = spec[ext];
      v.appendChild(s);
    }
  }
  v.load();
}

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const frames = Array.from(root.matches(k.targets) ? [root, ...root.querySelectorAll(k.targets)]
                                                   : root.querySelectorAll(k.targets));
  const built = [];
  const mq = matchMedia("(max-width: 899px)");

  const io = new IntersectionObserver((entries) => {
    for (const en of entries) {
      const rec = built.find(b => b.frame === en.target);
      if (!rec) continue;
      if (en.isIntersecting) open(rec);
      else if (k["pause-offscreen"]) rec.video.pause();
    }
  }, { threshold: 0.02, rootMargin: "240px" });

  const apFor = (i, mobile) => {                    // one set per frame, or one set for all frames
    const list = (Array.isArray(k.aperture[0]) ? k.aperture : [k.aperture]);
    const mlist = (Array.isArray(k["aperture-mobile"]?.[0]) ? k["aperture-mobile"] : [k["aperture-mobile"]]);
    const set = mobile ? (mlist[i] || mlist[mlist.length - 1] || list[i]) : (list[i] || list[list.length - 1]);
    return set || [50, 46, 30, 30];
  };
  function box(ap, i = 0) {                          // aperture in percent of the render, inset by the knob
    const [x, y, w, h] = apFor(i, mq.matches && k["breakpoint-variants"]);
    const inset = k["aperture-inset"];
    ap.style.left = `${x - w / 2}%`; ap.style.top = `${y - h / 2}%`;
    ap.style.width = `${w}%`; ap.style.height = `${h}%`;
    ap.style.padding = `${(h * inset) / 100}% ${(w * inset) / 100}%`;
    ap.style.borderRadius = `${k["corner-radius"]}px`;
  }
  function open(rec) {                                       // one request per frame, never below the fold
    if (rec.opened || !rec.clipSpec) return;
    rec.opened = true;
    rec.video.poster = rec.poster || rec.video.poster;
    addSources(rec.video, rec.clipSpec);
    if (!reducedMotion && !k["click-to-play"]) { rec.video.muted = true; void rec.video.play().catch(() => {}); }
  }

  frames.forEach((frame, i) => {
    const img = frame.querySelector("img");
    const shot = (k.render || [])[i];
    if (img && shot?.src) {
      img.src = mq.matches && shot.srcPhone ? shot.srcPhone : shot.src;
      if (shot.alt) img.alt = shot.alt;
    }
    const ap = document.createElement("div");
    ap.className = "device-screen-loop-aperture";
    box(ap, i);

    const spill = document.createElement("div");
    spill.className = "device-screen-loop-spill";
    spill.style.setProperty("--spill-colour", k["screen-tint"]);
    spill.style.display = k["glow-spill"] ? "" : "none";
    ap.append(spill);

    const poster = document.createElement("img");
    poster.className = "device-screen-loop-poster";
    poster.alt = "";
    poster.src = (k.poster || [])[i] || "";
    poster.style.display = (k.poster || [])[i] ? "" : "none";
    ap.append(poster);

    const video = document.createElement("video");
    video.className = "device-screen-loop-video";
    video.loop = true; video.muted = true; video.playsInline = true; video.preload = "none";
    video.setAttribute("aria-hidden", "true");
    video.style.objectFit = k.fit;
    video.style.borderRadius = `${k["corner-radius"]}px`;
    if (k["request-mode"] === "preload-metadata") video.preload = "metadata";
    ap.append(video);

    const tint = document.createElement("div");
    tint.className = "device-screen-loop-tint";
    tint.style.setProperty("--tint", k["screen-tint"]);
    tint.style.setProperty("--tint-alpha", String(k["tint-alpha"]));
    tint.style.mixBlendMode = k["tint-blend"];
    tint.style.display = k["tint-alpha"] > 0 ? "" : "none";
    ap.append(tint);

    if (k.scanlines !== "none") {                       // the glass texture, sized off the knob
      const scan = document.createElement("div");
      scan.className = "device-screen-loop-scanlines-" + k.scanlines;
      scan.style.setProperty("--scan-size", k["scanline-size"] + "px");
      scan.setAttribute("aria-hidden", "true");
      ap.append(scan);
    }
    if (k["click-to-play"]) {                        // an examinable screen: a real button, a real focus ring
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "device-screen-loop-play";
      btn.setAttribute("aria-label", "play the screen loop");
      btn.addEventListener("click", () => { open({ frame, video, opened: false, clipSpec: (k.clips || [])[i], poster: (k.poster || [])[i] }); void video.play().catch(() => {}); });
      ap.append(btn);
    }
    frame.append(ap);

    const rec = { frame, ap, video, clipSpec: (k.clips || [])[i], poster: (k.poster || [])[i] || "", opened: false };
    built.push(rec);
    io.observe(frame);
    if (k["request-mode"] === "eager") open(rec);
  });

  const onResize = () => built.forEach((b, i) => box(b.ap, i));
  const onRate = setInterval(() => built.forEach(b => { try { b.video.playbackRate = k["playback-rate"]; } catch {} }), 1500);
  mq.addEventListener("change", onResize);
  built.forEach((b, i) => box(b.ap, i));

  return {
    frames: built,
    update(next) {
      Object.assign(k, next);
      built.forEach((b, i) => {
        b.video.style.objectFit = k.fit;
        b.ap.style.borderRadius = `${k["corner-radius"]}px`;
        b.video.style.borderRadius = `${k["corner-radius"]}px`;
        b.ap.querySelector(".device-screen-loop-spill")?.style.setProperty("--spill-colour", k["screen-tint"]);
        const t = b.ap.querySelector(".device-screen-loop-tint");
        t?.style.setProperty("--tint", k["screen-tint"]);
        t?.style.setProperty("--tint-alpha", String(k["tint-alpha"]));
        t.style.mixBlendMode = k["tint-blend"];
        b.ap.querySelector(".device-screen-loop-poster")?.setAttribute("src", (k.poster || [])[i] || "");
        if ((k.clips || [])[i]) { b.clipSpec = (k.clips || [])[i]; b.opened = false; b.video.replaceChildren(); open(b); }
        box(b.ap, i);
      });
      built.forEach(b => { try { b.video.playbackRate = k["playback-rate"]; } catch {} });
    },
    destroy() {
      clearInterval(onRate); io.disconnect(); mq.removeEventListener("change", onResize);
      built.forEach(b => b.ap.remove());
    },
  };
}
