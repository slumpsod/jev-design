// Device mockup: a phone or a browser window rises into frame and its screen scrolls through a tall picture of a
// page (a full-page screenshot of a site you built). Made for showing websites and apps in a film.
//   await build(film, { device: "browser", src: "/film/assets/site-full.png", url: "halden.coffee" }, { at: 2, dur: 6 });
import { css } from "../../core/motion.js";

export const defaults = {
  device: "phone",              // phone | browser
  src: "",                      // a tall screenshot (full page); "" draws a placeholder page in the scheme's colours
  url: "jev.design",            // the browser's address bar ("" for none)
  dur: 6,                       // s on screen
  scroll: 0.7,                  // how far it scrolls: 0 = stays at the top, 1 = all the way to the bottom
  place: "center",              // center | left | right: where the device stands
  tilt: 0,                      // deg of rotation for a dynamic angle (e.g. -6)
  hold: 0,                      // s at the end where the page stops scrolling (point callouts at it then: r.still)
  fadeOut: 0.5,
};

css("device-mockup", `
.dm{position:absolute;inset:0;display:flex;align-items:center;pointer-events:none}
.dm-dev{position:relative;background:#0c0c0c;box-shadow:0 calc(40*var(--u)) calc(90*var(--u)) rgba(0,0,0,.35);overflow:hidden}
.dm-dev.phone{width:calc(420*var(--u));height:calc(860*var(--u));border-radius:calc(64*var(--u));padding:calc(16*var(--u))}
.dm-dev.browser{width:calc(1360*var(--u));height:calc(820*var(--u));border-radius:calc(18*var(--u));padding:calc(58*var(--u)) 0 0}
.dm-screen{position:relative;width:100%;height:100%;overflow:hidden;background:var(--bg)}
.dm-dev.phone .dm-screen{border-radius:calc(50*var(--u))}
.dm-bar{position:absolute;left:0;right:0;top:0;height:calc(58*var(--u));display:flex;align-items:center;gap:calc(12*var(--u));padding:0 calc(24*var(--u))}
.dm-bar i{width:calc(16*var(--u));height:calc(16*var(--u));border-radius:50%;background:#3a3a3a;display:block}
.dm-url{margin-left:calc(24*var(--u));flex:1;max-width:calc(560*var(--u));height:calc(34*var(--u));border-radius:calc(17*var(--u));background:#262626;
  color:#bbb;font:500 calc(20*var(--u))/calc(34*var(--u)) var(--font-body);padding:0 calc(18*var(--u))}
.dm-page{position:absolute;left:0;top:0;width:100%}
.dm-page img{width:100%;display:block}
.dm-ph{display:flex;flex-direction:column;gap:calc(28*var(--u));padding:calc(40*var(--u))}
.dm-ph b{display:block;background:var(--surface);border-radius:calc(14*var(--u))}
.dm-ph b.hero{height:calc(420*var(--u));background:var(--accent)}`);

function placeholder() {
  const rows = [`<b class="hero"></b>`];
  for (let i = 0; i < 9; i++) rows.push(`<b style="height:calc(${[160, 260, 120, 340][i % 4]}*var(--u))"></b>`);
  return `<div class="dm-ph">${rows.join("")}</div>`;
}

export async function build(film, knobs = {}, { at = film.tl.end, parent = film.stage } = {}) {
  const k = { ...defaults, ...knobs }, tl = film.tl, u = film.h / 1080;
  const just = { center: "center", left: "flex-start", right: "flex-end" }[k.place] || "center";
  const box = film.add(`<div class="dm" style="justify-content:${just};padding:0 calc(var(--safe-x)*2)"><div class="dm-dev ${k.device}">
    ${k.device === "browser" ? `<div class="dm-bar"><i></i><i></i><i></i>${k.url ? `<div class="dm-url" data-check-ignore="all"></div>` : ""}</div>` : ""}
    <div class="dm-screen"><div class="dm-page">${k.src ? `<img src="${k.src}" alt="">` : placeholder()}</div></div></div></div>`, parent);
  if (k.url && k.device === "browser") box.querySelector(".dm-url").textContent = k.url;
  const dev = box.querySelector(".dm-dev"), screen = box.querySelector(".dm-screen"), page = box.querySelector(".dm-page");
  const img = page.querySelector("img");
  if (img) await img.decode().catch(() => {});
  const travel = Math.max(0, page.offsetHeight - screen.offsetHeight) * Math.min(1, Math.max(0, k.scroll));
  film.show(box, at, at + k.dur);
  tl.to(dev, { y: [film.h * 0.7, 0], rotate: [k.tilt + 4, k.tilt] }, { at, dur: 1.0, ease: "outExpo" });
  const scrollEnd = tl.to(page, { y: [0, -travel] }, { at: at + 1.1, dur: Math.max(1, k.dur - 2.2 - k.hold), ease: "inOutCubic" });
  if (k.fadeOut) tl.to(box, { opacity: 0 }, { at: at + k.dur - k.fadeOut, dur: k.fadeOut, ease: "inCubic" });
  return { end: at + k.dur, shown: at + 1.0, still: scrollEnd, el: box, device: dev };
}
