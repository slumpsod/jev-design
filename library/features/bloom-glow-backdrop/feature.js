// library/features/bloom-glow-backdrop/feature.js
// A disc of light behind each band's subject: an eased many-stop gradient (no filter pass, no banding rim), dithered
// with grain, that inflates as the band arrives, drifts against the scroll and can breathe or lean toward the pointer.
// Our own build of the discs read in library/sources/sites/thibaut.yaml (study only). No library.
import { reducedMotion, coarsePointer } from "../../demo-kit/kit.js";

export const defaults = {
  targets: "[data-bloom]",               // each takes data-bloom (role or #hex), -size, -offset, -alpha, -x for its own disc
  discs: 1,                              // 0..3 per band
  "disc-colour": "#0be369",
  "colour-roles": ["#0be369", "#d17d00", "#63e3ff"], // accent, warm, cool
  "disc-size": 68,                       // vw
  "disc-offset-y": -6,                   // vw
  "disc-spread": 22,                     // vw between several discs
  "peak-alpha": 0.5, core: 0,            // core: a hot white centre
  "mid-stop": 0.45,                      // low is a lamp, high is a haze
  "edge-stop": 1,
  shape: "radial-gradient",              // | flat-disc | ring | horizon | clipped-edge-wash
  blur: 0, blend: "normal",              // | screen | plus-lighter | overlay
  "grow-from": 0.2, "grow-duration": 1.1, "grow-easing": "expo-out", // | quint-out | ease-out | linear
  replay: false,                         // inflate again on every visit
  breathe: 0, "breathe-seconds": 7,      // 0..0.3 of its size
  parallax: 0, "pointer-lean": 0,        // px
  grain: true, "grain-strength": 0.06, "grain-size": 180,
  "ride-fixed": "per-band-absolute",     // | page-fixed
  "text-guard": "none",                  // | lower-alpha-under-copy (band carries data-copy-side)
};
const EASE = { "expo-out": "cubic-bezier(.16,1,.3,1)", "quint-out": "cubic-bezier(.23,1,.32,1)", "ease-out": "cubic-bezier(.22,.68,.36,1)", linear: "linear" };
const hex = c => { let h = c.replace("#", ""); if (h.length === 3) h = [...h].map(x => x + x).join(""); return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)); };
let noise;
function grainURL() {
  if (noise) return noise;
  const c = document.createElement("canvas"); c.width = c.height = 180; const x = c.getContext("2d"), d = x.createImageData(180, 180);
  for (let i = 0; i < d.data.length; i += 4) { const v = Math.random() * 255; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 255; }
  x.putImageData(d, 0, 0); return noise = `url(${c.toDataURL()})`;
}

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs }, host = root?.nodeType === 1 ? root : document.body;
  const bands = [...(host.matches(k.targets) ? [host] : []), ...host.querySelectorAll(k.targets)];
  let items = [], raf = 0, px = 0, py = 0, sx = 0, sy = 0, last = performance.now();
  const roles = () => { const r = k["colour-roles"], a = Array.isArray(r) ? r : [r.accent, r.warm, r.cool]; return { accent: a[0] || k["disc-colour"], warm: a[1] || a[0], cool: a[2] || a[0] }; };
  function paint(c, a) {
    const [r, g, b] = hex(c), m = Math.min(.95, Math.max(.05, k["mid-stop"])), e = k["edge-stop"], st = [], core = Math.max(0, k.core);
    if (k.shape === "flat-disc") return `radial-gradient(closest-side, rgba(${r},${g},${b},${a}) 99.6%, transparent 100%)`;
    if (k.shape === "ring") return `radial-gradient(closest-side, transparent ${m * 60}%, rgba(${r},${g},${b},${a}) ${m * 60 + 30}%, transparent 100%)`;
    for (let i = 0; i < 14; i++) {
      const t = i / 14, q = Math.max(0, (t - m * .5) / (1 - m * .5)), f = Math.pow(1 - q * q * (3 - 2 * q), 1 + (1 - m) * 1.6), w = core * Math.pow(1 - t, 9), mix = v => Math.round(v + (255 - v) * Math.min(1, w));
      st.push(`rgba(${mix(r)},${mix(g)},${mix(b)},${Math.min(1, a * f + w * a).toFixed(4)}) ${(t * e * 100).toFixed(1)}%`);
    }
    st.push(`rgba(${r},${g},${b},0) ${(e * 100).toFixed(1)}%`);
    return `radial-gradient(${k.shape === "horizon" ? "50% 50% at 50% 50%" : "closest-side"}, ${st.join()})`;
  }
  const num = (v, d) => v === undefined || v === "" ? d : +v;
  function build() {
    items.forEach(i => { i.io.disconnect(); i.wrap.remove(); }); items = [];
    for (const band of bands) {
      const wrap = document.createElement("div"); wrap.className = "bloom-glow-backdrop"; wrap.setAttribute("aria-hidden", "true"); wrap.dataset.fixed = k["ride-fixed"] === "page-fixed" ? "1" : "0"; band.classList.add("bloom-glow-band");
      const d = band.dataset, R = roles(), n = Math.max(0, Math.min(3, Math.round(k.discs))), asked = d.bloom || "", edge = k.shape === "clipped-edge-wash" || d.bloomEdge;
      const discs = Array.from({ length: n }, (_, i) => {
        const el = document.createElement("div"); el.className = "bloom-glow-backdrop-disc";
        const c = i === 0 ? (/^#/.test(asked) ? asked : R[asked] || k["disc-colour"]) : Object.values(R)[(Math.max(0, ["accent", "warm", "cool"].indexOf(asked)) + i) % 3];
        el.style.cssText = `--s:${num(d.bloomSize, k["disc-size"])}vw;--y:${edge ? 0 : num(d.bloomOffset ?? d.bloomOffsetY, k["disc-offset-y"])}vw;--x:${num(d.bloomX, 0) + (n > 1 ? (i - (n - 1) / 2) * k["disc-spread"] : 0)}vw;mix-blend-mode:${k.blend}`;
        if (edge) el.dataset.edge = "1"; if (k.shape === "horizon") el.dataset.horizon = "1";
        const f = document.createElement("i"); f.style.background = paint(c, num(d.bloomAlpha, k["peak-alpha"])); if (k.blur) f.style.filter = `blur(${k.blur}px)`;
        f.style.setProperty("--br", k.breathe); f.style.animation = k.breathe && !reducedMotion ? `bloom-glow-breathe ${k["breathe-seconds"]}s ${-i * 1.7}s cubic-bezier(.45,0,.55,1) infinite alternate` : "";
        if (k.grain && k["grain-strength"] > 0) { const g = document.createElement("b"), m = paint(c, 1); g.style.cssText = `background-image:${grainURL()};background-size:${k["grain-size"]}px;opacity:${k["grain-strength"]};-webkit-mask-image:${m};mask-image:${m}`; f.append(g); }
        el.append(f); wrap.append(el); return el;
      });
      if (k["text-guard"] === "lower-alpha-under-copy" && d.copySide) wrap.style.maskImage = `linear-gradient(${d.copySide === "right" ? 270 : 90}deg, rgba(0,0,0,.25) 30%, #000 60%)`;
      band.prepend(wrap);
      const it = { band, wrap, discs, seen: false, near: false }; items.push(it);
      const park = () => discs.forEach(x => { x.style.scale = k["grow-from"]; x.style.opacity = 0; });
      it.io = new IntersectionObserver(es => {
        const e = es[es.length - 1]; it.near = e.isIntersecting;
        if (e.isIntersecting && (e.intersectionRatio > .12 || e.boundingClientRect.height > innerHeight * 2) && !it.seen) { it.seen = true; grow(it); }
        else if (!e.isIntersecting && k.replay) { it.seen = false; park(); }
      }, { threshold: [0, .13] });
      if (!reducedMotion && k["grow-duration"] > 0) park();
      it.io.observe(band);
    }
  }
  function grow(it) {
    it.discs.forEach((x, i) => {
      x.style.scale = ""; x.style.opacity = "";
      if (!reducedMotion && k["grow-duration"] > 0) x.animate([{ scale: k["grow-from"], opacity: 0 }, { opacity: 1, offset: .5 }, { scale: 1, opacity: 1 }], { duration: k["grow-duration"] * 1000, delay: i * 120, easing: EASE[k["grow-easing"]] || EASE["expo-out"], fill: "backwards" });
    });
  }
  const move = e => { px = e.clientX / innerWidth - .5; py = e.clientY / innerHeight - .5; };
  if (!coarsePointer) addEventListener("pointermove", move, { passive: true });
  function tick(t) {
    raf = requestAnimationFrame(tick);
    const a = 1 - Math.exp(-Math.min(.1, Math.max(0, t - last) / 1000) * 5); last = t;
    if (reducedMotion || (!k.parallax && !k["pointer-lean"] && Math.abs(sx) + Math.abs(sy) < .1)) return;
    sx += (px * k["pointer-lean"] * 2 - sx) * a; sy += (py * k["pointer-lean"] * 2 - sy) * a;
    for (const i of items) if (i.near) { const r = i.band.getBoundingClientRect(); i.wrap.style.setProperty("--dx", sx.toFixed(1) + "px"); i.wrap.style.setProperty("--dy", (sy - (r.top + r.height / 2 - innerHeight / 2) * k.parallax).toFixed(1) + "px"); }
  }
  build(); raf = requestAnimationFrame(tick);
  return {
    get discs() { return items.flatMap(i => i.discs); },
    update(next = {}) {
      Object.assign(k, next); const seen = items.map(i => i.seen), again = Object.keys(next).some(n => n.startsWith("grow") && Object.keys(next).length < 5);
      build(); items.forEach((i, j) => { if (seen[j] && !again) { i.seen = true; i.discs.forEach(x => { x.style.scale = ""; x.style.opacity = ""; }); } });
    },
    replay() { items.forEach(grow); },
    destroy() { cancelAnimationFrame(raf); removeEventListener("pointermove", move); items.forEach(i => { i.io.disconnect(); i.wrap.remove(); i.band.classList.remove("bloom-glow-band"); }); },
  };
}
