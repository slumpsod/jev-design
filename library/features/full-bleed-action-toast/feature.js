// library/features/full-bleed-action-toast/feature.js
//
// A tap that did something answers across the whole window: one plate of near-black over the page, and a
// single line forced to span it. The line is drawn, not laid out - an inline SVG whose textLength sits just
// inside the viewBox, so three words are as wide as ten and the tracking becomes the design.
//
// Recipe (the YAML `how`): one fixed layer above everything else, shipped hidden (opacity 0, pointer-events none),
// the page's near-black at about 78 percent plus a backdrop blur; the layer's only transition is opacity, about
// 320 ms. Inside it one block at 100vw arriving from scale 0.92 over about 380 ms, so it lands rather than pops.
// The wrapper carries role=status with aria-live polite and aria-atomic true, so the announcement is heard at the
// same moment it is seen.
export const defaults = {
  message: 'EMAIL COPIED TO CLIPBOARD',
  "message-variants": { copied: "COPIED", saved: "SAVED", denied: "NOTHING SAVED" },
  "plate-colour": "rgba(8, 8, 10, 0.78)",
  "plate-blur": 8,
  "plate-duration": 320,
  "message-duration": 380,
  "start-scale": 0.92,
  easing: "cubic-bezier(0.16, 1, 0.3, 1)",
  hold: 1400,
  stretch: "full-bleed-textlength",         // | centred-natural
  viewbox: "1000x110",
  "text-size": 96,
  font: "var(--font-mono, ui-monospace, monospace)",
  tracking: 0.04,
  fill: "#F9F9F9",
  announce: true,
  stacking: "one-at-a-time",                 // | queue
  triggers: "clipboard copy, save, mark-as-done",
};

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const CL = "jevt";
  const layer = document.createElement("div");
  layer.className = CL + "-layer";
  layer.setAttribute("aria-live", "polite");
  layer.setAttribute("aria-atomic", "true");
  layer.setAttribute("role", "status");
  (k.announce ? layer.setAttribute("aria-live", "polite") : layer.setAttribute("aria-hidden", "true"));
  const block = document.createElement("div");
  block.className = CL + "-block";
  const svgNS = "http://www.w3.org/2000/svg";
  const vb = (() => { const m = /(\d+)\s*x\s*(\d+)/.exec(k.viewbox); return m ? [+m[1], +m[2]] : [1000, 110]; })();
  let text = "";
  const setLine = (s) => {
    text = String(s).toUpperCase();
    const inset = k.stretch === "full-bleed-textlength" ? vb[0] * 0.045 : 0;
    const len = vb[0] - inset * 2;
    block.replaceChildren();
    const el = document.createElementNS(svgNS, "svg");
    el.setAttribute("viewBox", `0 0 ${vb[0]} ${vb[1]}`);
    el.setAttribute("width", "100%"); el.setAttribute("height", "100%");
    el.setAttribute("preserveAspectRatio", k.stretch === "full-bleed-textlength" ? "none" : "xMidYMid meet");
    const t = document.createElementNS(svgNS, "text");
    t.setAttribute("x", vb[0] / 2); t.setAttribute("y", vb[1] * 0.72);
    t.setAttribute("text-anchor", "middle");
    t.setAttribute("font-size", k["text-size"]);
    t.setAttribute("fill", k.fill);
    t.setAttribute("letter-spacing", (k.tracking * k["text-size"]).toFixed(1));
    if (k.stretch === "full-bleed-textlength") { t.setAttribute("textLength", len); t.setAttribute("lengthAdjust", "spacingAndGlyphs"); }
    t.textContent = text;
    el.appendChild(t);
    block.appendChild(el);
  };
  layer.appendChild(block);
  (root === document.body ? document.body : root).appendChild(layer);

  const st = layer.style;
  st.setProperty("--jevt-plate", k["plate-colour"]);
  st.setProperty("--jevt-blur", k["plate-blur"] + "px");
  st.setProperty("--jevt-plate-dur", k["plate-duration"] + "ms");
  st.setProperty("--jevt-msg-dur", k["message-duration"] + "ms");
  st.setProperty("--jevt-ease", k.easing);
  st.setProperty("--jevt-scale", k["start-scale"]);
  st.setProperty("--jevt-fill", k.fill);
  block.style.fontFamily = k.font;

  let timer = 0, busy = false;
  const show = (s = k.message, variant = null) => {
    const line = variant && k["message-variants"]?.[variant] ? k["message-variants"][variant] : s;
    if (k.stacking === "one-at-a-time" && busy) return;
    setLine(line);
    busy = true;
    layer.style.opacity = "1";
    block.style.opacity = "1";
    block.style.transform = "scale(1)";
    clearTimeout(timer);
    timer = setTimeout(() => {            // the hold, then the two opacities ride back on the same transitions
      layer.style.opacity = "0";
      block.style.opacity = "0";
      block.style.transform = `scale(${k["start-scale"]})`;
      setTimeout(() => { busy = false; }, k["plate-duration"]);
    }, k.hold);
  };

  const clean = [];
  const on = (t, n, f, o) => { t.addEventListener(n, f, o); clean.push([t, n, f, o]); };
  // the page's own control: a button marked data-toast-trigger says what happened in data-toast-outcome
  for (const el of document.querySelectorAll("[data-toast-trigger]")) {
    on(el, "click", (e) => {
      const v = el.dataset.toastOutcome || "copied";
      if (v === "denied" && !k["message-variants"]?.denied) return;     // a rejected write stays silent or says otherwise
      show(el.dataset.toastMessage || k.message, v);
    }, false);
  }
  on(document, "jev:action", (e) => show(e.detail?.message || k.message, e.detail?.outcome), false);

  return {
    show,
    update(n) {
      Object.assign(k, { ...defaults, ...n });
      const s2 = layer.style;
      s2.setProperty("--jevt-plate", k["plate-colour"]); s2.setProperty("--jevt-blur", k["plate-blur"] + "px");
      s2.setProperty("--jevt-plate-dur", k["plate-duration"] + "ms"); s2.setProperty("--jevt-msg-dur", k["message-duration"] + "ms");
      s2.setProperty("--jevt-ease", k.easing); s2.setProperty("--jevt-scale", k["start-scale"]);
      setLine(text || k.message);
    },
    destroy() {
      clearTimeout(timer);
      for (const [t, n, f, o] of clean) t.removeEventListener(n, f, o);
      layer.remove();
    },
  };
}
