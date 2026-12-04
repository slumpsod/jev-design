// library/features/roll-word-pair-hover/feature.js
// Hover changes the word, not its colour: each [data-roll] control holds its resting word and a second, authored
// word (data-roll="Book a call") side by side in a track one word wide and clipped; hovering (or focusing) the
// control, or the nearest [data-roll-host] around it, slides the pair by one copy. The track is as wide as the
// wider word so neighbours never move. Touch gets a short reveal on tap; an optional timer rolls it on its own.
// The resting word stays the accessible name. No library; code ours (studied: fr-nikastern).

export const defaults = {
  targets: "[data-roll]", "roll-time": 200, "roll-easing": "spring", // spring | ease-out | linear
  axis: "x", direction: "forward", "track-width-source": "measured-widest", // measured-widest | rest
  "label-size": 0, tracking: 0, "label-case": "as-authored", // as-authored | upper | lower
  "marker-glyph": "none", "marker-colour": "#EA2A1E", "colour-change": false, "hover-colour": "#EA2A1E",
  "focus-parity": true, "tap-reveal-ms": 400, "auto-roll": false, "auto-roll-seconds": 6, "pause-when-hidden": true,
};
const EASE = { spring: "cubic-bezier(.3,1.35,.5,1)", "ease-out": "cubic-bezier(.2,.7,.2,1)", linear: "linear" };

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs }, scope = root?.nodeType === 1 ? root : document, ac = new AbortController(), on = { signal: ac.signal };
  const css = document.createElement("style"); document.head.append(css);
  const items = [];
  for (const el of scope.querySelectorAll(k.targets)) {
    if (el.querySelector(":scope > .rw")) continue;
    const rest = el.textContent.trim(), hover = el.dataset.roll || rest;
    el.setAttribute("aria-label", el.getAttribute("aria-label") || rest);
    el.innerHTML = `<span class="rw" aria-hidden="true"><span class="rw-in"><span class="rw-a"></span><span class="rw-b"></span></span></span>`;
    el.querySelector(".rw-a").textContent = rest; el.querySelector(".rw-b").textContent = hover;
    const host = el.closest("[data-roll-host]") || el, it = { el, host, rest, hover, on: false, tapT: 0 };
    const set = (v) => { it.on = v; el.classList.toggle("is-rolled", v); };
    host.addEventListener("pointerenter", (e) => { if (e.pointerType !== "touch") set(true); }, on);
    host.addEventListener("pointerleave", (e) => { if (e.pointerType !== "touch") set(false); }, on);
    host.addEventListener("pointerdown", (e) => { if (e.pointerType === "touch" && k["tap-reveal-ms"]) { set(true); clearTimeout(it.tapT); it.tapT = setTimeout(() => set(false), k["tap-reveal-ms"]); } }, on);
    host.addEventListener("focusin", () => k["focus-parity"] && set(true), on); host.addEventListener("focusout", () => k["focus-parity"] && set(false), on);
    it.set = set; items.push(it);
  }
  function measure() {
    for (const { el } of items) {
      const a = el.querySelector(".rw-a"), b = el.querySelector(".rw-b"); a.style.minWidth = b.style.minWidth = el.querySelector(".rw").style.width = "";
      const w = k["track-width-source"] === "rest" ? a.offsetWidth : Math.max(a.offsetWidth, b.offsetWidth);
      a.style.minWidth = b.style.minWidth = Math.ceil(w) + "px"; el.querySelector(".rw").style.width = Math.ceil(w) + "px";
    }
  }
  function style() {
    const y = k.axis === "y", rev = k.direction === "reverse", sh = y ? "translateY(-50%)" : "translateX(-50%)";
    css.textContent = `.rw{display:inline-block;overflow:clip;vertical-align:bottom;${y ? "height:1lh;" : ""}${k["label-size"] ? `font-size:${k["label-size"]}px;` : ""}letter-spacing:${k.tracking}em;${k["label-case"] === "as-authored" ? "" : `text-transform:${k["label-case"] === "upper" ? "uppercase" : "lowercase"};`}}
.rw-in{display:flex;width:max-content;flex-direction:${y ? "column" : "row"}${rev ? "-reverse" : ""};white-space:nowrap;transform:${rev ? sh : "none"};transition:transform ${k["roll-time"]}ms ${EASE[k["roll-easing"]] || EASE.spring}${k["colour-change"] ? `,color ${k["roll-time"]}ms` : ""}}
.rw-a,.rw-b{display:block;${y ? "" : "text-align:left;"}}
.is-rolled .rw-in{transform:${rev ? "none" : sh}${k["colour-change"] ? `;color:${k["hover-colour"]}` : ""}}
${k["marker-glyph"] === "none" ? "" : `${k.targets}::before{content:"";display:inline-block;width:.5em;height:.5em;margin-right:.6em;vertical-align:.1em;background:${k["marker-colour"]};border-radius:${k["marker-glyph"] === "dot" ? "50%" : "0"}}`}
@media (prefers-reduced-motion:reduce){.rw-in{transition:none}}`;
    measure();
  }
  style(); document.fonts?.ready.then(measure);
  let aT = 0, ai = 0;
  function auto() {
    clearInterval(aT); if (!k["auto-roll"] || !items.length) return;
    aT = setInterval(() => { if (k["pause-when-hidden"] && document.hidden) return; const it = items[ai++ % items.length]; it.set(true); setTimeout(() => it.set(false), Math.min(2400, k["auto-roll-seconds"] * 500)); }, k["auto-roll-seconds"] * 1000);
  }
  auto();
  return {
    ok: true, items, roll(i, v = true) { items[i]?.set(v); },
    update(n) { Object.assign(k, n); style(); auto(); },
    destroy() { ac.abort(); clearInterval(aT); css.remove(); items.forEach(({ el, rest }) => (el.textContent = rest)); },
  };
}
