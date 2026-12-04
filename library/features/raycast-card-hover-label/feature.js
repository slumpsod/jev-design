// library/features/raycast-card-hover-label/feature.js
// Point at a picture inside a 3D scene and it grows, while a small glass label rides beside the pointer with its name.
// A click (not a drag) opens it. Takes any set of { mesh, want, tint? } panels in a rig. three.js (MIT).
// Described in library/sources/sites/k95.yaml (study only); code ours.
export const defaults = {
  "rig": null, "panels": null,            // () => panels; each { mesh, want, tint?: {value} }
  "label": null,                          // (panel) => ({ title, note })
  "hover-scale": 1.12, "overlay-strength": 0, "overlay-rest": 0, // tint of the hovered panel, and of the rest while one is hovered
  "label-offset-x": 34, "label-offset-y": 0, "label-follow": 0.24, "label-size": 16, "label-note-size": 14, "label-fill": "rgba(255,255,255,.12)", "label-ink": "#ffffff", "label-line": "rgba(255,255,255,.35)", "label-frosted": true, "label-mark": true,
  "idle-text": "Scroll", "hide-idle-after": 0, // what the label says over nothing; px of wheel after which it goes (0 = never)
  "moved": null,                          // () => px dragged since the press
};
export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs }, rig = k.rig; if (!rig?.ok) return { ok: false, update() {}, destroy() {}, on() { return () => {}; } };
  const T = rig.T, ac = new AbortController(), o = { signal: ac.signal }, subs = new Set(), ray = new T.Raycaster(), p = new T.Vector2(9, 9), el = document.createElement("div"); el.className = "raycast-label"; el.setAttribute("aria-hidden", "true"); el.innerHTML = '<svg viewBox="0 0 12 12"><path d="M2 10 10 2M4 2h6v6" fill="none" stroke="currentColor" stroke-width="1.4"/></svg><span class="rl-t"></span><span class="rl-n"></span>'; document.body.append(el);
  let hot = null, x = innerWidth / 2, y = innerHeight / 2, lx = x, ly = y, inside = false, wheel = 0, down = 0, touch = false;
  const tell = (type, panel) => subs.forEach((f) => f({ type, panel }));
  function style() { for (const [n, v] of [["fill", k["label-fill"]], ["ink", k["label-ink"]], ["line", k["label-line"]], ["fs", k["label-size"] + "px"], ["ns", k["label-note-size"] + "px"]]) el.style.setProperty("--rl-" + n, v); el.classList.toggle("is-frosted", !!k["label-frosted"]); }
  function text() { const l = hot ? (k.label?.(hot) || {}) : { title: k["idle-text"] }; el.classList.toggle("is-hot", !!hot); el.querySelector("svg").style.display = hot && k["label-mark"] ? "" : "none"; el.querySelector(".rl-t").textContent = l.title || ""; el.querySelector(".rl-n").textContent = l.note || ""; }
  const at = (e) => { const r = rig.box.getBoundingClientRect(); x = e.clientX; y = e.clientY; p.set((x - r.left) / r.width * 2 - 1, 1 - (y - r.top) / r.height * 2); touch = e.pointerType === "touch"; };
  addEventListener("pointermove", (e) => { at(e); inside = rig.box.contains(e.target); }, { ...o, passive: true }); document.addEventListener("pointerleave", () => { inside = false; }, o); addEventListener("wheel", (e) => { wheel += Math.abs(e.deltaY); }, { ...o, passive: true });
  rig.box.addEventListener("pointerdown", (e) => { at(e); down = performance.now(); inside = true; }, o);
  rig.box.addEventListener("click", (e) => { at(e); const h = cast(); if (h && (k.moved?.() ?? 0) < 8) tell("pick", h); }, o);
  function cast() { ray.setFromCamera(p, rig.camera); const l = (k.panels?.() || []).filter((q) => q.mesh.visible).map((q) => q.mesh), h = ray.intersectObjects(l, false)[0]; return h?.object.userData.panel || null; }
  const off = rig.onFrame((dt) => {
    const list = k.panels?.() || [], now = inside && !touch ? cast() : null;
    if (now !== hot) { hot = now; document.documentElement.classList.toggle("is-over-card", !!hot); text(); tell(hot ? "enter" : "leave", hot); }
    for (const q of list) { q.want = q === hot ? k["hover-scale"] : 1; if (q.tint) { const w = q === hot ? k["overlay-strength"] : hot ? k["overlay-rest"] : 0; q.tint.value += (w - q.tint.value) * (1 - Math.exp(-dt * 8)); } }
    const e = 1 - Math.pow(1 - Math.min(.99, k["label-follow"]), dt * 60); lx += (x - lx) * e; ly += (y - ly) * e; const w = el.offsetWidth, flip = lx + k["label-offset-x"] + w > innerWidth - 12;
    el.style.transform = `translate(${flip ? lx - k["label-offset-x"] - w : lx + k["label-offset-x"]}px, ${ly + k["label-offset-y"]}px) translateY(-50%)`; el.style.opacity = !touch && inside && (hot || (k["idle-text"] && !(k["hide-idle-after"] && wheel > k["hide-idle-after"]))) ? 1 : 0;
  });
  style(); text(); return { ok: true, get hot() { return hot; }, on(f) { subs.add(f); return () => subs.delete(f); }, update(n) { Object.assign(k, n); style(); text(); }, destroy() { off(); ac.abort(); el.remove(); document.documentElement.classList.remove("is-over-card"); } };
}
