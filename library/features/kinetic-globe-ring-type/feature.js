// library/features/kinetic-globe-ring-type/feature.js
// A headline as an object: each letter is placed on a ring or a globe that turns slowly in CSS 3D (one perspective on
// the wrapper, one transform per glyph from a shared angle), so some letters face you, some are edge-on and the far
// ones read mirrored or fade; ghost copies can trail behind. "wave" mode is the flat, quiet cousin: the letters sit
// offset along a shallow sine, parked or drifting. Text stays real (aria-label). No library; code ours
// (studied: fr-mondragon).

export const defaults = {
  mode: "ring", radius: 260, focal: 800, "spin-speed": 0.32, direction: "cw", tilt: -12, // ring | globe | wave ; rad/s
  "echo-count": 0, "echo-opacity": 0.16, "echo-offset": 0.12, "depth-fade": 0.7, "hide-back": false, "back-mirror": true,
  "wave-amplitude": 22, "wave-length": 7, "letter-space-extra": 0.45, parked: false, "pointer-steer": false, "pause-offscreen": true, reveal: "fade-in",
};

export async function mount(el, knobs = {}) {
  const k = { ...defaults, ...knobs }, text = el.textContent.trim(), ac = new AbortController(), reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  el.setAttribute("aria-label", el.getAttribute("aria-label") || text); el.style.position = el.style.position || "relative";
  const chars = [...text], css = document.createElement("style"), id = "kgr" + Math.random().toString(36).slice(2, 6); document.head.append(css); el.classList.add(id);
  let layers = [], ang = 0, raf = 0, last = performance.now(), visible = true, steer = 0;
  function build() {
    const nE = k.mode === "wave" ? 0 : k["echo-count"];
    el.innerHTML = Array.from({ length: nE + 1 }, (_, e) => `<span class="kg-l" aria-hidden="true" style="opacity:${e ? k["echo-opacity"] : 1}">${chars.map((c) => `<span class="kg-c">${c === " " ? "&nbsp;" : c}</span>`).join("")}</span>`).join("");
    layers = [...el.querySelectorAll(".kg-l")].map((l, e) => ({ e, cs: [...l.children] }));
    css.textContent = k.mode === "wave"
      ? `.${id}{display:block;white-space:nowrap}.${id} .kg-l{display:inline-flex;align-items:flex-start}.${id} .kg-c{display:inline-block;margin-right:${k["letter-space-extra"]}em}`
      : `.${id}{perspective:${k.focal}px;min-height:${k.radius * 2 * (k.mode === "globe" ? 1 : .5)}px}.${id} .kg-l{position:absolute;left:50%;top:50%;transform-style:preserve-3d}.${id} .kg-c{position:absolute;left:0;top:0;translate:-50% -50%;${k["hide-back"] ? "backface-visibility:hidden;" : ""}}`;
  }
  function place(now) {
    const n = chars.length, dir = k.direction === "ccw" ? -1 : 1;
    if (k.mode === "wave") {
      const ph = k.parked || reduced ? 0 : now / 1000 * k["spin-speed"] * 2;
      layers[0].cs.forEach((c, i) => { c.style.transform = `translateY(${(Math.sin(i / k["wave-length"] * 2 * Math.PI + ph) * k["wave-amplitude"]).toFixed(1)}px)`; });
      return;
    }
    layers.forEach(({ e, cs }) => cs.forEach((c, i) => {
      const a = ang * dir - e * k["echo-offset"] + steer;
      let th, ph = 0;
      if (k.mode === "globe") { const t = (i + .5) / n, lat = Math.asin(1 - 2 * t) * .8; th = i * 2.39996 + a; ph = lat; }
      else th = (i / n) * 2 * Math.PI + a;
      const facing = Math.cos(th) * Math.cos(ph), o = 1 - k["depth-fade"] * (1 - (facing + 1) / 2);
      c.style.transform = `rotateX(${k.tilt}deg) rotateY(${(th * 180 / Math.PI).toFixed(2)}deg) rotateX(${(-ph * 180 / Math.PI).toFixed(2)}deg) translateZ(${k.radius}px)${!k["back-mirror"] && facing < 0 ? " rotateY(180deg)" : ""}`;
      c.style.opacity = (e ? 1 : o).toFixed(3);
    }));
  }
  function frame(now) { raf = 0; const dt = Math.min(.05, (now - last) / 1000); last = now; if (!reduced && !k.parked) ang += k["spin-speed"] * dt; place(now); if (visible && !reduced && !(k.parked && k.mode !== "wave")) raf = requestAnimationFrame(frame); }
  const kick = () => { if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); } };
  if (k["pointer-steer"]) addEventListener("pointermove", (e) => { steer = (e.clientX / innerWidth - .5) * 1.2; kick(); }, { signal: ac.signal, passive: true });
  let io; if (k["pause-offscreen"]) { io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) kick(); }); io.observe(el); }
  build(); place(performance.now()); kick();
  if (k.reveal === "fade-in" && !reduced) el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 900, fill: "backwards" });
  return { ok: true, get angle() { return ang; }, update(n) { const re = ["mode", "echo-count", "focal", "radius", "hide-back", "letter-space-extra"].some((x) => x in n); Object.assign(k, n); if (re) build(); place(performance.now()); kick(); }, destroy() { ac.abort(); io?.disconnect(); cancelAnimationFrame(raf); el.textContent = text; css.remove(); } };
}
