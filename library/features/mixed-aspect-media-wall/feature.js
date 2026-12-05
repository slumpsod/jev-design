// library/features/mixed-aspect-media-wall/feature.js
//
// A wall of community work that drifts upward forever: portrait and landscape clips and images mixed in the same
// columns, each card as tall as its own aspect ratio makes it (--ar), so the column ends stay ragged. Each track holds
// the item list duplicated, and wraps by exactly one copy's measured height, so the loop has no seam. Pauses
// off-screen, with the tab, and (softly) under the pointer; clips only play while visible.
// Our own build from the studied description in library/sources/sites/asciimagic.yaml. No third-party code is used:
// plain DOM, CSS transforms, IntersectionObserver and requestAnimationFrame (the loop idea is the common conveyor
// pattern; nothing is copied from the studied site, and the demo's photographs are not stored here).
import { reducedMotion, coarsePointer } from "../../demo-kit/kit.js";

if (!document.querySelector('link[data-mamw]')) {
  const l = document.createElement("link"); l.rel = "stylesheet"; l.dataset.mamw = "1";
  l.href = new URL("./feature.css", import.meta.url).href; document.head.appendChild(l);
}

export const defaults = {
  "items": [],                       // [{type:"media"|"quote", src, ar:"9/16", handle, video?, poster?, text?, name?, source?}]
  "card-types": ["media", "quote"],
  "columns": 3, "card-width": 360, "gap": 20,
  "travel-speed": 45, "direction": "up", "duplicate-count": 2,
  "aspect-source": "per-item", "uniform-aspect": "4/5",
  "caption-style": "handle",         // handle | quote-avatar | none
  "caption-size": 13,
  "videos": true, "hover-pause": true, "pause-offscreen": true,
  "fade-ends": true, "fade-width": 10,
  "entrance": "present",             // present | column-fade
};
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const AV = ["#d4ff00", "#ff7a59", "#8fd3ff", "#f5e6c8", "#c9a7ff", "#7dffb2"];

export async function mount(root, knobs = {}) {
  let k = { ...defaults, ...knobs };
  const host = root && root.nodeType === 1 ? root : document.body;
  const wall = document.createElement("div");
  wall.className = "mamw"; host.appendChild(wall);
  const still = reducedMotion;               // reduced motion: a plain multi-column grid of the same cards

  let cols = [], travel = [], pos = [], speedMul = 1, inView = true, raf = 0, last = 0, hovering = false, ro, io, vio;

  function cardHTML(it, i, copy) {
    const ar = k["aspect-source"] === "uniform" ? k["uniform-aspect"] : (it.ar || k["uniform-aspect"]);
    const hid = copy > 0;
    if (it.type === "quote") {
      return `<article class="mamw-card mamw-quote" ${hid ? 'aria-hidden="true"' : ""}><p>${esc(it.text)}</p>` +
        `<div class="mamw-who"><span class="mamw-av" style="--av:${AV[i % AV.length]}">${esc((it.name || it.handle || "?")[0].toUpperCase())}</span>` +
        `<span><b>${esc(it.name || it.handle)}</b>${esc(it.handle)}</span><span class="mamw-src">${esc(it.source || "post")}</span></div></article>`;
    }
    const media = it.video && k["videos"]
      ? `<video muted loop playsinline preload="none" poster="${esc(it.poster || it.src)}" data-src="${esc(it.video)}" tabindex="-1"></video><span class="mamw-badge">clip</span>`
      : `<img src="${esc(it.src)}" alt="${hid ? "" : esc(it.alt || "Work shared by " + it.handle)}" loading="eager" decoding="async" draggable="false">`;
    const cs = k["caption-style"];
    const cap = cs === "none" ? "" : cs === "quote-avatar"
      ? `<div class="mamw-who"><span class="mamw-av" style="--av:${AV[i % AV.length]}">${esc((it.handle || "?").replace("@", "")[0].toUpperCase())}</span><span><b>${esc(it.name || it.handle)}</b>${esc(it.handle)}</span></div>`
      : `<div class="mamw-cap"><b>${esc(it.handle)}</b><span>${esc(ar.replace("/", ":"))}</span></div>`;
    return `<figure class="mamw-card" ${hid ? 'aria-hidden="true"' : ""}><div class="mamw-media" style="--ar:${esc(ar)}">${media}</div>${cap}</figure>`;
  }

  function layout() {
    cancelAnimationFrame(raf); raf = 0;
    vio?.disconnect();
    const W = host.clientWidth || innerWidth;
    const gap = k["gap"], minW = 200;
    let n = Math.max(1, Math.min(5, Math.round(k["columns"])));
    while (n > 1 && (W - (n - 1) * gap) / n < minW) n--;
    if (coarsePointer && W < 520) n = 1;
    const colW = Math.min(k["card-width"], (W - (n - 1) * gap) / n);
    const items = (k["items"] || []).filter((it) => k["card-types"].includes(it.type) && (it.type === "quote" || it.src || it.poster));
    wall.dataset.fade = String(k["fade-ends"] && !still); wall.dataset.static = String(still);
    wall.dataset.entrance = k["entrance"];
    wall.style.setProperty("--mamw-gap", gap + "px"); wall.style.setProperty("--mamw-fade", k["fade-width"] + "vw");
    wall.style.setProperty("--mamw-caption", k["caption-size"] + "px"); wall.style.setProperty("--mamw-col", colW + "px");
    const buckets = Array.from({ length: n }, () => []);
    items.forEach((it, i) => buckets[i % n].push([it, i]));
    const copies = still ? 1 : Math.max(2, Math.round(k["duplicate-count"]));
    wall.innerHTML = `<div class="mamw-cols">${buckets.map((b, c) =>
      `<div class="mamw-col" style="--i:${c}"><div class="mamw-track">${Array.from({ length: copies }, (_, cp) =>
        `<div class="mamw-copy" data-copy="${cp}">${b.map(([it, i]) => cardHTML(it, i, cp)).join("")}</div>`).join("")}</div></div>`).join("")}</div>`;
    cols = [...wall.querySelectorAll(".mamw-track")];
    // lazy video gate: a clip plays only while it is on screen
    vio = new IntersectionObserver((es) => es.forEach((e) => {
      const v = e.target;
      if (e.isIntersecting && !(still)) { if (!v.src) v.src = v.dataset.src; v.play?.().catch(() => {}); } else v.pause?.();
    }), { rootMargin: "80px" });
    wall.querySelectorAll("video").forEach((v) => vio.observe(v));
    measure();
    if (!still) { last = performance.now(); raf = requestAnimationFrame(tick); }
  }

  function measure() {
    travel = cols.map((t) => {
      const c0 = t.querySelector(".mamw-copy");
      return c0 ? c0.getBoundingClientRect().height + k["gap"] : 0;
    });
    pos = cols.map((_, i) => (pos[i] ?? (k["direction"] === "down" ? 0 : 0)) % (travel[i] || 1));
  }

  function tick(now) {
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    const want = (hovering && k["hover-pause"]) ? 0 : 1;
    speedMul += (want - speedMul) * Math.min(1, dt * 5);          // eased, never an instant stop
    const run = !(k["pause-offscreen"] && (!inView || document.hidden));
    if (run) {
      const s = k["travel-speed"] * speedMul * (k["direction"] === "down" ? -1 : 1);
      cols.forEach((t, i) => {
        const T = travel[i]; if (!T) return;
        pos[i] = ((pos[i] + s * dt) % T + T) % T;
        // direction up: the track moves up, so translateY goes negative and wraps by one copy
        t.style.transform = `translate3d(0, ${(-pos[i]).toFixed(2)}px, 0)`;
        if (k["direction"] === "down") t.style.transform = `translate3d(0, ${(pos[i] - T).toFixed(2)}px, 0)`;
      });
    }
    raf = requestAnimationFrame(tick);
  }

  // measure again once pictures have a size (heights come from --ar, but captions and fonts settle late)
  ro = new ResizeObserver(() => { measure(); });
  ro.observe(host);
  let rw = host.clientWidth;
  const onResize = () => { if (host.clientWidth !== rw) { rw = host.clientWidth; layout(); } };
  addEventListener("resize", onResize);
  io = new IntersectionObserver(([e]) => { inView = e.isIntersecting; }, { threshold: 0 });
  io.observe(wall);
  wall.addEventListener("pointerenter", (e) => { if (e.pointerType === "mouse") hovering = true; });
  wall.addEventListener("pointerleave", () => { hovering = false; });
  document.fonts?.ready.then(measure);

  layout();
  // fix the up/down offset sign once so a restart does not jump
  const api = {
    ok: true, el: wall,
    update(next = {}) {
      const relayout = ["items", "card-types", "columns", "card-width", "gap", "duplicate-count", "aspect-source", "uniform-aspect",
        "caption-style", "videos", "entrance", "fade-ends", "fade-width", "caption-size"].some((n) => n in next && next[n] !== k[n]);
      k = { ...k, ...next };
      if (relayout) layout();
      else { wall.style.setProperty("--mamw-fade", k["fade-width"] + "vw"); wall.style.setProperty("--mamw-caption", k["caption-size"] + "px"); }
      return api;
    },
    destroy() { cancelAnimationFrame(raf); ro?.disconnect(); io?.disconnect(); vio?.disconnect(); removeEventListener("resize", onResize); wall.remove(); },
  };
  return api;
}
