// library/features/scene-chip-radio-switcher/feature.js
// A small pill of radio chips that switches the page between named scenes (here Basic, Glow, Orbit). The chosen chip
// sits on a dark plate that slides between options; arrow keys move along the group, the choice is announced and
// written as data-scene on the target, and a "scene:change" event lets each scene's own code start or pause.
// No library; code ours (studied: fr-foldfolio).

export const defaults = {
  options: "Basic, Glow, Orbit", "default-scene": "Basic", target: null, corner: "top-right", "plate-fill": "#111111", "unselected-tone": "#4c4c4f", // corner: top-right | top-left | inline
  "pill-height": 40, "min-hit-area": 44, keyboard: true, announce: true, "swap-time": 0.3, persist: "none", "hover-grow": 1.06, ground: "#ffffff", // none | session
};

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs }, ac = new AbortController(), css = document.createElement("style"), id = "scr" + Math.random().toString(36).slice(2, 6), target = k.target || document.documentElement;
  document.head.append(css); const g = document.createElement("div"); g.className = id; g.setAttribute("role", "radiogroup"); g.setAttribute("aria-label", "Scene"); root.append(g);
  const live = document.createElement("span"); live.setAttribute("aria-live", "polite"); live.style.cssText = "position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)"; root.append(live);
  let opts = [], cur = 0;
  function build() { opts = String(k.options).split(",").map((s) => s.trim()).filter(Boolean); const saved = k.persist === "session" && sessionStorage.getItem("jev-scene"); cur = Math.max(0, opts.indexOf(saved || k["default-scene"]));
    g.innerHTML = `<i class="plate" aria-hidden="true"></i>` + opts.map((o, i) => `<button type="button" role="radio" aria-checked="${i === cur}" tabindex="${i === cur ? 0 : -1}">${o}</button>`).join(""); }
  function style() { const h = k["pill-height"], pad = Math.max(0, (k["min-hit-area"] - h) / 2), pos = k.corner === "top-right" ? "position:absolute;top:16px;right:16px;" : k.corner === "top-left" ? "position:absolute;top:16px;left:16px;" : "position:relative;";
    css.textContent = `.${id}{${pos}display:inline-flex;gap:2px;padding:4px;border-radius:${h}px;background:${k.ground};z-index:50;font:500 12px/1 inherit;font-size:12px;box-shadow:0 1px 2px rgba(0,0,0,.06)}.${id} button{position:relative;z-index:1;height:${h - 8}px;padding:0 12px;border:0;border-radius:${h}px;background:none;color:${k["unselected-tone"]};font:inherit;cursor:pointer;transition:color ${k["swap-time"]}s,scale .2s;margin:-${pad}px 0;padding-block:${pad}px;box-sizing:content-box}
.${id} button[aria-checked="true"]{color:#fff}.${id} button:hover{scale:${k["hover-grow"]}}.${id} .plate{position:absolute;top:4px;bottom:4px;border-radius:${h}px;background:${k["plate-fill"]};transition:left ${k["swap-time"]}s cubic-bezier(.3,1.2,.5,1),width ${k["swap-time"]}s}`; }
  function select(i, focus) { cur = i; const bs = [...g.querySelectorAll("button")]; bs.forEach((b, j) => { b.setAttribute("aria-checked", String(j === i)); b.tabIndex = j === i ? 0 : -1; }); const b = bs[i], pl = g.querySelector(".plate"); pl.style.left = b.offsetLeft + "px"; pl.style.width = b.offsetWidth + "px"; if (focus) b.focus();
    const name = opts[i]; target.dataset.scene = name.toLowerCase(); if (k.persist === "session") sessionStorage.setItem("jev-scene", name); if (k.announce) live.textContent = name + " scene"; root.dispatchEvent(new CustomEvent("scene:change", { bubbles: true, detail: { index: i, name: name.toLowerCase() } })); }
  g.addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) select([...g.querySelectorAll("button")].indexOf(b)); }, { signal: ac.signal });
  if (k.keyboard) g.addEventListener("keydown", (e) => { const d = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0; if (d) { e.preventDefault(); select((cur + d + opts.length) % opts.length, true); } }, { signal: ac.signal });
  style(); build(); requestAnimationFrame(() => select(cur)); document.fonts?.ready.then(() => select(cur));
  return { ok: true, get scene() { return opts[cur].toLowerCase(); }, select, update(n) { Object.assign(k, n); style(); build(); select(cur); }, destroy() { ac.abort(); g.remove(); live.remove(); css.remove(); } };
}
