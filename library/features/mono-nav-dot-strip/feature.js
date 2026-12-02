// library/features/mono-nav-dot-strip/feature.js
//
// One hairline of monospace furniture across the top of the stage: single-word labels, each followed by a dot
// marker, the current page marked by a brighter dot rather than a bolder word, and the whole strip faded through
// ONE inherited custom property so a single write dims everything at once.
//
// Recipe (the YAML `how`): one flex row, inset on three sides by max(1.25rem, the safe-area inset), the link group
// at the left, the statement absolutely centred on the page axis (hidden under the medium breakpoint), the
// contact control at the right end with a 9 px arrow glyph. The strip sits above every other layer. Dimming writes
// the `dim-property` custom property once; each label carries its own transition duration and a per-label delay
// so the strip recedes as a wave.
import { reducedMotion } from "../../demo-kit/kit.js";

export const defaults = {
  items: "",                                // "Work, Studio, Contact" - a trailing * marks the current page
  "case": "uppercase",                      // | lowercase | none
  tracking: 0.08,
  "size-steps": "13px, 14px at md, 15px at lg",
  "label-colour-role": "#DCDEDD",
  "dot-size": 8,
  "dot-offset": 8,
  "dot-colour": "#E8E8E8",
  "dot-rest-opacity": 0.95,
  "active-marker": "dot-brighter",          // | dot-filled | underline | weight
  "dim-property": "--nav-dim",
  "dim-trigger": "hero-hidden",             // | hero-showing | hover-hero | scroll | off
  "dim-floor": 0.4,
  "dim-duration": 0.85,
  "stagger-step": 0.08,
  "dim-travel": 6,
  "centre-statement": "",
  "centre-statement-breakpoint": "hide-on-phone",   // | always | hide-on-phone-and-tablet
  "end-control": "contact-with-arrow",      // | search | none
  "end-label": "contact",                   // the accessible name of the end control (see notes)
  "arrow-hover-travel": 0.45,
};

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const CL = "jevn";
  const doc = document.documentElement;

  let bar = root.querySelector("." + CL + "-bar") || (root.classList.contains("jevn-strip") ? root : null);
  if (!bar) {
    bar = document.createElement("div");
    bar.className = CL + "-bar";
    root.appendChild(bar);
  }
  bar.classList.add(CL + "-bar");

  const parsed = (typeof k.items === "string" ? k.items.split(/,\s*/) : [...k.items])
    .map((s) => String(s).trim()).filter(Boolean);
  const authored = [...bar.querySelectorAll("." + CL + "-item")];
  const items = authored.length ? authored.map((el) => el) : parsed.map((label) => {
    const wrap = document.createElement("a");
    wrap.className = CL + "-item";
    const txt = document.createElement("span");
    txt.className = CL + "-word";
    const active = /\*$/.test(label);
    txt.textContent = label.replace(/\*$/, "");
    const dot = document.createElement("i");
    dot.className = CL + "-dot";
    if (active) { dot.classList.add(CL + "-dot-active"); wrap.setAttribute("aria-current", "page"); }
    if (k["case"] !== "none") wrap.dataset.case = k["case"];
    wrap.append(txt, dot);
    return wrap;
  });
  if (!authored.length) bar.append(...items);

  if (k["case"] === "lowercase") bar.classList.add(CL + "-lower");
  if (k["case"] === "none") bar.classList.add(CL + "-nocase");

  let statement = bar.querySelector("." + CL + "-statement");
  if (k["centre-statement"]) {
    if (!statement) {
      statement = document.createElement("p");
      statement.className = CL + "-statement";
      bar.appendChild(statement);
    }
    statement.textContent = k["centre-statement"];
    if (k["centre-statement-breakpoint"] === "always") statement.classList.add(CL + "-st-always");
    else if (k["centre-statement-breakpoint"] === "hide-on-phone-and-tablet") statement.classList.add(CL + "-st-mid");
  }

  let end = bar.querySelector("." + CL + "-end");
  if (k["end-control"] !== "none" && !end) {
    end = document.createElement("a");
    end.className = CL + "-end";
    end.href = "#contact";
    end.setAttribute("aria-label", k["end-label"]);
    const glyph = document.createElement("i");
    glyph.className = CL + "-arrow";
    glyph.setAttribute("aria-hidden", "true");
    // the arrow is drawn by the feature's CSS (a 9 px triangle): no font has to carry the glyph
    if (k["end-control"] === "search") end.append(document.createTextNode("Search"), glyph);
    else end.append(glyph);
    bar.appendChild(end);
  }

  // ---- every knob that is a size, a colour or a duration is one custom property write
  const setVars = () => {
    const st = bar.style;
    st.setProperty("--jevn-size", (k["size-steps"].match(/^\s*([\d.]+)px/) || [0, 13])[1] + "px");
    st.setProperty("--jevn-tracking", k.tracking + "em");
    st.setProperty("--jevn-ink", k["label-colour-role"]);
    st.setProperty("--jevn-dot", k["dot-size"] + "px");
    st.setProperty("--jevn-dot-gap", k["dot-offset"] + "px");
    st.setProperty("--jevn-dot-ink", k["dot-colour"]);
    st.setProperty("--jevn-dot-rest", k["dot-rest-opacity"]);
    st.setProperty("--jevn-dim-dur", k["dim-duration"] + "s");
    st.setProperty("--jevn-arrow-dur", k["arrow-hover-travel"] + "s");
    const steps = [...k["size-steps"].matchAll(/([\d.]+)px\s*at\s*(\w+)/g)];
    if (steps[0]) st.setProperty("--jevn-size-md", steps[0][1] + "px");
    if (steps[1]) st.setProperty("--jevn-size-lg", steps[1][1] + "px");
    doc.style.setProperty(k["dim-property"], "1");
  };
  setVars();
  bar.classList.add(CL + "-" + k["active-marker"]);

  // ---- the dim: one write, and the wave is the labels' own stagger
  let dimmed = false;
  const setDim = (v) => {
    if (dimmed === v) return;
    dimmed = v;
    doc.style.setProperty(k["dim-property"], v ? String(k["dim-floor"]) : "1");
  };
  const clean = [];
  const on = (t, n, f, o) => { t.addEventListener(n, f, o); clean.push([t, n, f, o]); };
  const trig = k["dim-trigger"];
  if (trig === "hero-hidden") {
    on(document, "hero:hidden", () => setDim(true));
    on(document, "hero:shown", () => setDim(false));
    on(document, "hero:ready", () => setDim(false));
  } else if (trig === "hero-showing") {
    on(document, "hero:ready", () => setDim(true));
    on(document, "hero:hidden", () => setDim(false));
  } else if (trig === "hover-hero") {
    const hero = window.jevSteeredHero?.canvas || document.querySelector(".pshg-stage");
    if (hero) { on(hero, "pointerover", () => setDim(true)); on(hero, "pointerout", () => setDim(false)); }
  } else if (trig === "scroll") {
    on(window, "scroll", () => setDim(window.scrollY > 40));
  }
  items.forEach((el, i) => {
    el.style.transitionDelay = (i * k["stagger-step"]).toFixed(3) + "s";
    el.style.setProperty("--jevn-lift", k["dim-travel"] + "px");
  });
  if (reducedMotion) bar.classList.add(CL + "-instant");

  return {
    update(n) {
      Object.assign(k, { ...defaults, ...n });
      setVars();
      items.forEach((el, i) => {
        el.style.transitionDelay = (i * k["stagger-step"]).toFixed(3) + "s";
        el.style.setProperty("--jevn-lift", k["dim-travel"] + "px");
      });
      setDim(dimmed);
    },
    destroy() {
      for (const [t, n, f, o] of clean) t.removeEventListener(n, f, o);
      document.documentElement.style.removeProperty(k["dim-property"]);
      bar.remove();
    },
  };
}

