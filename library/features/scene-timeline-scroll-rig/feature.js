// library/features/scene-timeline-scroll-rig/feature.js
// The document never scrolls. One listener on the canvas - wheel, plus a one-finger drag when the pointer is
// coarse - feeds a target number in 0-to-1 space; each frame the current value chases it with a frame-rate-proof
// lerp, and that one eased number is the page's only scroll truth: the camera walks a per-exhibit waypoint list
// from it, the interior panel scroll, the block displacement, the label currency and the audio ramps all read it.
// Each exhibit owns a band of the progress number, holds an intro pose and a list of timeline poses, and hands
// off to the next band without a jump; a readable hash per exhibit lands the tour inside one band with no tween.
//
// Adapted from three.js examples/webgl_animation_keyframes.html (MIT, (c) three.js authors) for interpolating
// authored poses onto a camera, and from gsap core's easing (GSAP standard licence) for power2.out / power1.inOut.
// Written from the study notes in library/sources/sites/igloo.yaml (study only: none of its numbers or code).
import { CDN, reducedMotion, coarsePointer } from "../../demo-kit/kit.js";

export const defaults = {
  exhibits: 2,                     // how many corridor exhibits the authored list uses
  "poses-per-exhibit": 3,
  "band-start": 0.2, "band-end": 0.76, // the corridor's share of the progress number
  "hold-centre": 0.495,            // one fixed centre for a single-exhibit band (the studied page's value)
  smoothing: 0.1,                  // chase factor per frame at 60 fps
  "wheel-sensitivity": 900,        // wheel px per exhibit - the quiet setting
  "touch-drag-sensitivity": 1.4,
  "intro-takeover": true,          // the wheel takes over from the intro dolly rather than waiting for input
  "clamp-at-ends": true,
  "camera-ease": "lerp",           // | spring | power2.out | power1.inOut
  "look-at-ease": 0.12,
  "fov-range": "32 to 48 degrees",
  "inner-panel-scroll": true,
  "panel-scroll-max": 1.6, "panel-scroll-margin": 0.2, "panel-copy-lines": 14,
  "piece-displacement": true,
  "displacement-1": 0.35, "displacement-2": 0.18, "displacement-bounce": 0.08,
  "scroll-hint-text": "Scroll down\nto explore",
  "hint-arrows": 2,
  "hint-visible-band": "the middle 60 percent of each exhibit's band",
  "deep-links": ["/#entrance", "/#corridor", "/#closing"],
  "progress-output": "one normalised 0-to-1 number",
  "keyboard-stepping": "ArrowDown / ArrowUp step one exhibit; Space nudges one pose",
  "reduced-motion-jump": "progress tracks instantly and steps band to band",
  "page-shell": "one canvas, fixed body height, overflow hidden",
  // seam (not a design knob): { camera, onProgress, poses } - the page authors the waypoint list
  camera: null,
  poses: [],                       // [{id, hash, band:[a,b], intro:{pos,look,fov}, timeline:[{pos,look,fov}]}]
  onProgress: null,                // (state) => {} for audio, callouts, displacement, chrome
  onChange: null,                  // (progress, state) => {}
};

const CURVE = {
  "power2.out": (u) => 1 - (1 - u) * (1 - u),
  "power1.inOut": (u) => u * (3 - 2 * u) * u,      // smoothstep-ish in/out
  lerp: (u) => u,
  spring: (u) => 1 - Math.cos(u * Math.PI) * 0.18 * (1 - u),
};

function parseFovRange(s) {                        // "32 to 48 degrees" -> [32, 48]
  const m = String(s).match(/([\d.]+)\D+([\d.]+)/);
  return m ? [Number(m[1]), Number(m[2])] : [32, 48];
}

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const el = (root && root.nodeType === 1) ? root : document.body;
  const camera = k.camera;
  const fovLim = parseFovRange(k["fov-range"]);

  // ------------------------------------------------ author the bands
  const authored = k.poses.length ? k.poses : Array.from({ length: Math.max(1, Math.round(k.exhibits)) }, (_, i) => ({
    id: "exhibit-" + (i + 1), hash: "#exhibit-" + (i + 1),
    band: [0, 1], intro: { pos: [0, 3, 14], look: [0, 2, 0], fov: fovLim[0] },
    timeline: Array.from({ length: Math.max(1, Math.round(k["poses-per-exhibit"])) }, (_, j) => ({
      pos: [0, 3 - j, 14 - j * 6], look: [0, 2, 0 - j * 6], fov: fovLim[0] })),
  }));
  // band layout: entrance exhibit owns [0, band-start], corridor owns [band-start, band-end], closing owns the tail
  const list = authored.map((e) => ({ ...e }));
  const bandStart = Math.min(0.9, Math.max(0, k["band-start"]));
  const bandEnd = Math.min(1, Math.max(bandStart + 0.02, k["band-end"]));
  const corridor = list.filter((e) => e.band === undefined || e.band[0] === 0 && e.band[1] === 1);
  let span = (bandEnd - bandStart) / Math.max(1, corridor.length);
  list.forEach((e, i) => {
    if (e.band && (e.band[0] !== 0 || e.band[1] !== 1)) return;
    const n = corridor.indexOf(e);
    e.band = n >= 0 ? [bandStart + n * span, bandStart + (n + 1) * span] : (i === 0 ? [0, bandStart] : [bandEnd, 1]);
  });
  const hashes = k["deep-links"].length ? k["deep-links"] : list.map((e) => "#" + e.hash.replace(/^#/, ""));
  list.forEach((e, i) => { e.hash = hashes[i % hashes.length]; });

  const state = {
    progress: 0, target: 0, exhibit: 0, local: 0, list,
    panelScroll: 0, panelLocal: 0, hintVisible: false,
    displacement: { d1: 0, d2: 0, bounce: 0 },
    pose: { pos: list[0].intro.pos.slice(), look: list[0].intro.look.slice(), fov: list[0].intro.fov || fovLim[0] },
    reduced: reducedMotion,
  };
  const tmp = (a, b, u) => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u];

  // ------------------------------------------------ page shell: no document scroll exists
  if (k["page-shell"] && /overflow hidden/.test(k["page-shell"])) {
    el.classList && el.classList.add("scene-timeline-scroll-rig-shell");
  }

  // ------------------------------------------------ input
  let touchY = null;
  const onWheel = (e) => {
    e.preventDefault();
    state.target += (k.reduced ? 1 : e.deltaY) / k["wheel-sensitivity"];
  };
  const onTouchStart = (e) => { touchY = e.touches ? e.touches[0].clientY : null; };
  const onTouchMove = (e) => {
    if (touchY === null) return;
    const y = e.touches[0].clientY;
    state.target += (touchY - y) * -1 * k["touch-drag-sensitivity"] / k["wheel-sensitivity"] * 40;
    touchY = y;
  };
  const onKey = (e) => {
    if (!k["keyboard-stepping"]) return;
    const step = 1 / Math.max(1, list.length);
    if (e.key === "ArrowDown" || e.key === "ArrowRight") state.target += step;
    else if (e.key === "ArrowUp" || e.key === "ArrowLeft") state.target -= step;
    else if (e.key === " ") { state.target += 1 / Math.max(1, k["poses-per-exhibit"]) / Math.max(1, corridor.length); }
    else return;
    e.preventDefault();
  };
  addEventListener("wheel", onWheel, { passive: false });
  if (coarsePointer || k["touch-drag-sensitivity"]) {
    el.addEventListener("touchstart", onTouchStart, { passive: true });
    el.addEventListener("touchmove", onTouchMove, { passive: true });
    el.addEventListener("touchend", () => { touchY = null; }, { passive: true });
  }
  addEventListener("keydown", onKey, true);

  // ------------------------------------------------ deep links arrive with progress set, no tween
  const hash = location.hash || "";
  for (const e of list) {
    if (hash && hash === e.hash) {
      state.target = state.progress = (e.band[0] + e.band[1]) / 2;
      break;
    }
  }
  if (k["intro-takeover"] && state.progress === 0) state.target += 0.001;   // the rig takes over the intro

  // ------------------------------------------------ per-frame drive
  const look = { ease: k["look-at-ease"] };
  let cur = { pos: list[0].intro.pos.slice(), look: list[0].intro.look.slice() };

  function update(dt) {
    if (k.reduced) {
      state.progress = k["reduced-motion-jump"].includes("steps")
        ? Math.round(state.target * corridor.length) / corridor.length : state.target;
    } else {
      const chase = 1 - Math.pow(1 - Math.min(0.999, Math.max(0.001, k.smoothing)), (dt || 0.016) * 60);
      state.progress += (state.target - state.progress) * chase;
    }
    if (k["clamp-at-ends"]) state.target = Math.min(1, Math.max(0, state.target));
    state.progress = Math.min(1, Math.max(0, state.progress));

    // which band owns the progress number
    let idx = 0, band = list[0];
    for (let i = 0; i < list.length; i++) {
      if (state.progress >= list[i].band[0] - 1e-6) { idx = i; band = list[i]; }
    }
    state.exhibit = idx;
    const [a, b] = band.band;
    const local = (state.progress - a) / Math.max(1e-6, b - a);
    state.local = Math.min(1.2, Math.max(-0.2, local));

    // poses: intro pose eases in, then the timeline list is walked
    const easeF = CURVE[k["camera-ease"]] || CURVE.lerp;
    const seq = [band.intro, ...(band.timeline || [])];
    const u = Math.min(1.999, Math.max(0, state.local * (seq.length - 1)));
    const seg = Math.min(seq.length - 2, Math.floor(u));
    const f = easeF(Math.min(1, u - seg));
    const P = seq[seg], Q = seq[seg + 1] || seq[seg];
    const wantPos = tmp(P.pos, Q.pos, f), wantLook = tmp(P.look, Q.look, f);
    const fov = (P.fov ?? state.pose.fov) + ((Q.fov ?? state.pose.fov) - (P.fov ?? state.pose.fov)) * f;
    const posChase = k.reduced ? 1 : 1 - Math.pow(1 - Math.min(0.999, Math.max(0.001, k.smoothing)), (dt || 0.016) * 60);
    const lookChase = k.reduced ? 1 : 1 - Math.pow(1 - look.ease, (dt || 0.016) * 60);
    cur.pos = tmp(cur.pos, wantPos, posChase);
    cur.look = tmp(cur.look, wantLook, lookChase);
    state.pose.pos = cur.pos; state.pose.look = cur.look; state.pose.fov = fov;
    if (camera) {
      camera.position.set(cur.pos[0], cur.pos[1], cur.pos[2]);
      camera.lookAt(cur.look[0], cur.look[1], cur.look[2]);
      if (Math.abs(camera.fov - fov) > 0.01) { camera.fov = fov; camera.updateProjectionMatrix(); }
    }

    // interior panel scroll: long copy scrolls inside the plane while the camera holds still
    if (k["inner-panel-scroll"]) {
      const m = k["panel-scroll-margin"];
      const t = Math.min(1, Math.max(0, (state.local - m) / Math.max(1e-6, 1 - 2 * m)));
      state.panelLocal = t;
      state.panelScroll = t * k["panel-scroll-max"];
    }
    // per-piece displacement: the tour pushes the assembled blocks apart
    if (k["piece-displacement"]) {
      const wob = Math.sin(state.progress * Math.PI * 2);
      state.displacement.d1 = wob * k["displacement-1"];
      state.displacement.d2 = Math.sin(state.progress * Math.PI * 4 + 1.2) * k["displacement-2"];
      state.displacement.bounce = Math.max(0, Math.sin(state.progress * Math.PI * 6)) * k["displacement-bounce"];
    }
    // the scroll hint shows while the rig is mid-band and hides at the ends and on the closing object
    const mid = state.local > 0.2 && state.local < 0.8;
    state.hintVisible = mid && idx < list.length - 1;

    if (k.onProgress) k.onProgress(state);
    if (k.onChange) k.onChange(state.progress, state);
    return state;
  }

  return {
    update(next) {
      Object.assign(k, next);
      if (next.poses) return;                        // re-authoring needs a remount
    },
    destroy() {
      removeEventListener("wheel", onWheel, { passive: false });
      removeEventListener("keydown", onKey, true);
      el.removeEventListener("touchstart", onTouchStart);
      el.removeEventListener("touchmove", onTouchMove);
      el.removeEventListener("touchend", onTouchStart);
    },
    updateLive: update,
    step: (toExhibit) => {                            // click a hint arrow / a chrome row: one exhibit at a time
      const i = Math.max(0, Math.min(list.length - 1, toExhibit));
      state.target = (list[i].band[0] + list[i].band[1]) / 2;
    },
    goToHash: (h) => {
      const e = list.find((x) => x.hash === h);
      if (!e) return false;
      state.target = (e.band[0] + e.band[1]) / 2; return true;
    },
    goPanel: (px) => { state.panelLocal = px; return state; },
    state, list, values: k,
  };
}
