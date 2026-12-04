// library/features/ascii-cursor-bloom/feature.js
// The pointer as a bloom of typewriter glyphs burned over the page. One fixed 2D canvas at the top of the stack with
// a blend mode; the window is cut into cells, each cell keeps a heat value that the damped pointer feeds and that
// decays every frame, and a hot cell draws a dense glyph that steps down the alphabet as it cools. Pressing grows
// and brightens it. It goes quiet over controls and declared clean areas, sleeps (visibility hidden) when cold, and
// is off for touch and reduced motion. No library; code ours (studied: odama - only its idea and parameters).
import { reducedMotion, coarsePointer } from "../../demo-kit/kit.js";

export const defaults = {
  "cell-size": 9, glyphs: "@DA0/\\:.",           // densest first
  decay: 3, spread: 0.45, fall: 0.8, "still-after": 160, // fall: how much heat drips to the cell below per frame; ms of stillness before the emitter cools
   radius: 10, "press-radius": 8, intensity: 0.85, "press-intensity": 0.15,
  follow: 0.3, warm: 0.11,                       // pointer damping per frame, how fast the emitter eases in
  "font-scale": 1.24, "font-weight": 500, font: "ui-monospace, Menlo, monospace",
  ink: "#ffffff", blend: "exclusion",            // exclusion | difference | normal
  "z-index": 95, fps: 30, seed: 7, "max-dpr": 2,
  quench: "a, button, summary, label, input, select, textarea, [role=link], [role=button], [data-quench]",
  "hide-cursor": true,
};

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs }, ac = new AbortController();
  if (reducedMotion || coarsePointer || !matchMedia("(hover: hover)").matches) return { ok: false, reason: "touch or reduced motion", update() {}, destroy() {} };
  const cv = document.createElement("canvas"), cx = cv.getContext("2d"); cv.setAttribute("aria-hidden", "true"); cv.className = "acb";
  const host = root?.nodeType === 1 ? root : document.body; host.append(cv);
  let frame = 0, C = 0, R = 0, heat = new Float32Array(0), jit = new Float32Array(0), dpr = 1, raf = 0, last = 0, acc = 0, px = -999, py = -999, tx = -999, ty = -999, m = 0, press = 0, on = false, quenched = false, awake = false, moved = 0;
  function style() { cv.style.cssText = `position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:${k["z-index"]};mix-blend-mode:${k.blend};visibility:hidden`; document.documentElement.classList.toggle("acb-armed", k["hide-cursor"]); }
  function size() { dpr = Math.min(k["max-dpr"], devicePixelRatio || 1); cv.width = innerWidth * dpr; cv.height = innerHeight * dpr; C = Math.ceil(innerWidth / k["cell-size"]); R = Math.ceil(innerHeight / k["cell-size"]); heat = new Float32Array(C * R); jit = new Float32Array(C * R); let s = k.seed; for (let i = 0; i < jit.length; i++) { s = (s * 16807) % 2147483647; jit[i] = s / 2147483647; } }
  const css = document.createElement("style"); css.textContent = "html.acb-armed, html.acb-armed body { cursor: none } html.acb-armed :is(a, button, summary, label, input, select, textarea, [role=button], [role=link]) { cursor: pointer }"; document.head.append(css);
  addEventListener("pointermove", (e) => { if (e.pointerType !== "mouse") return; tx = e.clientX; ty = e.clientY; moved = performance.now(); if (px < -900) { px = tx; py = ty; } on = true; quenched = !!(k.quench && e.target.closest?.(k.quench)); if (press === 0 && e.pressure > 0 && e.buttons) press = Math.min(1, e.pressure); wake(); }, { signal: ac.signal, passive: true });
  addEventListener("pointerdown", (e) => { press = e.pressure && e.pressure !== .5 ? e.pressure : 1; wake(); }, { signal: ac.signal });
  addEventListener("pointerup", () => { press = 0; }, { signal: ac.signal });
  document.addEventListener("pointerleave", () => { on = false; }, { signal: ac.signal });
  addEventListener("blur", () => { on = false; }, { signal: ac.signal });
  document.addEventListener("visibilitychange", () => { if (document.hidden) { cancelAnimationFrame(raf); raf = 0; } else wake(); }, { signal: ac.signal });
  addEventListener("resize", size, { signal: ac.signal });
  function wake() { if (!raf) { last = performance.now(); raf = requestAnimationFrame(tick); } }
  function tick(now) {
    raf = requestAnimationFrame(tick); acc += now - last; last = now; if (acc < 1000 / k.fps) return; acc = 0; frame = (frame + 7) % 9973;
    px += (tx - px) * k.follow; py += (ty - py) * k.follow; const want = on && !quenched && (press > 0 || now - moved < k["still-after"]) ? 1 : 0; m += (want - m) * k.warm;
    const cs = k["cell-size"], rad = (k.radius + k["press-radius"] * press) * (.35 + .65 * m), inten = (k.intensity + k["press-intensity"] * press) * m;
    const fall = 1 / Math.max(1, k.decay); let hot = 0;
    for (let y = R - 1; y >= 0; y--) for (let x = 0; x < C; x++) { const i = y * C + x, up = y ? heat[i - C] : 0, drip = up * k.fall * (.55 + jit[i] * .45); let h = Math.max(heat[i], drip) - fall * (.4 + jit[i] * .6) * .5; heat[i] = h > 0 ? h : 0; }
    if (inten > .01) { const ccx = px / cs, ccy = py / cs, r = rad * (1 + k.spread) / 1.2; for (let y = Math.max(0, Math.floor(ccy - r)); y < Math.min(R, ccy + r); y++) for (let x = Math.max(0, Math.floor(ccx - r)); x < Math.min(C, ccx + r); x++) { const d = Math.hypot(x - ccx, y - ccy) / r; if (d >= 1) continue; const add = inten * (1 - d) ** (1 / Math.max(.1, k.spread)) * (.55 + jit[y * C + x] * .45), i = y * C + x; heat[i] = Math.min(1, heat[i] + add * .55); } }
    cx.setTransform(dpr, 0, 0, dpr, 0, 0); cx.clearRect(0, 0, innerWidth, innerHeight); cx.fillStyle = k.ink; cx.font = `${k["font-weight"]} ${cs * k["font-scale"]}px ${k.font}`; cx.textAlign = "center"; cx.textBaseline = "middle";
    const G = [...k.glyphs], n = G.length;
    for (let y = 0; y < R; y++) for (let x = 0; x < C; x++) { const h = heat[y * C + x]; if (h < .06) continue; hot++; if (jit[y * C + x] > h * 1.25 + .1) continue; const g = Math.min(n - 1, Math.floor((1 - h) * n + jit[y * C + x] * 1.4)); cx.fillText(G[Math.max(0, g)], x * cs + cs / 2, y * cs + cs / 2); }
    const vis = hot > 0; if (vis !== awake) { awake = vis; cv.style.visibility = vis ? "visible" : "hidden"; }
    if (!vis && !on) { cancelAnimationFrame(raf); raf = 0; }
  }
  style(); size();
  return { ok: true, canvas: cv, get awake() { return awake; }, burst(x, y, v = 1) { tx = px = x; ty = py = y; on = true; press = v; m = 1; wake(); setTimeout(() => { press = 0; }, 400); },
    update(n) { Object.assign(k, n); style(); size(); },
    destroy() { cancelAnimationFrame(raf); ac.abort(); cv.remove(); css.remove(); document.documentElement.classList.remove("acb-armed"); } };
}
