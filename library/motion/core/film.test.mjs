// Film.music and the beat sync, without a browser: a few stand-ins for the page. node --test library/motion/core/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

class Element {
  constructor(tag) { this.tag = tag; this.style = { setProperty() {} }; this.children = []; this.dataset = {}; }
  appendChild(c) { this.children.push(c); return c; }
  querySelectorAll() { return []; }
  addEventListener() {}
}
const fonts = []; fonts.ready = Promise.resolve();
let grids = {};
Object.assign(globalThis, {
  Element,
  document: { createElement: t => new Element(t), head: new Element('head'), body: new Element('body'), fonts,
    querySelectorAll: () => [] },
  location: { search: '?render', href: 'http://127.0.0.1/motion/films/x/film.html' },
  getComputedStyle: () => ({ fontSize: '16px' }),
  requestAnimationFrame: cb => setTimeout(cb, 0),
  fetch: async url => {
    // the library's grids come from import.meta.url (a file: URL under node): match them by their music/ path
    const tail = u => String(u).replace(/^.*?\/music\//, 'music/');
    const g = grids[String(url)] ?? Object.entries(grids).find(([k]) => k.includes('/music/') && tail(k) === tail(url))?.[1];
    return { ok: !!g, json: async () => g };
  },
  window: globalThis,
});
const { Film } = await import('./motion.js');

const GRID = { bpm: 120, first_downbeat: 0, beats_per_bar: 4, duration: 40, drops: [{ at: 16, bar: 9 }],
  sections: [{ label: 'intro', start: 0, end: 8 }, { label: 'lift', start: 8, end: 16 }] };
grids['http://127.0.0.1/music/test-120/grid.json'] = GRID;
grids['http://127.0.0.1/motion/films/x/song.grid.json'] = { ...GRID, bpm: 100, drops: [] };
// motion.js finds library tracks from its own address: a file: url here
const lib = (await import('node:url')).pathToFileURL(new URL('../../music/test-120/grid.json', import.meta.url).pathname).href;
grids[lib] = GRID;

const onGrid = (t, g, eps = 1e-3) => Math.abs(((t - g.b0) / (g.spb / 2)) - Math.round((t - g.b0) / (g.spb / 2))) * g.spb / 2 < eps;

function film() {
  const f = new Film({ fps: 30 });
  const a = new Element('div'), b = new Element('div');
  f.tl.to(a, { x: [0, 100] }, { at: 0.2, dur: 1.5 });
  f.tl.set(a, { opacity: 0 }, { at: 2.1 });          // a cut, off the beat
  f.tl.set(b, { opacity: 1 }, { at: 6.35 });         // another
  f.sound('whoosh-soft', 4.05);                       // a hit, off the beat
  f.sound('room-tone', 3.3, { free: true });          // left alone
  f.tl.to(b, { x: [0, 10] }, { at: 7, dur: 10 });
  return f;
}

test('music by id, its drop on a film time: the track starts partway, the drop lands', async () => {
  const f = film();
  const g = await f.music('test-120', { drop: 12 });
  assert.equal(f.track.at, 0);
  assert.equal(f.track.from, 4);                      // the drop is 16 s in: start 4 s in
  assert.equal(g.drops[0], 12);
  assert.equal(f.bar(1), -4 + 0);                     // bar 1 played before the film started
  assert.equal(f.beat(24), 8);
  await f.ready();
  const m = window.__motion;
  assert.equal(m.music.file, '/music/test-120/track.ogg');
  assert.equal(m.music.drop, 12);
  assert.ok(m.music.fade_in > 0, 'a track started partway fades in');
  for (const c of m.cuts) assert.ok(onGrid(c, g), `cut at ${c} is off the beat`);
  const hit = m.sounds.find(s => s.sound === 'whoosh-soft'), free = m.sounds.find(s => s.sound === 'room-tone');
  assert.ok(onGrid(hit.at, g), `hit at ${hit.at}`);
  assert.equal(free.at, +f.warp.fwd(3.3).toFixed(4), 'a free sound is no anchor, but still moves with the film');
  assert.ok(f.syncReport.moved.every(k => k.from !== 3.3));
  assert.ok(Math.abs(f.warp.fwd(12) - 12) < 1e-9, 'the drop stays put');
  assert.ok(m.music.sync.fastest <= 1.12 + 1e-9 && m.music.sync.slowest >= 0.92 - 1e-9);
  assert.equal(m.duration, +f.warp.fwd(17 + 1.5).toFixed(4));
  // seeking in film time shows author time
  let seen = null; f.tl.fn((p, t) => { seen = t; }, { at: 0, dur: Infinity, grow: false });
  f.seek(m.cuts[0]);
  assert.ok(Math.abs(seen - 2.1) < 1e-9);
});

test('sync off: nothing moves', async () => {
  const f = film();
  await f.music('test-120', { at: 0.5, sync: false });
  await f.ready();
  const m = window.__motion;
  assert.deepEqual(m.cuts, [2.1, 6.35]);
  assert.equal(m.music.first_downbeat, 0.5);
  assert.deepEqual(m.music.warp, []);
});

test('a track beside the film, and no music at all', async () => {
  const f = film();
  await f.music('song.mp3');
  await f.ready();
  assert.equal(window.__motion.music.file, '/film/song.mp3');
  assert.equal(window.__motion.music.bpm, 100);
  const plain = film();
  await plain.ready();
  assert.equal(window.__motion.music, null);
  assert.deepEqual(window.__motion.cuts, [2.1, 6.35]);
  assert.throws(() => plain.beat(1), /music first/);
});

test('a section on a film time; a section that is not there', async () => {
  const f = film();
  await f.music('test-120', { section: 'lift', on: 3 });
  assert.equal(f.track.from, 5);
  assert.equal(f.track.pin, 3);
  await f.ready();
  assert.ok(Math.abs(f.warp.fwd(3) - 3) < 1e-9);
  await assert.rejects(film().music('test-120', { section: 'chorus', on: 3 }), /no "chorus" section/);
  await assert.rejects(film().music('song.mp3', { drop: 3 }), /no drop/);
});

test('hitNear: the drum asked for, else another drum, else the beat, and the check is told', async () => {
  grids['http://127.0.0.1/music/test-hits/grid.json'] = { ...GRID, drops: [], hits: [
    { at: 2.0, kind: 'kick', strength: 1 }, { at: 2.5, kind: 'hat', strength: 0.4 }, { at: 5.0, kind: 'snare', strength: 0.8 }] };
  const f = film();
  await f.music('test-hits', { sync: false });
  const exact = f.hitNear(5.1, { kind: 'snare' });
  assert.deepEqual([exact.at, exact.kind, exact.exact], [5, 'snare', true]);
  const other = f.hitNear(2.4, { kind: 'snare' });
  assert.deepEqual([other.at, other.kind, other.exact], [2.5, 'hat', false]);
  const beat = f.hitNear(8.1, { kind: 'snare' });
  assert.deepEqual([beat.at, beat.kind, beat.exact], [8, 'beat', false]);
  assert.deepEqual(f.hits({ kind: 'snare', from: 0, to: 3 }), []);
  assert.equal(f.warnings.length, 3);
  assert.match(f.warnings[1].text, /used the beat at 8\.00 s \(the nearest snare is at 5\.00 s\)/);
  assert.match(f.warnings[2].text, /no snare between 0\.00 and 3\.00 s \(the music's snare hits run 5\.00-5\.00 s\)/);
  await f.ready();
  assert.equal(window.__motion.warnings.length, 3);
});
