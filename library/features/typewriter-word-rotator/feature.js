// library/features/typewriter-word-rotator/feature.js
// A headline whose last word types itself out, holds, deletes and gives way to the next, with a closing brace that
// hugs the typing edge. Written from library/features/typewriter-word-rotator.yaml (timing structure after the
// typing/cursor phases in codrops/TextCharacterAnimations, MIT (c) Codrops); no library, plain timers.
const css = new URL("./feature.css", import.meta.url).href;

export const defaults = {
  words: ["ASCII Art", "LED Matrix", "Oil Paint", "Watercolor", "Halftone", "Voxel"], "lead-in": "Turn your images and videos into", braces: true,
  "min-width": 16, "type-speed": 75, "delete-speed": 55, "hold-time": 1900, "start-delay": 400, caret: false,
  "word-colour": "inherit", "brace-colour": "muted", loop: true, "pause-offscreen": true, size: "clamp(2rem, 5vw, 4.5rem)", aria: "hidden-copy",
};

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  if (!document.querySelector(`link[href="${css}"]`)) { const l = document.createElement("link"); l.rel = "stylesheet"; l.href = css; document.head.append(l); }
  const host = root; host.classList.add("typewriter-word-rotator");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const list = () => (Array.isArray(k.words) ? k.words : String(k.words).split(",")).map(s => String(s).trim()).filter(Boolean);
  let idx = 0, text = "", phase = "idle", timer = 0, alive = true, visible = true, hidden = document.hidden, el = {};

  function build() {
    host.replaceChildren();
    const mk = (tag, cls, txt = "") => { const e = document.createElement(tag); e.className = cls; e.textContent = txt; return e; };
    const sr = mk("span", "tww-sr");
    if (k.aria === "hidden-copy") sr.textContent = `${k["lead-in"]} ${list().join(", ")}`;
    else if (k.aria === "live-region") { sr.setAttribute("aria-live", "polite"); sr.setAttribute("role", "status"); }
    const vis = mk("span", "tww-vis"); if (k.aria !== "off") vis.setAttribute("aria-hidden", "true");
    const lead = mk("span", "tww-lead", k["lead-in"] + " ");
    const slot = mk("span", "tww-slot");
    const open = mk("span", "tww-brace", k.braces ? "{" : ""), word = mk("span", "tww-word"), caret = mk("span", "tww-caret"), close = mk("span", "tww-brace", k.braces ? "}" : "");
    caret.style.display = k.caret ? "" : "none";
    slot.append(open, word, caret, close); vis.append(lead, slot);
    host.append(sr, vis); el = { sr, vis, word, slot, caret, open, close };
    style(); paint();
  }
  function style() {
    host.style.setProperty("--tww-size", k.size); host.style.setProperty("--tww-min", (k["min-width"] + (k.braces ? 2 : 0)) + "ch");
    host.style.setProperty("--tww-word", k["word-colour"] === "inherit" ? "inherit" : k["word-colour"]);
    host.style.setProperty("--tww-brace", k["brace-colour"] === "muted" ? "color-mix(in srgb, currentColor 42%, transparent)" : k["brace-colour"]);
    if (el.caret) el.caret.style.display = k.caret ? "" : "none";
  }
  const paint = () => { if (el.word) el.word.textContent = text; };
  const emit = (type) => host.dispatchEvent(new CustomEvent("tww:" + type, { bubbles: true, detail: { word: list()[idx], index: idx } }));
  const running = () => alive && !reduced && !(k["pause-offscreen"] && !visible) && !hidden;
  const wait = (ms, fn) => { clearTimeout(timer); timer = setTimeout(() => { if (!alive) return; if (!running()) { phase = "paused:" + fn.name; pending = fn; return; } fn(); }, ms); };
  let pending = null;

  function typeNext() {
    const w = list()[idx] || ""; phase = "typing"; host.setAttribute("data-typing", ""); emit("start");
    if (text.length < w.length) { text = w.slice(0, text.length + 1); paint(); wait(k["type-speed"] * (0.75 + Math.random() * .5), typeNext); }
    else { host.removeAttribute("data-typing"); phase = "holding"; if (k.aria === "live-region") el.sr.textContent = w; emit("settled"); wait(k["hold-time"], () => { if (!k.loop && idx >= list().length - 1) return; deleteNext(); }); }
  }
  function deleteNext() {
    phase = "deleting"; host.setAttribute("data-typing", "");
    if (text.length) { text = text.slice(0, -1); paint(); wait(k["delete-speed"], deleteNext); }
    else { idx = (idx + 1) % Math.max(1, list().length); wait(220, typeNext); }
  }
  function resume() { if (pending && running()) { const f = pending; pending = null; f(); } }
  const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) resume(); }, { threshold: 0.1 }); io.observe(host);
  const onVis = () => { hidden = document.hidden; if (!hidden) resume(); }; document.addEventListener("visibilitychange", onVis);

  build();
  if (reduced) { text = list()[0] || ""; paint(); }
  else wait(k["start-delay"], typeNext);

  return {
    goto(i) { clearTimeout(timer); pending = null; idx = ((i % list().length) + list().length) % list().length; phase = "typing"; if (text) wait(0, deleteTo); else wait(0, typeNext); function deleteTo() { if (text.length) { text = text.slice(0, -1); paint(); wait(k["delete-speed"] * .5, deleteTo); } else typeNext(); } },
    get index() { return idx; },
    update(next) {
      const rebuild = ["lead-in", "braces", "aria", "words"].some(n => n in next);
      Object.assign(k, next);
      if (rebuild) { build(); if (idx >= list().length) { idx = 0; text = ""; } }
      else style();
    },
    destroy() { alive = false; clearTimeout(timer); io.disconnect(); document.removeEventListener("visibilitychange", onVis); host.replaceChildren(); host.classList.remove("typewriter-word-rotator"); },
  };
}
