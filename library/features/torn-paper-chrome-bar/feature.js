// library/features/torn-paper-chrome-bar/feature.js
// A fixed ink bar whose bottom edge is torn like paper, with a lighter underside showing through. No third-party code:
// one inline SVG edge generated once from a seeded random (so it never shimmers on resize), drawn over a plain DOM bar.
// Described in library/features/torn-paper-chrome-bar.yaml.
const css = new URL("./feature.css", import.meta.url).href;

export const defaults = {
  "bar-height": 72, "ink-colour": "#070e1c", "type-colour": "#ffffff", "tear-amplitude": 10, "teeth-per-width": 28, "tear-seed": 7,
  "tear-layers": "two", "underside-colour": "#ffffff", "wordmark": "Editions|Winter '26", "menu-items": "Editions v, Search",
  "cta-label": "Start for free", "cta-colour": "#ffffff", "section-tint": false, "safe-area": true,
  link: "Journal", mark: "", sections: "[data-tear-tint]",   // the outbound link, an inline <svg> mark, and a selector for tinting sections
};
const NS = "http://www.w3.org/2000/svg";
const rng = (seed) => { let s = (seed * 2654435761) >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); };
const caret = '<svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M2.5 4.5 6 8l3.5-3.5"/></svg>';
const search = '<svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.4"><circle cx="5" cy="5" r="3.4"/><path d="m7.6 7.6 3 3"/></svg>';

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  if (!document.querySelector(`link[href="${css}"]`)) { const l = document.createElement("link"); l.rel = "stylesheet"; l.href = css; document.head.append(l); }
  const el = document.createElement("header"); el.className = "torn-paper-chrome-bar"; el.dataset.in = "0";
  el.innerHTML = `<div class="tpcb-bar"></div>`;
  const bar = el.firstChild; document.body.prepend(el);
  const svg = document.createElementNS(NS, "svg"); svg.setAttribute("class", "tpcb-edge"); svg.setAttribute("aria-hidden", "true"); bar.after(svg);
  let tint = null, io, ro;

  function content() {
    const [name = "", sub = ""] = String(k.wordmark).split("|");
    const items = String(k["menu-items"]).split(",").map(s => s.trim()).filter(Boolean);
    bar.innerHTML = `<a class="tpcb-mark" href="#">${k.mark || '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 1.5l2.2 7.1 7.3.1-5.9 4.3 2.3 7-5.9-4.3-5.9 4.3 2.3-7L2.5 8.7l7.3-.1z"/></svg>'}<span>${name}<small>${sub}</small></span></a>
      <nav class="tpcb-menu">${items.map(t => /^search$/i.test(t) ? `<a href="#">${t} ${search}</a>` : /\sv$/.test(t) ? `<a href="#">${t.replace(/\sv$/, "")} ${caret}</a>` : `<a href="#">${t}</a>`).join("")}</nav>
      <div class="tpcb-right"><a class="tpcb-plain" href="#">${k.link}</a><a class="tpcb-cta" href="#">${k["cta-label"]}</a></div>`;
  }
  function tear() {
    const W = innerWidth, A = k["tear-amplitude"], n = Math.max(3, Math.round(k["teeth-per-width"] * W / 1440)), r = rng(k["tear-seed"]);
    const pts = []; let x = 0;
    for (let i = 0; i <= n; i++) { pts.push([i === n ? W : Math.min(W, x), r() * A]); x += (W / n) * (0.55 + r() * 0.9); if (x > W) x = W; }
    // a second pass adds fine irregularity between teeth
    const edge = []; for (let i = 0; i < pts.length; i++) { edge.push(pts[i]); if (i < pts.length - 1) { const [x1, y1] = pts[i], [x2, y2] = pts[i + 1]; edge.push([(x1 + x2) / 2 + (r() - .5) * 4, (y1 + y2) / 2 + (r() - .5) * A * .6]); } }
    const toPath = (dy) => `M0 -2 L${edge.map(([a, b]) => `${a.toFixed(1)} ${(b + dy).toFixed(1)}`).join(" L")} L${W} -2 Z`;
    svg.setAttribute("width", W); svg.setAttribute("height", A * 2 + 8); svg.setAttribute("viewBox", `0 0 ${W} ${A * 2 + 8}`);
    const two = k["tear-layers"] === "two", u = k["underside-colour"];
    const flecks = two ? Array.from({ length: Math.round(n * 1.6) }, () => { const fx = r() * W, fy = A * (.7 + r() * .9) + 3; return `<circle cx="${fx.toFixed(1)}" cy="${fy.toFixed(1)}" r="${(0.5 + r() * 1.3).toFixed(1)}" fill="${u}" opacity="${(.5 + r() * .5).toFixed(2)}"/>`; }).join("") : "";
    svg.innerHTML = (two ? `<path d="${toPath(3.5)}" fill="${u}" opacity=".95"/>` : "") + `<path d="${toPath(0)}" fill="${k["ink-colour"]}"/>` + flecks;
  }
  function style() {
    const s = el.style; s.setProperty("--tpcb-h", k["bar-height"] + "px"); s.setProperty("--tpcb-ink", k["ink-colour"]); s.setProperty("--tpcb-type", k["type-colour"]); s.setProperty("--tpcb-cta", k["cta-colour"]);
    s.setProperty("--tpcb-safe", k["safe-area"] ? "env(safe-area-inset-top, 0px)" : "0px");
  }
  function watch() {
    io?.disconnect(); tint = null;
    if (!k["section-tint"]) { tear(); return; }
    io = new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) { const c = getComputedStyle(e.target).getPropertyValue("--tear-tint") || e.target.dataset.tearTint; if (c && c.trim() && c.trim() !== tint) { tint = c.trim(); k["underside-colour"] = tint; tear(); } } }, { rootMargin: `-${k["bar-height"]}px 0px -80% 0px` });
    document.querySelectorAll(k.sections).forEach(s => io.observe(s));
  }
  const ownUnderside = k["underside-colour"];
  function all() { style(); content(); tear(); watch(); }
  all();
  ro = new ResizeObserver(() => tear()); ro.observe(document.documentElement);
  requestAnimationFrame(() => requestAnimationFrame(() => { el.dataset.in = "1"; }));
  return {
    el,
    update(next) { Object.assign(k, next); if ("underside-colour" in next && !k["section-tint"]) { /* explicit */ } all(); },
    destroy() { io?.disconnect(); ro.disconnect(); el.remove(); },
  };
}
