// library/features/tracked-line-word-stagger/feature.js
//
// One tracked line of small caps assembles over the object, word by word, after the faces and the scene
// are ready. No library is imported: this is markup, one custom property set and a CSS transition per piece.
//
// Recipe (the YAML `how`): the sentence is split in the markup - one span per word or phrase, punctuation
// attached to its own word - the paragraph absolutely positioned across the page (inset-x 0), centred, at
// `line-top`, with pointer-events none and a z-index above the WebGL layer so it can never swallow a tap meant
// for the scene. Each span starts at opacity 0 and one offset below, and rides the page's easing on a per-piece
// delay of `reveal-stagger`.
import { reducedMotion } from "../../demo-kit/kit.js";

export const defaults = {
  words: "",                                // "one, two, three" - used when the page has no markup to split
  "description-line": "",                   // one sentence-case line of what the site is, under the tracked line
  "split-mode": "word",                     // | phrase | line | char
  size: 16,
  tracking: 0.1,
  case: "uppercase",                        // | none
  "colour-role": "#C8C8C8",
  "line-top": "50%",                        // where the line sits against the stage
  "overlap-hero": true,
  "reveal-duration": 700,
  "reveal-stagger": 80,
  "reveal-offset": 8,
  "reveal-trigger": "both",                 // | fonts-ready | scene-ready | timer
  "pointer-events": false,
  "keep-on-wrap": true,
  "word-scrim": false,                      // a soft ground behind each word, so the line holds against the object
  "word-scrim-colour": "rgba(12, 12, 12, 0.72)",
};

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const CL = "jevtc";
  root.classList.add(CL + "-root");

  let line = root.querySelector("." + CL + "-line");
  let desc = root.querySelector("." + CL + "-desc");
  if (!line) {                                          // nothing in the markup: the module builds from its knobs
    line = document.createElement("p");
    line.className = CL + "-line";
    root.appendChild(line);
  }
  if (k["description-line"] && !desc) {
    desc = document.createElement("p");
    desc.className = CL + "-desc";
    line.insertAdjacentElement("afterEnd", desc);
  }

  const pieces = (() => {
    if (k.words) {
      if (k["split-mode"] === "char") return [...k.words.replace(/\s+/g, "")];
      if (k["split-mode"] === "line") return [k.words];
      const byPhrase = k.words.split(/\|/).map((s) => s.trim()).filter(Boolean);
      if (k["split-mode"] === "phrase") return byPhrase;
      return k.words.split(/,\s*/).map((s) => s.trim()).filter(Boolean);
    }
    const mode = k["split-mode"];
    if (mode === "char") {
      const out = [];
      for (const w of [...line.querySelectorAll("span")]) out.push(...[...w.textContent]);
      return out;
    }
    return [...line.querySelectorAll("span")].filter((s) => !s.closest("." + CL + "-desc"));
  })();

  if (desc) desc.textContent = k["description-line"];
  if (pieces.length && k.words && ![...line.children].length) {
    for (const w of pieces) {
      const s = document.createElement("span");
      s.textContent = w;
      line.appendChild(s);
    }
  }
  const spans = k.words && ![...line.querySelectorAll("span")].length ? [] : [...line.querySelectorAll("span")];
  const units = (spans.length && k["split-mode"] !== "char") ? spans
    : (k["split-mode"] === "char" ? pieces : spans);

  root.style.setProperty("--jevtc-size", k.size + "px");
  root.style.setProperty("--jevtc-tracking", k.tracking + "em");
  root.style.setProperty("--jevtc-top", String(k["line-top"]));
  root.style.setProperty("--jevtc-colour", k["colour-role"]);
  root.style.setProperty("--jevtc-case", k.case === "uppercase" ? "uppercase" : "none");
  root.style.setProperty("--jevtc-rise", k["reveal-offset"] + "px");
  root.style.setProperty("--jevtc-dur", k["reveal-duration"] + "ms");
  root.style.setProperty("--jevtc-stagger", k["reveal-stagger"] + "ms");
  root.style.setProperty("--jevtc-pe", k["pointer-events"] ? "auto" : "none");
  if (k["keep-on-wrap"]) root.classList.add(CL + "-wrap");
  root.style.setProperty("--jevtc-scrim", k["word-scrim"] ? k["word-scrim-colour"] : "transparent");
  if (k["word-scrim"]) root.classList.add(CL + "-scrim");
  if (!k["overlap-hero"]) line.classList.add(CL + "-inflow");

  units.forEach((s, i) => {
    s.style.transitionDelay = (i * k["reveal-stagger"]) + "ms";
    s.classList.add(CL + "-piece");
  });

  let done = false;
  const show = () => {
    if (done) return;
    done = true;
    line.classList.add(CL + "-ready");
    if (desc) desc.classList.add(CL + "-ready");
  };

  const wantFonts = k["reveal-trigger"] === "fonts-ready" || k["reveal-trigger"] === "both";
  const wantScene = k["reveal-trigger"] === "scene-ready" || k["reveal-trigger"] === "both";
  if (k["reveal-trigger"] === "timer") setTimeout(show, Math.max(400, k["reveal-duration"]));
  const ready = { fonts: !wantFonts, scene: !wantScene };
  const check = () => { if (ready.fonts && ready.scene) show(); };
  if (wantFonts) (document.fonts?.ready || Promise.resolve()).then(() => { ready.fonts = true; check(); }).catch(() => { ready.fonts = true; check(); });
  if (wantScene) {
    if (window.__splashHeroReady) ready.scene = true;
    else {
      root.addEventListener("hero:ready", () => { ready.scene = true; check(); }, { once: true });
      document.addEventListener("stage:ready", () => { ready.scene = true; check(); }, { once: true });
      setTimeout(() => { ready.scene = true; check(); }, 4000);   // the stage never owes this feature its life
    }
  }
  check();
  if (reducedMotion) show();                  // the line is simply there; only the assembling goes away

  return {
    update(n) {
      const kk = { ...defaults, ...n };
      Object.assign(k, kk);
      const st = root.style;
      st.setProperty("--jevtc-size", k.size + "px"); st.setProperty("--jevtc-tracking", k.tracking + "em");
      st.setProperty("--jevtc-colour", k["colour-role"]); st.setProperty("--jevtc-rise", k["reveal-offset"] + "px");
      st.setProperty("--jevtc-dur", k["reveal-duration"] + "ms"); st.setProperty("--jevtc-stagger", k["reveal-stagger"] + "ms");
      st.setProperty("--jevtc-top", String(k["line-top"]));
      units.forEach((s, i) => { s.style.transitionDelay = (i * k["reveal-stagger"]) + "ms"; });
    },
    destroy() {
      units.forEach((s) => s.classList.remove(CL + "-piece"));
      line.classList.remove(CL + "-ready");
      line.remove();
      desc?.remove();
    },
  };
}
