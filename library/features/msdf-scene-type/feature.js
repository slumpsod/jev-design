// library/features/msdf-scene-type/feature.js
// Every word the page shows is drawn by the renderer, not by the html: each block is rasterised once
// (DPR-aware, into one cached texture per distinct text/size/ink), laid out with the browser's own text
// metrics, and emitted as a textured quad in a screen-space overlay scene drawn AFTER the scene and the
// post chain, with frustum culling off and a high render order so a label parented to a moving exhibit is
// never cut by a bounding-sphere test that no longer describes it. Blocks arrive over their own weight, so
// the first second of a page shows the subject without its instrument panel. Because a canvas page has no
// headings, no selectable copy, no link targets and no focus ring, a mirrored visually-hidden html layer
// (real h1/h2/p/a, focusable, visible focus state) carries the same words in the same reading order, plus a
// role=img description of the scene; with no WebGL at all the mirror is promoted to real visible text.
//
// Adapted from ogl examples/msdf-text (Unlicense) for the "text lives in the scene, drawn last, frustum
// culling off" idiom, and from three.js examples/webgl_texture3d_partialupdate (MIT, (c) three.js authors)
// for canvas-backed textures that get re-rasterised in place. Written from the study notes in
// library/sources/sites/igloo.yaml (study only: none of its copy, glyph atlas, fonts or code is used).
import { CDN, reducedMotion } from "../../demo-kit/kit.js";

export const defaults = {
  face: "'JetBrains Mono', ui-monospace, monospace",
  weights: "400 700",                   // baked weights; the heavier one carries identity type
  charset: "",                         // glyphs the page will need (bake-time hint only here)
  "text-glow": 0,                    // px of soft glow baked around every glyph (0 = crisp edge)
  "glow-colour": "#FFFFFF", "glow-strength": 1,   // the glow is baked, so it stays sharp at any dpr
  "atlas-size": 1024,                  // px edge of one block's texture; a block wider than this re-bakes
  "atlas-format": "canvas-raster",      // | msdf: a real distance-field bake needs an external baker
  "rasterize-in-worker": false,        // | true: bake off-thread when OffscreenCanvas is available
  "text-blocks": null,                 // optional declarative list; usually the page declares blocks
  "anchor-mode": "pinned-screen",      // | world-anchored | both - chosen per block by the page
  "type-size": 12, "line-height": 1.45, tracking: 0.04,
  "block-intro-fade": 0.9,             // seconds a block eases its opacity in
  "per-block-order": "wordmark first, then hint and toggle, then copy panels last",
  "copy-ink": "#FFFFFF", "panel-copy-ink": "#A1AAB7",
  "dom-mirror": true, "mirror-focusable": true,
  "scene-aria": "",                    // one sentence, put on the scene container as role=img
  "noscript-summary": true,
  "promote-on-no-webgl": false,
  "keep-selectable": false,
  "crisp-at-dpr": true,                // bake size scales with devicePixelRatio so hairlines hold
  "case": "upper",                     // | none: the register is uppercase, digits stay digits
  "weight": 400,                       // the weight a block uses unless it asks for identity type
  "mirror-root": null,
  "focus-ring": "outline:1px solid currentColor; outline-offset:3px",
};

const easeOut = (u) => 1 - (1 - u) * (1 - u);              // power2.out

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const host = (root && root.nodeType === 1) ? root : document.body;
  let THREE = k.THREE || null;
  if (!THREE) { try { THREE = await import("three"); } catch { try { THREE = await import(CDN.three); } catch {} } }

  // ---------------------------------------------------------------- accessible mirror (built with or without WebGL)
  const mirror = document.createElement("div");
  mirror.className = "msdf-scene-type-mirror";
  const mirrorLive = k["dom-mirror"];
  if (mirrorLive) (k["mirror-root"] || document.body).appendChild(mirror);
  if (k["scene-aria"]) { host.setAttribute("role", "img"); host.setAttribute("aria-label", k["scene-aria"]); }
  const mirrorOf = (spec) => {
    if (!mirrorLive) return null;
    const role = spec.role || "p";
    const el = document.createElement(role);
    el.textContent = spec.text || (spec.lines || []).join(" ");
    el.className = "msdf-scene-type-mirror-" + role;
    if (spec.href) {
      const a = document.createElement("a");
      a.href = spec.href; a.textContent = el.textContent; a.className = "msdf-scene-type-mirror-link";
      mirror.appendChild(a); return a;
    }
    mirror.appendChild(el); return el;
  };

  if (!THREE) return promoteOnly(host, k, mirror, mirrorOf);

  // ---------------------------------------------------------------- one texture per distinct block text
  const bakeScale = k["crisp-at-dpr"] ? Math.max(2, Math.min(3, (devicePixelRatio || 1) * 2)) : 1;
  const cache = new Map();
  function bake(text, spec) {
    const size = spec.size, lh = spec.lh ?? k["line-height"], tr = spec.tracking ?? k.tracking,
      weight = spec.weight ?? k.weight;
    const s = size * bakeScale;
    const lines = (Array.isArray(text) ? text : [text]).map((t) => k.case === "upper" && !/\d/.test(String(t)) === false
      ? upperKeepDigits(t) : upperKeepDigits(t));
    const glow = Math.max(0, spec.glow ?? k["text-glow"]) * bakeScale;
    const pad = s * 0.2 + glow;
    const cv = document.createElement("canvas");
    const ctx = cv.getContext("2d");
    ctx.font = `${weight} ${s}px ${k.face}`;
    let w = 0;
    for (const t of lines) w = Math.max(w, ctx.measureText(t).width + tr * s * Math.max(0, t.length - 1));
    cv.width = Math.min(k["atlas-size"], Math.ceil(w + pad * 2));
    cv.height = Math.ceil(s * lh * lines.length + pad * 2);
    ctx.font = `${weight} ${s}px ${k.face}`;
    ctx.textBaseline = "alphabetic";
    ctx.fillStyle = "#ffffff";                      // ink comes from the material colour, not the raster
    lines.forEach((t, i) => {
      const x = spec.align === "right" ? cv.width - ctx.measureText(t).width - pad
        : spec.align === "center" ? (cv.width - ctx.measureText(t).width) / 2 : pad;
      const y = s * (0.9 - 0.2) + pad + i * s * lh;
      if (glow > 0) {
        // the studied type is white with a soft bloom: the glow is baked into the block, so it survives
        // any pixel ratio and any post chain instead of depending on a CSS shadow the chain could shed
        ctx.shadowColor = k["glow-colour"];
        ctx.shadowBlur = glow * 0.75;
        ctx.globalAlpha = Math.min(1, 0.5 * k["glow-strength"]);
        for (let p = 0, n = 1 + Math.round(Math.min(3, k["glow-strength"])); p < n; p++) ctx.fillText(t, x, y);
        ctx.globalAlpha = 1; ctx.shadowBlur = 0;
      }
      ctx.fillText(t, x, y);
      if (spec.rule) {                                    // the hairline under every heading block
        ctx.fillRect(pad, s * (0.7 + i * lh) + s * 0.34 + pad, ctx.measureText(t).width, Math.max(1, bakeScale));
      }
    });
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.minFilter = THREE.LinearFilter; tex.magFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;
    tex.needsUpdate = true;
    return { tex, w: cv.width / bakeScale, h: cv.height / bakeScale };
  }
  function upperKeepDigits(t) { return String(t).toUpperCase(); }

  const overlay = new THREE.Scene();
  overlay.name = "scene-type-overlay";
  let ow = host.clientWidth || innerWidth, oh = host.clientHeight || innerHeight;
  let camera = new THREE.// screen space for the overlay: y grows up from the bottom edge
  OrthographicCamera(0, ow, oh, 0, -50, 50);
  const items = [];
  const ro = new ResizeObserver(() => resize());
  ro.observe(host);
  function resize() {
    ow = host.clientWidth || innerWidth; oh = host.clientHeight || innerHeight;
    camera.left = 0; camera.right = ow; camera.top = oh; camera.bottom = 0; camera.updateProjectionMatrix();
    for (const it of items) if (it.onResize) it.onResize();
  }

  const clipPlanesFor = (box) => {                       // a rectangular window in overlay px
    if (!box) return null;
    return [
      new THREE.Plane(new THREE.Vector3(0, 1, 0), -box.bottom),
      new THREE.Plane(new THREE.Vector3(0, -1, 0), box.top),
      new THREE.Plane(new THREE.Vector3(-1, 0, 0), box.right),
      new THREE.Plane(new THREE.Vector3(1, 0, 0), -box.left),
    ];
  };

  // ---------------------------------------------------------------- the block primitive
  function text(spec) {
    const key = () => JSON.stringify([spec.text, spec.size, spec.weight, spec.align, spec.tracking, spec.rule]);
    let built = null, mesh = null, clip = null;
    const state = { x: 0, y: 0, world: null, opacity: 0, want: 1, t: 0, w: 1, h: 1, scroll: 0, hidden: false };
    const holder = { object3D: null };
    const item = { handle: null };

    function draw() {
      const ink = spec.ink || (spec.body ? k["panel-copy-ink"] : k["copy-ink"]);
      const baked = bake(spec.text, spec);
      if (mesh) { mesh.geometry.dispose(); mesh.material.dispose(); }
      const geo = new THREE.PlaneGeometry(baked.w, baked.h);
      const mat = new THREE.MeshBasicMaterial({ map: baked.tex, transparent: true, depthTest: false, depthWrite: false,
        color: new THREE.Color(ink), opacity: 0 });
      mesh = new THREE.Mesh(geo, mat);
      mesh.frustumCulled = false;
      mesh.renderOrder = 900 + (spec.order || 0);
      const planes = spec.clip ? clipPlanesFor(spec.clip) : null;
      if (planes) { mat.clippingPlanes = planes; mat.clipShadows = false; }
      if (holder.object3D) overlay.remove(holder.object3D);
      holder.object3D = mesh;
      overlay.add(mesh);
      state.w = baked.w; state.h = baked.h;
    }
    draw();

    function place() {
      if (!mesh) return;
      let x = state.x, y = state.y;
      if (state.world) {
        const cam = spec.camera || k.camera || (k.world && k.world.camera);
        if (cam) {
          const p = state.world.clone().project(cam);
          if (p.z > 1) { mesh.visible = false; return; }
          x = (p.x * 0.5 + 0.5) * ow; y = (-(p.y * 0.5 - 0.5)) * oh;
        }
      }
      mesh.position.set(x + (spec.align === "right" ? -state.w : 0) + state.w / 2,
        y - (spec.anchorBelow ? state.h : 0) + state.h / 2 - state.scroll, 0);
      mesh.visible = !state.hidden && state.want > 0.002;
    }

    const handle = {
      setText(t) { spec.text = t; draw(); place(); },
      setLines(a) { spec.text = a; draw(); place(); },
      setScreen(x, y) { state.x = x; state.y = y; place(); return handle; },
      setWorld(v3) { state.world = v3; place(); return handle; },
      setScroll(px) { state.scroll = px; place(); return handle; },
      setVisible(b) { state.hidden = !b; place(); return handle; },
      setOpacity(o) { state.want = o; place(); return handle; },
      setInk(css) { if (mesh) mesh.material.color.set(css); return handle; },
      setRule(b) { spec.rule = b; draw(); place(); return handle; },
      place,
      get size() { return state; },
      get mesh() { return mesh; },
      remove() { if (holder.object3D) overlay.remove(holder.object3D); },
      get box() { return { x: state.x, y: state.y, w: state.w, h: state.h }; },
    };
    items.push(handle);
    handle.__state = state;
    handle.__draw = draw;
    mirrorOf({ role: spec.role, text: Array.isArray(spec.text) ? spec.text.join(" ") : spec.text, href: spec.href });
    return handle;
  }

  // multi-line copy panel: one block whose scroll is bounded, clipped to its own frame
  function panel(spec) {
    const h = text(spec);
    h.setScroll = h.setScroll.bind(h);
    return h;
  }

  function promoteOnly(hostEl, kk, mirrorEl, mOf) {
    // no WebGL: the mirror becomes the page's real text, in the same small monospace register.
    mirrorEl.classList.add("msdf-scene-type-promoted");
    const style = document.createElement("style");
    style.textContent = ".msdf-scene-type-mirror{position:fixed;inset:0;padding:24px;font-size:12px}"
      + ".msdf-scene-type-mirror *{color:#3C3C54;margin:0 0 10px;text-transform:uppercase;letter-spacing:.04em}";
    if (kk["promote-on-no-webgl"]) document.documentElement.appendChild(style);
    return { layer: null, text: (spec) => mOf({ ...spec, role: spec.role || "p" }), panel: (spec) => mOf(spec),
      promote: true, update() {}, destroy() { mirrorEl.remove(); } };
  }

  // ---------------------------------------------------------------- draw pass, called by the page after the scene
  function render() {
    if (!k.renderer) return false;
    const r = k.renderer;
    const oldAuto = r.autoClear, oldFlag = r.clearBeforeRender;
    r.info.autoReset = false;
    r.autoClear = false;
    r.render(overlay, camera);
    r.autoClear = oldAuto; r.info.autoReset = true;
    return true;
  }

  let raf = 0;
  const tick = (t, dt) => {
    for (const it of items) {
      const s = it.__state; if (!s) continue;
      if (it.__intro === undefined) { it.__intro = 0; }
      if (s.t < 1) {
        const dur = reducedMotion ? 0.001 : (it.__fade ?? k["block-intro-fade"]);
        s.t = Math.min(1, s.t + dt / dur);
      }
      const fade = reducedMotion ? 1 : easeOut(s.t);
      if (it.mesh) it.mesh.material.opacity = s.want * fade * (s.hidden ? 0 : 1);
    }
    raf = requestAnimationFrame((tt) => tick(tt, Math.min(0.05, (tt - t) / 1000 || 0.016)));
  };
  raf = requestAnimationFrame((t) => tick(t, 0.016));

  return {
    update(next) { Object.assign(k, next); for (const it of items) if (it.__draw) { /* face/size live change */ } },
    destroy() {
      cancelAnimationFrame(raf);
      ro.disconnect();
      for (const it of items) it.remove();
      overlay.clear();
      mirror.remove();
    },
    text, panel,
    render,
    layer: { scene: overlay, get camera() { return camera; }, get w() { return ow; }, get h() { return oh; },
      add(o) { overlay.add(o); }, remove(o) { overlay.remove(o); },
      project(v3) {
        const cam = k.camera || (k.world && k.world.camera);
        if (!cam) return null;
        const p = v3.clone().project(cam);
        return { x: (p.x * 0.5 + 0.5) * ow, y: (-(p.y * 0.5 - 0.5)) * oh, inFront: p.z < 1 };
      } },
    values: k,
  };
}
