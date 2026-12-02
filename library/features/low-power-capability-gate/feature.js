// library/features/low-power-capability-gate/feature.js
//
// Asks what the device can do before anything expensive is built, so a weak one gets a lighter page on purpose rather
// than a broken heavy one. Every check and its reading is kept, the answer is on <html> for CSS and on one event for
// code, and it can keep watching: if real frames come in slow it steps down by itself.
// No library. The idea is recorded in library/sources/sites/laxspace.yaml (study only).

export const defaults = {
  "memory-floor": 4, "core-floor": 4,       // GB, logical cores; 0 skips the check
  "weak-gpu-list": "Mali-4, Mali-T, PowerVR SGX, Adreno (TM) 3, SwiftShader, llvmpipe, Software",
  "mobile-ua": true, "coarse-pointer": true,
  "off-under": 650,                         // px of viewport width; 0 skips it
  "save-data": true,                        // the visitor asked for less data
  "reduced-motion": false,                  // also counts as a reason
  "needs-webgl": true,
  "skip-webgl-without-debug-info": false,   // a browser that hides the GPU's name is not weak for that alone
  "probe-precision": true,
  "tolerance": 0,                           // how many failed checks are still let through
  "light-mode": "pre-drawn-path",           // the word the page gets when it is light
  "heavy-features": "",
  "force-full": false, "force-light": false,
  "watch": false, "fps-floor": 30, "watch-window": 3,   // step down after this many seconds under the floor
  "report-flag": false,                     // a small disclosure with the readings
};

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs }, host = root && root.nodeType === 1 ? root : document.body, html = document.documentElement, ac = new AbortController(); let checks = [], heavy = true, verdict = "full", slow = false, gpu = null, hasWebGL = false, hasDebugInfo = false, raf = 0, n = 0, tw = 0, bad = 0, rep = null, dead = false, lastKey = "";
  try { const c = document.createElement("canvas"); c.width = c.height = 1; const gl = c.getContext("webgl2") || c.getContext("webgl"); if (gl) { hasWebGL = true; if (k["probe-precision"]) { const x = gl.getExtension("WEBGL_debug_renderer_info"); hasDebugInfo = !!x; gpu = x ? gl.getParameter(x.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER); } gl.getExtension("WEBGL_lose_context")?.loseContext(); } } catch { /* no webgl */ }
  function judge() {
    const C = [], add = (id, reading, pass, why) => C.push({ id, reading: String(reading), pass, why }), m = navigator.deviceMemory, cores = navigator.hardwareConcurrency, list = String(k["weak-gpu-list"]).split(",").map(s => s.trim().toLowerCase()).filter(Boolean);
    add("webgl", hasWebGL ? "yes" : "none", hasWebGL || !k["needs-webgl"], "no webgl"); if (hasWebGL && k["probe-precision"]) { const w = list.find(x => (gpu || "").toLowerCase().includes(x)); add("gpu", gpu ? short(gpu) : "hidden", !w && (hasDebugInfo || !k["skip-webgl-without-debug-info"]), w ? "weak gpu: " + gpu : "no WEBGL_debug_renderer_info"); }
    if (k["core-floor"]) add("cores", cores ?? "not told", !cores || cores >= k["core-floor"], "hardwareConcurrency " + cores); if (k["memory-floor"]) add("memory", m ? (m >= 8 ? "8 GB or more" : m + " GB") : "not told", !m || m >= k["memory-floor"], "deviceMemory " + m); if (k["off-under"]) add("width", innerWidth + " px", innerWidth >= k["off-under"], "viewport " + innerWidth + "px"); if (k["coarse-pointer"]) { const c = matchMedia("(hover: none) and (pointer: coarse)").matches; add("pointer", c ? "touch" : "fine", !c, "coarse pointer"); } if (k["mobile-ua"]) { const mob = navigator.userAgentData?.mobile ?? /mobi|iphone|ipad|android/i.test(navigator.userAgent); add("device", mob ? "mobile" : "desktop", !mob, "mobile UA"); } if (k["save-data"]) { const s = !!navigator.connection?.saveData; add("data saver", s ? "on" : "off", !s, "data saver"); } if (k["reduced-motion"]) { const r = matchMedia("(prefers-reduced-motion: reduce)").matches; add("motion", r ? "reduced" : "full", !r, "reduced motion"); } if (slow) add("frames", "under " + k["fps-floor"], false, "slow frames");
    checks = C; const fails = C.filter(c => !c.pass); heavy = k["force-full"] ? true : k["force-light"] ? false : fails.length <= k.tolerance && !fails.some(f => f.id === "webgl" || f.id === "frames"); verdict = heavy ? "full" : k["light-mode"]; const reasons = fails.map(f => f.why), d = html.dataset; d.capabilities = verdict; d.heavy = String(heavy); d.webgl = String(hasWebGL); d.gpu = gpu || "unknown"; d.reasons = reasons.join("; "); window.__lowPower = !heavy; report(); const key = JSON.stringify([verdict, C]); if (key !== lastKey) { lastKey = key; window.dispatchEvent(new CustomEvent("capability-gate", { detail: state() })); }
  }
  const short = s => (s.match(/ANGLE \([^,]+, ([^,]+?)( Direct3D| \(0x|,|\)|$)/)?.[1] || s).replace(/ \(0x.*$/, "").slice(0, 42), state = () => ({ heavy, verdict, reasons: checks.filter(c => !c.pass).map(c => c.why), checks, gpu, hasWebGL, hasDebugInfo });
  function report() { if (!k["report-flag"]) { rep?.remove(); rep = null; return; } if (!rep) { rep = document.createElement("details"); rep.className = "low-power-capability-gate-report"; host.append(rep); } const s = document.createElement("summary"), ul = document.createElement("ul"); s.textContent = "Render mode: " + verdict; ul.append(...checks.map(c => { const li = document.createElement("li"); li.textContent = `${c.pass ? "pass" : "fail"}, ${c.id}: ${c.reading}`; return li; })); rep.replaceChildren(s, ul); }
  function watch(t) { raf = 0; if (dead || !k.watch || !heavy) return; if (document.hidden) { n = 0; tw = 0; } else { if (!tw) { tw = t; n = 0; } n++; if (t - tw >= 1000) { bad = n / (t - tw) * 1000 < k["fps-floor"] ? bad + 1 : 0; tw = t; n = 0; if (bad >= k["watch-window"]) { slow = true; judge(); return; } } } raf = requestAnimationFrame(watch); }
  const go = () => { if (k.watch && !raf) { tw = 0; bad = 0; raf = requestAnimationFrame(watch); } }; let tm = 0; addEventListener("resize", () => { clearTimeout(tm); tm = setTimeout(judge, 200); }, { signal: ac.signal }); judge(); go();
  return { state, update(x) { Object.assign(k, x); judge(); go(); }, recheck() { slow = false; bad = 0; judge(); go(); }, destroy() { dead = true; cancelAnimationFrame(raf); clearTimeout(tm); ac.abort(); rep?.remove(); ["capabilities", "heavy", "webgl", "gpu", "reasons"].forEach(a => delete html.dataset[a]); window.__lowPower = false; } };
}
