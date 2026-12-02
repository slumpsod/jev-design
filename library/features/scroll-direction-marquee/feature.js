// library/features/scroll-direction-marquee/feature.js
// Our own scroll-sign crawl: the direction and speed come from the scrollbar's own velocity, so the line runs one
// way going down and the other going up. GSAP + ScrollTrigger from the kit's pinned CDN (GreenSock standard no-charge
// licence) provide the velocity read; the wrap maths is ours.
import { CDN, reducedMotion } from "../../demo-kit/kit.js";

export const defaults = {
  text: "Venue 2024",                 // one short repeat unit
  separator: " / ",                   // the glyph laid between repeats
  "speed-factor": 0.35,               // px of scroll velocity -> px/s of crawl
  "max-speed": 220,                   // px/s cap
  "idle-speed": 40,                   // px/s when the scrollbar is still
  "velocity-smoothing": 0.1,          // lerp toward the measured velocity
  "direction-mode": "scroll-sign",    // | always-one-way | pointer-x-sign
  "reverse-on-up-scroll": true,
  edge: "bottom-band",                // | top-band | vertical-right-rail | vertical-left-rail
  "band-height": 48,
  "font-size": 14,
  track: 0.08,                        // em letter-spacing
  case: "uppercase",
  colour: null,                       // null = follows --ink
  duplicates: 3,
  "pause-when-offscreen": true,
};

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const _g = await import(CDN.gsap); const gsap = _g.gsap || _g.default;   // the plugin expects the core registered first
  const _st = await import(CDN.gsapPlugin("ScrollTrigger"));
  const ScrollTrigger = _st.ScrollTrigger || _st.default; gsap.registerPlugin(ScrollTrigger);
  const host = (root && root.nodeType === 1) ? root : document.body;
  const vertical = k.edge.startsWith("vertical");

  const band = document.createElement("div");
  band.className = "scroll-direction-marquee";
  band.dataset.edge = k.edge;
  const track = document.createElement("div");
  track.className = "track";
  const unit = `${String(k.text).trim()}${k.separator}`;
  const copies = Math.max(2, k.duplicates * 2);
  track.innerHTML = Array.from({ length: copies }, () => `<span>${unit}</span>`).join("");
  band.appendChild(track);
  host.appendChild(band);

  Object.assign(band.style, {
    fontSize: k["font-size"] + "px",
    letterSpacing: k.track + "em",
    textTransform: k.case === "uppercase" ? "uppercase" : k.case === "lowercase" ? "lowercase" : "none",
  });
  if (k.colour) band.style.color = k.colour;
  if (k["band-rules"]) {                                   // the band sits between two hairlines, not on a bar
    const rule = k["band-rule-colour"] || "color-mix(in srgb, currentColor 50%, transparent)";
    band.style.borderTop = (k["band-rule-style"] === "none" ? "0" : `1px ${k["band-rule-style"]} ${rule}`);
    band.style.borderBottom = (k["band-rule-style"] === "none" ? "0" : `1px ${k["band-rule-style"]} ${rule}`);
  }
  const bg = String(k["band-ground"] || "");
  if (/^(#|rgb|var|\btransparent\b|linear)/.test(bg)) band.style.background = bg;   // a colour only, not a sentence

  let offset = 0, vel = 0, last = 0, raf = 0, visible = true, width = 0;
  const measure = () => { width = track.scrollWidth / copies || 1; };
  measure();
  const onResize = () => { measure(); if (vertical) { offset = Math.min(offset, track.scrollHeight); } };
  addEventListener("resize", onResize);

  const st = ScrollTrigger.create({
    trigger: band, start: "top bottom", end: "bottom top",
    onToggle: (self) => { visible = self.isActive; },
  });

  const step = (t) => {
    raf = requestAnimationFrame(step);
    if (!visible && k["pause-when-offscreen"]) return;
    let raw;
    if (k["direction-mode"] === "pointer-x-sign") raw = (t - last) * 0.2 * ((window.jevPointerX ?? 0) - innerWidth / 2) / innerWidth;
    else if (k["direction-mode"] === "always-one-way") raw = Math.abs(window.jevScrollVelocity ?? 0);
    else raw = (window.jevScrollVelocity ?? 0) * (k["reverse-on-up-scroll"] ? 1 : 0) * -1;   // down-scroll pushes the line left
    last = t;
    vel = vel + (raw - vel) * (1 - k["velocity-smoothing"]);
    // drive-mode: own-clock-loop keeps a constant crawl (innerWidth travelled in cycle-seconds), which is
    // what the studied band does; scroll-velocity is the library default and stays the default here.
    const crawl = innerWidth / Math.max(4, k["cycle-seconds"] || 22);
    const idle = (window.jevScrollVelocity ? 0 : k["idle-speed"]);
    const speed = k["drive-mode"] === "own-clock-loop" ? (k["direction-mode"] === "always-one-way" ? crawl : -crawl)
      : k["drive-mode"] === "paused-until-visible" ? 0
      : Math.max(-k["max-speed"], Math.min(k["max-speed"], vel * k["speed-factor"] * 60)) +
      (Math.abs(vel) < 0.05 ? (reducedMotion ? 0 : idle) : 0);
    const dt = 1 / 60;
    offset += speed * dt;
    const limit = vertical ? (track.scrollHeight / copies) : width;
    offset = ((offset % limit) + limit) % limit;
    track.style.transform = vertical ? `translate3d(0, ${(-offset).toFixed(2)}px, 0)`
                                    : `translate3d(${-offset.toFixed(2)}px, 0, 0)`;
  };
  if (reducedMotion) { track.style.transform = "translate3d(0,0,0)"; } else raf = requestAnimationFrame(step);

  return {
    update(next) { Object.assign(k, next); },
    setText(t) { k.text = t; track.innerHTML = Array.from({ length: copies }, () =>
      `<span>${String(t).trim()}${k.separator}</span>`).join(""); measure(); },
    destroy() { cancelAnimationFrame(raf); removeEventListener("resize", onResize); st.kill(); band.remove(); },
  };
}
