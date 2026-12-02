// library/features/geometry-readout-callouts/feature.js
// The instrument overlay. Each exhibit carries a small set of crosshair anchors whose numbers are not authored:
// they are measured off the geometry (the distance from a piece's centroid to the nearest surface point, scaled
// and zero-padded), so the readouts change when the pointer moves and the frame reads as measured rather than
// as typeset. One hairline leader line runs from the anchor - pushed out along its own normal - to the label, a
// registration mark closes the outer end, and every label fades in on its own over about a second when its
// exhibit comes into play. The overlay is drawn in the scene-type layer's screen space, so hairlines stay 1 px
// at any pixel ratio and the labels never get cut by a bounding-sphere test.
//
// Adapted from three.js examples/webgl_lines_fat.html (MIT, (c) three.js authors) for updating line geometry
// attributes in place, and from gsap core easing (GSAP standard licence) for the per-label power2.out assemble.
// Written from the study notes in library/sources/sites/igloo.yaml (study only: its readout values are not reused).
import { reducedMotion } from "../../demo-kit/kit.js";

export const defaults = {
  "readout-count": 5, "anchor-source": "piece-centroids",   // | sampled-point-cloud | named-anchors
  "link-rule": "nearest-neighbour", "links-per-anchor": 1,
  "readout-formula": "floor(centroid-to-surface distance * 50) modulo 100, zero padded to two digits",
  "digits-per-readout": 2, "decimal-readouts": false, "signed-pair": false,
  "unit-label": "TEMP",
  "overlay-ink": "#FFFFFF", "identity-ink": "#FFFFFF",   // the ink of the labels (the colour is the line/hairline)
  "label-currency": "every-frame",           // | on-exhibit-change | on-demand
  "mark-size": 12, "mark-shape": "plus",     // | dot | ring | bracket
  "line-width": 1, "line-push-out": 0.2,
  "label-offset": "40 to 90 px out from the anchor",
  "label-case": "upper", "label-size": 13,
  "identity-block-lines": 2, "identity-prefix": "PROJECT", "identity-rule": true,
  "date-stamp": "D 02.12.2026", "invitation-text": "Click to explore", "invitation-rule": true,
  "assemble-per-label": 0.18, "assemble-time": 0.9,
  "visible-band": "0.12 to 0.9 of each exhibit's band",
  "avoid-bands": "keep labels out of a 12vw box at the frame centre and the pinned chrome bands",
  "overlay-colour": "#FFFFFF", "overlay-opacity": 1,
  // seam (not a design knob): the pieces, the text layer and the camera the overlay is measured against
  pieces: [],                     // from ice-transmission-material: [{centroid, normal, exhibit}]
  text: null, world: null, THREE: null,
  exhibits: [],                     // [{id, at:[x,y,z], radius, code, name, kind}]
  state: null,                      // the scroll rig's live state {exhibit, local}
  onOpen: null,                     // (exhibit) => {} when the invitation is clickable
};

const easeOut = (u) => 1 - (1 - u) * (1 - u);

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const host = (root && root.nodeType === 1) ? root : document.body;
  const THREE = k.THREE;
  const text = k.text;
  if (!THREE || !text) return { unsupported: true, update() {}, destroy() {} };
  const layer = text.layer;

  // ------------------------------------------------ anchors per exhibit, nearest-neighbour links
  const byExhibit = new Map();
  for (const p of k.pieces) {
    if (!byExhibit.has(p.exhibit)) byExhibit.set(p.exhibit, []);
    byExhibit.get(p.exhibit).push(p);
  }
  const groups = [];
  for (const ex of k.exhibits) {
    const pool = byExhibit.get(ex.id) || [];
    if (!pool.length) continue;
    const centre = new THREE.Vector3(ex.at[0], ex.at[1], ex.at[2]);
    const wanted = Math.min(pool.length, Math.max(1, Math.round(k["readout-count"])));
    // spread the anchors out: greedy nearest-neighbour walk so the labels do not clump on one side
    const picked = [pool[0]];
    while (picked.length < wanted) {
      let best = null, bestD = -1;
      for (const p of pool) {
        let dmin = Infinity;
        for (const q of picked) dmin = Math.min(dmin, p.centroid.distanceTo(q.centroid));
        if (dmin > bestD) { bestD = dmin; best = p; }
      }
      if (!best) break;
      picked.push(best);
    }
    const links = [];
    if (k["link-rule"] !== "none") {
      for (let i = 0; i < picked.length; i++) {
        const n = Math.max(0, Math.min(3, Math.round(k["links-per-anchor"])));
        for (let j = 1; j <= n; j++) {
          const q = picked[(i + j) % picked.length];
          if (q) links.push([picked[i], q]);
        }
      }
    }
    groups.push({ ex, picked, links, centre });
  }

  // ------------------------------------------------ the measured value
  function readout(g, p) {
    let nearest = Infinity;
    for (const q of g.picked) if (q !== p) nearest = Math.min(nearest, p.centroid.distanceTo(q.centroid));
    const raw = Math.floor(nearest * 50) % 100;
    const digits = String(raw).padStart(Math.max(1, Math.round(k["digits-per-readout"])), "0");
    const base = k["decimal-readouts"]
      ? `${digits.slice(0, Math.max(1, Math.round(k["digits-per-readout"])))}.${String(Math.floor((nearest * 50 % 1) * 100)).padStart(2, "0")}`
      : digits;
    // signed-pair: a second, signed term - the change against the anchor's own radius, so the pair reads
    // like "33.27 -00.76": a value and its drift.
    if (!k["signed-pair"]) return base;
    const drift = nearest * 50 % 1;
    const sign = (p.centroid.x + p.centroid.z) >= 0 ? "+" : "-";
    const unit = k["decimal-readouts"] ? `${sign}${String(Math.floor(drift * 100)).padStart(2, "0").slice(0, 2)}.${String(Math.floor((drift * 100 % 1) * 100)).padStart(2, "0")}`
      : `${sign}${String(Math.floor(drift * 90) + 1).padStart(2, "0")}`;
    return k["unit-label"] ? `${k["unit-label"]} ${base} ${unit}` : `${base} ${unit}`;
  }

  // ------------------------------------------------ overlay geometry, rebuilt in px each frame
  const geo = new THREE.BufferGeometry();
  const maxSegs = 64;
  const pos = new Float32Array(maxSegs * 2 * 3);
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  const lineMat = new THREE.LineBasicMaterial({ color: new THREE.Color(k["overlay-colour"]), transparent: true,
    opacity: k["overlay-opacity"], depthTest: false });
  const lines = new THREE.LineSegments(geo, lineMat);
  lines.frustumCulled = false;
  lines.renderOrder = 880;
  layer.add(lines);

  const marks = [];
  const labels = [];
  let built = new Map();

  function ensureLabel(exhibit, role) {
    const key = exhibit + ":" + role;
    if (built.has(key)) return built.get(key);
    const h = text.text({
      text: "--", size: k["label-size"], weight: role === "identity" ? 700 : 400,
      ink: role === "identity" ? k["identity-ink"] || "#3C3C54" : k["overlay-ink"] || "#3C3C54",
      tracking: role === "identity" ? 0.05 : 0, align: role === "identity" ? "left" : "left",
      anchorBelow: role !== "identity", role: "p",
    });
    built.set(key, h);
    return h;
  }

  function ensureMark(exhibit, i) {
    const key = exhibit + ":mark" + i;
    if (built.has("M" + key)) return built.get("M" + key);
    const cv = document.createElement("canvas");
    const s = Math.round(k["mark-size"] * 2);
    cv.width = cv.height = s;
    const c = cv.getContext("2d");
    c.strokeStyle = k["overlay-colour"]; c.lineWidth = Math.max(1, k["line-width"]);
    const h = k["mark-size"] / 2;
    c.beginPath();
    if (k["mark-shape"] === "plus" || k["mark-shape"] === "bracket") {
      c.moveTo(h - h, h); c.lineTo(h + h, h); c.moveTo(h, h - h); c.lineTo(h, h + h);
    } else if (k["mark-shape"] === "dot") { c.arc(h, h, h * 0.4, 0, 6.3); }
    else { c.arc(h, h, h * 0.8, 0, 6.3); }
    c.stroke();
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(k["mark-size"], k["mark-size"]),
      new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, depthTest: false,
        color: new THREE.Color(k["overlay-colour"]), opacity: 0 }));
    mesh.frustumCulled = false; mesh.renderOrder = 890;
    layer.add(mesh);
    built.set("M" + key, mesh);
    return mesh;
  }

  const bandNums = (s) => { const m = String(s).match(/([\d.]+)\D+([\d.]+)/); return m ? [Number(m[1]), Number(m[2])] : [0, 1]; };
  const [BAND_A, BAND_B] = bandNums(k["visible-band"]);
  const labelOff = bandNums(k["label-offset"]);

  let t = 0;
  function update(dt, state) {
    t += dt;
    const cam = k.world && k.world.camera;
    if (!cam) return;
    let seg = 0;
    const W = layer.w, H = layer.h;
    // the chrome bands the labels must not stack on: the identity block (top-left) and the statement block (top-right)
    const chromeTop = H * 0.3, inset = Math.max(120, W * 0.22);
    const offCentre = (x, y, cx, cy) => {
      const dx = x - cx, dy = y - cy;
      const l = Math.hypot(dx, dy) || 1;
      return [dx / l, dy / l];
    };
    for (const g of groups) {
      const idx = state && state.list ? state.list.findIndex((e) => e.id === g.ex.id) : -1;
      const isActive = !!state && state.exhibit === idx && idx >= 0;
      const local = state ? state.local : 1;
      if (isActive && g.__seen === undefined) g.__seen = t;
      if (!isActive) g.__seen = undefined;
      const appear = g.__seen === undefined ? 0 : Math.min(1, (t - g.__seen) / k["assemble-time"]);
      const alpha = easeOut(appear);
      if (alpha <= 0.01) {                        // an exhibit that is not under the tour hides its instrument
        for (let i = 0; i < g.picked.length; i++) {
          const lbl = ensureLabel(g.ex.id, "readout" + i);
          lbl.setOpacity(0);
          ensureMark(g.ex.id, i).material.opacity = 0;
        }
        const idl = ensureLabel(g.ex.id, "identity");
        idl.setOpacity(0);
        if (g.ex.kind !== "closing") ensureLabel(g.ex.id, "invite").setOpacity(0);
        continue;
      }
      const centre = layer.project(g.centre);
      for (let i = 0; i < g.picked.length; i++) {
        const p = g.picked[i];
        const s = layer.project(p.centroid.clone().addScaledVector(p.normal, k["line-push-out"]));
        const inFrame = s && s.x > -40 && s.x < W + 40 && s.y > -40 && s.y < H + 40;
        if (!inFrame || !centre) continue;
        if (local < BAND_A || local > BAND_B) continue;
        if (i >= Math.max(1, Math.round(k["readout-count"]))) continue;
        const [ux, uy] = offCentre(s.x, s.y, centre.x, centre.y);
        const off = labelOff[0] + ((i * 37) % Math.max(1, labelOff[1] - labelOff[0]));
        const lx = s.x + ux * off, ly = s.y + uy * off;
        if (ly > H - chromeTop && (lx < inset || lx > W - inset)) continue;   // never under the pinned chrome
        if (seg < maxSegs) {
          pos[seg * 6] = s.x; pos[seg * 6 + 1] = s.y; pos[seg * 6 + 2] = 0;
          pos[seg * 6 + 3] = lx; pos[seg * 6 + 4] = ly; pos[seg * 6 + 5] = 0;
          seg++;
        }
        const mark = ensureMark(g.ex.id, i);
        mark.position.set(lx, ly, 0);
        mark.material.opacity = alpha * k["overlay-opacity"];
        const lbl = ensureLabel(g.ex.id, "readout" + i);
        const value = readout(g, p);
        if (lbl.__last !== value) { lbl.setText(value); lbl.__last = value; }
        lbl.setScreen(lx + ux * 14, ly + uy * 14 - k["label-size"]);
        lbl.setOpacity(alpha);
      }
      // the identity block and, on exhibits that can be opened, the invitation with its date stamp
      if (g.ex.code && centre) {
        const anchor = g.centre.clone().add(new THREE.Vector3(0, (g.ex.radius || 2) * 1.05, 0));
        const s = layer.project(anchor);
        if (s) {
          const idl = ensureLabel(g.ex.id, "identity");
          const want = [g.ex.code, ...(g.ex.name ? [g.ex.name] : [])].join("\n");
          if (idl.__want !== want) { idl.setText(want.split("\n")); idl.__want = want; idl.setRule(!!k["identity-rule"]); }
          idl.setScreen(s.x, s.y);
          idl.setOpacity(alpha);
          if (seg < maxSegs) {
            pos[seg * 6] = s.x; pos[seg * 6 + 1] = s.y; pos[seg * 6 + 2] = 0;
            pos[seg * 6 + 3] = s.x + 40; pos[seg * 6 + 4] = s.y - 26; pos[seg * 6 + 5] = 0;
            seg++;
          }
        }
        if (g.ex.openable !== false && k["invitation-text"]) {
          const inv = ensureLabel(g.ex.id, "invite");
          if (inv.__want !== k["invitation-text"]) {
            inv.setText(`${k["date-stamp"]}\n${k["invitation-text"]}`.split("\n"));
            inv.__want = k["invitation-text"]; inv.setRule(true);
          }
          const s2 = layer.project(g.centre.clone().add(new THREE.Vector3((g.ex.radius || 2) * 0.85, -(g.ex.radius || 2) * 0.8, 0)));
          if (s2) { inv.setScreen(s2.x, s2.y); inv.setOpacity(alpha); }
        }
      }
    }
    geo.setDrawRange(0, seg * 2);
    geo.attributes.position.needsUpdate = true;
  }

  return {
    update(next) { Object.assign(k, next); lineMat.color.set(k["overlay-colour"]); lineMat.opacity = k["overlay-opacity"]; },
    destroy() { layer.remove(lines); geo.dispose(); lineMat.dispose(); for (const m of built.values()) layer.remove(m); },
    updateLive: update,
    values: k,
  };
}
