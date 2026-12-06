// Steps timeline: a row of numbered steps on a line that draws itself from one to the next; each step's dot pops
// and its words arrive in turn, held long enough to read. For a process, a how-it-works, a history.
//   await build(film, { title: "How it works", steps: ["Pick the parts", "Write the film", "Render"] }, { at: 1 });
import { css, readTime } from "../../core/motion.js";

export const defaults = {
  title: "How it works",        // "" for none
  steps: ["Pick the pieces", "Write the shot list", "Check every frame", "Render"],
  details: [],                  // optional second line per step (same order; "" to skip one)
  numbers: true,                // numbers in the dots
  place: "center",
  hold: "auto",
};

css("steps-timeline", `
.st{display:flex;flex-direction:column;gap:calc(70*var(--u));width:min(100%,calc(1600*var(--u)));align-items:inherit}
.st-title{font:600 calc(84*var(--u))/1.05 var(--font-display);letter-spacing:-.02em;margin:0}
.st-row{position:relative;display:grid;grid-template-columns:repeat(var(--st-n),1fr);width:100%}
.st-line{position:absolute;left:calc(100%/var(--st-n)/2);right:calc(100%/var(--st-n)/2);top:calc(36*var(--u));height:calc(4*var(--u));background:var(--line)}
.st-fill{position:absolute;inset:0;background:var(--accent);transform-origin:0 50%}
.st-step{display:flex;flex-direction:column;align-items:center;gap:calc(26*var(--u));text-align:center;padding:0 calc(14*var(--u))}
.st-dot{position:relative;width:calc(76*var(--u));height:calc(76*var(--u));border-radius:50%;background:var(--accent);color:var(--on-accent);
  display:grid;place-items:center;font:600 calc(34*var(--u))/1 var(--font-display)}
.st-name{font:600 calc(44*var(--u))/1.15 var(--font-body)}
.st-detail{font:500 calc(34*var(--u))/1.25 var(--font-body);color:var(--muted);margin-top:calc(-12*var(--u))}`);

export async function build(film, knobs = {}, { at = film.tl.end, parent } = {}) {
  const k = { ...defaults, ...knobs }, tl = film.tl, u = film.h / 1080, n = k.steps.length;
  const layer = film.layer(k.place, { parent });
  film.show(layer, at);                 // nothing of it shows before it starts
  const box = film.add(`<div class="st">${k.title ? `<h2 class="st-title"></h2>` : ""}<div class="st-row" style="--st-n:${n}">
    <div class="st-line"><div class="st-fill"></div></div>
    ${k.steps.map((_, i) => `<div class="st-step"><div class="st-dot">${k.numbers ? i + 1 : ""}</div><div class="st-name"></div>
      ${k.details[i] ? `<div class="st-detail"></div>` : ""}</div>`).join("")}</div></div>`, layer);
  if (k.title) box.querySelector(".st-title").textContent = k.title;
  const steps = [...box.querySelectorAll(".st-step")];
  steps.forEach((s, i) => { s.querySelector(".st-name").textContent = k.steps[i]; const d = s.querySelector(".st-detail"); if (d) d.textContent = k.details[i]; });
  let t = at;
  if (k.title) { tl.to(box.querySelector(".st-title"), { opacity: [0, 1], y: [40 * u, 0] }, { at: t, dur: 0.6 }); t += readTime(k.title.split(/\s+/).length) * 0.6; }
  tl.to(box.querySelector(".st-line"), { opacity: [0, 1] }, { at: t, dur: 0.4 });
  const fill = box.querySelector(".st-fill");
  tl.set(fill, { scaleX: 0 }, { at: 0 });
  steps.forEach((s, i) => {
    tl.to(s.querySelector(".st-dot"), { scale: [0, 1] }, { at: t, dur: 0.6, ease: "outBack" });
    tl.to([...s.children].slice(1), { opacity: [0, 1], y: [24 * u, 0] }, { at: t + 0.15, dur: 0.5, stagger: 0.1 });
    const words = (k.steps[i] + " " + (k.details[i] || "")).trim().split(/\s+/).length;
    const next = t + Math.max(1.0, readTime(words) * 0.8);
    if (i < n - 1) tl.to(fill, { scaleX: (i + 1) / (n - 1) }, { at: next - 0.5, dur: 0.5, ease: "inOutCubic" });
    t = next;
  });
  const shown = t;
  tl.to(box, { scale: [1, 1.02] }, { at, dur: shown - at + 6, ease: "linear", grow: false });
  if (k.hold == null) return { end: shown, shown, el: box, layer };
  const out = shown + (k.hold === "auto" ? 1.2 : k.hold);
  const end = tl.to(box, { opacity: 0, y: -30 * u }, { at: out, dur: 0.45, ease: "inCubic" });
  return { end, shown, el: box, layer };
}
