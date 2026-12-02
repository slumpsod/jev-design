// library/features/scattered-keepsake-cluster/feature.js
// Photographed keepsakes placed around the wordmark like pinned prints, each with a marker note,
// each a grab target for the cursor effects. All content comes from the `pieces` knob - the module
// ships no copy, no photos and no libraries. Our own build of the technique described in
// library/sources/sites/found.yaml (study only).
import { reducedMotion, coarsePointer } from "../../demo-kit/kit.js";

export const defaults = {
  "count": 5,
  "pieces": [],                    // [{src, alt, note, x, y, w, rot, depth, kind, title, body, dark}]
  "tilt": 0,
  "width": 280,
  "gap-band": 30,
  "annotation-font": "",
  "annotation-colour": "#101010",
  "glass-cards": true,
  "parallax": 0,
  "nudge-on-touch": false,
  "drop-outer-on-short": true,
  "alt-text": "object name plus where it was found",
  "anchor-attribute": "data-web-anchor",
  "off-limit-attribute": "data-no-spider",
  "annotations": "handwritten",
  "click-opens-card": true,
};

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const stage = (root.matches && root.matches(".viewport-scale-frame-stage")) ? root
    : (root.querySelector(".viewport-scale-frame-stage") || root);
  const layer = document.createElement("div");
  layer.className = "keepsake-cluster";
  layer.setAttribute("aria-label", "Keepsakes");
  stage.appendChild(layer);
  const state = { pieces: [], pointer: { x: innerWidth / 2, y: innerHeight / 2 }, parallax: false };
  let raf = 0;
  const short = matchMedia("(max-height: 560px)");

  function build() {
    layer.textContent = "";
    state.pieces = [];
    const list = (k.pieces || []).slice(0, Math.max(2, k["count"] | 0));
    list.forEach((p, i) => {
      const fig = document.createElement("figure");
      fig.className = "keepsake" + (p.kind === "card" ? " keepsake-card" : "") + (p.dark ? " keepsake-dark" : "");
      fig.style.setProperty("--kx", p.x + "vw");
      fig.style.setProperty("--ky", p.y + "%");
      fig.style.setProperty("--kw", String(p.w || k["width"]));      // unitless: CSS multiplies by --u
      fig.style.setProperty("--krot", ((p.rot || 0) + (k["tilt"] | 0)) + "deg");
      fig.style.setProperty("--kdepth", String(p.depth != null ? p.depth : (i % 3) * 0.5));
      fig.setAttribute(k["anchor-attribute"], "");
      if (p.kind === "card") {
        const t = document.createElement("p"); t.className = "card-title"; t.textContent = p.title || "";
        const b = document.createElement("p"); b.className = "card-body"; b.textContent = p.body || "";
        fig.append(t, b);
      } else {
        const im = document.createElement("img");
        im.src = p.src; im.alt = p.alt || p.note || k["alt-text"];
        im.decoding = "async"; im.draggable = false;
        fig.append(im);
      }
      const note = document.createElement("figcaption");
      note.className = "keepsake-note " + (k["annotations"] === "handwritten" ? "note-hand"
        : k["annotations"] === "none" ? "note-off" : "note-type");
      note.style.setProperty("--k-annotation", k["annotation-colour"]);
      if (k["annotation-font"]) note.style.fontFamily = k["annotation-font"];
      note.textContent = p.note || "";
      fig.append(note);
      if (short.matches && k["drop-outer-on-short"] && (i === 0 || i === list.length - 1)) fig.classList.add("keepsake-dropped");
      if (k["click-opens-card"]) {
        fig.tabIndex = 0;
        fig.addEventListener("keydown", e => {
          if (e.key === "Enter") openCard(p);
        });
        fig.addEventListener("click", () => openCard(p));
      }
      layer.append(fig);
      state.pieces.push({ el: fig, depth: (p.depth != null ? p.depth : (i % 3) * 0.5) });
    });
  }

  function openCard(p) {
    const first = p.el.querySelector("img");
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
  const onR = () => build();
  addEventListener("pointermove", onMove, true);
  addEventListener("resize", onR, true);

  build();
  if (k["parallax"] && !reducedMotion) raf = requestAnimationFrame(loop);

  return {
    update(next) {
      Object.assign(k, next);
      build();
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
