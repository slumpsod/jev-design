// library/features/scattered-keepsake-cluster/feature.js
// Photographed keepsakes placed around the wordmark like pinned prints, each with a marker note,
// each a grab target for the cursor effects. All content comes from the `pieces` knob - the module
// ships no copy, no photos and no libraries. Our own build of the technique described in
// library/sources/sites/found.yaml (study only).
import { reducedMotion, coarsePointer } from "../../demo-kit/kit.js";

export const defaults = {
  "count": 5,
  "pieces": [],                    // [{src, alt, note, x, y, w, rot, depth, kind, title, body, dark, glass, note-at, note-rot}]
                                   // kind: "cutout" (a transparent object picture: kit cutouts()), "print" (a photo), "card" (glass text card)
                                   // glass: [top%, height%, rot] a frosted glass card in front of part of the object
                                   // phone: {x, y, w, rot, note-at, hide, ...} overrides used on a portrait window
                                   // note-at: [x%, y%] where the note is written on the object; note-rot: degrees
  "tilt": 0,
  "width": 280,
  "annotation-font": "",
  "annotation-colour": "#101010",
  "glass-cards": true,
  "parallax": 0,
  "draggable": true,               // pick a keepsake up, throw it, leave it somewhere else
  "throw": 0.9,                    // how far a thrown piece slides (0 = stops dead)
  "bounds": 0.5,                   // share of a piece that has to stay on the stage
  "entrance": "deal",              // | fade | none
  "drop-outer-on-short": true,
  "alt-text": "object name plus where it was found",
  "anchor-attribute": "data-web-anchor",
  "off-limit-attribute": "data-no-spider",
  "annotations": "handwritten",
  "click-opens-card": true,
  "shadow": 0.34,                  // drop-shadow strength under cut-outs (follows their outline)
  "hover-lift": 8,                 // design units an object rises under the pointer
  "float": 0,                      // design units of slow idle bob (0 = still)
};

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const stage = (root.matches && root.matches(".viewport-scale-frame-stage")) ? root
    : (root.querySelector(".viewport-scale-frame-stage") || root);
  const layer = document.createElement("div");
  layer.className = "keepsake-cluster";
  layer.setAttribute("aria-label", "Keepsakes");
  stage.appendChild(layer);
  const state = { top: 10, moved: new Map(), pieces: [], pointer: { x: innerWidth / 2, y: innerHeight / 2 }, parallax: false };
  let raf = 0;
  const short = matchMedia("(max-height: 560px)");
  const narrow = matchMedia("(max-aspect-ratio: 1/1)");      // portrait: a piece's own `phone` placement wins

  function build() {
    layer.textContent = "";
    state.pieces = [];
    const list = (k.pieces || []).slice(0, Math.max(2, k["count"] | 0));
    list.forEach((p0, i) => {
      const p = narrow.matches && p0.phone ? { ...p0, ...p0.phone } : p0;
      if (p.hide) return;
      const fig = document.createElement("figure");
      const kind = p.kind || (p.cutout ? "cutout" : "print");
      fig.className = "keepsake keepsake-" + kind + (p.dark ? " keepsake-dark" : "");
      fig.style.setProperty("--kx", p.x + "vw");
      fig.style.setProperty("--ky", p.y + "%");
      fig.style.setProperty("--kw", String(p.w || k["width"]));      // unitless: CSS multiplies by --u
      fig.style.setProperty("--krot", ((p.rot || 0) + (k["tilt"] | 0)) + "deg");
      fig.style.setProperty("--kdepth", String(p.depth != null ? p.depth : (i % 3) * 0.5));
      fig.style.setProperty("--kshadow", String(k["shadow"]));
      fig.style.setProperty("--klift", String(k["hover-lift"]));
      fig.style.setProperty("--kfloat", String(k["float"]));
      fig.style.setProperty("--kdelay", (-(i * 1.7)).toFixed(2) + "s");
      fig.setAttribute(k["anchor-attribute"], "");
      const body = document.createElement("div");
      body.className = "keepsake-body";
      fig.append(body);
      if (kind === "card") {
        const t = document.createElement("p"); t.className = "card-title"; t.textContent = p.title || "";
        const b = document.createElement("p"); b.className = "card-body"; b.textContent = p.body || "";
        body.append(t, b);
      } else {
        const im = document.createElement("img");
        im.src = p.src; im.alt = p.alt || p.note || k["alt-text"];
        im.decoding = "async"; im.draggable = false;
        body.append(im);
      }
      if (p.glass && k["glass-cards"] && kind !== "card") {             // a frosted card standing in front of part of the object
        const [top, h, rot] = [].concat(p.glass);
        const g = document.createElement("span");
        g.className = "keepsake-glass";
        g.style.setProperty("--gt", (top ?? 45) + "%");
        g.style.setProperty("--gh", (h ?? 60) + "%");
        g.style.setProperty("--gr", (rot ?? 4) + "deg");
        body.append(g);
      }
      const note = document.createElement("figcaption");
      note.className = "keepsake-note " + (k["annotations"] === "handwritten" ? "note-hand"
        : k["annotations"] === "none" ? "note-off" : "note-type");
      note.style.setProperty("--k-annotation", k["annotation-colour"]);
      if (k["annotation-font"]) note.style.fontFamily = k["annotation-font"];
      if (p["note-at"]) { note.style.setProperty("--nx", p["note-at"][0] + "%"); note.style.setProperty("--ny", p["note-at"][1] + "%"); note.classList.add("note-placed"); }
      if (p["note-rot"] != null) note.style.setProperty("--nrot", p["note-rot"] + "deg");
      note.textContent = p.note || "";
      (kind === "card" ? fig : body).append(note);
      if (short.matches && k["drop-outer-on-short"] && (i === 0 || i === list.length - 1)) fig.classList.add("keepsake-dropped");
      if (k["click-opens-card"]) {
        fig.tabIndex = 0;
        fig.addEventListener("keydown", e => {
          if (e.key === "Enter") openCard({ ...p, el: fig });
        });
        fig.addEventListener("click", () => { if (!fig.dataset.dragged) openCard({ ...p, el: fig }); });
      }
      fig.style.setProperty("--kin", k.entrance === "none" || reducedMotion || state.shown ? "0" : "1"); fig.dataset.entrance = state.shown ? "none" : k.entrance; fig.style.setProperty("--kno", i);
      if (k.draggable) drag(fig, i);
      layer.append(fig);
      state.pieces.push({ el: fig, depth: (p.depth != null ? p.depth : (i % 3) * 0.5) });
    });
  }

  function drag(fig, i) {                            // a hand, not a cursor: it lifts, follows with a little lag, and slides when let go
    const d = state.moved.get(i) || { x: 0, y: 0, r: 0 }; state.moved.set(i, d); let vx = 0, vy = 0, on = false, raf = 0, lx = 0, ly = 0, sx = 0, sy = 0, travelled = 0, last = 0, tx = d.x, ty = d.y;
    const put = () => { fig.style.setProperty("--kdx", d.x.toFixed(1) + "px"); fig.style.setProperty("--kdy", d.y.toFixed(1) + "px"); fig.style.setProperty("--kdr", d.r.toFixed(2) + "deg"); }; put();
    const limit = () => { const a = fig.getBoundingClientRect(), b = stage.getBoundingClientRect(), keep = 1 - k.bounds, ox = Math.max(b.left - a.left - a.width * keep, Math.min(0, b.right + a.width * keep - a.right)), oy = Math.max(b.top - a.top - a.height * keep, Math.min(0, b.bottom + a.height * keep - a.bottom)); return [ox > 0 || a.right > b.right + a.width * keep ? ox : 0, oy > 0 || a.bottom > b.bottom + a.height * keep ? oy : 0]; };
    const step = now => { const dt = Math.min(.04, (now - last) / 1000 || .016); last = now; raf = 0;
      if (on) { const q = reducedMotion ? 1 : 1 - Math.exp(-dt * 22), px = d.x, py = d.y; d.x += (tx - d.x) * q; d.y += (ty - d.y) * q; vx += ((d.x - px) / dt - vx) * .3; vy += ((d.y - py) / dt - vy) * .3; d.r += (Math.max(-14, Math.min(14, vx * .012)) - d.r) * .2; }
      else { const f = Math.exp(-dt * (1 / Math.max(.05, k.throw)) * 3.2); d.x += vx * dt; d.y += vy * dt; vx *= f; vy *= f; const [ox, oy] = limit(); if (ox) { d.x += ox * .3; vx *= -.35; } if (oy) { d.y += oy * .3; vy *= -.35; } if (Math.hypot(vx, vy) < 6 && !ox && !oy) { put(); return; } }
      put(); raf = requestAnimationFrame(step); };
    fig.addEventListener("pointerdown", e => { if (e.button) return; on = true; delete fig.dataset.dragged; travelled = 0; lx = e.clientX; ly = e.clientY; sx = d.x; sy = d.y; tx = sx; ty = sy; vx = vy = 0; fig.setPointerCapture(e.pointerId); fig.classList.add("is-held"); fig.style.zIndex = ++state.top; last = performance.now(); raf ||= requestAnimationFrame(step); });
    fig.addEventListener("pointermove", e => { if (!on) return; tx = sx + e.clientX - lx; ty = sy + e.clientY - ly; travelled = Math.max(travelled, Math.hypot(tx - sx, ty - sy)); if (travelled > 6) fig.dataset.dragged = "1"; });
    const up = () => { if (!on) return; on = false; fig.classList.remove("is-held"); if (reducedMotion || !k.throw) vx = vy = 0; if (!raf) { last = performance.now(); raf = requestAnimationFrame(step); } };
    fig.addEventListener("pointerup", up); fig.addEventListener("pointercancel", up);
    fig.addEventListener("keydown", e => { const m = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (!m) return; e.preventDefault(); d.x += m[0] * 24; d.y += m[1] * 24; put(); });
  }

  function openCard(p) {
    const first = p.el && p.el.querySelector ? p.el.querySelector("img") : null;
    stage.dispatchEvent(new CustomEvent("card-open", { bubbles: true,
      detail: { title: p.title || (first && first.alt) || p.note, note: p.note,
                src: p.src || (first && first.src), alt: p.alt || (first && first.alt), kind: p.kind } }));
  }

  function loop() {                                   // pointer parallax: near pieces move against the cursor
    raf = requestAnimationFrame(loop);
    if (reducedMotion) return;
    const mx = state.pointer.x / innerWidth - 0.5, my = state.pointer.y / innerHeight - 0.5;
    for (const p of state.pieces) {
      const d = p.depth * k["parallax"];
      p.el.style.setProperty("--kpx", (-mx * d).toFixed(2) + "px");
      p.el.style.setProperty("--kpy", (-my * d).toFixed(2) + "px");
    }
  }
  const onMove = e => { state.pointer.x = e.clientX; state.pointer.y = e.clientY; };
  const onR = () => { const key = [narrow.matches, short.matches].join(); if (key !== state.key) { state.key = key; state.moved.clear(); build(); } };
  addEventListener("pointermove", onMove, true);
  addEventListener("resize", onR, true);

  state.key = [narrow.matches, short.matches].join(); build(); state.shown = true;
  if (k["parallax"] && !reducedMotion) raf = requestAnimationFrame(loop);

  return {
    update(next) {
      Object.assign(k, next);
      if ("entrance" in next && next.entrance !== state.ent) { state.shown = false; state.ent = next.entrance; }
      build(); state.shown = true;
      if (raf) cancelAnimationFrame(raf);
      raf = (k["parallax"] && !reducedMotion) ? requestAnimationFrame(loop) : 0;
    },
    destroy() {
      layer.remove();
      if (raf) cancelAnimationFrame(raf);
      removeEventListener("pointermove", onMove, true);
      removeEventListener("resize", onR, true);
    },
    state, values: k,
  };
}
