// library/features/object-bounds-css-sync/feature.js
//
// DOM furniture that has to stay glued to a WebGL object cannot be sized in rem. This module measures the object
// on the screen - the eight corners of its world bounding box, projected through the live camera - and writes the
// numbers to CSS custom properties on :root, so nav hit zones, an invitation oval and a caption band can each be
// placed with calc(50% + var(--object-width) * ratio). Re-measures when the stage resizes, when fonts land and
// while the read turns; when there is no renderer at all it falls back to an authored width in vw.
//
// Adapted from three.js (MIT, (c) three.js authors): Box3.setFromObject, Vector3.project(camera), and the
// camera.matrixWorldInverse the projection relies on (src/math/Box3.js, src/math/Vector3.js, examples/webgl
// alignment of DOM overlays to projected geometry). Written from our own reading of
// library/sources/sites/whitekids.yaml (study only - none of its code, copy or assets are used).
import { reducedMotion } from "../../demo-kit/kit.js";

export const defaults = {
  "from": null,                   // the host scene's handles (drag-scrub-page-turn's, or any scene's)
  "object": null,                 // or one Object3D directly; null = the handles' assembly
  props: "--object-width, --object-height, --window-height, --ui-offset",
  "measure-mode": "bbox-corners", // | sampled-surface | authored
  "include-children": true,
  "pad": 0,                       // px grown onto the measured box
  "ratio-height-over-width": 0.57143,
  "write-target": "root",         // | stage-element
  "debounce": 150,
  "re-measure-on": "resize-load-font-turn",   // | resize-and-load | resize-only
  "stage-height-prop": true,
  "min-object-width": 120,
  "type-floor": 13,
  "transition-props": false,
  "debug-outline": false,
  "static-fallback": "34vw",      // used when there is nothing to measure
};

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const stage = (root && root.nodeType === 1) ? root : document.body;
  const target = k["write-target"] === "stage-element" ? stage : document.documentElement;
  const names = String(k.props).split(",").map(s => s.trim()).filter(Boolean);
  let lastWrite = 0, raf = 0, ro = null, listeners = [];
  const box = { x0: 0, y0: 0, x1: 0, y1: 0, w: 0, h: 0, cx: 0, cy: 0 };

  const authored = () => {
    // nothing to measure: take the authored width in vw (or any length the page passed) and the ratio
    const w = stage.clientWidth || innerWidth, h = stage.clientHeight || innerHeight;
    const px = /vw/i.test(k["static-fallback"])
      ? (parseFloat(k["static-fallback"]) / 100) * w
      : (parseFloat(k["static-fallback"]) || w * 0.34);
    box.w = Math.max(k["min-object-width"], px);
    box.h = box.w * k["ratio-height-over-width"];
    box.cx = w / 2; box.cy = h * 0.47;
    box.x0 = box.cx - box.w / 2; box.y0 = box.cy - box.h / 2; box.x1 = box.cx + box.w / 2; box.y1 = box.cy + box.h / 2;
    return true;
  };

  function measured() {
    const H = k["from"] || k["object"] ? (k["from"] || {}) : {};
    const obj = (typeof k["object"] === "function" ? k["object"]() : k["object"])
      || (typeof H.assembly === "function" ? H.assembly() : H.assembly);
    const cam = typeof H.camera === "function" ? H.camera() : H.camera;
    const canvas = typeof H.renderer === "function" ? H.renderer()?.domElement : H.renderer?.domElement;
    if (!obj || !cam || !canvas) return false;
    const V3 = obj.position.constructor;                       // the host scene's own vector class, no extra import
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    const pts = [];
    obj.updateWorldMatrix(true, true);
    if (typeof obj.userData === "object" && obj.userData.__bbox) { /* reserved for a hand-authored box */ }
    // eight corners of the object's world bounding box (children included when asked)
    const g = new V3(), ext = new V3(), ctr = new V3();
    let acc = { min: new V3(Infinity, Infinity, Infinity), max: new V3(-Infinity, -Infinity, -Infinity) };
    const bump = (vx, vy, vz) => {
      acc.min.set(Math.min(acc.min.x, vx), Math.min(acc.min.y, vy), Math.min(acc.min.z, vz));
      acc.max.set(Math.max(acc.max.x, vx), Math.max(acc.max.y, vy), Math.max(acc.max.z, vz));
    };
    obj.traverse((o) => {
      if (!o.geometry || o.userData.excludeMeasure) return;
      if (!k["include-children"] && o !== obj) return;
      if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
      const b = o.geometry.boundingBox;
      b.getCenter(ctr); b.getSize(ext);
      o.updateWorldMatrix(false, false);
      for (let i = 0; i < 8; i++) {
        g.set(ctr.x + ((i & 1) ? ext.x / 2 : -ext.x / 2),
              ctr.y + ((i & 2) ? ext.y / 2 : -ext.y / 2),
              ctr.z + ((i & 4) ? ext.z / 2 : -ext.z / 2));
        g.applyMatrix4(o.matrixWorld);
        bump(g.x, g.y, g.z);
      }
    });
    if (!isFinite(acc.min.x)) return false;
    for (let i = 0; i < 8; i++) {
      const v = new V3(acc.min.x + ((i & 1) ? acc.max.x - acc.min.x : 0),
                       acc.min.y + ((i & 2) ? acc.max.y - acc.min.y : 0),
                       acc.min.z + ((i & 4) ? acc.max.z - acc.min.z : 0));
      v.project(cam);
      pts.push(v);
    }
    if (cam.updateMatrixWorld) cam.updateMatrixWorld(true);
    const r = canvas.getBoundingClientRect();
    const only = k["measure-mode"] === "sampled-surface" ? pts.slice(4) : pts;   // the top face only
    const xs = only.map(v => r.left + (v.x * 0.5 + 0.5) * r.width);
    const ys = only.map(v => r.top + (-v.y * 0.5 + 0.5) * r.height);
    box.x0 = Math.min(...xs) - k["pad"]; box.x1 = Math.max(...xs) + k["pad"];
    box.y0 = Math.min(...ys) - k["pad"]; box.y1 = Math.max(...ys) + k["pad"];
    box.w = Math.max(k["min-object-width"], box.x1 - box.x0);
    box.h = Math.max(1, box.y1 - box.y0);
    box.cx = (box.x0 + box.x1) / 2; box.cy = (box.y0 + box.y1) / 2;
    return true;
  }

  function write() {
    const w = stage.clientWidth || innerWidth, h = stage.clientHeight || innerHeight;
    const st = {
      "--object-width": Math.round(box.w) + "px",
      "--object-height": Math.round(box.h) + "px",
      "--object-centre-x": Math.round(box.cx) + "px",
      "--object-centre-y": Math.round(box.cy) + "px",
      "--object-top": Math.round(box.y0) + "px",
      "--object-bottom": Math.round(box.y1) + "px",
      "--window-height": (k["stage-height-prop"] ? Math.round(h) + "px" : "100vh"),
      "--ui-offset": Math.round(box.y1 - h / 2) + "px",
      "--type-floor": k["type-floor"] + "px",
    };
    const chosen = names.length ? Object.fromEntries(Object.entries(st).filter(([key]) => names.includes(key))) : st;
    Object.entries(chosen).forEach(([a, v]) => target.style.setProperty(a, v));
    window.__obsBox = { ...box };
    if (k["debug-outline"]) {
      target.style.setProperty("--dspt-debug", "1");
      stage.querySelectorAll(".obs-outline").forEach(n => {
        n.style.left = box.x0 + "px"; n.style.top = box.y0 + "px";
        n.style.width = (box.x1 - box.x0) + "px"; n.style.height = (box.y1 - box.y0) + "px";
      });
    }
  }

  function measure(now) {
    if (measured()) write();
    else if (authored()) write();
  }

  function schedule() {
    const now = performance.now();
    if (now - lastWrite < k["debounce"]) return;
    lastWrite = now;
    measure(now);
  }

  // keep the numbers honest: the stage's size, the fonts, and the read itself all move the object
  if (k["re-measure-on"] !== "resize-only") {
    if (k["re-measure-on"] === "resize-load-font-turn") {
      if (document.fonts?.ready) document.fonts.ready.then(() => measure());
      let turnPrev = null;
      const tick = () => {
        raf = requestAnimationFrame(tick);
        const H = k["from"];
        const p = H && (typeof H.progress === "object" ? H.progress.value : null);
        if (p !== turnPrev) { turnPrev = p; schedule(); }
      };
      raf = requestAnimationFrame(tick);
    } else if (document.fonts?.ready) document.fonts.ready.then(() => measure());
  }
  ro = new ResizeObserver(() => measure());
  ro.observe(stage);
  const onResize = () => measure();
  addEventListener("resize", onResize, { passive: true });
  measure();                       // an authored read first, so the furniture is never unplaced
  if (k["debug-outline"]) {
    const n = document.createElement("div"); n.className = "obs-outline"; stage.appendChild(n);
  }

  return {
    state: () => ({ ...box }),
    measure: () => measure(),
    update(next) {
      Object.assign(k, next);
      measure();
    },
    destroy() {
      cancelAnimationFrame(raf);
      ro.disconnect();
      removeEventListener("resize", onResize);
      stage.querySelectorAll(".obs-outline").forEach(n => n.remove());
      names.forEach(nm => target.style.removeProperty(nm));
    },
  };
}
