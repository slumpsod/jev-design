// library/features/italic-tail-headline/feature.js
// Our own type treatment, written from the two-line oversized serif headings the probe read in
// workspace/probe/thibaut/ (study only: the copy here is ours, and no rule or markup is reused). Real text, real
// italic cut - nothing is drawn, so it stays selectable and searchable.
import { reducedMotion } from "../../demo-kit/kit.js";

export const defaults = {
  lines: ["two short lines", "three or four words each."],  // only used when the markup carries no lines
  "italic-on": "last-word",       // | tail-phrase | first-word | none
  "size-hero": "clamp(2.4rem, 8vw, 6rem)",
  "size-band": "clamp(1.9rem, 5vw, 3.4rem)",
  "line-height": 1.1,
  "tracking": -0.015,             // em
  face: "EB Garamond",            // a serif with a true italic
  "italic-source": "same-family-italic",   // | second-family | grotesque-tail
  "tail-family": "EB Garamond",
  "tail-words": 2,                  // how many words the tail-phrase option italicises
  alignment: "centred",          // | left | right
  overhang: false, "overhang-amount": 3,   // vw the display line may run past its column
  "per-breakpoint-copy": [],     // an alternative line set for narrow windows, same rhythm
  "line-stagger": 80,            // ms between lines; the arrival, not the treatment
  "max-lines": 2,
  "colour-role": "ink",          // | accent | split-ink-accent
  hyphenation: false,
  "one-accent-word-elsewhere": false,
  targets: "[data-headline]",
};

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const heads = Array.from(root.matches(k.targets) ? [root, ...root.querySelectorAll(k.targets)]
                                                 : root.querySelectorAll(k.targets));
  const made = [];
  for (const h of heads) {
    const hero = h.dataset.headline === "hero";
    h.classList.add("italic-tail-headline");
    if (hero) h.classList.add("italic-tail-headline-hero"); else h.classList.add("italic-tail-headline-band");
    h.style.setProperty("--headline-size", hero ? k["size-hero"] : k["size-band"]);
    h.style.setProperty("--headline-lh", String(k["line-height"]));
    h.style.setProperty("--headline-tracking", `${k.tracking}em`);
    h.style.setProperty("--headline-align", k.alignment === "left" ? "flex-start" : k.alignment === "right" ? "flex-end" : "center");
    h.style.setProperty("--headline-overhang", k.overhang ? `-${k["overhang-amount"]}vw` : "0px");
    h.style.setProperty("--max-lines", String(k["max-lines"]));
    h.style.fontFamily = `"${k.face}", Georgia, "Times New Roman", serif`;
    h.style.hyphens = k.hyphenation ? "auto" : "none";
    h.style.webkitHyphens = h.style.hyphens;
    if (k["colour-role"] === "accent") h.style.color = "var(--accent, #0be369)";

    // the lines: markup wins, otherwise the knob's own line set
    let lines = Array.from(h.querySelectorAll("[data-line]"));
    if (!lines.length) {
      const raw = h.innerHTML.split(/<br\s*\/?>/i);
      if (raw.length > 1) {
        h.replaceChildren();
        lines = raw.map((txt) => {
          const s = document.createElement("span");
          s.className = "italic-tail-headline-line"; s.innerHTML = txt.trim();
          h.appendChild(s); return s;
        });
      } else if ((k.lines || []).length && !h.textContent.trim()) {
        h.replaceChildren();
        lines = k.lines.map((txt) => {
          const s = document.createElement("span");
          s.className = "italic-tail-headline-line"; s.textContent = txt;
          h.appendChild(s); return s;
        });
      } else {
        const s = document.createElement("span");
        s.className = "italic-tail-headline-line";
        s.innerHTML = h.innerHTML.trim();          // the page's own words, kept as one line
        h.replaceChildren(s); lines = [s];
      }
    } else {
      lines.forEach(s => s.classList.add("italic-tail-headline-line"));
    }
    // one accessible name for the whole heading: spans, never a break element
    lines.forEach((s, i) => { if (i) s.style.setProperty("--line-gap", "1"); });

    if (k["italic-on"] !== "none") {
      const mode = k["italic-on"];
      const targetLines = (mode === "last-line" ? [lines.length - 1]
        : mode === "second-line" ? [Math.min(1, lines.length - 1)] : [lines.length - 1]);
      const em = () => {
        const span = document.createElement("em");
        span.className = "italic-tail-headline-tail";
        if (k["italic-source"] === "second-family") span.style.fontFamily = `"${k["tail-family"]}", Georgia, serif`;
        if (k["italic-source"] === "grotesque-tail") span.style.fontFamily = "var(--font-body, system-ui, sans-serif)";
        if (k["colour-role"] === "split-ink-accent" || k["one-accent-word-elsewhere"])
          span.style.color = "var(--accent, #0be369)";
        return span;
      };
      for (const li of targetLines) {
        const line = lines[li];
        const words = (line.textContent || "").trim().split(/\s+/).filter(Boolean);
        if (!words.length) continue;
        const count = Math.max(1, Math.min(words.length, Number(k["tail-words"]) || 2));
        const mark = new Set();
        if (mode === "last-word") mark.add(words.length - 1);
        else if (mode === "first-word") mark.add(0);
        else if (mode === "tail-phrase") for (let a = words.length - count; a < words.length; a++) mark.add(a);
        else if (mode === "alternating-words") words.forEach((_, a) => { if (a % 2) mark.add(a); });
        else words.forEach((_, a) => mark.add(a));            // last-line / second-line: the whole line
        line.textContent = "";
        let run = null;
        words.forEach((w, a) => {
          if (mark.has(a)) {
            if (!run) {
              run = em();
              if (line.textContent) line.append(document.createTextNode(" "));
              line.append(run);
            }
            if (run.textContent) run.append(document.createTextNode(" "));
            run.append(document.createTextNode(w));
          } else {
            run = null;
            if (line.textContent) line.append(document.createTextNode(" "));
            line.append(document.createTextNode(w));
          }
        });
      }
    }
    if (k["per-breakpoint-copy"].length) {            // the sentence re-authored per device, as the studied build does
      const narrow = document.createElement("span");
      narrow.className = "italic-tail-headline-narrow";
      narrow.setAttribute("aria-hidden", "false");
      narrow.innerHTML = k["per-breakpoint-copy"].join("<br>");
      h.appendChild(narrow);
    }
    if (k["line-stagger"] > 0 && !reducedMotion) {
      lines.forEach((s, i) => s.animate([{ opacity: 0 }, { opacity: 1 }],
        { duration: 320, delay: i * k["line-stagger"], easing: "cubic-bezier(.16,1,.3,1)", fill: "both" }));
    }
    made.push({ head: h, lines });
  }
  return {
    heads: made,
    update(next) {
      Object.assign(k, next);
      for (const m of made) {
        m.head.style.setProperty("--headline-size", (m.head.dataset.headline === "hero") ? k["size-hero"] : k["size-band"]);
        m.head.style.setProperty("--headline-lh", String(k["line-height"]));
        m.head.style.setProperty("--headline-tracking", `${k.tracking}em`);
        m.head.style.setProperty("--headline-align", k.alignment === "left" ? "flex-start" : k.alignment === "right" ? "flex-end" : "center");
        m.head.style.fontFamily = `"${k.face}", Georgia, serif`;
        m.head.style.color = k["colour-role"] === "accent" ? "var(--accent, #0be369)" : "";
      }
    },
    destroy() { made.forEach(m => m.head.classList.remove("italic-tail-headline")); },
  };
}
