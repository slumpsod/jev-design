// library/features/scheme-swatch-token-swap/feature.js
// A small round control opens a row of colour chips; picking one redeclares a block of custom properties on the root
// (--ground, --ink, --plate, --plate-ink, --accent-1..4), so the ground, the chrome and any artwork whose fills read
// those tokens change in one beat. It announces the change as a "jev:scheme" event ({index, name, alternate}) so
// layers that cannot read tokens (an image, a dust field) can adjust too. Optional memory in localStorage.
// No library; code ours (studied: fr-juicylads).

export const defaults = {
  schemes: [
    { name: "Night", ground: "#000000", ink: "#ffffff", plate: "#ffffff", "plate-ink": "#000000", accents: ["#fb1825", "#fbf002", "#053a96", "#6f8f1c"] },
    { name: "Paper", ground: "#f4f1ea", ink: "#0c0c0c", plate: "#0c0c0c", "plate-ink": "#f4f1ea", accents: ["#fb1825", "#fbf002", "#053a96", "#6f8f1c"] },
  ],
  "control-shape": "disc", "control-size": 40, "control-place": "top-right", // disc | square | pill ; top-right | top-left | bottom-right | bottom-left | inline
  "open-on": "click", "chip-size": 22, "chip-gap": 10, "chip-label": "name", // click | hover ; name | none
  "swap-time": 180, "swap-mode": "colour-fade", "prefers-default": false, remember: "none", "remember-key": "jev-scheme", "current-marker": true, // colour-fade | snap ; none | local-storage
};

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs }, host = root?.nodeType === 1 ? root : document.body, css = document.createElement("style"), rootEl = document.documentElement;
  document.head.append(css);
  const wrap = document.createElement("div"); wrap.className = "sst";
  wrap.innerHTML = `<button type="button" class="sst-btn" aria-haspopup="true" aria-expanded="false" aria-label="Colour scheme"><span class="sst-sw"></span></button><div class="sst-menu" role="menu" hidden></div>`;
  host.append(wrap);
  const btn = wrap.querySelector(".sst-btn"), menu = wrap.querySelector(".sst-menu");
  let cur = 0;
  const saved = k.remember === "local-storage" ? +localStorage.getItem(k["remember-key"]) : NaN;
  if (Number.isFinite(saved) && k.schemes[saved]) cur = saved; else if (k["prefers-default"] && matchMedia("(prefers-color-scheme: light)").matches && k.schemes[1]) cur = 1;
  function tokens(s) { return `--ground:${s.ground};--ink:${s.ink};--plate:${s.plate};--plate-ink:${s["plate-ink"]};${(s.accents || []).map((a, i) => `--accent-${i + 1}:${a};`).join("")}`; }
  function apply(i, announce = true) {
    cur = i; const s = k.schemes[i];
    if (k["swap-mode"] === "colour-fade" && announce) { rootEl.classList.add("sst-fade"); clearTimeout(apply.t); apply.t = setTimeout(() => rootEl.classList.remove("sst-fade"), k["swap-time"] + 60); }
    tokens(s).split(";").filter(Boolean).forEach((d) => { const [n, v] = d.split(":"); rootEl.style.setProperty(n, v); }); rootEl.dataset.scheme = s.name.toLowerCase();
    menu.querySelectorAll("[role=menuitemradio]").forEach((b, j) => b.setAttribute("aria-checked", j === i));
    btn.querySelector(".sst-sw").style.background = `conic-gradient(${s.ground} 0 50%, ${s.ink} 0)`;
    if (k.remember === "local-storage") try { localStorage.setItem(k["remember-key"], i); } catch {}
    if (announce) document.dispatchEvent(new CustomEvent("jev:scheme", { detail: { index: i, name: s.name, alternate: i !== 0 } }));
  }
  function build() {
    menu.innerHTML = k.schemes.map((s, i) => `<button type="button" role="menuitemradio" aria-checked="false" data-i="${i}"><i style="background:${s.ground};box-shadow:inset 0 0 0 2px ${s.ink}"></i>${k["chip-label"] === "none" ? `<span class="sst-sr">${s.name}</span>` : s.name}</button>`).join("");
  }
  function style() {
    const S = k["control-size"], pl = { "top-right": "position:fixed;top:max(12px,1.3vw);right:max(12px,1.3vw)", "top-left": "position:fixed;top:max(12px,1.3vw);left:max(12px,1.3vw)", "bottom-right": "position:fixed;bottom:max(12px,1.3vw);right:max(12px,1.3vw)", "bottom-left": "position:fixed;bottom:max(12px,1.3vw);left:max(12px,1.3vw)", inline: "position:relative" }[k["control-place"]];
    const rad = { disc: "50%", square: "8px", pill: "999px" }[k["control-shape"]];
    css.textContent = `.sst{${pl};z-index:40}.sst-btn{display:grid;place-items:center;width:${k["control-shape"] === "pill" ? S * 1.8 : S}px;height:${S}px;padding:0;border:2px solid var(--plate,#fff);border-radius:${rad};background:var(--ground,#000);cursor:pointer}
.sst-btn::before{content:"";position:absolute;inset:-4px}.sst-sw{width:56%;height:56%;border-radius:${rad}}
.sst-menu{position:absolute;top:calc(100% + 8px);${k["control-place"].endsWith("left") ? "left:0" : "right:0"};display:flex;flex-direction:column;gap:${k["chip-gap"]}px;padding:10px 12px;border-radius:14px;background:var(--plate,#fff);color:var(--plate-ink,#000);font:600 14px/1 inherit;box-shadow:0 10px 30px rgba(0,0,0,.3)}.sst-menu[hidden]{display:none}
.sst-menu button{display:flex;align-items:center;gap:10px;min-height:28px;padding:0;border:0;background:none;color:inherit;font:inherit;cursor:pointer;white-space:nowrap}
.sst-menu i{flex:none;width:${k["chip-size"]}px;height:${k["chip-size"]}px;border-radius:50%}
${k["current-marker"] ? `.sst-menu [aria-checked=true]::after{content:"";width:6px;height:6px;border-radius:50%;background:currentColor;margin-left:auto}` : ""}
.sst-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
html.sst-fade,html.sst-fade *{transition:background-color ${k["swap-time"]}ms,color ${k["swap-time"]}ms,fill ${k["swap-time"]}ms,stroke ${k["swap-time"]}ms,border-color ${k["swap-time"]}ms!important}
@media (prefers-reduced-motion:reduce){html.sst-fade,html.sst-fade *{transition:none!important}}`;
  }
  const open = (v) => { menu.hidden = !v; btn.setAttribute("aria-expanded", v); };
  btn.addEventListener("click", () => open(menu.hidden));
  wrap.addEventListener("pointerenter", () => k["open-on"] === "hover" && open(true)); wrap.addEventListener("pointerleave", () => k["open-on"] === "hover" && open(false));
  menu.addEventListener("click", (e) => { const b = e.target.closest("[data-i]"); if (b) { apply(+b.dataset.i); open(false); btn.focus(); } });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !menu.hidden) { open(false); btn.focus(); } });
  document.addEventListener("pointerdown", (e) => { if (!wrap.contains(e.target)) open(false); });
  build(); style(); apply(cur, cur !== 0);
  return { ok: true, el: wrap, get index() { return cur; }, pick(i) { apply(i); }, open, update(n) { Object.assign(k, n); build(); style(); apply(Math.min(cur, k.schemes.length - 1), false); }, destroy() { wrap.remove(); css.remove(); } };
}
