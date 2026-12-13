// Device mockup: a phone or a browser window rises into frame and its screen scrolls through a tall picture of a
// page (a full-page screenshot of a site you built), or steps through app screens drawn from a list you give
// (`screens`): a title, rows, the row that gets tapped, a button, or a confirmation. Made for showing websites and
// apps in a film, and for acting out an app's steps in an explainer.
//   await build(film, { device: "browser", src: "/film/assets/site-full.png", url: "halden.coffee" }, { at: 2, dur: 6 });
//   const r = await build(film, { screens: [
//     { title: "Menu", rows: [["Flat white", "£3.20"], ["Latte", "£3.40"]], pick: 0 },
//     { title: "Your order", rows: [["Flat white", "£3.20"], ["Pick up", "7:45"]], button: "Pay £3.20" },
//     { done: "Ready at 7:45" } ] }, { at: 2, dur: 9 });     // r.screens[i].shown / .tap: time captions to them
import { css } from "../../core/motion.js";

export const defaults = {
  device: "phone",              // phone | browser
  src: "",                      // a tall screenshot (full page); "" draws a placeholder page in the scheme's colours
  url: "jev.design",            // the browser's address bar ("" for none)
  dur: 6,                       // s on screen
  scroll: 0.7,                  // how far it scrolls: 0 = stays at the top, 1 = all the way to the bottom
  place: "center",              // center | left | right: where the device stands
  tilt: 0,                      // deg of rotation for a dynamic angle (e.g. -6)
  size: 1,                      // scale of the device (0.7 suits a vertical 9:16 film, where 1 nearly fills the height)
  hold: 0,                      // s at the end where the page stops scrolling (point callouts at it then: r.still)
  screens: [],                  // app screens to step through instead of src: { title, rows: ["Latte"] or [["Latte",
                                // "£3.40"]], pick: row index that gets tapped, button: "Pay £3.40" } or { done: "Ready at 7:45" }
                                // (a confirmation); they are illustrative screens, not the client's real app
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
.dm-ph b.hero{height:calc(420*var(--u));background:var(--accent)}
.dm-scr{position:absolute;inset:0;display:flex;flex-direction:column;gap:calc(16*var(--u));padding:calc(70*var(--u)) calc(26*var(--u)) calc(30*var(--u));
  background:var(--bg);color:var(--ink);font-family:var(--font-body)}
.dev-wide .dm-scr{padding:calc(40*var(--u)) calc(60*var(--u))}
.dm-scr h4{margin:0 0 calc(10*var(--u));font:700 calc(46*var(--u))/1.1 var(--font-display);letter-spacing:-.01em}
.dm-row{position:relative;display:flex;justify-content:space-between;align-items:center;gap:calc(12*var(--u));
  padding:calc(22*var(--u)) calc(22*var(--u));border-radius:calc(20*var(--u));background:var(--surface);font-size:calc(34*var(--u));overflow:hidden}
.dm-row em{font-style:normal;color:var(--muted)}
.dm-row .dm-hi{position:absolute;inset:0;border-radius:inherit;box-shadow:inset 0 0 0 calc(4*var(--u)) var(--accent);opacity:0}
.dm-btn{margin-top:auto;text-align:center;padding:calc(24*var(--u));border-radius:calc(40*var(--u));background:var(--accent);color:var(--on-accent);
  font:700 calc(34*var(--u))/1.2 var(--font-body)}
.dm-done{margin:auto 0;display:flex;flex-direction:column;align-items:center;gap:calc(26*var(--u));text-align:center;font:700 calc(46*var(--u))/1.15 var(--font-display)}
.dm-tick{width:calc(150*var(--u));height:calc(150*var(--u));border-radius:50%;background:var(--accent);color:var(--on-accent);
  display:grid;place-items:center;font-size:calc(80*var(--u))}
.dm-tap{position:absolute;left:0;top:0;width:calc(70*var(--u));height:calc(70*var(--u));margin:calc(-35*var(--u)) 0 0 calc(-35*var(--u));border-radius:50%;
  background:var(--ink);opacity:0;pointer-events:none}`);

const esc = (t) => String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

function screenHtml(sc) {
  if (sc.done) return `<div class="dm-scr"><div class="dm-done"><div class="dm-tick">✓</div><div>${esc(sc.done)}</div></div></div>`;
  const rows = (sc.rows || []).map((r) => { const [a, b] = Array.isArray(r) ? r : [r, ""];
    return `<div class="dm-row"><span>${esc(a)}</span>${b ? `<em>${esc(b)}</em>` : ""}<i class="dm-hi"></i></div>`; }).join("");
  return `<div class="dm-scr">${sc.title ? `<h4>${esc(sc.title)}</h4>` : ""}${rows}${sc.button ? `<div class="dm-btn">${esc(sc.button)}</div>` : ""}</div>`;
}

function placeholder() {
  const rows = [`<b class="hero"></b>`];
  for (let i = 0; i < 9; i++) rows.push(`<b style="height:calc(${[160, 260, 120, 340][i % 4]}*var(--u))"></b>`);
  return `<div class="dm-ph">${rows.join("")}</div>`;
}

export async function build(film, knobs = {}, { at = film.tl.end, parent = film.stage } = {}) {
  const k = { ...defaults, ...knobs }, tl = film.tl, u = film.h / 1080;
  const just = { center: "center", left: "flex-start", right: "flex-end" }[k.place] || "center";
  const box = film.add(`<div class="dm" style="justify-content:${just};padding:0 calc(var(--safe-x)*2)"><div class="dm-dev ${k.device}" data-check-solid="the ${k.device}">
    ${k.device === "browser" ? `<div class="dm-bar"><i></i><i></i><i></i>${k.url ? `<div class="dm-url" data-check-ignore="all"></div>` : ""}</div>` : ""}
    <div class="dm-screen">${k.screens.length ? k.screens.map(screenHtml).join("") + `<i class="dm-tap"></i>`
      : `<div class="dm-page">${k.src ? `<img src="${k.src}" alt="">` : placeholder()}</div>`}</div></div></div>`, parent);
  if (k.url && k.device === "browser") box.querySelector(".dm-url").textContent = k.url;
  const dev = box.querySelector(".dm-dev"), screen = box.querySelector(".dm-screen");
  if (k.device === "browser") dev.classList.add("dev-wide");
  film.show(box, at, at + k.dur);
  if (k.size !== 1) tl.set(dev, { scale: k.size }, { at: 0 });
  tl.to(dev, { y: [film.h * 0.7, 0], rotate: [k.tilt + 4, k.tilt] }, { at, dur: 1.0, ease: "outExpo" });
  if (k.fadeOut) tl.to(box, { opacity: 0 }, { at: at + k.dur - k.fadeOut, dur: k.fadeOut, ease: "inCubic" });
  if (k.screens.length) return { end: at + k.dur, shown: at + 1.0, still: at + k.dur - k.fadeOut, el: box, device: dev,
    screens: steps(film, k, screen, at) };
  const page = box.querySelector(".dm-page");
  const img = page.querySelector("img");
  if (img) await img.decode().catch(() => {});
  const travel = Math.max(0, page.offsetHeight - screen.offsetHeight) * Math.min(1, Math.max(0, k.scroll));
  const scrollEnd = tl.to(page, { y: [0, -travel] }, { at: at + 1.1, dur: Math.max(1, k.dur - 2.2 - k.hold), ease: "inOutCubic" });
  return { end: at + k.dur, shown: at + 1.0, still: scrollEnd, el: box, device: dev };
}

// The screens one after another: each slides in from the right, its rows come in, the picked row is tapped (a touch
// dot and an outline) and the button pressed, then the next slides over it. Returns each screen's { shown, tap }.
function steps(film, k, screen, at) {
  const tl = film.tl, scrs = [...screen.querySelectorAll(".dm-scr")], tap = screen.querySelector(".dm-tap");
  const start = at + 0.45, per = Math.max(1.6, (k.dur - 0.45 - k.fadeOut - 0.4) / scrs.length), out = [];
  scrs.forEach((el, i) => {
    const t0 = start + i * per, sc = k.screens[i];
    if (i > 0) {
      tl.set(el, { opacity: 0 }, { at: 0 });
      tl.set(el, { opacity: 1 }, { at: t0 });
      tl.to(el, { x: [screen.offsetWidth || 400, 0] }, { at: t0, dur: 0.55, ease: "outExpo" });
      tl.to(scrs[i - 1], { x: [0, -(screen.offsetWidth || 400) * 0.3], opacity: [1, 0] }, { at: t0, dur: 0.55, ease: "outExpo" });
    }
    const parts = el.querySelectorAll("h4,.dm-row,.dm-btn,.dm-done");
    if (parts.length) tl.to(parts, { y: [24, 0], opacity: [0, 1] }, { at: t0 + (i ? 0.2 : 0.1), dur: 0.45, stagger: 0.08, ease: "outCubic" });
    const r = { shown: t0 + 0.4, tap: null };
    const rows = el.querySelectorAll(".dm-row"), btn = el.querySelector(".dm-btn");
    const target = Number.isInteger(sc.pick) && rows[sc.pick] ? rows[sc.pick] : btn;
    if (target) {
      const tt = t0 + Math.min(per * 0.62, per - 0.6);
      r.tap = tt;
      const sb = screen.getBoundingClientRect(), b = target.getBoundingClientRect(), sx = sb.width / screen.offsetWidth || 1;
      tl.set(tap, { x: (b.left - sb.left + b.width * 0.7) / sx, y: (b.top - sb.top + b.height / 2) / sx }, { at: tt - 0.25 });
      tl.to(tap, { opacity: [0, 0.35], scale: [1.4, 1] }, { at: tt - 0.25, dur: 0.25, ease: "outCubic" });
      tl.to(tap, { opacity: [0.35, 0], scale: [1, 1.6] }, { at: tt + 0.05, dur: 0.35, ease: "outCubic" });
      const hi = target.querySelector(".dm-hi");
      if (hi) tl.to(hi, { opacity: [0, 1] }, { at: tt, dur: 0.2, ease: "outCubic" });
      else tl.to(target, { scale: [1, 0.95] }, { at: tt - 0.05, dur: 0.12, ease: "outCubic" }), tl.to(target, { scale: [0.95, 1] }, { at: tt + 0.07, dur: 0.25, ease: "outBack" });
    }
    out.push(r);
  });
  return out;
}
