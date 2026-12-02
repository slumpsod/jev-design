
// library/features/intro-veil-collapse/feature.js
// Our own retelling of the intro hand-off described in library/sources/sites/laxspace.yaml (study only - no
// code, copy, fonts or assets of that site are used): a full-viewport veil with one letterspaced line that is
// resized to a short band anchored bottom-centre and then wiped to zero, so the veil and the page's footer rule
// are visibly the same element family. Pure DOM + CSS custom properties: the YAML's `needs:` is empty on purpose.
import { reducedMotion } from "../../demo-kit/kit.js";

export const defaults = {
  "veil-colour": "#000000",
  "label-colour": "#ffffff",
  "label": "View the work",             // one short uppercase line, the site name or an invitation
  "label-tracking": 0.3,                // em
  "label-size": 12,                   // px floor of the veil's caption
  "hold-time": 3,                    // seconds the veil sits before it hands off
  "collapse-time": 0.6,             // seconds of the wipe itself
  "collapse-easing": "cubic-bezier(.7,0,.3,1)",   // | ease-in | ease-in-out
  "band-height": 40,                  // px the veil shrinks to before it is wiped
  "band-width": 0,                    // px width of the band (0 = keep full width)
  "band-anchor": "bottom-centre",     // | bottom-left | bottom-right | top-centre
  "hands-off-to-rule": true,         // leave a rule of the same colour where the band died
  "rule-height": 2,                    // px of that handed-off rule
  "reveal-at": 0.6,                   // fraction of the wipe at which the page under it is let in
  "replay-on-route": false,          // play again on a route change (the page calls replay())
  "once-per-visit": true,            // a second visit in the session gets the page straight away
  "hide-label": false,               // a veil with no text at all
};

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const host = (root && root.nodeType === 1) ? root : document.body;
  const sessionKey = "jev-veil:" + (k["label"] || "").trim().slice(0, 24);
  if (k["once-per-visit"] && (k["seen"] || false)) k["hold-time"] = 0;

  const veil = document.createElement("div");
  veil.className = "intro-veil";
  const lab = document.createElement("span");
  lab.className = "intro-veil-label";
  lab.textContent = k["hide-label"] ? "" : String(k["label"]).toUpperCase();
  veil.appendChild(lab);
  const rule = document.createElement("div");
  rule.className = "intro-veil-rule";
  veil.dataset.anchor = k["band-anchor"];
  rule.style.opacity = "0";
  host.appendChild(veil);
  if (k["hands-off-to-rule"]) host.appendChild(rule);

  const apply = () => {
    const s = veil.style;
    s.setProperty("--veil", k["veil-colour"]);
    s.setProperty("--label", k["label-colour"]);
    s.setProperty("--tracking", k["label-tracking"] + "em");
    s.setProperty("--label-size", Math.max(9, Math.min(28, k["label-size"])) + "px");
    s.setProperty("--band", k["band-height"] + "px");
    s.setProperty("--band-w", (k["band-width"] ? k["band-width"] + "px" : "100%"));
    veil.dataset.anchor = k["band-anchor"];
    s.setProperty("--anchor", k["band-anchor"]);
    s.setProperty("--ease", k["collapse-easing"]);
    s.setProperty("--dur", k["collapse-time"] + "s");
    s.setProperty("--hold", k["hold-time"] + "s");
    rule.style.height = k["rule-height"] + "px";
    rule.style.background = k["veil-colour"];
    lab.style.display = k["hide-label"] ? "none" : "";
  };
  apply();

  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches || reducedMotion;
  let timers = [], done = false;
  const later = (fn, ms) => { timers.push(setTimeout(fn, ms)); };
  function play() {
    if (done) return;
    if (reduce) {                       // fallback: no size animation, a short fade only
      veil.style.transition = "opacity .2s linear";
      later(() => { veil.style.opacity = "0"; }, 200);
      later(() => { veil.remove(); rule.remove(); done = true; k["done-hook"] && k["done-hook"](); }, 420);
      return;
    }
    // stage 1: resize to the band (the veil becomes the footer band), stage 2: wipe to zero
    later(() => { veil.dataset.stage = "band"; }, Math.max(0, k["hold-time"]) * 1000);
    later(() => { veil.dataset.stage = "collapse"; }, Math.max(0, k["hold-time"]) * 1000 + 260);
    later(() => { veil.remove(); if (k["hands-off-to-rule"]) rule.style.opacity = "1"; done = true;
      k["done-hook"] && k["done-hook"](); }, Math.max(0, k["hold-time"]) * 1000 + 260 + k["collapse-time"] * 1000 + 40);
  }
  play();

  return {
    update(next) { Object.assign(k, next); apply(); },
    replay() { done = false; veil.style.display = ""; veil.dataset.stage = "veil"; lab.textContent = (k["hide-label"] ? "" : String(k["label"]).toUpperCase());
      veil.dataset.stage = "veil"; veil.appendChild(lab); host.appendChild(veil); play(); },
    skip() { done = true; veil.remove(); rule.remove(); },
    done(doneHook) { k["done-hook"] = doneHook; },
    destroy() { timers.forEach(clearTimeout); veil.remove(); rule.remove(); },
  };
}
