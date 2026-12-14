// node --test library/motion/core/*.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { World, impactSounds, fromEuler } from "./physics.js";

const rest = (w, s) => w.bake(s, 60);

test("a ball and a tilted box fall, bounce and come to rest on the floor", () => {
  const w = new World();
  w.add({ shape: "sphere", radius: 0.3, pos: [-1, 3, 0], bounce: 0.5 });
  w.add({ shape: "box", size: [0.6, 0.6, 0.6], pos: [1, 3, 0], rot: [20, 30, 10], spin: [1, 2, 0] });
  const { frames, events } = rest(w, 6);
  const [ball, box] = frames[frames.length - 1];
  assert.ok(Math.abs(ball[0][1] - 0.3) < 0.02, `ball rests at its radius (${ball[0][1]})`);
  assert.ok(Math.abs(box[0][1] - 0.3) < 0.03, `box rests on a face (${box[0][1]})`);
  const prev = frames[frames.length - 30];
  assert.ok(Math.hypot(...box[0].map((v, i) => v - prev[1][0][i])) < 0.005, "the box is still");
  assert.ok(events.length >= 2 && events.every(e => e.speed > 0), "impacts recorded");
  assert.ok(frames.flat(3).every(Number.isFinite));
});

test("the same world bakes the same every time", () => {
  const make = () => { const w = new World({ walls: [1.5, 1] }); for (let i = 0; i < 12; i++) w.add({ shape: i % 2 ? "box" : "sphere", radius: 0.25, size: [0.4, 0.4, 0.4], pos: [Math.sin(i) * 0.8, 1 + i * 0.5, Math.cos(i) * 0.5], rot: [i * 10, i * 20, 0] }); return w; };
  const a = rest(make(), 3), b = rest(make(), 3);
  assert.deepEqual(a.frames[a.frames.length - 1], b.frames[b.frames.length - 1]);
  assert.deepEqual(a.events, b.events);
});

test("walls keep bodies in the tray and a short stack stands", () => {
  const w = new World({ walls: [1, 1] });
  for (let i = 0; i < 20; i++) w.add({ shape: "sphere", radius: 0.2, pos: [(i % 5 - 2) * 0.3, 1 + i * 0.3, 0], vel: [3 * Math.sin(i), 0, 3 * Math.cos(i)] });
  const { frames } = rest(w, 5);
  for (const [p] of frames[frames.length - 1]) assert.ok(Math.abs(p[0]) < 1.01 && Math.abs(p[2]) < 1.01 && p[1] > 0.15, `in the tray: ${p}`);
  const s = new World();
  for (let i = 0; i < 3; i++) s.add({ shape: "box", size: [1, 0.5, 1], pos: [0, 0.25 + i * 0.52, 0] });
  const st = rest(s, 3);
  const top = st.frames[st.frames.length - 1][2][0];
  assert.ok(Math.abs(top[1] - 1.25) < 0.08 && Math.abs(top[0]) < 0.1, `the top box is still on the stack: ${top}`);
});

test("bodies dropped later wait, and impact sounds are spaced and capped", () => {
  const w = new World();
  w.add({ shape: "sphere", radius: 0.3, pos: [0, 2, 0], from: 1 });
  const { frames } = rest(w, 2);
  assert.equal(frames[50][0][0][1], 2);                   // still held at 0.83 s
  const ev = Array.from({ length: 40 }, (_, i) => ({ t: i * 0.02, speed: 3 - i * 0.05, a: i, b: -1 }));
  const s = impactSounds(ev, { most: 10 });
  assert.ok(s.length <= 10);
  for (let i = 1; i < s.length; i++) assert.ok(s[i].at - s[i - 1].at >= 0.06 - 1e-9);
  assert.ok(s.some(x => x.sound === "impact-heavy-firm"));
});

test("fromEuler turns 90 degrees about y", () => {
  const q = fromEuler([0, 90, 0]);
  assert.ok(Math.abs(q[0] - Math.SQRT1_2) < 1e-9 && Math.abs(q[2] - Math.SQRT1_2) < 1e-9);
});
