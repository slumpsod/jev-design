// library/features/scroll-scrubbed-vector-artboard/feature.js
// The library's stand-in for a scroll-scrubbed vector artboard (rive.wasm / lottie-web are not shipped here): the
// diagram is generated as one SVG path with its own playhead, and the scrollbar drives that playhead - the same
// wiring the studied page does with its vector engine's state machines (idea read in the entry; code is ours).
import { CDN, reducedMotion } from "../../demo-kit/kit.js";

export const defaults = {
  engine: "svg-frame-sprite",         // | rive-wasm | lottie-web (both stand in for this same playhead here)
  "artboard-source": null,            // an authored path string; null = generate one
  "state-machine": "route_scroll",
  "scrub-start": "top center",        // ScrollTrigger anchors on the host block
  "scrub-end": "bottom 80%",
  "playhead-mode": "scrubbed",        // | forward-once | ping-pong
  "instant-play": false,
  "hover-enabled": false,
  "live-colour-input": null,          // a colour the page can rewrite per section
  "live-weight-input": 1,
  "scene-text": null,                 // one short label drawn inside the artboard
  "msdf-text": false,
  "design-units": 760,                // the artboard's square coordinate space
  "alt-text": "a hairline route diagram",
  "layer-order": "behind-copy",       // | over-copy | alone-in-block
  "pause-when-hidden": true,
  "turn-marks": 6,                    // numbered ticks along the route that light as the playhead passes them
  "start-line": true,                 // a short chequered start/finish bar across the route at its start
  "route-seed": 1234567,              // the generated route's shape (ignored when artboard-source is given)
  "trigger-selector": null,           // the element whose scroll drives the playhead (a tall section around a
                                      //   sticky frame); null = the host block itself
};

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const _g = await import(CDN.gsap); const gsap = _g.gsap || _g.default;
  const _st = await import(CDN.gsapPlugin("ScrollTrigger"));
  const ScrollTrigger = _st.ScrollTrigger || _st.default;
  gsap.registerPlugin(ScrollTrigger);               // a page that never registered it used to throw inside GSAP
  const block = (root && root.nodeType === 1) ? root : document.body;
  const NS = "http://www.w3.org/2000/svg", U = k["design-units"];

  // a deterministic closed route with rounded corners: a technical drawing, not a picture
  const route = (() => {
    if (k["artboard-source"]) return k["artboard-source"];
    let s = Math.abs(Math.round(k["route-seed"])) % 233280 || 1;
    const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
    const n = 16, cx = U * 0.5, cy = U * 0.52, pts = [];
    for (let i = 0; i < n; i++) {
      const a = i / n * Math.PI * 2 + (rnd() - 0.5) * 0.12;
      const r = U * (0.20 + 0.13 * Math.sin(a * 2.2) + 0.05 * rnd());
      pts.push([cx + Math.cos(a) * r * 1.25, cy + Math.sin(a) * r]);
    }
    let d = "";
    for (let i = 0; i < n; i++) {
      const p = pts[i], q = pts[(i + 1) % n], m = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
      d += (i ? "" : `M${m[0].toFixed(1)} ${m[1].toFixed(1)} `) +
        `Q${q[0].toFixed(1)} ${q[1].toFixed(1)} ${((q[0] + pts[(i + 2) % n][0]) / 2).toFixed(1)} ${((q[1] + pts[(i + 2) % n][1]) / 2).toFixed(1)} `;
    }
    return d + "Z";
  })();

  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("viewBox", `0 0 ${U} ${U}`);
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", k["alt-text"]);
  svg.setAttribute("preserveAspectRatio", "xMidYMid meet");
  svg.setAttribute("class", "scroll-scrubbed-vector-artboard" + (k["layer-order"] === "over-copy" ? " is-over" : ""));
  const hair = document.createElementNS(NS, "path");
  hair.setAttribute("d", route);
  hair.setAttribute("class", "route");
  svg.appendChild(hair);
  const ghost = hair.cloneNode(); ghost.setAttribute("class", "route-ghost"); svg.insertBefore(ghost, hair);
  const marker = document.createElementNS(NS, "circle");
  marker.setAttribute("r", U * 0.006); marker.setAttribute("class", "marker"); svg.appendChild(marker);
  // numbered turn marks and the start bar: a technical drawing's furniture, placed along the route itself
  const marks = [];
  const furniture = () => {
    marks.splice(0).forEach(m => m.g.remove());
    const L = hair.getTotalLength(), n = Math.max(0, Math.round(k["turn-marks"] || 0));
    for (let i = 1; i <= n; i++) {
      const at = i / (n + 1), p = hair.getPointAtLength(L * at), q = hair.getPointAtLength(Math.min(L, L * at + 2));
      const nx = -(q.y - p.y), ny = q.x - p.x, nl = Math.hypot(nx, ny) || 1;
      const ox = nx / nl, oy = ny / nl, g = document.createElementNS(NS, "g");
      g.setAttribute("class", "turn");
      const tick = document.createElementNS(NS, "line");
      tick.setAttribute("x1", p.x - ox * U * 0.012); tick.setAttribute("y1", p.y - oy * U * 0.012);
      tick.setAttribute("x2", p.x + ox * U * 0.03); tick.setAttribute("y2", p.y + oy * U * 0.03);
      const num = document.createElementNS(NS, "text");
      num.setAttribute("x", p.x + ox * U * 0.055); num.setAttribute("y", p.y + oy * U * 0.055);
      num.setAttribute("text-anchor", "middle"); num.setAttribute("dominant-baseline", "central");
      num.textContent = String(i).padStart(2, "0");
      g.append(tick, num); svg.insertBefore(g, marker); marks.push({ g, at });
    }
    if (k["start-line"]) {
      const p = hair.getPointAtLength(0), q = hair.getPointAtLength(2);
      const a = Math.atan2(q.y - p.y, q.x - p.x) * 180 / Math.PI + 90;
      const g = document.createElementNS(NS, "g"); g.setAttribute("class", "start");
      g.setAttribute("transform", `translate(${p.x} ${p.y}) rotate(${a})`);
      const c = U * 0.007;
      for (let r = 0; r < 2; r++) for (let j = -3; j < 3; j++) {
        const sq = document.createElementNS(NS, "rect");
        sq.setAttribute("x", j * c); sq.setAttribute("y", (r - 1) * c); sq.setAttribute("width", c); sq.setAttribute("height", c);
        if ((r + j) % 2 === 0) sq.setAttribute("class", "on");
        g.appendChild(sq);
      }
      svg.insertBefore(g, marker); marks.push({ g, at: 0 });
    }
  };
  if (k["scene-text"]) {
    const label = document.createElementNS(NS, "text");
    label.setAttribute("x", U * 0.06); label.setAttribute("y", U * 0.94);
    label.setAttribute("class", "label"); label.textContent = k["scene-text"];
    svg.appendChild(label);
  }
  block.appendChild(svg);
  furniture();

  const len = hair.getTotalLength();
  hair.style.strokeDasharray = `${len}`;
  const head = { p: 0 };
  const draw = (p) => {
    const t = Math.max(0, Math.min(1, p));
    hair.style.strokeDashoffset = `${(len * (1 - t)).toFixed(2)}`;
    const pt = hair.getPointAtLength(len * t);
    marker.setAttribute("cx", pt.x); marker.setAttribute("cy", pt.y);
    svg.style.setProperty("--playhead", t.toFixed(3));
    for (const m of marks) m.g.classList.toggle("is-passed", t >= m.at - 0.001);
    if (k["live-colour-input"]) svg.style.setProperty("--route-colour", k["live-colour-input"]);
    svg.style.setProperty("--route-weight", String(k["live-weight-input"]));
  };
  draw(k["instant-play"] || reducedMotion ? 1 : 0);
  if (!reducedMotion && (k["instant-play"] || k["playhead-mode"] === "forward-once")) {
    gsap.to(head, { p: 1, duration: 1.1, ease: "power2.inOut", onUpdate: () => draw(head.p) });
  } else if (reducedMotion) {
    draw(1);
  } else {
    // scrubbed: the playhead is the scroll progress; ping-pong: it runs out to the far end and back over the range
    const pong = k["playhead-mode"] === "ping-pong";
    const trigger = (k["trigger-selector"] && document.querySelector(k["trigger-selector"])) || block;
    const st = ScrollTrigger.create({
      trigger, start: k["scrub-start"], end: k["scrub-end"],
      onUpdate: (self) => {
        const target = pong ? 1 - Math.abs(2 * self.progress - 1) : self.progress;
        gsap.to(head, { p: target, duration: 0.6, ease: "power3.out", overwrite: true, onUpdate: () => draw(head.p) });
      },
    });
    head.st = st;
  }
  if (k["hover-enabled"]) {
    svg.addEventListener("pointerenter", () => gsap.to(head, { p: 1, duration: 0.8, ease: "power2.out", onUpdate: () => draw(head.p) }));
    svg.addEventListener("pointerleave", () => gsap.to(head, { p: 0, duration: 0.9, ease: "power2.inOut", onUpdate: () => draw(head.p) }));
  }
  return {
    svg,
    get progress() { return head.p; },
    marks: () => marks.filter(m => m.at > 0).map(m => m.at),
    update(next) {
      Object.assign(k, next);
      if ("turn-marks" in next || "start-line" in next) furniture();
      svg.style.setProperty("--route-weight", String(k["live-weight-input"]));
      if (k["live-colour-input"]) svg.style.setProperty("--route-colour", k["live-colour-input"]);
      draw(head.p);
    },
    destroy() { head.st?.kill?.(); svg.remove(); },
  };
}
