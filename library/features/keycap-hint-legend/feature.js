// library/features/keycap-hint-legend/feature.js
// Our own retelling of two studied pages: the key-cap legend bottom-right on found.runable.site
// (library/sources/sites/found.yaml) and the corner readout HUD on laxspace.co (laxspace.yaml - its
// top-right Points/FPS block with [Tab] / [Space] caps and 6-char padded values). Both are `use: study`:
// none of their code, copy, fonts or imagery is used here, and this module has no third-party code to
// licence - it is DOM + custom properties only, matching the YAML's empty `needs:`.
// The reveal easing is CSS (feature.css), so the block behaves the same whether or not the page runs GSAP.
import { reducedMotion } from "../../demo-kit/kit.js";

export const defaults = {
  // `lines` accepts the compact string form ("Del / Backspace - clear the web | Click - the spider pounces")
  // or the object form [{keys: ["Del","Backspace"], text: "clear the web", motion: true, webgl: false}].
  // A line tagged `webgl` (or the trailing "(webgl)" in string form) is dropped when WebGL is unavailable.
  "lines": "Del / Backspace - clear the web | Click - the spider pounces | Move - the silk ties on",
  "corner": "bottom-right",                 // bottom-right | bottom-left | top-right | under-nav
  "font-size": 15,                        // design units; CSS keeps the max(11px, …) floor (12px on touch)
  "line-height": 1.7,
  "colour": "rgba(255,255,255,0.7)",       // de-emphasised ink, never the accent
  "keycap-background": "rgba(255,255,255,0.12)",
  "keycap-ring": "rgba(255,255,255,0.25)",
  "keycap-radius": 0.4,                   // em, so the plate tracks the text size
  "alignment": "right",                   // right | left | centred
  "touch-variant": "Swipe - the silk follows | Tap - tie a thread",
  "pointer-events": false,                // must stay off: the legend may never block what it describes
  "safe-area": true,
  "position": "absolute-in-page",         // absolute in the page's stage, or fixed while the page scrolls
  "show-after": 0,                        // hold the block until the effect has been seen working
  "live-readouts": false,
  "readouts": [],                         // [{label, get}] values read live off whatever effect is running
  "readout-font": "ui-monospace, 'JetBrains Mono', 'SFMono-Regular', monospace",
  "pad-width": 6,                         // zero-pad each counter so the column never shifts
  "hide-under": 0,                        // width below which the whole legend is dropped, not reflowed
};

// words that mean "this line promises movement" - the reduced-motion fallback drops those lines only
const GESTURE = /\b(move|moves|drag|hover|scroll|wheel|swipe|pinch|tap|click|press|orbit|rewind|scrub|follow|pounce|draw|spin|tilt|track)\b/i;

function webglOK() {
  try {
    const c = document.createElement("canvas");
    const gl = c.getContext("webgl2") || c.getContext("webgl");
    return !!gl;
  } catch (e) { return false; }
}

function parseLines(v) {
  if (Array.isArray(v)) return v.map(l => ({ keys: l.keys || [], text: l.text || "", motion: l.motion, webgl: l.webgl }));
  if (typeof v !== "string" || !v.trim()) return [];
  return v.split("|").map(seg => seg.trim()).filter(Boolean).map(seg => {
    const webgl = /\((webgl|gl)\)/i.test(seg);
    const clean = seg.replace(/\s*\((webgl|gl)\)/i, "");
    const m = clean.match(/^(.*?)[ ]+[-–—]{1,2}[ ]+(.*)$/);   // keys, then the plain-language result
    const keysPart = m ? m[1] : clean, text = m ? m[2] : "";
    const keys = keysPart.split(/\s*\/\s*/).map(s => s.trim()).filter(Boolean);
    const line = { keys, text, webgl };
    line.motion = GESTURE.test(clean) ? true : false;
    return line;
  });
}

// root: the element the legend belongs to (the page's stage / hero); it is positioned by the caller.
export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const host = (root && root.nodeType === 1) ? root : document.body;
  const cleanup = [];
  const born = performance.now();
  const state = { variant: "keyboard", lines: [], readouts: [], shown: false, values: k };

  const box = document.createElement("div");
  box.className = "keycap-legend legend-" + k["corner"];
  box.setAttribute("role", "note");
  box.setAttribute("aria-label", "Controls");
  host.appendChild(box);

  const mqTouch = matchMedia("(hover: none) and (pointer: coarse)");
  const mqReduce = matchMedia("(prefers-reduced-motion: reduce)");
  const canWebGL = webglOK();

  /* ------------------------------------------------ the copy it shows */
  function pick() {
    const touchSet = parseLines(k["touch-variant"]);
    const keySet = parseLines(k["lines"]);
    const useTouch = mqTouch.matches && touchSet.length;
    let set = useTouch ? touchSet : keySet;
    const variant = useTouch ? "touch" : "keyboard";
    const reduce = mqReduce.matches || reducedMotion;
    set = set.filter(l => {
      if (l.webgl && !canWebGL) return false;              // no_webgl fallback
      if (l.motion === true) return !reduce;               // explicit flag wins
      if (reduce) return !GESTURE.test((l.keys || []).join(" ") + " " + (l.text || ""));
      return true;
    });
    return { set, variant };
  }

  // each line is three grid cells - caps, dash, result - so the columns line up down the block
  function rowEl(item, variant) {
    const row = document.createElement("div");
    row.className = "legend-line legend-" + variant;
    const caps = document.createElement("span");
    caps.className = "caps-group";
    (item.keys || []).forEach((key, i) => {
      if (i) {
        const sep = document.createElement("span");
        sep.className = "legend-sep";
        sep.setAttribute("aria-hidden", "true");
        sep.textContent = "/";
        caps.appendChild(sep);
      }
      const cap = document.createElement("kbd");
      cap.className = "keycap";
      cap.textContent = key;
      caps.appendChild(cap);
    });
    row.appendChild(caps);
    if (item.text) {
      const dash = document.createElement("span");
      dash.className = "legend-dash";
      dash.setAttribute("aria-hidden", "true");
      dash.textContent = "\u2013";
      row.appendChild(dash);
      const t = document.createElement("span");
      t.className = "legend-text";
      t.textContent = item.text;
      row.appendChild(t);
    }
    return row;
  }

  function readoutEl(r) {
    const row = document.createElement("div");
    row.className = "readout-row";
    const l = document.createElement("span"); l.className = "readout-label"; l.textContent = r.label;
    const lead = document.createElement("span"); lead.className = "readout-leader";
    const v = document.createElement("span"); v.className = "readout-value"; v.textContent = "0";
    row.append(l, lead, v);
    return { row, el: v, get: r.get };
  }

  /* ------------------------------------------------ styling live from the knobs */
  function apply() {
    const pad = Math.min(8, Math.max(2, k["pad-width"] | 0));
    box.style.setProperty("--legend-size", (+k["font-size"] || 0) + "px");
    box.style.setProperty("--legend-lh", String(+k["line-height"] || 1.7));
    box.style.setProperty("--legend-ink", k["colour"]);
    box.style.setProperty("--legend-cap", k["keycap-background"]);
    box.style.setProperty("--legend-ring", k["keycap-ring"]);
    box.style.setProperty("--legend-radius", (+k["keycap-radius"]) + "em");
    box.style.setProperty("--legend-readout-font", k["readout-font"]);
    box.style.setProperty("--legend-pad", pad + "ch");
    const align = k["alignment"] === "left" ? ["left", "flex-start"]
      : k["alignment"] === "centred" ? ["center", "center"] : ["right", "flex-end"];
    box.style.setProperty("--legend-align", align[0]);
    box.style.setProperty("--legend-justify", align[1]);
    box.style.setProperty("--legend-bottom",
      k["safe-area"] ? "max(16px, calc(24px + env(safe-area-inset-bottom)))" : "16px");
    box.style.setProperty("--legend-top",
      k["safe-area"] ? "max(16px, calc(20px + env(safe-area-inset-top)))" : "16px");
    box.style.position = k["position"] === "fixed" ? "fixed" : "absolute";
    box.style.pointerEvents = k["pointer-events"] ? "auto" : "none";
    box.style.display = innerWidth <= (+k["hide-under"] || 0) ? "none" : "";
    box.className = "keycap-legend legend-" + k["corner"];
  }

  /* ------------------------------------------------ build */
  let hideT = 0;
  function build() {
    apply();
    box.textContent = "";
    state.lines = [];
    state.readouts = [];
    const picked = pick();
    state.variant = picked.variant;
    let i = 0;
    if (k["live-readouts"]) {
      const group = document.createElement("div");
      group.className = "legend-readouts";
      for (const r of (k["readouts"] || [])) {
        if (typeof r.get !== "function") continue;
        const made = readoutEl(r);
        made.row.style.setProperty("--i", String(i++));
        group.appendChild(made.row);
        state.readouts.push(made);
      }
      if (state.readouts.length) box.appendChild(group);
    }
    const lines = document.createElement("div");
    lines.className = "legend-lines";
    for (const item of picked.set) {
      const row = rowEl(item, state.variant);
      row.style.setProperty("--i", String(i++));
      lines.appendChild(row);
      state.lines.push(row);
    }
    box.appendChild(lines);
    // show-after: only hold the block while the delay is still in the future
    const waited = (performance.now() - born) / 1000;
    const delay = Math.max(0, (+k["show-after"] || 0) - waited);
    if (delay > 0) {
      box.classList.add("legend-hidden");
      clearTimeout(hideT);
      hideT = setTimeout(() => box.classList.remove("legend-hidden"), delay * 1000);
    }
    state.shown = delay <= 0;
  }

  /* ------------------------------------------------ live counters */
  let raf = 0, last = 0, running = true;
  function loop(t) {
    if (!running) return;
    raf = requestAnimationFrame(loop);
    if (t - last < 220) return;
    last = t;
    const pad = Math.min(8, Math.max(2, k["pad-width"] | 0));
    for (const r of state.readouts) {
      let v = "0";
      try { v = String(r.get()); } catch (e) { v = "-"; }
      r.el.textContent = v.length < pad ? v.padStart(pad, "0") : v;
    }
  }

  const onResize = () => build();
  addEventListener("resize", onResize, true);
  cleanup.push(() => removeEventListener("resize", onResize, true));
  const onTouch = () => build();
  const onReduce = () => build();
  if (mqTouch.addEventListener) { mqTouch.addEventListener("change", onTouch); cleanup.push(() => mqTouch.removeEventListener("change", onTouch)); }
  if (mqReduce.addEventListener) { mqReduce.addEventListener("change", onReduce); cleanup.push(() => mqReduce.removeEventListener("change", onReduce)); }

  build();
  raf = requestAnimationFrame(loop);

  return {
    update(next) {
      for (const [name, val] of Object.entries(next)) k[name] = val;
      apply();
      build();                       // cheap: rows are rebuilt so the reveal re-confirms the change
      state.values = k;
    },
    destroy() {
      running = false;
      cancelAnimationFrame(raf);
      clearTimeout(hideT);
      cleanup.forEach(f => f());
      box.remove();
    },
    state,
    values: k,
  };
}
