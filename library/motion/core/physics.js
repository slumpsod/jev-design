// Pantheon motion core: a small rigid-body world for films. Spheres and boxes fall, bounce, roll and settle on a
// floor (and inside walls, if you want a tray), with restitution and friction. Ideas from react-three-rapier
// (pmndrs/react-three-rapier, MIT: see NOTICE.md): a fixed time step so the world is the same every time, colliders
// from the shapes, collision events with how hard things met. Our own solver (sequential impulses), small on purpose:
// a film needs a few dozen bodies to look right, not a game's stacks.
//
// A film can't step a world as it plays (frames are asked for in any order), so the world is baked: run once from the
// start at a fixed 1/120 s, every film frame's poses kept, and every impact kept as an event (a sound to put on it).
//   import { World } from "/motion/core/physics.js";
//   const w = new World({ gravity: -9.8, floor: 0, walls: [3, 2] });
//   w.add({ shape: "box", size: [0.5, 0.5, 0.5], pos: [0, 4, 0], spin: [0, 1, 0] });
//   const baked = w.bake(5, 60);      // { frames: [[[x, y, z], [qw, qx, qy, qz]] per body] per frame, events: [{ t, a, b, speed }] }
// Node can run it (no three.js, no page): node --test library/motion/core/*.test.mjs

export const STEP = 1 / 120;

const v3 = {
  add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  mul: (a, s) => [a[0] * s, a[1] * s, a[2] * s],
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  len: a => Math.hypot(a[0], a[1], a[2]),
};

// quaternions [w, x, y, z]
function qmul(a, b) {
  return [a[0] * b[0] - a[1] * b[1] - a[2] * b[2] - a[3] * b[3], a[0] * b[1] + a[1] * b[0] + a[2] * b[3] - a[3] * b[2],
    a[0] * b[2] - a[1] * b[3] + a[2] * b[0] + a[3] * b[1], a[0] * b[3] + a[1] * b[2] - a[2] * b[1] + a[3] * b[0]];
}
function qnorm(q) { const l = Math.hypot(...q) || 1; return q.map(v => v / l); }
// the rotation's matrix, rows
function qmat(q) {
  const [w, x, y, z] = q;
  return [[1 - 2 * (y * y + z * z), 2 * (x * y - w * z), 2 * (x * z + w * y)],
    [2 * (x * y + w * z), 1 - 2 * (x * x + z * z), 2 * (y * z - w * x)],
    [2 * (x * z - w * y), 2 * (y * z + w * x), 1 - 2 * (x * x + y * y)]];
}
const mv = (m, v) => [v3.dot(m[0], v), v3.dot(m[1], v), v3.dot(m[2], v)];
const mtv = (m, v) => [m[0][0] * v[0] + m[1][0] * v[1] + m[2][0] * v[2], m[0][1] * v[0] + m[1][1] * v[1] + m[2][1] * v[2],
  m[0][2] * v[0] + m[1][2] * v[1] + m[2][2] * v[2]];
export function fromEuler([x = 0, y = 0, z = 0]) {          // degrees, applied x then y then z
  const r = d => d * Math.PI / 360;
  return qnorm(qmul(qmul([Math.cos(r(z)), 0, 0, Math.sin(r(z))], [Math.cos(r(y)), 0, Math.sin(r(y)), 0]), [Math.cos(r(x)), Math.sin(r(x)), 0, 0]));
}

class Body {
  constructor(o, id) {
    this.id = id;
    this.shape = o.shape || "sphere";
    this.r = o.radius ?? 0.5;
    this.h = (o.size || [1, 1, 1]).map(s => s / 2);           // a box's half sizes
    const m = o.mass ?? (this.shape === "box" ? 8 * this.h[0] * this.h[1] * this.h[2] : 4.19 * this.r ** 3);
    this.invM = o.fixed ? 0 : 1 / m;
    const [hx, hy, hz] = this.h;
    const I = this.shape === "box" ? [m / 3 * (hy * hy + hz * hz), m / 3 * (hx * hx + hz * hz), m / 3 * (hx * hx + hy * hy)]
      : [0.4 * m * this.r ** 2, 0.4 * m * this.r ** 2, 0.4 * m * this.r ** 2];
    // steady: how much harder it is to turn than its shape says (a letter block that should land face up: 3-5)
    this.invI = o.fixed ? [0, 0, 0] : I.map(v => 1 / (v * (o.steady ?? 1)));
    this.pos = [...(o.pos || [0, 0, 0])];
    this.q = o.rot ? fromEuler(o.rot) : [1, 0, 0, 0];
    this.v = [...(o.vel || [0, 0, 0])];
    this.w = [...(o.spin || [0, 0, 0])];
    this.e = o.bounce ?? 0.3;
    this.mu = o.friction ?? 0.5;
    this.from = o.from ?? 0;                 // s: the body joins the world then (dropped in later), held still before
    this.reach = this.shape === "box" ? Math.hypot(...this.h) : this.r;
  }
  get on() { return this.t >= this.from; }
  invIw(x) {                                 // the world inverse inertia times a vector
    const m = qmat(this.q);
    const l = mtv(m, x);
    return mv(m, [l[0] * this.invI[0], l[1] * this.invI[1], l[2] * this.invI[2]]);
  }
  velAt(r) { return v3.add(this.v, v3.cross(this.w, r)); }
  corners(inset = 1) {
    const m = qmat(this.q), out = [], h = this.h.map(v => v * inset);
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1])
      out.push(v3.add(this.pos, mv(m, [sx * h[0], sy * h[1], sz * h[2]])));
    return out;
  }
  // points to test against another box: the corners pulled in a little (two boxes of one size face to face have
  // their corners exactly on each other's sides, never inside) and the middles of the edges
  probes() {
    const m = qmat(this.q), h = this.h.map(v => v * 0.97), out = this.corners(0.97);
    for (const a of [0, 1, 2]) for (const s1 of [-1, 1]) for (const s2 of [-1, 1]) {
      const l = [0, 0, 0], [b, c] = [0, 1, 2].filter(x => x !== a);
      l[b] = s1 * h[b]; l[c] = s2 * h[c];
      out.push(v3.add(this.pos, mv(m, l)));
    }
    return out;
  }
  toLocal(p) { return mtv(qmat(this.q), v3.sub(p, this.pos)); }
  toWorld(l) { return v3.add(this.pos, mv(qmat(this.q), l)); }
}

const STATIC = { invM: 0, invIw: () => [0, 0, 0], velAt: () => [0, 0, 0], pos: [0, 0, 0], e: 0.3, mu: 0.6, id: -1 };

export class World {
  // gravity (m/s², down is negative), floor (its height, null for none), walls: [half width x, half depth z] of a
  // tray round the origin (null for none), iterations of the solver per step
  constructor({ gravity = -9.8, floor = 0, walls = null, iterations = 10, floorBounce = 0.35, floorFriction = 0.6 } = {}) {
    Object.assign(this, { g: gravity, floor, walls, iterations });
    this.bodies = [];
    this.t = 0;
    this.events = [];
    this.lastHit = new Map();
    this.ground = { ...STATIC, e: floorBounce, mu: floorFriction };
  }
  add(o) { const b = new Body(o, this.bodies.length); b.t = 0; this.bodies.push(b); return b; }

  planes() {
    const out = [];
    if (this.floor != null) out.push({ n: [0, 1, 0], d: this.floor });
    if (this.walls) {
      const [x, z] = this.walls;
      out.push({ n: [1, 0, 0], d: -x }, { n: [-1, 0, 0], d: -x }, { n: [0, 0, 1], d: -z }, { n: [0, 0, -1], d: -z });
    }
    return out;
  }

  contacts() {
    const C = [], live = this.bodies.filter(b => b.on);
    for (const b of live) for (const pl of this.planes()) {
      const pts = b.shape === "box" ? b.corners() : [v3.sub(b.pos, v3.mul(pl.n, b.r))];
      for (const p of pts) {
        const depth = pl.d - v3.dot(pl.n, p);
        if (depth > -0.002) C.push({ a: b, b: this.ground, p, n: pl.n, depth });
      }
    }
    for (let i = 0; i < live.length; i++) for (let j = i + 1; j < live.length; j++) {
      const A = live[i], B = live[j];
      if (v3.len(v3.sub(A.pos, B.pos)) > A.reach + B.reach) continue;
      if (A.shape === "sphere" && B.shape === "sphere") {
        const d = v3.sub(A.pos, B.pos), l = v3.len(d) || 1e-6, depth = A.r + B.r - l;
        if (depth > 0) { const n = v3.mul(d, 1 / l); C.push({ a: A, b: B, p: v3.add(B.pos, v3.mul(n, B.r)), n, depth }); }
      } else if (A.shape !== B.shape) {
        const [S, X] = A.shape === "sphere" ? [A, B] : [B, A];
        const l = X.toLocal(S.pos), c = l.map((v, k) => Math.max(-X.h[k], Math.min(X.h[k], v)));
        const inside = c.every((v, k) => v === l[k]);
        let n, depth, p;
        if (inside) {                                   // the centre is inside the box: out through the nearest face
          let k = 0, best = Infinity;
          for (let a = 0; a < 3; a++) { const g = X.h[a] - Math.abs(l[a]); if (g < best) { best = g; k = a; } }
          const ln = [0, 0, 0]; ln[k] = Math.sign(l[k]) || 1;
          n = mv(qmat(X.q), ln); depth = best + S.r; p = S.pos;
        } else {
          const cw = X.toWorld(c), d = v3.sub(S.pos, cw), dl = v3.len(d);
          depth = S.r - dl; n = v3.mul(d, 1 / (dl || 1e-6)); p = cw;
        }
        if (depth > 0) C.push({ a: S, b: X, p, n, depth });
      } else {                                          // box and box: each one's corners inside the other
        for (const [P, Q] of [[A, B], [B, A]]) {
          for (const corner of P.probes()) {
            const l = Q.toLocal(corner);
            const gaps = l.map((v, k) => Q.h[k] - Math.abs(v));
            if (gaps.some(g => g <= 0)) continue;
            let k = gaps.indexOf(Math.min(...gaps));
            const ln = [0, 0, 0]; ln[k] = Math.sign(l[k]) || 1;
            C.push({ a: P, b: Q, p: corner, n: mv(qmat(Q.q), ln), depth: gaps[k] });
          }
        }
      }
    }
    return C;
  }

  step(dt = STEP) {
    for (const b of this.bodies) {
      b.t = this.t;
      if (!b.on || !b.invM) continue;
      b.v[1] += this.g * dt;
    }
    const C = this.contacts();
    // the solver: impulses at every contact, again and again so they share the load (sequential impulses)
    for (const c of C) {
      c.ra = v3.sub(c.p, c.a.pos); c.rb = v3.sub(c.p, c.b.pos);
      const k = (r, B) => v3.dot(c.n, v3.cross(B.invIw(v3.cross(r, c.n)), r));
      c.kn = c.a.invM + c.b.invM + k(c.ra, c.a) + k(c.rb, c.b);
      const vn = v3.dot(v3.sub(c.a.velAt(c.ra), c.b.velAt(c.rb)), c.n);
      c.vn0 = vn;
      const e = Math.max(c.a.e, c.b.e === undefined ? 0 : c.b.e);
      c.target = vn < -0.8 ? -e * vn : 0;              // bounce only off a real hit; a resting contact just rests
      c.jn = 0;
    }
    for (let it = 0; it < this.iterations; it++) {
      for (const c of C) {
        const A = c.a, B = c.b;
        const vr = v3.sub(A.velAt(c.ra), B.velAt(c.rb)), vn = v3.dot(vr, c.n);
        let j = (c.target - vn) / c.kn;
        const old = c.jn; c.jn = Math.max(0, old + j); j = c.jn - old;
        this.apply(c, c.n, j);
        // friction, up to mu times the normal impulse
        const vr2 = v3.sub(A.velAt(c.ra), B.velAt(c.rb)), vt = v3.sub(vr2, v3.mul(c.n, v3.dot(vr2, c.n))), lt = v3.len(vt);
        if (lt > 1e-6) {
          const t = v3.mul(vt, 1 / lt);
          const kt = A.invM + B.invM + v3.dot(t, v3.cross(A.invIw(v3.cross(c.ra, t)), c.ra)) + v3.dot(t, v3.cross(B.invIw(v3.cross(c.rb, t)), c.rb));
          const mu = Math.sqrt(A.mu * (B.mu ?? 0.5));
          const jt = Math.max(-mu * c.jn, Math.min(mu * c.jn, -lt / kt));
          this.apply(c, t, jt);
        }
      }
    }
    // impacts: a contact that arrived fast, once per pair per 0.12 s
    for (const c of C) {
      if (c.vn0 > -0.6) continue;
      const key = c.a.id + ":" + c.b.id, last = this.lastHit.get(key) ?? -1;
      if (this.t - last > 0.12) { this.events.push({ t: +this.t.toFixed(4), a: c.a.id, b: c.b.id, speed: +(-c.vn0).toFixed(2) }); }
      this.lastHit.set(key, this.t);
    }
    // move, then push overlapping bodies apart (positions only, so pushing out adds no speed)
    for (const b of this.bodies) {
      if (!b.on || !b.invM) continue;
      const slow = v3.len(b.v) < 0.08 && v3.len(b.w) < 0.25;     // nearly still: damp hard so it settles, no jitter
      const lin = slow ? 0.9 : 0.999, ang = slow ? 0.85 : 0.995;
      b.v = v3.mul(b.v, lin); b.w = v3.mul(b.w, ang);
      b.pos = v3.add(b.pos, v3.mul(b.v, dt));
      b.q = qnorm(v3.len(b.w) ? qmul([0, ...v3.mul(b.w, dt / 2)], b.q).map((v, i) => v + b.q[i]) : b.q);
    }
    for (const c of C) {
      const tot = c.a.invM + c.b.invM;
      if (!tot) continue;
      const push = Math.max(0, c.depth - 0.003) * 0.6;
      if (c.a.invM) c.a.pos = v3.add(c.a.pos, v3.mul(c.n, push * c.a.invM / tot));
      if (c.b.invM) c.b.pos = v3.sub(c.b.pos, v3.mul(c.n, push * c.b.invM / tot));
    }
    this.t += dt;
  }

  apply(c, dir, j) {
    const P = v3.mul(dir, j);
    if (c.a.invM) { c.a.v = v3.add(c.a.v, v3.mul(P, c.a.invM)); c.a.w = v3.add(c.a.w, c.a.invIw(v3.cross(c.ra, P))); }
    if (c.b.invM) { c.b.v = v3.sub(c.b.v, v3.mul(P, c.b.invM)); c.b.w = v3.sub(c.b.w, c.b.invIw(v3.cross(c.rb, P))); }
  }

  // run from now for `seconds`, keeping every body's pose at fps; returns { frames, events, fps }
  bake(seconds, fps = 60) {
    const frames = [], per = Math.max(1, Math.round(1 / fps / STEP));
    const total = Math.round(seconds * fps);
    for (let f = 0; f <= total; f++) {
      frames.push(this.bodies.map(b => [[...b.pos], [...b.q]]));
      for (let s = 0; s < per; s++) this.step(STEP);
    }
    return { frames, events: this.events, fps };
  }
}

// Sounds for a world's impacts, so a film can play them (film.sound): the hardest hits get the heavy sound, the rest
// alternate two light ones, getting quieter in a quick run of hits, and never two within `gap` s (a pile of hits is a
// rattle, not a machine gun: video-shotcraft's rule, Apache-2.0). Returns [{ sound, at, gain_db }].
export function impactSounds(events, { light = ["foley-wood-touch", "foley-plastic-touch"], heavy = "impact-heavy-firm",
  at = 0, gap = 0.06, most = 24, min = 1.0 } = {}) {
  const hits = events.filter(e => e.speed >= min).sort((a, b) => a.t - b.t);
  if (!hits.length) return [];
  const top = Math.max(...hits.map(e => e.speed));
  const out = [];
  let last = -1, run = 0, k = 0;
  for (const e of hits) {
    if (e.t - last < gap) continue;
    run = e.t - last < 0.25 ? run + 1 : 0;
    const big = e.speed > top * 0.8 && out.filter(o => o.sound === heavy).length < 2;
    const gain = Math.max(-18, 20 * Math.log10(e.speed / top) - Math.min(run, 6) * 1.5);
    out.push({ sound: big ? heavy : light[k++ % light.length], at: +(at + e.t).toFixed(3), gain_db: +gain.toFixed(1) });
    last = e.t;
    if (out.length >= most) break;
  }
  return out;
}

// A word dropped so it reads: each letter's block falls in its own slot, left to right in reading order, bounces
// lower each time, lands rocking on a corner and settles upright on the baseline. Worked out in closed form, not by
// the solver: the solver let blocks knock each other over and land turned, and the word never read ("T U U M B E").
// n blocks of `size`, `gap` between them; from: when each starts to fall (s); returns { frames, events, fps } like
// World.bake, with an event at every landing.
export function letterDrop(n, { size = 1, gap = 0.3, height = 2.6, from = [], dur = 5, fps = 60, bounce = 0.3,
  tilt = 9, rock = 0.45, gravity = 14, seed = 5 } = {}) {
  const r = (i, j) => { const x = Math.sin(i * 127.1 + j * 311.7 + seed * 74.7) * 43758.5453; return x - Math.floor(x); };
  const tracks = [];
  for (let i = 0; i < n; i++) {
    const x = (i - (n - 1) / 2) * (size + gap), h0 = height * (0.85 + 0.3 * r(i, 1)), t0 = from[i] ?? 0;
    // the flights: fall from h0, then each bounce e times the speed of the one before, until it is under 2 mm
    const hops = [];
    let t = t0 + Math.sqrt(2 * h0 / gravity), v = Math.sqrt(2 * gravity * h0);
    hops.push({ land: t, v });
    while (v * bounce > 0.25) { const up = v * bounce; t += 2 * up / gravity; v = up; hops.push({ land: t, v }); }
    const th0 = (r(i, 2) < 0.5 ? -1 : 1) * tilt * (0.6 + 0.4 * r(i, 3)) * Math.PI / 180;
    tracks.push({ x, h0, t0, hops, th0 });
  }
  const pose = (tr, t) => {
    let y, th;
    if (t <= tr.t0) { y = tr.h0; th = tr.th0; }
    else if (t < tr.hops[0].land) { const s = t - tr.t0; y = tr.h0 - gravity * s * s / 2; th = tr.th0; }
    else {
      y = 0;
      for (let k = 1; k < tr.hops.length; k++) {
        const a = tr.hops[k - 1].land, b = tr.hops[k].land;
        if (t < b) { const s = t - a, up = tr.hops[k].v; y = Math.max(0, up * s - gravity * s * s / 2); break; }
      }
      // rocking on a corner from the first landing: the tilt it fell with, dying away, about 3 rocks a second
      const s = t - tr.hops[0].land;
      th = tr.th0 * Math.exp(-s / (rock / 3)) * Math.cos(s * 2 * Math.PI * 3);
      if (Math.abs(th) < 1e-4) th = 0;
    }
    // turned by th about the bottom corner on the side it leans to, so a rocking block stays on the floor
    const side = th >= 0 ? -1 : 1, hx = side * size / 2, hy = -size / 2, c = Math.cos(th), sn = Math.sin(th);
    const px = tr.x + hx, cx = px - (c * hx - sn * hy), cy = y - (sn * hx + c * hy);
    return [[+cx.toFixed(5), +cy.toFixed(5), 0], [Math.cos(th / 2), 0, 0, Math.sin(th / 2)]];
  };
  const frames = [];
  for (let f = 0; f <= Math.round(dur * fps); f++) frames.push(tracks.map(tr => pose(tr, f / fps)));
  const events = tracks.flatMap((tr, i) => tr.hops.map(h => ({ t: +h.land.toFixed(4), a: i, b: -1, speed: +h.v.toFixed(2) })))
    .sort((a, b) => a.t - b.t);
  return { frames, events, fps, slots: tracks.map(tr => tr.x) };
}
