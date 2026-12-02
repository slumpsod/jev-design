// library/features/strike-through-link-hover/feature.js
// Hovering a link draws a hairline strike through it in the same ink - no colour change, no scale
// - and glass controls only step their white alpha. Mostly a generated stylesheet: the module writes the
// rules from the knobs so any page can retune it. Our own build of the technique in found.yaml (study
// only). No libraries.
import { reducedMotion, coarsePointer } from "../../demo-kit/kit.js";

export const defaults = {
  "mark": "strike-through",                     // strike-through | underline | colour-swap | none
  "thickness": 0.06,
  "strike-colour": "inherit",
  "targets": ".strip-link, .panel-link, .card-link, .legend-link",
  "also-on-current": true,
  "button-alpha-steps": ".filed-row 0.05 to 0.10, .mode-pill 0.10 to 0.16, .close-button 0.08 to 0.16",
  "button-time": 0.15,
  "focus-outline": "2px solid ink, offset 4px, radius 4px",
  "tap-highlight": true,
  "hover-persist": false,
};

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const style = document.createElement("style");
  style.className = "strike-through-link-hover-style";
  (document.head.appendChild(style));
  const state = { hovered: [] };
  const scope = (root && root.nodeType === 1) ? root : document;

  function apply() {
    const targets = String(k["targets"] || "").split(",").map(x => x.trim()).filter(Boolean);
    const sel = targets.join(", ");                       // one selector, for the base rules
    const after = targets.map(t => t + "::after").join(", ");   // and each target's own pseudo-element:
    const mark = k["mark"];                                  // a comma group + "::after" only marks the
    const line = mark === "strike-through" ? `height: ${k["thickness"]}em; background: ${k["strike-colour"]}; top: 52%;`
      : mark === "underline" ? `height: ${k["thickness"]}em; background: ${k["strike-colour"]}; bottom: 0;`
      : `display: none;`;
    const steps = String(k["button-alpha-steps"] || "").split(",").map(x => x.trim());
    let btn = "";
    for (const s2 of steps) {
      const m = s2.match(/^(\S+)\s+([\d.]+)\s+to\s+([\d.]+)$/);
      if (!m) continue;
      btn += `${m[1]} { transition: background ${k["button-time"]}s ease, color ${k["button-time"]}s ease; }
              ${m[1]}:hover, ${m[1]}:focus-visible { background: rgba(255,255,255,${m[3]}); }\n`;
    }
    const current = k["also-on-current"]
      ? targets.map(t => t + "[data-current]").concat(targets.map(t => t + ".struck")).join(", ") : "";
    style.textContent = `
      ${sel} { position: relative; }
      ${after} { content: ""; position: absolute; left: 0; right: 0; opacity: 0;
        transform: scaleX(.86); transition: opacity ${k["button-time"]}s ease, transform ${k["button-time"]}s ease;
        ${line} }
      ${targets.map(t => t + ":hover").join(", ")}, ${targets.map(t => t + ":focus-visible").join(", ")} { }
      ${targets.map(t => t + ":hover::after").concat(targets.map(t => t + ":focus-visible::after")).join(", ")}
        { opacity: 1; transform: none; }
      ${current ? current + "::after { opacity: 1; transform: none; }" : ""}
      ${mark === "colour-swap" ? sel + " { color: " + k["strike-colour"] + "; }" : ""}
      ${k["tap-highlight"] ? "* { -webkit-tap-highlight-color: transparent; }" : ""}
      ${sel}:focus-visible, button:focus-visible { outline: 2px solid currentColor; outline-offset: 4px; border-radius: 4px; }
      ${btn}
      @media (prefers-reduced-motion: reduce) { ${after} { transition: none; } }
    `;
  }

  apply();

  if (k["hover-persist"]) {                           // strike stays after the pointer leaves
    const on = (e) => {
      const el = e.target;
      if (el && el.matches && el.matches(k.targets)) {
        el.classList.add("struck");
        state.hovered = [...new Set([...state.hovered, el.textContent])];
      }
    };
    scope.addEventListener("pointerover", on, true);
  }

  return {
    update(next) { Object.assign(k, next); apply(); },
    destroy() { style.remove(); },
    state, values: k,
  };
}
