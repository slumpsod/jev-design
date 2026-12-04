// library/features/slat-curtain-route-wipe/feature.js
// A click on an internal link does not jump: strips of the page colour rise across the window one after another like a
// slatted blind, the page moves while it is closed (an anchor scroll here, or a real navigation), then the strips fall
// away the other way. The same slats, in miniature, can stand over one call-to-action block ([data-slat-cta]) and
// retract when it scrolls in or is hovered. Modifier clicks, new tabs and reduced motion are left alone.
// No library; code ours (studied: fr-louver).

export const defaults = {
  strips: 20, "phone-strips": 8, "strip-colour": "#0D0D0B", "open-duration": 520, "close-duration": 520, stagger: 30, hold: 250,
  overshoot: 1.02, origin: "top", easing: "power2-out", intercept: "same-origin-links", // top | bottom | alternate ; same-origin-links | marked-only
  "cta-strips": true, "cta-slat-width": 5.2, "cta-stagger": 60, "cta-trigger": "reveal", "cta-colour": "", "cover-z": 900, // reveal | hover
};
const EASE = { linear: "linear", "power2-out": "cubic-bezier(.33,1,.68,1)", "power3-in-out": "cubic-bezier(.65,0,.35,1)", "expo-out": "cubic-bezier(.16,1,.3,1)", spring: "cubic-bezier(.3,1.4,.5,1)" };

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs }, scope = root?.nodeType === 1 ? root : document, ac = new AbortController(), reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const cover = document.createElement("div"); cover.className = "scw-cover"; cover.setAttribute("aria-hidden", "true"); document.body.append(cover);
  const css = document.createElement("style"); document.head.append(css);
  function style() {
    const n = innerWidth < 600 ? k["phone-strips"] : k.strips; cover.innerHTML = Array.from({ length: n }, (_, i) => `<i style="--i:${i}"></i>`).join("");
    css.textContent = `.scw-cover{position:fixed;inset:0;z-index:${k["cover-z"]};display:flex;pointer-events:none}.scw-cover i{flex:1;margin-right:-1px;background:${k["strip-colour"]};transform:scaleY(0)}
.scw-cta{position:relative;overflow:hidden}.scw-cta>.scw-s{position:absolute;inset:0;display:flex;pointer-events:none;z-index:2}.scw-cta>.scw-s i{flex:none;width:${k["cta-slat-width"]}%;margin-right:-1px;background:${k["cta-colour"] || k["strip-colour"]};transform-origin:top;transition:transform 700ms ${EASE[k.easing]};transition-delay:calc(var(--i) * ${k["cta-stagger"]}ms)}
.scw-cta.is-open>.scw-s i{transform:scaleY(0)}`;
  }
  style();
  const strips = () => [...cover.children], org = (i, closing) => (k.origin === "alternate" ? (i % 2 ? "bottom" : "top") : closing ? k.origin : k.origin === "top" ? "bottom" : "top");
  async function wipe(go) {
    if (reduced) return go();
    cover.style.pointerEvents = "auto";
    await Promise.all(strips().map((s, i) => { s.style.transformOrigin = org(i, true); return s.animate([{ transform: "scaleY(0)" }, { transform: `scaleY(${k.overshoot})` }], { duration: k["close-duration"], delay: i * k.stagger, easing: EASE[k.easing], fill: "forwards" }).finished; }));
    await go(); await new Promise((r) => setTimeout(r, k.hold));
    await Promise.all(strips().map((s, i) => { s.style.transformOrigin = org(i, false); return s.animate([{ transform: `scaleY(${k.overshoot})` }, { transform: "scaleY(0)" }], { duration: k["open-duration"], delay: i * k.stagger, easing: EASE[k.easing], fill: "forwards" }).finished; }));
    cover.style.pointerEvents = "none";
  }
  document.addEventListener("click", (e) => {
    const a = e.target.closest?.("a[href]"); if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || a.target === "_blank" || a.hasAttribute("download")) return;
    if (k.intercept === "marked-only" && !a.hasAttribute("data-wipe")) return; if (a.hasAttribute("data-no-wipe")) return;
    const u = new URL(a.href, location.href); if (u.origin !== location.origin || u.protocol.startsWith("mailto")) return;
    const sameDoc = u.pathname === location.pathname && u.search === location.search;
    if (sameDoc && !u.hash) return; e.preventDefault();
    wipe(() => { if (sameDoc) { const t = u.hash && document.querySelector(decodeURIComponent(u.hash)); if (t) { const se = document.documentElement.style.scrollBehavior; document.documentElement.style.scrollBehavior = "auto"; t.scrollIntoView({ block: "start" }); document.documentElement.style.scrollBehavior = se; history.pushState(null, "", u.hash); window.lenis?.scrollTo?.(t, { immediate: true }); } } else location.href = u.href; return new Promise((r) => setTimeout(r, 30)); });
  }, { signal: ac.signal });
  const ctas = [...scope.querySelectorAll("[data-slat-cta]")];
  if (k["cta-strips"]) ctas.forEach((c) => { c.classList.add("scw-cta"); const s = document.createElement("div"); s.className = "scw-s"; s.setAttribute("aria-hidden", "true"); s.innerHTML = Array.from({ length: Math.ceil(100 / k["cta-slat-width"]) + 1 }, (_, i) => `<i style="--i:${i}"></i>`).join(""); c.append(s); if (reduced) c.classList.add("is-open"); });
  let io; if (k["cta-trigger"] === "reveal") { io = new IntersectionObserver((es) => es.forEach((e) => e.isIntersecting && e.target.classList.add("is-open")), { threshold: .3 }); ctas.forEach((c) => io.observe(c)); }
  else ctas.forEach((c) => { c.addEventListener("pointerenter", () => c.classList.add("is-open"), { signal: ac.signal }); c.addEventListener("pointerleave", () => c.classList.remove("is-open"), { signal: ac.signal }); });
  addEventListener("resize", style, { signal: ac.signal, passive: true });
  return { ok: true, wipe: (fn = () => {}) => wipe(async () => fn()), update(n) { Object.assign(k, n); style(); }, destroy() { ac.abort(); io?.disconnect(); cover.remove(); css.remove(); } };
}
