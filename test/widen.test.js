import test from 'node:test'; import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { widenUntilOk } from '../ui/runner.js';
const require = createRequire(import.meta.url);
const C = require('../drive/core.js'), T = require('../drive/trailer.js'), { verifyRig } = require('../drive/verify.js');

// a pretend search that finds a way from `need` upwards, and notes every width it was asked about
const pretend = (need, asked = []) => async (g) => { asked.push(g); return { ok: g >= need - 1e-9, g }; };

test('narrowing down: lands within the tolerance above the true width, never at or below the start', async () => {
  for (const need of [3.01, 3.26, 3.5, 3.95, 4.4, 5.2, 7.99]) {
    const asked = [], w = await widenUntilOk(3, [3.5, 4, 5.5, 8], 0.05, pretend(need, asked));
    assert.ok(w.ok && w.width >= need - 1e-9 && w.width - need <= 0.05 + 1e-9, `${need} -> ${w.width}`);
    assert.equal(w.result.g, w.width, 'the route shown belongs to the width reported');
    assert.ok(asked.every((g) => g > 3), 'never re-asks the size that already failed');
    assert.ok(asked.length <= 10, `${asked.length} searches`);
  }
});
test('nothing works: says the widest size tried', async () => {
  const w = await widenUntilOk(3, [3.5, 4, 5.5, 8], 0.05, pretend(9));
  assert.deepEqual([w.ok, w.tried], [false, 8]);
});
test('a search error or a page that moved on ends it', async () => {
  const e = await widenUntilOk(3, [4, 5], 0.05, async () => ({ error: 'x' }));
  assert.deepEqual([e.ok, e.tried, e.result.error], [false, 4, 'x']);
  let n = 0;
  assert.equal(await widenUntilOk(3, [4], 0.05, async (g) => (++n > 2 ? null : { ok: g >= 3.2 })), null);
});

// The real thing, as the caravan page does it: the gateway grows equally on both sides, the drive stays.
test('caravan: a gateway too narrow, widened until a way is found; that way holds on an independent check', { timeout: 300000 }, async () => {
  const car = { length: 4.953, width: 1.958, wheelbase: 2.984, frontOverhang: 0.89, turningCircle: 12.1 };
  const rig = T.makeRig({ car, hitch: C.makeCar(car).rearOverhang + 0.1, trailer: { axleToHitch: 4.7, bodyLength: 5.5, axleToRear: 1.9, width: 2.2 } });
  const s0 = { laneWidth: 8, opening: 2.6, spaceLeft: 0.3, spaceRight: 0.3, garageDepth: 9 }, gap = 0.15;
  const scene = (g) => { const d = (g - s0.opening) / 2; return C.makeScene({ ...s0, opening: g, openingX: -d, spaceLeft: Math.max(0, s0.spaceLeft - d), spaceRight: Math.max(0, s0.spaceRight - d) }); };
  const solve = (g) => { for (const offset of [[0, 0, 0, 0], [0.5, 0.5, 0.5, 0.5]]) { const r = T.solveRig(rig, scene(g), { margin: gap, approach: 'left', offset, maxStates: 300000, smoothMs: 1000 }); if (r.ok) return r; } return { ok: false }; };
  assert.ok(!solve(2.6).ok, 'no way through the gateway as it is');
  const w = await widenUntilOk(2.6, [3.1, 3.6, 5.1], 0.05, async (g) => solve(g));
  assert.ok(w.ok && w.width > 2.6 && w.width <= 3.6, `width ${w.width}`);
  const sc = scene(w.width);
  // the drive's side walls did not move: 0.3 m beyond where the old gateway's sides were
  assert.ok(Math.abs(sc.xi0 + 0.3) < 1e-9 && Math.abs(sc.xi1 - 2.9) < 1e-9, `drive walls ${sc.xi0} ${sc.xi1}`);
  assert.ok(Math.abs(sc.ox + sc.g / 2 - 1.3) < 1e-9, 'gateway still centred where it was');
  assert.ok(verifyRig(rig, sc, w.result.start, w.result.segs, gap - 0.002).ok, 'route keeps the promised gap at the widened gateway');
  assert.ok(!verifyRig(rig, scene(2.6), w.result.start, w.result.segs, 0.048).ok, 'and would not fit through the gateway as it is');
});
