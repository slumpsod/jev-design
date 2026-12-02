// library/features/scroll-direction-marquee/feature.js
// Our own scroll-sign crawl: the direction and speed come from the scrollbar's own velocity, so the line runs one
// way going down and the other going up. GSAP + ScrollTrigger from the kit's pinned CDN (GreenSock standard no-charge
// licence) tell it when its section is on screen; the velocity read and the wrap maths are ours.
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
  edge: "bottom-band",                // | top-band | vertical-right-rail | vertical-left-rail | in-flow (a row in the
                                      //   page's own flow: stack several and the hover knobs below apply)
  "band-height": 48,
  "font-size": 14,
  tracking: 0.08,                     // em letter-spacing (the old name `track` is still read)
  case: "uppercase",
  colour: null,                       // null = follows --ink
  duplicates: 3,
  "drive-mode": "scroll-velocity",    // | own-clock-loop (a constant crawl) | paused-until-visible (holds still until it is on screen, then the clock)
  "cycle-seconds": 22,                // own clock: one window width is travelled in this many seconds
  "clock-speed": 0,                   // px/s; above 0 it sets the own-clock rate directly instead of cycle-seconds
  "hover-slow-factor": 1,             // the crawl's rate while the pointer is over the band (0 parks it)
  "edge-fade": 0,                     // px the type dissolves over at each end
  "band-rules": false,                // a hairline above and below
  "band-rule-style": "solid",         // | dashed | none
  "band-rule-colour": null,           // null = the ink at half strength
  "band-ground": null,                // a CSS colour behind the band
  "pause-when-offscreen": true,
  "band-content": "text-row",         // | image-row | mixed-strip | video-row (not built: falls back to image-row)
  images: [],                         // [{src, alt}] or hrefs, for image-row and mixed-strip
  "hover-tilt": 0,                    // deg an in-flow row tips under the pointer
  "hover-tilt-alternate": true,       // rows alternate the sign, so a stack leans like a fan
  "hover-scale": 1,
  "hover-duration": 0.4,              // s in; the return is a little longer so the row settles
  "hover-easing": "power3.out",
  "hover-gate-hover-media": true,     // only on devices with a real hover
  "hover-z-order": "hovered-on-top",  // | markup-order | all-together
};

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  if (knobs.track != null && knobs.tracking == null) k.tracking = knobs.track;
  const _g = await import(CDN.gsap); const gsap = _g.gsap || _g.default;   // the plugin expects the core registered first
  const _st = await import(CDN.gsapPlugin("ScrollTrigger"));
  const ScrollTrigger = _st.ScrollTrigger || _st.default; gsap.registerPlugin(ScrollTrigger);
  const host = (root && root.nodeType === 1) ? root : document.body;

  const band = document.createElement("div");
  band.className = "scroll-direction-marquee";
  band.setAttribute("aria-hidden", "true");              // decoration: the words are said elsewhere on the page
  const track = document.createElement("div");
  track.className = "track";
  band.appendChild(track);
  host.appendChild(band);

  let copies = 2, unitLen = 1;
  const vertical = () => k.edge.startsWith("vertical");
  const build = () => {
    band.dataset.edge = k.edge;
    band.style.setProperty("--band-height", k["band-height"] + "px");
    band.style.fontSize = k["font-size"] + "px";
    band.style.letterSpacing = k.tracking + "em";
    band.style.textTransform = k.case === "uppercase" ? "uppercase" : k.case === "lowercase" ? "lowercase" : "none";
    band.style.color = k.colour || "";
    const rule = k["band-rules"] && k["band-rule-style"] !== "none"
      ? `1px ${k["band-rule-style"]} ${k["band-rule-colour"] || "color-mix(in srgb, currentColor 50%, transparent)"}` : "";
    band.style.borderTop = band.style.borderBottom = rule;
    band.style.background = /^(#|rgb|hsl|var|transparent|linear)/.test(String(k["band-ground"] || "")) ? k["band-ground"] : "";
    const f = +k["edge-fade"] || 0;
    band.style.maskImage = f ? `linear-gradient(${vertical() ? "to bottom" : "to right"}, transparent, #000 ${f}px, #000 calc(100% - ${f}px), transparent)` : "";
    const imgs = (k.images || []).map(x => typeof x === "string" ? { src: x, alt: "" } : x);
    const content = k["band-content"] === "video-row" ? "image-row" : k["band-content"];
    const pic = (i) => imgs.length ? `<img src="${imgs[i % imgs.length].src}" alt="" draggable="false">` : "";
    const word = `${String(k.text).trim()}${k.separator}`;
    // one repeat unit: the words, the pictures, or both in turn
    const unit = content === "image-row" && imgs.length ? imgs.map((_, i) => pic(i)).join("")
      : content === "mixed-strip" && imgs.length ? imgs.map((_, i) => `${String(k.text).trim()}${pic(i)}`).join("") : word;
    band.dataset.content = content;
    // enough copies to cover the band twice over, whatever the window: the wrap needs one spare unit in view
    track.innerHTML = `<span>${unit}</span>`;
    const one = vertical() ? track.firstChild.offsetHeight : track.firstChild.offsetWidth;
    const span = vertical() ? innerHeight : innerWidth;
    copies = Math.max(2, k.duplicates * 2, Math.ceil((span * 2) / Math.max(1, one)) + 1);
    track.innerHTML = Array.from({ length: copies }, () => `<span>${unit}</span>`).join("");
    unitLen = Math.max(1, vertical() ? track.scrollHeight / copies : track.scrollWidth / copies);
  };
  build();
  band.querySelectorAll("img").forEach(im => im.complete || im.addEventListener("load", () => build(), { once: true }));
  const onResize = () => build();
  addEventListener("resize", onResize);

  // the band shows while its host section is on screen (a fixed band on <body> is always on)
  let visible = true;
  const st = ScrollTrigger.create({ trigger: host, start: "top bottom", end: "bottom top",
    onToggle: (self) => { visible = self.isActive; band.classList.toggle("is-off", !visible && k["pause-when-offscreen"]); } });

  // the velocity is read here, from the scrollbar itself (px/s); a page that already measures it smoothly
  // (smooth-scroll-lerp sets window.jevScrollVelocity, px per frame) is preferred, so both agree
  let over = false, slow = 1;
  let lastY = scrollY, lastT = performance.now(), measured = 0, vel = 0, sign = 1, offset = 0, raf = 0, px = innerWidth / 2;
  const onPointer = (e) => { px = e.clientX; };
  addEventListener("pointermove", onPointer, { passive: true });
  const step = (t) => {
    raf = requestAnimationFrame(step);
    const dt = Math.min(0.05, Math.max(0.001, (t - lastT) / 1000)); lastT = t;
    const y = scrollY; measured = (y - lastY) / dt; lastY = y;
    if (typeof window.jevScrollVelocity === "number") measured = window.jevScrollVelocity * 60;
    if (!visible && k["pause-when-offscreen"]) return;
    let raw;                                                // px/s; positive runs the line left (or up)
    if (k["direction-mode"] === "pointer-x-sign") raw = (px / innerWidth - 0.5) * 2 * k["max-speed"] / Math.max(0.01, k["speed-factor"]);
    else if (k["direction-mode"] === "always-one-way") raw = Math.abs(measured);
    else raw = k["reverse-on-up-scroll"] ? measured : Math.abs(measured);
    vel += (raw - vel) * Math.min(1, Math.max(0.01, k["velocity-smoothing"]) * dt * 60);
    let speed = Math.max(-k["max-speed"], Math.min(k["max-speed"], vel * k["speed-factor"]));
    if (Math.abs(speed) > 4) sign = Math.sign(speed);
    // idle: the crawl never stops; it keeps drifting the way it last ran
    if (Math.abs(speed) < k["idle-speed"]) speed = sign * k["idle-speed"];
    if (k["drive-mode"] !== "scroll-velocity") {            // the band's own clock: no scroll in it at all
      const rate = k["clock-speed"] > 0 ? k["clock-speed"] : (vertical() ? innerHeight : innerWidth) / Math.max(1, k["cycle-seconds"]);
      speed = k["drive-mode"] === "paused-until-visible" && !visible ? 0 : rate;
    }
    slow += ((over ? k["hover-slow-factor"] : 1) - slow) * Math.min(1, dt * 6);
    offset += speed * slow * dt;
    offset = ((offset % unitLen) + unitLen) % unitLen;
    track.style.transform = vertical() ? `translate3d(0, ${(-offset).toFixed(2)}px, 0)` : `translate3d(${(-offset).toFixed(2)}px, 0, 0)`;
    band.style.setProperty("--speed", (speed / k["max-speed"]).toFixed(3));
  };
  if (reducedMotion) track.style.transform = "translate3d(0,0,0)"; else raf = requestAnimationFrame(step);

  // hover: an in-flow row tips and grows under the pointer (the studied stack leans like a fan of posters)
  const canHover = () => !k["hover-gate-hover-media"] || matchMedia("(hover: hover)").matches;
  const index = () => [...(band.parentElement?.querySelectorAll(":scope > .scroll-direction-marquee") || [])].indexOf(band);
  const enter = () => {
    over = true;
    if (k.edge !== "in-flow" || !canHover() || reducedMotion) return;
    const sgn = k["hover-tilt-alternate"] && index() % 2 ? -1 : 1;
    if (k["hover-z-order"] === "hovered-on-top") band.style.zIndex = 5;
    const targets = k["hover-z-order"] === "all-together" ? band.parentElement.querySelectorAll(":scope > .scroll-direction-marquee") : [band];
    gsap.to(targets, { rotation: sgn * k["hover-tilt"], scale: k["hover-scale"], duration: k["hover-duration"], ease: k["hover-easing"], overwrite: true });
  };
  const leave = () => {
    over = false;
    if (k.edge !== "in-flow") return;
    const targets = k["hover-z-order"] === "all-together" ? band.parentElement.querySelectorAll(":scope > .scroll-direction-marquee") : [band];
    gsap.to(targets, { rotation: 0, scale: 1, duration: k["hover-duration"] * 1.25, ease: "power2.inOut", overwrite: true,
      onComplete: () => { band.style.zIndex = ""; } });
  };
  band.addEventListener("pointerenter", enter); band.addEventListener("pointerleave", leave);

  return {
    band,
    get speed() { return vel * k["speed-factor"]; },
    update(next) { Object.assign(k, next); build(); },
    setText(t) { k.text = t; build(); },
    destroy() { cancelAnimationFrame(raf); removeEventListener("resize", onResize); removeEventListener("pointermove", onPointer); st.kill(); band.remove(); },
  };
}
