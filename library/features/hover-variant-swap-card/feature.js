// library/features/hover-variant-swap-card/feature.js
// Our own two-state card, written from the facts recorded in library/sources/sites/rohith.yaml (study only): one
// component holding named big/small states; on hover the inner art is re-PLACED (the studied compiled rules change
// an image's width, height, top and right, and the enlarged state deliberately breaks the box) and the motion is a
// spring {mass 1, stiffness 500, damping 60} with a softer {stiffness 400, damping 30} 1.02 nudge on the companion
// piece. None of that site's markup, images, names, copy or code is used.
//
// Division of labour: this module runs the springs and writes ONE number per card (--hvs-p for the swap, --hvs-q
// for the nudge); feature.css turns those numbers into geometry with calc(). That is why a fix to a card's layout
// belongs in CSS and a fix to the motion belongs here. No CDN libraries: the spring is a damped simple harmonic
// oscillator (the textbook linearised form v' = -w0^2 u - 2 zeta w0 v, u' = v) integrated in substeps.
import { reducedMotion } from "../../demo-kit/kit.js";
import * as lift from "../perspective-lift-appear/feature.js";

export const defaults = {
  variants: 2,                              // authored states per card (2 = resting + excited)
  "variant-names": ["small", "big"],        // how states are addressed; naming them keeps designers editing states
  "state-images": [],                       // image-list, flat: [cardA small, cardA big, cardB small, cardB big, ...]
  "card-width": 769, "card-height": 299,    // the wrapper's authored size; states are laid out inside it
  "overhang-x": -110, "overhang-y": -143,   // the big state outside the box; negative knob = out right / up
  "swap-spring": "mass 1, stiffness 500, damping 60",
  "nudge-spring": "mass 1, stiffness 400, damping 30",
  "nudge-scale": 1.02,
  "fallback-easing": "cubic-bezier(0.34, 1.56, 0.64, 1) 350ms",  // the library-free version of the spring
  "swap-trigger": "pointerenter",           // | pointerdown | first-tap | scroll-proximity | click
  "swap-targets": "[data-variant-card]",
  "persist-after-tap": true,
  "keyboard-parity": true,
  "inactive-display": "none",               // | visibility-hidden | opacity-zero
  "title-text": [],                         // one project name per card, re-texted on the same component
  "title-size-small": 26, "title-size-big": 30,
  "title-tracking": -0.04,
  "accent-letter": "one-letter",            // | none | whole-word
  "accent-colour": "#d62222",
  "hit-area": 44,
  "swap-also-on-current": false,
  "reveal-with": "perspective-lift-appear", // | none | clip-path-wipe-reveal
};

function paramsOf(spec) {                   // "mass 1, stiffness 500, damping 60" -> numbers
  const nums = (String(spec || "").match(/-?\d*\.?\d+/g) || []).map(Number);
  const [mass = 1, stiffness = 500, damping = 60] = nums;
  return { mass: Math.max(0.1, mass), stiffness: Math.max(1, stiffness), damping: Math.max(1, damping) };
}

class Spring {                              // unit-free progress on 0..1; substepped so the ODE stays honest
  constructor(spec) {
    const { mass, stiffness, damping } = paramsOf(spec);
    this.w0 = Math.sqrt(stiffness / mass);
    this.zeta = damping / (2 * this.w0);    // damping ratio; >= 1 over-damped = a pop with no wobble
    this.x = 0; this.v = 0; this.target = 0;
  }
  step(dt) {                                // returns true while still moving
    const h = Math.min(0.05, Math.max(0.0001, dt));
    let budget = Math.min(48, Math.max(1, Math.ceil(h / (0.05 / this.w0))));
    const sdt = h / budget;
    for (let i = 0; i < budget; i++) {
      const u = this.x - this.target;
      this.v = -this.w0 * this.w0 * u - 2 * this.zeta * this.w0 * this.v;
      this.x += this.v * sdt;
      if (Math.abs(this.v * sdt) < 0.00008 && Math.abs(this.x - this.target) < 0.0004) break;
    }
    this.x = Math.max(-0.3, Math.min(1.35, this.x));   // a bounded overshoot: it may pop, never fly
    return Math.abs(this.x - this.target) > 0.0004 || Math.abs(this.v) > 0.0004;
  }
  set(target) { this.target = target; return this; }
}

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const host = (root && root.nodeType === 1) ? root : document.body;
  const cards = Array.from(host.matches(k["swap-targets"]) ? [host, ...host.querySelectorAll(k["swap-targets"])]
    : host.querySelectorAll(k["swap-targets"]));
  if (!cards.length) return { update() {}, destroy() {} };

  const noSpring = /none|off/i.test(k["swap-spring"] || "");
  const imgs = (k["state-images"] || []).flat().filter(Boolean);
  const titles = Array.isArray(k["title-text"]) ? k["title-text"]
    : String(k["title-text"] || "").split(/\s*\|\s*/);
  const observers = [];
  const items = [];
  let raf = 0;

  for (let i = 0; i < cards.length; i++) {
    const card = cards[i];
    if (getComputedStyle(card).position === "static") card.style.position = "relative";
    card.classList.add("hvs-card");
    card.style.setProperty("--hvs-w", `${+k["card-width"]}px`);
    card.style.setProperty("--hvs-h", `${+k["card-height"]}px`);
    card.style.setProperty("--hvs-ox", `${Math.abs(+k["overhang-x"])}px`);   // out to the right
    card.style.setProperty("--hvs-oy", `${Math.abs(+k["overhang-y"])}px`);   // out above
    card.style.setProperty("--hvs-ns", `${+k["nudge-scale"] - 1}`);
    card.style.setProperty("--hvs-ta", `${+k["title-size-small"]}px`);
    card.style.setProperty("--hvs-tb", `${+k["title-size-big"]}px`);
    card.style.setProperty("--hvs-p", "0");
    card.style.setProperty("--hvs-q", "0");

    const inner = document.createElement("div");
    inner.className = "hvs-inner"; inner.dataset.hvsInner = "";
    card.append(inner);

    // two complete states, each with its own art; the title is the same component re-texted per state
    const states = [];
    for (let v = 0; v < Math.max(2, Math.round(+k.variants)); v++) {
      const st = document.createElement("div");
      st.className = `hvs-state ${v === 0 ? "hvs-rest" : "hvs-loud"}`;
      st.dataset.hvsState = (Array.isArray(k["variant-names"]) ? k["variant-names"] : ["small", "big"])
        [Math.min(v, (k["variant-names"] || []).length - 1)] || `state-${v}`;
      const art = document.createElement("div");
      art.className = "hvs-art";
      const src = imgs[i * 2 + (v === 0 ? 0 : 1)];
      if (src) art.style.backgroundImage = `url("${src}")`;
      const title = document.createElement("div");
      title.className = "hvs-title";
      if (v > 0) title.dataset.hvsNudge = "";
      const raw = titles[i] || card.dataset.title || "";
      const accent = card.dataset.accent || "";
      const mode = k["accent-letter"];
      if (mode === "whole-word" && raw) title.innerHTML = `<span class="hvs-accent">${raw}</span>`;
      else if (mode === "one-letter" && raw) {
        const at = raw.includes(accent) ? raw.indexOf(accent) : Math.floor(raw.length / 2);
        title.innerHTML = `${raw.slice(0, at)}<span class="hvs-accent">${raw[at] ?? ""}</span>${raw.slice(at + 1)}`;
      } else title.textContent = raw;
      st.append(art, title);
      inner.append(st);
      states.push(st);
    }

    const A = new Spring(k["swap-spring"]), B = new Spring(k["nudge-spring"]);
    if (reducedMotion) { A.x = 0; B.x = 0; }          // reduced motion: no spring, the swap is instant
    let on = false;

    const paint = () => {                       // one number per card; feature.css turns it into geometry
      const p = Math.max(-0.1, Math.min(1.1, A.x));
      card.style.setProperty("--hvs-p", p.toFixed(4));
      card.style.setProperty("--hvs-q", B.x.toFixed(4));
    };

    const item = {
      card, states, A, B,
      setTo(v) {
        on = !!v;
        A.set(on ? 1 : 0); B.set(on ? 1 : 0);
        if (reducedMotion) { A.x = A.target; B.x = B.target; paint(); return; }   // instant, per the YAML fallback
        if (!raf) raf = requestAnimationFrame(loop);
      },
      busy() { if (reducedMotion) return false; return A.step(1 / 60) || B.step(1 / 60); },
      paint,
    };
    item.tick = () => { const b = item.busy(); paint(); return b; };
    items.push(item);

    // ---- the trigger: one input flips the state ------------------------------------
    card.style.minWidth = `${Math.max(+k["hit-area"], 0)}px`;
    const trig = k["swap-trigger"];
    if (trig === "pointerenter") {
      card.addEventListener("pointerenter", () => item.setTo(true));
      card.addEventListener("pointerleave", () => item.setTo(false));
    } else if (trig === "pointerdown" || trig === "click") {
      card.addEventListener(trig, () => item.setTo(!on));
      if (trig === "pointerdown" && !k["persist-after-tap"])
        card.addEventListener("pointerup", () => item.setTo(false));
    } else if (trig === "first-tap") {                       // touch: the first tap shows the loud state
      card.addEventListener("pointerdown", () => item.setTo(true));
      if (!k["persist-after-tap"]) card.addEventListener("pointerup", () => { if (!card.matches(":hover")) item.setTo(false); });
    } else if (trig === "scroll-proximity") {                // the card nearest the middle of the window is loud
      const io = new IntersectionObserver((es) => es.forEach((e) => item.setTo(e.isIntersecting && e.intersectionRatio > 0.55)),
        { rootMargin: "-22% 0px -22% 0px", threshold: [0, 0.55, 0.8] });
      io.observe(card); observers.push(io);
    }
    if (k["keyboard-parity"]) {                                 // focus must do what hover does
      if (!card.querySelector("a") && !card.hasAttribute("tabindex")) card.setAttribute("tabindex", "0");
      card.addEventListener("focus", () => { if (!on) item.setTo(true); });
      card.addEventListener("blur", () => item.setTo(false));
    }
    if (k["swap-also-on-current"]) {
      const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.intersectionRatio > 0.9) item.setTo(true); }),
        { threshold: [0.9] });
      io.observe(card); observers.push(io);
    }
    paint();
  }

  function loop(t) {
    let busy = false;
    for (const it of items) if (it.tick()) busy = true;
    raf = busy ? requestAnimationFrame(loop) : 0;
  }

  // ---- how the list arrives on scroll, kept apart from the hover swap ------
  let liftHandle = null;
  if (k["reveal-with"] === "perspective-lift-appear")
    liftHandle = await lift.mount(host, {
      targets: "[data-hvs-inner]", preset: "scale-up-soft", "scale-start": 1.06,
      stagger: 110, "appear-duration": 0.7, "appear-easing": "ease-out",
      "perspective-distance": 1054, lift: 40, "will-change-count": 4,
    });
  else if (k["reveal-with"] === "clip-path-wipe-reveal") {
    for (const card of cards) {
      const inner = card.querySelector(".hvs-inner");
      if (!inner) continue;
      const io = new IntersectionObserver((es) => es.forEach((e) => {
        if (!e.isIntersecting) return;
        e.target.animate([{ clipPath: "inset(0 0 100% 0)" }, { clipPath: "inset(0 0 0 0)" }],
          { duration: 700, easing: "cubic-bezier(.44,0,.56,1)", fill: "both" });
        io.unobserve(e.target);
      }), { threshold: 0.35 });
      io.observe(inner); observers.push(io);
    }
  }
  if (noSpring) {                                    // the library-free version: an overshooting curve
    for (const it of items) for (const st of it.states) {
      st.style.transition = `transform 350ms ${k["fallback-easing"].split(" ")[0]}, opacity 300ms ease`;
    }
    for (const it of items) it.tick = () => false;    // springs off; CSS owns the shape of the move
  }

  return {
    cards,
    update(next) {
      Object.assign(k, next);
      for (const it of items) {
        it.card.style.setProperty("--hvs-w", `${+k["card-width"]}px`);
        it.card.style.setProperty("--hvs-h", `${+k["card-height"]}px`);
        it.card.style.setProperty("--hvs-ox", `${Math.abs(+k["overhang-x"])}px`);
        it.card.style.setProperty("--hvs-oy", `${Math.abs(+k["overhang-y"])}px`);
        it.card.style.setProperty("--hvs-ns", `${+k["nudge-scale"] - 1}`);
        it.card.style.setProperty("--hvs-ta", `${+k["title-size-small"]}px`);
        it.card.style.setProperty("--hvs-tb", `${+k["title-size-big"]}px`);
      }
      const now = (k["state-images"] || []).flat().filter(Boolean);
      items.forEach((it, i) => it.card.querySelectorAll(".hvs-art").forEach((el, v) => {
        const src = now[i * 2 + (v === 0 ? 0 : 1)];
        if (src) el.style.backgroundImage = `url("${src}")`;
      }));
    },
    destroy() {
      cancelAnimationFrame(raf);
      if (liftHandle) liftHandle.destroy();
      observers.forEach((o) => o.disconnect());
    },
  };
  // fallbacks from the YAML, met by this build: reduced_motion -> springs still run but nothing moves the page
  // until the reader acts; touch -> swap-trigger first-tap with persist-after-tap keeps the loud state;
  // no_webgl -> unaffected (two DOM state trees and calc() geometry, no canvas).
}
