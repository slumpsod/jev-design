
// library/features/blend-difference-row-wipe/feature.js
// Our own build of the hover treatment the index rows use, as recorded in library/sources/sites/laxspace.yaml (
// study only - no code, copy, fonts or images of that site are used). Hovering a row does not recolour it: a
// plate sweeps across and inverts what it passes, so ink and field trade places. Pure CSS on a pseudo-element,
// so it costs nothing until a row is actually pointed at, and it keeps working if the page never runs GSAP.
export const defaults = {
  "plate-colour": "#ffffff",
  "blend": "difference",              // | exclusion | hard-light | normal
  "direction": "left-to-right",       // | right-to-left | centre-out | bottom-up
  "plate-height": "full-row",         // | text-height | capped
  "time": 0.3,                      // s
  "easing": "cubic-bezier(.2,.8,.2,1)",   // | ease-out | linear
  "hold-plate": true,                // the plate stays while the pointer is on the row, rather than chasing it
  "targets": "row-wipe-target",      // a class or selector list of the rows to attach to
  "row-isolation": true,             // each row isolates its own blend, so it cannot invert a neighbour
  "guard-images": true,              // never blend over an <img> unless it opts out with data-plate-ok="yes"
  "also-on-focus-visible": true,     // the same plate on keyboard focus
  "tilt-companion": true,            // rows also get the small perspective tilt the source's close control uses
  "persist-last": false,             // the plate for the last row hovered stays until something else is touched
};

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const host = (root && root.nodeType === 1) ? root : document.body;
  let observer = null;
  const apply = () => {
    const s = (root && root.nodeType === 1 ? root : document.documentElement).style;
    s.setProperty("--plate", k["plate-colour"]);
    s.setProperty("--plate-blend", k["blend"]);
    s.setProperty("--plate-time", k["time"] + "s");
    s.setProperty("--plate-ease", k["easing"]);
    s.setProperty("--plate-h", k["plate-height"] === "text-height" ? "1.35em"
      : k["plate-height"] === "capped" ? "min(100%, 64px)" : "100%");
    host.classList.toggle("plate-hold", !!k["hold-plate"]);
    host.classList.toggle("plate-" + k["direction"], true);
    host.classList.toggle("plate-tilt", !!k["tilt-companion"]);
    host.classList.toggle("plate-persist", !!k["persist-last"]);
  };
  apply();
  const sel = String(k["targets"]).split(",").map(s => s.trim()).filter(Boolean);
  let rows = [];
  const mark = () => {
    rows = [];
    sel.forEach(s => {
      host.querySelectorAll(s).forEach(el => {
        if (!el.classList.contains("plate-row")) el.classList.add("plate-row");
        if (k["row-isolation"]) el.style.isolation = "isolate";
        if (k["guard-images"] && !el.dataset.plateOk) {
          el.querySelectorAll("img").forEach(im => { im.dataset.plateOk = ""; im.style.mixBlendMode = "normal"; });
        }
        rows.push(el);
      });
    });
  };
  mark();
  if (k["persist-last"]) {
    const on = (e) => { const t = e.target.closest ? e.target.closest(sel.join(",")) : null;
      host.classList.toggle("plate-persisting", !!t); if (t) t.classList.add("plate-persisted"); };
    host.addEventListener("pointerleave", on);
    host.addEventListener("pointerover", on);
  }
  if (k["tilt-companion"]) {
    const tilt = (e) => {
      const t = e.target.closest ? e.target.closest(sel.join(",")) : null;
      if (!t) return;
      const r = t.getBoundingClientRect();
      t.style.setProperty("--rx", ((e.clientY - r.top - r.height / 2) / r.height * -8) + "deg");
      t.style.setProperty("--ry", ((e.clientX - r.left - r.width / 2) / r.width * 8) + "deg");
    };
    host.addEventListener("pointermove", tilt);
  }
  return {
    update(next) { Object.assign(k, next); apply(); mark(); },
    state() { return { rows: rows.length, blend: k["blend"], direction: k["direction"] }; },
    destroy() { rows.forEach(el => el.classList.remove("plate-row"));  },
  };
}
