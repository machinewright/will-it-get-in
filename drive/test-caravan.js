// node test-caravan.js: caravan routes (search + clean-up) re-checked by verify.js's own integration
const C = require('./core.js'), T = require('./trailer.js'), { verifyRig } = require('./verify.js');
let fail = 0, yes = 0;
const ok = (cond, msg) => { if (!cond) { fail++; console.log('FAIL', msg); } };
const cars = {
  xc90: { length: 4.953, width: 1.958, wheelbase: 2.984, frontOverhang: 0.89, turningCircle: 12.1 },
  corolla: { length: 4.37, width: 1.79, wheelbase: 2.64, frontOverhang: 0.935, turningCircle: 10.8 },
};
const vans = { m: { axleToHitch: 4.7, bodyLength: 5.5, axleToRear: 1.9, width: 2.2 }, s: { axleToHitch: 4.1, bodyLength: 4.6, axleToRear: 1.5, width: 2.15 } };
function check(cn, vn, sp, opts, label) {
  const car = cars[cn], rig = T.makeRig({ car, hitch: C.makeCar(car).rearOverhang + 0.1, trailer: vans[vn] });
  const sc = C.makeScene(sp), margin = opts.margin ?? 0.05;
  const r = T.solveRig(rig, sc, { maxStates: 300000, smoothMs: 1500, ...opts });
  if (!r.ok) { console.log(label, 'no', r.reason); return; }
  yes++;
  const v = verifyRig(rig, sc, r.start, r.segs, margin - 0.002);
  ok(v.ok, `${label} verify ${JSON.stringify(v)}`);
  // negative control: the same route through a gateway only 10 cm wider than the caravan must fail
  const o2 = rig.Wt + 0.1, d = (sp.opening - o2) / 2;
  const sc2 = C.makeScene({ ...sp, opening: o2, openingX: d, spaceLeft: sp.spaceLeft + d, spaceRight: sp.spaceRight + d });
  ok(!verifyRig(rig, sc2, r.start, r.segs, 0.048).ok, `${label} negative control`);
  console.log(label, 'yes, switches', r.shunts, 'segments', r.segs.length);
}
for (const [w, g] of [[8, 3.5], [10, 3.5], [7, 3.5]]) for (const approach of ['left', 'right'])
  check('xc90', 'm', { laneWidth: w, opening: g, spaceLeft: 0.3, spaceRight: 0.3, garageDepth: 9 }, { approach, offset: [0.5, 0.5, 0.5, 0.5] }, `xc90 ${w}/${g} ${approach}`);
check('corolla', 's', { laneWidth: 8, opening: 3.2, spaceLeft: 0.1, spaceRight: 1.0, garageDepth: 8 }, { approach: 'right' }, 'corolla off-centre');
// the jackknife limit is enforced by the move check
{
  const car = cars.corolla, rig = T.makeRig({ car, hitch: C.makeCar(car).rearOverhang + 0.1, trailer: vans.s });
  const sc = C.makeScene({ laneWidth: 40, opening: 3, spaceLeft: 0.3, spaceRight: 0.3, garageDepth: 9 });
  ok(!T.rigMoveClear(rig, sc, 0, 20, 0, 0, -12, 1 / rig.car.R, 0.05), 'reversing 12 m at full lock must jackknife');
  ok(T.rigMoveClear(rig, sc, 0, 20, 0, 0, 3, 0, 0.05), 'driving straight is fine');
}
// impossible: gateway narrower than the caravan plus the gaps
check('xc90', 'm', { laneWidth: 10, opening: 2.25, spaceLeft: 0.3, spaceRight: 0.3, garageDepth: 9 }, { approach: 'left' }, 'too narrow (must be no)');
// the measured narrow end (stated on the page): 2.2 m caravan, 10 m lane, 5 cm gap. A way at 2.56 m, none at 2.40 m
check('xc90', 'm', { laneWidth: 10, opening: 2.56, spaceLeft: 0.3, spaceRight: 0.3, garageDepth: 9 }, { approach: 'left' }, 'narrow end 2.56');
{
  const before = yes;
  ok(before >= 5, 'narrow end 2.56 should be a yes');
  check('xc90', 'm', { laneWidth: 10, opening: 2.40, spaceLeft: 0.3, spaceRight: 0.3, garageDepth: 9 }, { approach: 'left' }, 'narrow end 2.40 (must be no)');
  ok(yes === before, 'narrow end 2.40: the page says no way is found here');
}
// a found route used to be lost here at the final check ('internal'): merged moves are sampled elsewhere than the
// search's steps. The final check now looks closer before refusing; the route must come back and pass verify.js
{
  const before = yes;
  check('xc90', 'm', { laneWidth: 7, opening: 3.4, spaceLeft: 0.3, spaceRight: 0.3, garageDepth: 9 }, { approach: 'left', margin: 0.15, smoothMs: 3000 }, 'final check looks closer 7/3.4');
  ok(yes === before + 1, '7 m lane, 3.4 m gateway, 15 cm to spare: a way exists and must not be lost at the final check');
}
ok(yes >= 4, `expected at least 4 routes, got ${yes}`);
console.log(yes, 'routes checked;', fail ? `${fail} FAILED` : 'all passed');
process.exit(fail ? 1 : 0);
