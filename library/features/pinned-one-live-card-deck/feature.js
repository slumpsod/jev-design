// library/features/pinned-one-live-card-deck/feature.js
// A band that holds the window while you scroll through a list: the names stand on their sides in one row, dimmed,
// and exactly one of them is alive as a picture card in full ink. Scrolling slides the row and hands the life along;
// pressing a name scrolls the page to it. Real links throughout. No library. Code ours (studied: studioloop).
import { reducedMotion } from "../../demo-kit/kit.js";

export const defaults = {
  items: [],                          // [{ label, image, href?, focus?: "50% 30%", note? }]
  "pin-per-item": 0.6,                // windows of scroll per item
  "label-size": 1.4, "label-rotation": -90, "label-gap": 3.2, // vw, deg, vw between labels
  "live-width": 36, "live-ratio": 0.62, // vw wide; width over height
  "off-ink-alpha": 0.3, "ink": "#2b190f",
  "hide-off-media": true, "click-to-jump": true,
  ease: 0.18,                         // how quickly the row follows the scroll, per frame; 1 = locked
  "top-offset": 0,                    // px the pinned band sits below the top (a fixed header)
};
export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs }, host = root, ac = new AbortController(), o = { signal: ac.signal };
  const sticky = document.createElement("div"), track = document.createElement("div"); sticky.className = "poc-pin"; track.className = "poc-track"; sticky.append(track); host.append(sticky); host.classList.add("poc");
  const st = document.createElement("style"); st.textContent = `.poc{position:relative}.poc-pin{position:sticky;overflow:hidden;display:flex;align-items:center}.poc-track{display:flex;align-items:flex-end;width:max-content;will-change:transform}
.poc-item{display:flex;align-items:flex-end;gap:1.1vw;color:var(--poc-ink);text-decoration:none;flex:none}.poc-label{writing-mode:vertical-rl;transform:rotate(180deg);white-space:nowrap;line-height:1.25;opacity:var(--poc-off);transition:opacity .35s, color .35s;min-width:44px;display:flex;align-items:flex-start}
.poc-item.is-live .poc-label{opacity:1}.poc-card{overflow:hidden;border-radius:6px;flex:none;transition:width .55s cubic-bezier(.16,.84,.24,1), opacity .4s}.poc-card img{width:100%;height:100%;object-fit:cover;display:block}
.poc-item:not(.is-live) .poc-card{width:0!important;opacity:0}.poc-item:focus-visible{outline:2px solid currentColor;outline-offset:4px}`; document.head.append(st);
  let els = [], live = -1, x = 0, raf = 0;
  function build() {
    track.replaceChildren(); els = k.items.map((it, i) => { const a = document.createElement("a"); a.className = "poc-item"; a.href = it.href || "#"; a.innerHTML = `<span class="poc-label"></span><span class="poc-card"><img alt="" loading="lazy" decoding="async"></span>`; a.querySelector(".poc-label").textContent = it.label; const im = a.querySelector("img"); im.src = it.image || ""; im.alt = it.label; im.style.objectPosition = it.focus || "50% 40%"; a.addEventListener("click", (e) => { if (!k["click-to-jump"] || i === live) return; e.preventDefault(); jump(i); }, o); track.append(a); return a; });
    style(); size();
  }
  function style() { const s = host.style; s.setProperty("--poc-ink", k.ink); s.setProperty("--poc-off", k["off-ink-alpha"]); track.style.gap = k["label-gap"] + "vw"; els.forEach((a) => { a.querySelector(".poc-label").style.fontSize = `max(14px, ${k["label-size"]}vw)`; a.querySelector(".poc-label").style.transform = `rotate(${k["label-rotation"] + 270}deg)`; const c = a.querySelector(".poc-card"); c.style.width = k["live-width"] + "vw"; c.style.height = k["live-width"] / k["live-ratio"] + "vw"; c.style.maxHeight = `calc(100svh - ${k["top-offset"] + 60}px)`; }); }
  function size() { const H = innerHeight - k["top-offset"]; sticky.style.top = k["top-offset"] + "px"; sticky.style.height = H + "px"; host.style.height = H + Math.max(1, k.items.length) * k["pin-per-item"] * innerHeight + "px"; }
  const prog = () => { const r = host.getBoundingClientRect(), len = host.offsetHeight - sticky.offsetHeight; return len > 0 ? Math.max(0, Math.min(1, (k["top-offset"] - r.top) / len)) : 0; };
  function jump(i) { const len = host.offsetHeight - sticky.offsetHeight, top = host.getBoundingClientRect().top + scrollY - k["top-offset"], n = Math.max(1, els.length - 1); const y = top + len * (i + .5) / els.length; (window.__lenis?.scrollTo || ((v) => scrollTo({ top: v, behavior: reducedMotion ? "auto" : "smooth" })))(Math.min(y, top + len * i / n + 2)); }
  function tick() {
    raf = requestAnimationFrame(tick); const p = prog(), n = els.length; if (!n) return; const i = Math.min(n - 1, Math.floor(p * n));
    if (i !== live) { live = i; els.forEach((a, j) => { a.classList.toggle("is-live", j === i); a.toggleAttribute("aria-current", j === i); if (k["hide-off-media"]) a.querySelector(".poc-card").hidden = Math.abs(j - i) > 1 && j !== i; }); }
    const over = Math.max(0, track.scrollWidth - sticky.clientWidth + sticky.clientWidth * .08), want = -over * p + sticky.clientWidth * .04; x += (want - x) * (reducedMotion ? 1 : Math.min(1, k.ease)); track.style.transform = `translateX(${x}px)`;
  }
  addEventListener("resize", size, o); build(); raf = requestAnimationFrame(tick);
  return { ok: true, get live() { return live; }, jump, update(n) { const re = "items" in n; Object.assign(k, n); if (re) build(); else { style(); size(); } }, destroy() { cancelAnimationFrame(raf); ac.abort(); sticky.remove(); st.remove(); host.style.height = ""; } };
}
