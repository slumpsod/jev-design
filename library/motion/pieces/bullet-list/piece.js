// Bullet list: a heading, then points that arrive one at a time, each given time to be read before the next.
// The earlier points dim so the newest one leads.
//   await build(film, { heading: "What you get", items: ["Titles", "Stings", "Explainers"] }, { at: 1 });
import { css, readTime } from "../../core/motion.js";

export const defaults = {
  heading: "Why it works",      // "" for none
  items: ["One idea per scene", "Text held long enough to read", "Motion that leads the eye"],
  marker: "dot",                // dot | number | dash | check
  place: "left",
  dim: true,                    // earlier points fade to the muted colour as the next arrives
  pace: "auto",                 // s between points ("auto" = time to read each)
  hold: "auto",                 // s after the last point before it leaves ("auto"; null keeps it)
};

css("bullet-list", `
.bl{display:flex;flex-direction:column;gap:calc(34*var(--u));max-width:calc(1300*var(--u));text-align:left}
.bl-head{font:600 calc(104*var(--u))/1 var(--font-display);letter-spacing:-.02em;margin-bottom:calc(10*var(--u))}
.bl-item{display:flex;align-items:baseline;gap:calc(26*var(--u));font:500 calc(64*var(--u))/1.2 var(--font-body)}
.bl-mark{flex:none;width:calc(54*var(--u));color:var(--accent);font:600 calc(44*var(--u))/1 var(--font-display)}
.bl-dot{display:inline-block;width:calc(18*var(--u));height:calc(18*var(--u));border-radius:50%;background:var(--accent);transform:translateY(-.15em)}`);

const MARK = { dot: () => `<span class="bl-dot"></span>`, number: i => String(i + 1).padStart(2, "0"), dash: () => "—", check: () => "✓" };

export async function build(film, knobs = {}, { at = film.tl.end, parent } = {}) {
  const k = { ...defaults, ...knobs }, tl = film.tl, u = film.h / 1080;
  const layer = film.layer(k.place, { parent });
  film.show(layer, at);                 // nothing of it shows before it starts
  const box = film.add(`<div class="bl">${k.heading ? `<div class="bl-head"></div>` : ""}
    ${k.items.map((_, i) => `<div class="bl-item"><span class="bl-mark">${(MARK[k.marker] || MARK.dot)(i)}</span><span class="bl-text"></span></div>`).join("")}</div>`, layer);
  const head = box.querySelector(".bl-head"), items = [...box.querySelectorAll(".bl-item")];
  if (head) head.textContent = k.heading;
  items.forEach((it, i) => it.querySelector(".bl-text").textContent = k.items[i]);
  let t = at;
  if (head) { tl.to(head, { opacity: [0, 1], y: [40 * u, 0] }, { at: t, dur: 0.6 }); t += readTime(k.heading.split(/\s+/).length) * 0.6; }
  items.forEach((it, i) => {
    tl.to(it, { opacity: [0, 1], x: [-60 * u, 0] }, { at: t, dur: 0.55, ease: "outExpo" });
    tl.to(it.querySelector(".bl-mark"), { scale: [0, 1] }, { at: t + 0.05, dur: 0.6, ease: "outBack" });
    if (k.dim && i > 0) tl.to(items[i - 1].querySelector(".bl-text"), { color: ["var(--ink)", "var(--muted)"] }, { at: t, dur: 0.4 });
    t += k.pace === "auto" ? readTime(k.items[i].split(/\s+/).length) : k.pace;
  });
  const shown = t;
  if (k.hold == null) return { end: shown, shown, el: box, layer };
  const out = shown + (k.hold === "auto" ? 1.0 : k.hold);
  const end = tl.to([head, ...items].filter(Boolean), { opacity: 0, x: 40 * u }, { at: out, dur: 0.35, ease: "inCubic", stagger: 0.04 });
  return { end, shown, el: box, layer };
}
