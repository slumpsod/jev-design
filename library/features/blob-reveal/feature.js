// library/features/blob-reveal/feature.js
//
// A picture is poured in through an organic outline: one centre circle and a ring of lobes fused by a soft minimum,
// its edge pushed about by angular noise that keeps moving while the pour does. The edge is a real one: it is
// antialiased, it can bend the picture like a wet lip, and it can carry a rim of colour. One quad, one fragment
// shader, no library; nothing is drawn once it rests and nothing is created until it is seen.
// The technique (a hard organic mask over a quad) is described in library/sources/sites/heatbureau.yaml (study only);
// the polynomial soft minimum is the well-known public one by Inigo Quilez. The shader is ours.
//
// api: pour(next?, { x, y }) (the next picture, from a point 0..1), set(0..1) for "manual", index(), done (a promise per pour), destroy()
import { reducedMotion } from "../../demo-kit/kit.js";

export const defaults = {
  src: "",                       // the picture, or a list of pictures that pour over one another
  "under": "transparent",        // what is there before the first pour: transparent | a colour | "first" (the list's first picture)
  "trigger-mode": "appear-once", // appear-once | every-appear | scroll-scrub | click | loop | manual
  "appear-at": 0.35,             // share of the box that has to be in view
  "loop-hold": 1.6,              // seconds a picture rests in loop
  direction: "open",             // open | close
  origin: "centre",              // centre | pointer (where it was clicked) | "x% y%"
  duration: 1.6, delay: 0, easing: "in-out",   // in-out | out | in | linear
  "grow-exponent": 1.2,          // how late the pour hurries
  "blob-count": 6, "blob-spread": 0.5, "lobe-size": 0.46, "soft-min-blend": 0.3,
  "wobble-amplitude": 0.1, "noise-octaves": 3, "wobble-speed": 1.4,
  "seed": 1, "reseed": true,     // every pour gets its own outline
  edge: "sharp",                 // sharp | soft | rim
  "edge-size": 26,               // px of softness, or of rim
  "rim-colour": "#f54304",
  "lip": 46,                     // px the picture is bent along the wet edge
  "picture-zoom": 1.18,          // the arriving picture settles from this size
  "under-zoom": 1.06,            // the leaving one is pushed to this size
  "texture-fit": "cover",        // cover | contain
  greyscale: 0, contrast: 1, grain: 0,
  "pixel-ratio-cap": 2,
};

const FRAG = `#extension GL_OES_standard_derivatives : enable
precision highp float;
uniform sampler2D uA, uB; uniform vec2 uSize, uImA, uImB, uO; uniform vec3 uUnder, uRim; uniform vec4 uBlob, uWob;
uniform float uP, uMax, uGrow, uSeed, uEdge, uES, uLip, uZB, uZA, uHasA, uGrey, uCon, uGrain, uT, uFit, uUA, uPx;
float h1(float n){ return fract(sin(n*127.1+uSeed*311.7)*43758.5453); }
float ang(float a,float t){ float s=0.0; for(int i=0;i<4;i++){ if(float(i)>=uWob.y) break; float f=2.0+floor(float(i)*2.0+h1(float(i)+9.0)*2.0); s+=sin(a*f+h1(float(i))*6.28+t*(0.6+float(i)*0.35)*(mod(float(i),2.0)<1.0?1.0:-1.0))/(1.0+float(i)*0.8); } return s*0.5; }
float blob(vec2 p,float r){ float m=length(p)-r*(1.0-uBlob.y*0.35), k=max(uBlob.w*r,1.0); for(int i=0;i<12;i++){ if(float(i)>=uBlob.x) break; float fi=float(i), a=fi*6.28318/max(uBlob.x,1.0)+h1(fi*3.1+1.0)*1.1-0.55+sin(uT*0.5+fi)*0.06, off=r*uBlob.y*(0.7+0.6*h1(fi*7.7+2.0)), lr=r*uBlob.z*(0.75+0.5*h1(fi*5.3+3.0)); float d=length(p-vec2(cos(a),sin(a))*off)-lr, h=clamp(0.5+0.5*(m-d)/k,0.0,1.0); m=mix(m,d,h)-k*h*(1.0-h); } return m+r*uWob.x*ang(atan(p.y,p.x),uT*uWob.z); }
vec2 fit(vec2 uv,vec2 im,float z){ float pa=uSize.x/uSize.y, ia=im.x/im.y; vec2 c=uv-0.5; bool wide=ia>pa; if(uFit>0.5) wide=!wide; if(wide) c.x*=pa/ia; else c.y*=ia/pa; return c/z+0.5; }
vec4 pic(sampler2D t,vec2 uv){ vec4 c=texture2D(t,uv); float inb=step(0.0,uv.x)*step(uv.x,1.0)*step(0.0,uv.y)*step(uv.y,1.0); c.a*=uFit>0.5?inb:1.0; return c; }
void main(){ vec2 px=gl_FragCoord.xy/uPx, uv=px/uSize; vec2 p=px-vec2(uO.x,1.0-uO.y)*uSize; float r=pow(clamp(uP,0.0,1.0),uGrow)*uMax;
 float d=blob(p,r); if(uP<=0.0) d=1e4; if(uP>=1.0) d=-1e4;
 vec2 g=vec2(dFdx(d),dFdy(d)); g/=max(length(g),1e-4);
 float lip=uLip*exp(-abs(d)/max(uLip*1.4,1.0))*step(0.001,uP)*step(uP,0.999); vec2 sh=g*lip/uSize;
 vec4 A=mix(vec4(uUnder*uUA,uUA),pic(uA,fit(uv+sh*0.5,uImA,uZA)),uHasA), B=pic(uB,fit(uv-sh,uImB,uZB)); A=mix(A,vec4(A.rgb,1.0)*A.a,uHasA); B.rgb*=B.a;
 float w=uEdge>0.5&&uEdge<1.5?max(uES,1.0):0.75; float m=1.0-smoothstep(-w,w,d); vec4 c=mix(A,B,m);
 if(uEdge>1.5&&uP>0.001&&uP<0.999){ float rim=smoothstep(-0.75,0.75,uES*0.5-abs(d+uES*0.5)); c=mix(c,vec4(uRim,1.0),rim); }
 vec3 n=c.a>0.0?c.rgb/c.a:c.rgb; float y=dot(n,vec3(0.2126,0.7152,0.0722)); if(!(uEdge>1.5&&abs(d+uES*0.5)<uES*0.5&&uP<0.999)) n=mix(n,vec3(y),uGrey); n=(n-0.5)*uCon+0.5; n+=(fract(sin(dot(floor(px),vec2(12.9898,78.233)))*43758.5453)-0.5)*uGrain; gl_FragColor=vec4(clamp(n,0.0,1.0)*c.a,c.a); }`;
const VERT = "attribute vec2 p; void main(){ gl_Position=vec4(p,0.0,1.0); }";
const EASE = { "in-out": t => 1 - Math.pow(1 - t * t * (1.5 - .5 * t) , 1.6), out: t => 1 - (1 - t) ** 3, in: t => t * t * t, linear: t => t };
const rgb = c => { const x = document.createElement("canvas").getContext("2d"); x.fillStyle = c; x.fillRect(0, 0, 1, 1); return [...x.getImageData(0, 0, 1, 1).data.slice(0, 3)].map(v => v / 255); };

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs }, host = root && root.nodeType === 1 ? root : document.body, list = () => (Array.isArray(k.src) ? k.src : [k.src]).map(s => s?.src || s?.url || s).filter(Boolean);
  host.classList.add("blob-host"); if (getComputedStyle(host).position === "static") host.style.position = "relative"; const stage = document.createElement("div"); stage.className = "blob-stage"; stage.setAttribute("aria-hidden", "true"); host.append(stage);
  let gl = null, cv = null, U = {}, W = 0, H = 0, dpr = 1, p = 0, o = [.5, .5], seed = k.seed, cur = -1, next = 0, raf = 0, t0 = 0, pouring = false, shown = false, dead = false, hold = 0, resolve = null, seen = false, noGL = false, busy = null;
  const tex = new Map();
  function init() {
    if (gl || noGL) return !noGL; cv = document.createElement("canvas"); gl = cv.getContext("webgl", { alpha: true, premultipliedAlpha: true, antialias: false, powerPreference: "low-power" });
    if (!gl) { noGL = true; stage.classList.add("blob-nogl"); return false; }
    gl.getExtension("OES_standard_derivatives");
    const sh = (t, s) => { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x)); return x; };
    const pr = gl.createProgram(); gl.attachShader(pr, sh(gl.VERTEX_SHADER, VERT)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FRAG)); gl.linkProgram(pr); gl.useProgram(pr); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.bindAttribLocation(pr, 0, "p"); gl.vertexAttribPointer(gl.getAttribLocation(pr, "p"), 2, gl.FLOAT, false, 0, 0);
    for (let i = 0, n = gl.getProgramParameter(pr, gl.ACTIVE_UNIFORMS); i < n; i++) { const a = gl.getActiveUniform(pr, i); U[a.name] = gl.getUniformLocation(pr, a.name); }
    cv.addEventListener("webglcontextlost", e => e.preventDefault()); stage.append(cv); size(); return true;
  }
  function load(i) { const s = list()[i]; if (!s) return Promise.resolve(null); if (tex.has(s)) return tex.get(s);
    const pr = new Promise(res => { const im = new Image(); im.crossOrigin = "anonymous"; im.onload = () => { if (!gl) return res({ im, w: im.naturalWidth, h: im.naturalHeight }); const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, im); for (const [a, b] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, a, b); res({ t, w: im.naturalWidth, h: im.naturalHeight, im }); }; im.onerror = () => res(null); im.src = s; }); tex.set(s, pr); return pr; }
  let A = null, B = null;
  function size() { const r = host.getBoundingClientRect(); W = Math.max(1, r.width); H = Math.max(1, r.height); if (!cv) return; dpr = Math.min(k["pixel-ratio-cap"], devicePixelRatio || 1); cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); draw(); }
  function draw() {
    if (dead || !B) return; const q = k.direction === "close" ? 1 - p : p;
    if (noGL) { let im = stage.querySelector("img"); if (!im) stage.append(im = Object.assign(new Image(), { alt: "" })); if (im.src !== B.im.src) im.src = B.im.src; stage.style.setProperty("--blob-r", (Math.max(0, q) ** k["grow-exponent"] * 75).toFixed(2) + "%"); return; }
    const f = (n, v) => gl.uniform1f(U[n], v), max = Math.max(Math.hypot(Math.max(o[0], 1 - o[0]) * W, Math.max(o[1], 1 - o[1]) * H), 1) * 1.04 / Math.max(.35, 1 - k["blob-spread"] * .35 - k["wobble-amplitude"] * .5);
    gl.viewport(0, 0, cv.width, cv.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    const hasA = !!A; gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, (A || B).t); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, B.t); gl.uniform1i(U.uA, 0); gl.uniform1i(U.uB, 1);
    gl.uniform2f(U.uSize, W, H); gl.uniform2f(U.uImA, (A || B).w, (A || B).h); gl.uniform2f(U.uImB, B.w, B.h); gl.uniform2f(U.uO, o[0], o[1]); const un = /^(transparent|first|none)$/.test(k.under) ? null : rgbOf(k.under); gl.uniform3fv(U.uUnder, un || [0, 0, 0]); f("uUA", un ? 1 : 0); gl.uniform3fv(U.uRim, rgbOf(k["rim-colour"]));
    gl.uniform4f(U.uBlob, k["blob-count"], k["blob-spread"], k["lobe-size"], k["soft-min-blend"]); gl.uniform4f(U.uWob, k["wobble-amplitude"], k["noise-octaves"], k["wobble-speed"], 0);
    f("uP", q); f("uMax", max); f("uGrow", k["grow-exponent"]); f("uSeed", seed); f("uEdge", { sharp: 0, soft: 1, rim: 2 }[k.edge] ?? 0); f("uES", k["edge-size"]); f("uLip", k.lip); const zz = 1 - (1 - q) ** 3; f("uZB", k["picture-zoom"] + (1 - k["picture-zoom"]) * zz); f("uZA", 1 + (k["under-zoom"] - 1) * q); f("uHasA", hasA ? 1 : 0); f("uGrey", k.greyscale); f("uCon", k.contrast); f("uGrain", k.grain); f("uT", performance.now() / 1000 % 1000); f("uFit", k["texture-fit"] === "contain" ? 1 : 0); f("uPx", dpr); gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  const cache = {}; const rgbOf = c => cache[c] ||= rgb(c);
  async function pour(to = null, from = null) {
    const n = list().length; if (!n || dead) return; const ticket = busy = {}; if (pouring) { pouring = false; resolve?.(); }
    init(); const want = to === null ? (cur + 1) % n : (to % n + n) % n; const b = await load(want); if (!b || dead || busy !== ticket) return;
    A = cur >= 0 ? B : null; if (!A && k.under === "first" && n > 1 && want !== 0) A = await load(0); if (busy !== ticket) return; B = b; cur = want; load((want + 1) % n);
    if (k.reseed && shown) seed = 1 + (seed * 7 + 3) % 97; shown = true; const m = String(k.origin).match(/(-?[\d.]+)% (-?[\d.]+)%/); o = from && k.origin === "pointer" ? [from.x, from.y] : m ? [m[1] / 100, m[2] / 100] : [.5, .5];
    host.dispatchEvent(new CustomEvent("blob:pour", { bubbles: true, detail: { index: cur } }));
    if (reducedMotion) { p = 1; draw(); host.dispatchEvent(new CustomEvent("blob:rest", { bubbles: true, detail: { index: cur } })); return; }
    p = 0; pouring = true; t0 = performance.now() + k.delay * 1000; cancelAnimationFrame(raf); raf = requestAnimationFrame(step); return new Promise(r => { resolve = r; });
  }
  function step(now) { if (dead || !pouring) return; const t = Math.max(0, Math.min(1, (now - t0) / 1000 / Math.max(.05, k.duration))); p = (EASE[k.easing] || EASE["in-out"])(t); draw(); if (t < 1) { raf = requestAnimationFrame(step); return; } pouring = false; resolve?.(); host.dispatchEvent(new CustomEvent("blob:rest", { bubbles: true, detail: { index: cur } })); if (k["trigger-mode"] === "loop") hold = setTimeout(() => { if (seen) pour(); }, k["loop-hold"] * 1000); }
  async function ready0(i = 0) { if (B || !list().length) return; init(); B = await load(i); cur = i; shown = true; draw(); load((i + 1) % list().length); }
  function scrub() { if (dead || k["trigger-mode"] !== "scroll-scrub" || !seen) { scrubbing = 0; return; } scrubbing = requestAnimationFrame(scrub); const r = host.getBoundingClientRect(), v = Math.max(0, Math.min(1, (innerHeight - r.top) / (Math.min(innerHeight, r.height) + innerHeight * .15))); const q = reducedMotion ? (v > .3 ? 1 : 0) : v; if (Math.abs(q - p) > .0002 || (q > 0 && q < 1)) { p += (q - p) * .25; if (Math.abs(q - p) < .0005) p = q; draw(); } } let scrubbing = 0;
  const io = new IntersectionObserver(es => es.forEach(e => {
    const was = seen; seen = e.isIntersecting; const mode = k["trigger-mode"], enough = e.intersectionRatio >= Math.min(k["appear-at"], .95) || e.intersectionRect.height > innerHeight * .6;
    if (mode === "appear-once" && seen && enough && !shown) pour(0); else if (mode === "every-appear") { if (!seen) armed = true; else if (enough && armed) { armed = false; A = null; cur = -1; pour(0); } } else if (mode === "loop" && seen && !was) pour(); else if (mode === "click" && seen && !shown) { k.under === "first" ? ready0().then(() => { p = 1; draw(); }) : pour(0); } else if (mode === "scroll-scrub" && seen) { ready0().then(() => { if (!scrubbing) scrub(); }); } else if (mode === "manual" && seen) ready0();
  }), { threshold: [0, .02, .1, .2, .35, .5, .7, .95] }); let armed = true; io.observe(host);
  const onClick = e => { if (k["trigger-mode"] !== "click" || e.target.closest("a,button,input")) return; const r = host.getBoundingClientRect(); pour(null, { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height }); }; host.addEventListener("click", onClick);
  const ro = new ResizeObserver(size); ro.observe(host);
  return {
    pour, set(v) { p = Math.max(0, Math.min(1, v)); draw(); }, index: () => cur, play: () => pour(0), get progress() { return p; }, get webgl() { return !!gl; },
    update(n) { const mode = k["trigger-mode"], oseed = k.seed; Object.assign(k, n); if (k.seed !== oseed) seed = k.seed; if (n.src) tex.clear(); if (k["trigger-mode"] !== mode) { clearTimeout(hold); armed = true; io.unobserve(host); io.observe(host); } size(); if (!pouring) draw(); },
    destroy() { dead = true; cancelAnimationFrame(raf); cancelAnimationFrame(scrubbing); clearTimeout(hold); io.disconnect(); ro.disconnect(); host.removeEventListener("click", onClick); gl?.getExtension("WEBGL_lose_context")?.loseContext(); stage.remove(); host.classList.remove("blob-host"); },
  };
}
