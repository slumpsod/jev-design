// library/features/tracked-line-word-stagger/feature.js
//
// A line of words assembles piece by piece over whatever is behind it. Pieces can rise, come out of blur, drop in from
// wide tracking, or be typed; they wait for the fonts and, if you like, for an event (a scene that has finished loading).
// Screen readers get the sentence whole. No library. Described in library/sources/sites/rolfjensen.yaml (study only).
import { reducedMotion } from "../../demo-kit/kit.js";

export const defaults = {
  "lines": [],                       // strings; empty keeps the host's own text
  "split": "word",                   // word | char | line
  "arrival": "rise",                 // rise | blur | track | mask | type | fall
  "size": 17, "weight": 400, "font": "inherit", "tracking": 0, "case": "none", "line-height": 1.5, "colour": "inherit",
  "duration": 0.9, "stagger": 0.07, "offset": 14, "blur": 12, "track-from": 0.8,
  "order": "forward",                // forward | backward | centre-out | random
  "start": "in-view",                // in-view | event | now | manual
  "start-event": "hero:ready", "delay": 0, "max-wait": 3,
  "leave": false,                    // goes again when it leaves the window
  "line-pause": 0.12,
  "rotate-every": 0,                 // s; with more than one group (lines separated by "|"), changes to the next one
};
export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs }, host = root && root.nodeType === 1 ? root : document.body, own = host.textContent.trim().split(/\n+/).map(s => s.trim()).filter(Boolean), box = document.createElement("div"), ac = new AbortController(); box.className = "tracked-line"; host.textContent = ""; host.append(box); let anims = [], sig = "", gi = 0, timer = 0, rot = 0, shown = false, started = false, dead = false, io = null;
  const groups = () => { const L = k.lines.length ? k.lines : own, g = [[]]; L.forEach(s => s === "|" ? g.push([]) : g.at(-1).push(s)); return g; };
  function build() { const G = groups(), L = G[gi % G.length], s = JSON.stringify([L, k.split]); if (s === sig) return; sig = s; box.replaceChildren(...L.map(t => { const p = document.createElement("p"), sr = document.createElement("span"), vis = document.createElement("span"); sr.className = "tracked-sr"; sr.textContent = t; vis.setAttribute("aria-hidden", "true"); vis.className = "tracked-vis"; (k.split === "line" ? [t] : t.split(" ")).forEach((w, i) => { if (i) vis.append(" "); const word = document.createElement("span"); word.className = "tracked-word"; (k.split === "char" ? [...w] : [w]).forEach(c => { const a = document.createElement("span"), b = document.createElement("span"); a.className = "tracked-clip"; b.className = "tracked-bit"; b.textContent = c; a.append(b); word.append(a); }); vis.append(word); }); p.append(sr, vis); return p; })); }
  function style() { const S = box.style; S.setProperty("--tl-s", `clamp(${Math.min(16, k.size)}px, ${(k.size / 14.4).toFixed(3)}vw, ${k.size * 1.4}px)`); S.setProperty("--tl-w", k.weight); S.setProperty("--tl-f", k.font); S.setProperty("--tl-t", k.tracking + "em"); S.setProperty("--tl-lh", k["line-height"]); S.color = k.colour; S.textTransform = k.case; box.classList.toggle("is-mask", k.arrival === "mask"); }
  const FROM = () => ({ rise: { opacity: 0, translate: `0 ${k.offset}px` }, fall: { opacity: 0, translate: `0 ${-k.offset * 2}px`, rotate: "-8deg" }, blur: { opacity: 0, filter: `blur(${k.blur}px)`, scale: 1.1 }, track: { opacity: 0, letterSpacing: k["track-from"] + "em" }, mask: { translate: "0 110%" }, type: { opacity: 0 } })[k.arrival] || { opacity: 0 };
  function play(out) { anims.forEach(a => a.cancel()); anims = []; box.style.visibility = "visible"; const lines = [...box.children]; let base = 0; lines.forEach(p => { const b = [...p.querySelectorAll(".tracked-bit")], n = b.length, idx = i => k.order === "backward" ? n - 1 - i : k.order === "centre-out" ? Math.abs(i - (n - 1) / 2) : k.order === "random" ? ((i * 7919) % n) : i; b.forEach((e, i) => { const f = FROM(), to = { opacity: 1, translate: "0 0", filter: "blur(0px)", scale: 1, rotate: "0deg", letterSpacing: k.tracking + "em" }, t = Object.fromEntries(Object.keys(f).map(q => [q, to[q]])), dl = base + idx(i) * k.stagger; anims.push(e.animate(reducedMotion ? [{ opacity: out ? 1 : 0 }, { opacity: out ? 0 : 1 }] : out ? [t, k.arrival === "mask" ? { translate: "0 -110%" } : f] : [f, t], { duration: k.arrival === "type" ? 1 : (reducedMotion ? .3 : out ? k.duration * .5 : k.duration) * 1000, delay: (reducedMotion ? 0 : out ? dl * .4 : dl) * 1000, easing: out ? "cubic-bezier(.5,0,.9,.4)" : "cubic-bezier(.16,1,.3,1)", fill: "both" })); }); base += n * k.stagger * .55 + k["line-pause"]; }); shown = !out; return Promise.all(anims.map(a => a.finished)).catch(() => {}); }
  function begin() { if (started || dead) return; started = true; clearTimeout(timer); timer = setTimeout(() => { if (!dead) { play(false); spin(); } }, k.delay * 1000); } function spin() { clearInterval(rot); if (k["rotate-every"] > 0 && groups().length > 1) rot = setInterval(async () => { if (document.hidden) return; await play(true); if (dead) return; gi++; build(); play(false); }, Math.max(1, k["rotate-every"]) * 1000); }
  async function arm() { started = false; box.style.visibility = "hidden"; clearTimeout(timer); io?.disconnect(); await document.fonts.ready; if (dead) return; if (k.start === "now") begin(); else if (k.start === "event") { document.addEventListener(k["start-event"], begin, { signal: ac.signal, once: true }); timer = setTimeout(begin, k["max-wait"] * 1000); } else if (k.start === "in-view") { io = new IntersectionObserver(e => { if (e[0].isIntersecting) { if (!started) begin(); else if (!shown) play(false); } else if (k.leave && shown) play(true); }, { threshold: .3 }); io.observe(box); } }
  build(); style(); arm();
  return { update(n) { Object.assign(k, n); build(); style(); arm(); }, play: () => { started = true; return play(false); }, out: () => play(true), destroy() { dead = true; clearTimeout(timer); clearInterval(rot); ac.abort(); io?.disconnect(); anims.forEach(a => a.cancel()); box.remove(); host.textContent = own.join("\n"); } };
}
