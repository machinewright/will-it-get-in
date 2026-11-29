// node test.js  — every route the page could show (search + clean-up) is re-checked by verify.js.
const c = require('./core.js'), { verifyPath } = require('./verify.js');
const golf = c.makeCar({ length: 4.28, width: 1.79, wheelbase: 2.64, frontOverhang: 0.88, turningCircle: 10.9 });
let fail = 0, yes = 0;
const ok = (cond, msg) => { if (!cond) { fail++; console.log('FAIL', msg); } };
const OFFS = [[0, 0, 0], [0.5, 0.5, 0.5]];
const MODES = [{ offset: OFFS[0] }, { offset: OFFS[0], backward: true }, { offset: OFFS[1], backward: true }, { offset: OFFS[1], backward: true, minRun: 0.6 }];

function check(car, sp, opts = {}, label = '') {
  const sc = c.makeScene(sp);
  const r = c.solve(car, sc, { maxStates: 200000, smoothMs: 800, delta: 0.01, ...opts }); // delta: as car/worker.js
  if (!r.ok) { console.log(label, 'no', r.reason); return r; }
  yes++;
  // the lane is the same everywhere more than a car length from the opening, so only the last 3 m of
  // the plain drive along it needs re-checking (the whole route is still checked by the search itself)
  const segs = r.segs.map(g => ({ ...g }));
  let start = r.start;
  if (segs[0].k === 0 && segs[0].s > 3) { start = c.advance(...start, segs[0].dir * (segs[0].s - 3), 0); segs[0].s = 3; }
  const P = c.segPoses(start, segs, 0.3), end = P.at(-1);
  const v = verifyPath(car, sc, P, (opts.margin ?? 0.05) - 0.002);
  ok(v.ok, `${label} verify: ${JSON.stringify(v)}`);
  ok(c.inGarage(car, sc, end.x, end.y, end.th), `${label} ends inside`);
  // negative control: the same route through an opening only 6 cm wider than the car must fail
  const o2 = car.W + 0.06;
  const sc2 = c.makeScene({ ...sp, opening: o2, openingX: (sp.openingX ?? 0) + (sp.opening - o2) / 2 });
  ok(!verifyPath(car, sc2, P, 0.048).ok, `${label} negative control`);
  console.log(label, 'yes, shunts', r.shunts, 'segments', r.segs.length);
  return r;
}

// 1. fixed cases; tight ones (6/2.0, 4.5/2.4, 4/2.45) are where a careless move check slips through
for (const [w, g, gw, d] of [[8, 2.6, 3, 5.5], [5, 2.4, 3, 5.5], [6, 2.5, 2.5, 5], [6, 2.0, 2.2, 4.5], [4.5, 2.4, 2.5, 4.5], [4, 2.45, 3, 5.5]])
  for (const m of MODES) check(golf, { laneWidth: w, opening: g, garageWidth: gw, garageDepth: d }, m, `${w}/${g} ${m.backward ? 'back' : 'fwd'} off ${m.offset[0]}${m.minRun ? ' minRun' : ''}`);
// off-centre door, both approaches
for (const approach of ['left', 'right']) for (const backward of [false, true])
  check(golf, { laneWidth: 4.5, opening: 2.4, spaceLeft: 0.1, spaceRight: 1.2, garageDepth: 5.5 }, { approach, backward }, `off-centre from ${approach} ${backward ? 'back' : 'fwd'}`);

// 2. random cars and scenes (seeded)
let seed = 12345;
const rnd = (a, b) => { seed = (seed * 1103515245 + 12345) % 2147483648; return a + (b - a) * seed / 2147483648; };
for (let i = 0; i < 14; i++) {
  const L = rnd(3.6, 5.2), W = rnd(1.65, 2.0), B = rnd(0.58, 0.64) * L, F = rnd(0.18, 0.22) * L;
  const car = c.makeCar({ length: L, width: W, wheelbase: B, frontOverhang: F, turningCircle: rnd(9.8, 12.5) });
  const sp = { laneWidth: rnd(3.5, 7), opening: W + rnd(0.3, 1.2), spaceLeft: rnd(0, 1), spaceRight: rnd(0, 1), garageDepth: L + rnd(0.2, 1.5) };
  check(car, sp, { approach: i % 2 ? 'right' : 'left', offset: OFFS[(i >> 1) % 2], backward: i % 3 !== 0, margin: rnd(0.02, 0.1) }, `random ${i}`);
}

// 3. no-cases
ok(!c.plan(golf, c.makeScene({ laneWidth: 8, opening: 1.8, garageWidth: 3, garageDepth: 5.5 })).ok, 'opening narrower than car + margins must be no');
ok(!c.plan(golf, c.makeScene({ laneWidth: 8, opening: 2.6, garageWidth: 3, garageDepth: 4.2 })).ok, 'short garage must be no');
// 4. moveClear agrees with brute force: never says clear when a fine sampling finds a pose closer than margin
{
  const sc = c.makeScene({ laneWidth: 4.5, opening: 2.4, garageWidth: 2.6, garageDepth: 5 });
  let bad = 0, n = 0;
  for (let i = 0; i < 6000; i++) {
    const x = rnd(-6, 6), y = rnd(-5, 4.5), th = rnd(-Math.PI, Math.PI), s = rnd(-1, 1), k = [-1, -0.5, 0, 0.5, 1][i % 5] / golf.R;
    if (!c.moveClear(golf, sc, x, y, th, s, k, 0.05)) continue;
    n++;
    for (let j = 0; j <= 400; j++) if (c.clearance(golf, sc, ...c.advance(x, y, th, s * j / 400, k)) < 0.05 - 1e-9) { bad++; break; }
  }
  ok(bad === 0, `moveClear said clear but brute force found contact in ${bad} of ${n} moves`);
  ok(n > 200, `too few clear moves sampled (${n})`);
}
// 5. grazing moves: a thin post 3 cm outside the circle swept by the car's outermost corner, passed in the
// MIDDLE of a full-lock move whose ends are far from it. Clearance dips sharply and recovers, so a check that
// steps too far between samples jumps right over the dip; a sound one must reject every such move.
{
  let wrong = 0, n = 0;
  for (let i = 0; i < 60; i++) {
    const sc = c.makeScene({ laneWidth: 30, opening: 2.4, garageWidth: 2.6, garageDepth: 5 });
    const x = rnd(-3, 3), y = rnd(12, 16), th = rnd(-Math.PI, Math.PI), k = (i % 2 ? 1 : -1) / golf.R;
    const cx = x - Math.sin(th) / k, cy = y + Math.cos(th) / k; // centre of the turn
    const far = c.bodyAt(golf, x, y, th).reduce((m, p) => Math.hypot(p[0] - cx, p[1] - cy) > Math.hypot(m[0] - cx, m[1] - cy) ? p : m);
    const r = Math.hypot(far[0] - cx, far[1] - cy), gap = 0.03;
    const px = cx + (far[0] - cx) * (r + gap) / r, py = cy + (far[1] - cy) * (r + gap) / r;
    sc.obstacles.push([[px, py], [px + 0.01, py], [px + 0.01, py + 0.01], [px, py + 0.01]]);
    const s1 = rnd(0.6, 1.5), s2 = rnd(0.6, 1.5), a = c.advance(x, y, th, -s1, k);
    if (c.clearance(golf, sc, x, y, th) >= 0.05) continue; // sanity: the middle really is too close
    n++;
    if (c.moveClear(golf, sc, ...a, s1 + s2, k, 0.05)) wrong++;
  }
  ok(n >= 40, `too few grazing moves built (${n})`);
  ok(wrong === 0, `moveClear passed ${wrong} of ${n} moves that come too close in the middle`);
}
console.log(yes, 'routes checked;', fail ? `${fail} FAILED` : 'all passed');
process.exit(fail ? 1 : 0);
