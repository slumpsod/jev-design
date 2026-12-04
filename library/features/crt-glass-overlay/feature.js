// library/features/crt-glass-overlay/feature.js
// The whole page read through one pane of screen glass: a fixed, click-through layer stack over the document.
// warp   - backdrop-filter: url(#warp), an feDisplacementMap fed by a barrel map we paint on a canvas; its scale
//          climbs from 0 while the page boots, then decays, holds or breathes.
// glow   - backdrop-filter: url(#glow), two blurred copies of whatever is underneath, saturated and added back with
//          feComposite arithmetic, so every hard edge of type smears a little light in its own colour.
// lines  - scanlines from a repeating gradient; vignette - a tinted radial gradient plus an inset shadow;
// glitch - a band that tears sideways for a moment every so often (not while the page is scrolling).
// Backdrop url() filters only paint in Chromium; elsewhere, on phones (by default) and under reduced motion /
// forced colours / more contrast / print, only the flat layers stay. No library; code ours (studied: fr-nikastern).

export const defaults = {
  "warp-strength": 35, "warp-boot-time": 700, "warp-hold": "decay-to-zero", // decay-to-zero | hold | breathe
  "glow-strength": 20, "colour-glow": 50, "glow-size": 12, "glow-while-scrolling": true,
  "scanline-alpha": 0.102, "scanline-pitch": 4, "scanline-thickness": 2,
  "vignette-strength": 25, "vignette-tint": "#22160a", "vignette-inset-shadow": 126, "glass-tint": 0,
  glitch: true, "glitch-interval": 25, "glitch-strength": 40, "glitch-band-height": 33,
  "phone-layers": "flat-only", // all | flat-only | none
  "z-index": 2147483000, "accessibility-guards": true,
};

let uid = 0;
export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs }, id = "crt" + ++uid, ac = new AbortController(), on = { signal: ac.signal, passive: true };
  const chromium = !!window.chrome || /Chrome\//.test(navigator.userAgent);
  const phone = matchMedia("(max-width: 809px), (pointer: coarse)").matches;
  const guard = () => k["accessibility-guards"] && matchMedia("(prefers-reduced-motion: reduce), (prefers-contrast: more), (forced-colors: active)").matches;
  const host = document.createElement("div"); host.className = "crt-glass"; host.setAttribute("aria-hidden", "true");
  const layer = (n) => { const d = document.createElement("div"); d.dataset.l = n; host.append(d); return d; };
  const svgNS = "http://www.w3.org/2000/svg", svg = document.createElementNS(svgNS, "svg");
  svg.setAttribute("width", 0); svg.setAttribute("height", 0); svg.style.position = "absolute";
  const warp = layer("warp"), glow = layer("glow"), lines = layer("lines"), vig = layer("vignette"), tint = layer("glass"), band = layer("glitch");
  host.prepend(svg); (root?.nodeType === 1 ? root : document.body).append(host);
  const css = document.createElement("style"); document.head.append(css);

  // barrel displacement map: R and G encode how far each pixel is pulled towards the centre, growing with r^2
  function barrel() {
    const n = 128, c = document.createElement("canvas"); c.width = c.height = n; const g = c.getContext("2d"), im = g.createImageData(n, n);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const u = x / (n - 1) - .5, v = y / (n - 1) - .5, r2 = (u * u + v * v) * 2, i = (y * n + x) * 4; im.data[i] = 128 + u * r2 * 255; im.data[i + 1] = 128 + v * r2 * 255; im.data[i + 2] = 128; im.data[i + 3] = 255; }
    g.putImageData(im, 0, 0); return c.toDataURL();
  }
  const map = barrel();
  function filters() {
    const W = innerWidth, H = innerHeight, s = k["glow-size"], sat = 1 + k["colour-glow"] / 25, a = k["glow-strength"] / 100;
    svg.innerHTML = `<defs>
<filter id="${id}-warp" x="0" y="0" width="${W}" height="${H}" filterUnits="userSpaceOnUse" primitiveUnits="userSpaceOnUse" color-interpolation-filters="sRGB">
 <feImage href="${map}" x="0" y="0" width="${W}" height="${H}" preserveAspectRatio="none" result="m"/>
 <feDisplacementMap in="SourceGraphic" in2="m" scale="0" xChannelSelector="R" yChannelSelector="G"/></filter>
<filter id="${id}-glow" x="0" y="0" width="${W}" height="${H}" filterUnits="userSpaceOnUse" color-interpolation-filters="sRGB">
 <feGaussianBlur in="SourceGraphic" stdDeviation="${(s / 8).toFixed(2)}" edgeMode="duplicate" result="b1"/>
 <feGaussianBlur in="SourceGraphic" stdDeviation="${s}" edgeMode="duplicate" result="b2"/>
 <feComposite in="b1" in2="b2" operator="arithmetic" k2=".5" k3=".5" result="b"/>
 <feColorMatrix in="b" type="saturate" values="${sat.toFixed(2)}" result="c"/>
 <feComposite in="SourceGraphic" in2="c" operator="arithmetic" k2="1" k3="${a.toFixed(3)}"/></filter>
<filter id="${id}-tear" x="0" y="0" width="1" height="1" color-interpolation-filters="sRGB">
 <feTurbulence type="fractalNoise" baseFrequency="0.0001 0.35" numOctaves="1" seed="3" result="t"/>
 <feDisplacementMap in="SourceGraphic" in2="t" scale="${k["glitch-strength"]}" xChannelSelector="R" yChannelSelector="B"/></filter></defs>`;
  }
  const flatOnly = () => !chromium || (phone && k["phone-layers"] !== "all");
  function style() {
    const off = phone && k["phone-layers"] === "none", p = k["scanline-pitch"], t = k["scanline-thickness"], v = k["vignette-strength"] / 100, rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)).join(",");
    css.textContent = `.crt-glass{position:fixed;inset:0;z-index:${k["z-index"]};pointer-events:none;display:${off ? "none" : "block"}}
.crt-glass>div{position:absolute;inset:0}
.crt-glass [data-l=warp]{${flatOnly() || k["warp-strength"] === 0 ? "display:none" : `backdrop-filter:url(#${id}-warp)`}}
.crt-glass [data-l=glow]{${flatOnly() || k["glow-strength"] === 0 ? "display:none" : `backdrop-filter:url(#${id}-glow)`};transition:opacity .35s}
.crt-glass [data-l=lines]{background:repeating-linear-gradient(to bottom,rgba(0,0,0,${k["scanline-alpha"]}) 0 ${t}px,transparent ${t}px ${p}px)}
.crt-glass [data-l=vignette]{background:radial-gradient(ellipse 72% 78% at 50% 50%,transparent 58%,rgba(${rgb(k["vignette-tint"])},${(v * 1.6).toFixed(3)}) 100%);box-shadow:inset 0 0 ${k["vignette-inset-shadow"]}px rgba(${rgb(k["vignette-tint"])},${(v * 1.4).toFixed(3)})}
.crt-glass [data-l=glass]{background:rgba(255,236,214,${k["glass-tint"] / 100})}
.crt-glass [data-l=glitch]{inset:auto 0;top:0;height:${k["glitch-band-height"]}px;display:none;${chromium ? `backdrop-filter:url(#${id}-tear)` : "background:rgba(255,255,255,.06)"}}
@media print{.crt-glass{display:none}}
${k["accessibility-guards"] ? "@media (forced-colors:active),(prefers-contrast:more){.crt-glass{display:none}}" : ""}`;
  }
  filters(); style();

  // warp boot and hold
  const disp = () => svg.querySelector("feDisplacementMap");
  let t0 = performance.now(), raf = 0;
  function tick(now) {
    raf = 0; const d = disp(); if (!d) return;
    const S = k["warp-strength"], T = k["warp-boot-time"], u = (now - t0) / T; let s;
    if (u < 1) s = S * (1 - (1 - u) ** 3);
    else if (k["warp-hold"] === "hold") s = S;
    else if (k["warp-hold"] === "breathe") s = S * (.75 + .25 * Math.cos((now - t0 - T) / 1600));
    else s = S * Math.max(0, 1 - (u - 1) * 1.4) ** 2;
    d.setAttribute("scale", s.toFixed(2));
    if (k["warp-hold"] !== "decay-to-zero" || s > 0) raf = requestAnimationFrame(tick);
  }
  const still = guard();
  if (!flatOnly() && !still) raf = requestAnimationFrame(tick); else if (k["warp-hold"] === "hold") disp()?.setAttribute("scale", k["warp-strength"]);

  // glow off while scrolling (optional) and glitch suppression
  let scrolling = 0, sT = 0;
  addEventListener("scroll", () => { scrolling = 1; if (!k["glow-while-scrolling"]) glow.style.opacity = 0; clearTimeout(sT); sT = setTimeout(() => { scrolling = 0; glow.style.opacity = 1; }, 180); }, on);
  addEventListener("resize", () => { filters(); style(); }, on);
  let gT = 0;
  const tear = () => {
    if (!k.glitch || still || document.hidden || scrolling) return arm();
    band.style.top = Math.round(Math.random() * (innerHeight - k["glitch-band-height"])) + "px"; band.style.display = "block";
    setTimeout(() => { band.style.display = "none"; arm(); }, 120 + Math.random() * 140);
  };
  const arm = () => { clearTimeout(gT); gT = setTimeout(tear, k["glitch-interval"] * 1000 * (.7 + Math.random() * .6)); };
  arm();

  return {
    ok: true, el: host, flat: flatOnly(),
    boot() { t0 = performance.now(); if (!raf && !flatOnly()) raf = requestAnimationFrame(tick); },
    glitch() { clearTimeout(gT); const s = scrolling; scrolling = 0; tear(); scrolling = s; },
    update(n) { Object.assign(k, n); filters(); style(); if (!raf && !flatOnly() && !still) { t0 = performance.now() - k["warp-boot-time"]; raf = requestAnimationFrame(tick); } arm(); },
    destroy() { ac.abort(); cancelAnimationFrame(raf); clearTimeout(gT); clearTimeout(sT); host.remove(); css.remove(); },
  };
}
