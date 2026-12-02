// library/features/webfont-text-gate/feature.js
//
// Type arrives when its own faces arrive, and never later than a cap. The canvas, the loader and the controls
// stay outside the gate, because they are what tells a visitor the page is alive while the copy waits.
//
// Recipe (the YAML `how`): (1) preload only the faces the first screen paints in, crossorigin, high priority;
// (2) start the document hiding the copy containers with visibility (not display, so layout is measured once and
// nothing shifts), and add the ready class to the root when the critical faces resolve; (3) a cap timer adds the
// same class regardless, so a slow or blocked CDN produces readable fallback type instead of a blank page. The
// class is written once and never removed. No library is imported: this is the font loading api and one class.
export const defaults = {
  "critical-faces": [],                     // hrefs to preload, or "family@400,500" names already in a <link>
  "gate-targets": "[data-gate]",            // the copy containers only
  "ready-class": "fonts-ready",
  cap: 1500,
  "gate-mode": "visibility-hidden",         // | opacity-fade
  "preload-as": "font",
  "fetch-priority": "high",
  "fallback-stack": "",                       // metric-honest stack written onto --gate-fallback
  "per-route-faces": true,
  "reveal-after-ready": "own-reveal-features",
  "measure-adjust": false,
};

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const docEl = document.documentElement;
  const CL = "jevg";
  docEl.classList.add(CL + "-root");

  for (const href of (k["critical-faces"] || [])) {
    if (typeof href !== "string") continue;
    const l = document.createElement("link");
    l.rel = "preload"; l.as = k["preload-as"]; l.crossOrigin = "anonymous";
    if (k["fetch-priority"]) l.setAttribute("fetchpriority", k["fetch-priority"]);
    l.href = href;
    document.head.appendChild(l);
  }
  if (k["fallback-stack"]) docEl.style.setProperty("--gate-fallback", k["fallback-stack"]);

  const targets = [...document.querySelectorAll(k["gate-targets"])];
  targets.forEach((t) => t.classList.add(CL + "-hidden"));
  if (k["gate-mode"] === "opacity-fade") targets.forEach((t) => t.classList.add(CL + "-fade"));

  let written = false;
  const reveal = (why) => {
    if (written) return;
    written = true;
    docEl.classList.add(k["ready-class"]);
    targets.forEach((t) => t.classList.remove(CL + "-hidden", CL + "-fade"));
    document.dispatchEvent(new CustomEvent("fonts:ready", { detail: { why }, bubbles: false }));
  };
  const timer = setTimeout(() => reveal("cap"), Math.max(400, k.cap));
  const faces = k["critical-faces"].filter((f) => typeof f === "string" && !/^https?:|^\/\//.test(f) && !f.startsWith("/"));
  (document.fonts?.ready || Promise.resolve()).then(() => reveal("faces")).catch(() => reveal("cap-err"));
  if (k["ready-class"] === "fonts-ready" && docEl.classList.contains("fonts-ready")) reveal("already");
  // reduced motion does not change the gate: it is not motion, and a fallback flash is still a flash

  return {
    update(n) {
      Object.assign(k, { ...defaults, ...n });
      targets.forEach((t) => t.classList.add(CL + "-hidden"));
      if (written) { reveal("update"); }
    },
    destroy() {
      clearTimeout(timer);
      targets.forEach((t) => t.classList.remove(CL + "-hidden", CL + "-fade"));
    },
  };
}
