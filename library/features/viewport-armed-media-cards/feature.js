// library/features/viewport-armed-media-cards/feature.js
// Cards that start as a still poster and only boot their heavy animation when the visitor is nearly there: one shared
// IntersectionObserver reaches a screen ahead, a short lead debounces fast scrolling, a concurrency cap queues the rest
// nearest-first, and cards far behind the viewport are evicted. Written from library/features/viewport-armed-media-cards.yaml;
// no third-party code. Media kinds built in: "video" (a muted looping clip) and "webgl" (a small raw-WebGL shader loop).
const css = new URL("./feature.css", import.meta.url).href;

export const defaults = {
  "media-kind": "video", sources: [], posters: [], "card-count": 6, "arm-distance": 100, "arm-lead": 300, "mobile-lead-multiplier": 2,
  "fade-time": 700, "max-concurrent": 3, "evict-behind": 2, "pause-not-evict": false, loop: true, "opt-out-param": "?no-rive",
  "poster-first-paint": true, badge: "", "show-state": false,
  selector: "[data-vamc]", // the card boxes inside root; each carries data-src and data-poster (and optionally data-kind)
};

const FRAG = `precision mediump float; uniform vec2 r; uniform float t; uniform float h;
void main(){ vec2 p=(gl_FragCoord.xy-.5*r)/min(r.x,r.y)*3.; float v=0.;
 for(int i=1;i<5;i++){ float f=float(i); p+=vec2(.6/f*sin(f*p.y+t*.7+h),.6/f*cos(f*p.x+t*.5-h)); v+=sin(p.x+p.y+t*.3); }
 vec3 c=.5+.5*cos(6.28*(v*.18+vec3(0.,.33,.67)+h)); gl_FragColor=vec4(c*vec3(.9,.8,1.)*.85,1.); }`;

function bootWebgl(card, host, hue) {
  const cv = document.createElement("canvas"); cv.className = "vamc-live"; cv.width = 560; cv.height = 420;
  const gl = cv.getContext("webgl", { antialias: false, powerPreference: "low-power" }); if (!gl) throw new Error("no webgl");
  const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
  const pr = gl.createProgram(); gl.attachShader(pr, sh(gl.VERTEX_SHADER, "attribute vec2 a; void main(){gl_Position=vec4(a,0.,1.);}")); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FRAG)); gl.linkProgram(pr); gl.useProgram(pr);
  const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(pr, "a"); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const u = (n) => gl.getUniformLocation(pr, n); let raf = 0, run = true, t0 = performance.now(), first = false, acc = 0, last = t0;
  const draw = (now) => { raf = requestAnimationFrame(draw); if (!run) return; acc += (now - last) / 1000; last = now; gl.uniform2f(u("r"), cv.width, cv.height); gl.uniform1f(u("t"), acc); gl.uniform1f(u("h"), hue); gl.drawArrays(gl.TRIANGLES, 0, 3); if (!first) { first = true; host.onFirst?.(); } };
  card.insertBefore(cv, card.querySelector(".vamc-badge")); raf = requestAnimationFrame(draw);
  return { el: cv, pause() { run = false; }, play() { run = true; last = performance.now(); }, stop() { cancelAnimationFrame(raf); gl.getExtension("WEBGL_lose_context")?.loseContext(); cv.remove(); } };
}
function bootVideo(card, host, src, loop) {
  const v = document.createElement("video"); v.className = "vamc-live"; v.muted = true; v.loop = loop; v.playsInline = true; v.preload = "auto"; v.src = src;
  v.addEventListener("playing", () => host.onFirst?.(), { once: true }); card.insertBefore(v, card.querySelector(".vamc-badge")); v.play().catch(() => {});
  return { el: v, pause() { v.pause(); }, play() { v.play().catch(() => {}); }, stop() { v.pause(); v.removeAttribute("src"); v.load(); v.remove(); } };
}

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  if (!document.querySelector(`link[href="${css}"]`)) { const l = document.createElement("link"); l.rel = "stylesheet"; l.href = css; document.head.append(l); }
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches, coarse = matchMedia("(pointer: coarse)").matches;
  const optedOut = () => new URLSearchParams(location.search).has(String(k["opt-out-param"]).replace(/^\?/, ""));
  const cards = [...root.querySelectorAll(k.selector)].map((el, i) => ({ el, i, state: "poster", rt: null, lead: 0, wantAt: 0, vis: false }));
  const emit = () => root.dispatchEvent(new CustomEvent("vamc:state", { bubbles: true, detail: { live: cards.filter(c => c.rt && c.state !== "poster").length, cap: k["max-concurrent"], armed: cards.filter(c => c.state === "armed").length, states: cards.map(c => c.state) } }));
  const live = () => cards.filter(c => c.rt).length;
  const dist = (c) => { const r = c.el.getBoundingClientRect(), vh = innerHeight; return r.bottom < 0 ? -r.bottom : r.top > vh ? r.top - vh : 0; };

  function setState(c, s) { c.state = s; c.el.dataset.state = s; const b = c.el.querySelector(".vamc-badge"); if (b) b.textContent = k.badge || s; emit(); }
  for (const c of cards) {
    const el = c.el; el.classList.add("vamc-card"); el.dataset.state = "poster";
    const p = document.createElement("img"); p.className = "vamc-poster"; p.alt = ""; p.decoding = "async"; if (k["poster-first-paint"]) p.src = el.dataset.poster || ""; else p.dataset.src = el.dataset.poster || "";
    el.prepend(p); c.poster = p;
    const b = document.createElement("span"); b.className = "vamc-badge"; b.textContent = k.badge || "poster"; b.style.display = k["show-state"] ? "" : "none"; el.append(b);
  }
  function boot(c) {
    if (c.rt || c.booting) return; c.booting = true;
    const kind = c.el.dataset.kind || k["media-kind"], host = { onFirst() { if (c.rt && c.state === "armed") setState(c, "live"); } };
    try { c.rt = kind === "webgl" ? bootWebgl(c.el, host, (c.i * 0.17) % 1) : bootVideo(c.el, host, c.el.dataset.src, k.loop); }
    catch { c.booting = false; setState(c, "poster"); return; }
    c.booting = false;
    // the layer stays at opacity 0 until the runtime reports its first frame
  }
  function pump() {   // start queued arms up to the cap, nearest to the viewport first
    const queued = () => cards.filter(c => c.state === "queued").sort((a, b) => dist(a) - dist(b));
    // a card nearer the viewport than a running one takes its place (the farther runtime is released, nearest-first)
    for (let q = queued()[0]; q && live() >= k["max-concurrent"]; q = queued()[0]) {
      const far = cards.filter(c => c.rt).sort((a, b) => dist(b) - dist(a))[0];
      if (!far || dist(far) <= dist(q)) break; far.rt.stop(); far.rt = null; setState(far, "poster");
    }
    const room = k["max-concurrent"] - live(); if (room <= 0) return;
    queued().slice(0, room).forEach(c => { setState(c, "armed"); boot(c); });
  }
  function arm(c) {
    if (reduced || optedOut() || c.state === "queued" || c.state === "armed" || c.state === "live") return;
    if (c.state === "paused") { c.rt.play(); setState(c, "live"); return; }
    setState(c, "queued"); pump();
  }
  function release(c) {
    clearTimeout(c.lead);
    if (c.state === "queued") { setState(c, "poster"); return; }
    if (!c.rt) return;
    if (k["pause-not-evict"]) { c.rt.pause(); setState(c, "paused"); } else { c.rt.stop(); c.rt = null; setState(c, "poster"); }
    pump();
  }
  const lead = () => k["arm-lead"] * (coarse ? k["mobile-lead-multiplier"] : 1);
  let io;
  function observe() {
    io?.disconnect();
    io = new IntersectionObserver((es) => { for (const e of es) {
      const c = cards.find(x => x.el === e.target); c.vis = e.isIntersecting;
      if (e.isIntersecting) { clearTimeout(c.lead); c.lead = setTimeout(() => { if (c.vis) arm(c); }, lead()); }
      else { clearTimeout(c.lead); if (c.state === "queued") setState(c, "poster"); }
    } }, { rootMargin: `${k["arm-distance"]}% 0px ${k["arm-distance"]}% 0px` });
    cards.forEach(c => io.observe(c.el));
  }
  // evict behind: a card that has travelled more than evict-behind screens from the viewport lets go of its runtime
  let tick = 0;
  const onScroll = () => { if (tick) return; tick = requestAnimationFrame(() => { tick = 0; if (!k["evict-behind"]) return;
    for (const c of cards) if ((c.rt || c.state === "queued") && dist(c) > k["evict-behind"] * innerHeight && c.state !== "poster") release(c); pump(); }); };
  addEventListener("scroll", onScroll, { passive: true });
  root.style.setProperty("--vamc-fade", k["fade-time"] + "ms");
  observe();

  return {
    cards,
    update(next) { const re = "arm-distance" in next; Object.assign(k, next); root.style.setProperty("--vamc-fade", k["fade-time"] + "ms");
      cards.forEach(c => { const b = c.el.querySelector(".vamc-badge"); if (b) { b.style.display = k["show-state"] ? "" : "none"; b.textContent = k.badge || c.state; } });
      if ("media-kind" in next) cards.forEach(c => { if (c.rt) { c.rt.stop(); c.rt = null; setState(c, "poster"); if (c.vis) arm(c); } });
      if (re) observe(); pump(); },
    destroy() { io.disconnect(); removeEventListener("scroll", onScroll); cards.forEach(c => { clearTimeout(c.lead); c.rt?.stop(); c.poster.remove(); c.el.querySelector(".vamc-badge")?.remove(); c.el.classList.remove("vamc-card"); }); },
  };
}
