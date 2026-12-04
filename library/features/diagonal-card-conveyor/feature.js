// library/features/diagonal-card-conveyor/feature.js
// A fan of die-cut cards on one diagonal that feeds itself: every beat each card steps one place up the line, the one
// that leaves at the top comes back in at the bottom, and the deck never runs out. All of it lives in a design artboard
// scaled to cover its stage, so the fan keeps its composition at any window size. One card can blink between two
// states on a random clock. No library. Code ours (studied: studioloop).
import { reducedMotion } from "../../demo-kit/kit.js";

export const defaults = {
  cards: [],                              // [{ src, w, h, video?: true, blink?: src-or-filter, alt? }] in design px
  "card-count": 13,                       // places on the line; cards repeat when there are fewer
  "artboard-width": 1920, "artboard-height": 1080, fit: "cover", // cover | contain
  "origin-x": 950, "origin-y": 533,       // design px of the centre place
  "step-x": 285, "step-y": 195, "rotation-step": 15, // per place
  "rotation-jitter": 0,                   // deg, fixed per card
  "card-scale": 1,
  "cycle-time": 1.05, "repeat-delay": 0.32, // s a step takes, and the rest between steps
  "feed-ease": "0.5, 0, 0, 1",            // cubic-bezier numbers
  direction: "up",                        // up: cards travel toward the upper left | down
  entrance: "drift", "entrance-time": 1.8, // drift | fade | none
  shadow: 0.8,                            // strength of the drop shadow, 0..1
  "blink-gap": [1.8, 4.2],                // s between bursts for a card with blink
  "park-offscreen": true,
};
const bez = (s) => { const [a, b, c, d] = String(s).split(",").map(Number), f = (t, p, q) => 3 * p * t * (1 - t) ** 2 + 3 * q * t * t * (1 - t) + t ** 3; return (x) => { let lo = 0, hi = 1; for (let i = 0; i < 22; i++) { const m = (lo + hi) / 2; f(m, a, c) < x ? (lo = m) : (hi = m); } return f((lo + hi) / 2, b, d); }; };

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs }, host = root, board = document.createElement("div"), ac = new AbortController();
  board.className = "dcc-board"; board.setAttribute("aria-hidden", "true"); host.classList.add("dcc"); if (getComputedStyle(host).position === "static") host.style.position = "relative"; host.append(board);
  let els = [], ease = bez(k["feed-ease"]), raf = 0, last = performance.now(), clock = 0, shift = 0, entry = 0, live = true, scale = 1;
  const style = document.createElement("style"); style.textContent = ".dcc{overflow:hidden}.dcc-board{position:absolute;left:50%;top:50%;transform-origin:0 0}.dcc-card{position:absolute;left:0;top:0;will-change:transform;pointer-events:none}.dcc-card>*{display:block;width:100%;height:100%;object-fit:contain}"; document.head.append(style);
  function build() {
    board.replaceChildren(); els = [];
    const n = k["card-count"], list = k.cards.length ? k.cards : [{ w: 320, h: 420 }];
    for (let i = 0; i < n; i++) {
      const c = list[i % list.length], el = document.createElement("div"), m = c.video ? document.createElement("video") : c.src instanceof HTMLCanvasElement ? c.src : document.createElement("img");
      if (c.video) { Object.assign(m, { muted: true, loop: true, playsInline: true, autoplay: !reducedMotion, src: c.src }); m.setAttribute("muted", ""); } else if (m.tagName === "IMG") { m.src = c.src; m.alt = ""; m.decoding = "async"; } else if (m !== c.src) m.append(c.src);
      el.className = "dcc-card"; el.style.width = c.w * k["card-scale"] + "px"; el.style.height = c.h * k["card-scale"] + "px"; el.append(m); board.append(el);
      const jit = k["rotation-jitter"] ? (Math.sin(i * 12.9898) * 43758.5 % 1) * k["rotation-jitter"] : 0;
      els.push({ el, m, c, slot: i - Math.floor(n / 2), jit, blinkAt: 1 + Math.random() * 3, burst: 0, on: false });
    }
    size();
  }
  function size() {
    const r = host.getBoundingClientRect(), sx = r.width / k["artboard-width"], sy = r.height / k["artboard-height"]; scale = k.fit === "contain" ? Math.min(sx, sy) : Math.max(sx, sy);
    board.style.transform = `scale(${scale}) translate(${-k["origin-x"]}px, ${-k["origin-y"]}px)`;
  }
  function place(p) {
    const n = els.length, dir = k.direction === "down" ? 1 : -1, sh = k.shadow;
    for (const e of els) {
      let s = e.slot + dir * p; const half = n / 2; s = ((s + half) % n + n) % n - half; // wrap round the line
      const w = e.c.w * k["card-scale"], h = e.c.h * k["card-scale"], x = k["origin-x"] + k["step-x"] * s - w / 2, y = k["origin-y"] + k["step-y"] * s - h / 2;
      e.el.style.transform = `translate(${x}px, ${y}px) rotate(${k["rotation-step"] * s + e.jit}deg)`; e.el.style.zIndex = 100 + Math.round(s * 10);
      e.el.style.filter = (sh ? `drop-shadow(-7px 27px 55px rgba(0,0,0,${sh}))` : "") + (e.on ? " brightness(1.35) saturate(1.2)" : "");
      e.el.style.opacity = k.entrance === "fade" ? Math.min(1, entry) : 1;
    }
  }
  function tick(now) {
    const dt = Math.min(.1, (now - last) / 1000); last = now; raf = requestAnimationFrame(tick); if (!live) return;
    const C = k["cycle-time"], D = k["repeat-delay"], E = k["entrance-time"];
    if (reducedMotion) { place(0); return; }
    if (k.entrance !== "none" && entry < 1) { entry = Math.min(1, entry + dt / E); const q = entry < .5 ? 2 * entry * entry : 1 - (-2 * entry + 2) ** 2 / 2; place(k.entrance === "drift" ? -(1 - q) * els.length * .5 : 0); return; }
    clock += dt; if (clock >= C + D) { clock -= C + D; const dir = k.direction === "down" ? 1 : -1; for (const e of els) e.slot += dir; }
    for (const e of els) if (e.c.blink) { e.blinkAt -= dt; if (e.blinkAt <= 0) { if (!e.burst) e.burst = 2 + Math.floor(Math.random() * 4); e.on = !e.on; e.burst--; e.blinkAt = e.burst ? .07 + Math.random() * .09 : k["blink-gap"][0] + Math.random() * (k["blink-gap"][1] - k["blink-gap"][0]); if (!e.burst) e.on = false; } }
    place(ease(Math.min(1, clock / C)));
  }
  addEventListener("resize", size, { signal: ac.signal });
  const io = new IntersectionObserver(([e]) => { live = !k["park-offscreen"] || e.isIntersecting; for (const x of els) if (x.c.video) live && !reducedMotion ? x.m.play?.().catch(() => {}) : x.m.pause?.(); }); io.observe(host);
  build(); place(k.entrance === "drift" && !reducedMotion ? -els.length * .5 : 0); raf = requestAnimationFrame(tick);
  return { ok: true, board, get cards() { return els; }, update(n) { const re = ["cards", "card-count", "card-scale"].some((x) => x in n); Object.assign(k, n); ease = bez(k["feed-ease"]); if (re) build(); else size(); },
    destroy() { cancelAnimationFrame(raf); ac.abort(); io.disconnect(); board.remove(); style.remove(); host.classList.remove("dcc"); } };
}
