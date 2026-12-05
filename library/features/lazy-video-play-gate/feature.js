// library/features/lazy-video-play-gate/feature.js
//
// One rule set for every <video> on the page: nothing autoplays or preloads until its block is nearly on screen, it plays while
// visible and pauses when it leaves, clips a script inserts later join the same rule, and a cap on concurrent plays keeps the
// nearest clips to the viewport centre running while the rest hold their posters. Slider layers, canvas sources and anything a
// scrubber drives are excluded by selector so the gate does not fight them.
// Ours after the study in library/sources/sites/asciimagic.yaml (study only: none of its code or media).
// No library: IntersectionObserver + MutationObserver + play()/pause().

export const defaults = {
  "root-margin": 300, "preload": "none", "max-concurrent": 4, "mobile-cap": 2,
  "nudge-on-interaction": true, "exclude": ["[data-gate-exclude]"], "mutation-watch": true,
  "poster-required": true, "release-offscreen": false, "reduced-motion": "posters", "debug-badge": false,
};

const STATE_LABEL = { idle: "poster", loading: "loading", playing: "playing", paused: "paused", held: "held (cap)", blocked: "blocked: tap", excluded: "excluded", posters: "poster (reduced motion)" };

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const host = root && root.nodeType === 1 ? root : document;
  const scope = host === document ? document.documentElement : host;
  const recs = new Map();                 // video -> { state, visible, badge, src, loaded }
  const subs = new Set();
  let io = null, mo = null, raf = 0, dead = false, nudgeArmed = false;
  const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches && k["reduced-motion"] === "posters";
  const saveData = () => !!navigator.connection?.saveData;
  const phone = () => matchMedia("(pointer: coarse)").matches || innerWidth < 760;
  const cap = () => Math.max(1, Math.round(phone() ? Math.min(k["mobile-cap"], k["max-concurrent"]) : k["max-concurrent"]));
  const excluded = (v) => [].concat(k["exclude"]).filter(Boolean).some((sel) => { try { return v.matches(sel) || !!v.closest(sel); } catch { return false; } });

  function setState(v, s) {
    const r = recs.get(v); if (!r || r.state === s) return;
    r.state = s; v.dataset.gate = s; paintBadge(v); subs.forEach((f) => f(api.stats()));
  }
  function paintBadge(v) {
    const r = recs.get(v); if (!r) return;
    if (!k["debug-badge"]) { r.badge?.remove(); r.badge = null; return; }
    if (!r.badge) {
      const b = document.createElement("span"); b.className = "lazy-video-play-gate-badge";
      b.style.cssText = "position:absolute;left:10px;top:10px;z-index:3;padding:4px 8px;border-radius:999px;font:500 10px/1 ui-monospace,monospace;letter-spacing:.08em;text-transform:uppercase;pointer-events:none;color:#fff;background:rgba(0,0,0,.62);backdrop-filter:blur(6px);transition:background .35s,color .35s";
      const p = v.parentElement; if (p && getComputedStyle(p).position === "static") p.style.position = "relative"; p?.appendChild(b); r.badge = b;
    }
    const col = { playing: "#2dd36f", loading: "#ffc409", held: "#ff7849", blocked: "#ff4961", excluded: "#6a7bff", paused: "#8a8f98", idle: "#8a8f98", posters: "#8a8f98" }[r.state];
    r.badge.textContent = STATE_LABEL[r.state] || r.state; r.badge.style.background = "rgba(0,0,0,.62)"; r.badge.style.color = col;
  }

  function adopt(v) {
    if (recs.has(v) || v.tagName !== "VIDEO") return;
    const r = { state: "idle", visible: false, badge: null, loaded: false, src: v.currentSrc || v.getAttribute("src") || "" };
    recs.set(v, r);
    if (excluded(v)) { r.state = "excluded"; v.dataset.gate = "excluded"; paintBadge(v); subs.forEach((f) => f(api.stats())); return; }
    // resting state: no autoplay, nothing fetched, a poster under it
    v.removeAttribute("autoplay"); v.autoplay = false; v.muted = true; v.playsInline = true; v.preload = k["preload"];
    if (k["poster-required"] && !v.getAttribute("poster")) v.dataset.gateNoPoster = "";
    if (!v.paused) v.pause();
    if (k["release-offscreen"] && r.src && v.getAttribute("src")) { v.removeAttribute("src"); v.load(); }
    const mark = () => { if (!r.loaded) { r.loaded = true; subs.forEach((f) => f(api.stats())); } };
    v.addEventListener("loadedmetadata", mark); v.addEventListener("playing", () => { if (recs.get(v)?.state === "loading") setState(v, "playing"); });
    v.dataset.gate = "idle"; paintBadge(v);
    io?.observe(v);
    schedule();
  }
  function drop(v) { const r = recs.get(v); if (!r) return; io?.unobserve(v); r.badge?.remove(); recs.delete(v); schedule(); }

  function build() {
    io?.disconnect();
    io = new IntersectionObserver((es) => { for (const e of es) { const r = recs.get(e.target); if (r) r.visible = e.isIntersecting; } schedule(); }, { rootMargin: `${k["root-margin"]}px 0px ${k["root-margin"]}px 0px`, threshold: 0 });
    for (const [v, r] of recs) if (r.state !== "excluded") io.observe(v);
  }

  const schedule = () => { if (!raf && !dead) raf = requestAnimationFrame(evaluate); };
  function distance(v) { const b = v.getBoundingClientRect(); return Math.abs(b.top + b.height / 2 - innerHeight / 2); }
  function evaluate() {
    raf = 0; if (dead) return;
    const hold = reduced() || saveData();
    const want = [...recs].filter(([, r]) => r.visible && r.state !== "excluded").map(([v]) => [v, distance(v)]).sort((a, b) => a[1] - b[1]);
    const winners = new Set(hold ? [] : want.slice(0, cap()).map((x) => x[0]));
    for (const [v, r] of recs) {
      if (r.state === "excluded") continue;
      if (hold) { if (!v.paused) v.pause(); setState(v, "posters"); continue; }
      if (winners.has(v)) {
        if (r.state === "playing" && !v.paused) continue;
        if (r.state === "loading" || r.state === "blocked") continue;      // blocked waits for the nudge
        if (k["release-offscreen"] && !v.getAttribute("src") && r.src) { v.src = r.src; v.preload = "auto"; }
        v.preload = "auto";
        setState(v, "loading");
        const p = v.play(); if (p && p.catch) p.catch(() => { if (recs.get(v)?.state === "loading") { setState(v, "blocked"); armNudge(); } });
      } else {
        if (!v.paused) v.pause();
        if (r.visible) setState(v, "held");
        else {
          if (r.state !== "idle") setState(v, "paused");
          if (k["release-offscreen"] && v.getAttribute("src")) { v.removeAttribute("src"); v.load(); setState(v, "idle"); }
        }
      }
    }
  }
  function armNudge() {                               // a rejected play() retries on the first pointer, scroll or tap
    if (!k["nudge-on-interaction"] || nudgeArmed) return; nudgeArmed = true;
    const go = () => { nudgeArmed = false; for (const [v, r] of recs) if (r.state === "blocked") r.state = "idle"; schedule(); };
    for (const ev of ["pointerdown", "keydown", "touchstart", "wheel"]) addEventListener(ev, go, { once: true, passive: true });
  }

  build();
  const onScroll = () => schedule();
  addEventListener("scroll", onScroll, { passive: true }); addEventListener("resize", onScroll, { passive: true });
  const mql = matchMedia("(prefers-reduced-motion: reduce)"); mql.addEventListener?.("change", onScroll);
  scope.querySelectorAll("video").forEach(adopt);
  function startMO() {
    mo?.disconnect(); mo = null; if (!k["mutation-watch"]) return;
    mo = new MutationObserver((ms) => { for (const m of ms) {
      m.addedNodes.forEach((n) => { if (n.nodeType !== 1) return; if (n.tagName === "VIDEO") adopt(n); else n.querySelectorAll?.("video").forEach(adopt); });
      m.removedNodes.forEach((n) => { if (n.nodeType !== 1) return; if (n.tagName === "VIDEO") drop(n); else n.querySelectorAll?.("video").forEach(drop); });
    } });
    mo.observe(scope, { childList: true, subtree: true });
  }
  startMO(); schedule();

  const api = {
    ok: true,
    stats() {
      const c = { total: 0, playing: 0, loading: 0, held: 0, paused: 0, idle: 0, blocked: 0, excluded: 0, posters: 0, fetched: 0, cap: cap() };
      for (const r of recs.values()) { c.total++; c[r.state] = (c[r.state] || 0) + 1; if (r.loaded) c.fetched++; }
      return c;
    },
    state(v) { return recs.get(v)?.state; },
    adopt, onChange(f) { subs.add(f); return () => subs.delete(f); },
    update(next) {
      const was = { m: k["root-margin"], mo: k["mutation-watch"], pre: k["preload"] };
      Object.assign(k, next);
      if (k["root-margin"] !== was.m) build();
      if (k["mutation-watch"] !== was.mo) startMO();
      for (const [v, r] of recs) { if (r.state !== "excluded") v.preload = r.state === "playing" ? "auto" : k["preload"]; paintBadge(v); }
      schedule(); return api;
    },
    destroy() { dead = true; cancelAnimationFrame(raf); io?.disconnect(); mo?.disconnect(); removeEventListener("scroll", onScroll); removeEventListener("resize", onScroll);
      for (const [v, r] of recs) { r.badge?.remove(); if (r.state !== "excluded") v.pause(); delete v.dataset.gate; } recs.clear(); subs.clear(); },
  };
  return api;
}
