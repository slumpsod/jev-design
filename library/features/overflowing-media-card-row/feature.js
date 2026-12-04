// library/features/overflowing-media-card-row/feature.js
// The work list as one filmstrip: a single row of portrait and landscape cards, a caption under each, wider than the
// window so it is cut at the edge. By default it holds still like print; it can be dragged (with a little throw), or
// drift as a slow marquee that eases off under the pointer. Cards arrive with a staggered rise; clips play only while
// on screen. No library; code ours (studied: fr-justin).
import { reducedMotion } from "../../demo-kit/kit.js";

export const defaults = {
  cards: [],                          // [{ title, note, src, clip?, ratio (w/h), href }]
  "card-height": 420, gutter: 32, "row-offset": 32,  // px; the row starts this far left of the inset
  motion: "still",                    // still | drag | marquee
  "marquee-speed": 40, "hover-slow": 0.2,            // px/s; speed kept under the pointer
  "caption-size": 16, "caption-gap": 14, radius: 0,
  "reveal-stagger": 0.1, "reveal-rise": 80,
  "play-when": "in-view",             // in-view | hover | never
};

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs }, host = root, ac = new AbortController(), ul = document.createElement("ul");
  ul.className = "omr"; host.append(ul); host.style.overflow = "clip";
  const css = document.createElement("style"); document.head.append(css);
  const style = () => { css.textContent = `.omr{display:flex;gap:${k.gutter}px;margin:0;padding:0;list-style:none;width:max-content;transform:translateX(${-k["row-offset"]}px);touch-action:pan-y;user-select:none}.omr li{flex:none}.omr a{display:block;color:inherit;text-decoration:none}.omr .m{position:relative;height:${k["card-height"]}px;border-radius:${k.radius}px;overflow:hidden;background:#111}.omr img,.omr video{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}.omr p{margin:${k["caption-gap"]}px 0 0;font-size:${k["caption-size"]}px;line-height:1.3}.omr p span{display:block;color:#969696}.omr li{transition:opacity 1s cubic-bezier(.12,.23,.17,.99),transform 1s cubic-bezier(.12,.23,.17,.99)}.omr li.wait{opacity:.001;transform:translateY(${k["reveal-rise"]}px)}${k.motion === "drag" ? ".omr{cursor:grab}.omr.dragging{cursor:grabbing}" : ""}`; ul.querySelectorAll(".m").forEach((m) => (m.style.width = k["card-height"] * +m.dataset.r + "px")); };
  ul.innerHTML = k.cards.map((c) => `<li class="${reducedMotion ? "" : "wait"}"><a href="${c.href || "#"}" draggable="false"><div class="m" data-r="${c.ratio || .667}"><img src="${c.src}" alt="" loading="lazy" draggable="false">${c.clip ? `<video muted loop playsinline preload="none" data-src="${c.clip}" aria-hidden="true"></video>` : ""}</div><p>${c.title}${c.note ? `<span>${c.note}</span>` : ""}</p></a></li>`).join("");
  style();
  const items = [...ul.children], vids = [...ul.querySelectorAll("video")];
  const rio = new IntersectionObserver((es) => es.forEach((e) => { if (!e.isIntersecting) return; const i = items.indexOf(e.target); e.target.style.transitionDelay = (i % 6) * k["reveal-stagger"] + "s"; e.target.classList.remove("wait"); rio.unobserve(e.target); }), { rootMargin: "0px 0px -8% 0px" }); items.forEach((li) => rio.observe(li));
  const play = (v, on) => { if (on && !reducedMotion) { if (!v.src) v.src = v.dataset.src; v.play().catch(() => {}); } else v.pause(); };
  const vio = new IntersectionObserver((es) => es.forEach((e) => { if (k["play-when"] === "in-view") play(e.target, e.isIntersecting); })); vids.forEach((v) => vio.observe(v));
  ul.addEventListener("pointerover", (e) => { const v = e.target.closest("li")?.querySelector("video"); if (v && k["play-when"] === "hover") play(v, true); }, { signal: ac.signal });
  ul.addEventListener("pointerout", (e) => { const v = e.target.closest("li")?.querySelector("video"); if (v && k["play-when"] === "hover" && !e.target.closest("li").contains(e.relatedTarget)) play(v, false); }, { signal: ac.signal });
  let x = -k["row-offset"], vx = 0, drag = null, over = false, raf = 0, last = performance.now(), moved = 0;
  const max = () => Math.max(0, ul.scrollWidth - host.clientWidth + k["row-offset"]);
  ul.addEventListener("pointerenter", () => (over = true), { signal: ac.signal }); ul.addEventListener("pointerleave", () => (over = false), { signal: ac.signal });
  ul.addEventListener("pointerdown", (e) => { if (k.motion !== "drag") return; drag = { x0: e.clientX, s: x, t: performance.now() }; moved = 0; ul.classList.add("dragging"); ul.setPointerCapture(e.pointerId); }, { signal: ac.signal });
  ul.addEventListener("pointermove", (e) => { if (!drag) return; const nx = drag.s + e.clientX - drag.x0; vx = (nx - x) / Math.max(1, (performance.now() - drag.t)) * 16; drag.t = performance.now(); moved += Math.abs(nx - x); x = nx; }, { signal: ac.signal });
  ul.addEventListener("pointerup", () => { drag = null; ul.classList.remove("dragging"); }, { signal: ac.signal });
  ul.addEventListener("click", (e) => { if (moved > 6) e.preventDefault(); }, { signal: ac.signal, capture: true });
  function tick(now) { raf = requestAnimationFrame(tick); const dt = Math.min(.05, (now - last) / 1000); last = now;
    if (k.motion === "marquee" && !reducedMotion) { const half = ul.scrollWidth / 2; x -= k["marquee-speed"] * (over ? k["hover-slow"] : 1) * dt; if (-x > half) x += half; }
    else if (k.motion === "drag") { if (!drag) { x += vx; vx *= .92; } x = Math.min(-k["row-offset"] + 0, Math.max(-max(), x)); }
    else x = -k["row-offset"];
    ul.style.transform = `translateX(${x}px)`; }
  if (k.motion === "marquee" && !reducedMotion) { ul.append(...items.map((li) => { const c = li.cloneNode(true); c.classList.remove("wait"); c.setAttribute("aria-hidden", "true"); c.querySelectorAll("a").forEach((a) => (a.tabIndex = -1)); return c; })); }
  raf = requestAnimationFrame(tick);
  return { ok: true, list: ul, update(n) { Object.assign(k, n); style(); }, destroy() { cancelAnimationFrame(raf); ac.abort(); rio.disconnect(); vio.disconnect(); css.remove(); ul.remove(); } };
}
