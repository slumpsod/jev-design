// library/features/justified-display-serif/feature.js
//
// A title-page lockup, not a heading: a centred block whose own lines are justified against a fixed measure, so
// the block reads as printed type set to a column. Each line is an authored span (never a soft break), the last
// line is a deliberate choice, tracking closes as the size grows, and one connective word may carry the face's
// decorative alternate through font-feature-settings rather than a second element of text.
//
// No library needed: this is CSS typography mounted from the YAML's knobs. Written from our own reading of
// library/sources/sites/whitekids.yaml (study only: the studied face is a licensed commercial one and is not used).
import { reducedMotion } from "../../demo-kit/kit.js";

export const defaults = {
  copy: "two or three short lines, sentence case",
  lines: "",                       // "line|line|line" - one span per line, so the break is authored
  "size-mode": "lockup",           // | hero  - which of the two sizes below the block uses
  "size-hero": "clamp(2.5rem, 9vw, 7rem)",
  "size-lockup": "clamp(1.6rem, 4vw, 3.4rem)",
  measure: 24,                     // ch
  tracking: -0.015,                // em
  "line-height": 1.08,
  alignment: "justify",            // | flush-edge | centred
  "last-line": "justify",          // | natural
  hyphens: false,
  "alternate-word": "",            // the connective word to carry the alternate, one or several, comma separated
  "alternate-mode": "stylistic-set",  // | discretionary-ligature | italic-cut | second-family | none
  "feature-settings": '"ss01" 1',  // or '"dlig" 1', or a named variant axis
  "second-family": "",             // a second serif at the same optical size, only for the alternate
  "rule-under": false,             // a hairline under the last line, as a printed lockup often carries
  "rule-colour": "",               // empty = currentColor
  "block-alignment": "centred-axis",   // | flush-left | flush-right
  placement: "top-band",           // | above-object | below-object | side
  "colour-role": "inherit",
  weight: 400,
  "wait-for-fonts": true,
  reveal: "fade",                  // | none | per-line
  "mobile-copy": "",
};

let count = 0;
export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const host = (root && root.nodeType === 1) ? root : document.body;
  const el = document.createElement("div");
  const own = "jds-" + (++count); el.className = "jds-block " + own;
  el.setAttribute("role", "heading");
  el.setAttribute("aria-level", "1");

  const srcLines = (k.lines || k.copy).split("|").map(s => s.trim()).filter(Boolean);
  const short = (k["mobile-copy"] || "").split("|").map(s => s.trim()).filter(Boolean);
  const spans = [];
  srcLines.forEach((line, i) => {
    const s = document.createElement("span");
    s.className = "jds-line";
    const alt = String(k["alternate-word"] || "").toLowerCase().split(",").map(x => x.trim()).filter(Boolean);
    if (alt.length && k["alternate-mode"] !== "none") {
      // split the line into words so only the connective one carries the alternate
      line.split(/(\s+)/).forEach((w) => {
        if (alt.includes(w.toLowerCase().replace(/[^a-z']/g, "")) && w.trim()) {
          const em = document.createElement("span");
          em.className = "jds-alt";
          em.textContent = w;
          s.appendChild(em);
        } else s.appendChild(document.createTextNode(w));
      });
    } else s.textContent = line;
    el.appendChild(s);
    spans.push(s);
  });

  const s = el.style;
  s.setProperty("--jds-measure", `${k.measure}ch`);
  s.setProperty("--jds-size", k["size-mode"] === "hero" ? k["size-hero"] : k["size-lockup"]);
  s.setProperty("--jds-tracking", String(k.tracking));
  s.setProperty("--jds-line-height", String(k["line-height"]));
  s.setProperty("--jds-weight", String(k.weight));
  s.setProperty("--jds-colour", k["colour-role"] === "inherit" ? "inherit" : k["colour-role"]);
  s.setProperty("--jds-block-align", k["block-alignment"]);
  s.setProperty("--jds-alt-family", k["second-family"] || "inherit");
  host.appendChild(el);
  const place = document.createElement("style");
  place.textContent = `
.${own} {
  position: absolute; z-index: 3; pointer-events: none; margin: 0;
  font-family: var(--font-display); font-weight: var(--jds-weight); color: var(--jds-colour);
  font-size: ${k["size-mode"] === "hero" ? k["size-hero"] : k["size-lockup"]};
  letter-spacing: ${k.tracking}em; line-height: ${k["line-height"]};
  max-width: ${k.measure}ch;
  text-align: ${{ centred: "center", "flush-edge": "left" }[k.alignment] || k.alignment}; text-align-last: ${k["last-line"] === "justify" && k.alignment === "justify" ? "justify" : "auto"};
  hyphens: ${k.hyphens ? "auto" : "none"};
  font-feature-settings: ${/^\s*$/.test(k["feature-settings"]) ? "inherit" : k["feature-settings"]};
  transform: translateX(-50%); left: 50%;
  ${k["block-alignment"] === "flush-left" ? "left: clamp(16px, 2.5vw, 40px); transform: none;" : ""}
  ${k["block-alignment"] === "flush-right" ? "right: clamp(16px, 2.5vw, 40px); left: auto; transform: none;" : ""}
}
.${own} .jds-line { display: block; }
.${own}[data-rule="on"] .jds-line:last-child { position: relative; }
.${own}[data-rule="on"] .jds-line:last-child::after { content: ""; position: absolute; left: 0; right: 0;
  bottom: -0.3em; height: 1px; background: ${k["rule-colour"] || "currentColor"}; opacity: .8; }
.${own} .jds-alt { font-feature-settings: ${k["alternate-mode"] === "discretionary-ligature" ? '"dlig" 1'
  : k["alternate-mode"] === "italic-cut" ? "inherit" : k["feature-settings"]};
  ${k["alternate-mode"] === "italic-cut" ? "font-style: italic;" : ""}
  font-family: ${k["second-family"] || "inherit"}; }
.${own}[data-place="top-band"] { top: clamp(14px, 2.4vh, 40px); }
.${own}[data-place="below-object"] { top: calc(50% + var(--ui-offset, 0px) + 1.2rem); }
.${own}[data-place="side"] { left: clamp(16px, 2.5vw, 40px); top: 50%; transform: translateY(-50%); }
.${own}[data-place="above-object"] { bottom: calc(50% + var(--object-height, 30vh) * 0.55); }
.${own}[data-reveal="fade"] { opacity: 0; transition: opacity .7s cubic-bezier(.22,.61,.24,1); }
.${own}[data-reveal="shown"] { opacity: 1; }
.${own}[data-reveal="per-line"] .jds-line { opacity: 0; transform: translateY(.35em);
  transition: opacity .6s cubic-bezier(.22,.61,.24,1), transform .6s cubic-bezier(.22,.61,.24,1); }
.${own}[data-reveal="per-line"].jds-shown .jds-line { opacity: 1; transform: none; }
@media (max-width: 700px) { .${own} { font-size: clamp(1.4rem, 6.4vw, 2.4rem); } }
@media (prefers-reduced-motion: reduce) { .${own}, .${own} .jds-line { transition: none; } }
`;
  document.head.appendChild(place);
  el.dataset.place = k.placement;
  el.dataset.reveal = k.reveal;
  if (k["rule-under"]) el.dataset.rule = "on";

  const show = () => {
    if (k.reveal === "per-line") {
      el.classList.add("jds-shown");
      spans.forEach((sp, i) => { sp.style.transitionDelay = (i * 90) + "ms"; });
    }
    el.dataset.reveal = "shown";
  };
  const swapMobile = () => {
    if (!short.length) return;
    const apply = () => spans.forEach((sp, i) => { sp.textContent = short[i] ?? sp.textContent; });
    if (matchMedia("(max-width: 700px)").matches) apply();
    const mq = matchMedia("(max-width: 700px)");
    mq.addEventListener("change", (e) => apply());
  };
  swapMobile();

  if (k["wait-for-fonts"] && document.fonts?.ready) document.fonts.ready.then(() => requestAnimationFrame(show));
  else requestAnimationFrame(show);

  return {
    update(next) {
      Object.assign(k, next);
      const fs = k["size-mode"] === "hero" ? k["size-hero"] : k["size-lockup"];
      s.setProperty("--jds-size", fs);
      el.style.fontSize = fs;
      el.style.maxWidth = k.measure + "ch";
    },
    destroy() { el.remove(); place.remove(); },
  };
}
