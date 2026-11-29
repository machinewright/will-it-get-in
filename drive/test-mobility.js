// node test-mobility.js — scooter and wheelchair routes, each re-checked by verify.js (independent sampling).
const c = require('./core.js'), m = require('./mobility.js'), { verifyPath } = require('./verify.js');
let fail = 0, yes = 0;
const ok = (cond, msg) => { if (!cond) { fail++; console.log('FAIL', msg); } };
const D = {
  manual: { kind: 'chair', length: 1.07, width: 0.65, axleFromBack: 0.30 },
  taper: { kind: 'chair', length: 1.10, width: 0.66, axleFromBack: 0.32, frontWidth: 0.45, frontLength: 0.40 },
  mwd: { kind: 'chair', length: 1.15, width: 0.65, axleFromBack: 0.55 },
  scooter: { kind: 'scooter', length: 1.25, width: 0.60, axleFromBack: 0.20, wheelbase: 0.90, turnRadius: 1.20 },
  scooter3: { kind: 'scooter', length: 1.20, width: 0.58, axleFromBack: 0.18, wheelbase: 0.88, turnRadius: 1.15, frontWidth: 0.30, frontLength: 0.45 },
};
function check(name, hp, extra = {}, expect) {
  const d = m.makeDevice(D[name]), sc = m.makeHall(hp);
  let r;
  for (const backward of [true, false]) { r = c.solve(d, sc, m.opts(d, { backward, smoothMs: 500, ...extra })); if (r.ok) break; }
  const label = `${name} ${JSON.stringify(hp)}`;
  if (expect !== undefined) ok(r.ok === expect, `${label} expected ${expect ? 'a route' : 'no route'}`);
  if (!r.ok) { console.log(label, 'no', r.reason); return r; }
  yes++;
  const segs = r.segs.map(g => ({ ...g })); let start = r.start;
  if (segs[0].k === 0 && segs[0].s > 2) { start = c.advance(...start, segs[0].dir * (segs[0].s - 2), 0); segs[0].s = 2; }
  const P = c.segPoses(start, segs, 0.1), end = P.at(-1);
  const v = verifyPath(d, sc, P, (extra.margin ?? 0.02) - 0.002);
  ok(v.ok, `${label} verify ${JSON.stringify(v)}`);
  // the route must be one you can get onto: straight along the hallway for 10 m up to its first pose
  const [sx, sy, sth] = start, far = c.advance(sx, sy, sth, -10, 0);
  ok(verifyPath(d, sc, [{ x: far[0], y: far[1], th: sth, dir: 1, k: 0 }, { x: sx, y: sy, th: sth, dir: 1, k: 0 }], (extra.margin ?? 0.02) - 0.002).ok, `${label} the drive up to the start is blocked`);
  // (the route's own end is wholly inside; these poses are re-derived in 10 cm pieces, so allow their rounding)
  ok(c.inGarage(d, sc, end.x, end.y, end.th, -1e-9), `${label} ends in the room`);
  // negative control: the same route through a doorway only 4 cm wider than the device must fail
  const g2 = d.W + 0.04;
  const shifted = m.makeHall({ ...hp, doorWidth: g2, spaceLeft: (hp.spaceLeft ?? 2) + (hp.doorWidth - g2) / 2, spaceRight: (hp.spaceRight ?? 2) + (hp.doorWidth - g2) / 2 });
  const P2 = P.map(p => ({ ...p, x: p.x - (hp.doorWidth - g2) / 2 }));
  ok(!verifyPath(d, shifted, P2, 0.018).ok, `${label} negative control`);
  console.log(label, 'yes, direction changes', r.shunts, 'segments', r.segs.length);
  return r;
}
const L = w => ({ hallWidth: w, doorWidth: w, wall: 0.12, spaceLeft: 0, spaceRight: 0, depth: 2.5, endRight: 0 });
check('manual', L(1.0), {}, true);
check('manual', L(0.8), {}, false);
check('taper', L(0.95));
check('mwd', L(0.95), {}, true);
check('scooter', L(1.1), {}, true);
check('scooter', L(0.9), {}, false);
check('scooter3', L(1.05));
// hallway into a room through a side door, door leaf standing open inside
for (const name of ['manual', 'mwd', 'scooter', 'scooter3'])
  for (const hinge of ['left', 'right'])
    for (const [hw, dw] of [[1.0, 0.86], [1.2, 0.80]]) check(name, { hallWidth: hw, doorWidth: dw, wall: 0.12, spaceLeft: 1.0, spaceRight: 1.5, depth: D[name].length + 0.5, door: { hinge, leaf: dw } });
// from the right, other gaps, a hallway that ends
for (const name of ['manual', 'mwd', 'scooter']) for (const margin of [0.02, 0.05])
  check(name, { hallWidth: 1.2, doorWidth: 0.9, wall: 0.12, spaceLeft: 1.5, spaceRight: 1.0, depth: D[name].length + 0.5, endLeft: 0.5, door: { hinge: 'right', leaf: 1.0 } }, { margin, approach: 'right' }, name === 'scooter' ? undefined : true);
// doors that open into the hallway. Hinged on the far side and standing across the hallway, the door closes the
// hallway just past the doorway; hinged on the near side it has to be driven round (wide hallway) or it blocks.
{
  const room = (hw, door) => ({ hallWidth: hw, doorWidth: 0.86, wall: 0.12, spaceLeft: 1.0, spaceRight: 1.5, depth: 1.65, door });
  const out = (hinge, flat) => ({ hinge, leaf: 0.96, side: 'hall', flat });
  for (const name of ['manual', 'mwd']) {
    check(name, room(1.4, out('right', false)), {}, true);
    check(name, room(1.2, out('right', true)), {}, true);
    check(name, room(1.2, out('left', true)), {}, true);
    check(name, room(2.0, out('left', false)), {}, true);   // room to drive round the open door
    check(name, room(1.5, out('left', false)), { maxStates: 40000 }, false); // 54 cm left beside the door: no way past
  }
  // just room to pass the door's tip: any route must start before the door, not beside it (review finding)
  D.scooterT = { kind: 'scooter', length: 1.25, width: 0.6, axleFromBack: 0.2, turnRadius: 1.2, frontWidth: 0.4, frontLength: 0.45 };
  for (const hw of [1.57, 1.61]) check('scooterT', { hallWidth: hw, doorWidth: 0.82, wall: 0.12, spaceLeft: 1, spaceRight: 1.5, depth: 1.75, door: { hinge: 'left', leaf: 0.92, side: 'hall', flat: false } }, { maxStates: 150000 });
  check('scooter', room(1.6, out('right', false)), {}, true);
  check('scooter', room(1.2, out('left', true)), {}, true);
  // the backward search on its own must also cope with a door standing in the way of the drive up
  const d = m.makeDevice(D.mwd), sc = m.makeHall(room(2.0, out('left', false)));
  const r = c.solve(d, sc, m.opts(d, { backward: true, smoothMs: 300 }));
  ok(r.ok, 'backward search finds the way round a door across the hallway' + (r.ok ? '' : ` (${r.reason})`));
  // and a route found with no door there is refused by the checker once the door stands in it
  const free = m.makeHall(room(2.0)), r0 = c.solve(d, free, m.opts(d, { backward: true, smoothMs: 300 }));
  ok(r0.ok && !verifyPath(d, sc, c.segPoses(r0.start, r0.segs, 0.1), 0.018).ok, 'a route through where the door stands must fail the check');
}
// routes that used to be lost: found by the search step by step, then refused when neighbouring steps were merged
// and the usual sample spacing fell differently. The final check now looks closer before refusing (see feasible).
check('mwd', { hallWidth: 1, doorWidth: 0.92, wall: 0.12, spaceLeft: 1, spaceRight: 1.5, depth: 1.65, door: { hinge: 'left', leaf: 1.02 } }, { backward: false, approach: 'right', offset: [0.5, 0.5, 0.5], smoothMs: 300 }, true);
check('mwd', { hallWidth: 1.2, doorWidth: 0.84, wall: 0.12, spaceLeft: 1, spaceRight: 1.5, depth: 1.65, door: { hinge: 'left', leaf: 0.94 } }, { backward: true, smoothMs: 300 }, true);
// looking closer must not mean looking away: straight in through a doorway, the final check passes with 3 mm more
// than the gap to keep on each side, and refuses with 1 mm less
{
  const d = m.makeDevice(D.manual), margin = 0.02, route = [{ dir: 1, k: 0, s: 3.2 }];
  const straightIn = (g) => c.feasible(d, m.makeHall({ hallWidth: 3, doorWidth: g, wall: 0.12, spaceLeft: 1, spaceRight: 1, depth: 3 }), [g / 2, 1.5, -Math.PI / 2], route, margin);
  ok(straightIn(d.W + 2 * margin + 0.006), 'straight in with 3 mm more than the gap on each side must pass the final check');
  ok(!straightIn(d.W + 2 * margin - 0.002), 'straight in with 1 mm less than the gap on each side must fail the final check');
}
// a narrower part on the way to the doorway (a doorway you come through first, a cupboard): the route must come
// straight through it (check() drives the 10 m up to the start against the same walls)
{
  const hall = (narrow, hw = 1.2) => ({ hallWidth: hw, doorWidth: 0.86, wall: 0.12, spaceLeft: 1.2, spaceRight: 1.2, depth: 1.75, narrow });
  for (const name of ['mwd', 'scooter']) for (const from of ['left', 'right']) for (const [at, dist] of [['door', 0.5], ['mid', 0], ['far', 0.5]])
    check(name, hall({ from, width: 0.8, dist, at }), { approach: from }, true);
  // a narrower part that ends far back, before the forward search's starts: the start must still keep the gap from
  // the strip's sides (review finding: it sat 2 cm from the edge at a 5 cm gap)
  for (const [at, margin] of [['far', 0.03], ['mid', 0.05]]) {
    const d = m.makeDevice(D.mwd), sc = m.makeHall(hall({ from: 'left', width: 0.8, dist: 12, at })), r = c.solve(d, sc, m.opts(d, { backward: false, margin, smoothMs: 300 }));
    ok(r.ok && r.start[1] - d.W / 2 >= sc.entry[0] + margin - 1e-9 && r.start[1] + d.W / 2 <= sc.entry[1] - margin + 1e-9, `forward start keeps the gap inside a narrower part that ends far back (${at}: ${r.ok ? r.start[1] : r.reason})`);
  }
  // too narrow to come through with the gap on both sides (65 + 2 + 2 > 68): no, from either search, at once
  for (const backward of [true, false]) {
    const d = m.makeDevice(D.mwd), r = c.solve(d, m.makeHall(hall({ from: 'left', width: 0.68, dist: 0.5, at: 'mid' })), m.opts(d, { backward }));
    ok(!r.ok && r.reason === 'start' && !(r.states > 10), `a narrower part the chair can't pass is a no before any search (${r.reason}, ${r.states})`);
  }
  // the checker sees the narrower part: a way found in the plain hallway that uses its width fails once the part is there
  const d = m.makeDevice(D.scooter), r0 = c.solve(d, m.makeHall(hall(undefined, 1.6)), m.opts(d, { backward: false, smoothMs: 300 }));
  const tight = m.makeHall(hall({ from: 'left', width: 0.66, dist: 0, at: r0.ok && r0.start[1] > 0.8 ? 'door' : 'far' }, 1.6));
  ok(r0.ok && !verifyPath(d, tight, c.segPoses(r0.start, r0.segs, 0.1), 0.018).ok, 'a route through where the narrower part stands must fail the check');
}
// a front wider than the widest point is refused, not narrowed
{ let threw = false; try { m.makeDevice({ ...D.mwd, frontWidth: 1, frontLength: 0.4 }); } catch { threw = true; } ok(threw, 'front wider than the body must be refused'); }
// a device wider than the doorway can never get through
check('manual', { hallWidth: 1.2, doorWidth: 0.6, wall: 0.12, spaceLeft: 1, spaceRight: 1, depth: 3 }, {}, false);
// scooter maths: outermost corner sweeps exactly the quoted radius
for (const name of ['scooter', 'scooter3']) {
  const d = m.makeDevice(D[name]);
  const rmax = Math.max(...d.body.map(([u, v]) => Math.hypot(u, d.R + Math.abs(v))));
  ok(Math.abs(rmax - D[name].turnRadius) < 1e-9, `${name} swept radius ${rmax}`);
}
// property test of the move check on near-spin and tight arcs: random moves past a random small post. Whenever
// moveClear says "clear", dense sampling (every 0.2 degree of turn and 1 mm of travel) must find no pose closer than
// the margin. Catches a move check that steps too far between samples (e.g. a speed bound that is too small).
{
  let seed = 7; const rnd = (a, b) => { seed = (seed * 1103515245 + 12345) % 2147483648; return a + (b - a) * seed / 2147483648; };
  let bad = 0, clearCount = 0;
  for (let t = 0; t < 400; t++) {
    const d = m.makeDevice(t % 2 ? D.mwd : D.taper);
    const k = (t % 4 < 2 ? 1 / d.R : rnd(1, 4)) * (rnd(0, 1) < 0.5 ? -1 : 1), turn = rnd(0.3, 3), s = turn / Math.abs(k), dir = rnd(0, 1) < 0.5 ? -1 : 1;
    const th0 = rnd(-3, 3), ang = rnd(-3, 3), r = rnd(0.3, 1.0), px = r * Math.cos(ang), py = r * Math.sin(ang), h = rnd(0.005, 0.03);
    const sc = { obstacles: [[[px - h, py - h], [px + h, py - h], [px + h, py + h], [px - h, py + h]]] };
    if (!c.moveClear(d, sc, 0, 0, th0, dir * s, k, 0.02, t % 3 ? 0.01 : 0.04)) continue; // both sample spacings in use
    clearCount++;
    const n = Math.max(Math.ceil(turn / 0.0035), Math.ceil(s / 0.001));
    for (let i = 0; i <= n; i++) { const [a, b, th] = c.advance(0, 0, th0, dir * s * i / n, k); if (c.clearance(d, sc, a, b, th) < 0.02 - 1e-9) { bad++; break; } }
  }
  ok(bad === 0, `move check passed ${bad} moves that come closer than the margin`);
  ok(clearCount > 100, `property test too weak: only ${clearCount} clear moves`);
  console.log('move check property test:', clearCount, 'clear moves checked densely,', bad, 'bad');
}
console.log(fail ? `${fail} FAILED` : 'all passed', `(${yes} routes)`);
process.exit(fail ? 1 : 0);
