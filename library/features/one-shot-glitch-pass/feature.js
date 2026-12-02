// library/features/one-shot-glitch-pass/feature.js
//
// One hit of signal trouble, and then it is over: the frame tears into bands, the colours come apart, and the picture
// settles back exactly as it was. Between hits it draws nothing at all. Give it a canvas, a picture, a playing clip or
// a three.js scene (renderer, scene, camera); a plain element gets the same burst through an SVG filter.
// Raw WebGL, one triangle; every line here is ours. The idea is described in library/sources/sites/laxspace.yaml
// (study only).
import { reducedMotion } from "../../demo-kit/kit.js";

export const defaults = {
  "renderer": null, "scene": null, "camera": null,   // a three.js page hands these in
  "source": null,                    // or: a canvas, img or video element (or a selector)
  "element": null,                   // or: any element, through an SVG filter
  "burst-time": 1000,                // ms
  "interval": 3,                     // hits inside the burst, each weaker
  "strength-max": 1,
  "shake-amplitude": 0.02, "rgb-split": 0.012, "wave-height": 0.01,   // share of the frame
  "tear": 0.12,                      // how far bands slip sideways
  "band-blocks": 14, "blocks": 0.35,  // rows; share of the picture that breaks into squares
  "scanlines": 0, "grain": 0.06, "flash": 0.12,
  "tint": "#ffffff",                 // colour of the flash
  "colour-mode": "rgb-split",        // rgb-split | channel-shift-down-only | mono-flash | displacement-only | invert-bands
  "frame-rate": 24,                  // steps a second; low is nastier
  "on-load": true, "on-click": false,
  "heal": true,                      // the last quarter settles; off = it just stops
  "low-power-off": true, "safe-flash": true,   // safe-flash: never more than three flashes a second
  "scope": "whole-scene", "audio-punch": null,
};
const FS = `precision highp float;varying vec2 v;uniform sampler2D t;uniform vec2 res;uniform float s,f,shake,rgb,wave,tear,rows,blk,scan,grain,flash,mode;uniform vec3 tint;
float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
void main(){vec2 u=v;u+=(vec2(h(vec2(f,1.7)),h(vec2(3.1,f)))-.5)*shake*s;u.y+=sin(v.x*9.+f*2.1)*wave*s;
float y=v.y*rows+h(vec2(f,9.))*2.,row=floor(y),r=h(vec2(row,f)),band=step(1.-.55*s,r);u.x+=(h(vec2(row,f+4.))-.5)*tear*2.*s*band;
vec2 g=floor(vec2(v.x*res.x/res.y,v.y)*rows*1.4);float b=step(1.-blk*s*.6,h(g+f*1.3));u+=b*(vec2(h(g+f),h(g+f+7.))-.5)*tear*1.6*s;
u=abs(u);u=1.-abs(1.-u);float k=rgb*s*(1.+band*2.);vec4 c=texture2D(t,u);
if(mode<.5){c.r=texture2D(t,u+vec2(k,0.)).r;c.b=texture2D(t,u-vec2(k,0.)).b;c.a=max(c.a,max(texture2D(t,u+vec2(k,0.)).a,texture2D(t,u-vec2(k,0.)).a));}
else if(mode<1.5){c.b=texture2D(t,u-vec2(0.,k*2.)).b;c.g=texture2D(t,u-vec2(0.,k)).g;}
else if(mode<2.5){float m=dot(c.rgb,vec3(.3,.59,.21));c.rgb=mix(c.rgb,vec3(smoothstep(.2,.8,m))*c.a,s);}
else if(mode>3.5){c.rgb=mix(c.rgb,c.a-c.rgb,band*step(.05,s));}
c.rgb+=(h(v*res+f)-.5)*grain*s*c.a;c.rgb*=1.-scan*s*.5*step(.5,fract(gl_FragCoord.y/4.));c.rgb=mix(c.rgb,tint*c.a,flash*s*step(.8,h(vec2(row,f+2.))));gl_FragColor=c;}`;

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs }, host = root && root.nodeType === 1 ? root : document.body, ac = new AbortController(), q = x => typeof x === "string" ? document.querySelector(x) : x; let gl = null, cv = null, U = {}, tex, raf = 0, start = 0, until = 0, hidden = null, filter = null, dead = false, lastHit = [];
  const src = () => k.renderer ? k.renderer.domElement : q(k.source);
  function boot() {
    cv = document.createElement("canvas"); cv.className = "one-shot-glitch"; cv.setAttribute("aria-hidden", "true"); gl = cv.getContext("webgl", { alpha: true, premultipliedAlpha: true, antialias: false }); if (!gl) { cv = null; return false; } const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(o)); return o; }, p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, "attribute vec2 p;varying vec2 v;void main(){v=p*.5+.5;gl_Position=vec4(p,0.,1.);}")); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(p); gl.useProgram(p); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); const a = gl.getAttribLocation(p, "p"); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0); for (const n of ["res", "s", "f", "shake", "rgb", "wave", "tear", "rows", "blk", "scan", "grain", "flash", "mode", "tint"]) U[n] = gl.getUniformLocation(p, n); tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex); for (const [n, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, n, v); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); return true;
  }
  // the canvas sits exactly over what it repeats, in the same parent, so stacking and scrolling stay right
  function cover(el) { const p = el.offsetParent || document.body, dpr = Math.min(1.5, devicePixelRatio || 1), cs = getComputedStyle(el); Object.assign(cv.style, { left: el.offsetLeft + "px", top: el.offsetTop + "px", width: el.offsetWidth + "px", height: el.offsetHeight + "px", zIndex: cs.zIndex, position: cs.position === "fixed" ? "fixed" : "absolute" }); const w = Math.round(el.offsetWidth * dpr), h = Math.round(el.offsetHeight * dpr); if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; } if (cv.parentNode !== el.parentNode) el.after(cv); if (hidden !== el) { hidden = el; el.style.opacity = 0; } return p; }
  function env(t) { const n = Math.max(1, Math.round(k.interval)), c = t * n, i = Math.floor(c), x = c - i, w = Math.pow(1 - i / n, .6), a = x < .12 ? x / .12 : 1 - Math.pow((x - .12) / .88, 1.6); let e = Math.max(0, a) * w; if (k.heal && t > .75) e *= (1 - t) / .25; return e * k["strength-max"]; }
  const MODES = ["rgb-split", "channel-shift-down-only", "mono-flash", "displacement-only", "invert-bands"];
  function svg() { const el = q(k.element); if (!el) return null; if (!filter) { const d = document.createElement("div"); d.innerHTML = '<svg width="0" height="0" style="position:absolute" aria-hidden="true"><filter id="osg-f" x="-10%" y="-10%" width="120%" height="120%"><feTurbulence type="fractalNoise" baseFrequency="0.001 0.06" numOctaves="1" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="0" xChannelSelector="R" result="d"/><feColorMatrix in="d" values="1 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 1 0" result="r"/><feOffset in="r" dx="0" result="r2"/><feColorMatrix in="d" values="0 0 0 0 0 0 1 0 0 0 0 0 1 0 0 0 0 0 1 0"/><feOffset dx="0" result="gb"/><feBlend in="r2" in2="gb" mode="screen"/></filter></svg>'; filter = d.firstChild; document.body.append(filter); } return el; }
  function frame(now) {
    raf = 0; if (dead) return; const t = (now - start) / Math.max(1, k["burst-time"]); if (t >= 1 || now > until) return stand(); const s = env(Math.max(0, t)), f = Math.floor(now / 1000 * Math.max(1, k["frame-rate"])) % 4096, el = src();
    if (el && gl) { try { if (k.renderer && k.scene && k.camera) k.renderer.render(k.scene, k.camera); cover(el); gl.viewport(0, 0, cv.width, cv.height); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, el); } catch { return stand(); } const u = (n, v) => gl.uniform1f(U[n], v); u("s", s); u("f", f); u("shake", k["shake-amplitude"]); u("rgb", k["rgb-split"]); u("wave", k["wave-height"]); u("tear", k.tear); u("rows", k["band-blocks"]); u("blk", k.blocks); u("scan", k.scanlines); u("grain", k.grain); u("flash", k.flash); u("mode", Math.max(0, MODES.indexOf(k["colour-mode"]))); const c = [1, 3, 5].map(i => parseInt(k.tint.slice(i, i + 2), 16) / 255); gl.uniform3f(U.tint, ...c); gl.uniform2f(U.res, cv.width, cv.height); gl.drawArrays(gl.TRIANGLES, 0, 3); }
    else { const e = svg(); if (e) { const W = e.offsetWidth; filter.querySelector("feTurbulence").setAttribute("seed", f % 97); filter.querySelector("feTurbulence").setAttribute("baseFrequency", `0.0008 ${(k["band-blocks"] / Math.max(80, e.offsetHeight)).toFixed(4)}`); filter.querySelector("feDisplacementMap").setAttribute("scale", (s * k.tear * W * .9).toFixed(1)); const o = filter.querySelectorAll("feOffset"), d = k["colour-mode"] === "rgb-split" ? s * k["rgb-split"] * W : 0; o[0].setAttribute("dx", d.toFixed(1)); o[1].setAttribute("dx", (-d).toFixed(1)); e.style.filter = "url(#osg-f)"; } else return stand(); }
    raf = requestAnimationFrame(frame);
  }
  function stand() { cancelAnimationFrame(raf); raf = 0; until = 0; if (hidden) { hidden.style.opacity = ""; hidden = null; } cv?.remove(); const e = q(k.element); if (e) e.style.filter = ""; host.dispatchEvent(new CustomEvent("glitch:done", { bubbles: true })); }
  function arm() {
    if (dead || reducedMotion || (k["low-power-off"] && window.__lowPower)) return false; const now = performance.now(); if (k["safe-flash"]) { lastHit = lastHit.filter(x => now - x < 1000); if (lastHit.length >= 1 && k.flash > 0 && k.interval > 3) return false; lastHit.push(now); } if (src() && !gl && !boot() && !k.element) return false; start = now; until = now + k["burst-time"]; if (typeof k["audio-punch"] === "function") k["audio-punch"](); if (!raf) raf = requestAnimationFrame(frame); return true;
  }
  if (k["on-load"]) setTimeout(arm, 60); host.addEventListener("pointerdown", e => { if (k["on-click"] && !e.target.closest("a,button,input,select,.kit-knobs")) arm(); }, { signal: ac.signal });
  return { update(n) { Object.assign(k, n); }, arm, stop: stand, armed: () => performance.now() < until, destroy() { stand(); dead = true; ac.abort(); filter?.remove(); gl?.getExtension("WEBGL_lose_context")?.loseContext(); } };
}
