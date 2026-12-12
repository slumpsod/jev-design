// node --test library/motion/core/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { placeGrid, makeWarp, solveSync } from './beat.js';

const grid120 = placeGrid({ bpm: 120, first_downbeat: 0, beats_per_bar: 4, drops: [{ at: 8 }] }, 0.5);
const near = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps, `${a} != ${b}`);

test('grid: beats and bars in film time', () => {
  near(grid120.beat(0), 0.5);
  near(grid120.beat(3), 2.0);
  near(grid120.bar(1), 0.5);
  near(grid120.bar(3, 2), 0.5 + (8 + 2) * 0.5);
  near(grid120.nearest(1.74), 1.5);
  near(grid120.nearest(1.74, 2), 1.75);
  near(grid120.drops[0], 8.5);
});

test('warp: identity, through knots, inverse, normal speed after the last knot', () => {
  const id = makeWarp();
  assert.ok(id.identity);
  near(id.fwd(3.3), 3.3);
  const w = makeWarp([[2, 2.2], [5, 5.0]]);
  near(w.fwd(1), 1.1);
  near(w.fwd(2), 2.2);
  near(w.fwd(3.5), 2.2 + 1.5 * (2.8 / 3));
  near(w.fwd(7), 7);
  for (const a of [0, 0.3, 1.9, 2, 2.01, 4.4, 5, 9]) near(w.inv(w.fwd(a)), a, 1e-9);
});

test('sync: cuts move onto beats within the stretch limits', () => {
  const g = placeGrid({ bpm: 120, first_downbeat: 0 });
  const anchors = [1.93, 4.1, 6.55, 9.02].map(t => ({ t, weight: 1.5 }));
  const { knots, report, warp } = solveSync(anchors, g);
  assert.equal(report.missed.length, 0);
  for (const a of anchors) {
    const t = warp.fwd(a.t);
    near(t, g.nearest(t, 2), 1e-9);
  }
  let prev = [0, 0];
  for (const k of knots) {
    const s = (k[1] - prev[1]) / (k[0] - prev[0]);
    assert.ok(s <= 1.12 + 1e-9 && s >= 0.92 - 1e-9, `stretch ${s}`);
    prev = k;
  }
  assert.ok(knots.every(([a, b]) => Math.abs(b - g.nearest(b)) < 1e-9), 'whole beats were reachable, so no half-beats');
});

test('sync: a pin lands exactly and drags its neighbours with it', () => {
  const g = placeGrid({ bpm: 100, first_downbeat: 0.2, drops: [{ at: 12.2 }] });
  const anchors = [{ t: 3.0, weight: 1.5 }, { t: 11.3, weight: 0.8, pin: g.drops[0] }, { t: 14.0, weight: 1.5 }];
  const { warp, report } = solveSync(anchors, g);
  near(warp.fwd(11.3), 12.2);
  assert.equal(report.unpinned, false);
  assert.ok(report.fastest <= 1.12 + 1e-9);
});

test('sync: a moment too far from any beat is left alone and reported', () => {
  const g = placeGrid({ bpm: 60, first_downbeat: 0 });   // beats a second apart
  // two cuts 0.5 s apart can't both land on whole beats, and half-beats would mean a 0% change only for one of them
  const anchors = [{ t: 4.0, weight: 1.5 }, { t: 4.3, weight: 1.5 }];
  const { report, warp } = solveSync(anchors, g, { halfBeats: false });
  assert.equal(report.missed.length, 1);
  assert.ok(warp.fwd(4.3) > warp.fwd(4.0));
});

test('sync: close moments group, so a flash and its cut move together', () => {
  const g = placeGrid({ bpm: 120, first_downbeat: 0 });
  const { knots, report } = solveSync([{ t: 3.05, weight: 0.8 }, { t: 3.1, weight: 1.5 }], g);
  assert.equal(knots.length, 1);
  assert.equal(report.missed.length, 0);
});

test('sync: time only moves forward', () => {
  const g = placeGrid({ bpm: 128, first_downbeat: 0.1 });
  const anchors = Array.from({ length: 14 }, (_, i) => ({ t: 0.7 + i * 1.37 + (i % 3) * 0.09, weight: i % 2 ? 1.5 : 0.8 }));
  const { warp } = solveSync(anchors, g);
  let last = -1;
  for (let a = 0; a < 25; a += 0.01) { const t = warp.fwd(a); assert.ok(t > last); last = t; }
});

test('sync: a pin out of reach drops the pins, not the sync', () => {
  const g = placeGrid({ bpm: 120, first_downbeat: 0 });
  const { report, warp } = solveSync([{ t: 2.0, weight: 1.5, pin: 6.0 }, { t: 4.1, weight: 1.5 }], g);
  assert.equal(report.unpinned, true);
  near(warp.fwd(4.1), 4.0, 1e-9);
});

test('sync: a pinned member leads its group', () => {
  const g = placeGrid({ bpm: 120, first_downbeat: 0 });
  const { warp } = solveSync([{ t: 3.9, weight: 0.8 }, { t: 4.0, weight: 1.5, pin: 4.0 }], g);
  near(warp.fwd(4.0), 4.0);
});
