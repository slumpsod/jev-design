// Music timing for films: a track's beat grid in film time, and the "sync" that moves a film's cuts and hits onto
// the beat. motion.js uses these (film.music, film.beat, film.bar); nothing here touches the page, so node can test
// it: node --test library/motion/core/*.test.mjs
//
// The sync is a time warp. A film is written in its own seconds (author time); the warp maps author time to film
// time with a line through a few knots, each knot a cut or a hit moved onto a beat, and the stretches between them
// played a little faster or slower (at most `stretch`, 12% by default, and less readily faster, so text keeps its
// reading time). Everything moves with it (tweens, sounds, the 3D stage), so a cut that lands on a beat takes its
// whole shot with it rather than leaving it a frame short. Moments that can't reach a beat within the limit stay
// where they fall between their neighbours, and the film says which (film.syncReport).

// A track's grid placed in a film: g is grid.json (bpm, first_downbeat, beats_per_bar, drops, hits, sections);
// offset is the film time where the track's own 0 s plays (music at - from).
export function placeGrid(g, offset = 0) {
  const spb = 60 / g.bpm, bpb = g.beats_per_bar || 4;
  const b0 = offset + (g.first_downbeat ?? g.first_beat ?? 0);
  return {
    bpm: g.bpm, spb, bpb, b0, offset,
    beat: n => b0 + n * spb,                                   // beat n from bar 1 beat 1 (0-based; fractions too)
    bar: (n, beat = 0) => b0 + ((n - 1) * bpb + beat) * spb,   // bar n (1-based, as musicians count), beat within it
    nearest: (t, division = 1) => b0 + Math.round((t - b0) / (spb / division)) * (spb / division),
    drops: (g.drops || []).map(d => d.at + offset),
    hits: (g.hits || []).map(h => ({ ...h, at: h.at + offset })),
    sections: (g.sections || []).map(s => ({ ...s, start: s.start + offset, end: s.end + offset })),
  };
}

// A warp from knots [[author, film], ...] (ascending; (0, 0) is added): film time from author time and back. After
// the last knot it runs at normal speed.
export function makeWarp(knots = []) {
  const k = [[0, 0], ...knots.filter(([a]) => a > 0)];
  const seg = (arr, x, from, to) => {
    let i = 0;
    while (i < arr.length - 1 && x >= arr[i + 1][from]) i++;
    const [p, q] = [arr[i], arr[i + 1]];
    if (!q) return p[to] + (x - p[from]);
    return p[to] + (x - p[from]) * (q[to] - p[to]) / (q[from] - p[from]);
  };
  return {
    knots: k,
    fwd: a => seg(k, a, 0, 1),        // author time -> film time
    inv: t => seg(k, t, 1, 0),        // film time -> author time
    identity: k.length === 1,
  };
}

// Choose the knots: anchors are moments in author time ({ t, weight, pin }) - cuts (weight 1.5), sound hits (0.8);
// a `pin` is a film time the anchor must land on exactly (the drop). grid: placeGrid(...). Returns { knots, report }.
export function solveSync(anchors, grid, opts = {}) {
  const out = _solve(anchors, grid, opts);
  if (!out.report.unpinned) return out;
  // a pin that can't be reached within the limits: drop the pins rather than the whole sync, and say so
  const again = _solve(anchors.map(({ pin, ...a }) => a), grid, opts);
  again.report.unpinned = true;
  return again;
}

function _solve(anchors, grid, { stretch = 0.12, shrink = 0.08, group = 0.12, halfBeats = true, end = Infinity } = {}) {
  // moments closer than `group` are one event (a two-frame flash and the cut it covers): the first one leads
  const sorted = [...anchors].filter(a => a.t > 0.05 && a.t < end).sort((a, b) => a.t - b.t);
  const groups = [];
  for (const a of sorted) {
    const g = groups[groups.length - 1];
    if (g && a.t - g.members[g.members.length - 1] < group) {
      g.members.push(a.t); g.weight = Math.max(g.weight, a.weight ?? 1);
      if (a.pin != null && g.pin == null) { g.pin = a.pin; g.t = a.t; }     // a pinned member leads its group
    } else groups.push({ t: a.t, weight: a.weight ?? 1, pin: a.pin, members: [a.t] });
  }
  const lnMax = Math.log(1 + stretch), lnMin = Math.log(1 - shrink);
  // where each group could land: the nearest beats (and half-beats, at a small cost); a pinned one only on its pin
  const cands = groups.map(g => {
    if (g.pin != null) return [{ b: g.pin, cost: 0 }];
    const out = [];
    const n = Math.round((g.t - grid.b0) / grid.spb);
    for (let k = n - 2; k <= n + 2; k++) {
      const b = grid.b0 + k * grid.spb;
      if (b > 0) out.push({ b, cost: ((k % grid.bpb) + grid.bpb) % grid.bpb === 0 ? -0.1 : 0 });
      if (halfBeats && b + grid.spb / 2 > 0) out.push({ b: b + grid.spb / 2, cost: 0.4 });
    }
    return out;
  });
  const segCost = (a0, b0, a1, b1) => {
    if (a1 <= a0 || b1 <= b0 + 1e-3) return Infinity;
    const l = Math.log((b1 - b0) / (a1 - a0));
    if (l > lnMax + 1e-9 || l < lnMin - 1e-9) return Infinity;
    return 100 * l * l * (l < 0 ? 2 : 1);           // slower is cheaper than faster: text keeps its reading time
  };
  const skip = groups.map(g => (g.pin != null ? Infinity : g.weight));
  const skipSum = (i, j) => { let s = 0; for (let k = i; k < j; k++) s += skip[k]; return s; };   // groups i..j-1
  // best[i][c]: the cheapest knots up to group i, with group i on candidate c
  const best = groups.map((_, i) => cands[i].map(() => ({ cost: Infinity, prev: null })));
  for (let i = 0; i < groups.length; i++) {
    for (let c = 0; c < cands[i].length; c++) {
      const a1 = groups[i].t, b1 = cands[i][c].b;
      let top = { cost: skipSum(0, i) + segCost(0, 0, a1, b1), prev: null };
      for (let j = 0; j < i; j++) {
        const sk = skipSum(j + 1, i);
        if (sk === Infinity) continue;
        for (let d = 0; d < cands[j].length; d++) {
          const base = best[j][d].cost;
          if (base === Infinity) continue;
          const v = base + sk + segCost(groups[j].t, cands[j][d].b, a1, b1);
          if (v < top.cost) top = { cost: v, prev: [j, d] };
        }
      }
      best[i][c] = { cost: top.cost + cands[i][c].cost, prev: top.prev };
    }
  }
  let end_ = { cost: skipSum(0, groups.length), at: null };
  for (let i = 0; i < groups.length; i++)
    for (let c = 0; c < cands[i].length; c++) {
      const v = best[i][c].cost + skipSum(i + 1, groups.length);
      if (v < end_.cost) end_ = { cost: v, at: [i, c] };
    }
  const knots = [], kept = new Set();
  for (let at = end_.at; at; at = best[at[0]][at[1]].prev) {
    knots.unshift([groups[at[0]].t, cands[at[0]][at[1]].b]);
    kept.add(at[0]);
  }
  const w = makeWarp(knots);
  let most = 1, least = 1, prev = [0, 0];
  for (const k of knots) { const s = (k[1] - prev[1]) / (k[0] - prev[0]); most = Math.max(most, s); least = Math.min(least, s); prev = k; }
  const report = {
    moved: knots.map(([a, b]) => ({ from: +a.toFixed(3), to: +b.toFixed(3) })),
    missed: groups.filter((_, i) => !kept.has(i)).map(g => ({ at: +w.fwd(g.t).toFixed(3), author: +g.t.toFixed(3),
      off: +((w.fwd(g.t) - grid.nearest(w.fwd(g.t))) / grid.spb).toFixed(2) })),
    slowest: +least.toFixed(3), fastest: +most.toFixed(3),
    unpinned: groups.some(g => g.pin != null) && end_.cost === Infinity,
  };
  return { knots, report, warp: w };
}
