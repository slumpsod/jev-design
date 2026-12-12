// Kinetic title: a kicker line, a big headline and an optional sub line, revealed in sequence and taken off again.
//   const t = await build(film, { headline: "Make it move", kicker: "Studio reel 2026" }, { at: 0.4 });
//   t.end -> when it is fully off (or fully shown, with hold: null); t.shown -> when the headline has landed
import { css, readTime } from "../../core/motion.js";

export const defaults = {
  kicker: "Studio reel",        // small line above ("" for none)
  headline: "Make it move",
  sub: "",                      // smaller line below ("" for none)
  place: "center",              // center | left | bottom-left | top-left | ...
  style: "rise",                // rise: lines rise from behind a mask | blur: each word fades up from blurred to sharp with a
                                // small rise (the calm, premium one) | chars: letters drop in with a blur | slide: words slide in from the left
  size: 150,                    // headline size in px at 1080p
  stagger: 0.035,               // s between letters/words/lines
  dur: 0.8,                     // s each piece of the reveal takes
  hold: "auto",                 // s fully shown before it leaves: "auto" = time to read all its words; null keeps it on screen
  exit: "rise",                 // rise | fade | none
  accent: "kicker",             // which part takes the accent colour: kicker | headline | none
  drift: 0.04,                  // how much it slowly grows while on screen (0 = none): keeps a hold alive
};

css("kinetic-title", `
.kt{display:flex;flex-direction:column;gap:calc(22*var(--u));max-width:calc(1500*var(--u))}
.kt-kicker{font:600 calc(34*var(--u))/1 var(--font-body);letter-spacing:.14em;text-transform:uppercase;color:var(--muted)}
.kt-head{font:600 calc(var(--kt-size)*var(--u))/.95 var(--font-display);letter-spacing:-.02em;margin:0}
.kt-sub{font:400 calc(50*var(--u))/1.3 var(--font-body);color:var(--muted);max-width:calc(1100*var(--u))}
.kt [data-accent]{color:var(--accent)}`);

export async function build(film, knobs = {}, { at = film.tl.end, parent } = {}) {
  const k = { ...defaults, ...knobs }, tl = film.tl, u = film.h / 1080;
  const layer = film.layer(k.place, { parent });
  film.show(layer, at);                 // nothing of it shows before it starts
  const box = film.add(`<div class="kt" style="--kt-size:${k.size};align-items:inherit">
    ${k.kicker ? `<div class="kt-kicker" ${k.accent === "kicker" ? "data-accent" : ""}></div>` : ""}
    <h1 class="kt-head" ${k.accent === "headline" ? "data-accent" : ""}></h1>
    ${k.sub ? `<div class="kt-sub"></div>` : ""}</div>`, layer);
  const kick = box.querySelector(".kt-kicker"), head = box.querySelector(".kt-head"), sub = box.querySelector(".kt-sub");
  if (kick) kick.textContent = k.kicker;
  head.textContent = k.headline;
  if (sub) sub.textContent = k.sub;

  let t = at;
  if (kick) { tl.to(kick, { opacity: [0, 1], y: [20, 0] }, { at: t, dur: 0.5 }); t += 0.25; }
  let parts;
  if (k.style === "chars") {
    parts = film.split(head, "chars");
    t = tl.to(parts, { y: [-60, 0], opacity: [0, 1], blur: [12, 0] }, { at: t, dur: k.dur, stagger: k.stagger, ease: "outQuart" });
  } else if (k.style === "blur") {
    parts = film.split(head, "words");
    t = tl.to(parts, { y: [0.28 * k.size * u, 0], opacity: [0, 1], blur: [14, 0] }, { at: t, dur: k.dur, stagger: Math.max(0.06, k.stagger * 2), ease: "outCubic" });
  } else if (k.style === "slide") {
    parts = film.split(head, "words", { mask: true });
    t = tl.to(parts, { x: [-120, 0], opacity: [0, 1] }, { at: t, dur: k.dur, stagger: k.stagger * 3, ease: "outExpo" });
  } else {
    parts = film.split(head, "lines", { mask: true });
    t = tl.to(parts, { y: [k.size * 1.3 * u, 0] }, { at: t, dur: k.dur, stagger: k.stagger * 3, ease: "outExpo" });
  }
  const shown = t;
  if (sub) t = Math.max(t, tl.to(sub, { opacity: [0, 1], y: [24, 0] }, { at: shown - k.dur * 0.4, dur: 0.6 }));
  if (k.hold == null || k.exit === "none") {
    if (k.drift) tl.to(box, { scale: [1, 1 + k.drift] }, { at, dur: t - at + 6, ease: "outQuad", grow: false });
    return { end: t, shown, el: box, layer };
  }

  const words = [k.kicker, k.headline, k.sub].join(" ").trim().split(/\s+/).length;
  const out = t + (k.hold === "auto" ? readTime(words) : k.hold);
  if (k.drift) tl.to(box, { scale: [1, 1 + k.drift] }, { at, dur: out + 0.5 - at, ease: "linear", grow: false });
  let end = out;
  if (k.exit === "fade") end = tl.to(box, { opacity: 0 }, { at: out, dur: 0.4, ease: "inCubic" });
  else {
    end = k.style === "blur"
      ? tl.to(parts, { y: -0.2 * k.size * u, opacity: 0, blur: 14 }, { at: out, dur: 0.5, stagger: Math.max(0.04, k.stagger), ease: "inCubic" })
      : tl.to(parts, { y: k.style === "rise" ? -k.size * 1.3 * u : -40 * u, opacity: k.style === "rise" ? 1 : 0 },
        { at: out, dur: 0.5, stagger: k.stagger, ease: "inCubic" });
    for (const e of [kick, sub].filter(Boolean)) end = Math.max(end, tl.to(e, { opacity: 0, y: -20 }, { at: out, dur: 0.35, ease: "inCubic" }));
  }
  return { end, shown, el: box, layer };
}
