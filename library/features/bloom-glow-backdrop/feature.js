// library/features/bloom-glow-backdrop/feature.js
// Our own DOM/CSS bloom, written from the colour discs read in workspace/probe/thibaut/ (study only - that site's
// markup, classes, images and code are not used). One CSS radial gradient per band, no filter pass, no canvas.
import { reducedMotion } from "../../demo-kit/kit.js";

export const defaults = {
  discs: 1,                              // discs per band; 0 = the band sits on the bare ground
  "disc-colour": "#0be369",              // the wash colour, from an accent role, not sampled from art
  "colour-roles": ["#0be369", "#d17d00", "#63e3ff"],   // accent, warm, cool (an object of the same names also works)
  "disc-size": 68,                       // vw at desktop; clamped on narrow windows
  "disc-offset-y": -6,                   // vw; negative lifts the disc behind a headline
  "peak-alpha": 0.5,                     // centre brightness; above ~.6 the wash fights the art
  "mid-stop": 0.45,                      // where the falloff starts
  "edge-stop": 1,                        // where it reaches transparent; >1 lets it die outside the box
  "shape": "radial-gradient",            // | blurred-box | clipped-edge-wash
  blur: 0,                               // px, only used by blurred-box
  blend: "normal",                       // | screen | plus-lighter
  "grow-from": 0.2,                      // scale the disc inflates from (the studied page ships scale(0.2)/scale(0.6))
  "grow-duration": 0.7,                  // seconds
  "grow-easing": "expo-out",             // | quint-out | ease-out | linear
  grain: true, "grain-strength": 0.02, "grain-size": 180,
  parallax: 0,                           // -0.3..0.3 drift against the scroll
  "ride-fixed": "per-band-absolute",     // | page-fixed
  "text-guard": "reserve-column",        // | lower-alpha-under-copy | none
  targets: "[data-bloom]",
};
const EASE = { "expo-out": "cubic-bezier(.16,1,.3,1)", "quint-out": "cubic-bezier(.23,1,.32,1)",
               "ease-out": "cubic-bezier(.22,.68,.36,1)", "linear": "linear" };
const GRAIN = "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='120' height='120'%3E"
  + "%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='2'/%3E%3C/filter%3E"
  + "%3Crect width='120' height='120' filter='url(%23n)' opacity='.55'/%3E%3C/svg%3E\")";

function roleColours(k) {
  const r = k["colour-roles"];
  return Array.isArray(r) ? { accent: r[0] || k["disc-colour"], warm: r[1] || r[0], cool: r[2] || r[0] }
                          : { accent: r.accent || k["disc-colour"], warm: r.warm || r.accent, cool: r.cool || r.accent };
}
function rgba(hex, a) {
  const h = hex.replace("#", "");
  const n = h.length === 3 ? h.split("").map(c => c + c).join("") : h;
  return `rgba(${parseInt(n.slice(0, 2), 16)},${parseInt(n.slice(2, 4), 16)},${parseInt(n.slice(4, 6), 16)},${a})`;
}

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const bands = Array.from(root.matches(k.targets) ? [root, ...root.querySelectorAll(k.targets)]
                                                   : root.querySelectorAll(k.targets));
  const roles = roleColours(k);
  let grainEl = null;
  const discs = [];

  function gradientHex(colour, alpha, kk = k) {
    const mid = Math.max(0.02, Math.min(0.95, kk["mid-stop"])), edge = Math.max(0.5, kk["edge-stop"]);
    return `radial-gradient(circle at 50% 50%, ${rgba(colour, alpha)} 0%, `
         + `${rgba(colour, alpha * mid * 0.42)} ${mid * 100}%, ${rgba(colour, 0)} ${edge * 100}%)`;
  }
  function gradient(colour) {
    const p = k["peak-alpha"], mid = Math.max(0.02, Math.min(0.95, k["mid-stop"])), edge = Math.max(0.5, k["edge-stop"]);
    return `radial-gradient(circle at 50% 50%, ${rgba(colour, p)} 0%, `
         + `${rgba(colour, p * mid * 0.42)} ${mid * 100}%, ${rgba(colour, 0)} ${edge * 100}%)`;
  }

  for (const band of bands) {
    const wrap = document.createElement("div");
    wrap.className = "bloom-glow-backdrop";
    if (k["ride-fixed"] === "page-fixed") wrap.classList.add("bloom-glow-backdrop-fixed");
    // the module owns its own box: a blanket page rule over .band > * must not retarget the wrapper
    wrap.style.position = "absolute";
    wrap.style.inset = "0";
    wrap.style.pointerEvents = "none";
    wrap.style.pointerEvents = "none";
    band.prepend(wrap);
    const n = Math.max(0, Math.min(3, Number(k.discs) || 0));
    const roleNames = ["accent", "warm", "cool"];
    for (let i = 0; i < n; i++) {
      const asked = band.dataset.bloom && band.dataset.bloom !== "" ? band.dataset.bloom : "";
      const colour = roles[asked] || (asked && /^#/.test(asked) ? asked : roles.accent)
                     || (i === 0 ? k["disc-colour"] : roles[roleNames[i % 3]]);
      const disc = document.createElement("div");
      disc.className = "bloom-glow-backdrop-disc";
      disc.style.position = "absolute";
      if (k["shape"] === "clipped-edge-wash" || band.dataset.bloomEdge) disc.classList.add("bloom-glow-backdrop-edge");
      if (band.dataset.bloomSize) disc.style.setProperty("--bloom-size", `${band.dataset.bloomSize}vw`);
      if (band.dataset.bloomOffset || band.dataset.bloomOffsetY)
        disc.style.setProperty("--bloom-offset-y", `${band.dataset.bloomOffset ?? band.dataset.bloomOffsetY}vw`);
      if (band.dataset.bloomAlpha) disc.style.background = gradientHex(colour, Number(band.dataset.bloomAlpha), k);
      if (k["shape"] === "blurred-box") disc.classList.add("bloom-glow-backdrop-box"),
        disc.style.filter = `blur(${k.blur}px)`;
      if (k["text-guard"] === "lower-alpha-under-copy" && band.dataset.copySide)
        disc.style.maskImage = band.dataset.copySide === "right"
          ? "linear-gradient(90deg,#000 42%,transparent 74%)"
          : "linear-gradient(270deg,#000 42%,transparent 74%)";
      disc.style.setProperty("--bloom-size", `clamp(240px, ${k["disc-size"]}vw, 190vw)`);
      disc.style.setProperty("--bloom-offset-y", `${k["disc-offset-y"]}vw`);
      disc.style.setProperty("--bloom-shift",
        k["text-guard"] === "reserve-column" && band.dataset.renderSide
          ? (band.dataset.renderSide === "left" ? "-6vw" : "6vw") : "0px");
      disc.style.background = gradientHex(colour, Number(band.dataset.bloomAlpha) || k["peak-alpha"]);
      disc.style.mixBlendMode = k.blend;
      const fill = document.createElement("div");
      fill.className = "bloom-glow-backdrop-fill";
      disc.appendChild(fill);
      wrap.appendChild(disc);
      discs.push({ disc, fill, band });
    }
  }

  if (k.grain && k["grain-strength"] > 0) {                       // kills banding on the wash, fixed so it never swims
    grainEl = document.createElement("div");
    grainEl.className = "bloom-glow-backdrop-grain";
    grainEl.style.backgroundImage = GRAIN;
    grainEl.style.backgroundSize = `${k["grain-size"]}px ${k["grain-size"]}px`;
    grainEl.style.opacity = String(k["grain-strength"]);
    (k["ride-fixed"] === "page-fixed" ? document.body : root).appendChild(grainEl);
  }

  const drift = (y) => {
    if (!k.parallax) return;
    const vh = innerHeight;
    for (const { disc, band } of discs) {
      const r = band.getBoundingClientRect();
      const centre = r.top + r.height / 2 - scrollY;
      disc.style.setProperty("--bloom-drift", `${(centre - vh / 2) * k.parallax}px`);
    }
  };

  const io = new IntersectionObserver((entries) => {
    for (const en of entries) {
      if (!en.isIntersecting) continue;
      const rec = discs.find(d => d.band === en.target);
      if (rec && !rec.grown) { rec.grown = true; grow(rec.fill); io.unobserve(en.target); }
    }
  }, { threshold: 0.05, rootMargin: "120px" });
  function grow(fill) {
    if (reducedMotion || k["grow-duration"] <= 0) return;
    fill.animate([{ transform: `scale(${k["grow-from"]})`, opacity: 0 }, { transform: "scale(1)", opacity: 1 }],
      { duration: k["grow-duration"] * 1000, easing: EASE[k["grow-easing"]] || EASE["expo-out"], fill: "both" });
  }
  for (const d of discs) io.observe(d.band);
  const onScroll = () => { drift(); requestAnimationFrame(onScroll); };
  const raf = requestAnimationFrame(onScroll);
  if (k.parallax) drift();

  return {
    discs, wrap: grainEl,
    update(next) {
      Object.assign(k, next);
      for (const d of discs) {
        d.disc.style.background = gradient(roleColours(k).accent);
        d.disc.style.setProperty("--bloom-size", `clamp(240px, ${k["disc-size"]}vw, 190vw)`);
        d.disc.style.setProperty("--bloom-offset-y", `${k["disc-offset-y"]}vw`);
        d.disc.style.mixBlendMode = k.blend;
      }
      if (grainEl) { grainEl.style.opacity = String(k["grain-strength"]); grainEl.style.backgroundSize = `${k["grain-size"]}px ${k["grain-size"]}px`; }
      drift();
    },
    destroy() { cancelAnimationFrame(raf); io.disconnect();
      discs.forEach(d => d.disc.remove()); grainEl?.remove(); },
  };
}
