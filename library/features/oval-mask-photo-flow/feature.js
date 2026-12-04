// library/features/oval-mask-photo-flow/feature.js
// One long shape made of many pictures: N tall teardrop/oval/lens windows sit still in a diagonal chain across the
// hero, overlapping shoulder to shoulder, and the photographs slide steadily through them. One shared offset drives
// every window (plus a small per-window shift so the seams read), drawn on one canvas: clip to the window's path,
// draw the moving image, a faint rim. Windows can grow in on load; the flow pauses off screen and under reduced
// motion. No library; code ours (studied: fr-mondragon).

export const defaults = {
  images: [], "mask-count": 15, "mask-shape": "teardrop", "mask-tilt": -32, // teardrop | oval | lens | capsule
  "chain-start-x": -2, "chain-start-y": 10, "chain-end-x": 100, "chain-end-y": 74, "chain-bow": 8, // percent of the box; bow bends the chain
  "mask-width": 8.6, "mask-height": 38, "per-mask-shift": 46, // vw, vh, px
  "flow-speed": 42, "flow-direction": "left-to-right", "image-zoom": 1.15, "photo-cycle": 3, // px/s ; masks per photo
  rim: 0.5, "rim-colour": "#ffffff", "ghost-opacity": 0, "pointer-coupled": true, "pointer-shift": 60,
  intro: "windows-grow", "intro-time": 1.2, "pause-offscreen": true, "phone-masks": 9,
};

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs }, cv = document.createElement("canvas"), g = cv.getContext("2d"), ac = new AbortController(), on = { signal: ac.signal, passive: true };
  cv.setAttribute("aria-hidden", "true"); cv.style.cssText = "position:absolute;inset:0;width:100%;height:100%;pointer-events:none"; root.append(cv);
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const imgs = await Promise.all(k.images.map((src) => new Promise((res) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = src; }))).then((a) => a.filter(Boolean));
  let W = 0, H = 0, dpr = 1, off = 0, last = performance.now(), t0 = last, raf = 0, visible = true, px = .5, pxs = .5;
  function size() { dpr = Math.min(2, devicePixelRatio || 1); W = root.clientWidth; H = root.clientHeight; cv.width = W * dpr; cv.height = H * dpr; }
  function shape(cx, cy, w, h) {
    const p = new Path2D(), r = w / 2;
    if (k["mask-shape"] === "oval") p.ellipse(cx, cy, r, h / 2, 0, 0, 7);
    else if (k["mask-shape"] === "capsule") { p.roundRect(cx - r, cy - h / 2, w, h, r); }
    else if (k["mask-shape"] === "lens") { p.moveTo(cx, cy - h / 2); p.quadraticCurveTo(cx + w, cy, cx, cy + h / 2); p.quadraticCurveTo(cx - w, cy, cx, cy - h / 2); }
    else { p.moveTo(cx, cy - h / 2); p.bezierCurveTo(cx + r * 1.1, cy - h / 2, cx + r, cy + h * .12, cx + r, cy + h / 2 - r); p.arc(cx, cy + h / 2 - r, r, 0, Math.PI); p.bezierCurveTo(cx - r, cy + h * .12, cx - r * 1.1, cy - h / 2, cx, cy - h / 2); }
    return p;
  }
  function draw(now) {
    const n = innerWidth < 810 ? k["phone-masks"] : k["mask-count"], mw = Math.max(46, k["mask-width"] / 100 * innerWidth), mh = Math.max(140, k["mask-height"] / 100 * innerHeight);
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
    if (!imgs.length) return;
    pxs += (px - pxs) * .06;
    const dir = k["flow-direction"] === "right-to-left" ? -1 : 1, intro = k.intro === "windows-grow" && !reduced ? (now - t0) / (k["intro-time"] * 1000) : 9;
    for (let i = 0; i < n; i++) {
      const u = n === 1 ? 0 : i / (n - 1), bow = Math.sin(u * Math.PI) * k["chain-bow"] / 100 * H;
      const cx = (k["chain-start-x"] + (k["chain-end-x"] - k["chain-start-x"]) * u) / 100 * W, cy = (k["chain-start-y"] + (k["chain-end-y"] - k["chain-start-y"]) * u) / 100 * H - bow;
      const grow = Math.max(0, Math.min(1, intro * 1.6 - u * .6)); if (grow <= 0) continue;
      const e = 1 - (1 - grow) ** 3;
      g.save(); g.translate(cx, cy); g.rotate(k["mask-tilt"] * Math.PI / 180); g.scale(e, e);
      const p = shape(0, 0, mw, mh); g.clip(p);
      const im = imgs[Math.floor(i / Math.max(1, k["photo-cycle"])) % imgs.length], ih = mh * k["image-zoom"] * 1.4, iw = ih * im.width / im.height;
      g.rotate(-k["mask-tilt"] * Math.PI / 180); // keep the photograph upright
      let x = ((off * dir + i * k["per-mask-shift"] + (pxs - .5) * k["pointer-shift"]) % iw + iw) % iw;
      for (let xx = -x - iw; xx < mw * 2; xx += iw) g.drawImage(im, xx - mw / 2, -ih / 2, iw, ih);
      g.restore();
      if (k.rim > 0) { g.save(); g.translate(cx, cy); g.rotate(k["mask-tilt"] * Math.PI / 180); g.scale(e, e); g.lineWidth = k.rim; g.strokeStyle = k["rim-colour"]; g.stroke(shape(0, 0, mw, mh)); g.restore(); }
    }
  }
  function frame(now) {
    raf = 0; const dt = Math.min(.05, (now - last) / 1000); last = now;
    if (!reduced) off += k["flow-speed"] * dt;
    draw(now); if (visible && !reduced) raf = requestAnimationFrame(frame);
  }
  const kick = () => { if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); } };
  size(); kick(); if (reduced) requestAnimationFrame((t) => draw(t + 1e6));
  addEventListener("resize", () => { size(); draw(performance.now()); }, on);
  if (k["pointer-coupled"]) addEventListener("pointermove", (e) => { px = e.clientX / innerWidth; }, on);
  let io; if (k["pause-offscreen"]) { io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) kick(); }); io.observe(root); }
  return { ok: imgs.length > 0, canvas: cv, get offset() { return off; }, update(n) { Object.assign(k, n); size(); kick(); draw(performance.now()); }, destroy() { ac.abort(); io?.disconnect(); cancelAnimationFrame(raf); cv.remove(); } };
}
