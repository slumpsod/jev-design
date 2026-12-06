// Veil intro: the film opens on a solid panel with one letterspaced line in the middle; the line goes, and the panel
// collapses (to a thin line that shrinks away, upwards, or into a circle) to uncover the film under it. From the
// website library's intro-veil-collapse and ring-gauge-gate-screen. Build it FIRST (it covers everything).
//   const v = await build(film, { text: "Halden — season four" });   // start the first scene at v.open
import { css, readTime } from "../../core/motion.js";

export const defaults = {
  text: "Halden · Season four",
  colour: "var(--ink)",         // the panel
  ink: "var(--bg)",             // the line's colour
  collapse: "line",             // line: squeezes to a hairline then shrinks to nothing | up: lifts off the top | circle: closes to a dot
  counter: false,               // a 0-100 counter under the line while it holds (a loader feel)
  hold: "auto",                 // s the line holds ("auto" = time to read it)
  at: 0,
};

css("veil-intro", `
.vi{position:absolute;inset:0;z-index:60;pointer-events:none}
.vi-panel{position:absolute;inset:0;background:var(--vi-c)}
.vi-text{position:absolute;inset:0;display:flex;flex-direction:column;gap:calc(26*var(--u));align-items:center;justify-content:center;color:var(--vi-i);
  font:500 calc(40*var(--u))/1 var(--font-body);letter-spacing:.32em;text-transform:uppercase;text-align:center;padding:0 calc(var(--safe-x)*2)}
.vi-count{font:500 calc(34*var(--u))/1 ui-monospace,Consolas,monospace;letter-spacing:.1em;opacity:.6}`);

export async function build(film, knobs = {}, { at, parent = film.stage } = {}) {
  const k = { ...defaults, ...knobs, ...(at != null ? { at } : {}) }, tl = film.tl;
  const box = film.add(`<div class="vi" style="--vi-c:${k.colour};--vi-i:${k.ink}"><div class="vi-panel"></div>
    <div class="vi-text"><div class="vi-line"></div>${k.counter ? `<div class="vi-count" data-check-ignore="timing">0</div>` : ""}</div></div>`, parent);
  const panel = box.firstElementChild, line = box.querySelector(".vi-line"), count = box.querySelector(".vi-count");
  line.textContent = k.text;
  const t0 = k.at;
  const letters = film.split(line, "chars");
  tl.to(letters, { opacity: [0, 1], blur: [6, 0] }, { at: t0 + 0.2, dur: 0.5, stagger: 0.025, order: "center", ease: "outCubic" });
  const shown = t0 + 0.2 + 0.025 * letters.length / 2 + 0.5;
  const out = shown + (k.hold === "auto" ? readTime(k.text.split(/\s+/).length) : k.hold);
  if (count) tl.to(count, { count: [0, 100], opacity: [0, 0.6] }, { at: t0 + 0.2, dur: out - t0 - 0.2, ease: "inOutQuad", format: { suffix: "" } });
  const textEl = box.querySelector(".vi-text");
  tl.to(textEl, { opacity: 0 }, { at: out, dur: 0.3, ease: "inCubic" });
  let open;
  if (k.collapse === "up") {
    tl.to(panel, { inset: [[0, 0, 0, 0], [0, 0, 100, 0]] }, { at: out + 0.2, dur: 0.8, ease: "inOutQuart" });
    open = out + 0.45;
  } else if (k.collapse === "circle") {          // a round hole opens in the middle and grows past the corners
    panel.style.webkitMaskImage = panel.style.maskImage =
      "radial-gradient(circle at 50% 50%, transparent calc(var(--vi-r) * 1%), #000 calc(var(--vi-r) * 1% + 1px))";
    tl.to(panel, { "--vi-r": [0, 101] }, { at: out + 0.15, dur: 1, ease: "inOutCubic" });
    open = out + 0.45;
  } else {
    tl.to(panel, { inset: [[0, 0, 0, 0], [49.8, 0, 49.8, 0]] }, { at: out + 0.15, dur: 0.6, ease: "inOutQuart" });
    tl.to(panel, { inset: [49.8, 50, 49.8, 50] }, { at: out + 0.8, dur: 0.5, ease: "inOutQuart" });
    open = out + 0.45;
  }
  return { open, end: open + 0.9, shown, el: box };
}
