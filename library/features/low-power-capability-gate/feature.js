
// library/features/low-power-capability-gate/feature.js
// Our own retelling of the capability gate laxspace.co runs before it commits to a heavy 3D hero (recorded in
// library/sources/sites/laxspace.yaml, study only): a UA check, navigator.deviceMemory, hardwareConcurrency, a
// WEBGL_debug_renderer_info match against weak GPU names, and the coarse-pointer branch, all answering before
// anything expensive is built, and choosing a lighter mode rather than failing. DOM + one tiny WebGL probe only
// - no third-party code, matching the YAML's empty `needs:`.
import { CDN } from "../../demo-kit/kit.js";

export const defaults = {
  "memory-floor": 4,                 // GB
  "core-floor": 4,                 // hardwareConcurrency
  "weak-gpu-list": "Mali, PowerVR, Adreno, Intel UHD, integrated",
  "mobile-ua": true,                // treat /mobi|iphone|ipad|android/ in the UA as low power
  "coarse-pointer": true,           // (hover: none) and (pointer: coarse) counts as low power
  "light-mode": "pre-drawn-path",   // | css-only | still-image | empty-field
  "heavy-features": "3d hero, post pass, per-frame geometry rebuilds, shadows, glitch bursts",
  "report-flag": true,              // expose the verdict on the page (data attributes + a details element)
  "force-full": false,              // an author override to keep the heavy path anyway
  "skip-webgl-without-debug-info": true,
  "off-under": 650,                 // viewport width under which the heavy path is dropped
  "probe-precision": true,          // run the WEBGL_debug_renderer_info probe at all
};

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const host = (root && root.nodeType === 1) ? root : document.body;
  const reasons = [];
  const esc = (s) => s.trim().replace(/[^A-Za-z0-9 ]/g, (m) => "\\" + m);
  const weak = new RegExp(String(k["weak-gpu-list"]).split(",").map(esc).join("|"), "i");

  // ---- what the device actually is
  const ua = navigator.userAgent || "";
  if (k["mobile-ua"] && /mobi|iphone|ipad|android|chrome\/\d+\/mobile/i.test(ua)) reasons.push("mobile UA");
  if (k["coarse-pointer"] && matchMedia("(hover: none) and (pointer: coarse)").matches) reasons.push("coarse pointer");
  if (k["memory-floor"] && (navigator.deviceMemory || 8) < k["memory-floor"]) reasons.push("deviceMemory " + navigator.deviceMemory);
  if (k["core-floor"] && (navigator.hardwareConcurrency || 8) < k["core-floor"]) reasons.push("hardwareConcurrency " + navigator.hardwareConcurrency);
  if (k["off-under"] && innerWidth < k["off-under"]) reasons.push("viewport " + innerWidth + "px");

  let gpu = null, hasWebGL = false, hasDebugInfo = false;
  try {
    const c = document.createElement("canvas"); c.width = c.height = 1;
    const gl = c.getContext("webgl2") || c.getContext("webgl");
    if (gl) {
      hasWebGL = true;
      const ext = gl.getExtension("WEBGL_debug_renderer_info");
      hasDebugInfo = !!ext;
      if (ext) gpu = gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || null;
      if (!gpu && gl.getParameter) gpu = gl.getParameter(gl.VERSION) || null;
    }
  } catch (e) { reasons.push("webgl probe failed"); }
  if (!hasWebGL) reasons.push("no webgl");
  else if (gpu && weak.test(gpu)) reasons.push("weak gpu: " + gpu);
  else if (!hasDebugInfo && k["skip-webgl-without-debug-info"]) reasons.push("no WEBGL_debug_renderer_info");

  const heavy = reasons.length === 0 || k["force-full"];
  const verdict = heavy ? "full" : k["light-mode"];

  // ---- tell the page, so CSS and every feature can read it
  const attrs = {
    "capabilities": verdict,
    "heavy": String(heavy),
    "webgl": String(hasWebGL),
    "gpu": String(gpu || "unknown"),
    "reasons": reasons.join("; "),
  };
  const html = document.documentElement;
  Object.entries(attrs).forEach(([a, v]) => { html.dataset[a] = v; html.setAttribute("data-" + a, v); });
  window.__lowPower = !heavy;
  if (k["report-flag"]) {
    const d = document.createElement("details");
    d.className = "low-power-capability-gate-report";
    d.innerHTML = `<summary>render mode</summary><pre>${verdict} - ${reasons.join("; ") || "all checks passed"}</pre>`;
    d.open = false;
    host.appendChild(d);
  }
  window.dispatchEvent(new CustomEvent("capability-gate", { detail: { heavy, verdict, reasons } }));

  return {
    state() { return { heavy, verdict, reasons, gpu, hasWebGL, hasDebugInfo }; },
    update(next) {
      Object.assign(k, next);
      if ("force-full" in next) {
        const nowHeavy = next["force-full"] || String(html.dataset.heavy) === "true";
        html.dataset.heavy = String(nowHeavy);
        window.__lowPower = !nowHeavy;
      }
    },
    destroy() {
      Object.keys(attrs).forEach(a => { delete html.dataset[a]; html.removeAttribute("data-" + a); });
      window.__lowPower = false;
    },
  };
}