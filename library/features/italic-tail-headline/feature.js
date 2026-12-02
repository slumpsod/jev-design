// library/features/italic-tail-headline/feature.js
// An oversized display line whose last words turn italic: the roman states, the italic leans out of it. Each line rises
// out of its own mask, the tail last, with its own slant-in; the italic can hang into the gutter, sit on a baseline
// shift, or re-lean while the pointer is over the line. Real text in a real italic cut, one accessible name.
// Our own build of the headings read in library/sources/sites/thibaut.yaml (study only). No library.
import { reducedMotion } from "../../demo-kit/kit.js";

export const defaults = {
  targets: "[data-headline]",        // "hero" or "band"; lines are [data-line] spans, <br>s, or the knob's own
  lines: [],                         // used only when the markup is empty
  "italic-on": "last-word",          // | tail-phrase | first-word | last-line | second-line | alternating-words | none
  "tail-words": 2,
  "size-hero": "clamp(2.4rem, 8vw, 6rem)", "size-band": "clamp(1.9rem, 5vw, 3.4rem)",
  "line-height": 1.1, tracking: -0.015, // em
  face: "",                          // empty = the page's own heading face
  "italic-source": "same-family-italic", // | second-family
  "tail-family": "", "tail-scale": 1, "tail-tracking": 0, "tail-shift": 0, // em, baseline shift of the tail
  "tail-swash": false,               // asks the face for its swash and discretionary forms
  alignment: "centred",              // | left | right
  overhang: false, "overhang-amount": 3, // vw
  "per-breakpoint-copy": [],         // another line set for narrow windows
  arrival: "mask-rise",              // | fade | slant-in | none
  "arrival-seconds": 0.95, "line-stagger": 80, // ms
  "tail-delay": 160,                 // ms the tail waits after its line
  "hover-lean": 0,                   // deg the tail leans further under the pointer
  "colour-role": "ink",              // | accent | split-ink-accent
  "accent-colour": "var(--accent, #0be369)",
  hyphenation: false,
};
const ALIGN = { centred: "center", left: "left", right: "right" };
export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs }, host = root?.nodeType === 1 ? root : document.body, ac = new AbortController();
  const mq = matchMedia("(max-width: 899px)");
  const heads = [...(host.matches(k.targets) ? [host] : []), ...host.querySelectorAll(k.targets)].map(el => ({ el, html: el.innerHTML, style: el.getAttribute("style"), seen: false }));
  function read(h) {
    if (mq.matches && k["per-breakpoint-copy"]?.length && h.el.dataset.headline === "hero") return k["per-breakpoint-copy"];
    const t = document.createElement("div"); t.innerHTML = h.html; const marked = [...t.querySelectorAll("[data-line]")].map(e => e.textContent.trim());
    if (marked.length) return marked;
    const split = h.html.split(/<br\s*\/?>/i).map(s => { const d = document.createElement("div"); d.innerHTML = s; return d.textContent.replace(/\s+/g, " ").trim(); }).filter(Boolean);
    return split.length ? split : k.lines;
  }
  function build(h) {
    const lines = read(h), mode = k["italic-on"], last = lines.length - 1, el = h.el;
    el.textContent = ""; el.setAttribute("aria-label", lines.join(" "));
    h.lines = lines.map((text, li) => {
      const words = text.split(/\s+/), n = words.length, count = Math.min(n, Math.max(1, Math.round(k["tail-words"])));
      const it = i => mode === "none" ? false : mode === "last-word" ? li === last && i === n - 1 : mode === "tail-phrase" ? li === last && i >= n - count : mode === "first-word" ? li === 0 && i === 0 : mode === "last-line" ? li === last : mode === "second-line" ? li === Math.min(1, last) : mode === "alternating-words" ? i % 2 === 1 : false;
      const line = document.createElement("span"); line.className = "ith-line"; line.setAttribute("aria-hidden", "true");
      const inner = document.createElement("span"); inner.className = "ith-inner"; line.append(inner);
      let run = null, kind = null;
      words.forEach((w, i) => { const t = it(i); if (t !== kind) { if (run) inner.append(" "); run = document.createElement(t ? "em" : "span"); if (t) run.className = "ith-tail"; inner.append(run); kind = t; } run.append((run.textContent ? " " : "") + w); });
      el.append(line); return line;
    });
  }
  function style(h) {
    const el = h.el, p = (n, v) => el.style.setProperty(n, v); el.classList.add("italic-tail-headline");
    p("--ith-size", el.dataset.headline === "hero" ? k["size-hero"] : k["size-band"]); p("--ith-lh", k["line-height"]); p("--ith-track", k.tracking + "em"); p("--ith-align", ALIGN[k.alignment] || "left");
    if (k.face) el.style.fontFamily = `"${k.face}", Georgia, serif`; p("--ith-tail-face", k["italic-source"] === "second-family" && k["tail-family"] ? `"${k["tail-family"]}", Georgia, serif` : "inherit");
    p("--ith-tail-scale", k["tail-scale"] + "em"); p("--ith-tail-track", k["tail-tracking"] + "em"); p("--ith-tail-shift", k["tail-shift"] + "em"); p("--ith-hang", k.overhang ? k["overhang-amount"] + "vw" : "0px");
    p("--ith-colour", k["colour-role"] === "accent" ? k["accent-colour"] : "inherit"); p("--ith-tail-colour", k["colour-role"] === "split-ink-accent" ? k["accent-colour"] : "inherit"); p("--ith-lean", -k["hover-lean"] + "deg");
    el.dataset.swash = k["tail-swash"] ? "1" : "0"; el.style.hyphens = k.hyphenation ? "auto" : "manual"; el.dataset.align = k.alignment;
  }
  function arrive(h) {
    h.lines.forEach(l => l.getAnimations({ subtree: true }).forEach(a => a.cancel()));
    if (reducedMotion || k.arrival === "none") return;
    const d = k["arrival-seconds"] * 1000, e = "cubic-bezier(.16,1,.3,1)";
    h.lines.forEach((l, i) => {
      const delay = i * k["line-stagger"], inner = l.firstElementChild, tails = [...l.querySelectorAll(".ith-tail")], rest = [...inner.children].filter(c => !tails.includes(c));
      const from = k.arrival === "fade" ? { opacity: 0 } : k.arrival === "slant-in" ? { opacity: 0, transform: "translateX(-.35em) skewX(12deg)" } : { transform: "translateY(115%)" }, to = { opacity: 1, transform: "none" };
      l.classList.toggle("ith-mask", k.arrival === "mask-rise");
      rest.forEach(c => c.animate([from, to], { duration: d, delay, easing: e, fill: "backwards" }));
      tails.forEach(c => c.animate([k.arrival === "fade" ? from : k.arrival === "slant-in" ? from : { transform: "translateY(115%) skewX(14deg)" }, to], { duration: d * 1.15, delay: delay + k["tail-delay"], easing: e, fill: "backwards" }));
      setTimeout(() => l.classList.remove("ith-mask"), delay + k["tail-delay"] + d * 1.15);
    });
  }
  const io = new IntersectionObserver(es => es.forEach(e => { const h = heads.find(x => x.el === e.target); if (e.isIntersecting && !h.seen) { h.seen = true; h.el.style.visibility = ""; arrive(h); } }), { threshold: .15 });
  heads.forEach(h => { build(h); style(h); if (!reducedMotion && k.arrival !== "none") h.el.style.visibility = "hidden"; io.observe(h.el); });
  mq.addEventListener("change", () => heads.forEach(h => { if (k["per-breakpoint-copy"]?.length) build(h); }), { signal: ac.signal });
  return {
    heads,
    replay() { heads.forEach(arrive); },
    update(next = {}) {
      Object.assign(k, next); const keys = Object.keys(next);
      heads.forEach(h => { if (keys.some(n => ["italic-on", "tail-words", "lines", "per-breakpoint-copy"].includes(n))) build(h); style(h); if (keys.length < 6 && keys.some(n => ["arrival", "arrival-seconds", "line-stagger", "tail-delay"].includes(n)) && h.seen) arrive(h); });
    },
    destroy() { io.disconnect(); ac.abort(); heads.forEach(h => { h.el.innerHTML = h.html; h.style === null ? h.el.removeAttribute("style") : h.el.setAttribute("style", h.style); h.el.removeAttribute("aria-label"); h.el.classList.remove("italic-tail-headline"); }); },
  };
}
