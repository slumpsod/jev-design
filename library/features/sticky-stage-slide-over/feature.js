// library/features/sticky-stage-slide-over/feature.js
//
// One still stage, and everything else slides over the top of it. The stage is sticky for the whole document, the
// bands ride above it in z, and each band may itself hold still while the next one covers it, like cards being dealt.
// What gets covered can be dimmed, sunk, blurred or pushed away in step with how much of it is gone.
// Layout is two CSS rules; the module only measures coverage. The composition is described in
// library/sources/sites/heatbureau.yaml (study only).
//
// markup: [data-stage], then any number of [data-band]. Every band gets --cover (0..1, how much the next hides) and
// --enter (0..1, how far it has come up); the stage gets --cover. Event "slide:band" when the top band changes.
import { reducedMotion } from "../../demo-kit/kit.js";

export const defaults = {
  "stage-hold": 0,              // windows of empty scroll before the first band arrives
  "stack": true,                // a band sticks until the next has covered it; false = bands pass as one sheet
  "band-hold": 0,               // windows a covered-over band rests before the next starts
  "band-height": 1,             // windows
  "stage-exit": "stay-painted", // stay-painted | dim | sink | lift | blur
  "band-exit": "sink",          // the same choices for a band being covered
  "exit-amount": 0.5,           // how strongly
  "enter": "slide",             // slide | tilt | inset (arrives narrower and opens to full width)
  "enter-amount": 0.5,
  "radius": 0,                  // px, rounded upper corners while a band is on its way in
  "shadow": 0.35,               // cast upward by the arriving band
  "z-stage": 1, "z-bands": 2,
  "offset-top": 0,              // px the pile is held down from the top of the window (a bar's height)
  "peek": 0,                    // px of every covered band left showing at the top
  "anchor-padding": true,
};

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs }, host = root && root.nodeType === 1 ? root : document.body, stage = host.querySelector("[data-stage]") || host.querySelector(".stage"), bands = [...host.querySelectorAll("[data-band]")];
  let raf = 0, top = -2, seen = true; host.classList.add("slide-host"); stage?.classList.add("slide-stage");
  // a wrapper that holds one band is dissolved (display: contents) so the band sticks against the whole page; a
  // zero-height marker in the flow says where each band would be if it did not stick
  const marks = bands.map((b, i) => { b.classList.add("slide-band"); b.style.setProperty("--n", i); const w = b.parentElement, lone = w !== host && w.querySelectorAll("[data-band]").length === 1; if (lone) w.classList.add("slide-run"); const m = document.createElement("i"); m.className = "slide-mark"; m.setAttribute("aria-hidden", "true"); b.before(m); return m; });
  function vars() {
    const s = (n, v) => host.style.setProperty(n, v); s("--slide-hold", k["stage-hold"]); s("--slide-rest", k["band-hold"]); s("--slide-h", k["band-height"]); s("--slide-top", k["offset-top"] + "px"); s("--slide-peek", k.peek + "px"); s("--slide-radius", k.radius + "px"); s("--slide-shadow", k.shadow); s("--slide-zs", k["z-stage"]); s("--slide-zb", k["z-bands"]);
    host.toggleAttribute("data-slide-stack", !!k.stack); host.dataset.slideEnter = k.enter; if (k["anchor-padding"]) document.documentElement.style.scrollPaddingTop = k["offset-top"] + "px"; kick();
  }
  const clamp = v => Math.min(1, Math.max(0, v));
  function exit(el, mode, c) { const st = el.style, a = reducedMotion ? 0 : k["exit-amount"] * c; st.setProperty("--cover", c.toFixed(4)); st.scale = mode === "sink" && a ? (1 - a * .22).toFixed(4) : ""; st.translate = mode === "lift" && a ? `0 ${(-a * 45).toFixed(2)}%` : ""; st.filter = (mode === "dim" || mode === "sink") && a ? `brightness(${(1 - a * (mode === "dim" ? 1 : .6)).toFixed(3)})` : mode === "blur" && a ? `blur(${(a * 30).toFixed(1)}px)` : ""; }
  function draw() {
    raf = 0; const vh = innerHeight, at = marks.map(r => r.getBoundingClientRect().top); let t = -1;
    at.forEach((y, i) => { const b = bands[i], e = clamp((vh - y) / Math.max(1, vh - k["offset-top"])); b.style.setProperty("--enter", e.toFixed(4)); if (e > .5) t = i; const q = reducedMotion ? 0 : (1 - e) * k["enter-amount"]; b.style.rotate = k.enter === "tilt" && q ? (q * 9).toFixed(2) + "deg" : ""; b.style.clipPath = k.enter === "inset" && q ? `inset(0 ${(q * 34).toFixed(2)}% 0 ${(q * 34).toFixed(2)}% round ${k.radius}px)` : "";
      const c = i < bands.length - 1 ? clamp((vh - at[i + 1]) / vh) : 0; if (k.stack) exit(b, k["band-exit"], c); else exit(b, "stay-painted", c); b.toggleAttribute("data-covered", c > .995); });
    if (stage && at.length) { const c = clamp((vh - at[0]) / vh); exit(stage, k["stage-exit"], c); stage.style.visibility = c >= 1 && bands.length && !k.peek && k["stage-exit"] !== "stay-painted" ? "hidden" : ""; }
    if (t !== top) { top = t; host.dispatchEvent(new CustomEvent("slide:band", { bubbles: true, detail: { index: t, name: bands[t]?.dataset.bandName || "" } })); }
  }
  const kick = () => { if (!raf) raf = requestAnimationFrame(draw); }; addEventListener("scroll", kick, { passive: true }); addEventListener("resize", kick); vars();
  return { get bands() { return bands.length; }, get index() { return top; }, goTo(i) { const r = marks[i]; scrollTo({ top: i < 0 || !r ? 0 : r.getBoundingClientRect().top + scrollY - k["offset-top"], behavior: reducedMotion ? "auto" : "smooth" }); }, update(n) { Object.assign(k, n); vars(); }, destroy() { cancelAnimationFrame(raf); removeEventListener("scroll", kick); removeEventListener("resize", kick); host.classList.remove("slide-host"); host.removeAttribute("data-slide-stack"); [stage, ...bands].filter(Boolean).forEach(el => { ["scale", "translate", "filter", "rotate", "clip-path", "visibility", "--cover", "--enter"].forEach(q => el.style.removeProperty(q)); el.classList.remove("slide-stage", "slide-band"); }); marks.forEach(m => { m.parentElement?.classList.remove("slide-run"); m.remove(); }); } };
}
