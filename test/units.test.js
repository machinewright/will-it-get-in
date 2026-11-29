import test from 'node:test'; import assert from 'node:assert/strict';
import { parseLen, showLen, sayLen } from '../ui/units.js';
const eq = (t, u, m) => assert.ok(Math.abs(parseLen(t, u) - m) < 1e-9, `${t} (${u}) -> ${parseLen(t, u)}, not ${m}`);
test('lengths as typed', () => {
  eq('4.37', 'm', 4.37); eq('4,37', 'm', 4.37); eq(' 180 cm', 'm', 1.8); eq('82', 'cm', 0.82); eq('32', 'in', 0.8128); eq('900mm', 'cm', 0.9);
  eq('2 metres', 'cm', 2); eq('8.5', 'ft', 2.5908); eq(`8'6"`, 'ft', 2.5908); eq('8 ft 6 in', 'm', 2.5908); eq("8' 6", 'ft', 2.5908); eq('8’6”', 'cm', 2.5908);
  eq('8 ft', 'ft', 2.4384); eq('34 1/2"', 'cm', 0.8763); eq('34 1/2', 'in', 0.8763); eq(`2' 10 1/2"`, 'ft', 0.8763); eq('0', 'm', 0); eq('6"', 'ft', 0.1524); eq('.5', 'm', 0.5);
  for (const [t, u] of [['', 'm'], ['abc', 'm'], ['-3', 'm'], ['1.2.3', 'm'], ['34 1/2', 'cm'], ['1 1/0"', 'in'], ['4 kg', 'm'], ['1,250.5', 'cm'], ['1e3', 'cm']]) assert.ok(Number.isNaN(parseLen(t, u)), t);
});
test('what a field shows reads back as (nearly) the same length', () => {
  for (const [u, tol] of [['m', 0.0005], ['cm', 0.0005], ['in', 0.0002], ['ft', 0.0032]]) for (let m = 0; m < 12; m += 0.0137)
    assert.ok(Math.abs(parseLen(showLen(m, u), u) - m) <= tol + 1e-9, `${m} ${u}: ${showLen(m, u)}`);
  assert.equal(showLen(2.5908, 'ft'), `8' 6"`); assert.equal(showLen(0.3047, 'ft'), `1'`); assert.equal(sayLen(2.4384, 'ft'), '8 ft'); assert.equal(sayLen(0.82, 'm'), '82 cm');
});
test('widths needed are never rounded down, room to spare never up', () => {
  for (const u of ['m', 'cm', 'in', 'ft']) for (let m = 0.01; m < 4; m += 0.00137) {
    assert.ok(parseLen(sayLen(m, u, 1), u) >= m - 1e-6, `${m} ${u}`); assert.ok(parseLen(sayLen(m, u, -1), u) <= m + 1e-6, `${m} ${u}`);
  }
});
