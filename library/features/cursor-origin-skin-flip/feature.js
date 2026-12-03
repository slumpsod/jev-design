// library/features/cursor-origin-skin-flip/feature.js
//
// Two full-viewport skins, one above the other, each in its own stacking context (isolation: isolate), with a
// clip-path on the upper one. The upper skin starts closed - a clip of radius 0 at the pointer, held in two
// custom properties - and on the flipped state opens past the window diagonal (~165vmax) while its 14 px blur
// eases to zero, so the edge is soft while it is small and crisp once the flip has landed. JavaScript only
// moves the origin and flips one state class; CSS animates the clip, so the flip survives any re-layout.
// A delegated listener on the trigger elements writes the pointer into the origin, so the change always grows
// out of where the visitor actually is.
//
// Our own build of the technique recorded in library/sources/sites/petrillo.yaml (study only - none of that
// site's markup, copy, code, fonts or assets are used). No third-party code (the YAML's `needs:` is empty):
// the curve is a CSS transition, the timing one custom property.
//
// Published contract: the host carries data-skin="a"|"b" plus the ACTIVE skin's --skin-ground / --skin-ink /
// --skin-mute, so chrome, pills and rules follow the skin without knowing this module exists;
// window.jevSkin = { active, flipped, flip(), unflip(), toggle() } for a page that wants the change on its own
// trigger (a chapter landing, a keyboard route).
import { reducedMotion, coarsePointer } from "../../demo-kit/kit.js";

const R = (shape, r, x, y) => {                       // the clip in the shape the design asked for
  if (shape === "ellipse") return `ellipse(${r} calc(${r} * .7) at ${x}px ${y}px)`;
  if (shape === "inset-iris") return `inset(${Math.max(0, 50 - r * 0.5)}%)`;
  if (shape === "polygon-diamond") return `polygon(${x}px ${y - r}px, ${x + r}px ${y}px, ${x}px ${y + r}px, ${x - r}px ${y}px)`;
  return `circle(${r} at ${x}px ${y}px)`;
};

export const defaults = {
  "skin-a-ground": "#ff0000", "skin-a-ink": "#000000",
  "skin-b-ground": "#0a0a0a", "skin-b-ink": "#ffffff",
  "accent": "#ff0000",
  "mute": null,                                 // null = the skin ink at partial alpha
  "blend-layer": true,                            // tell the page its ink layer should mix-blend (difference)
  "blend": "difference",                          // | exclusion | hard-light | normal
  "open-radius": 165,                             // vmax, comfortably past any window diagonal
  "close-radius": 0,                              // px
  "origin": "pointer",                            // | trigger-element-centre | last-tap | page-centre
  "open-blur": 14,                                // px, eased to 0 as the clip opens
  "duration": 0.68,                               // s
  "easing": "cubic-bezier(0.3,0.85,0.15,1)",
  "trigger-selectors": "a.work-link, [data-see-work]",
  "flip-persists": "until-pointer-leaves",        // | until-next-hover | until-next-chapter | forever
  "clip-shape": "circle",                         // | ellipse | inset-iris | polygon-diamond
  "swap-which-skin": "top-opens",                 // | top-closes | alternate-each-time
  "on-focus-visible": true,
  "on-tap": true,
  "guard-photography": true,                      // no flip while the pointer sits over an image being read
  "chrome-follows-skin": true,
  "announce-flip": false,
  "inject-skins": true,
};

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const host = (root && root.nodeType === 1) ? root : document.body;
  const off = [];
  let flipped = false, guarded = 0, live = null, altern = 0;
  let last = { x: Math.round(innerWidth / 2), y: Math.round(innerHeight / 2) };

  let skinA = null, skinB = null;
  if (k["inject-skins"]) {
    skinA = document.createElement("div");
    skinA.className = "cursor-origin-skin-flip-skin cursor-origin-skin-flip-skin-a";
    skinB = document.createElement("div");
    skinB.className = "cursor-origin-skin-flip-skin cursor-origin-skin-flip-skin-b";
    host.append(skinA, skinB);
  } else {
    skinA = host.querySelector(".cursor-origin-skin-flip-skin-a");
    skinB = host.querySelector(".cursor-origin-skin-flip-skin-b");
  }
  if (!skinA || !skinB) return { update: () => {}, state: () => ({ skins: 0 }), destroy: () => {} };

  function writeVars() {
    const g = flipped ? k["skin-b-ground"] : k["skin-a-ground"];
    const i = flipped ? k["skin-b-ink"] : k["skin-a-ink"];
    if (k["chrome-follows-skin"]) {
      host.style.setProperty("--skin-ground", g);
      host.style.setProperty("--skin-ink", i);
      host.style.setProperty("--skin-mute", k.mute || (flipped ? "rgba(255,255,255,.62)" : "rgba(0,0,0,.62)"));
      host.style.setProperty("--skin-ink-soft", flipped ? "rgba(255,255,255,.30)" : "rgba(0,0,0,.22)");
      host.style.setProperty("--blend", k.blend);
    }
    host.dataset.skin = flipped ? "b" : "a";
    // top-opens: the dark skin is the one that opens over the red; top-closes: the red skin closes off the dark
    const upperFirst = k["swap-which-skin"] === "top-closes";
    skinA.style.zIndex = (flipped === upperFirst) ? "2" : "1";
    skinB.style.zIndex = (flipped !== upperFirst) ? "2" : "1";
    if (k["swap-which-skin"] === "alternate-each-time") {
      const up = (altern % 2) ? skinA : skinB;
      up.style.zIndex = "2"; (up === skinA ? skinB : skinA).style.zIndex = "1";
    }
  }

  function apply() {
    const dur = (reducedMotion ? 0.02 : Math.max(0.05, +k["duration"])) + "s";
    const shape = k["clip-shape"];
    const open = `calc(${+k["open-radius"]} * 1vmax)`, close = `${+k["close-radius"]}px`;
    const { x, y } = last;
    const clipped = (k["swap-which-skin"] === "top-closes") ? skinA : skinB;
    const openState = flipped !== (k["swap-which-skin"] === "top-closes");
    skinA.style.background = k["skin-a-ground"];
    skinB.style.background = k["skin-b-ground"];
    [skinA, skinB].forEach((s) => {
      s.style.transition = `clip-path ${dur} ${k["easing"]}, filter ${dur} ${k["easing"]}`;
    });
    skinA.style.zIndex = skinB.style.zIndex = "";
    writeVars();
    const base = (clipped === skinB) ? skinA : skinB;
    base.style.clipPath = "none"; base.style.filter = "none";
    clipped.style.clipPath = R(shape, openState ? open : close, x, y);
    clipped.style.filter = openState ? "none" : `blur(${+k["open-blur"]}px)`;
    // the layer NOT clipped on this pass keeps the opposite state, so the next pass animates from it
    const other = (clipped === skinA) ? skinB : skinA;
    if (k["swap-which-skin"] === "alternate-each-time") {
      other.style.clipPath = R(shape, openState ? close : open, x, y);
    }
  }

  function origin(e, t) {
    if (k["origin"] === "trigger-element-centre" && t) {
      const r = t.getBoundingClientRect();
      last = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    } else if (k["origin"] !== "page-centre" && e && e.clientX != null) {
      last = { x: e.clientX, y: e.clientY };
    }
  }
  function flip(e, t) { if (!flipped) { flipped = true; origin(e, t); apply(); altern++;
    if (k["announce-flip"]) { if (!live) { live = document.createElement("div"); live.className = "cursor-origin-skin-flip-live";
      live.setAttribute("aria-live", "polite"); host.appendChild(live); } live.textContent = "the page has changed skin"; } } }
  function unflip() { if (flipped) { flipped = false; apply(); } }
  function toggle(e, t) { if (flipped) unflip(); else flip(e, t); }

  function overPhoto(e) {
    if (!k["guard-photography"] || !e || e.clientX == null) return false;
    const el = document.elementFromPoint(e.clientX, e.clientY);
    const hit = !!(el && el.closest && el.closest("img, figure, video, canvas, [data-photo]"));
    if (hit) guarded++;
    return hit;
  }
  const sel = k["trigger-selectors"];
  const near = (e) => (e && e.target && e.target.closest) ? e.target.closest(sel) : null;
  const over = (e) => { const t = near(e); if (!t) return; if (overPhoto(e)) return;
    if (k["flip-persists"] === "until-next-hover") toggle(e, t);
    else flip(e, t); };
  const leave = (e) => { if (!flipped || k["flip-persists"] === "forever") return;
    if (near(e)) return;
    if (e && e.relatedTarget && e.relatedTarget.closest && e.relatedTarget.closest(sel)) return;
    if (k["flip-persists"] === "until-pointer-leaves" || k["flip-persists"] === "until-next-hover") unflip(); };
  const focus = (e) => { const t = near(e); if (!t) return; if (!flipped) flip(e, t); };
  const tap = (e) => { const t = near(e); if (!t) return; toggle(e, t); };

  const bind = (type, fn) => { host.addEventListener(type, fn, true); off.push(() => host.removeEventListener(type, fn, true)); };
  if (sel) {
    bind("mouseover", over); bind("mouseout", leave);
    if (k["on-focus-visible"]) bind("focusin", focus);
    if (k["on-tap"] || coarsePointer) bind("pointerdown", tap);
  }
  writeVars(); apply();
  window.jevSkin = { flip: () => flip(null, null), unflip, toggle: () => toggle(null, null),
    get active() { return flipped ? "b" : "a"; }, get flipped() { return flipped; } };

  return {
    update(next) { Object.assign(k, next); if (!flipped) apply(); else { apply(); } },
    flip, unflip, toggle,
    state() { return { flipped, active: flipped ? "b" : "a", guarded, shape: k["clip-shape"] }; },
    destroy() { off.forEach(f => f()); skinA.remove(); skinB.remove(); live?.remove();
      ["--skin-ground", "--skin-ink", "--skin-mute", "--skin-ink-soft", "--blend"].forEach((v) => host.style.removeProperty(v));
      delete window.jevSkin; },
  };
}
