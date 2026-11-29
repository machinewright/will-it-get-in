// Each step of a furniture route knows the pose at which it begins, so the page can show a step when it is tapped.
import test from 'node:test';
import assert from 'node:assert/strict';
import { solveTwoStage, reachOf, smooth } from '../src/plan.js';
import { stairs, sideDoor, corner } from '../src/scene.js';
import { sofa } from '../src/shape.js';
import { describe, posture } from '../src/describe.js';

const CASES = [
  ['box through a side door', [200, 80, 75], (d) => sideDoor({ a: 110, b: 85, doorH: 200, t: 12, past: 0, ceiling: 240, reach: reachOf(d) })],
  ['box round a corner', [220, 90, 80], (d) => corner({ a: 95, b: 95, ceiling: 240, reach: reachOf(d) })],
  ['sofa up the stairs', sofa({ L: 200, D: 90, H: 85, seatH: 45, backT: 20, armH: 62, armW: 15 }), (d) => stairs({ w: 90, n: 13, rise: 20, going: 22.5, headroom: 200, hc: 240, b: 95, turn: true, reach: reachOf(d) })],
];
for (const [name, d, build] of CASES) test(`step marks: ${name}`, () => {
  const sc = build(d), r = solveTwoStage(d, sc);
  assert.equal(r.found, true);
  const p = smooth(d, sc, r.path), marks = [], steps = describe(r.before, p, sc.spot, d, sc, marks);
  const all = steps.map((s, i) => `${marks[i]}: ${s}`).join(' / ');
  assert.equal(marks.length, steps.length, all);
  assert.ok(marks.every((k) => Number.isInteger(k) && k >= 0 && k < p.length), all);
  assert.ok(marks.every((k, i) => i === 0 || k >= marks[i - 1]), 'in order: ' + all);
  assert.equal(marks[0], 0); assert.equal(marks.at(-1), p.length - 1, all);
  assert.ok(steps.length >= 3, all);
  // a step that changes how it is held begins at the last pose of the old hold: the next pose is held differently
  const kind = (q) => { const k = posture(q, d).kind; return k.startsWith('lift') ? 'lift' : k; };
  let changes = 0;
  steps.forEach((s, i) => {
    if (!/^(At the top, )?(lift|lower it|stand it|lay it|put it back|tip it|turn it upside|keep lifting|now hold)/i.test(s) || /that end/.test(s)) return;
    changes++;
    assert.notEqual(kind(p[marks[i]]), kind(p[marks[i] + 1]), `${s} @${marks[i]}: ${all}`);
  });
  if (name !== 'box round a corner') assert.ok(changes >= 1, 'no change of hold to check: ' + all);
  // describe() without marks says the same
  assert.deepEqual(describe(r.before, p, sc.spot, d, sc), steps);
});
test('step marks: a hand-made route (lift an end, turn while lifted, set down)', () => {
  const P = (yaw, pitch, x) => ({ hold: 1, yaw, pitch, x, y: 0 }); // hold 1: upright, its length is what gets lifted
  const path = [P(0, 0, 0), P(0, 0, 30), P(0, 0.6, 60), P(0.8, 0.6, 90), P(1.57, 0.6, 120), P(1.57, 0, 150), P(1.57, 0, 180)], marks = [];
  const steps = describe(null, path, 'the door', [200, 80, 75], null, marks);
  assert.match(steps[1], /^Lift the front end/); assert.match(steps[2], /^Turn it about 90°/); assert.match(steps[3], /^Put it back down/);
  // lifting begins at pose 1 (the last one flat), the turn at pose 2 (the first lifted), setting down at pose 4
  assert.deepEqual(marks, [0, 1, 2, 4, 6], steps.join(' / '));
});
