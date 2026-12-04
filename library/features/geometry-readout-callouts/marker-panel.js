// library/features/geometry-readout-callouts/marker-panel.js
// The projected-points mode of geometry-readout-callouts: a 2D canvas over a point renderer that exposes a source
// ({ count, world(i), project(x, y, z), onFrame(fn), box }), such as particle-image-solid. It tracks a handful of
// points, re-picks one of them every few hundred ms by keeping, out of a few dozen random candidates, the one farthest
// from the others, and glides the mark to its new point. Each mark is a corner-bracket reticle with a crosshair, an
// index and three signed two-decimal readouts of where the point really is; links join each mark to its nearest
// neighbour, and the point count is printed under the object. No library; code ours (studied: fr-umbra).

export const panelDefaults = {
  "marker-count": 8, "re-pick": true, "re-pick-candidates": 40, "re-pick-after": 350, "re-pick-jitter": 650, "marker-glide": 450,
  "id-labels": true, "id-pad": 2, coordinates: true, digits: 2, links: true, "link-every": 3, "line-opacity": 0.28, line: 1,
  "mark-shape": "brackets", "mark-size": 11, "pts-counter": true, "pts-counter-text": "{{count}} PTS", "label-size": 11, "tracking-px": 1, // brackets | plus | square
  colour: "#f0f0ec", "count-colour": "#9d9d9d", face: "Inter, system-ui, sans-serif", "label-flip": true, "hide-behind": 0,
};

export function mountPanel(root, knobs = {}) {
  const k = { ...panelDefaults, ...knobs }, src = k.source, reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const cv = document.createElement("canvas"), c = cv.getContext("2d"); cv.className = "geometry-readout-canvas"; cv.setAttribute("aria-hidden", "true");
  cv.style.cssText = "position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:1"; (src.box || root).append(cv);
  let W = 0, H = 0, pr = 1, next = 0, t0 = performance.now();
  const size = () => { pr = Math.min(2, devicePixelRatio || 1); W = src.width; H = src.height; cv.width = Math.round(W * pr); cv.height = Math.round(H * pr); };
  const rnd = () => (Math.random() * src.count) | 0, M = [];
  const at = (i) => { const w = src.world(i), p = src.project(...w); return { w, p }; };
  function pick(skip) { let best = rnd(), bd = -1; for (let n = 0; n < k["re-pick-candidates"]; n++) { const i = rnd(), p = at(i).p; let d = Infinity; M.forEach((m, j) => { if (j === skip) return; d = Math.min(d, Math.hypot(m.x - p.x, m.y - p.y)); }); if (p.x < 40 || p.x > W - 40 || p.y < 40 || p.y > H - 40) d *= .2; if (d > bd) { bd = d; best = i; } } return best; }
  function ensure() { while (M.length < k["marker-count"]) { const i = pick(-1), p = at(i).p; M.push({ i, x: p.x, y: p.y, fx: p.x, fy: p.y, t: 1 }); } M.length = k["marker-count"]; }
  const sgn = (v) => (v < 0 ? "-" : "+") + Math.abs(v).toFixed(k.digits), ease = (u) => 1 - (1 - u) ** 3;
  function mark(x, y) {
    const r = k["mark-size"], l = 5; c.beginPath();
    if (k["mark-shape"] === "brackets") { c.moveTo(x - r, y - r + l); c.lineTo(x - r, y - r); c.lineTo(x - r + l, y - r); c.moveTo(x + r, y + r - l); c.lineTo(x + r, y + r); c.lineTo(x + r - l, y + r); c.moveTo(x - 3, y); c.lineTo(x + 3, y); c.moveTo(x, y - 3); c.lineTo(x, y + 3); }
    else if (k["mark-shape"] === "square") c.rect(x - r / 2, y - r / 2, r, r); else { c.moveTo(x - r / 2, y); c.lineTo(x + r / 2, y); c.moveTo(x, y - r / 2); c.lineTo(x, y + r / 2); }
    c.stroke();
  }
  function draw() {
    if (src.width !== W || src.height !== H) size(); const now = performance.now(); ensure();
    if (k["re-pick"] && !reduced && now > next && M.length) { const j = (Math.random() * M.length) | 0, m = M[j]; m.fx = m.x; m.fy = m.y; m.i = pick(j); m.t = 0; m.t0 = now; next = now + k["re-pick-after"] + Math.random() * k["re-pick-jitter"]; }
    c.setTransform(pr, 0, 0, pr, 0, 0); c.clearRect(0, 0, W, H); c.strokeStyle = c.fillStyle = k.colour; c.lineWidth = k.line;
    c.font = `500 ${k["label-size"]}px ${k.face}`; if ("letterSpacing" in c) c.letterSpacing = k["tracking-px"] + "px"; c.textBaseline = "middle";
    const live = M.map((m) => { const { w, p } = at(m.i); m.t = reduced ? 1 : Math.min(1, (now - (m.t0 || 0)) / k["marker-glide"]); const e = ease(m.t); m.x = m.fx + (p.x - m.fx) * e; m.y = m.fy + (p.y - m.fy) * e; if (m.t >= 1) { m.fx = p.x; m.fy = p.y; } return { m, w, p }; });
    if (k.links) { c.globalAlpha = k["line-opacity"]; c.beginPath(); live.forEach(({ m }, j) => { let b = -1, bd = Infinity; live.forEach(({ m: o }, q) => { if (q === j) return; const d = Math.hypot(o.x - m.x, o.y - m.y); if (d < bd) { bd = d; b = q; } }); if (b >= 0) { c.moveTo(m.x, m.y); c.lineTo(live[b].m.x, live[b].m.y); } if (k["link-every"] && j % k["link-every"] === 0) { const o = live[(j + 1) % live.length].m; c.moveTo(m.x, m.y); c.lineTo(o.x, o.y); } }); c.stroke(); c.globalAlpha = 1; }
    live.forEach(({ m, w, p }, j) => {
      c.globalAlpha = k["hide-behind"] ? Math.max(k["hide-behind"], Math.min(1, .5 + p.z / Math.max(1, W) * 4)) : 1; mark(m.x, m.y);
      const txt = [k["id-labels"] ? String(j + 1).padStart(k["id-pad"], "0") : "", k.coordinates ? `${sgn(w[0])} ${sgn(w[1])} ${sgn(w[2])}` : ""].filter(Boolean).join("  ");
      if (txt) { const tw = c.measureText(txt).width, gap = k["mark-size"] + 6, flip = k["label-flip"] && m.x + gap + tw > W - 8; c.fillText(txt, flip ? m.x - gap - tw : m.x + gap, m.y); }
    }); c.globalAlpha = 1;
    if (k["pts-counter"]) { const p = src.project(-.95, -.98, 0); c.fillStyle = k["count-colour"]; c.fillText(k["pts-counter-text"].replace("{{count}}", src.count.toLocaleString("en-US")), Math.max(8, p.x - 40), Math.min(H - 10, p.y + 18)); }
  }
  size(); t0 = performance.now(); const off = src.onFrame(draw);
  return { ok: true, update(n) { Object.assign(k, n); }, replay() { M.length = 0; }, destroy() { off(); cv.remove(); } };
}
