// library/features/centre-pill-index/feature.js
// The whole of a page's chrome as one short bar in the middle of the window: name, a small badge, a coloured menu half.
// It arrives on a spring; hovering, tapping or tabbing to it springs an index open underneath, and the rows tell the
// page which one is being looked at. No library. Studied: twomuch; code ours.
import { reducedMotion } from "../../demo-kit/kit.js";

export const defaults = {
  "brand": "Loose.Parts", "menu": "Menu", "count": 1, "href": "#",
  "rows": [],                             // [{ label, note, href }]
  "cells": [],                            // [{ label, value, href }]: the panel's foot; hovering swaps label for value
  "position": "center",                   // center | top | bottom | inline
  "width": 300, "height": 34, "badge-fill": "#68340e", "badge-ink": "#ffffff", "plate": "#ffffff", "accent": "#e2ff70", "ink": "#0a0a0a", "font-size": 17, "radius": 0,
  "open-on": "hover",                     // hover | click
  "panel-height": 300, "stiffness": 500, "damping": 34, "arrive-from": 32, "label": "Index",
};

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs }, host = root?.nodeType === 1 ? root : document.body, el = document.createElement("nav"), subs = new Set(), ac = new AbortController();
  let open = false, y = k["arrive-from"], vy = 0, h = 0, vh = 0, raf = 0, last = 0, timer = 0, pinned = false; host.append(el);
  const $ = (s) => el.querySelector(s), esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`), tell = (d) => subs.forEach((f) => f(d));
  function build() {
    const keep = [...(($(".cp-badge") || {}).children || [])].filter((n) => !n.classList.contains("cp-n"));
    el.className = `centre-pill is-${k.position}${open ? " is-open" : ""}`; el.setAttribute("aria-label", k.label); el.setAttribute("data-scroll-inside", ""); el.setAttribute("data-no-shove", "");
    for (const [n, v] of [["w", k.width + "px"], ["h", k.height + "px"], ["plate", k.plate], ["accent", k.accent], ["ink", k.ink], ["badge", k["badge-fill"]], ["badge-ink", k["badge-ink"]], ["fs", k["font-size"] + "px"], ["r", k.radius + "px"]]) el.style.setProperty("--cp-" + n, v);
    el.innerHTML = `<div class="cp-bar"><a class="cp-brand" href="${esc(k.href)}">${esc(k.brand)}</a><span class="cp-badge"><b class="cp-n">${esc(k.count)}</b></span><button class="cp-menu" type="button" aria-expanded="${open}">${esc(k.menu)}<i aria-hidden="true"></i></button></div>
      <div class="cp-panel"${open ? "" : " inert"}><div class="cp-in">${k.rows.map((r, i) => `<a class="cp-row" data-i="${i}" href="${esc(r.href || "#")}"><span>${esc(r.label)}</span><span>${esc(r.note)}</span></a>`).join("")}${k.cells.length ? `<div class="cp-cells">${k.cells.map((c) => `<a href="${esc(c.href || "#")}"><span>${esc(c.label)}</span><span>${esc(c.value)}</span></a>`).join("")}</div>` : ""}</div></div>`;
    if (keep.length) $(".cp-badge").append(...keep);
    $(".cp-menu").addEventListener("click", () => { if (k["open-on"] === "hover" && matchMedia("(hover: hover)").matches && open && !pinned) pinned = true; else { pinned = !open; set(!open); } });
    el.querySelectorAll(".cp-row").forEach((r) => { const i = +r.dataset.i, t = (type) => tell({ type, index: i, row: k.rows[i] }); for (const n of ["pointerenter", "focus"]) r.addEventListener(n, () => t("look")); for (const n of ["pointerleave", "blur"]) r.addEventListener(n, () => t("leave")); r.addEventListener("click", (e) => { if (r.getAttribute("href") === "#") e.preventDefault(); t("pick"); }); });
    el.querySelectorAll('.cp-cells a[href="#"], .cp-brand[href="#"]').forEach((a) => a.addEventListener("click", (e) => { e.preventDefault(); tell({ type: "press", text: a.textContent }); }));
    kick();
  }
  function set(v) { if (open === v) return; open = v; el.classList.toggle("is-open", v); $(".cp-menu").setAttribute("aria-expanded", v); $(".cp-panel").inert = !v; tell({ type: v ? "open" : "close" }); kick(); }
  function step(now) {
    raf = 0; const dt = Math.min(.032, (now - last) / 1000 || .016); last = now; const space = k.position === "inline" ? 1e4 : innerHeight - $(".cp-bar").getBoundingClientRect().bottom - 16, goal = open ? Math.min(k["panel-height"], $(".cp-in").scrollHeight, Math.max(120, space)) : 0;
    if (reducedMotion) { y = vy = vh = 0; h = goal; } else for (let i = 0; i < 4; i++) { const d = dt / 4; vy += (-k.stiffness * y - k.damping * vy) * d; y += vy * d; vh += (k.stiffness * (goal - h) - k.damping * 1.2 * vh) * d; h += vh * d; }
    el.style.setProperty("--cp-y", y.toFixed(2) + "px"); $(".cp-panel").style.height = Math.max(0, h).toFixed(1) + "px"; el.style.opacity = 1;
    if (Math.abs(y) + Math.abs(vy) + Math.abs(goal - h) + Math.abs(vh) > .2) kick();
  }
  const kick = () => { if (!raf) { last = performance.now(); raf = requestAnimationFrame(step); } }, o = { signal: ac.signal };
  el.addEventListener("pointerenter", (e) => { clearTimeout(timer); if (k["open-on"] === "hover" && e.pointerType === "mouse") set(true); }, o);
  el.addEventListener("pointerleave", (e) => { if (k["open-on"] === "hover" && e.pointerType === "mouse" && !pinned) timer = setTimeout(() => set(false), 220); }, o);
  el.addEventListener("focusout", (e) => { if (open && e.relatedTarget && !el.contains(e.relatedTarget)) { pinned = false; set(false); } }, o);
  addEventListener("keydown", (e) => { if (e.key === "Escape" && open) { pinned = false; set(false); $(".cp-menu").focus(); } }, o);
  addEventListener("pointerdown", (e) => { if (open && !el.contains(e.target) && k.position !== "inline") { pinned = false; set(false); } }, o); addEventListener("resize", kick, o); build();
  return { ok: true, el, get badge() { return $(".cp-badge"); }, on(f) { subs.add(f); return () => subs.delete(f); }, open() { pinned = true; set(true); }, close() { pinned = false; set(false); }, count(n) { k.count = n; $(".cp-n").textContent = n; }, replay() { y = k["arrive-from"]; vy = 0; kick(); }, update(n) { Object.assign(k, n); build(); }, destroy() { cancelAnimationFrame(raf); ac.abort(); clearTimeout(timer); el.remove(); } };
}
