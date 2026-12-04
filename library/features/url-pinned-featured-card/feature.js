// library/features/url-pinned-featured-card/feature.js
// The address picks the subject. A search parameter names one row of the inventory; that row is drawn out of the grid
// full-size - a large preview panel (contained, not cropped) and a narrow column docked at the right with its name,
// category, one solid pill, a row of small icon buttons and a bottom pill. Picking any card writes its id back to the
// same parameter (replaceState by default), so a link always names exactly the item on show. Back/forward follow.
// No library; code ours (studied: motionsites).

export const defaults = {
  items: [],                         // [{ id, title, category, poster, clip?, render?(el, item) }]
  "param-name": "item",
  "fallback-pin": "first",           // first | none
  "write-back": true, "history-mode": "replace", // replace | push
  "featured-fit": "contain",         // contain | cover
  "panel-fill": "#1d1d1d", "frame-fill": "#151515", "max-preview-height": 78, // vh
  "sidebar-width": 320, radius: 16,
  "pill-label": "Get it", "bottom-pill": "Customise", "icon-buttons": [], // [{ label, icon (svg), badge? }]
  "back-button": true, scroll: "smooth", // where a pick scrolls: smooth | instant | none
};

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs }, host = root?.nodeType === 1 ? root : document.body, subs = new Set(), ac = new AbortController();
  const el = document.createElement("section"); el.className = "upf"; el.setAttribute("aria-label", "Featured"); host.append(el);
  const css = document.createElement("style"); document.head.append(css);
  function style() { css.textContent = `.upf{display:grid;grid-template-columns:1fr ${k["sidebar-width"]}px;gap:16px;padding:16px;border:1px solid #2a2a2a;border-radius:${k.radius + 8}px;background:${k["frame-fill"]}}
.upf-pv{position:relative;border-radius:${k.radius}px;overflow:hidden;background:${k["panel-fill"]};height:min(${k["max-preview-height"]}vh,calc((100vw - ${k["sidebar-width"] + 80}px)*.5625));display:grid;place-items:center}
.upf-pv>img,.upf-pv>video{width:100%;height:100%;object-fit:${k["featured-fit"]};display:block}.upf-pv>.upf-art{position:absolute;inset:0}
.upf-back{position:absolute;left:12px;top:12px;z-index:5;width:40px;height:40px;border:0;border-radius:50%;background:rgba(20,20,20,.85);color:#fff;display:grid;place-items:center;cursor:pointer}.upf-back svg{width:18px}
.upf-side{display:flex;flex-direction:column;gap:10px;padding:6px 2px}.upf-side h2{margin:0;font-size:20px;font-weight:700;letter-spacing:-.01em}.upf-cat{margin:-6px 0 14px;color:#a3a3a3;font-size:14px}
.upf-pill{display:flex;align-items:center;justify-content:center;gap:8px;height:44px;border:0;border-radius:999px;background:#f5f5f5;color:#121212;font-weight:600;font-size:14px;cursor:pointer}
.upf-icons{display:grid;grid-template-columns:repeat(4,1fr);gap:4px;margin-top:8px}.upf-icons button{position:relative;display:grid;justify-items:center;gap:6px;padding:8px 0;border:0;border-radius:10px;background:none;color:#f5f5f5;font-weight:500;font-size:12px;cursor:pointer}.upf-icons button:hover{background:#222}.upf-icons svg{width:18px;height:18px}.upf-icons i{position:absolute;right:6px;top:0;padding:1px 4px;border-radius:4px;background:#303030;color:#a3a3a3;font:500 9px inherit;font-style:normal}
.upf-bottom{margin-top:auto;background:#222;color:#f5f5f5;justify-content:flex-start;padding:0 18px}
@media (max-width:860px){.upf{grid-template-columns:1fr}.upf-pv{height:auto;aspect-ratio:16/10}}`; }
  const param = () => new URLSearchParams(location.search).get(k["param-name"]);
  let cur = null;
  function show(id, { write = false, from = "load" } = {}) {
    const it = k.items.find((x) => x.id === id) || (k["fallback-pin"] === "first" ? k.items[0] : null); if (!it) { el.hidden = true; return; } el.hidden = false; cur = it;
    el.innerHTML = `<div class="upf-pv">${k["back-button"] ? `<button type="button" class="upf-back" aria-label="Back to the shelf"><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M16 10H4M9 5l-5 5 5 5"/></svg></button>` : ""}</div>
<aside class="upf-side"><h2>${it.title}</h2><p class="upf-cat">${it.category || ""}</p><button type="button" class="upf-pill" data-act="primary">${k["pill-label"]}</button>
<div class="upf-icons">${k["icon-buttons"].map((b, i) => `<button type="button" data-act="icon-${i}">${b.icon || ""}<span>${b.label}</span>${b.badge ? `<i>${b.badge}</i>` : ""}</button>`).join("")}</div>${k["bottom-pill"] ? `<button type="button" class="upf-pill upf-bottom" data-act="bottom">${k["bottom-pill"]}</button>` : ""}</aside>`;
    const pv = el.querySelector(".upf-pv");
    if (it.render) { const art = document.createElement("div"); art.className = "upf-art"; pv.prepend(art); it.render(art, it); }
    else { const m = it.clip ? Object.assign(document.createElement("video"), { src: it.clip, poster: it.poster || "", muted: true, loop: true, playsInline: true, autoplay: true }) : Object.assign(new Image(), { src: it.poster, alt: it.title }); pv.prepend(m); }
    if (write && k["write-back"]) { const u = new URL(location.href); u.searchParams.set(k["param-name"], it.id); history[k["history-mode"] === "push" ? "pushState" : "replaceState"]({ upf: it.id }, "", u); }
    if (from === "pick" && k.scroll !== "none") el.scrollIntoView({ behavior: k.scroll === "smooth" ? "smooth" : "instant", block: "start" });
    subs.forEach((f) => f({ item: it, from }));
  }
  el.addEventListener("click", (e) => { const b = e.target.closest("[data-act], .upf-back"); if (!b) return; if (b.classList.contains("upf-back")) { subs.forEach((f) => f({ item: cur, from: "back" })); return; } subs.forEach((f) => f({ item: cur, from: "action", act: b.dataset.act })); }, { signal: ac.signal });
  addEventListener("popstate", () => show(param(), { from: "history" }), { signal: ac.signal });
  style(); show(param());
  return { ok: true, el, get item() { return cur; }, pick(id) { show(id, { write: true, from: "pick" }); }, on(f) { subs.add(f); return () => subs.delete(f); },
    update(n) { Object.assign(k, n); style(); if ("items" in n || "pill-label" in n || "bottom-pill" in n || "icon-buttons" in n || "back-button" in n) show(cur?.id); },
    destroy() { ac.abort(); css.remove(); el.remove(); } };
}
