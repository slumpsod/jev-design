// End card: the last frame. A call to action, the address under it with an underline that draws itself, and the
// mark. It stays to the end of the film (give the film a second or two after `shown`).
//   await build(film, { cta: "Start a project", url: "halden.coffee" }, { at: 12 });
import { css, below } from "../../core/motion.js";

export const defaults = {
  cta: "Let's make something",
  url: "jev.design",            // "" for none
  mark: "",                     // a marks() tag or id, or a picture path ("" for none)
  place: "center",
  background: "var(--accent)",  // the card's colour ("" keeps the scene behind)
  ink: "var(--on-accent)",      // its text colour
};

css("end-card", `
.ec-bg{position:absolute;inset:0}
.ec{display:flex;flex-direction:column;align-items:inherit;gap:calc(34*var(--u));position:relative}
.ec-mark{width:calc(140*var(--u));height:calc(140*var(--u))}.ec-mark svg,.ec-mark img{width:100%;height:100%}.ec-mark svg path{fill:currentColor}
.ec-cta{font:600 calc(150*var(--u))/1 var(--font-display);letter-spacing:-.02em;margin:0;max-width:calc(1500*var(--u))}
.ec-url{font:500 calc(52*var(--u))/1 var(--font-body);position:relative;padding-bottom:calc(14*var(--u))}
.ec-url svg{position:absolute;left:0;bottom:0;width:100%;height:calc(8*var(--u));overflow:visible}
.ec-url path{stroke:currentColor;stroke-width:calc(4*var(--u));fill:none}`);

export async function build(film, knobs = {}, { at = film.tl.end, parent } = {}) {
  const k = { ...defaults, ...knobs }, tl = film.tl, u = film.h / 1080;
  const bg = k.background ? film.add(`<div class="ec-bg" style="background:${k.background}"></div>`, parent || film.stage) : null;
  const layer = film.layer(k.place, { parent });
  film.show(layer, at);
  if (bg) film.show(bg, at);                 // nothing of it shows before it starts
  layer.style.color = k.ink;
  let markHTML = "";
  if (k.mark) {
    if (/\.(svg|png|webp|jpe?g)$/i.test(k.mark)) markHTML = `<img src="${k.mark}" alt="">`;
    else {
      const { marks } = await import("../../../demo-kit/kit.js");
      const m = (await marks({ ids: [k.mark] }))[0] || (await marks({ n: 1, tags: [k.mark] }))[0];
      markHTML = m ? m.svg() : "";
    }
  }
  const box = film.add(`<div class="ec">${markHTML ? `<div class="ec-mark">${markHTML}</div>` : ""}<h2 class="ec-cta"></h2>
    ${k.url ? `<div class="ec-url"><span></span><svg viewBox="0 0 100 8" preserveAspectRatio="none"><path d="M0 4 Q 50 8 100 3"/></svg></div>` : ""}</div>`, layer);
  box.querySelector(".ec-cta").textContent = k.cta;
  if (k.url) box.querySelector(".ec-url span").textContent = k.url;
  let t = at;
  if (bg) { tl.to(bg, { circle: [0, 150] }, { at: t, dur: 0.9, ease: "inOutCubic", origin: "50% 100%" }); t += 0.4; }
  const mark = box.querySelector(".ec-mark");
  if (mark) tl.to(mark, { scale: [0, 1], rotate: [-90, 0] }, { at: t, dur: 0.9, ease: "spring" });
  const words = film.split(box.querySelector(".ec-cta"), "words", { mask: true });
  let shown = tl.to(words, { y: [below(box.querySelector(".ec-cta")), 0] }, { at: t + 0.15, dur: 0.8, ease: "outExpo", stagger: 0.07 });
  if (k.url) {
    tl.to(box.querySelector(".ec-url span"), { opacity: [0, 1] }, { at: shown - 0.3, dur: 0.5 });
    shown = tl.to(box.querySelector(".ec-url path"), { draw: [0, 1] }, { at: shown - 0.1, dur: 0.7, ease: "inOutCubic" });
  }
  tl.to(box, { scale: [1, 1.03] }, { at, dur: shown - at + 4, ease: "outQuad", grow: false });
  return { end: shown, shown, el: box, layer };
}
