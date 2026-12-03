// library/features/oval-cta-hover-lift/feature.js
//
// The page's single imperative: a hairline-outlined oval placed from the measured object width, not from a fixed
// rem, so it stays under the thing it asks the visitor to open. Hovering lifts a real part of the model a few
// degrees and starts a slow breath in it, the icon ticks through its frames, and the click runs the one fly-in
// (camera in, object settling, ground polishing up) that hands over the first page - it never runs again.
//
// Adapted from GSAP core (free standard GreenSock licence): gsap.to on the model part's rotation (power4.out,
// 750 ms), an always-running idle timeline (repeat: -1, repeatDelay, delay, yoyoEase) killed and restarted on
// enter/leave, and one paused intro timeline scrubbed by progress the first time it is armed. The sprite icon is
// plain CSS: a pseudo-element strip at background-size 300% 100% run with steps(N). Written from our own reading
// of library/sources/sites/whitekids.yaml (study only: the label and the icon are ours).
import { CDN, reducedMotion, coarsePointer } from "../../demo-kit/kit.js";

export const defaults = {
  label: "open it",               // two words, sentence case
  "oval-height": 48,              // px
  "oval-width-mode": "fit-content",   // | fixed | square
  "oval-style": "hairline",       // | sketch: two loose pencil ellipses that redraw on hover
  "border-width": 1,
  fill: "transparent",
  "hover-fill": "transparent",
  "focus-ring": "1px",            // ink outline, offset 3px
  "icon-strip": [],               // one canvas strip, N frames side by side
  "icon-frames": 3,
  "icon-size": 21,
  "icon-cycle": 500,              // ms
  "icon-timing": "steps",         // | linear
  "icon-loops": "infinite",       // | once-then-last | once-then-first
  "hover-target": "cover",        // the model part the lift belongs to
  "lift-angle": 0.098,            // radians
  "lift-duration": 750,           // ms
  "lift-ease": "power4.out",      // | power3.out | back.out(1.2) | sine.out
  "breath-nudges": 2,
  "breath-angle": 0.075,
  "breath-delay": 2,              // s
  "breath-repeat-delay": 4,       // s
  "breath-while-idle": false,
  "restart-on-hover": true,
  "intro-fly-in": true,
  "intro-camera-distance": 10,
  "intro-duration": 1.8,          // s
  "intro-ground-roughness": 0.34,
  "intro-ground-metalness": 0.7,
  "intro-object-drop": 0.6,
  "arm-once": true,
  placement: "below-object",      // | above-object | centred | corner
  "placement-offset": 0.57143,    // of the measured object width, below its centre
  "min-hit-area": 44,
  cursor: "pointer",              // | default | custom
  "from": null,                   // the host read's handles
  "on-enter": null,               // (handles) => void, when the page wants the read handed over
};

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const stage = (root && root.nodeType === 1) ? root : document.body;
  const H = k["from"] || {};
  const partOf = (name) => {
    if (name === "cover") return (typeof H.coverPivot === "function" ? H.coverPivot() : H.coverPivot);
    if (name === "assembly") return (typeof H.assembly === "function" ? H.assembly() : H.assembly);
    return null;
  };
  const part = partOf(k["hover-target"]);

  const btn = document.createElement("button");
  btn.className = "cta-oval dspt-interactive";
  btn.type = "button";
  btn.setAttribute("aria-label", k.label);
  const ico = document.createElement("span");
  ico.className = "cta-icon";
  ico.setAttribute("aria-hidden", "true");
  const txt = document.createElement("span");
  txt.className = "cta-label";
  txt.textContent = k.label;
  btn.appendChild(ico); btn.appendChild(txt);
  stage.appendChild(btn);
  if (k["oval-style"] === "sketch") {
    const loop = (o) => { let d = ""; for (let i = 0; i <= 60; i++) { const a = o + i / 60 * 6.6, r = 1 + i * .0007 + Math.sin(i * 1.7 + o) * .006; d += (i ? "L" : "M") + (50 + Math.cos(a) * 48 * r).toFixed(2) + " " + (50 + Math.sin(a) * 46 * r).toFixed(2); } return d; };
    btn.insertAdjacentHTML("afterbegin", `<svg class="cta-sketch" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d="${loop(.3)}"/><path d="${loop(2.4)}"/></svg>`);
  }

  // the icon strip: frames on one canvas, ticked with a steps() animation, or frames the page drew itself
  const N = Math.max(2, Math.round(k["icon-frames"]));
  let strip = k["icon-strip"][0];
  if (!strip) {
    const c = document.createElement("canvas");
    c.width = k["icon-size"] * N * 2; c.height = k["icon-size"] * 2;
    const g = c.getContext("2d");
    g.strokeStyle = getComputedStyle(btn).color; g.lineWidth = Math.max(1.4, k["icon-size"] * 0.1); g.lineCap = "round"; g.lineJoin = "round";
    for (let i = 0; i < N; i++) {
      const cx = (i + 0.5) * (c.width / N), cy = c.height * 0.5, s = c.height * 0.34;
      // an open book whose leaves lift: frame i of N, drawn square and symmetric so it reads at 21px
      const lift = (i / (N - 1)) * 0.42;
      // two page parallelograms and a spine, stroked square so the mark survives at 21 px
      const page = (dir) => {
        g.beginPath();
        g.moveTo(cx, cy - s * 0.7); g.lineTo(cx + dir * s * (0.95 - lift * 0.5), cy - s * (0.95 + lift * 0.4));
        g.lineTo(cx + dir * s * (0.95 - lift * 0.5), cy + s * (0.65 - lift * 0.4)); g.lineTo(cx, cy + s * 0.95); g.closePath();
        g.stroke();
      };
      page(-1); page(1);
    }
    strip = c;
  }
  const url = strip.toDataURL ? strip.toDataURL("image/png") : strip;
  ico.style.width = k["icon-size"] + "px";
  ico.style.height = k["icon-size"] + "px";
  ico.style.backgroundImage = `url(${url})`;
  ico.style.backgroundSize = `${N * 100}% 100%`;

  const place = document.createElement("style");
  place.textContent = `
.cta-oval { position: absolute; z-index: 5; display: inline-flex; align-items: center; gap: .55rem;
  height: ${k["oval-height"]}px; padding: 0 1.15rem; border: ${k["oval-style"] === "sketch" ? 0 : k["border-width"]}px solid var(--jds-colour, #fff);
  border-radius: 50%; background: ${k.fill}; color: var(--jds-colour, #fff);
  font-family: var(--font-body); font-size: 14px; letter-spacing: .01em; text-transform: none;
  cursor: ${k.cursor}; min-width: ${k["min-hit-area"]}px; min-height: ${k["min-hit-area"]}px;
  ${k["oval-width-mode"] === "fixed" ? `width: ${(k["oval-height"] * 3.35)}px; justify-content: center;` : ""}
  ${k["oval-width-mode"] === "square" ? `width: ${k["oval-height"]}px; aspect-ratio: 1; padding: 0; flex-direction: column; gap: .2rem;` : ""}
  transition: background-color .35s cubic-bezier(.22,.61,.24,1), border-color .35s cubic-bezier(.22,.61,.24,1); }
.cta-oval:hover { background: ${k["hover-fill"]}; }
.cta-oval:focus-visible { outline: ${k["focus-ring"]} solid var(--jds-colour, #fff); outline-offset: 3px; }
.cta-icon { display: inline-block; background-repeat: no-repeat; background-position: 0 0; }
@keyframes ctaCycle { from { background-position: 0 0; } to { background-position: ${N / (N - 1) * 100}% 0; } }
.cta-oval:hover .cta-icon, .cta-oval:focus-visible .cta-icon {
  animation: ctaCycle ${k["icon-cycle"]}ms ${k["icon-timing"] === "steps" ? `steps(${N})` : "linear"} infinite; }
.cta-oval[data-loops="once-then-last"] { }
.cta-label { font-size: 14px; }
/* the oval is placed off the object's measured height: the width doubles when the cover opens, the height does
   not, and the studied page put its furniture just under the object's own foot */
${k.placement === "none" ? `.cta-oval { position: relative; }` : ""}
${k.placement === "below-object" ? `.cta-oval { left: 50%; transform: translateX(-50%);
  top: calc(50% + var(--object-height, 20rem) * var(--cta-offset, ${k["placement-offset"]}) * .5); }` : ""}
${k.placement === "above-object" ? `.cta-oval { left: 50%; transform: translateX(-50%);
  bottom: calc(50% + var(--object-height, 20rem) * var(--cta-offset, ${k["placement-offset"]}) * .5); }` : ""}
${k.placement === "centred" ? `.cta-oval { left: 50%; top: 50%; transform: translate(-50%,-50%); }` : ""}
${k.placement === "corner" ? `.cta-oval { left: clamp(16px, 2.5vw, 40px); bottom: clamp(16px, 2.5vw, 40px); }` : ""}
.cta-sketch { position: absolute; inset: -2px; width: calc(100% + 4px); height: calc(100% + 4px); overflow: visible; rotate: -3deg; } .cta-sketch path { fill: none; stroke: currentColor; stroke-width: 1; vector-effect: non-scaling-stroke; opacity: .4; } .cta-sketch path + path { opacity: .25; rotate: 2deg; transform-origin: center; }
.cta-oval:hover .cta-sketch path { animation: ctaDraw .8s cubic-bezier(.3,.7,.2,1) both; opacity: .85; } .cta-oval:hover .cta-sketch path + path { animation-delay: .12s; } @keyframes ctaDraw { from { opacity: 0; scale: .94; } }
@media (prefers-reduced-motion: reduce) { .cta-sketch path { animation: none !important; } }
@media (prefers-reduced-motion: reduce) { .cta-oval:hover .cta-icon { animation: none; } }
`;
  document.head.appendChild(place);
  btn.style.setProperty("--cta-offset", String(k["placement-offset"]));
  btn.dataset.loops = k["icon-loops"];

  const _g = await import(CDN.gsap).catch(() => null);
  const gsap = _g ? (_g.gsap || _g.default) : null;
  let breath = null, hoverTween = null, intro = null, entered = false;

  function lift(to) {
    if (!part || !gsap || reducedMotion) return;
    if (hoverTween) hoverTween.kill();
    hoverTween = gsap.to(part.rotation, { x: to, duration: k["lift-duration"] / 1000, ease: k["lift-ease"],
      overwrite: true });
  }
  function startBreath() {
    if (!part || !gsap || reducedMotion) return;
    if (breath) breath.kill();
    breath = gsap.timeline({ repeat: -1, repeatDelay: k["breath-repeat-delay"], delay: k["breath-delay"] });
    for (let i = 0; i < k["breath-nudges"]; i++) {
      breath.to(part.rotation, { x: "+=" + k["breath-angle"], duration: 0.6, ease: "sine.inOut", yoyoEase: true },
        i * 0.75);
    }
  }
  function stopBreath() { if (breath) { breath.kill(); breath = null; } }

  if (k["breath-while-idle"]) startBreath();

  const enter = () => {
    lift(k["lift-angle"]);
    if (k["restart-on-hover"]) startBreath();
  };
  const leave = () => { lift(0); if (k["restart-on-hover"]) stopBreath(); };
  const listeners = [];
  const add = (t, ty, fn) => { t.addEventListener(ty, fn); listeners.push([t, ty, fn]); };
  if (!coarsePointer) {
    add(btn, "mouseenter", enter);
    add(btn, "mouseleave", leave);
    add(btn, "focus", enter);
    add(btn, "blur", leave);
  }
  add(btn, "click", (e) => {
    e.preventDefault();
    if (entered && k["arm-once"]) return;
    entered = true;
    // the one fly-in: camera in, object settling, ground polishing up - then hand the read over
    const rig = (typeof H.rig === "function" ? H.rig() : H.rig);
    const assembly = (typeof H.assembly === "function" ? H.assembly() : H.assembly);
    const groundMat = (typeof H.groundMaterial === "function" ? H.groundMaterial() : H.groundMaterial);
    if (gsap && k["intro-fly-in"]) {
      const dur = k["intro-duration"];
      if (rig) gsap.fromTo(rig.position, { z: -k["intro-camera-distance"] }, { z: 0, duration: dur, ease: "power2.out" });
      if (assembly) gsap.fromTo(assembly.position, { y: assembly.position.y + k["intro-object-drop"] },
        { y: assembly.position.y, duration: dur * 0.8, ease: "power3.out" });
      if (groundMat) gsap.fromTo(groundMat, { roughness: 0.9, metalness: 0.15 },
        { roughness: k["intro-ground-roughness"], metalness: k["intro-ground-metalness"], duration: dur, ease: "power2.out" });
    }
    lift(0); stopBreath();
    if (typeof k["on-enter"] === "function") k["on-enter"](H);
  });
  if (reducedMotion) btn.setAttribute("data-static", "1");

  return {
    update(next) { Object.assign(k, next); },
    destroy() {
      listeners.forEach(([t, ty, fn]) => t.removeEventListener(ty, fn));
      if (breath) breath.kill();
      if (hoverTween) hoverTween.kill();
      btn.remove(); place.remove();
    },
    state: () => ({ entered, part: !!part }),
  };
}
