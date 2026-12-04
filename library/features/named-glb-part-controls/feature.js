// library/features/named-glb-part-controls/feature.js
// One object whose named parts are the page's controls. Parts are found by a name table (regexes), never by index:
// key caps get a pivot at their own centre and press along their own up axis, the screen part gets a canvas we draw
// the current project into (cover-fit, rounded mask, scanlines, a channel-change burst), and a chain part hangs from a
// pivot and swings. Every action has a keyboard route mirrored by a screen-reader layer of real buttons and one live
// sentence. With no glb given it builds its own console out of primitives (ours), named to the same table.
// three.js (MIT) through the scene rig; code ours (studied: odama - none of its model, code or copy).
import { CDN, reducedMotion } from "../../demo-kit/kit.js";

export const defaults = {
  rig: null,                                  // a scene-timeline-scroll-rig api (renderer, scene, camera, cast, onFrame)
  model: "",                                  // a .glb url; empty builds the console below
  "part-map": { prev: "Keycap Prev", next: "Keycap Next", select: "Keycap Select", screen: "LCD surface", marquee: "Diode row", knob: "Dial", lamp: "Lamp button", chain: "Pull chain" },
  projects: [],                               // [{ name, kind, src, video?: true }] shown on the screen
  "body-colour": "#dcdbd8", "base-colour": "#38434f", "plate-colour": "#d9703f", "plate-text": "CONSOLE",
  "key-colours": ["#72c4d9", "#e6b45f", "#da4a3f"], "key-labels": ["←", "ENTER", "→"],
  scale: 1, yaw: -0.36, pitch: 0, "scroll-yaw": 0.5, "scroll-steps": true,
  "press-depth": 0.12, stiffness: 420, damping: 22,
  "chain-swing": 1, "scan-lines": 0.18, "switch-burst": 0.35, "screen-tint": 0.06,
  keyboard: true, "status-prefix": "Showing project", label: "Project console",
  hover: true,
};
const pivotAt = (T, mesh) => { const b = new T.Box3().setFromObject(mesh), c = b.getCenter(new T.Vector3()), p = mesh.parent, g = new T.Group(); p.worldToLocal(c); g.position.copy(c); p.add(g); mesh.position.sub(c); g.add(mesh); g.userData.axis = new T.Vector3(0, 1, 0).applyQuaternion(mesh.quaternion).normalize(); g.userData.rest = g.position.clone(); return g; };
function label(T, text, { w = 256, h = 128, bg = null, ink = "#1b1b1c", font = "600 64px ui-monospace, monospace", rot = 0 } = {}) {
  const c = document.createElement("canvas"); c.width = w; c.height = h; const x = c.getContext("2d"); if (bg) { x.fillStyle = bg; x.fillRect(0, 0, w, h); }
  x.translate(w / 2, h / 2); x.rotate(rot); x.fillStyle = ink; x.font = font; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText(text, 0, 4); const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; return t;
}
async function console3(T, k) {
  const { RoundedBoxGeometry } = await import(CDN.threeAddons("geometries/RoundedBoxGeometry.js")), R = (w, h, d, r = .08) => new RoundedBoxGeometry(w, h, d, 4, r);
  const M = (c, r = .42, m = .25) => new T.MeshStandardMaterial({ color: c, roughness: r, metalness: m }), root = new T.Group(), add = (o, name, p, par = root) => { o.name = name; if (p) o.position.set(...p); par.add(o); return o; };
  const body = M(k["body-colour"], .38, .35), dark = M("#1d1e21", .5, .1);
  add(new T.Mesh(R(3.5, .42, 2.5, .16), M(k["base-colour"], .5, .2)), "UI / Base", [0, .21, .1]);
  const deck = add(new T.Group(), "UI / Deck", [0, .42, .1]); deck.rotation.x = .1;
  add(new T.Mesh(R(3.42, .55, 2.42, .18), body), "UI / Deck shell", [0, .27, 0], deck);
  const face = add(new T.Mesh(R(3.2, 3.0, 1.15, .2), body), "UI / Front fascia", [0, 2.25, -.62]);
  add(new T.Mesh(R(2.36, 1.62, .1, .1), dark), "UI / Bezel", [-.28, .28, .56], face);
  const sw = 2.14, sh = 1.4, r = .14, s = new T.Shape(); s.moveTo(-sw / 2 + r, -sh / 2); s.lineTo(sw / 2 - r, -sh / 2); s.quadraticCurveTo(sw / 2, -sh / 2, sw / 2, -sh / 2 + r); s.lineTo(sw / 2, sh / 2 - r); s.quadraticCurveTo(sw / 2, sh / 2, sw / 2 - r, sh / 2); s.lineTo(-sw / 2 + r, sh / 2); s.quadraticCurveTo(-sw / 2, sh / 2, -sw / 2, sh / 2 - r); s.lineTo(-sw / 2, -sh / 2 + r); s.quadraticCurveTo(-sw / 2, -sh / 2, -sw / 2 + r, -sh / 2);
  const sg = new T.ShapeGeometry(s, 8), uv = sg.attributes.uv, pos = sg.attributes.position; for (let i = 0; i < uv.count; i++) uv.setXY(i, pos.getX(i) / sw + .5, pos.getY(i) / sh + .5);
  add(new T.Mesh(sg, new T.MeshBasicMaterial({ color: "#111" })), "UI / LCD surface", [-.28, .3, .615], face);
  add(new T.Mesh(new T.PlaneGeometry(2.32, .22), new T.MeshBasicMaterial({ color: "#0a0a0a" })), "UI / Diode row", [-.28, -.86, .58], face).rotation.z = -.03;
  const dial = add(new T.Mesh(new T.CylinderGeometry(.19, .21, .14, 40), M("#bdbcb8", .3, .6)), "UI / Dial", [1.2, .95, .6], face); dial.rotation.x = Math.PI / 2;
  add(new T.Mesh(new T.BoxGeometry(.05, .26, .02), dark), "UI / Dial mark", [0, .02, -.04], dial).rotation.x = Math.PI / 2;
  for (let i = 0; i < 6; i++) add(new T.Mesh(R(.46, .06, .06, .025), dark), "UI / Speaker slot " + (i + 1), [1.2, .35 - i * .13, .56], face);
  const lamp = add(new T.Mesh(new T.CylinderGeometry(.25, .27, .12, 40), new T.MeshStandardMaterial({ color: "#2f8fa6", roughness: .25, metalness: .1, emissive: "#3fc4e0", emissiveIntensity: 0 })), "UI / Lamp button", [1.2, -.75, .6], face); lamp.rotation.x = Math.PI / 2;
  for (const [x, y] of [[-1.42, 1.32], [1.42, 1.32], [-1.42, -1.32], [1.42, -1.32]]) add(new T.Mesh(new T.CylinderGeometry(.05, .05, .04, 16), M("#9a9995", .3, .7)), "UI / Screw", [x, y, .58], face).rotation.x = Math.PI / 2;
  const plate = add(new T.Mesh(R(1.25, .38, .28, .08), M(k["plate-colour"], .55, .1)), "UI / Plate", [-.55, 1.72, -.1], face); plate.rotation.z = -.04;
  add(new T.Mesh(new T.PlaneGeometry(1.1, .3), new T.MeshBasicMaterial({ map: label(T, k["plate-text"], { w: 512, h: 140, ink: "#f3d9c8", font: "500 74px ui-monospace, monospace" }), transparent: true })), "UI / Plate text", [0, 0, .145], plate);
  const names = ["Keycap Prev", "Keycap Select", "Keycap Next"], xs = [-1.08, 0, 1.08], ws = [.86, 1.0, .86];
  names.forEach((n, i) => { const cap = add(new T.Mesh(R(ws[i], .3, .64, .1), M(k["key-colours"][i], .45, .05)), "UI / " + n, [xs[i], .72, .55], deck); add(new T.Mesh(new T.PlaneGeometry(ws[i] * .8, .44), new T.MeshBasicMaterial({ map: label(T, k["key-labels"][i], { w: 256, h: 140, ink: "rgba(255,255,255,.95)", font: (i === 1 ? "500 58px" : "700 120px") + " ui-monospace, monospace" }), transparent: true })), "UI / Key legend", [0, .152, 0], cap).rotation.x = -Math.PI / 2; });
  const stick = (draw, p, rz) => { const c = document.createElement("canvas"); c.width = c.height = 128; draw(c.getContext("2d")); const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; const m = add(new T.Mesh(new T.CircleGeometry(.2, 32), new T.MeshBasicMaterial({ map: t, transparent: true })), "UI / Sticker", p, deck); m.rotation.set(-Math.PI / 2, 0, rz); };
  stick((x) => { x.fillStyle = "#f2c443"; x.beginPath(); x.arc(64, 64, 60, 0, 7); x.fill(); x.fillStyle = "#222"; x.fillRect(42, 50, 10, 14); x.fillRect(76, 50, 10, 14); x.lineWidth = 7; x.beginPath(); x.arc(64, 70, 26, .4, 2.7); x.stroke(); }, [1.42, .56, .98], .3);
  stick((x) => { for (let i = 0; i < 5; i++) { x.fillStyle = ["#e35d4d", "#5aa9e6", "#7bc47f", "#f2c443", "#b07be0"][i]; x.beginPath(); x.arc(64 + Math.cos(i * 1.256) * 30, 64 + Math.sin(i * 1.256) * 30, 24, 0, 7); x.fill(); } }, [.5, .56, 1.04], -.4);
  stick((x) => { x.fillStyle = "#f1efe9"; x.beginPath(); x.arc(64, 64, 60, 0, 7); x.fill(); x.fillStyle = "#e0663a"; x.font = "700 40px monospace"; x.textAlign = "center"; x.fillText("HI", 64, 78); }, [-.7, .56, 1.06], .5);
  const chain = add(new T.Group(), "UI / Pull chain", [1.66, 3.55, -.1]), bead = new T.SphereGeometry(.04, 12, 10), steel = M("#cfd2d6", .2, .9);
  let prev = chain; for (let i = 0; i < 16; i++) { const g = add(new T.Group(), "UI / Pull chain link", [0, i ? -.105 : 0, 0], prev); add(new T.Mesh(bead, steel), "UI / Bead", [0, 0, 0], g); prev = g; }
  add(new T.Mesh(new T.TorusGeometry(.11, .022, 10, 28), steel), "UI / Pull chain ring", [0, -.16, 0], prev);
  const sc = document.createElement("canvas"); sc.width = 256; sc.height = 256; const sx = sc.getContext("2d"), gr = sx.createRadialGradient(128, 128, 10, 128, 128, 128); gr.addColorStop(0, "rgba(0,0,0,.42)"); gr.addColorStop(1, "rgba(0,0,0,0)"); sx.fillStyle = gr; sx.fillRect(0, 0, 256, 256);
  const shadow = add(new T.Mesh(new T.PlaneGeometry(8, 5), new T.MeshBasicMaterial({ map: new T.CanvasTexture(sc), transparent: true, depthWrite: false })), "UI / Contact shadow", [0, .005, .2]); shadow.rotation.x = -Math.PI / 2;
  return root;
}

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs, "part-map": { ...defaults["part-map"], ...(knobs["part-map"] || {}) } }, rig = k.rig, host = root?.nodeType === 1 ? root : document.body;
  if (!rig?.ok) return { ok: false, update() {}, destroy() {}, go() {}, on() {}, attach() {} };
  const T = rig.T, ac = new AbortController(), subs = new Set(); let model;
  if (k.model) { const { GLTFLoader } = await import(CDN.threeAddons("loaders/GLTFLoader.js")), { DRACOLoader } = await import(CDN.threeAddons("loaders/DRACOLoader.js")), l = new GLTFLoader(), d = new DRACOLoader(); d.setDecoderPath("https://cdn.jsdelivr.net/npm/three@0.181.0/examples/jsm/libs/draco/"); l.setDRACOLoader(d); model = (await l.loadAsync(k.model)).scene; }
  else model = await console3(T, k);
  const rigG = new T.Group(); rigG.add(model); rig.scene.add(rigG);
  // the name table: one lookup, and an inventory of what matched
  const find = (pat) => { const re = new RegExp(pat, "i"), out = []; model.traverse((o) => { if (re.test(o.userData?.name || o.name)) out.push(o); }); return out; };
  const P = {}, missing = []; for (const [key, pat] of Object.entries(k["part-map"])) { P[key] = find(pat); if (!P[key].length) missing.push(key); }
  model.updateMatrixWorld(true);
  const keys = ["prev", "select", "next"].map((n) => P[n][0] ? { name: n, pivot: pivotAt(T, P[n][0]), v: 0, x: 0, hold: 0 } : null).filter(Boolean);
  // the screen: one canvas drawn every frame it is seen
  const scr = P.screen[0], cv = document.createElement("canvas"); cv.width = 1024; cv.height = 668; const cx = cv.getContext("2d"), tex = new T.CanvasTexture(cv); tex.colorSpace = T.SRGBColorSpace;
  if (scr) { scr.material = new T.MeshBasicMaterial({ map: tex, toneMapped: false }); }
  const media = k.projects.map((p) => { if (p.video) { const v = document.createElement("video"); Object.assign(v, { src: p.src, muted: true, loop: true, playsInline: true, preload: "auto" }); v.setAttribute("muted", ""); return v; } const i = new Image(); i.crossOrigin = "anonymous"; i.src = p.src; return i; });
  let index = 0, burst = 0, t = 0, prog = 0, live = true, bands = null, yawV = 0, yawX = 0;
  const scan = document.createElement("canvas"); scan.width = 4; scan.height = 4; const sx = scan.getContext("2d"); sx.fillStyle = "rgba(0,0,0,1)"; sx.fillRect(0, 0, 4, 2); const scanPat = cx.createPattern(scan, "repeat");
  function drawScreen() {
    const W = cv.width, H = cv.height, m = media[index]; cx.fillStyle = "#0b0c0e"; cx.fillRect(0, 0, W, H);
    const mw = m?.videoWidth || m?.naturalWidth, mh = m?.videoHeight || m?.naturalHeight; if (mw) { const s = Math.max(W / mw, H / mh), dw = mw * s, dh = mh * s, roll = burst > 0 ? (burst / k["switch-burst"]) ** 2 * H * .5 : 0; cx.drawImage(m, (W - dw) / 2, (H - dh) / 2 - roll, dw, dh); if (roll) cx.drawImage(m, (W - dw) / 2, (H - dh) / 2 - roll + dh, dw, dh); }
    if (k["screen-tint"]) { cx.fillStyle = `rgba(40,70,60,${k["screen-tint"]})`; cx.fillRect(0, 0, W, H); }
    if (burst > 0) { const a = burst / k["switch-burst"]; for (let i = 0; i < 260 * a; i++) { cx.fillStyle = `rgba(${Math.random() > .5 ? "255,255,255" : "0,0,0"},${.5 * a})`; cx.fillRect(Math.random() * W, Math.random() * H, 2 + Math.random() * 40, 2); } }
    if (k["scan-lines"]) { cx.globalAlpha = k["scan-lines"]; cx.fillStyle = scanPat; cx.fillRect(0, 0, W, H); cx.globalAlpha = 1; }
    const g = cx.createRadialGradient(W / 2, H / 2, H * .3, W / 2, H / 2, W * .62); g.addColorStop(0, "rgba(0,0,0,0)"); g.addColorStop(1, "rgba(0,0,0,.5)"); cx.fillStyle = g; cx.fillRect(0, 0, W, H); tex.needsUpdate = true;
  }
  // screen reader layer and live sentence
  const sr = document.createElement("div"); sr.className = "ngpc-sr"; sr.style.cssText = "position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap";
  sr.innerHTML = `<p aria-live="polite"></p><button type="button" data-a="prev">Previous project</button><button type="button" data-a="next">Next project</button><button type="button" data-a="select">See the work</button>`; host.append(sr); const say = sr.querySelector("p");
  const status = () => { const p = k.projects[index]; say.textContent = p ? `${k["status-prefix"]}: ${p.name}${p.kind ? ", " + p.kind : ""}. Use the arrow keys to change project and Enter to see the work.` : ""; };
  const tell = (d) => subs.forEach((f) => f(d));
  function show(i, why = "key") { const n = media.length; if (!n) return; const was = index; index = ((i % n) + n) % n; if (index === was) return; media[was]?.pause?.(); if (live && !reducedMotion) media[index]?.play?.().catch(() => {}); burst = k["switch-burst"]; yawV += (why === "prev" ? -1 : 1) * 1.2; status(); tell({ type: "show", index, project: k.projects[index], why }); }
  function press(name) { const key = keys.find((q) => q.name === name); if (key) { key.v -= 3; key.hold = .12; } tell({ type: "press", key: name }); if (name === "prev") show(index - 1, "prev"); else if (name === "next") show(index + 1, "next"); else tell({ type: "select", index, project: k.projects[index] }); }
  sr.addEventListener("click", (e) => { const a = e.target.closest("[data-a]")?.dataset.a; if (a) press(a); }, { signal: ac.signal });
  const seen = () => { const r = rig.box.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight; };
  addEventListener("keydown", (e) => { if (!k.keyboard || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName) || !seen()) return; const a = { ArrowLeft: "prev", ArrowRight: "next", Enter: "select" }[e.key]; if (a && !(a === "select" && document.activeElement?.closest("a,button"))) { e.preventDefault(); press(a); } }, { signal: ac.signal });
  const hits = keys.map((q) => q.pivot);
  rig.canvas.addEventListener("pointerdown", (e) => { const h = rig.cast(hits); if (!h) return; let o = h.object; while (o && !hits.includes(o)) o = o.parent; const q = keys.find((x) => x.pivot === o); if (q) press(q.name); }, { signal: ac.signal });
  rig.canvas.addEventListener("pointermove", () => { rig.canvas.style.cursor = k.hover && rig.cast(hits) ? "pointer" : ""; }, { signal: ac.signal });
  // the chain: one damped pendulum per link, a little lag down the line
  const links = []; if (P.chain[0]) P.chain[0].traverse((o) => { if (/link/i.test(o.name)) links.push({ o, a: 0, v: 0 }); });
  const knob = P.knob[0], lamp = P.lamp[0];
  const off = rig.onFrame((dt) => {
    t += dt; if (!live) return; const s = k.scale; model.scale.setScalar(s);
    yawV += (-yawX * 40 - yawV * 7) * dt; yawX += yawV * dt; rigG.rotation.set(k.pitch, k.yaw + (prog - .5) * k["scroll-yaw"] + yawX * .06, 0);
    for (const q of keys) { q.hold -= dt; const a = ((q.hold > 0 ? -1 : 0) - q.x) * k.stiffness - q.v * k.damping; q.v += a * dt; q.x += q.v * dt; const d = Math.max(-1, Math.min(.2, q.x)) * k["press-depth"]; q.pivot.position.copy(q.pivot.userData.rest).addScaledVector(q.pivot.userData.axis, d); }
    const swing = (yawV * .05 + (rig.pointer.x < 2 ? rig.pointer.x * .02 : 0)) * k["chain-swing"]; links.forEach((l, i) => { const tgt = reducedMotion ? 0 : swing * (1 + i * .08) + Math.sin(t * 1.3 + i * .3) * .012 * k["chain-swing"]; l.v += ((tgt - l.a) * 30 - l.v * 4) * dt; l.a += l.v * dt; l.o.rotation.z = l.a; });
    if (bands) { if (knob) knob.rotation.y = bands[1] * 1.4; if (lamp) lamp.material.emissiveIntensity = bands[3] * 1.6; } else if (lamp) lamp.material.emissiveIntensity = (Math.sin(t * 2) * .5 + .5) * .25;
    if (burst > 0) burst = Math.max(0, burst - dt); if (scr) drawScreen();
  });
  const io = new IntersectionObserver(([e]) => { live = e.isIntersecting; for (const [i, m] of media.entries()) if (m.pause) live && i === index && !reducedMotion ? m.play().catch(() => {}) : m.pause(); }); io.observe(rig.box);
  status(); if (!reducedMotion) media[0]?.play?.().catch(() => {});
  return {
    ok: true, model, group: rigG, parts: P, missing, keys, screen: { canvas: cv, texture: tex }, get index() { return index; },
    go: show, press, on(f) { subs.add(f); return () => subs.delete(f); },
    setProgress(p) { prog = p; if (k["scroll-steps"] && media.length) { const i = Math.min(media.length - 1, Math.floor(p * media.length)); if (i !== index) show(i, i > index ? "next" : "prev"); } },
    setBands(b) { bands = b; },
    attach(part, canvas) { const m = P[part]?.[0]; if (!m) return null; const tx = new T.CanvasTexture(canvas); tx.colorSpace = T.SRGBColorSpace; tx.anisotropy = 4; m.material = new T.MeshBasicMaterial({ map: tx, toneMapped: false }); return tx; },
    project(part) { const m = P[part]?.[0]; if (!m) return null; const b = new T.Box3().setFromObject(m), c = [b.min, b.max].flatMap((a) => [0, 1, 2, 3].map((i) => new T.Vector3(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, a.z))).map((v) => rig.project(v)); const xs = c.map((p) => p.x), ys = c.map((p) => p.y); return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) }; },
    update(n) { Object.assign(k, n); },
    destroy() { off?.(); ac.abort(); io.disconnect(); sr.remove(); rig.scene.remove(rigG); media.forEach((m) => m.pause?.()); },
  };
}
