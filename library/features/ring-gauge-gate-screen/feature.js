// library/features/ring-gauge-gate-screen/feature.js
//
// The gate in front of a heavy stage: two imperative words, a hairline ring carrying one short word, four
// bracket marks framing that ring, and the loading percentage the asset pipeline actually reported. The ring is
// the release: press it and the gate wipes away from two opposite edges while the stage fades up. Nothing here
// needs WebGL - the ring, the readout, the wipe and the consent note are DOM, so the gate still reads when the
// machine cannot draw a scene. Ours after the study in library/sources/sites/noomo.yaml; none of that site's
// copy, code or type is used. GSAP from the kit's CDN.
import { CDN, reducedMotion, coarsePointer } from "../../demo-kit/kit.js";

export const defaults = {
  "word-one": "Open", "word-two": "the door", "arrow": true,     // two imperative words, 2 to 4 words total
  "word-size": 96, "word-colour": "#000000",                   // px at desktop; CSS clamps on phones
  "ring-size": 138, "ring-stroke": 1, "ring-colour": "rgba(0, 0, 0, 0.2)", "ring-fill": "#ffffff",
  "ring-label": "start", "ring-label-size": 13,
  "bracket-glyph": "[ ]", "bracket-inset": 18,
  "readout": true, "readout-stops": [12, 25, 100], "readout-source": "asset-pipeline",
  "readout-label": "loading",
  "preview-shape": "sphere", "preview-from": 0.6, "preview-to": 1, "preview-easing": "power2.inOut",
  "wipe": "opposite-edges", "wipe-time": 0.9, "stage-fade-time": 0.6, "hold-at-100": 0.35,
  "release-on": "ring-click", "consent-note": ["we use sound effects", "press the switch to hear them"],
  "consent-pill": false, "skip-button": true, "min-target": 44,
  "stage-selector": ".stage", "ground": null, "hold-at-100": 0.35,
};
// bracket-glyph: "brackets" | "corners" | "ticks" | "none", or the literal two glyphs "[ ]"; -> [top-left, top-right, bottom-left, bottom-right]
const GLYPHS = { brackets: ["[", "]", "[", "]"], corners: ["⌜", "⌝", "⌞", "⌟"], ticks: ["╵", "╵", "╷", "╷"], none: ["", "", "", ""] };
const glyphs = (g) => { if (GLYPHS[g]) return GLYPHS[g]; const [a = "[", b = "]"] = String(g || "[ ]").split(" "); return [a, b, a, b]; };
const arrowKind = (a) => (a === true ? "svg-arrow" : a === false || a === "none" || a == null ? "none" : a);
const noteLines = (n) => (Array.isArray(n) ? n : String(n || "").split("|")
.map((x) => x.trim()).filter(Boolean));
const ESC = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const G = await import(CDN.gsap), gsap = G.gsap || G.default || G;
  const host = root && root.nodeType === 1 ? root : document.body;
  const gate = document.createElement("div");
  gate.className = "ring-gauge-gate-screen";
  gate.setAttribute("role", "group");
  gate.setAttribute("aria-label", "Opening screen: press the ring to enter");
  const stops = [].concat(k["readout-stops"] || []);

  gate.innerHTML = `
    <div class="rg-line">
      <span class="rg-word">${ESC(k["word-one"])}</span>
      <span class="rg-ringbox">
        <button class="rg-ring" type="button" aria-label="${ESC(k["ring-label"])}">
          <i class="rg-preview" aria-hidden="true"></i>
          <span class="rg-ring-label">${ESC(k["ring-label"])}</span>
        </button>
        <span class="rg-bracket rg-tl" aria-hidden="true"></span>
        <span class="rg-bracket rg-tr" aria-hidden="true"></span>
        <span class="rg-bracket rg-bl" aria-hidden="true"></span>
        <span class="rg-bracket rg-br" aria-hidden="true"></span>
      </span>
      <span class="rg-word">${ESC(k["word-two"])}</span>
      <span class="rg-arrow" aria-hidden="true"></span>
    </div>
    <p class="rg-readout"><span class="rg-readout-label">${ESC(k["readout-label"])}</span> <span class="rg-pct">0%</span></p>
    <p class="rg-consent"></p>
    <span class="rg-pill" aria-hidden="true"><i></i><b>ON</b></span>
    <button class="rg-skip" type="button" aria-label="Skip the opening screen">skip</button>`;
  host.appendChild(gate);
  const q = (s) => gate.querySelector(s);
  const ring = q(".rg-ring"), pct = q(".rg-pct"), readout = q(".rg-readout");
  const preview = q(".rg-preview"), stage = document.querySelector(k["stage-selector"]);
  const apply = () => {
    const d = gate.style, c = (n, v) => d.setProperty(n, v);
    c("--rg-word-size", k["word-size"] + "px"); c("--rg-word-colour", k["word-colour"]);
    c("--rg-ring-size", Math.max(k["min-target"], k["ring-size"]) + "px");
    c("--rg-ring-stroke", k["ring-stroke"] + "px"); c("--rg-ring-colour", k["ring-colour"]);
    c("--rg-ring-fill", k["ring-fill"]); c("--rg-label-size", k["ring-label-size"] + "px");
    c("--rg-bracket-inset", k["bracket-inset"] + "px");
    c("--rg-preview", k["preview-shape"] === "none" ? "none" : k["preview-shape"]);
    if (k["ground"]) c("--rg-ground", k["ground"]);
    c("--rg-target", k["min-target"] + "px");
    preview.style.display = k["preview-shape"] === "none" ? "none" : "block";
    gate.dataset.preview = k["preview-shape"];
    const [w1, w2] = gate.querySelectorAll(".rg-word"); w1.textContent = k["word-one"]; w2.textContent = k["word-two"];
    ring.setAttribute("aria-label", k["ring-label"]); q(".rg-ring-label").textContent = k["ring-label"];
    const g = glyphs(k["bracket-glyph"]); ["tl", "tr", "bl", "br"].forEach((c, i) => { q(".rg-" + c).textContent = g[i]; });
    const ak = arrowKind(k["arrow"]), ar = q(".rg-arrow");
    ar.style.display = ak === "none" ? "none" : ""; ar.classList.toggle("rg-text-arrow", ak === "text-arrow"); ar.textContent = ak === "text-arrow" ? "→" : "";
    q(".rg-consent").innerHTML = noteLines(k["consent-note"]).map((l) => `<span>${ESC(l)}</span>`).join(" ");
    const pill = q(".rg-pill"); if (pill) pill.style.display = k["consent-pill"] ? "" : "none";
    const sk = q(".rg-skip"); if (sk) sk.style.display = k["skip-button"] ? "" : "none";
    q(".rg-readout").style.display = k["readout"] ? "" : "none";
  };
  apply();

  // -- the preview: the ring's own disc grows into place while the stage decodes, on one curve ------------
  gsap.fromTo(preview, { scale: k["preview-from"], opacity: 0 },
    { scale: k["preview-to"], opacity: 1, duration: 1.1, ease: k["preview-easing"], delay: 0.15 });
  const bar = { p: 0 };
  const showPct = () => {
    const v = Math.round(bar.p * 100);
    pct.textContent = v + "%";
    readout.style.setProperty("--rg-fill", (bar.p * 100).toFixed(1) + "%");
  };
  showPct();
  // stops the page reports from its real pipeline, in the order they land
  function report(p, label) {
    if (!k["readout"]) return;
    gsap.to(bar, { p: Math.max(0, Math.min(1, p)), duration: 0.4, ease: "power2.out", onUpdate: showPct,
      onComplete: () => { if (p >= 0.999 && k["release-on"] === "auto-when-loaded")
        setTimeout(() => release("loaded"), Math.max(0, k["hold-at-100"]) * 1000); } });
    if (label) q(".rg-readout-label").textContent = label;
  }
  if (k["readout-source"] === "timer") {                       // a page with nothing to report still tells the truth
    gsap.to(bar, { p: 1, duration: 2.2, ease: "power1.inOut", onUpdate: showPct, delay: 0.3 });
  } else stops.forEach((s, i) => setTimeout(() => report(s / 100, k["readout-label"]), 180 + i * 260));

  // -- release: the gate leaves with two cuts, the stage arrives with a fade -----------------------------
  let open = false;
  const after = [];
  function release(why = "ring") {
    if (open) return; open = true;
    gate.setAttribute("aria-hidden", "true");
    gate.classList.add("rg-open");
    gsap.to(gate, { autoAlpha: 0, duration: k["wipe-time"], ease: "power2.inOut",
      onStart: () => {
        if (k["wipe"] === "opposite-edges") { const [a, b] = gate.querySelectorAll(".rg-word"); // the two words leave towards their own edges while the sheet thins out
          gsap.fromTo(a, { clipPath: "inset(0 0 0 0%)" }, { clipPath: "inset(0 0 0 100%)", duration: k["wipe-time"] * .8, ease: "power3.inOut" }); gsap.fromTo(b, { clipPath: "inset(0 0% 0 0)" }, { clipPath: "inset(0 100% 0 0)", duration: k["wipe-time"] * .8, ease: "power3.inOut" }); gsap.to([ring, ...gate.querySelectorAll(".rg-bracket")], { scale: .4, opacity: 0, duration: k["wipe-time"] * .7, ease: "power2.in" }); }
        else if (k["wipe"] === "top-down") gsap.fromTo(gate, { clipPath: "inset(0% 0 0 0)" },
          { clipPath: "inset(100% 0 0 0)", duration: k["wipe-time"], ease: "power2.inOut" });
        else if (k["wipe"] === "left-right") gsap.fromTo(gate, { clipPath: "inset(0 0 0 0%)" },
          { clipPath: "inset(0 0 0 100%)", duration: k["wipe-time"], ease: "power2.inOut" });
      },
      onComplete: () => { gate.style.pointerEvents = "none"; after.forEach((f) => { try { f(why); } catch {} }); } });
    if (stage) gsap.fromTo(stage, { autoAlpha: 0 }, { autoAlpha: 1, duration: k["stage-fade-time"], ease: "power2.out", delay: k["wipe-time"] * 0.35 });
  }
  ring.addEventListener("click", (e) => { e.preventDefault(); release("ring"); });
  ring.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); release("key"); } });
  if (k["release-on"] === "any-click") addEventListener("pointerdown", () => release("any"), { once: true });
  q(".rg-skip")?.addEventListener("click", () => release("skip"));
  if (k["release-on"] === "auto-when-loaded") setTimeout(() => release("auto"), 2600);   // unless the pipeline reports first
  addEventListener("keydown", (e) => { if (e.key === "Escape") release("escape"); }, false);
  if (reducedMotion) { gate.style.clipPath = "none"; gsap.to(gate, { autoAlpha: 0, duration: 0.01, delay: 0.4, onComplete: () => release("reduced") }); }
  if (coarsePointer) ring.style.minWidth = ring.style.minHeight = k["min-target"] + "px";

  const api = {
    ok: true, el: gate, open: false,
    report, release,
    fill(p) { bar.p = clamp01(p); showPct(); },
    onRelease(f) { after.push(f); return () => after.splice(after.indexOf(f), 1); },
    setProgress: report,
    update(next) { Object.assign(k, next); apply(); if (k["release-on"] === "auto-when-loaded" && !open) setTimeout(() => release("auto"), 900); return api; },
    destroy() { gate.remove(); },
  };
  Object.defineProperty(api, "open", { get: () => open });
  return api;
}
const clamp01 = (t) => Math.max(0, Math.min(1, t));
