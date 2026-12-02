// library/features/keycap-hint-legend/feature.js
// A quiet stack of right-aligned lines bottom-right: each names a key (in a keycap plate) and what it
// does. The legend is generated, so it only promises the modes the page actually enabled. Content comes
// from the `lines` knob. Our own build of the technique in found.yaml (study only). No libraries.
import { coarsePointer, reducedMotion } from "../../demo-kit/kit.js";

export const defaults = {
  "lines": [],                       // [{keys: ["Del","Backspace"], text: "clear the web"}]
  "corner": "bottom-right",
  "font-size": 15, "line-height": 1.7,
  "colour": "rgba(255,255,255,0.7)",
  "keycap-background": "rgba(255,255,255,0.12)",
  "keycap-ring": "rgba(255,255,255,0.25)",
  "keycap-radius": 0.4,
  "alignment": "right",
  "touch-variant": [],               // [{keys: ["tap"], text: "..."}] swapped in under (pointer: coarse)
  "pointer-events": false,
  "safe-area": true,
  "position": "absolute-in-page",
  "show-after": 0,
  "live-readouts": false,
  "readouts": [],                    // [{label, get}] values read live off the page's effects
  "readout-font": "ui-monospace, 'JetBrains Mono', monospace",
  "pad-width": 6,
  "hide-under": 0,
  "off-limit-attribute": "data-no-spider",
};

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const box = document.createElement("div");
  box.className = "keycap-legend legend-" + k["corner"];
  box.setAttribute("aria-label", "Controls");
  stage.appendChild(box);
  const state = { lines: [], readouts: [] };
  let timer = 0;

  function lineEl(item, cls) {
    const row = document.createElement("div");
    row.className = "legend-line " + (cls || "");
    (item.keys || []).forEach((key, i) => {
      const cap = document.createElement("kbd");
      cap.className = "keycap";
      cap.textContent = key;
      row.append(cap);
      if (i < (item.keys || []).length - 1) row.append(document.createTextNode(" / "));
    });
    const t = document.createElement("span");
    t.className = "legend-text";
    t.textContent = " " + (item.text || "");
    row.append(t);
    return row;
  }

  function build() {
    box.textContent = "";
    state.lines = [];
    const useTouch = coarsePointer && k["touch-variant"] && k["touch-variant"].length;
    const set = (useTouch ? k["touch-variant"] : k["lines"]) || [];
    set.forEach(item => { const el = lineEl(item, useTouch ? "legend-touch" : ""); box.append(el); state.lines.push(el); });
    if (k["live-readouts"]) {
      (k.readouts || []).forEach(r => {
        const row = document.createElement("div");
        row.className = "legend-readout";
        const l = document.createElement("span"); l.className = "readout-label"; l.textContent = r.label;
        const v = document.createElement("span"); v.className = "readout-value"; v.textContent = "0";
        row.append(l, v);
        box.append(row);
        state.readouts.push({ ...r, el: v });
      });
      tick();
      timer = setInterval(tick, 400);
    }
    if (k["show-after"] > 0) box.classList.add("legend-hidden");
    setTimeout(() => box.classList.remove("legend-hidden"), (k["show-after"] || 0) * 1000);
    box.style.setProperty("--legend-size", String(k["font-size"]));
    box.style.setProperty("--legend-lh", String(k["line-height"]));
    box.style.setProperty("--legend-colour", k["colour"]);
    box.style.setProperty("--legend-cap", k["keycap-background"]);
    box.style.setProperty("--legend-ring", k["keycap-ring"]);
    box.style.setProperty("--legend-radius", k["keycap-radius"] + "em");
    box.style.setProperty("--legend-align", k["alignment"] === "right" ? "flex-end" : "flex-start");
    box.style.setProperty("--legend-pad-bottom", k["safe-area"] ? "calc(16px + env(safe-area-inset-bottom))" : "16px");
    box.style.position = k["position"] === "fixed" ? "fixed" : "absolute";
    box.style.pointerEvents = k["pointer-events"] ? "auto" : "none";
    box.setAttribute(k["off-limit-attribute"], "");
    box.dataset.hideUnder = String(k["hide-under"]);
  }

  function tick() {
    for (const r of state.readouts) {
      let v = "0";
      try { v = String(r.get()); } catch {}
      r.el.textContent = v.length < (k["pad-width"] | 0) ? v.padStart(k["pad-width"] | 0, "0") : v;
    }
  }

  const mqStyle = document.createElement("style");
  mqStyle.className = "keycap-legend-style";
  document.head.appendChild(mqStyle);
  function media() {
    mqStyle.textContent = `
      @media (max-width: ${Math.max(0, k["hide-under"] | 0)}px) { .keycap-legend { display: none; } }
      @media (prefers-reduced-motion: reduce) { .legend-hidden { opacity: 1; } }
    `;
  }
  build(); media();
  const onR = () => media();
  addEventListener("resize", onR, true);

  return {
    update(next) {
      Object.assign(k, next);
      build(); media();
    },
    destroy() { box.remove(); mqStyle.remove(); clearInterval(timer); removeEventListener("resize", onR, true); },
    state, values: k,
  };
}
