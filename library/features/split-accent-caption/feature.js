// library/features/split-accent-caption/feature.js
// No third-party code: layout, contrast handling and the arrival are ours, built on GSAP (GreenSock standard
// licence, (c) Webflow, Inc.) for the one-shot arrival. The studied page's voice - one lowercase sentence split
// across the frame at the page gutters, in a single shout of accent colour - is reproduced as knobs.
import { CDN, reducedMotion } from "../../demo-kit/kit.js";

export const defaults = {
  "line-a": "first half of a short sentence, three or four words",
  "line-b": "closing half, two or three words",
  size: "clamp(2.2rem, 6vw, 4.5rem)",     // the shared display size of both halves
  "colour-role": "accent",                // | ink | muted
  case: "lowercase",                    // | sentence-case | uppercase
  tracking: -0.02,
  weight: 500,
  "middle-gap": 30,                     // px of clear space the sentence leaves around the frame's centre
  baseline: "shared-baseline",          // | stacked-centred
  "vertical-anchor": "centre",          // | lower-third | above-bottom-edge
  "contrast-strategy": "flatten-photo", // | scrim-plate | blend-difference | nothing
  "photo-tone": "greyscale",            // | duotone | natural
  "scrim-opacity": 0.28, "scrim-shape": "bottom-gradient",   // | full-band | per-line-plate
  "blend-mode": "normal",               // | difference | exclusion | hard-light
  arrival: "per-half-fade-rise",        // | none | clip-wipe | letter-stagger
  "arrival-delay": 0.12, "arrival-duration": 0.6,
  "scrub-with-band": false,             // the caption drifts with the band's own travel
  "edge-inset": 24, "overlap-image": 0, // px the halves may sit over the photo
  "phone-stack": "stack-centred",       // | shrink-row | hide-second-half
  "section-marker": false,              // the small accent icon chip with the section name
  "marker-label": "index", "marker-size": 30,
  "marker-icon": "folder",              // | dot | tag | none
};

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const host = (root && root.dataset) ? root : document.body;
  const gs = await import(CDN.gsap); const gsap = gs.gsap || gs.default;

  const box = document.createElement("div"); box.className = "cap-layer";
  host.classList.add("cap-host"); host.appendChild(box);
  const mk = (cls, txt) => { const s = document.createElement("p"); s.className = cls; s.textContent = txt; return s; };
  const a = mk("cap-line-a", k["line-a"]);
  const b = mk("cap-line-b", k["line-b"]);
  box.append(a, b);

  box.style.setProperty("--cap-size", k.size);
  box.style.setProperty("--cap-tracking", k.tracking + "em");
  box.style.setProperty("--cap-weight", k.weight);
  box.style.setProperty("--cap-gap", k["middle-gap"] + "px");
  box.style.setProperty("--cap-inset", k["edge-inset"] + "px");
  box.style.setProperty("--cap-overlap", k["overlap-image"] + "px");
  box.style.setProperty("--cap-scrim", k["scrim-opacity"]);
  box.classList.add("cap-" + k["colour-role"], "cap-case-" + k.case, "cap-anchor-" + k["vertical-anchor"],
    "cap-tone-" + k["photo-tone"], "cap-contrast-" + k["contrast-strategy"], "cap-scrim-" + k["scrim-shape"],
    "cap-blend-" + k["blend-mode"], "cap-phone-" + k["phone-stack"]);
  if (k.baseline === "stacked-centred") box.classList.add("cap-stacked");
  if (k["blend-mode"] !== "normal") box.classList.add("cap-mix");

  if (k["section-marker"]) {                       /* the studied chip: one small accent glyph, its name beneath */
    const chip = document.createElement("div"); chip.className = "cap-marker";
    const svg = k["marker-icon"] === "folder"
      ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 6h7l2 3h11v10H2z"/></svg>'
      : k["marker-icon"] === "dot" ? '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="7"/></svg>'
      : k["marker-icon"] === "tag" ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 5h18v14H3z" fill="none" stroke="currentColor"/></svg>'
      : "";
    chip.innerHTML = svg + `<span>${k["marker-label"]}</span>`;
    chip.style.setProperty("--marker-size", k["marker-size"] + "px");
    box.appendChild(chip);
  }

  /* the arrival: the band's own reveal carries it, so the caption lands half a beat late, one half after the other */
  if (!reducedMotion && k.arrival !== "none") {
    const dur = Math.max(0.15, k["arrival-duration"]);
    const tl = gsap.timeline({ delay: Math.max(0, k["arrival-delay"]) });
    if (k.arrival === "per-half-fade-rise") {
      tl.from(a, { y: 18, opacity: 0, duration: dur, ease: "power3.out" })
        .from(b, { y: 18, opacity: 0, duration: dur, ease: "power3.out" }, `-=${dur * 0.55}`);
    } else if (k.arrival === "clip-wipe") {
      tl.from(a, { clipPath: "inset(0 100% 0 0)", duration: dur, ease: "power2.out" })
        .from(b, { clipPath: "inset(0 0 0 100%)", duration: dur, ease: "power2.out" }, `-=${dur * 0.6}`);
    } else if (k.arrival === "letter-stagger") {
      for (const line of [a, b]) {
        const words = line.textContent.split(" ");
        line.textContent = "";
        words.forEach((w, i) => { const s = document.createElement("span"); s.textContent = w + " "; s.className = "cap-word";
          line.appendChild(s); tl.from(s, { y: 14, opacity: 0, duration: dur * 0.7, ease: "power3.out" }, i * 0.045); });
      }
    }
  }

  let raf = 0;
  if (!reducedMotion && k["scrub-with-band"]) {   /* the caption rides the band's travel, a fraction of it */
    const tick = () => { raf = requestAnimationFrame(tick);
      const r = host.getBoundingClientRect();
      const p = (innerHeight - r.top) / (innerHeight + r.height);
      box.style.transform = `translateY(${((0.5 - p) * 40).toFixed(2)}px)`; };
    raf = requestAnimationFrame(tick);
  }

  return {
    update(next) {
      Object.assign(k, next);
      a.textContent = k["line-a"]; b.textContent = k["line-b"];
      box.style.setProperty("--cap-size", k.size);
      box.style.setProperty("--cap-tracking", k.tracking + "em");
      box.style.setProperty("--cap-weight", k.weight);
      box.style.setProperty("--cap-gap", k["middle-gap"] + "px");
      box.style.setProperty("--cap-inset", k["edge-inset"] + "px");
      box.style.setProperty("--cap-overlap", k["overlap-image"] + "px");
      box.style.setProperty("--cap-scrim", k["scrim-opacity"]);
    },
    destroy() { cancelAnimationFrame(raf); box.remove(); host.classList.remove("cap-host"); },
  };
}
