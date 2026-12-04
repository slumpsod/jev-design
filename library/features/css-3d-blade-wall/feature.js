// library/features/css-3d-blade-wall/feature.js
// The first screen as a wall of narrow vertical blades. Each blade is a triangular prism carrying three faces; every
// face shows its own slice of one full-size artboard (a photograph, or an accent card with the wordmark), so when all
// blades hold the same angle the slices line up into one picture. Each blade column has its own perspective, with the
// origin shifted so all blades share one vanishing point. A turn adds 120 degrees and crosses the wall left to right
// as a wave; the face that is about to come round is loaded with the next slide while it is out of sight. Faces are
// shaded by their angle, a sheen runs on the edge, and the pointer tips the nearest blades. Caption hooks
// ([data-bw-count] [data-bw-title] [data-bw-meta] [data-bw-ticks]) follow the slide. No library; code ours
// (studied: fr-louver).

export const defaults = {
  slides: [], // [{ src, title, meta }] or { card: true, title, meta } for the accent card
  "card-html": "", blades: 20, "phone-blades": 7, mode: "autoplay", interval: 2.2, "turn-duration": 0.8, // autoplay | manual
  "blade-stagger": 38, spread: 0.6, easing: "smooth", "turn-direction": "right", // smooth | snappy | overshoot | linear ; right | left
  perspective: 1.4, "cursor-tilt": true, "tilt-deg": 30, "tilt-radius": 1.8, "tilt-ease": 0.12,
  shading: 0.85, sheen: true, "sheen-width": 12, gap: 2, "gap-colour": "#0D0D0B", "cover-colour": "#FF3D17",
  "start-face": "card", "pause-when-offscreen": true, "keyboard-turn": true, "hide-caption-while-turning": true, // card | slide-1
};
const EASE = { smooth: (t) => (t < .5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2), snappy: (t) => 1 - (1 - t) ** 4, overshoot: (t) => { const c = 1.70158 * 1.2; return 1 + (c + 1) * (t - 1) ** 3 + c * (t - 1) ** 2; }, linear: (t) => t };

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs }, ac = new AbortController(), on = { signal: ac.signal, passive: true }, css = document.createElement("style"), id = "bw" + Math.random().toString(36).slice(2, 6);
  document.head.append(css); root.classList.add(id); if (getComputedStyle(root).position === "static") root.style.position = "relative";
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const wall = document.createElement("div"); wall.className = "bw-wall"; wall.setAttribute("aria-hidden", "true"); root.prepend(wall);
  const slides = k.slides.length ? k.slides : [{ card: true }];
  let cur = k["start-face"] === "card" ? Math.max(0, slides.findIndex((s) => s.card)) : slides.findIndex((s) => !s.card);
  let B = 0, W = 0, H = 0, blades = [], base = 0, raf = 0, last = 0, turning = false, visible = true, mouse = -1;
  const faceHTML = (s, i, bw) => s.card ? `<div class="bw-art bw-card" style="left:${-i * bw}px;width:${W}px;height:${H}px">${k["card-html"]}</div>` : `<div class="bw-art" style="left:${-i * bw}px;width:${W}px;height:${H}px;background-image:url('${s.src}')"></div>`;
  function build() {
    W = root.clientWidth; H = root.clientHeight; B = innerWidth < 600 ? k["phone-blades"] : k.blades; const bw = W / B, ap = bw / (2 * Math.tan(Math.PI / 3));
    wall.innerHTML = ""; blades = [];
    for (let i = 0; i < B; i++) {
      const col = document.createElement("div"); col.className = "bw-col"; col.style.cssText = `left:${i * bw}px;width:${bw}px;perspective:${k.perspective * W}px;perspective-origin:${W / 2 - i * bw}px 50%`;
      const pr = document.createElement("div"); pr.className = "bw-prism"; col.append(pr);
      const faces = [0, 1, 2].map((f) => { const el = document.createElement("div"); el.className = "bw-face"; el.style.transform = `rotateY(${f * 120}deg) translateZ(${ap}px)`; el.innerHTML = `<div class="bw-in"></div><i class="bw-shade"></i>${k.sheen ? '<i class="bw-sheen"></i>' : ""}`; pr.append(el); return el; });
      wall.append(col); blades.push({ col, pr, faces, ang: base, from: base, to: base, t0: 0, tilt: 0, ap, slots: [-1, -1, -1] });
    }
    const front = ((Math.round(base / 120) % 3) + 3) % 3; blades.forEach((b, i) => load(b, i, front, cur)); paint();
  }
  function load(b, i, face, si) { if (b.slots[face] === si) return; b.slots[face] = si; b.faces[face].querySelector(".bw-in").innerHTML = faceHTML(slides[si], i, W / B); }
  function style() {
    css.textContent = `.${id} .bw-wall{position:absolute;inset:0;overflow:hidden;background:${k["gap-colour"]}}
.${id} .bw-col{position:absolute;top:0;bottom:0;box-sizing:border-box;padding:0 ${k.gap / 2}px}
.${id} .bw-prism{position:relative;width:100%;height:100%;transform-style:preserve-3d}
.${id} .bw-face{position:absolute;inset:0;backface-visibility:hidden;overflow:hidden;background:${k["gap-colour"]}}
.${id} .bw-in{position:absolute;inset:0;overflow:hidden}.${id} .bw-art{position:absolute;top:0;background:center/cover no-repeat}
.${id} .bw-card{background:${k["cover-colour"]}}
.${id} .bw-shade,.${id} .bw-sheen{position:absolute;inset:0;pointer-events:none}
.${id} .bw-sheen{background:linear-gradient(90deg,transparent calc(100% - ${k["sheen-width"]}%),rgba(255,255,255,.16));opacity:0}`;
  }
  function paint() {
    blades.forEach((b) => {
      const a = b.ang + b.tilt; b.pr.style.transform = `translateZ(${-b.ap}px) rotateY(${-a}deg)`;
      b.faces.forEach((f, j) => { const th = ((j * 120 - a) % 360 + 360) % 360, r = th * Math.PI / 180, al = (1 - Math.cos(r)) * k.shading * .5, dir = Math.sin(r) < 0 ? 90 : 270;
        const s = f.children[1]; s.style.background = `linear-gradient(${dir}deg,rgba(0,0,0,${al.toFixed(3)}),rgba(0,0,0,${(al * .55).toFixed(3)}))`;
        if (k.sheen) f.children[2].style.opacity = Math.max(0, Math.sin(r) * 2).toFixed(2); });
    });
  }
  const captions = () => {
    const s = slides[cur], n = slides.length, q = (sel) => [...root.querySelectorAll(sel), ...document.querySelectorAll(`[data-bw-for="${root.id}"] ${sel}`)];
    q("[data-bw-count]").forEach((e) => (e.textContent = `${String(cur + 1).padStart(2, "0")} / ${String(n).padStart(2, "0")}`));
    q("[data-bw-title]").forEach((e) => (e.textContent = s.title || "")); q("[data-bw-meta]").forEach((e) => (e.textContent = s.meta || ""));
    q("[data-bw-ticks]").forEach((e) => { e.innerHTML = slides.map((_, i) => `<i${i === cur ? ' class="on"' : ""}></i>`).join(""); });
    q("[data-bw-caption]").forEach((e) => e.classList.toggle("is-turning", turning && k["hide-caption-while-turning"]));
  };
  function turn(dir = 1) {
    if (turning) return; turning = true; const next = (cur + dir + slides.length) % slides.length, d = k["turn-direction"] === "left" ? -dir : dir;
    const face = ((Math.round((base + 120 * d) / 120) % 3) + 3) % 3; blades.forEach((b, i) => load(b, i, face, next));
    const now = performance.now(), n = blades.length;
    blades.forEach((b, i) => { const order = k["turn-direction"] === "left" ? n - 1 - i : i; b.from = b.ang; b.to = base + 120 * d; b.t0 = now + order * k["blade-stagger"] * k.spread * (reduced ? 0 : 1); });
    base += 120 * d; cur = next; captions(); last = now; kick();
  }
  function frame(now) {
    raf = 0; let busy = false; const T = k["turn-duration"] * 1000;
    blades.forEach((b, i) => {
      if (b.ang !== b.to) { const u = reduced ? 1 : Math.max(0, Math.min(1, (now - b.t0) / T)); b.ang = b.from + (b.to - b.from) * EASE[k.easing](u); if (u >= 1) b.ang = b.to; else busy = true; }
      const want = k["cursor-tilt"] && mouse >= 0 && !reduced ? (() => { const d = i + .5 - mouse; return -k["tilt-deg"] * Math.exp(-(d * d) / (2 * k["tilt-radius"] ** 2)) * Math.sign(d) * Math.min(1, Math.abs(d) / 1.2); })() : 0;
      b.tilt += (want - b.tilt) * k["tilt-ease"]; if (Math.abs(want - b.tilt) > .05) busy = true;
    });
    paint();
    if (turning && !busy) { turning = false; captions(); }
    if (k.mode === "autoplay" && !turning && visible && now - last > k.interval * 1000) turn(1);
    if ((busy || k.mode === "autoplay") && visible) raf = requestAnimationFrame(frame);
  }
  const kick = () => { if (!raf) raf = requestAnimationFrame(frame); };
  root.addEventListener("pointermove", (e) => { if (e.pointerType === "touch") return; const r = root.getBoundingClientRect(); mouse = (e.clientX - r.left) / r.width * B; kick(); }, on);
  root.addEventListener("pointerleave", () => { mouse = -1; kick(); }, on);
  if (k["keyboard-turn"]) { if (!root.hasAttribute("tabindex")) root.tabIndex = 0; root.addEventListener("keydown", (e) => { if (e.key === "ArrowRight") { e.preventDefault(); turn(1); } if (e.key === "ArrowLeft") { e.preventDefault(); turn(-1); } }, { signal: ac.signal }); }
  let rT; addEventListener("resize", () => { clearTimeout(rT); rT = setTimeout(build, 150); }, on);
  let io; if (k["pause-when-offscreen"]) { io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) { last = performance.now(); kick(); } }); io.observe(root); }
  style(); build(); captions(); last = performance.now(); if (!reduced || k.mode === "autoplay") kick();
  return { ok: true, get index() { return cur; }, next() { turn(1); }, prev() { turn(-1); }, tiltAt(x) { mouse = x; kick(); },
    update(n) { Object.assign(k, n); style(); build(); captions(); kick(); }, destroy() { ac.abort(); io?.disconnect(); cancelAnimationFrame(raf); wall.remove(); css.remove(); } };
}
