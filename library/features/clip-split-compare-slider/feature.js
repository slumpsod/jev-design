// Before/after compare slider with switchable media pairs: two stacked media layers in one frame, the "after" layer
// clipped with clip-path: inset(0 0 0 var(--split)) so ONE custom property moves the clip edge and the handle together.
// Pointer events + setPointerCapture for drag, click anywhere to jump, a real role="slider" grip with arrow keys, a row of
// pills that swap the pair only after both sides are fetched and decoded, an optional blurred ambient backdrop.
// Original code written from the YAML recipe (plain DOM, no library). Nothing adapted from the studied site.
export const defaults = {
  pairs: [],                         // [{ before, after, label? }] - urls, or a function / promise resolving to one (after is often rendered on demand)
  "media-kind": "image",             // image | video | mixed (a url ending .mp4/.webm is a video either way)
  aspect: "16/10",
  "initial-split": 50,
  "split-line": "#ffffff",
  handle: "arrows-circle",           // arrows-circle | plain-bar | none
  "handle-size": 44,
  tags: true,
  "tag-texts": ["Before", "After"],
  "pill-switch": true,
  pills: [],
  "pill-place": "overlay-bottom",    // overlay-bottom | below-media
  prewarm: true,
  "ambient-backdrop": true,
  "backdrop-blur": 48,
  keyboard: true,
  "click-to-jump": true,
  "drag-ease": "none",               // none | lerp
  index: 0,
  onswap: null,                      // (index) => void
};

const clamp = (x, a = 0, b = 100) => Math.max(a, Math.min(b, x));
const isVideo = (u, kind) => kind === "video" || /\.(mp4|webm|mov)(\?|$)/i.test(u || "");
const mk = (tag, cls, parent, attrs = {}) => { const e = document.createElement(tag); if (cls) e.className = cls; Object.assign(e, attrs); parent?.append(e); return e; };
const easeOut = t => 1 - Math.pow(1 - t, 4);

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const coarse = matchMedia("(pointer: coarse)").matches;
  const wrap = mk("div", "cs-wrap", root);
  const bd = mk("div", "cs-backdrop", wrap), bdB = mk("div", "cs-bd", bd), bdA = mk("div", "cs-bd", bd);
  const frame = mk("div", "cs-frame", wrap);
  const layerB = mk("div", "cs-layer cs-before", frame), layerA = mk("div", "cs-layer cs-after", frame);
  const line = mk("div", "cs-line", frame);
  const grip = mk("div", "cs-grip", frame, { tabIndex: 0 });
  grip.setAttribute("role", "slider"); grip.setAttribute("aria-label", "Compare before and after");
  grip.setAttribute("aria-valuemin", "0"); grip.setAttribute("aria-valuemax", "100");
  grip.innerHTML = `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M9 6l-6 6 6 6M15 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  const tagB = mk("span", "cs-tag cs-tag-b", frame), tagA = mk("span", "cs-tag cs-tag-a", frame);
  const pillRow = mk("div", "cs-pills", wrap); pillRow.setAttribute("role", "tablist");
  const status = mk("div", "cs-sr", wrap); status.setAttribute("aria-live", "polite");

  let split = clamp(k["initial-split"]), target = split, destroyed = false, raf = 0, token = 0, cur = -1, anim = 0;
  const pairs = () => k.pairs || [];

  function paint() {
    wrap.style.setProperty("--split", split.toFixed(3) + "%");
    grip.setAttribute("aria-valuenow", String(Math.round(split)));
    tagB.style.opacity = split < 14 ? 0 : 1; tagA.style.opacity = split > 86 ? 0 : 1;
    bdA.style.opacity = String(clamp(100 - split) / 100);
    bdB.style.opacity = String(clamp(split) / 100);
  }
  function setSplit(v, immediate) { target = clamp(v); if (immediate || k["drag-ease"] === "none" || reduce) { split = target; paint(); } else loop(); }
  function loop() {
    if (raf || destroyed) return;
    const step = () => { raf = 0; if (destroyed) return; split += (target - split) * 0.2; if (Math.abs(target - split) < 0.05) split = target; paint(); if (split !== target) raf = requestAnimationFrame(step); };
    raf = requestAnimationFrame(step);
  }

  // ---- media: fetch + decode both sides first, then swap them on one frame
  const resolve = async v => (typeof v === "function" ? await v() : await v);
  async function load(src) {
    if (isVideo(src, k["media-kind"])) {
      const v = document.createElement("video"); v.muted = true; v.loop = true; v.playsInline = true; v.preload = "auto"; v.crossOrigin = "anonymous"; v.src = src;
      await new Promise(res => { v.addEventListener("loadeddata", res, { once: true }); v.addEventListener("error", res, { once: true }); setTimeout(res, 5000); });
      v.play().catch(() => {}); return v;
    }
    const img = new Image(); img.decoding = "async"; img.crossOrigin = "anonymous"; img.alt = ""; img.src = src;
    try { await img.decode(); } catch { await new Promise(res => { img.onload = img.onerror = res; }); }
    return img;
  }
  const cache = new Map();
  function warm(i) {
    const p = pairs()[i]; if (!p) return Promise.resolve(null);
    if (!cache.has(i)) cache.set(i, (async () => {
      const [b, a] = await Promise.all([resolve(p.before), resolve(p.after)]);
      const [eb, ea] = await Promise.all([load(b), load(a)]);
      return { eb, ea, b, a };
    })());
    return cache.get(i);
  }
  const fill = (layer, el) => { el.classList.add("cs-media"); layer.replaceChildren(el); };
  const setBackdrop = (el, src) => { el.style.backgroundImage = src && !isVideo(src) ? `url("${src}")` : ""; };

  async function select(i, { sweep = true } = {}) {
    if (i === cur || !pairs()[i]) return;
    const my = ++token;
    wrap.dataset.loading = "1";
    const m = k.prewarm ? await warm(i) : null;
    const pr = m || await warm(i);
    if (my !== token || destroyed || !pr) return;
    // both sides land on the same frame
    fill(layerB, pr.eb);
    fill(layerA, pr.ea);
    setBackdrop(bdB, pr.b); setBackdrop(bdA, pr.a);
    cur = i; delete wrap.dataset.loading; k.index = i;
    pillRow.querySelectorAll(".cs-pill").forEach((b, j) => { b.setAttribute("aria-selected", String(j === i)); b.tabIndex = j === i ? 0 : -1; });
    status.textContent = (k.pills[i] || pairs()[i].label || `Pair ${i + 1}`) + " selected";
    if (sweep && !reduce) revealSweep();
    if (k.prewarm) { warm((i + 1) % pairs().length); }
    k.onswap?.(i);
  }
  function revealSweep() {
    cancelAnimationFrame(anim); const to = clamp(target), t0 = performance.now(), from = 100;
    const tick = now => { const t = clamp((now - t0) / 900, 0, 1); split = target = from + (to - from) * easeOut(t); paint(); if (t < 1) anim = requestAnimationFrame(tick); };
    anim = requestAnimationFrame(tick);
  }

  function buildPills() {
    pillRow.replaceChildren();
    const n = pairs().length;
    pillRow.hidden = !k["pill-switch"] || n < 2;
    wrap.dataset.pillPlace = k["pill-place"];
    if (pillRow.hidden) return;
    for (let i = 0; i < n; i++) {
      const b = mk("button", "cs-pill", pillRow, { type: "button", textContent: k.pills[i] || pairs()[i].label || String(i + 1) });
      b.setAttribute("role", "tab"); b.setAttribute("aria-selected", String(i === cur)); b.tabIndex = i === cur ? 0 : -1;
      b.onclick = () => select(i);
      b.onpointerenter = () => { if (k.prewarm) warm(i); };
      b.onfocus = () => { if (k.prewarm) warm(i); };
      b.onkeydown = e => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (!d) return; e.preventDefault(); const j = (i + d + n) % n; pillRow.children[j].focus(); select(j); };
    }
    // the studied page keeps its pills on one line and lets them scroll sideways on a phone
  }

  // ---- pointer, click-to-jump, keyboard
  let dragging = false;
  const xToPct = e => { const r = frame.getBoundingClientRect(); return clamp(((e.clientX - r.left) / r.width) * 100); };
  const down = e => {
    if (e.target.closest(".cs-pills")) return;
    if (e.button != null && e.button !== 0) return;
    const onGrip = grip.contains(e.target);
    if (!onGrip && !k["click-to-jump"]) return;
    dragging = true; frame.setPointerCapture?.(e.pointerId); wrap.dataset.drag = "1";
    cancelAnimationFrame(anim); setSplit(xToPct(e)); if (!onGrip) grip.focus({ preventScroll: true });
  };
  const move = e => { if (dragging) setSplit(xToPct(e)); };
  const up = e => { if (!dragging) return; dragging = false; delete wrap.dataset.drag; try { frame.releasePointerCapture?.(e.pointerId); } catch {} };
  frame.addEventListener("pointerdown", down); frame.addEventListener("pointermove", move);
  frame.addEventListener("pointerup", up); frame.addEventListener("pointercancel", up);
  grip.addEventListener("keydown", e => {
    if (!k.keyboard) return;
    const step = e.shiftKey ? 10 : 1, d = { ArrowLeft: -step, ArrowRight: step, ArrowDown: -step, ArrowUp: step }[e.key];
    if (d != null) { e.preventDefault(); setSplit(target + d, true); }
    else if (e.key === "Home") { e.preventDefault(); setSplit(0, true); } else if (e.key === "End") { e.preventDefault(); setSplit(100, true); }
  });

  // ---- knobs
  function apply() {
    wrap.style.setProperty("--cs-aspect", String(k.aspect).replace("/", " / "));
    wrap.style.setProperty("--cs-line", k["split-line"]);
    wrap.style.setProperty("--cs-blur", k["backdrop-blur"] + "px");
    wrap.style.setProperty("--cs-grip", Math.max(coarse ? 56 : 0, k["handle-size"]) + "px");
    wrap.dataset.handle = k.handle; wrap.dataset.tags = String(!!k.tags); wrap.dataset.backdrop = String(!!k["ambient-backdrop"]);
    wrap.dataset.pillPlace = k["pill-place"];
    tagB.textContent = k["tag-texts"][0]; tagA.textContent = k["tag-texts"][1];
    grip.hidden = k.handle === "none"; grip.style.display = k.handle === "plain-bar" ? "none" : "";
    grip.tabIndex = k.handle === "none" ? -1 : 0;
    frame.style.cursor = k["click-to-jump"] ? "ew-resize" : "default";
    paint();
  }
  buildPills(); apply();
  await select(Math.min(k.index || 0, Math.max(0, pairs().length - 1)), { sweep: false });

  return {
    select, setSplit, get split() { return split; }, get index() { return cur; },
    update(next = {}) {
      const prevPairs = k.pairs, prevPills = k.pills;
      Object.assign(k, next);
      if ("pairs" in next && next.pairs !== prevPairs) { cache.clear(); cur = -1; buildPills(); select(Math.min(k.index || 0, pairs().length - 1), { sweep: false }); }
      else if ("pill-switch" in next || "pills" in next || "pill-place" in next) buildPills();
      if ("initial-split" in next) setSplit(k["initial-split"], true);
      apply();
    },
    destroy() { destroyed = true; cancelAnimationFrame(raf); cancelAnimationFrame(anim); wrap.remove(); },
  };
}
