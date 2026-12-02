// library/features/render-hotspot-glow/feature.js
// Our own hotspot layer, written from the overlay divs and paired opacity-0 gradient divs the probe read in
// workspace/probe/thibaut/ (study only: no markup, classes, artwork or code is reused). Two elements per part,
// exactly as the studied DOM ships it: a tracking region and its own separate glow.
import { coarsePointer, reducedMotion } from "../../demo-kit/kit.js";

const CURSOR = (colour) => "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='28' height='28'"
  + "%3E%3Ccircle cx='14' cy='14' r='10.5' fill='none' stroke='%23" + colour.slice(1) + "' stroke-width='2'/%3E"
  + "%3Cpath d='M14 4v20M4 14h20' stroke='%23" + colour.slice(1) + "' stroke-width='1.4'/%3E%3C/svg%3E\") 14 14, pointer";

export const defaults = {
  parts: ["first", "second", "third"],           // names after the objects they cover; also the accessible name
  "part-rects": [[30, 55, 24, 26], [58, 52, 18, 22], [76, 60, 20, 24]],  // x, y, w, h in % of the render box
  "part-tilt": -4,                             // deg, applied to the region that follows a tilted object
  "glow-colours": ["#0be369", "#d17d00", "#63e3ff"],
  "glow-size": 1.6,                            // the glow box relative to its region
  "glow-falloff": 0.55,                        // where the gradient starts dying
  "ramp-in": 0.18, "ramp-out": 0.4,            // seconds
  "ramp-easing": "ease-out",                   // | expo-out | power2-inout | linear
  "glow-blend": "screen",                      // | normal | plus-lighter | overlay
  "cursor-swap": true,
  "cursor-mode": "css-cursor-url",             // | pointer-follow-div | none
  "cursor-images": [],                           // optional per-part icon instead of the generated mark
  links: [],                                   // one target per part; empty = the region stays non-interactive
  "min-hit-area": 36,                          // px floor on the region
  "focus-ring": "accent-ring",                 // | outline-glow | none
  "hint-part": "none",                       // | first-part-lit | random-pulse
  "tap-mode": "glow-then-navigate",            // | glow-instant | ignore
  "glow-hold": false,                          // the glow stays lit after the pointer leaves
  targets: "[data-hotspots]",
};
const EASE = { "ease-out": "cubic-bezier(.22,.68,.36,1)", "expo-out": "cubic-bezier(.16,1,.3,1)",
               "power2-inout": "cubic-bezier(.46,.03,.52,.96)", "linear": "linear" };

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const frames = Array.from(root.matches(k.targets) ? [root, ...root.querySelectorAll(k.targets)]
                                                    : root.querySelectorAll(k.targets));
  let follow = null, raf = 0;
  const made = [];

  for (const frame of frames) {
    const layer = document.createElement("div");
    layer.className = "render-hotspot-glow-layer";
    frame.append(layer);
    k.parts.forEach((name, i) => {
      const rect = (k["part-rects"] || [])[i] || [50, 50, 20, 20];
      const colour = (k["glow-colours"] || [])[i % (k["glow-colours"] || []).length] || "#0be369";
      const [x, y, w, h] = rect;
      const host = (k.links || [])[i] ? document.createElement("a") : document.createElement("div");
      if ((k.links || [])[i]) { host.href = k.links[i]; }
      host.className = "render-hotspot-glow-part";
      host.tabIndex = 0;
      host.setAttribute("aria-label", name);
      host.style.left = `${x - w / 2}%`; host.style.top = `${y - h / 2}%`;
      host.style.width = `${w}%`; host.style.height = `${h}%`;
      host.style.minWidth = `${k["min-hit-area"]}px`; host.style.minHeight = `${k["min-hit-area"]}px`;
      host.style.transform = `rotate(${k["part-tilt"]}deg)`;
      host.dataset.part = name;

      const glow = document.createElement("div");
      glow.className = "render-hotspot-glow-disc";
      glow.style.setProperty("--glow-colour", colour);
      glow.style.width = `${k["glow-size"] * 100}%`; glow.style.height = `${k["glow-size"] * 100}%`;
      glow.style.setProperty("--falloff", `${Math.max(0.05, Math.min(0.95, k["glow-falloff"])) * 100}%`);
      glow.style.mixBlendMode = k["glow-blend"];
      glow.style.transitionDuration = `${k["ramp-in"]}s`;
      glow.setAttribute("aria-hidden", "true");
      host.append(glow);
      host.style.setProperty("--ramp-in", `${k["ramp-in"]}s`);
      host.style.setProperty("--ramp-out", `${k["ramp-out"]}s`);
      host.style.setProperty("--ramp-ease", EASE[k["ramp-easing"]] || EASE["ease-out"]);
      if (k["cursor-swap"]) {
        if (k["cursor-mode"] === "css-cursor-url")
          host.style.cursor = (k["cursor-images"] || [])[i] ? `url("${(k["cursor-images"])[i]}") 16 16, pointer` : CURSOR(colour);
        else if (k["cursor-mode"] === "none") host.style.cursor = "pointer";
      } else host.style.cursor = "pointer";
      if (k["focus-ring"] === "accent-ring") host.dataset.focusRing = "accent";
      else if (k["focus-ring"] === "outline-glow") host.dataset.focusRing = "glow";
      else host.dataset.focusRing = "none";

      let lit = false;
      const light = (on) => {
        lit = on;
        glow.style.transitionDuration = `${on ? k["ramp-in"] : k["ramp-out"]}s`;
        glow.style.transitionTimingFunction = EASE[k["ramp-easing"]] || EASE["ease-out"];
        glow.style.opacity = on ? "1" : "0";
      };
      host.addEventListener("pointerenter", (e) => { if (coarsePointer && k["tap-mode"] === "ignore") return; light(true); });
      host.addEventListener("pointerleave", () => { if (!k["glow-hold"] && !host.matches(":focus-visible")) light(false); });
      host.addEventListener("focus", () => light(true));
      host.addEventListener("blur", () => { if (!k["glow-hold"]) light(false); });
      host.addEventListener("pointerdown", () => {
        if (coarsePointer && k["tap-mode"] === "glow-then-navigate") light(true);
      });
      if (k["hint-part"] === "first-part-lit" && i === 0 && !reducedMotion) {
        glow.style.opacity = "0.28";
        host.addEventListener("pointerenter", () => { light(true); });
      } else if (k["hint-part"] === "random-pulse" && i % 3 === 0 && !reducedMotion) {
        glow.animate([{ opacity: 0 }, { opacity: 0.3 }, { opacity: 0 }],
          { duration: 2600, delay: 400 + i * 700, iterations: 2, easing: "ease-in-out" });
      }
      if (k["cursor-mode"] === "pointer-follow-div") {                 // one shared marker div that tracks the pointer
        if (!follow) {
          follow = document.createElement("div");
          follow.className = "render-hotspot-glow-cursor";
          frame.append(follow);
          let tx = 0, ty = 0;
          const track = () => {
            raf = requestAnimationFrame(track);
            if (follow.dataset.on === "1") {
              tx += (follow._x - tx) * 0.22; ty += (follow._y - ty) * 0.22;
              follow.style.transform = `translate(${tx}px, ${ty}px)`;
            }
          };
          track();
        }
        frame.addEventListener("pointermove", (e) => {
          const r = frame.getBoundingClientRect();
          follow._x = e.clientX - r.left; follow._y = e.clientY - r.top; follow.dataset.on = "1";
        });
        frame.addEventListener("pointerleave", () => { follow.dataset.on = "0"; follow.style.opacity = "0"; });
      }
      layer.append(host);
      made.push({ frame, layer, host, glow, name, colour });
    });
  }

  return {
    parts: made,
    update(next) {
      Object.assign(k, next);
      made.forEach((m, i) => {
        const gs = (i % Math.max(1, (k["glow-colours"] || []).length));
        m.glow.style.setProperty("--glow-colour", (k["glow-colours"] || [])[gs] || "#0be369");
        m.glow.style.width = `${k["glow-size"] * 100}%`; m.glow.style.height = `${k["glow-size"] * 100}%`;
        m.glow.style.setProperty("--falloff", `${Math.max(0.05, Math.min(0.95, k["glow-falloff"])) * 100}%`);
        m.glow.style.mixBlendMode = k["glow-blend"];
        m.host.style.setProperty("--ramp-in", `${k["ramp-in"]}s`);
        m.host.style.setProperty("--ramp-out", `${k["ramp-out"]}s`);
        m.host.style.setProperty("--ramp-ease", EASE[k["ramp-easing"]] || EASE["ease-out"]);
        m.host.style.transform = `rotate(${k["part-tilt"]}deg)`;
        m.host.style.minWidth = `${k["min-hit-area"]}px`; m.host.style.minHeight = `${k["min-hit-area"]}px`;
      });
    },
    destroy() { cancelAnimationFrame(raf); made.forEach(m => m.layer.remove()); },
  };
}
