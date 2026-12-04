// library/features/hover-asset-warm-cache/feature.js
// Posters until you point. A card's clip gets its src only when the pointer (or keyboard focus) arrives, plays muted
// and fades in over the poster, and is torn down (pause, removeAttribute src, load) when the pointer leaves, so a
// grid of fifty cards costs fifty stills. warm(url) fetches and decodes a picture or primes a clip ahead of a panel
// that will show it, and keeps a small budget of warmed assets. No library; code ours (studied: motionsites).
import { reducedMotion } from "../../demo-kit/kit.js";

export const defaults = {
  targets: "[data-clip]",            // elements carrying data-clip; the clip is laid over their first <img>'s box
  "gate-on": "pointer",              // pointer (hover-capable devices only) | any (focus as well) | none
  "preload-level": "auto",           // metadata | auto
  "crossfade-ms": 300, "enter-delay": 60, // ms the pointer must stay before the clip is attached
  "detach-on-leave": true,
  "warm-budget": 8, "evict-after": 60, // warmed assets kept, s before a warmed asset is dropped
  enabled: true,
};

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs }, scope = root?.nodeType === 1 ? root : document, ac = new AbortController(), warmed = new Map(), live = new Map();
  const canHover = matchMedia("(hover: hover)").matches;
  function attach(t) {
    if (!k.enabled || reducedMotion || live.has(t)) return; const url = t.dataset.clip, box = t.querySelector("img")?.parentElement || t; if (!url) return;
    const v = document.createElement("video"); Object.assign(v, { muted: true, loop: true, playsInline: true, preload: k["preload-level"] }); v.setAttribute("muted", ""); v.style.transition = `opacity ${k["crossfade-ms"]}ms`; v.className = "hawc-clip"; v.setAttribute("aria-hidden", "true");
    v.src = url; box.append(v); live.set(t, v); v.play().then(() => v.classList.add("on")).catch(() => {}); v.addEventListener("playing", () => v.classList.add("on"), { once: true });
  }
  function detach(t) { const v = live.get(t); if (!v) return; live.delete(t); v.classList.remove("on"); setTimeout(() => { v.pause(); v.removeAttribute("src"); v.load(); v.remove(); }, k["crossfade-ms"]); }
  let timer = 0;
  const over = (e) => { const t = e.target.closest?.(k.targets); if (!t || !scope.contains(t)) return; if (k["gate-on"] === "none" || (k["gate-on"] === "pointer" && !canHover && e.type !== "focusin")) return; if (e.type === "focusin" && k["gate-on"] === "pointer") return; clearTimeout(timer); timer = setTimeout(() => attach(t), k["enter-delay"]); };
  const out = (e) => { const t = e.target.closest?.(k.targets); if (!t || (e.relatedTarget && t.contains(e.relatedTarget))) return; clearTimeout(timer); if (k["detach-on-leave"]) detach(t); };
  scope.addEventListener("mouseover", over, { signal: ac.signal }); scope.addEventListener("mouseout", out, { signal: ac.signal });
  scope.addEventListener("focusin", over, { signal: ac.signal }); scope.addEventListener("focusout", out, { signal: ac.signal });
  function warm(url) {
    if (!url || warmed.has(url)) { warmed.get(url) && (warmed.get(url).at = performance.now()); return warmed.get(url)?.p; }
    let p; if (/\.(mp4|webm|m3u8)(\?|$)/i.test(url)) { const v = document.createElement("video"); v.muted = true; v.preload = "auto"; v.src = url; p = new Promise((r) => { v.oncanplay = () => r(v); v.onerror = () => r(null); }); warmed.set(url, { el: v, p, at: performance.now() }); }
    else { const i = new Image(); i.src = url; p = i.decode().then(() => i).catch(() => null); warmed.set(url, { el: i, p, at: performance.now() }); }
    if (warmed.size > k["warm-budget"]) { const old = [...warmed.entries()].sort((a, b) => a[1].at - b[1].at)[0]; warmed.delete(old[0]); }
    return p;
  }
  const sweep = setInterval(() => { const now = performance.now(); for (const [u, w] of warmed) if (now - w.at > k["evict-after"] * 1000) warmed.delete(u); }, 5000);
  return { ok: true, warm, attach, detach, get live() { return live.size; }, update(n) { Object.assign(k, n); }, destroy() { ac.abort(); clearInterval(sweep); for (const t of [...live.keys()]) detach(t); warmed.clear(); } };
}
