// library/features/loose-prop-set/feature.js
//
// Two dozen small 3D objects built in code (no model files), most with a finished skin and the same form as plain clay
// or chrome: a toy racer, a balloon dog, a horn with a keypad, a capsule, a disc, a pebble with a dot readout, a boxed
// book, a crate with a screen, a wire globe. They come back as pieces for zero-g-physics-collage, or as plain objects.
// three.js (MIT); code ours. Written for the kind of objects studied in library/sources/sites/twomuch.yaml.
import { CDN } from "../../demo-kit/kit.js";

export const defaults = {
  "materials": null,                    // shared-chrome-env-material
  "ids": [],                            // which props, in order; empty = all
  "accent-a": "#e2ff70", "accent-b": "#e8422a", "accent-c": "#fc53ff", "accent-d": "#8be0c6", "accent-e": "#6f3fa6",
  "ink": "#0a0a0a", "paper": "#fbfbf9", "word": "LOOSE",
  "words": ["20:30  LIFT", "09:20  DRIFT", "11:30  KNOCK", "NO. 0417", "\"SOFT EDGES\"", "BOX 2 OF 9", "KEEP DRY", "THIS SIDE"],
  "drawings": [],                       // image urls for the ribbon and the book cover
  "screen": "",                         // a video url for the crate
  "font": "'Archivo', 'Space Grotesk', Arial, sans-serif",
};

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs }, T = await import(CDN.three), m = k.materials;
  const { RoundedBoxGeometry } = await import(CDN.threeAddons("geometries/RoundedBoxGeometry.js"));
  const BGU = await import(CDN.threeAddons("utils/BufferGeometryUtils.js"));
  const { MarchingCubes } = await import(CDN.threeAddons("objects/MarchingCubes.js"));
  const kills = [], A = k["accent-a"], B = k["accent-b"], C = k["accent-c"], D = k["accent-d"], E = k["accent-e"], PI = Math.PI;
  // ---- small helpers -------------------------------------------------------------------------------------------
  const mat = (c, r = .5, mt = 0, x = {}) => (m?.tint ? m.tint(c, r, mt, x) : new T.MeshPhysicalMaterial({ color: c, roughness: r, metalness: mt, ...x }));
  const ink = () => mat(k.ink, .35), white = () => mat(k.paper, .4), clay = () => m?.clay || mat("#c6c6c4", .8), chrome = () => m?.chrome || mat("#fff", .15, 1);
  const mesh = (g, mt, p = [0, 0, 0], r = [0, 0, 0], s = 1) => { const o = new T.Mesh(g, mt); o.position.set(...p); o.rotation.set(...r); typeof s === "number" ? o.scale.setScalar(s) : o.scale.set(...s); return o; };
  const box = (w, h, d, rad = .03, seg = 3) => new RoundedBoxGeometry(w, h, d, seg, rad), cyl = (a, b, h, n = 48) => new T.CylinderGeometry(a, b, h, n);
  const tor = (R, r) => new T.TorusGeometry(R, r, 20, 64), ball = (r, n = 32) => new T.SphereGeometry(r, n, n * .75 | 0), lathe = (pts) => new T.LatheGeometry(pts.map((p) => new T.Vector2(...p)), 64);
  const tube = (pts, r, n = 60, closed = false) => new T.TubeGeometry(new T.CatmullRomCurve3(pts.map((p) => new T.Vector3(...p)), closed), n, r, 14, closed);
  const extrude = (shape, depth, b = .04) => { const g = new T.ExtrudeGeometry(shape, { depth, bevelEnabled: b > 0, bevelThickness: b, bevelSize: b, bevelSegments: 6, curveSegments: 32 }); g.translate(0, 0, -depth / 2); return g; };
  const poly = (pts) => { const s = new T.Shape(); pts.forEach((p, i) => (i ? s.lineTo(...p) : s.moveTo(...p))); return s; };
  function tex(w, h, draw) { const c = document.createElement("canvas"); c.width = w; c.height = h; const x = c.getContext("2d"); draw(x, w, h); const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; kills.push(() => t.dispose()); t.redraw = () => { draw(x, w, h); t.needsUpdate = true; }; return t; }
  const flat = (map, x = {}) => new T.MeshStandardMaterial({ map, roughness: .55, envMapIntensity: .35, ...x });
  const label = (w, h, size, text, fg, bg, extra) => tex(w, h, (x) => { x.clearRect(0, 0, w, h); if (bg) { x.fillStyle = bg; x.fillRect(0, 0, w, h); } x.fillStyle = fg; x.textAlign = "center"; x.textBaseline = "middle"; x.font = `800 ${size}px ${k.font}`; x.fillText(text, w / 2, h / 2 + size * .05); extra?.(x); });
  const pics = (await Promise.all(k.drawings.map((u) => new Promise((res) => { const i = new Image(); i.crossOrigin = "anonymous"; i.onload = () => res(i); i.onerror = () => res(null); i.src = u; })))).filter(Boolean);
  const fitPic = (x, im, cx, cy, s) => { if (!im) return; const a = im.width / im.height, w = a > 1 ? s : s * a, h = a > 1 ? s / a : s; x.drawImage(im, cx - w / 2, cy - h / 2, w, h); };
  function blobGeo(balls, res = 44) { const mc = new MarchingCubes(res, new T.MeshBasicMaterial(), true, false, 60000); mc.isolation = 30; mc.reset(); for (const [x, y, z, s] of balls) mc.addBall(.5 + x, .5 + y, .5 + z, s, 12); mc.update(); const n = mc.count ?? mc.geometry.drawRange.count, g = new T.BufferGeometry(); g.setAttribute("position", new T.BufferAttribute(mc.positionArray.slice(0, n * 3), 3)); const w = BGU.mergeVertices(g, 1e-4); w.computeVertexNormals(); return w; }
  function rock(seed, jag = .16, sx = [1, 1, 1]) { const q = new T.IcosahedronGeometry(1, 12); q.deleteAttribute("uv"); q.deleteAttribute("normal"); const g = BGU.mergeVertices(q, 1e-3), p = g.attributes.position, v = new T.Vector3(); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const n = Math.sin(v.x * 4 + seed) * Math.cos(v.y * 5 + seed * 2) + .6 * Math.sin(v.z * 9 + v.x * 7 + seed) + .4 * Math.abs(Math.sin(v.y * 15 + v.z * 13 + seed)); v.multiplyScalar(1 + n * jag); p.setXYZ(i, v.x * sx[0], v.y * sx[1], v.z * sx[2]); } g.computeVertexNormals(); return g; }
  const group = (...l) => { const o = new T.Group(); if (l.length) o.add(...l); return o; };

  // ---- the objects: each returns { o, skins } -------------------------------------------------------------------
  const P = {
    blob() { return { o: group(mesh(blobGeo([[-.26, .1, 0, .5], [-.2, -.05, .05, .42], [-.24, -.22, 0, .3], [-.1, -.28, 0, .28], [-.02, -.18, 0, .32], [.02, .02, 0, .5], [.1, .12, .04, .42], [.2, .02, 0, .34], [.28, .14, 0, .36], [.27, -.08, -.02, .3], [.3, .24, 0, .26], [-.34, .2, 0, .24]]), clay())), skins: ["clay", "chrome", "iridescent"] }; },
    racer() {
      const o = group(), body = mat(D, .28, 0, { clearcoat: 1 }), stripe = mat(C, .3), gl = mat("#14181a", .08, .2), s = new T.Shape();
      s.moveTo(-1.25, .02); s.lineTo(-1.22, .3); s.quadraticCurveTo(-.9, .42, -.55, .42); s.quadraticCurveTo(-.3, .7, .02, .7); s.quadraticCurveTo(.35, .68, .55, .4); s.quadraticCurveTo(1.05, .36, 1.3, .12); s.lineTo(1.3, .02);
      o.add(mesh(extrude(s, .62, .07), body), mesh(box(2.4, .16, 1.08, .07), body, [.02, .1, 0]));
      for (const z of [.36, -.36]) {
        o.add(mesh(box(.95, .3, .34, .13), body, [-.72, .24, z]), mesh(box(.8, .28, .34, .13), body, [.74, .2, z]), mesh(box(.5, .02, .12, .01), stripe, [.74, .35, z]), mesh(box(.7, .02, .1, .01), stripe, [-.72, .4, z]), mesh(ball(.09), white(), [1.12, .2, z], [0, 0, 0], [.6, 1, 1]));
        for (const x of [-.74, .76]) o.add(mesh(cyl(.25, .25, .2), ink(), [x, .06, z * 1.32], [PI / 2, 0, 0]), mesh(cyl(.13, .13, .22), chrome(), [x, .06, z * 1.32], [PI / 2, 0, 0]));
        o.add(mesh(box(.06, .34, .05, .02), ink(), [-1.1, .48, z]));
      }
      o.add(mesh(box(.5, .24, .68, .1), gl, [.22, .54, 0], [0, 0, -.34]), mesh(box(.42, .18, .72, .08), gl, [-.16, .56, 0]), mesh(box(.36, .04, 1.15, .02), stripe, [-1.1, .64, 0]), mesh(box(.06, .16, 1.1, .02), stripe, [1.22, .1, 0]));
      o.add(mesh(new T.CircleGeometry(.17, 32), flat(label(128, 128, 80, "7", k.ink, "#fff")), [-.32, .26, .4])); return { o, skins: ["own", "own", "clay"] };
    },
    dog() {
      const o = group(), c = mat(B, .55, 0, { sheen: 1, sheenRoughness: .5 }), st = mat("#d8d4cc", .6), gr = mat("#2f7a3b", .5), s = (x, y, z, a, b, d, r = [0, 0, 0]) => o.add(mesh(ball(1, 40), c, [x, y, z], r, [a, b, d]));
      s(0, .1, 0, .34, .4, .3); s(0, .62, .05, .3, .27, .28); s(-.36, .82, 0, .2, .26, .13, [0, 0, .7]); s(.36, .82, 0, .2, .26, .13, [0, 0, -.7]); s(-.32, .1, .1, .15, .36, .15, [0, 0, -.5]); s(.32, .1, .1, .15, .36, .15, [0, 0, .5]); s(-.2, -.5, .05, .2, .42, .2, [0, 0, -.14]); s(.2, -.5, .05, .2, .42, .2, [0, 0, .14]); s(-.28, -.92, .14, .19, .13, .26); s(.28, -.92, .14, .19, .13, .26); s(0, .54, .3, .12, .09, .08);
      o.add(mesh(tube([[-.3, -.1, .22], [-.1, .02, .34], [.1, -.08, .35], [.3, .02, .24]], .016), st), mesh(tube([[-.24, .42, .12], [0, .36, .3], [.24, .42, .12]], .016), st), mesh(tube([[-.2, -.9, .2], [-.3, -1.3, .1], [-.1, -1.6, 0]], .018), gr), mesh(tube([[.2, -.9, .2], [.14, -1.3, .1], [.3, -1.6, 0]], .018), gr)); return { o, skins: ["own", "own", "clay"] };
    },
    horn() {
      const cone = group(mesh(lathe([[.16, -.55], [.2, -.4], [.5, .05], [.82, .32], [.86, .34], [.82, .37], [.46, .1], [.12, -.4]]), mat(E, .28, .3, { side: T.DoubleSide })), mesh(tor(.84, .035), mat(E, .28, .3), [0, .34, 0], [PI / 2, 0, 0]));
      for (let i = 0; i < 8; i++) { const arm = group(mesh(cyl(.02, .03, .85, 10), chrome(), [.46, .02, 0], [0, 0, -.86])); arm.rotation.y = i / 8 * PI * 2; cone.add(arm); }
      cone.rotation.set(.2, 0, .95); cone.position.x = -.5; const key = group(mesh(box(.86, 1, .24, .07), mat("#f28a1c", .4)));
      for (let i = 0; i < 16; i++) key.add(mesh(box(.17, .19, .16, .035), mat("#2a1440", .4), [-.29 + (i % 4) * .193, .33 - (i / 4 | 0) * .22, .16]));
      const dots = label(256, 298, 1, "", "#fff", "", (x) => { x.font = `700 26px ${k.font}`; x.fillStyle = "#cdb6ea"; for (let i = 0; i < 16; i++) x.fillText("123A456B789C*0#D"[i], 42 + (i % 4) * 57.4, 51 + (i / 4 | 0) * 65.5); });
      key.add(mesh(new T.PlaneGeometry(.86, 1), flat(dots, { transparent: true }), [0, 0, .25])); key.rotation.y = -.35; key.position.set(.42, -.06, .2); return { o: group(cone, key), skins: ["own", "own", "clay"] };
    },
    capsule() {
      const r = .3, o = group(mesh(new T.CapsuleGeometry(r, 1.5, 16, 48), mat(B, .55), [0, 0, 0], [0, 0, PI / 2]), mesh(new T.CapsuleGeometry(r * 1.015, .5, 16, 48), mat("#c9c7c4", .7), [.5, 0, 0], [0, 0, PI / 2]));
      const bend = (w, h) => { const g = new T.PlaneGeometry(w, h, 1, 12), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const a = p.getY(i) / (r * 1.04); p.setY(i, Math.sin(a) * r * 1.04); p.setZ(i, Math.cos(a) * r * 1.04); } g.computeVertexNormals(); return g; };
      o.add(mesh(bend(.95, .26), flat(label(512, 140, 92, k.word, "#f4e9e4", ""), { transparent: true }), [-.45, 0, 0]), mesh(bend(.86, .24), flat(label(512, 140, 88, "PARTS", "#2a2a2a", ""), { transparent: true }), [.5, 0, .004])); o.rotation.z = .3; return { o: group(o), skins: ["own", "own", "clay"] };
    },
    disc() {
      const map = tex(512, 512, (x) => { const g = x.createConicGradient(.4, 256, 256), l = ["#cfcfd6", "#8f8aa8", "#e6dfea", "#7f97c4", "#c8c8cf", "#b184b4", "#eeeeee", "#7d95ba", "#cfc8d4", "#9a8fae", "#cfcfd6"]; l.forEach((c, i) => g.addColorStop(i / (l.length - 1), c)); x.fillStyle = g; x.fillRect(0, 0, 512, 512); x.strokeStyle = "rgba(255,255,255,.7)"; for (const r of [92, 110, 244]) { x.lineWidth = 3; x.beginPath(); x.arc(256, 256, r, 0, 7); x.stroke(); } x.translate(150, 150); x.rotate(-.8); x.fillStyle = "#2f72d8"; x.font = `700 24px ${k.font}`; x.fillText(k.words[0] || "", -90, 0); x.font = `700 18px ${k.font}`; x.fillText(k.words[4] || "", -90, 24); });
      const s = new T.Shape(), h = new T.Path(); s.absarc(0, 0, 1, 0, PI * 2); h.absarc(0, 0, .15, 0, PI * 2, true); s.holes.push(h); const g = new T.ShapeGeometry(s, 64), p = g.attributes.position; for (let i = 0; i < p.count; i++) g.attributes.uv.setXY(i, p.getX(i) / 2 + .5, p.getY(i) / 2 + .5);
      return { o: group(mesh(g, new T.MeshStandardMaterial({ map, roughness: .4, metalness: .1, envMapIntensity: .25, side: T.DoubleSide })), mesh(tor(.15, .02), white()), mesh(new T.RingGeometry(.16, .24, 48), mat("#ffffff", .1, 0, { transparent: true, opacity: .75 }), [0, 0, .006])), skins: ["own"] };
    },
    pebble() {
      const g = new T.SphereGeometry(1, 64, 48), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i); p.setXYZ(i, x * (1 + .1 * y) * .98, y * 1.02 + .07 * x * x, p.getZ(i) * .34); } g.computeVertexNormals();
      const t = tex(512, 512, (x) => { x.save(); x.translate(130, 110); x.transform(1, .12, -.1, 1, 0, 0); x.fillStyle = "#fff"; const c = document.createElement("canvas"); c.width = 110; c.height = 13; const y = c.getContext("2d", { willReadFrequently: true }); k.words.slice(0, 8).forEach((w, r) => { y.clearRect(0, 0, 110, 13); y.fillStyle = "#fff"; y.font = "700 11px monospace"; y.fillText(w, 0, 10); const d = y.getImageData(0, 0, 110, 13).data; for (let j = 0; j < 13; j++) for (let i = 0; i < 110; i++) if (d[(j * 110 + i) * 4 + 3] > 120) { x.beginPath(); x.arc(i * 3.2, r * 40 + j * 3, 1.5, 0, 7); x.fill(); } }); x.restore(); });
      return { o: group(mesh(g, mat("#060606", .12, 0, { clearcoat: 1, iridescence: .5 })), mesh(new T.PlaneGeometry(1.7, 1.7), new T.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, toneMapped: false }), [.05, 0, .37])), skins: ["own"] };
    },
    book() {
      const cover = tex(600, 820, (x, w, h) => { x.fillStyle = k.paper; x.fillRect(0, 0, w, h); x.fillStyle = x.strokeStyle = k.ink; x.textAlign = "center"; x.font = `700 17px ${k.font}`; x.fillText("2031", 60, 44); x.fillText("SHELF SEVEN", w / 2, 44); x.fillText("VOL. 004", w - 70, 44); for (let i = 0, p = w / 2 - 75; p < w / 2 + 75; i++) { const b = 2 + (i * 37 % 7); x.fillRect(p, 96, b, 76); p += b + 2 + (i * 13 % 4); } x.lineWidth = 3; for (let i = 0; i < 13; i++) { const a = PI + i / 12 * PI; x.beginPath(); x.moveTo(w / 2 + Math.cos(a) * 120, 330 + Math.sin(a) * 90); x.lineTo(w / 2 + Math.cos(a) * (190 + i % 2 * 40), 330 + Math.sin(a) * (140 + i % 2 * 30)); x.stroke(); } fitPic(x, pics[0], w / 2, 600, 270); x.font = `800 88px ${k.font}`; x.fillText(k.word, w / 2, 388); x.font = "600 58px Georgia, serif"; x.fillText("A Field Guide", w / 2, 452); x.font = `700 15px ${k.font}`; x.fillText("LIVE FROM THE SORTING ROOM", w / 2, h - 40); });
      const sp = flat(label(160, 820, 1, "", k.ink, "#f1f1ef", (x) => { x.translate(80, 410); x.rotate(-PI / 2); x.font = `800 40px ${k.font}`; x.fillText(k.word + "  A FIELD GUIDE", 0, 0); })), sd = white(), f = flat(cover, { emissive: "#fff", emissiveMap: cover, emissiveIntensity: .25 }); return { o: group(new T.Mesh(new T.BoxGeometry(1.2, 1.64, .34), [sd, sp, sd, sd, f, f])), skins: ["own"] };
    },
    crate() {
      const o = group(mesh(box(1.5, 1.9, .3, .02, 2), clay()), mesh(tube([[.72, .72, 0], [.98, .7, 0], [1, .5, 0], [1, -.5, 0], [.98, -.7, 0], [.72, -.72, 0]], .028, 90), clay()), mesh(box(1.3, .02, .02, .005), ink(), [0, -.5, .15]));
      if (k.screen) { const v = document.createElement("video"); v.muted = v.loop = v.playsInline = true; v.crossOrigin = "anonymous"; v.src = k.screen; v.play().catch(() => {}); const vt = new T.VideoTexture(v); vt.colorSpace = T.SRGBColorSpace; kills.push(() => { v.pause(); vt.dispose(); }); const s = mesh(new T.PlaneGeometry(1.36, .77), new T.MeshBasicMaterial({ map: vt, toneMapped: false }), [0, .3, -.156], [0, Math.PI, 0]); s.userData.keepSkin = true; o.add(s); }
      return { o, skins: ["clay"] };
    },
    globe() {
      const c = chrome(), sq = group(); for (let i = 0; i < 6; i++) sq.add(mesh(tor(1, .032), c, [0, 0, 0], [0, i / 6 * PI, 0])); for (const y of [-.6, -.22, .22, .6]) sq.add(mesh(tor(Math.sqrt(1 - y * y), .028), c, [0, y, 0], [PI / 2, 0, 0])); sq.scale.set(1.2, .95, 1);
      const t = mesh(new T.PlaneGeometry(.95, .24), flat(label(512, 128, 96, k.word, "#777", ""), { transparent: true, side: T.DoubleSide }), [0, 0, 0], [0, 0, 1.4]); t.userData.keepSkin = true; return { o: group(sq, t), skins: ["chrome", "clay", "chrome"] };
    },
    roll() { const o = group(mesh(lathe([[.56, -.3], [1, -.3], [1.04, -.26], [1.04, .26], [1, .3], [.56, .3], [.52, .26], [.52, -.26], [.56, -.3]]), clay())), g = box(.035, .44, .05, .012, 1); for (let i = 0; i < 90; i++) { const a = i / 90 * 6.283; o.add(mesh(g, clay(), [Math.cos(a) * 1.03, 0, Math.sin(a) * 1.03], [0, -a, 0])); } o.rotation.x = .62; return { o: group(o), skins: ["clay", "chrome"] }; },
    ribbon() { const n = 8, map = tex(2048, 256, (x, w, h) => { x.fillStyle = "#cfcfcf"; x.fillRect(0, 0, w, h); x.globalCompositeOperation = "multiply"; for (let i = 0; i < n; i++) fitPic(x, pics[i % Math.max(1, pics.length)], (i + .5) * w / n, h / 2, h * .84); x.globalCompositeOperation = "source-over"; }); const o = group(mesh(new T.CylinderGeometry(1.2, 1.2, .62, n, 1, true), new T.MeshStandardMaterial({ map, side: T.DoubleSide, flatShading: true, roughness: .8, envMapIntensity: .6 }))); o.rotation.set(.28, .3, 0); return { o: group(o), skins: ["own"] }; },
    bubble() {
      const s = new T.Shape(); s.absellipse(0, 0, .98, .28, 0, 5.1, false); s.lineTo(1, -.66); s.absellipse(0, 0, .98, .28, 5.4, 6.283, false); const c = mat(A, .16, 1, { emissive: A, emissiveIntensity: .1 }), e = new T.ExtrudeGeometry(s, { depth: .02, bevelEnabled: true, bevelThickness: .2, bevelSize: .26, bevelSegments: 14, curveSegments: 48 }); e.translate(0, 0, -.01); e.deleteAttribute("uv"); e.deleteAttribute("normal"); const g = BGU.mergeVertices(e, 1e-3); g.computeVertexNormals(); const o = group(mesh(g, c));
      [[[-.82, .14], [-.88, -.16], [-.6, -.2]], [[-.42, -.05], [-.3, .16], [-.08, .06], [-.2, -.2], [-.42, -.05]], [[.04, -.18], [.12, .18], [.4, -.18], [.48, .18]], [[.86, .18], [.58, .12], [.82, 0], [.6, -.16]]].forEach((p) => o.add(mesh(tube(p.map(([a, b]) => [a, b, .2]), .045), c))); return { o, skins: ["own"] };
    },
    foil() { return { o: group(mesh(rock(1.3, .14, [1, .8, .7]), chrome(), [0, .5, 0]), mesh(rock(4.1, .16, [.85, .42, .6]), chrome(), [.1, -.5, .1])), skins: ["chrome", "clay"] }; },
    slab() {
      const map = label(256, 320, 92, "'31", C, "#17191b", (x) => { x.strokeStyle = "#31493f"; x.lineWidth = 3; for (let i = 0; i < 14; i++) { x.beginPath(); x.moveTo(8 + i * 18, 10); x.lineTo(8 + i * 18, 60 + i * 7 % 40); x.stroke(); } x.fillStyle = "#8b8e90"; x.fillRect(150, 220, 70, 70); x.fillStyle = "#2a2d2f"; x.fillRect(156, 226, 58, 58); });
      return { o: group(mesh(rock(2.2, .1, [.62, 1, .5]), new T.MeshStandardMaterial({ color: "#77736c", roughness: 1, envMapIntensity: .5, flatShading: true })), mesh(box(.62, .78, .06, .02), flat(map), [0, .12, .55])), skins: ["own"] };
    },
    shard() {
      const g = new T.IcosahedronGeometry(1, 1), p = g.attributes.position, v = new T.Vector3(); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const n = Math.sin(v.x * 9 + 2) * .18 + Math.cos(v.y * 7) * .14; p.setXYZ(i, v.x * (.5 + n * .5), v.y * 1.25 * (1 + n), v.z * .4); } g.computeVertexNormals();
      const map = tex(256, 512, (x, w, h) => { const c = ["#d8762d", "#7a5cc9", "#3f7f52", "#b04c2c", "#6f9be0", "#c9b2a0"]; x.fillStyle = "#c79a84"; x.fillRect(0, 0, w, h); for (let i = 0; i < 60; i++) { x.fillStyle = c[i % 6]; x.globalAlpha = .55; x.beginPath(); x.ellipse(i * 83 % w, i * 131 % h, 14 + i * 7 % 40, 10 + i * 11 % 60, i, 0, 7); x.fill(); } });
      return { o: group(mesh(g, new T.MeshPhysicalMaterial({ map, metalness: .55, roughness: .24, envMap: m?.chrome?.envMap || null, iridescence: .8, flatShading: true }))), skins: ["own"] };
    },
    duo() {
      const s = new T.Shape(); s.absarc(-.62, 0, .62, PI / 2, PI * 1.5, false); s.absarc(.62, 0, .62, -PI / 2, PI / 2, false); const o = group(mesh(extrude(s, .26, .07), white())), dk = mat("#8d8780", .6);
      for (const x of [-.62, .62]) { o.add(mesh(tor(.5, .03), white(), [x, 0, .2]), mesh(ball(.47, 40), mat("#f4f1ec", .22, 0, { clearcoat: 1 }), [x, 0, .18], [0, 0, 0], [1, 1, .7]), mesh(box(.15, .035, .04, .015), dk, [x, -.09, .5])); for (const e of [-.13, .13]) o.add(mesh(ball(.035), dk, [x + e, .05, .5])); } o.add(mesh(tor(.15, .055), white(), [0, .68, 0]), mesh(tor(.15, .055), white(), [0, -.68, 0])); return { o, skins: ["own"] };
    },
    tile() { const l = mat("#e9e4e6", .25, .1, { iridescence: 1 }), o = group(mesh(box(.82, 1.6, .2, .05), mat("#cfcac9", .3, 0, { transparent: true, opacity: .82, iridescence: .6 }))); for (const [y, h] of [[.42, .5], [-.36, .62]]) for (let i = 0; i < 4; i++) { const s = 1 - i * .22; o.add(mesh(tube([[-.28 * s, -h / 2 * s, 0], [-.28 * s, h / 2 * s, 0], [.28 * s, h / 2 * s, 0], [.28 * s, -h / 2 * s, 0]], .02, 80, true), l, [0, y, .11])); } return { o, skins: ["own"] }; },
    flask() {
      const g = mesh(lathe([[.46, .18], [.47, .75], [.4, .95], [.26, 1.02], [0, 1.03]]), m?.glass || mat("#fff", .1, 0, { transparent: true, opacity: .3 })); g.userData.keepSkin = true;
      return { o: group(mesh(lathe([[0, -.95], [.56, -.95], [.6, -.9], [.6, -.62], [.56, -.6], [.6, -.57], [.6, -.45], [.56, -.43], [.6, -.4], [.6, -.28], [.56, -.26], [.6, -.23], [.6, .15], [.5, .2], [0, .2]]), clay()), g, mesh(tube([[-.26, 1, 0], [-.3, 1.25, 0], [0, 1.34, 0], [.3, 1.25, 0], [.26, 1, 0]], .07), clay()), mesh(cyl(.09, .2, .3), clay(), [0, .4, 0]), mesh(ball(.2), clay(), [0, .62, 0]), mesh(tor(.07, .025), clay(), [0, -.06, .6])), skins: ["clay", "chrome"] };
    },
    tap() { return { o: group(mesh(lathe([[0, -.14], [.82, -.14], [.86, -.1], [.86, .06], [.8, .1], [.3, .22], [.26, .5], [.3, .56], [.3, .74], [0, .76]]), clay()), mesh(cyl(.1, .13, .95), clay(), [.34, .42, .3], [1.1, 0, -.5]), mesh(box(.2, .7, .14, .06), clay(), [.62, .18, .62], [.3, .4, -.25])), skins: ["clay", "chrome", "clay"] }; },
    carton() { const f = flat(label(360, 480, 1, "", "#b4b4b2", "#dededc", (x) => { x.font = `800 60px ${k.font}`; x.fillText("NO. ?", 180, 140); x.fillText("DATE ?", 180, 240); x.fillText("HUE ?", 180, 340); })), s = clay(), L = new T.Mesh(new T.BoxGeometry(1, 1.35, .9), [s, s, s, s, f, f]); L.userData.keepSkin = true; return { o: group(L, mesh(new T.BoxGeometry(1.03, .5, .93), s, [0, .8, 0])), skins: ["clay", "chrome"] }; },
    lockup() { const u = (s) => mesh(tube([[-.28, .28 * s, 0], [-.28, .72 * s, 0], [0, .95 * s, 0], [.28, .72 * s, 0], [.28, .28 * s, 0]], .09), chrome()); return { o: group(mesh(box(.9, .62, .62, .08), chrome()), mesh(box(.72, .5, .66, .06), mat(C, .2, 1)), u(1), u(-1), mesh(cyl(.12, .12, .7), chrome(), [0, 0, 0], [PI / 2, 0, 0])), skins: ["own", "clay", "own"] }; },
    timer() {
      const t = tex(256, 256, (x) => { x.fillStyle = "#050505"; x.fillRect(0, 0, 256, 256); const s = performance.now() / 1000 | 0, p = (n) => String(n).padStart(2, "0"); x.fillStyle = "#fff"; x.font = `700 54px ${k.font}`; x.fillText(p(4 - (s / 60 | 0) % 5), 70, 146); x.font = `600 28px ${k.font}`; x.fillText(p(59 - s % 60), 150, 128); x.fillRect(4, 138, 24, 2); x.fillRect(228, 138, 24, 2); }), id = setInterval(() => t.redraw(), 1000); kills.push(() => clearInterval(id));
      const o = group(mesh(box(1.04, 1.5, .26, .09), mat("#e4dedb", .25, 0, { clearcoat: .6 })), mesh(new T.CircleGeometry(.44, 64), new T.MeshBasicMaterial({ map: t, toneMapped: false }), [0, .2, .135]), mesh(tor(.45, .02), ink(), [0, .2, .13]), mesh(new T.CircleGeometry(.15, 40), ink(), [.28, -.45, .135]), mesh(box(.4, .24, .04, .02), mat("#f3efec", .3), [-.24, -.47, .13])); for (const x of [-.42, .42]) o.add(mesh(new T.CircleGeometry(.035, 20), mat("#ff5a4a", .4), [x, -.24, .136])); return { o, skins: ["own"] };
    },
    letters() { const c = mat("#f3d9e2", .12, 1), o = group(), st = [[[.3, .32, 0], [0, .42, .04], [-.12, .22, 0], [.2, .06, .04], [.22, -.14, 0], [-.1, -.2, 0]], [[-.2, .2, 0], [-.1, -.22, .04], [.06, .08, 0], [.2, -.22, .04], [.34, .22, 0]], [[0, .24, 0], [.24, .12, .05], [.22, -.14, 0], [0, -.24, .05], [-.2, -.1, 0], [-.18, .14, .05], [0, .24, 0]], [[-.12, .34, 0], [-.1, -.2, .04], [.16, -.2, 0], [.2, .04, .04], [-.06, .06, 0]]]; st.forEach((p, i) => { const g = group(mesh(tube(p, .115, 80), c)); for (const e of [p[0], p[p.length - 1]]) g.add(mesh(ball(.115, 20), c, e)); g.position.set((i - 1.5) * .66, i ? Math.sin(i) * .1 : .4, i % 2 * .1); g.rotation.z = (i - 1.5) * -.1; o.add(g); }); return { o, skins: ["own", "clay", "own"] }; },
    plane() {
      const r = mat("#c8242c", .35), o = group(mesh(new T.CapsuleGeometry(.24, 1.1, 12, 32), r, [0, 0, 0], [0, 0, PI / 2]), mesh(box(.5, .06, 2, .03), r, [.1, .1, 0]), mesh(box(.26, .05, .8, .02), r, [-.74, .06, 0]), mesh(extrude(poly([[-.9, .1], [-.6, .1], [-.78, .52], [-.92, .52]]), .04, .015), r), mesh(ball(.2), mat("#bfe3ee", .05, 0, { transparent: true, opacity: .7 }), [.2, .2, 0], [0, 0, 0], [1.2, .8, .8]), mesh(cyl(.05, .07, .16), ink(), [.84, 0, 0], [0, 0, PI / 2]), mesh(box(.02, 1.3, .1, .01), mat("#dddddd", .4, 0, { transparent: true, opacity: .55 }), [.9, 0, 0], [.5, 0, 0]), mesh(box(1, .07, .02, .01), white(), [-.1, .02, .24]));
      for (const z of [-.3, .3]) o.add(mesh(cyl(.12, .12, .08), ink(), [.25, -.36, z], [PI / 2, 0, 0]), mesh(cyl(.02, .02, .3, 8), mat("#999999", .4, .8), [.25, -.22, z * .8])); return { o, skins: ["own", "own", "clay"] };
    },
  };
  const all = Object.keys(P), made = {};
  for (const id of (k.ids.length ? k.ids : all)) { if (!P[id]) continue; const r = P[id](); r.o.name = id; made[id] = { id, object: r.o, skins: m?.skins ? m.skins(r.o, r.skins) : [] }; }
  return { ok: true, all, ids: Object.keys(made), props: made, get: (id) => made[id], piece(id, o = {}) { const p = made[id]; return p && { name: id, object: p.object, skins: p.skins, ...o }; }, update() {}, destroy() { kills.forEach((f) => f()); for (const p of Object.values(made)) p.object.traverse((x) => x.geometry?.dispose()); } };
}
