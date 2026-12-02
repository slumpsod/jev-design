// library/features/keycap-link-bank/feature.js
// The page's links are the keys of a machine. Each link is a real anchor drawn as a keycap with a stem it can travel
// on: it presses under the pointer, under Tab + Enter, and under the matching key of the reader's own keyboard, and the
// device's readout types what it is about to do. Either painted onto a device picture at given anchors, or laid out as
// its own bank. Written from the geometry read in library/sources/sites/thibaut.yaml (study only). No library.
import { reducedMotion } from "../../demo-kit/kit.js";

export const defaults = {
  "container-selector": "[data-keybank]",
  legends: ["home", "works", "cv", "@", "hire me", "call"],
  targets: [],                         // one href per legend
  hints: [],                           // what the readout types while a key is held or hovered
  "key-codes": [],                     // the reader's own key per link ("1", "h"); empty = the legend's first free letter
  spans: [],                           // columns a key covers in the bank (drawn layout)
  layout: "bank",                      // | anchors (over the container's own picture)
  columns: 4, "key-height": 92, gap: 10, // px; the drawn bank
  "key-anchors": [], "key-anchors-phone": [], "key-size": 8, // percent of the picture
  "cap-shape": "sculpted",             // | flat | round | ghost (only the legend; the art carries the cap)
  "cap-colour": "#e9e4d6", "cap-ink": "#1b1a17", "bed-colour": "#141414",
  "key-colours": ["#ff5a2e", "#ffc53d", "#4db6ff"], "tinted-keys": [], "tint-ink": "#141414",
  travel: 10,                          // px
  "cap-taper": 10,                     // px the top face is inset
  "press-feedback": "cap-down",        // | colour-step | glow | none
  "press-ms": 90, "release-spring": 0.6, // 0 = dead, 1 = bouncy
  "hover-travel": 0.35,                // share of the travel a hovered key sinks
  "wave-in": true,                     // the bank ripples once as it arrives
  "legend-face": "", "legend-size": 0.2, "legend-case": "none", "legend-align": "top-left", // | centre
  "show-codes": true,                  // the reader's own key, printed small on the cap
  "status-line": "Ready", "type-speed": 22, // ms per character
  "indicator-lamp": true, "lamp-colour": "#0be369", "lamp-blink-period": 2,
  "status-at": null,                   // [x, y] percent in anchors layout; the drawn bank puts it above
  "keyboard-drives": true, "navigate-delay": 160, // ms the press is seen before the link is followed
  "min-hit-area": 42, "focus-ring-colour": "#0be369", sound: false,
};
export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs }, host = root?.nodeType === 1 ? root : document.body, mq = matchMedia("(max-width: 899px)");
  const banks = [...(host.matches(k["container-selector"]) ? [host] : []), ...host.querySelectorAll(k["container-selector"])];
  let ac = new AbortController(), made = [], audio = null, io = null;
  function codes() { const used = new Set((k["key-codes"] || []).map(c => String(c).toLowerCase())); return k.legends.map((l, i) => { if (k["key-codes"]?.[i]) return String(k["key-codes"][i]).toLowerCase(); const c = [...l.toLowerCase()].find(x => /[a-z0-9]/.test(x) && !used.has(x)) || ""; used.add(c); return c; }); }
  function click(down) { if (!k.sound) return; audio ??= new AudioContext(); const t = audio.currentTime, n = audio.createBufferSource(), b = audio.createBuffer(1, 900, 44100), d = b.getChannelData(0); for (let i = 0; i < 900; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (down ? 120 : 60)); n.buffer = b; const g = audio.createGain(); g.gain.value = down ? .22 : .1; n.connect(g).connect(audio.destination); n.start(t); }
  function build() {
    teardown(); ac = new AbortController(); const on = { signal: ac.signal }, code = codes();
    io = new IntersectionObserver(es => es.forEach(e => { if (!e.isIntersecting) return; io.unobserve(e.target); const m = made.find(x => x.bank === e.target); if (m && k["wave-in"] && !reducedMotion) m.keys.forEach((a, i) => setTimeout(() => { press(m, a, true); setTimeout(() => press(m, a, false), 130); }, 120 + i * 55)); }), { threshold: .35 });
    for (const bank of banks) {
      const drawn = k.layout === "bank", wrap = document.createElement("div"); wrap.className = "keycap-link-bank"; wrap.dataset.layout = k.layout; wrap.dataset.cap = k["cap-shape"]; wrap.dataset.press = k["press-feedback"]; wrap.dataset.align = k["legend-align"];
      const p = (n, v) => wrap.style.setProperty(n, v); p("--cols", k.columns); p("--kh", k["key-height"] + "px"); p("--gap", k.gap + "px"); p("--travel", k.travel + "px"); p("--taper", k["cap-taper"] + "px"); p("--bed", k["bed-colour"]); p("--ls", k["legend-size"]); p("--ring", k["focus-ring-colour"]); p("--lamp", k["lamp-colour"]); p("--blink", k["lamp-blink-period"] + "s"); p("--down", k["press-ms"] + "ms"); p("--up", 120 + k["release-spring"] * 360 + "ms"); p("--spring", `cubic-bezier(.2, ${1 + k["release-spring"] * 1.6}, .4, 1)`); p("--hover", k["hover-travel"]); p("--min", k["min-hit-area"] + "px"); if (k["legend-face"]) p("--legend-face", `"${k["legend-face"]}", ui-monospace, monospace`); p("--case", k["legend-case"]);
      const read = document.createElement("p"); read.className = "klb-read"; read.innerHTML = `<i class="klb-lamp"></i><span aria-live="polite"></span>`; read.firstChild.hidden = !k["indicator-lamp"]; const out = read.lastChild; out.textContent = k["status-line"];
      if (!drawn && k["status-at"]) { read.style.left = k["status-at"][0] + "%"; read.style.top = k["status-at"][1] + "%"; }
      if (k["status-line"]) wrap.append(read);
      const deck = document.createElement("div"); deck.className = "klb-deck"; wrap.append(deck);
      const m = { bank, wrap, out, keys: [], timer: 0 };
      k.legends.forEach((legend, i) => {
        const a = document.createElement("a"), tint = (k["tinted-keys"] || []).indexOf(i); a.className = "klb-key"; a.href = k.targets[i] || "#"; a.dataset.code = code[i];
        a.style.setProperty("--cap", tint >= 0 ? k["key-colours"][tint % k["key-colours"].length] : k["cap-colour"]); a.style.setProperty("--ink", tint >= 0 ? k["tint-ink"] : k["cap-ink"]); a.style.setProperty("--span", Math.min(k.columns, k.spans?.[i] || 1)); if (k["show-codes"] && code[i]) a.setAttribute("aria-keyshortcuts", code[i].toUpperCase());
        a.innerHTML = `<span class="klb-cap"><span class="klb-face"><b></b>${k["show-codes"] && code[i] && legend.length > 1 ? `<kbd aria-hidden="true">${code[i].toUpperCase()}</kbd>` : ""}</span></span>`; a.querySelector("b").textContent = legend;
        if (!drawn) { const pts = mq.matches && k["key-anchors-phone"]?.length ? k["key-anchors-phone"] : k["key-anchors"], pt = pts[i] || [50, 50]; a.style.left = pt[0] + "%"; a.style.top = pt[1] + "%"; a.style.width = k["key-size"] + "%"; }
        const tell = () => type(m, k.hints[i] || legend), rest = () => type(m, k["status-line"]);
        a.addEventListener("pointerenter", tell, on); a.addEventListener("pointerleave", () => { press(m, a, false); if (!a.matches(":focus-visible")) rest(); }, on); a.addEventListener("focus", () => a.matches(":focus-visible") && tell(), on); a.addEventListener("blur", rest, on);
        a.addEventListener("pointerdown", () => press(m, a, true), on); addEventListener("pointerup", () => press(m, a, false), on);
        a.addEventListener("click", e => { if (a.dataset.go || e.metaKey || e.ctrlKey || a.target === "_blank") return; bank.dispatchEvent(new CustomEvent("key:press", { bubbles: true, detail: { index: i, legend } })); if (a.getAttribute("href") === "#") { e.preventDefault(); return; } e.preventDefault(); setTimeout(() => { a.dataset.go = "1"; a.click(); delete a.dataset.go; }, reducedMotion ? 0 : k["navigate-delay"]); }, on);
        a.addEventListener("keydown", e => { if (e.key === "Enter") press(m, a, true); const s = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: k.columns, ArrowUp: -k.columns }[e.key]; if (s) { const t = m.keys[i + s]; if (t) { e.preventDefault(); t.focus(); } } }, on); a.addEventListener("keyup", () => press(m, a, false), on);
        deck.append(a); m.keys.push(a);
      });
      bank.append(wrap); made.push(m); io.observe(bank);
    }
    if (k["keyboard-drives"]) {
      const find = e => { if (e.metaKey || e.ctrlKey || e.altKey || e.target.closest?.("input, textarea, select, [contenteditable]")) return null; const m = made.find(x => { const r = x.bank.getBoundingClientRect(); return r.top < innerHeight * .75 && r.bottom > innerHeight * .25; }), a = m?.keys.find(q => q.dataset.code === e.key.toLowerCase()); return a ? { m, a } : null; };
      addEventListener("keydown", e => { const f = find(e); if (!f || e.repeat) return; press(f.m, f.a, true); type(f.m, k.hints[f.m.keys.indexOf(f.a)] || f.a.querySelector("b").textContent); }, on);
      addEventListener("keyup", e => { const f = find(e); if (!f) return; press(f.m, f.a, false); if (!f.a.matches(":focus")) f.a.click(); }, on);
    }
  }
  function press(m, a, down) { if (a.classList.contains("is-down") === down) return; a.classList.toggle("is-down", down); if (document.hasFocus() && navigator.userActivation?.hasBeenActive) click(down); }
  function type(m, text) {
    clearInterval(m.timer); if (m.want === text) return; m.want = text; if (reducedMotion || !k["type-speed"]) { m.out.textContent = text; return; }
    let n = 0; m.out.textContent = ""; m.timer = setInterval(() => { m.out.textContent = text.slice(0, ++n); if (n >= text.length) clearInterval(m.timer); }, k["type-speed"]);
  }
  function teardown() { ac.abort(); io?.disconnect(); made.forEach(m => { clearInterval(m.timer); m.wrap.remove(); }); made = []; }
  const onMq = () => build(); mq.addEventListener("change", onMq);
  build();
  return { get banks() { return made; }, press(i, b = 0) { const m = made[b], a = m?.keys[i]; if (a) { press(m, a, true); setTimeout(() => press(m, a, false), 160); } }, update(next = {}) { Object.assign(k, next); const w = k["wave-in"]; k["wave-in"] = "wave-in" in next && Object.keys(next).length < 4 ? w : false; build(); k["wave-in"] = w; }, destroy() { teardown(); mq.removeEventListener("change", onMq); audio?.close(); } };
}
