// library/features/split-wordmark-canvas-weave/feature.js
// One word set twice: the lower copy is ink everywhere except transparent "ghost" spans where a
// weaving letter will sit, the upper copy carries ink only in the weaving letters and floats above
// the cursor canvas, so silk passes behind some letters and in front of others. Our own build of the
// technique in library/sources/sites/found.yaml (study only). No libraries: DOM, spans and CSS.

export const defaults = {
  "word": "",                       // the string both layers set (a page may also point at its own)
  "weave-letters": [2],             // glyph indices inked in the upper layer
  "weave-mode": "one-letter",       // one-letter (the indices above) | alternating | first-and-last | whole-word
  "font-size": 350, "line-height": 240,   // design units; multiply by the page's --u
  "tracking": -0.1, "indent": -0.1, "weight": 400,
  "nowrap": true,
  "fit-width": 0,                   // 0 = off; else the word shrinks to at most this share of the window width
  "ghost-colour": "transparent", "upper-layer-colour": "#ffffff",
  "pointer-events": false, "aria-hidden-upper": true,
  "layer-order": "weave",           // weave | under-canvas-only (the canvas covers the word) | over-canvas-only
  "swap-seconds": 0,                // a different set of letters comes forward every so often, 0 = fixed
  "swap-fade": 0.5,
  "font-family": "",                // optional: inherit the page's display face when empty
  "anchor-word": true,              // mark the lower layer as grabbable for the cursor effects
  "anchor-attribute": "data-web-anchor",
};

const ORDINAL = { first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7,
                  eighth: 8, ninth: 9, tenth: 10 };

function parseLetters(v) {                        // [2] | "2, 4" | "the 3rd letter" | "third"
  if (Array.isArray(v)) return v.map(Number).filter(n => n >= 0);
  const s = String(v || "").toLowerCase();
  const nums = (s.match(/\d+/g) || []).map(Number).filter(n => n > 0).map(n => n - 1);
  const words = Object.keys(ORDINAL).filter(w => s.includes(w)).map(w => ORDINAL[w] - 1);
  const out = [...new Set([...nums, ...words])];
  return out.length ? out : [2];
}

function spanWrap(chars, inkSet, cls) {
  let out = "";
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    const on = inkSet.has(i);
    out += `<span class="${cls}${on ? " wcv-off" : ""}">${ch === " " ? "&nbsp;" : ch}</span>`;
  }
  return out;
}

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const stage = (root.matches && root.matches(".viewport-scale-frame-stage")) ? root
    : (root.querySelector(".viewport-scale-frame-stage") || root);

  let frame = stage.querySelector("[data-wcv-frame]");
  const made = [];
  if (!frame) {                                    // the module only builds its own copies when asked to
    frame = document.createElement("div");
    frame.className = "wcv-frame";
    frame.setAttribute("data-wcv-frame", "");
    frame.setAttribute("role", "text");
    stage.appendChild(frame); made.push(frame);
  }
  const over = document.createElement("div");
  over.className = "wcv-over-wrap";
  over.setAttribute("aria-hidden", "true");
  stage.appendChild(over); made.push(over);

  const state = { letters: [], unit: 1 };

  function apply() {
    const word = k["word"] || frame.textContent || "";
    const chars = [...word];
    let front;
    switch (k["weave-mode"]) {
      case "whole-word":        front = new Set(chars.keys()); break;
      case "first-and-last":    front = new Set([0, chars.length - 1]); break;
      case "alternating":       front = new Set(chars.map((_, i) => i).filter(i => i % 2 === 1)); break;
      default:                  front = new Set(parseLetters(k["weave-letters"]).filter(i => i < chars.length));
    }
    if (k["layer-order"] === "under-canvas-only") front = new Set(); else if (k["layer-order"] === "over-canvas-only") front = new Set(chars.keys());
    state.letters = [...front];
    frame.innerHTML = spanWrap(chars, front, "wcv-ghost");     // ghost = the hole in the lower layer
    over.innerHTML = `<span class="wcv-word">${spanWrap(chars, front, "wcv-keep")}</span>`;
    frame.setAttribute("aria-label", word); over.style.setProperty("--wcv-fade", k["swap-fade"] + "s"); frame.style.setProperty("--wcv-fade", k["swap-fade"] + "s"); beat();
    if (k["anchor-word"]) frame.setAttribute(k["anchor-attribute"], "");
    const r = frame.style, o = over.style;        // both layers must read the same metrics
    r.setProperty("--wcv-size", k["font-size"]);
    r.setProperty("--wcv-lh", k["line-height"]);
    r.setProperty("--wcv-track", k["tracking"] + "em");
    r.setProperty("--wcv-indent", k["indent"] + "em");
    r.setProperty("--wcv-weight", k["weight"]);
    r.setProperty("--wcv-ghost", k["ghost-colour"]);
    r.setProperty("--wcv-ink", k["upper-layer-colour"]);
    r.setProperty("--wcv-family", k["font-family"] || "inherit");
    r.setProperty("--wcv-nw", k["nowrap"] ? "nowrap" : "normal");
    ["--wcv-size", "--wcv-lh", "--wcv-track", "--wcv-indent", "--wcv-weight", "--wcv-family",
     "--wcv-nw", "--wcv-ink", "--wcv-ghost"].forEach(v => o.setProperty(v, r.getPropertyValue(v)));
    position();
  }

  let timer = 0;
  function beat() {                                // the front letters change hands: both layers cross at once, so the word never blinks
    clearInterval(timer); if (!(k["swap-seconds"] > 0) || k["layer-order"] !== "weave" || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    timer = setInterval(() => { const a = [...frame.children], b = [...over.querySelectorAll("span > span")]; a.forEach((el, i) => { const on = !el.classList.contains("wcv-off"); el.classList.toggle("wcv-off", on); b[i]?.classList.toggle("wcv-off", on); }); state.letters = a.flatMap((el, i) => el.classList.contains("wcv-off") ? [i] : []); }, k["swap-seconds"] * 1000);
  }
  let fit = 1;
  function fitWord() {                             // a narrow window: shrink both layers together until the word fits
    const share = +k["fit-width"] || 0;
    let f = 1;
    if (share > 0) {
      const rg = document.createRange(); rg.selectNodeContents(frame);
      const w = rg.getBoundingClientRect().width / fit;          // the word's natural width
      if (w > 0) f = Math.min(1, share * innerWidth / w);
    }
    if (Math.abs(f - fit) > 0.002) {
      fit = f;
      frame.style.setProperty("--wcv-fit", f.toFixed(4)); over.style.setProperty("--wcv-fit", f.toFixed(4));
    }
  }

  function position() {                            // the upper copy must land on the lower one exactly
    fitWord();
    const a = frame.getBoundingClientRect(), s = stage.getBoundingClientRect();
    over.style.left = (a.left - s.left) + "px";
    over.style.top = (a.top - s.top) + "px";
    over.style.width = a.width + "px";
  }

  apply();
  if (document.fonts) document.fonts.ready.then(() => position());
  const bound = [];
  const ro = new ResizeObserver(() => position());
  ro.observe(frame);
  bound.push(() => ro.disconnect());
  const onr = () => { position(); };
  addEventListener("resize", onr, true);
  bound.push(() => removeEventListener("resize", onr, true));

  return {
    update(next) { Object.assign(k, next); apply(); },
    destroy() { clearInterval(timer); made.forEach(el => el.remove()); bound.forEach(f => f()); },
    state, values: k,
  };
}
