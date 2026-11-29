// The wheelchair page's simplifications must never make the answer less cautious than the place described.
import test from 'node:test'; import assert from 'node:assert/strict'; import { createRequire } from 'node:module';
import { makeInput, widened, unlikely, fiddly, doorInTheWay, weaving } from '../wheelchair/model.js';
const require = createRequire(import.meta.url), D = require('../drive/core.js'), M = require('../drive/mobility.js');
const base = { kind: 'chair', place: 'room', from: 'left', door: 'near', end: 'on', dL: 1.1, dW: 0.64, dA: 0.55, dWf: 0.45, dLf: 0.35, dX: 2.4, hW: 1, hG: 0.82, hT: 0.12, hSL: 1, hSR: 1.5, hD: 3, hE: 0.2, hM: 0.02 };
const scene = (v) => M.makeHall(makeInput({ ...base, ...v }).hall);
// Does the real place have something solid here? Written from the form's words, not from the model.
function solid(v, x, y) {
  v = { ...base, ...v };
  const s = v.from === 'left' ? 1 : -1, u = s > 0 ? x : v.hG - x; // u: along the way you travel, from the doorway's first edge
  if (y >= v.hW) return true;
  // a narrower part on the way: before it ends (hNd short of the doorway's first edge), only hN of the width is open,
  // on the doorway's side, in the middle, or on the opposite side
  if (v.narrow && v.narrow !== 'no' && y > 0 && u <= -v.hNd) {
    const from = v.narrow === 'door' ? 0 : v.narrow === 'far' ? v.hW - v.hN : (v.hW - v.hN) / 2;
    if (y < from || y > from + v.hN) return true;
  }
  // a door that opens into the hallway: at least as long as the clear width and 3 cm thick, standing across the
  // hallway from the doorway's edge on its hinge side, or folded back along the hallway wall beyond that edge
  if (v.door.startsWith('out') && y > 0) {
    const near = v.door === 'outnear', along = near ? -u : u - v.hG; // distance beyond the hinge edge, away from the opening
    if (v.open === 'flat' ? along >= 0 && along <= v.hG && y <= 0.03 : along >= 0 && along <= 0.03 && y <= v.hG) return true;
  }
  if (y > 0) return v.end === 'ends' && u >= v.hG + v.hE;
  if (y > -v.hT) return u <= 0 || u >= v.hG;
  return u <= -v.hSL || u >= v.hG + v.hSR || y <= -v.hT - v.hD;
}
const inModel = (sc, x, y) => sc.obstacles.some((o) => x >= o[0][0] - 1e-9 && x <= o[2][0] + 1e-9 && y >= o[0][1] - 1e-9 && y <= o[2][1] + 1e-9);
test('everything solid in the place described is solid in the model', () => {
  let n = 0;
  for (const from of ['left', 'right']) for (const end of ['on', 'ends']) for (const [door, open] of [['near'], ['far'], ['none'], ['outnear', 'square'], ['outfar', 'square'], ['outnear', 'flat'], ['outfar', 'flat']]) for (const hD of [0.9, 1.4, 3]) {
    const v = { from, end, door, open, hD, ...(hD === 1.4 ? { narrow: ['door', 'mid', 'far'][n % 3], hN: 0.7, hNd: [0, 0.4, 1.3][(n >> 2) % 3] } : {}) }, sc = scene(v);
    for (let x = -3.013; x < 4; x += 0.017) for (let y = -4.011; y < 1.5; y += 0.017) if (solid(v, x, y)) { n++; assert.ok(inModel(sc, x, y), `${JSON.stringify(v)} at ${x}, ${y}`); }
  }
  assert.ok(n > 10000);
  // without its door, the same check must fail: the door is really being looked at
  for (const open of ['square', 'flat']) { const v = { door: 'outnear', open }, sc = scene({ door: 'none' }); let miss = 0; for (let x = -1; x < 1; x += 0.01) for (let y = 0.005; y < 1; y += 0.01) if (solid(v, x, y) && !inModel(sc, x, y)) miss++; assert.ok(miss > 20, open); }
});
test('a narrower part on the way is where the form says, and only there', () => {
  for (const from of ['left', 'right']) for (const narrow of ['door', 'mid', 'far']) for (const hNd of [0, 0.5]) for (const place of ['room', 'corner']) {
    const v = { place, from, narrow, hN: 0.7, hNd, hW: 1.1, door: 'none' }, sc = scene(v), s = from === 'left' ? 1 : -1, at = (u) => (s > 0 ? u : 0.82 - u); // base doorway: 0.82 wide
    const y0 = narrow === 'door' ? 0 : narrow === 'far' ? 0.4 : 0.2;
    for (const u of [-hNd - 0.01, -hNd - 3, -hNd - 40]) {
      assert.ok(!inModel(sc, at(u), y0 + 0.35), 'the way through is open'); // middle of the open part
      if (y0 > 0.01) assert.ok(inModel(sc, at(u), y0 - 0.01)); if (y0 < 0.39) assert.ok(inModel(sc, at(u), y0 + 0.71));
    }
    for (const y of [0.01, 0.55, 1.09]) assert.ok(!inModel(sc, at(-hNd + 0.01), y), 'full width once it has ended');
    assert.deepEqual(sc.entry.map((t) => +t.toFixed(9)), [y0, +(y0 + 0.7).toFixed(9)]);
  }
  // not narrower, or switched off: no trace of it in the model
  for (const v of [{ narrow: 'no', hN: 0.7, hNd: 0.5 }, {}]) { const sc = scene({ ...v, door: 'none' }); assert.equal(sc.obstacles.length, 6); assert.equal(sc.entry, undefined); }
  assert.match(unlikely({ ...base, narrow: 'mid', hN: 1.0, hNd: 0.5 }), /as wide as the hallway/);
  assert.match(unlikely({ ...base, narrow: 'mid', hN: 8, hNd: 0.5 }), /units\?$/); assert.match(unlikely({ ...base, narrow: 'mid', hN: 0.8, hNd: 50 }), /units\?$/);
  assert.equal(unlikely({ ...base, narrow: 'mid', hN: 0.8, hNd: 0 }), null); assert.equal(unlikely({ ...base, narrow: 'no', hN: 8, hNd: 99 }), null);
  // widening the doorway brings its edge closer to the narrower part, which stays put (and never past it)
  const r = makeInput({ ...base, narrow: 'mid', hN: 0.8, hNd: 0.5 });
  assert.ok(Math.abs(widened(r, 0.2).hall.narrow.dist - 0.4) < 1e-9); { // round a corner, widening moves the wall opposite: the narrower part stays where it was, for every side
    for (const narrow of ['door', 'mid', 'far']) for (const from of ['left', 'right']) {
      const i = makeInput({ ...base, place: 'corner', from, hW: 1.1, hG: 1.1, narrow, hN: 0.7, hNd: 0.3 }), a = M.makeHall(i.hall), b = M.makeHall(widened(i, 0.2).hall);
      assert.deepEqual(b.entry.map((t) => +t.toFixed(9)), a.entry.map((t) => +t.toFixed(9)), `${narrow} ${from}`);
      const x = from === 'left' ? -1 : 1.3 + 1; // inside the narrower part (the opening round the corner is 1.3 wide once widened)
      for (let y = 0.005; y < 1.3; y += 0.01) assert.equal(inModel(b, x, y), y < a.entry[0] - 1e-9 || y > a.entry[1] + 1e-9, `${narrow} ${from} at ${y}`);
    }
  }
  { // widened past the narrower part's end, that part stands in front of the opening: still solid there (review finding)
    const w = widened(makeInput({ ...base, narrow: 'mid', hN: 0.6, hNd: 0.05, hW: 1 }), 0.2), sc = M.makeHall(w.hall);
    assert.ok(Math.abs(w.hall.narrow.dist + 0.05) < 1e-9);
    assert.ok(inModel(sc, 0.04, 0.1) && inModel(sc, 0.04, 0.9) && !inModel(sc, 0.04, 0.5) && !inModel(sc, 0.06, 0.1));
  }
});
test('the open door is on the side said, and longer than the clear width', () => {
  for (const from of ['left', 'right']) for (const door of ['near', 'far']) {
    const o = scene({ from, door }).obstacles.at(-1), mid = (o[0][0] + o[2][0]) / 2, atLeft = mid < 0.4;
    assert.equal(atLeft, (door === 'near') === (from === 'left'));
    assert.ok(o[2][1] - o[0][1] > 0.82 + 0.05); assert.ok(Math.abs(o[2][1] + 0.12) < 1e-9);
  }
  assert.equal(scene({ door: 'none' }).obstacles.length, 6);
});
test('a room shallower than the chair is long, and too narrow to stand across, is a no', () => {
  const i = makeInput({ ...base, door: 'none', hD: 0.9, hW: 2, hG: 0.82, hSL: 0.02, hSR: 0.02 }), dev = M.makeDevice(i.dev), sc = M.makeHall(i.hall);
  for (const backward of [true, false]) assert.equal(D.solve(dev, sc, M.opts(dev, { margin: i.margin, approach: i.approach, backward, smoothMs: 50, maxStates: 60000 })).ok, false);
  const j = makeInput({ ...base, door: 'none', hD: 3, hW: 2, hG: 0.82, hSL: 0.02, hSR: 0.02 }); // control: the same room, deep enough
  assert.equal(D.solve(dev, M.makeHall(j.hall), M.opts(dev, { margin: j.margin, approach: j.approach, backward: true, smoothMs: 50, maxStates: 250000 })).ok, true);
});
test('widening never takes room away in one part, and never adds room elsewhere', () => {
  const c = makeInput({ ...base, place: 'corner', hW: 1.2, hG: 0.8 }), w = widened(c, 0.15);
  assert.ok(Math.abs(w.hall.hallWidth - 1.35) < 1e-9 && Math.abs(w.hall.doorWidth - 0.95) < 1e-9);
  const r = makeInput({ ...base, end: 'ends' }), q = widened(r, 0.2), a = M.makeHall(r.hall), b = M.makeHall(q.hall);
  assert.ok(Math.abs(b.gi - a.gi) < 1e-9, 'the room keeps its width');
  assert.ok(Math.abs((b.laneEndRight + b.g) - (a.laneEndRight + a.g) - 0.1) < 1e-9, 'the hallway ends where it did');
  assert.ok(Math.abs(q.hall.door.leaf - r.hall.door.leaf - 0.2) < 1e-9);
  const flush = widened(makeInput({ ...base, end: 'ends', hE: 0.02 }), 0.2); assert.equal(flush.hall.endRight, 0);
});
test('slips of unit or digit are asked about, ordinary sizes are not', () => {
  assert.equal(unlikely(base), null); assert.equal(unlikely({ ...base, place: 'corner', hT: 0, hD: 0 }), null);
  for (const v of [{ hG: 2.08 }, { hG: 0.082 }, { hW: 10 }, { hM: 2 }, { hT: 1.2 }, { hD: 300 }, { door: 'outnear', open: 'square', hW: 0.8 }, { door: 'outfar', open: 'square', hW: 0.9 }, { door: 'outfar', open: 'flat', end: 'ends', hE: 0.3 }, { door: 'outfar', open: 'flat', end: 'ends', hE: 0.9 }, { door: 'out' }]) assert.ok(unlikely({ ...base, ...v }), JSON.stringify(v));
});
test('fiddly routes are told apart', () => {
  assert.equal(fiddly({ shunts: 2, moves: [0.5, 0.4], early: 0.5 }), false);
  // one move: left 9°, right 15°, left 15°, straight, right 5° (a route the search really gave) is steering to and fro
  const arc = (deg, side, dir = 1) => ({ dir, k: side * dir * 1.6, s: deg * Math.PI / 180 / 1.6 }), S = { dir: 1, k: 0, s: 0.3 };
  assert.equal(weaving([arc(9, 1), arc(15, -1), arc(15, 1), S, arc(5, -1)]), 3);
  assert.equal(weaving([arc(14, 1), arc(78, -1), S, arc(73, -1)]), 1, 'swinging out before the turn is one swap');
  assert.equal(weaving([arc(90, -1), arc(3, 1), arc(12, -1)]), 0, 'a 3° wobble is not a swap');
  assert.equal(weaving([arc(20, 1, -1), arc(20, -1, -1), arc(20, 1, -1), arc(20, -1, -1)]), 3, 'backing up counts the same');
  assert.equal(fiddly({ shunts: 0, moves: [1], early: 0, weave: 3 }), true); assert.equal(fiddly({ shunts: 0, moves: [1], early: 0, weave: 2 }), false);
  for (const r of [{ shunts: 3, moves: [1, 1, 1, 1], early: 0 }, { shunts: 1, moves: [1, 0.1], early: 0 }, { shunts: 0, moves: [1], early: 7.4 }]) assert.equal(fiddly(r), true);
});
test('doors into the hallway: allowed, and a certain no is said without a search', () => {
  const say = (m) => `${Math.round(m * 100)} cm`;
  for (const v of [{ door: 'outnear', open: 'square', hW: 1.2 }, { door: 'outfar', open: 'flat' }, { door: 'outfar', open: 'flat', end: 'ends', hE: 0.93 }, { door: 'outfar', open: 'square', hW: 0.93 }]) assert.equal(unlikely({ ...base, ...v }), null);
  assert.equal(M.FLAT_DOOR, 0.11);
  // wherever a square door is accepted, the model's board is the whole leaf: never cut short by the wall opposite
  for (const hW of [0.93, 1.2]) { const o = scene({ door: 'outfar', open: 'square', hW }).obstacles.at(-1); assert.ok(Math.abs(o[2][1] - o[0][1] - 0.92) < 1e-9); }
  // square across a 1.2 m hallway: 1.2 - 0.92 leaves 28 cm; the chair needs 64 + 2 + 2
  assert.match(doorInTheWay({ ...base, door: 'outnear', open: 'square', hW: 1.2 }, say), /leaving about 28 cm.*needs 68 cm/);
  assert.equal(doorInTheWay({ ...base, door: 'outnear', open: 'square', hW: 1.6 }, say), '');
  assert.equal(doorInTheWay({ ...base, door: 'outfar', open: 'square', hW: 1.2 }, say), '', 'on the far side it is not in the way in');
  assert.match(doorInTheWay({ ...base, door: 'outnear', open: 'flat', hW: 0.78 }, say), /leaving 67 cm/);
  assert.equal(doorInTheWay({ ...base, door: 'outnear', open: 'flat', hW: 0.8 }, say), '');
  // whenever it says "in the way", the model agrees: nothing as wide as the chair plus the gaps fits past
  for (const [open, hW] of [['square', 1.2], ['square', 1.55], ['flat', 0.78]]) {
    const v = { ...base, door: 'outnear', open, hW }; assert.ok(doorInTheWay(v, say));
    const sc = scene(v), d = sc.obstacles.at(-1), free = hW - (d[2][1] - d[0][1]);
    assert.ok(free < v.dW + 2 * v.hM, `${open} ${hW}: ${free}`);
  }
});
