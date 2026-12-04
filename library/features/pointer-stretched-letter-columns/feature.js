// library/features/pointer-stretched-letter-columns/feature.js
// A wordmark whose letters grow taller toward the pointer: each glyph is drawn three times and clipped into a top, a
// thin middle slice and a bottom; the bottom drops by the stretch and the slice scales to fill the gap, so stems get
// longer while bowls, arms and counters keep their shape. The stretch per glyph falls off with horizontal distance
// from the pointer and eases in and out, so the word sags into a curve that follows the hand. The cut can be set per
// glyph (data-cuts="0.5,0.5,0.66,...") for letters whose straight run sits elsewhere. Touch: a slow wave, or still.
// The text stays real (aria-label). No library; code ours (studied: fr-juicylads - seen in its probe frames).

export const defaults = {
  "max-stretch": 0.9, reach: 560, falloff: "gaussian", ease: 0.12, // share of a glyph's height; px; gaussian | linear | cosine
  cut: 0.5, band: 0.02, "scale-y": 1.35, tracking: -0.01, "rest-stretch": 0, "touch-mode": "wave", // wave | still
  "wave-seconds": 6, "leave-mode": "hold", // hold | relax
};

export async function mount(el, knobs = {}) {
  const k = { ...defaults, ...knobs }, text = el.textContent.trim(), ac = new AbortController(), on = { signal: ac.signal, passive: true };
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches, fine = matchMedia("(hover: hover) and (pointer: fine)").matches;
  const css = document.createElement("style"), id = "psl" + Math.random().toString(36).slice(2, 6); document.head.append(css);
  el.classList.add(id); el.setAttribute("aria-label", el.getAttribute("aria-label") || text);
  const cuts = (el.dataset.cuts || "").split(",").map(Number);
  el.innerHTML = `<span class="psl-w" aria-hidden="true">${[...text].map((c, i) => { const ch = c === " " ? "&nbsp;" : c; return `<span class="psl-g" data-glyph="${i}" style="--cut:${cuts[i] || k.cut}"><span class="psl-p psl-top" data-part="top">${ch}</span><span class="psl-p psl-mid">${ch}</span><span class="psl-p psl-bot" data-part="bot">${ch}</span></span>`; }).join("")}</span>`;
  const G = [...el.querySelectorAll(".psl-g")].map((g) => ({ g, s: k["rest-stretch"], t: k["rest-stretch"], cx: 0, h: 1 }));
  function style() {
    const b = k.band;
    css.textContent = `.${id}{position:relative;container-type:inline-size}.${id} .psl-w{display:flex;justify-content:space-between;align-items:flex-start;transform:scaleY(${k["scale-y"]});transform-origin:0 0;letter-spacing:${k.tracking}em}
.${id} .psl-g{position:relative;display:block;line-height:1;height:calc(1em + var(--s,0px))}
.${id} .psl-p{display:block;line-height:1;height:1em;white-space:pre}
.${id} .psl-top{clip-path:inset(0 -60% calc((1 - var(--cut) - ${b}) * 100%) -60%)}
.${id} .psl-mid{position:absolute;left:0;top:0;clip-path:inset(calc(var(--cut) * 100%) 0 calc((1 - var(--cut) - ${b}) * 100%) 0);transform-origin:50% calc(var(--cut) * 100%);transform:scaleY(var(--m,1))}
.${id} .psl-bot{position:absolute;left:0;top:0;clip-path:inset(calc((var(--cut) + ${b}) * 100% - 1px) -60% -60% -60%);transform:translateY(var(--s,0px))}`;
  }
  function measure() { const r0 = el.getBoundingClientRect(); for (const o of G) { const r = o.g.getBoundingClientRect(); o.cx = r.left + r.width / 2; o.h = parseFloat(getComputedStyle(o.g).fontSize) || 100; } return r0; }
  let px = null, raf = 0, t0 = performance.now();
  const fall = (d) => { const u = Math.min(1, Math.abs(d) / k.reach); return k.falloff === "linear" ? 1 - u : k.falloff === "cosine" ? .5 + .5 * Math.cos(u * Math.PI) : Math.exp(-u * u * 4.5) * (u < 1 ? 1 : 0); };
  function frame(now) {
    raf = 0; let busy = false;
    const wave = !fine && k["touch-mode"] === "wave" && !reduced, wx = wave ? innerWidth * (.5 + .45 * Math.sin((now - t0) / (k["wave-seconds"] * 159))) : px;
    for (const o of G) {
      o.t = wx == null ? k["rest-stretch"] : k["rest-stretch"] + (k["max-stretch"] - k["rest-stretch"]) * fall(wx - o.cx);
      o.s += (o.t - o.s) * (reduced ? 1 : k.ease); if (Math.abs(o.t - o.s) > .0008) busy = true;
      o.g.style.setProperty("--s", (o.s * o.h).toFixed(2) + "px"); o.g.style.setProperty("--m", (1 + o.s / k.band).toFixed(3));
    }
    if (busy || wave) raf = requestAnimationFrame(frame);
  }
  const kick = () => { if (!raf) raf = requestAnimationFrame(frame); };
  addEventListener("pointermove", (e) => { if (e.pointerType === "touch") return; px = e.clientX; kick(); }, on);
  document.documentElement.addEventListener("pointerleave", () => { if (k["leave-mode"] === "relax") { px = null; kick(); } }, on);
  addEventListener("resize", () => { measure(); kick(); }, on); addEventListener("scroll", () => measure(), on);
  style(); measure(); document.fonts?.ready.then(() => { measure(); kick(); }); kick();
  return {
    ok: true, glyphs: G.map((o) => o.g), get stretches() { return G.map((o) => +o.s.toFixed(3)); },
    aim(x) { px = x; measure(); kick(); },
    update(n) { Object.assign(k, n); style(); measure(); kick(); },
    destroy() { ac.abort(); cancelAnimationFrame(raf); css.remove(); el.textContent = text; el.classList.remove(id); },
  };
}
