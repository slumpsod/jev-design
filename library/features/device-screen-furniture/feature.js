// library/features/device-screen-furniture/feature.js
// The small furniture that makes a screen read as a phone: a lock screen (a big live time, one identity line, a
// portrait, notification rows, a hint pill between two glyphs), a status strip (time, network, battery), a floating
// in-screen nav pill with the current item on a plate, and a closing call screen (name, subject, round portrait, a
// slide-to-talk track that opens the contact link when dragged home, and the handle in mono). One mount per part.
// Status ink follows --ink-left / --ink-right when sampled-artwork-contrast sets them. No library; code ours
// (studied: fr-foldfolio).

export const defaults = {
  part: "lock", "time-mode": "live", "time-format": "24h", time: "14:32", "role-line": "", portrait: "", rows: [], // lock | status | nav | call ; live | fixed
  "row-title-size": 14, "hint-label": "Scroll to unfold", "social-glyphs": "instagram, x", network: "5G", "nav-items": "Home, Work, Archive, About, Contact", current: 0,
  name: "", subject: "", handle: "", href: "", "slide-label": "slide to talk", "ui-size": 13, "ui-weight": 600, "ui-tracking": -0.01, "display-face": "inherit", "mono-face": "ui-monospace, monospace",
};
const GLYPH = { instagram: '<svg viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="16" rx="5" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="12" cy="12" r="3.6" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="16.8" cy="7.2" r="1.1" fill="currentColor"/></svg>', x: '<svg viewBox="0 0 24 24"><path d="M5 5l14 14M19 5L5 19" stroke="currentColor" stroke-width="2"/></svg>', dribbble: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>' };
let sheet = null;

export async function mount(el, knobs = {}) {
  const k = { ...defaults, ...knobs }, ac = new AbortController(), esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  if (!sheet) { sheet = document.createElement("style"); sheet.textContent = `.dsf{position:absolute;inset:0;font-weight:var(--dsf-w,600);font-size:var(--dsf-s,13px);letter-spacing:var(--dsf-t,-.01em);line-height:1.1}
.dsf-lock{isolation:isolate;display:flex;flex-direction:column;align-items:center;text-align:center;color:#111}.dsf-time{margin:5% 0 0;font:900 clamp(48px,9vw,128px)/.9 var(--dsf-d);letter-spacing:-.02em}.dsf-role{margin:2.5% 0 0;font-weight:500}
.dsf-por{position:absolute;inset:0;z-index:-1;background:center 30%/cover no-repeat}.dsf-rows{position:absolute;left:5%;right:5%;bottom:18%;display:grid;gap:8px}.dsf-row{display:flex;align-items:center;gap:10px;padding:8px 10px;border-radius:14px;background:rgba(245,245,245,.82);backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);text-align:left}
.dsf-row i{flex:none;width:32px;height:32px;border-radius:8px;background:var(--c,#d33)}.dsf-row b{display:block;font-weight:600;font-size:var(--dsf-rt,14px)}.dsf-row small{display:block;margin-top:3px;font:500 10px var(--dsf-m);letter-spacing:.06em;text-transform:uppercase;opacity:.75}
.dsf-bot{position:absolute;left:5%;right:5%;bottom:4.5%;display:flex;align-items:center;justify-content:space-between}.dsf-g{display:grid;place-items:center;width:44px;height:44px;border-radius:50%;background:rgba(245,245,245,.85);color:#111}.dsf-g svg{width:20px}.dsf-hint{padding:8px 14px;border-radius:20px;background:rgba(245,245,245,.85);color:#111;font-weight:500;border:0;font:inherit;cursor:pointer}
.dsf-status{inset:0 0 auto;height:40px;display:flex;align-items:center;justify-content:space-between;padding:0 22px;pointer-events:none;z-index:6}.dsf-status span{color:var(--ink-left,#fff);transition:color .3s}.dsf-status span+span{color:var(--ink-right,#fff);display:flex;align-items:center;gap:6px}.dsf-bat{width:22px;height:11px;border:1.5px solid currentColor;border-radius:3px;position:relative}.dsf-bat::after{content:"";position:absolute;inset:1.5px 4px 1.5px 1.5px;background:currentColor;border-radius:1px}
.dsf-nav{inset:auto 0 4% 0;display:flex;justify-content:center;z-index:6;pointer-events:none}.dsf-nav nav{display:flex;gap:2px;padding:4px;border-radius:22px;background:rgba(40,40,40,.55);backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);pointer-events:auto}.dsf-nav a{padding:7px 11px;border-radius:18px;color:#fff;font-weight:500}.dsf-nav a.on{background:#fff;color:#111}
.dsf-call{display:flex;flex-direction:column;align-items:center;background:#111;color:#fff;text-align:center}.dsf-call h2{margin:9% 0 0;font:900 clamp(40px,5vw,72px)/.9 var(--dsf-d);text-transform:uppercase;letter-spacing:-.01em}.dsf-call p{margin:10px 0 0;color:#f6c77a;font-weight:500}.dsf-av{width:30%;aspect-ratio:1;margin-top:9%;border-radius:50%;background:#fff center/cover no-repeat}
.dsf-track{position:absolute;left:6%;right:6%;bottom:12%;height:58px;border-radius:30px;background:#2a2a2a;display:grid;place-items:center;color:#ddd;font-weight:500;touch-action:none}.dsf-knob{position:absolute;left:4px;top:4px;width:50px;height:50px;border-radius:50%;background:#2fbf4f;display:grid;place-items:center;cursor:grab}.dsf-knob svg{width:20px}.dsf-handle{position:absolute;bottom:5%;left:0;right:0;font:500 11px var(--dsf-m);letter-spacing:.08em;text-transform:uppercase}`; document.head.append(sheet); }
  const root = document.createElement("div"); root.className = "dsf dsf-" + k.part; root.style.cssText = `--dsf-w:${k["ui-weight"]};--dsf-s:${k["ui-size"]}px;--dsf-t:${k["ui-tracking"]}em;--dsf-rt:${k["row-title-size"]}px;--dsf-d:${k["display-face"]};--dsf-m:${k["mono-face"]}`; el.append(root);
  const now = () => { if (k["time-mode"] === "fixed") return k.time; const d = new Date(); let h = d.getHours(); if (k["time-format"] === "12h") h = h % 12 || 12; return `${String(h).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };
  let timer = 0;
  function build() {
    const g = String(k["social-glyphs"]).split(",").map((s) => s.trim());
    if (k.part === "lock") root.innerHTML = `${k.portrait ? `<div class="dsf-por" style="background-image:url('${esc(k.portrait)}')"></div>` : ""}<p class="dsf-time" data-dsf-time>${now()}</p><p class="dsf-role">${esc(k["role-line"])}</p><div class="dsf-rows">${k.rows.map((r) => `<div class="dsf-row"><i style="--c:${esc(r.colour || "#d33")}${r.src ? `;background:center/cover url('${esc(r.src)}')` : ""}"></i><span><b>${esc(r.title)}</b><small>${esc(r.meta)}</small></span></div>`).join("")}</div><div class="dsf-bot"><a class="dsf-g" href="#" aria-label="${esc(g[0])}">${GLYPH[g[0]] || ""}</a><button class="dsf-hint" type="button" data-unfold-hint>${esc(k["hint-label"])}</button><a class="dsf-g" href="#" aria-label="${esc(g[1])}">${GLYPH[g[1]] || ""}</a></div>`;
    else if (k.part === "status") root.innerHTML = `<span data-dsf-time>${now()}</span><span>${esc(k.network)}<i class="dsf-bat" aria-hidden="true"></i></span>`;
    else if (k.part === "nav") root.innerHTML = `<nav aria-label="Screen">${String(k["nav-items"]).split(",").map((s, i) => `<a href="#" class="${i === k.current ? "on" : ""}">${esc(s.trim())}</a>`).join("")}</nav>`;
    else root.innerHTML = `<h2>${esc(k.name)}</h2><p>${esc(k.subject)}</p><div class="dsf-av" style="background-image:url('${esc(k.portrait)}')"></div><div class="dsf-track"><span>${esc(k["slide-label"])}</span><a class="dsf-knob" href="${esc(k.href || "#")}" aria-label="${esc(k["slide-label"])}"><svg viewBox="0 0 24 24"><path d="M6.5 4.5l3 3-2 2a12 12 0 0 0 7 7l2-2 3 3-2.5 2.5C10 19 5 14 4 7z" fill="#fff"/></svg></a></div><p class="dsf-handle">${esc(k.handle)}</p>`;
    clearInterval(timer); timer = setInterval(() => root.querySelectorAll("[data-dsf-time]").forEach((t) => (t.textContent = now())), 10000);
    const knob = root.querySelector(".dsf-knob"); if (knob) { const tr = knob.parentElement; let d = null;
      knob.addEventListener("pointerdown", (e) => { d = { x: e.clientX }; knob.setPointerCapture(e.pointerId); e.preventDefault(); }, { signal: ac.signal });
      knob.addEventListener("pointermove", (e) => { if (!d) return; const max = tr.clientWidth - knob.offsetWidth - 8, x = Math.max(0, Math.min(max, e.clientX - d.x)); knob.style.transform = `translateX(${x}px)`; d.at = x / max; }, { signal: ac.signal });
      knob.addEventListener("pointerup", () => { if (d?.at > .92 && k.href) location.href = k.href; d = null; knob.style.transition = "transform .3s"; knob.style.transform = ""; setTimeout(() => (knob.style.transition = ""), 300); }, { signal: ac.signal });
      knob.addEventListener("click", (e) => { if (d === null && e.detail !== 0) e.preventDefault(); }, { signal: ac.signal }); }
  }
  build();
  return { ok: true, el: root, update(n) { Object.assign(k, n); build(); }, setCurrent(i) { k.current = i; root.querySelectorAll(".dsf-nav a, nav a").forEach((a, j) => a.classList.toggle("on", j === i)); }, destroy() { ac.abort(); clearInterval(timer); root.remove(); } };
}
