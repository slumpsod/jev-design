// library/features/sentinel-scroll-pager/feature.js
// Endless paging that cannot double-fire. A sentinel element after the list is watched with a wide root margin; when
// it comes near, one batch is requested (an in-flight lock stops a second), skeletons can stand in while it loads, and
// the sentinel is re-observed after the batch lands so a short page keeps filling. It stops at a page cap or an empty
// batch, and leaves a real "Load more" button for keyboards and for when it stops. No library; code ours (studied:
// motionsites).

export const defaults = {
  load: null,                        // async (page, size) => items[] ; the page appends them itself
  "sentinel-margin": 800, "batch-size": 24, "pages-max": 8,
  "stop-on-empty": true, "load-more-button": true, "more-label": "Load more",
  "skeleton": null,                  // (n) => void, called before a batch; the page clears them on add
  announce: true,
};

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs }, host = root?.nodeType === 1 ? root : document.body;
  const s = document.createElement("div"), btn = document.createElement("button"), say = document.createElement("p"); s.className = "ssp-sentinel"; s.style.cssText = "height:1px"; btn.type = "button"; btn.className = "ssp-more"; btn.textContent = k["more-label"]; btn.hidden = !k["load-more-button"]; say.className = "ssp-say"; say.setAttribute("aria-live", "polite"); say.style.cssText = "position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)";
  host.append(s, btn, say);
  let page = 0, busy = false, done = false, io;
  async function next() {
    if (busy || done || !k.load) return; if (page >= k["pages-max"]) { finish(); return; } busy = true; btn.disabled = true; k.skeleton?.(Math.min(8, k["batch-size"]));
    let got = []; try { got = (await k.load(page, k["batch-size"])) || []; } catch { got = []; } page++; busy = false; btn.disabled = false;
    if (k.announce) say.textContent = got.length ? `${got.length} more loaded` : "Nothing more to load";
    if ((!got.length && k["stop-on-empty"]) || page >= k["pages-max"]) { finish(); return; }
    requestAnimationFrame(() => requestAnimationFrame(() => { io.unobserve(s); io.observe(s); }));
  }
  function finish() { done = true; io?.disconnect(); btn.hidden = true; }
  function watch() { io?.disconnect(); io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) next(); }, { rootMargin: `0px 0px ${k["sentinel-margin"]}px 0px` }); io.observe(s); }
  btn.addEventListener("click", next); watch();
  return { ok: true, next, get page() { return page; }, get done() { return done; }, update(n) { Object.assign(k, n); btn.textContent = k["more-label"]; btn.hidden = done || !k["load-more-button"]; if (!done) watch(); }, destroy() { io?.disconnect(); s.remove(); btn.remove(); say.remove(); } };
}
