// library/features/page-hover-token-sheet/feature.js
//
// One small sheet of manners for a whole page. Pictures grow behind a clip, buttons lift and brighten, rows slide,
// cards rise, and the page's parts arrive with one shared entrance (a short rise from nothing, staggered). Rules are
// attached by part NAME (data-name="card"), not by selector chain, so markup assembled elsewhere inherits the same
// behaviour. Every hover rule has a keyboard twin; hover is gated off on touch; a reduced-motion block puts every armed
// part back to opacity 1; a "lite" class nulls every backdrop-filter; an optional once-per-visit flag lets reloads
// land settled. Our own build after the grammar described in library/sources/sites/fr-foldfolio.yaml: plain CSS
// generation plus an IntersectionObserver arming pass. No third-party code and no code from the studied site.

export const defaults = {
  "part-attribute": "data-name",       // data-name | runtime-class | selector-list
  "image-scale": 1.06, "image-clip": true, "image-time": 0.9, "image-ease": "expo-out",   // expo-out | ease-in-out | ease-out | spring
  "button-lift": -3, "button-brighten": 0.06, "button-shadow": "0 8px 18px rgba(0,0,0,0.14)",
  "row-slide": 10, "card-lift": -4,
  "scope": "whole-page",               // whole-page | named-sections ([data-sheet])
  "parts": "image, button, row, card",
  "entrance-rise": 14, "entrance-time": 0.6, "entrance-stagger": 60,
  "arm-class-prefix": "ffm", "once-per-visit": false,
  "reduced-motion-block": true, "lite-class": true, "focus-mirror": true, "touch-gate": true, "min-hit-area": 44,
  "selectors": {},                     // selector-list mode: { image: ".pic", button: ".btn", ... }
  "entrance-parts": "heading, text, image, card",   // which parts are armed for the entrance (the studied page: four)
};

const EASE = { "expo-out": "cubic-bezier(.16,1,.3,1)", "ease-in-out": "cubic-bezier(.65,0,.35,1)", "ease-out": "cubic-bezier(.22,.61,.36,1)", "spring": "cubic-bezier(.34,1.56,.64,1)" };
const list = (s) => String(s || "").split(",").map((x) => x.trim()).filter(Boolean);

export async function mount(root, knobs = {}) {
  let k = { ...defaults, ...knobs };
  const host = root && root.nodeType === 1 ? root : document.body;
  const style = document.createElement("style"); style.dataset.sheet = "page-hover-token-sheet"; document.head.appendChild(style);
  let io, armed = [], decorated = [];
  const ALL = ["image", "button", "row", "card", "heading", "text"];
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const seenKey = "jev-sheet-seen";

  const part = (n) => {
    const mode = k["part-attribute"];
    return mode === "runtime-class" ? `.${k["arm-class-prefix"]}-${n}`
      : mode === "selector-list" ? (k["selectors"]?.[n] || `[data-name="${n}"]`) : `[data-name="${n}"]`;
  };
  const sc = () => (k["scope"] === "named-sections" ? "[data-sheet] " : "");
  const S = (n) => sc() + part(n);

  function css() {
    const p = k["arm-class-prefix"], T = +k["image-time"], ease = EASE[k["image-ease"]] || EASE["expo-out"];
    const t2 = Math.max(0.15, T * 0.55).toFixed(2), on = new Set(list(k["parts"]));
    const touch = k["touch-gate"] ? "@media (hover: hover) and (pointer: fine)" : "@media all";
    const out = [];
    const hoverRules = [], focusRules = [];
    const fo = `outline: 2px solid currentColor; outline-offset: 3px;`;
    if (on.has("image")) {
      out.push(`${S("image")} { ${k["image-clip"] ? "overflow: hidden;" : ""} }`,
        `${S("image")} :is(img, video) { transition: transform ${T}s ${ease}; will-change: transform; }`);
      hoverRules.push(`${S("image")}:hover :is(img, video) { transform: scale(${k["image-scale"]}); }`);
      focusRules.push(`${S("image")}:focus-within :is(img, video) { transform: scale(${k["image-scale"]}); }`);
    }
    if (on.has("button")) {
      out.push(`${S("button")} { transition: transform ${t2}s ${ease}, box-shadow ${t2}s ${ease}, filter ${t2}s ${ease}; }`);
      const r = `transform: translateY(${k["button-lift"]}px); box-shadow: ${k["button-shadow"]}; filter: brightness(${(1 + +k["button-brighten"]).toFixed(3)});`;
      hoverRules.push(`${S("button")}:hover { ${r} }`); focusRules.push(`${S("button")}:focus-visible { ${r} ${fo} }`);
    }
    if (on.has("row")) {
      out.push(`${S("row")} { transition: transform ${t2}s ${ease}; }`);
      const r = `transform: translateX(${k["row-slide"]}px);`;
      hoverRules.push(`${S("row")}:hover { ${r} }`); focusRules.push(`${S("row")}:focus-visible, ${S("row")}:focus-within { ${r} }`);
    }
    if (on.has("card")) {
      out.push(`${S("card")} { transition: transform ${t2}s ${ease}, box-shadow ${t2}s ${ease}; }`);
      const r = `transform: translateY(${k["card-lift"]}px); box-shadow: 0 16px 34px rgba(0,0,0,.10);`;
      hoverRules.push(`${S("card")}:hover { ${r} }`); focusRules.push(`${S("card")}:focus-visible, ${S("card")}:focus-within { ${r} }`);
    }
    out.push(`${touch} { ${hoverRules.join("\n")} }`);
    if (k["focus-mirror"]) out.push(focusRules.join("\n"));
    out.push(`@media (pointer: coarse) { ${["button", "row"].filter((n) => on.has(n)).map((n) => `${S(n)} { min-height: ${k["min-hit-area"]}px; }`).join(" ")} }`);
    // entrance: armed by classes the runtime adds, so a page whose script never runs still shows its content
    out.push(`.${p}-arm { opacity: 0; }`,
      `.${p}-arm.${p}-in { opacity: 1; animation: ${p}-rise ${k["entrance-time"]}s ${EASE["expo-out"]} var(--${p}-d, 0ms) both; }`,
      `@keyframes ${p}-rise { from { opacity: 0; translate: 0 ${k["entrance-rise"]}px; } to { opacity: 1; translate: 0 0; } }`);
    if (k["lite-class"]) out.push(`.${p}-lite, .${p}-lite * { -webkit-backdrop-filter: none !important; backdrop-filter: none !important; }`);
    if (k["reduced-motion-block"]) out.push(`@media (prefers-reduced-motion: reduce) {
  .${p}-arm, .${p}-arm.${p}-in { opacity: 1 !important; animation: none !important; translate: none !important; }
  ${[...on].map((n) => `${S(n)}, ${S(n)} :is(img, video)`).join(", ") || "x-none"} { transition: none !important; transform: none !important; }
  .${p}-lite, .${p}-lite * { backdrop-filter: none !important; -webkit-backdrop-filter: none !important; } }`);
    style.textContent = out.join("\n");
  }

  function decorate() {                          // runtime-class / selector-list: put the part classes on the markup
    decorated.forEach(([el, c]) => el.classList.remove(c)); decorated = [];
    if (k["part-attribute"] === "data-name") return;
    for (const n of ALL) {
      const src = k["part-attribute"] === "selector-list" ? (k["selectors"]?.[n] || `[data-name="${n}"]`) : `[data-name="${n}"]`;
      const cls = `${k["arm-class-prefix"]}-${n}`;
      host.querySelectorAll(src).forEach((el) => { if (k["part-attribute"] === "runtime-class") { el.classList.add(cls); decorated.push([el, cls]); } });
    }
  }

  function arm() {
    disarm();
    const p = k["arm-class-prefix"];
    let seen = false; try { seen = k["once-per-visit"] && sessionStorage.getItem(seenKey) === "1"; } catch {}
    if (seen) return;
    try { if (k["once-per-visit"]) sessionStorage.setItem(seenKey, "1"); } catch {}
    const targets = list(k["entrance-parts"]).flatMap((n) => [...host.querySelectorAll(part(n))]);
    armed = [...new Set(targets)];
    if (!armed.length) return;
    armed.forEach((el) => el.classList.add(`${p}-arm`));
    let batch = 0, last = 0;
    io = new IntersectionObserver((es) => {
      const now = performance.now(); if (now - last > 120) batch = 0; last = now;
      es.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top || a.boundingClientRect.left - b.boundingClientRect.left)
        .forEach((e) => {
          e.target.style.setProperty(`--${p}-d`, `${batch++ * k["entrance-stagger"]}ms`);
          e.target.classList.add(`${p}-in`); io.unobserve(e.target);
        });
    }, { threshold: 0.12, rootMargin: "0px 0px -6% 0px" });
    armed.forEach((el) => io.observe(el));
  }
  function disarm() {
    const p = k["arm-class-prefix"]; io?.disconnect();
    armed.forEach((el) => { el.classList.remove(`${p}-arm`, `${p}-in`); el.style.removeProperty(`--${p}-d`); }); armed = [];
  }

  decorate(); css(); arm();
  const api = {
    ok: true, style,
    update(next = {}) {
      const rearm = ["arm-class-prefix", "part-attribute", "scope", "entrance-parts", "once-per-visit", "selectors"].some((n) => n in next && next[n] !== k[n]);
      const oldP = k["arm-class-prefix"];
      if (rearm) disarm();
      k = { ...k, ...next }; decorate(); css();
      if (rearm) { if (oldP !== k["arm-class-prefix"]) document.documentElement.classList.remove(`${oldP}-lite`); arm(); }
      return api;
    },
    replay() { try { sessionStorage.removeItem(seenKey); } catch {} arm(); return api; },
    lite(on = true) { document.documentElement.classList.toggle(`${k["arm-class-prefix"]}-lite`, on); return api; },
    refresh() { decorate(); arm(); return api; },
    destroy() { disarm(); decorated.forEach(([el, c]) => el.classList.remove(c)); style.remove(); },
  };
  return api;
}
