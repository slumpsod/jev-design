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
};

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const _g = await import(CDN.gsap); const gsap = _g.gsap || _g.default;
  const { ScrollTrigger } = await import(CDN.gsapPlugin("ScrollTrigger"));
  const block = (root && root.nodeType === 1) ? root : document.body;
  const NS = "http://www.w3.org/2000/svg", U = k["design-units"];

  // a deterministic closed route with rounded corners: a technical drawing, not a picture
  const route = (() => {
    if (k["artboard-source"]) return k["artboard-source"];
    let s = 1234567;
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
  if (k["scene-text"]) {
    const label = document.createElementNS(NS, "text");
    label.setAttribute("x", U * 0.06); label.setAttribute("y", U * 0.94);
    label.setAttribute("class", "label"); label.textContent = k["scene-text"];
    svg.appendChild(label);
  }
  block.appendChild(svg);

  const len = hair.getTotalLength();
  hair.style.strokeDasharray = `${len}`;
  const head = { p: 0 };
  const draw = (p) => {
    const t = Math.max(0, Math.min(1, p));
    hair.style.strokeDashoffset = `${(len * (1 - t)).toFixed(2)}`;
    const pt = hair.getPointAtLength(len * t);
    marker.setAttribute("cx", pt.x); marker.setAttribute("cy", pt.y);
    svg.style.setProperty("--playhead", t.toFixed(3));
    if (k["live-colour-input"]) svg.style.setProperty("--route-colour", k["live-colour-input"]);
    svg.style.setProperty("--route-weight", String(k["live-weight-input"]));
  };
  draw(k["instant-play"] || reducedMotion ? 1 : 0);
  if (!reducedMotion && (k["instant-play"] || k["playhead-mode"] === "forward-once")) {
    gsap.to(head, { p: 1, duration: 1.1, ease: "power2.inOut", onUpdate: () => draw(head.p) });
  } else if (reducedMotion) {
    draw(1);
  } else {
    const mode = k["playhead-mode"] === "ping-pong";
    const st = ScrollTrigger.create({
      trigger: block, start: k["scrub-start"], end: k["scrub-end"],
      scrub: mode ? false : 1,
      onUpdate: (self) => {
        if (mode) head.p += self.getVelocity() * 0.004 * (self.direction > 0 ? 1 : -1);
        else head.p = self.progress;
        draw(head.p);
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
    update(next) {
      Object.assign(k, next);
      svg.style.setProperty("--route-weight", String(k["live-weight-input"]));
      if (k["live-colour-input"]) svg.style.setProperty("--route-colour", k["live-colour-input"]);
      draw(head.p);
    },
    destroy() { head.st?.kill?.(); svg.remove(); },
  };
}
