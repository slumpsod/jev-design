// library/features/dom-hover-uniform-bridge/feature.js
// Hovering or focusing a DOM control pours that control's colour into the page's contour field. One bridge serves the
// page: a single amount, one origin and one colour are eased, so moving between controls redirects the pour instead of
// restarting it. Optional second answer: a photo plane that takes the same pour behind a curved edge, and an event any
// 3D scene can listen to. Our own code after the idea read in library/sources/sites/landonorris.yaml (study only).
import { CDN, reducedMotion } from "../../demo-kit/kit.js";

export const defaults = {
  targets: "[data-hover-uniform], [data-gl-hover]",
  "hover-colour": null,               // null = each element names its own colour in data-hover-uniform
  "fill-threshold": -0.1,             // where the pour starts
  "threshold-rise": 1.1,              // how far it gets; below 1 the far side of the page stays dry
  "amount-in-time": 0.5, "amount-out-time": 0.6, "colour-lerp-time": 0.25,
  easing: "power4.inOut",             // | power2.out | expo.out | linear
  "mask-channel": 0,                  // what the front reads: 0 = height, 1 = the wide blobs, 2/3 = a supplied image's channels
  "fill-mode": "contour-areas",       // | whole-field | soft-circle-under-cursor
  "edge-softness": 0.01, "circle-radius": 0.45, // softness of the front; radius in screen heights
  "secondary-target": "none",         // | photo-plane ([data-hover-plane]) | 3d-model (listen for "hoverbridge:amount")
  "edge-curve": 0.2,                  // the bend of the plane's edge while it is moving
  "local-element-feedback": "border-step", // | underline | alpha-step | none
  "on-focus-visible": true,
  "tap-duration": 0.6,
  blend: "normal",                    // | overlay | hard-light
  "ripple-origin": "pointer",         // | element-centre | page-centre
  "ink-flip": false,                  // sets --hover-ink (dark or light, whichever reads on the poured colour)
  "hold-ms": 60,                      // wait before draining, so crossing a gap between controls never blinks
};

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs }, g = await import(CDN.gsap), gsap = g.gsap || g.default;
  const host = root?.nodeType === 1 ? root : document.body, html = document.documentElement;
  const st = { v: 0, r: 0, g: 0, b: 0, x: .5, y: .5 }; let cur = null, timer = 0, tweens = [];
  const planes = () => [...document.querySelectorAll("[data-hover-plane]")];
  const rgb = h => { const s = String(h).trim().replace("#", ""), n = parseInt(s.length === 3 ? s.replace(/./g, "$&$&") : s, 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
  const hex = () => "#" + [st.r, st.g, st.b].map(v => Math.round(v).toString(16).padStart(2, "0")).join("");
  const colourOf = el => k["hover-colour"] || el.dataset.hoverUniform || el.dataset.glHover || "#8a9a5b";
  const originOf = (el, e) => {
    if (k["ripple-origin"] === "page-centre") return [.5, .5];
    if (k["ripple-origin"] === "pointer" && e?.clientX != null) return [e.clientX / innerWidth, e.clientY / innerHeight];
    const r = el.getBoundingClientRect(); return [(r.left + r.width / 2) / innerWidth, (r.top + r.height / 2) / innerHeight];
  };
  function paint() {
    const c = hex();
    for (const f of window.topographicContourFields || []) f.setHover(st.v, { colour: c, threshold: k["fill-threshold"], rise: k["threshold-rise"], channel: k["mask-channel"], mode: k["fill-mode"], soft: k["edge-softness"], radius: k["circle-radius"], blend: k.blend, origin: [st.x, st.y] });
    if (k["secondary-target"] === "photo-plane") for (const p of planes()) {
      let o = p.querySelector(":scope > .dhub-plane"); if (!o) { o = document.createElement("i"); o.className = "dhub-plane"; o.setAttribute("aria-hidden", "true"); p.append(o); }
      const bend = Math.sin(st.v * Math.PI) * k["edge-curve"] * 100, pts = [];
      for (let i = 0; i <= 20; i++) { const t = i / 20; pts.push(`${t * 100}% ${100 - st.v * 100 - Math.sin(t * Math.PI) * bend}%`); }
      o.style.background = c; o.style.clipPath = `polygon(${pts.join()},100% 100%,0% 100%)`;
    }
    html.dataset.hoverPour = st.v > .4 ? "on" : "off";
    if (k["ink-flip"]) { html.style.setProperty("--hover-colour", c); html.style.setProperty("--hover-ink", .212 * st.r + .715 * st.g + .072 * st.b > 120 ? "#141210" : "#fbf7ef"); }
    document.dispatchEvent(new CustomEvent("hoverbridge:amount", { detail: { amount: st.v, colour: c, element: cur } }));
  }
  const stop = () => { tweens.forEach(t => t.kill()); tweens = []; };
  function pour(el, e) {
    clearTimeout(timer); if (cur === el) return;
    cur?.classList.remove("dhub-on"); cur = el; el.classList.add("dhub-on"); el.style.setProperty("--pour", colourOf(el));
    const [r, gr, b] = rgb(colourOf(el)), [x, y] = originOf(el, e), d = reducedMotion ? 0 : 1, wet = st.v > .04; stop();
    if (!wet) Object.assign(st, { r, g: gr, b, x, y });
    else tweens.push(gsap.to(st, { r, g: gr, b, duration: k["colour-lerp-time"] * d, ease: "power2.out", onUpdate: paint }), gsap.to(st, { x, y, duration: k["amount-in-time"] * d, ease: "power3.out" }));
    tweens.push(gsap.to(st, { v: 1, duration: k["amount-in-time"] * d, ease: k.easing, onUpdate: paint, onComplete: paint }));
  }
  function drain(now) {
    clearTimeout(timer);
    timer = setTimeout(() => { cur?.classList.remove("dhub-on"); cur = null; stop(); tweens.push(gsap.to(st, { v: 0, duration: k["amount-out-time"] * (reducedMotion ? 0 : 1), ease: k.easing, onUpdate: paint, onComplete: paint })); }, now ? 0 : k["hold-ms"]);
  }
  const ac = new AbortController(), on = (t, f) => host.addEventListener(t, f, { signal: ac.signal }), find = e => e.target.closest?.(k.targets);
  on("pointerover", e => { const el = find(e); if (el && e.pointerType !== "touch") pour(el, e); });
  on("pointerout", e => { const el = find(e); if (el && e.pointerType !== "touch" && !el.contains(e.relatedTarget)) drain(); });
  on("pointerdown", e => { const el = find(e); if (el && e.pointerType === "touch") { pour(el, e); clearTimeout(timer); timer = setTimeout(() => drain(true), (k["amount-in-time"] + k["tap-duration"]) * 1000); } });
  on("focusin", e => { const el = find(e); if (el && k["on-focus-visible"] && el.matches(":focus-visible")) pour(el, null); });
  on("focusout", e => { if (find(e) && k["on-focus-visible"]) drain(); });
  const dress = () => { host.dataset.dhub = k["local-element-feedback"]; if (!k["ink-flip"]) html.style.removeProperty("--hover-ink"); if (k["secondary-target"] !== "photo-plane") document.querySelectorAll(".dhub-plane").forEach(n => n.remove()); };
  dress(); paint();
  return {
    get amount() { return st.v; },
    pour(el) { pour(el, null); }, drain: () => drain(true),
    update(next = {}) { Object.assign(k, next); dress(); if (cur) { const [r, gr, b] = rgb(colourOf(cur)); Object.assign(st, { r, g: gr, b }); } paint(); },
    destroy() { ac.abort(); stop(); clearTimeout(timer); st.v = 0; paint(); cur?.classList.remove("dhub-on"); delete host.dataset.dhub; delete html.dataset.hoverPour; html.style.removeProperty("--hover-ink"); html.style.removeProperty("--hover-colour"); document.querySelectorAll(".dhub-plane").forEach(n => n.remove()); },
  };
}
