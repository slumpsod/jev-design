// library/features/raymarch-wave-band/feature.js
// The one loud colour moment: a full-bleed band whose picture is a silky landscape of waves the camera flies through,
// painted by one fragment shader on a fullscreen quad (raw WebGL, no library). A short raymarch finds a noisy height
// field; the hit is shaded from three colours by height and slope, fine strands come from a stretched sine of the
// surface, and fog pulls the distance back to the page ground so the top of the band melts into the sheet. A CSS
// plate can dissolve one end too. Pauses off screen; reduced motion and no-WebGL get a still gradient.
// Code ours (studied: fr-mondragon4).

export const defaults = {
  "ground-colour": "#f4f4f4", "colour-1": "#7fd7e8", "colour-2": "#0039ff", "colour-3": "#ca6f90",
  "wave-height": 0.22, "wave-frequency": 1.6, elevation: 0.42, tilt: 6, twist: 0.5, "strand-density": 60, "strand-strength": 0.35,
  "fog-strength": 0.65, "fly-speed": 0.35, "march-steps": 48, "dpr-cap": 1.25, "pause-offscreen": true,
  "edge-fade-side": "none", "edge-fade-width": 26, "top-fade": 18, // left | right | both | none ; percent
};
const VS = `attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}`;
const FS = `precision highp float;uniform vec2 R;uniform float T,H,F,E,TL,TW,SD,SS,FG;uniform int N;uniform vec3 G,C1,C2,C3;
float h(vec2 q){float t=T;float a=sin(q.x*F+t*.7+sin(q.y*.6*F+t*.3)*TW)*.6+sin(q.x*F*.53-q.y*F*.8+t*.45)*.4;a+=sin(q.y*F*1.7+q.x*.4+t*.9)*.18;return a*H;}
void main(){vec2 uv=(gl_FragCoord.xy-.5*R)/R.y;float tl=radians(TL);uv=mat2(cos(tl),-sin(tl),sin(tl),cos(tl))*uv;
vec3 ro=vec3(0.,E,-T*.8),rd=normalize(vec3(uv.x,uv.y-.42,-1.2));float d=0.;bool hit=false;vec3 q;
for(int i=0;i<128;i++){if(i>=N)break;q=ro+rd*d;float g=q.y-h(q.xz);if(g<.002){hit=true;break;}d+=max(.01,g*.6);if(d>14.)break;}
vec3 col=G;if(hit){vec2 e=vec2(.01,0.);vec3 n=normalize(vec3(h(q.xz-e.xy)-h(q.xz+e.xy),2.*e.x,h(q.xz-e.yx)-h(q.xz+e.yx)));
float y=clamp(q.y/H*.5+.5,0.,1.);vec3 base=mix(C2,C1,smoothstep(.4,1.,y));
float s=sin((q.x*.25+q.z+h(q.xz)*3.)*SD)*.5+.5;vec3 iri=mix(C1,C3,sin(q.z*1.7+q.x*.9+T)*.5+.5);base=mix(base,iri,s*SS*smoothstep(.1,.7,y));base=mix(base,vec3(1.),pow(s,14.)*SS*.5);base+=pow(max(dot(n,normalize(vec3(.3,.8,.4))),0.),12.)*.35;
float f=1.-exp(-d*d*FG*.02);col=mix(base,G,f);}gl_FragColor=vec4(col,1.);}`;

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs }, cv = document.createElement("canvas"), plate = document.createElement("i"), ac = new AbortController();
  cv.setAttribute("aria-hidden", "true"); cv.style.cssText = "position:absolute;inset:0;width:100%;height:100%;display:block"; plate.setAttribute("aria-hidden", "true");
  if (getComputedStyle(root).position === "static") root.style.position = "relative"; root.prepend(cv); root.append(plate);
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const gl = cv.getContext("webgl", { antialias: false, alpha: false, preserveDrawingBuffer: true });
  const rgb = (hx) => [1, 3, 5].map((i) => parseInt(hx.slice(i, i + 2), 16) / 255);
  function plates() {
    const w = k["edge-fade-width"], s = k["edge-fade-side"], g = k["ground-colour"];
    const L = s === "left" || s === "both" ? `linear-gradient(90deg,${g},transparent ${w}%)` : "", Rr = s === "right" || s === "both" ? `linear-gradient(270deg,${g},transparent ${w}%)` : "", top = k["top-fade"] ? `linear-gradient(${g},transparent ${k["top-fade"]}%)` : "";
    plate.style.cssText = `position:absolute;inset:0;pointer-events:none;background:${[L, Rr, top].filter(Boolean).join(",") || "none"}`;
  }
  plates();
  if (!gl) { cv.style.background = `linear-gradient(170deg,${k["ground-colour"]} 10%,${k["colour-1"]} 40%,${k["colour-3"]} 55%,${k["colour-2"]} 75%)`; return { ok: false, canvas: cv, update(n) { Object.assign(k, n); plates(); }, destroy() { cv.remove(); plate.remove(); } }; }
  const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) console.warn(gl.getShaderInfoLog(o)); return o; };
  const pr = gl.createProgram(); gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pr); gl.useProgram(pr);
  const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(pr, "p"); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const U = (n) => gl.getUniformLocation(pr, n);
  let t = 4, raf = 0, last = performance.now(), visible = true;
  function size() { const d = Math.min(k["dpr-cap"], devicePixelRatio || 1); cv.width = Math.max(1, root.clientWidth * d | 0); cv.height = Math.max(1, root.clientHeight * d | 0); gl.viewport(0, 0, cv.width, cv.height); }
  function draw() {
    gl.uniform2f(U("R"), cv.width, cv.height); gl.uniform1f(U("T"), t); gl.uniform1f(U("H"), k["wave-height"]); gl.uniform1f(U("F"), k["wave-frequency"]); gl.uniform1f(U("E"), k.elevation); gl.uniform1f(U("TL"), k.tilt); gl.uniform1f(U("TW"), k.twist); gl.uniform1f(U("SD"), k["strand-density"]); gl.uniform1f(U("SS"), k["strand-strength"]); gl.uniform1f(U("FG"), k["fog-strength"]); gl.uniform1i(U("N"), k["march-steps"]);
    gl.uniform3fv(U("G"), rgb(k["ground-colour"])); gl.uniform3fv(U("C1"), rgb(k["colour-1"])); gl.uniform3fv(U("C2"), rgb(k["colour-2"])); gl.uniform3fv(U("C3"), rgb(k["colour-3"]));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  function frame(now) { raf = 0; const dt = Math.min(.05, (now - last) / 1000); last = now; if (!reduced) t += dt * k["fly-speed"]; draw(); if (visible && !reduced) raf = requestAnimationFrame(frame); }
  const kick = () => { if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); } };
  size(); draw(); kick();
  new ResizeObserver(() => { size(); draw(); }).observe(root);
  let io; if (k["pause-offscreen"]) { io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) kick(); }); io.observe(root); }
  return { ok: true, canvas: cv, get time() { return t; }, update(n) { Object.assign(k, n); plates(); size(); draw(); kick(); }, destroy() { ac.abort(); io?.disconnect(); cancelAnimationFrame(raf); cv.remove(); plate.remove(); } };
}
