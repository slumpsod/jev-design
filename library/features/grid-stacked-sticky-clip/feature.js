// library/features/grid-stacked-sticky-clip/feature.js
// A cut-out object and a column of huge type share one grid cell. The object is sticky, so it holds the middle of the
// window while the copy travels through it, and every line passes either in front of or behind it. The pin is plain CSS;
// the module lays the cell out, sorts the layers and gives the held object a little scroll-linked weight.
// Our own build of the hero composition read in library/sources/sites/wixtransparent.yaml (study only). No library.
//
// Markup inside the section: [data-gssc="clip"] (one or more), [data-gssc="copy"] lines in any wrapper, and an optional
// [data-gssc="cue"]. A copy line takes data-z="over" | "under" when z-order is mixed.
import { reducedMotion } from "../../demo-kit/kit.js";

export const defaults = {
  "cell-mode": "grid-stacked",           // | absolute-overlay (the object leaves the flow and the copy sets the height alone)
  "clip-width": 46,                      // percent of the cell
  "clip-aspect": "1 / 1",
  "clip-x": 50,                          // percent of the cell the object is centred on
  "clip-max-height": 82,                 // percent of the window, so it never outgrows the screen
  "sticky-at": 50,                       // where in the window the object's middle is held, percent
  "section-height": 0,                   // svh; 0 = the copy decides
  "z-order": "mixed",                    // | clip-on-top | copy-on-top
  "mixed-start": "under",                // the first unlabelled line's side; the rest alternate
  "cue-above": true,
  "release": "end",                      // | drift-out: the object scrolls away a little early, fading
  "turn-from": -8, "turn-to": 10,        // degrees across the section
  "scale-from": 1, "scale-to": 1,
  "drift-x": 0, "drift-y": 4,            // percent of the cell / window it wanders by
  "scrub-lag": 0.2,                      // seconds
  "shadow": 0.35, "shadow-colour": "#000000", // a soft cast under the object
  "mobile-breakpoint": 750, "mobile-clip-width": 112, "mobile-clip-x": 50,
  "headline-fit": "wrap",                // | bleed (lines never wrap) | shrink (each line is set to the cell's width)
  "debug-outline": false,
};

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs }, host = root?.nodeType === 1 ? root : document.body, cls = "grid-stacked-sticky-clip";
  const all = n => [...host.querySelectorAll(`[data-gssc="${n}"]`)], clips = all("clip"), copy = all("copy"), cue = all("cue");
  let pos = 0, goal = 0, raf = 0, last = 0, dead = false; const held = clips.map(c => { const s = document.createElement("div"); s.className = cls + "-hold"; c.before(s); s.append(c); return s; });
  function apply() {
    const phone = innerWidth <= k["mobile-breakpoint"], p = (n, v) => host.style.setProperty(n, v); host.classList.add(cls); host.dataset.cell = k["cell-mode"]; host.dataset.fit = k["headline-fit"]; host.toggleAttribute("data-outline", !!k["debug-outline"]);
    p("--gw", (phone ? k["mobile-clip-width"] : k["clip-width"]) + "%"); p("--gx", (phone ? k["mobile-clip-x"] : k["clip-x"]) + "%"); p("--ga", k["clip-aspect"]); p("--gh", k["clip-max-height"] + "svh"); p("--gy", k["sticky-at"]); p("--gs", k.shadow); p("--gc", k["shadow-colour"]); host.style.minHeight = k["section-height"] > 0 ? k["section-height"] + "svh" : "";
    let side = k["mixed-start"] === "over"; copy.forEach(el => { const over = k["z-order"] === "copy-on-top" || (k["z-order"] === "mixed" && (el.dataset.z ? el.dataset.z === "over" : side)); side = !side; el.classList.add(cls + "-copy"); el.style.zIndex = over ? 3 : 1; });
    cue.forEach(el => { el.classList.add(cls + "-copy"); el.style.zIndex = k["cue-above"] ? 4 : 0; });
    copy.forEach(el => { el.style.removeProperty("font-size"); if (k["headline-fit"] === "shrink" && el.dataset.fit !== "off") { const w = el.parentElement.clientWidth, s = parseFloat(getComputedStyle(el).fontSize); el.style.whiteSpace = "nowrap"; el.style.width = "max-content"; el.style.fontSize = s * w / Math.max(1, el.scrollWidth) + "px"; el.style.width = ""; } else el.style.whiteSpace = ""; });
    pos = -1; wake();
  }
  function frame(now) {
    raf = 0; if (dead) return; const dt = Math.min(.05, (now - last) / 1000 || .016); last = now; const r = host.getBoundingClientRect(), span = r.height - innerHeight; goal = Math.max(0, Math.min(1, span > 0 ? -r.top / span : .5));
    if (pos < 0 || reducedMotion || k["scrub-lag"] <= 0) pos = goal; else pos += (goal - pos) * (1 - Math.exp(-dt / k["scrub-lag"])); if (Math.abs(goal - pos) < .0005) pos = goal;
    const m = (a, b) => a + (b - a) * pos, still = reducedMotion; held.forEach((s, i) => { const c = clips[i], out = k.release === "drift-out" ? Math.max(0, (pos - .8) / .2) : 0; c.style.rotate = still ? "" : m(k["turn-from"], k["turn-to"]) + "deg"; c.style.scale = still ? "" : m(k["scale-from"], k["scale-to"]); c.style.translate = still ? "" : `${Math.sin((pos - .5) * Math.PI) * k["drift-x"]}% ${Math.sin(pos * Math.PI * 2) * k["drift-y"] - out * 40}svh`; c.style.opacity = 1 - out; });
    if (pos !== goal) wake();
  }
  function wake() { if (!raf && !dead) raf = requestAnimationFrame(frame); }
  const onResize = () => apply(); addEventListener("scroll", wake, { passive: true }); addEventListener("resize", onResize); document.fonts?.ready.then(() => { if (!dead) apply(); }); apply();
  return { get progress() { return pos; }, update(next = {}) { Object.assign(k, next); apply(); }, destroy() { dead = true; cancelAnimationFrame(raf); removeEventListener("scroll", wake); removeEventListener("resize", onResize); held.forEach((s, i) => { s.before(clips[i]); s.remove(); clips[i].style.cssText = ""; }); [...copy, ...cue].forEach(el => { el.style.zIndex = el.style.fontSize = el.style.whiteSpace = ""; el.classList.remove(cls + "-copy"); }); host.classList.remove(cls); host.style.minHeight = ""; } };
}
