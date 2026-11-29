// Lengths as people type them. Everything inside is metres; a field keeps the metres it was given, so
// switching units never drifts.
const UNIT = { m: 1, cm: 0.01, mm: 0.001, in: 0.0254, ft: 0.3048 };
const NUM = String.raw`(\d+(?:[.,]\d+)?|[.,]\d+)`;
const n = (s) => parseFloat(s.replace(',', '.'));
// "4.37", "4,37 m", "180cm", `8'6"`, "8 ft 6 in", "8'6", `34 1/2"`. A bare number is in `unit`. NaN if unreadable.
export function parseLen(text, unit) {
  let s = String(text).trim().toLowerCase().replace(/[′’]/g, "'").replace(/[″”“]/g, '"').replace(/''/g, '"');
  let m = s.match(new RegExp(`^${NUM}\\s*(?:'|ft|feet|foot)\\s*(?:${NUM}(?:\\s+(\\d+)/(\\d+))?\\s*(?:"|in|inch|inches)?)?$`));
  if (m) return m[4] === '0' ? NaN : n(m[1]) * 0.3048 + ((m[2] ? n(m[2]) : 0) + (m[3] ? +m[3] / +m[4] : 0)) * 0.0254;
  m = s.match(/^(\d+)\s+(\d+)\/(\d+)\s*(?:"|in|inch|inches)?$/);
  if (m) return m[3] === '0' || (unit !== 'in' && !/["n]|inch/.test(s)) ? NaN : (+m[1] + m[2] / m[3]) * 0.0254;
  m = s.match(new RegExp(`^${NUM}\\s*(m|cm|mm|metres?|meters?|"|in|inch|inches)?$`));
  if (!m) return NaN;
  const u = !m[2] ? unit : m[2] === '"' || m[2].startsWith('in') ? 'in' : m[2].startsWith('me') ? 'm' : m[2];
  return n(m[1]) * UNIT[u];
}
// What a field shows: enough digits to recognise the number, not a conversion tail.
export function showLen(m, unit) {
  if (unit === 'ft') {
    const inches = Math.round(m / 0.0254 * 4) / 4, ft = Math.floor(inches / 12 + 1e-9), rest = +(inches - 12 * ft).toFixed(2);
    return ft ? (rest ? `${ft}' ${rest}"` : `${ft}'`) : `${rest}"`;
  }
  return String(+(m / UNIT[unit]).toFixed({ m: 3, cm: 1, in: 2 }[unit]));
}
// The same length inside a sentence. dir: 1 rounds up (widths you need), -1 down (room to spare), 0 to the nearest.
export function sayLen(m, unit, dir = 0) {
  const round = (x) => (dir > 0 ? Math.ceil(x - 1e-6) : dir < 0 ? Math.floor(x + 1e-6) : Math.round(x));
  if (unit === 'm') return m < 0.995 ? `${round(m * 100)} cm` : `${(round(m * 100) / 100).toFixed(2)} m`;
  if (unit === 'cm') return `${round(m * 100)} cm`;
  if (unit === 'in') return `${round(m / 0.0254 * 2) / 2} in`;
  const i = round(m / 0.0254), ft = Math.floor(i / 12);
  return ft ? `${ft} ft${i % 12 ? ` ${i % 12} in` : ''}` : `${i} in`;
}
