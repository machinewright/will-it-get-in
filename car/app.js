import '../ui/print.js';
import { makeForm } from '../ui/form.js';
import { makeRunner, noRoute, widenUntilOk } from '../ui/runner.js';
import { makePage, $, say, sayMore, offer, times, tidyError, clashes } from '../ui/page.js';
import { CARS, CAR_IDS } from '../ui/cars.js';
import * as P from '../ui/plan.js';
const D = self.DriveIn, runner = makeRunner('worker.js');

const applyPreset = () => { const p = CARS[$('preset').value]; $('presetNote').textContent = p ? p.note : ''; if (p) for (const [id, k] of CAR_IDS) form.set(id, p[k]); };
const applyKind = () => { const drive = $('sKind').value === 'drive'; document.querySelectorAll('.garageOnly').forEach((e) => { e.hidden = drive; }); };
const form = makeForm($('form'), { key: 'car', units: ['m', 'ft'], onEdit(el, wrong) {
  if (wrong) { job++; runner.cancel(); last = null; page.clear(); say('bad', wrong); return; }
  if (el.id === 'preset') { applyPreset(); form.save(); }
  else if (CAR_IDS.some(([id]) => id === el.id)) { $('preset').value = ''; $('presetNote').textContent = ''; form.save(); }
  applyKind(); stale(el.id === 'units');
} });

function read() {
  const n = form.val, drive = $('sKind').value === 'drive';
  return { car: { length: n('cL'), width: n('cW'), wheelbase: n('cB'), frontOverhang: n('cF'), turningCircle: n('cD') },
    // a driveway or yard behind a gateway: plenty of room behind it; the car just has to get wholly through
    scene: { laneWidth: n('sW'), opening: n('sG'), spaceLeft: drive ? 30 : n('sSL'), spaceRight: drive ? 30 : n('sSR'), garageDepth: drive ? 12 : n('sD') },
    margin: n('sM'), approach: $('sA').value, drive };
}
const attempt = (f) => { try { return f(); } catch { return null; } };

// --- pictures ---
function boxFor(input, sc, poses, car) {
  const pts = poses ? poses.flatMap((p) => D.bodyAt(car, p.x, p.y, p.th)) : [], side = input.drive ? 2.2 : 1.2;
  const xs = pts.map((p) => p[0]).concat(input.drive ? [sc.ox - side, sc.ox + sc.g + side] : [sc.xi0 - side, sc.xi1 + side]);
  if (!poses) xs.push(sc.cx - 3.5, sc.cx + 3.5);
  const y0 = input.drive ? Math.min(-sc.t - 3, ...pts.map((p) => p[1])) - 0.6 : -sc.t - sc.d - 0.5;
  return { x0: Math.min(...xs) - 0.4, x1: Math.max(...xs) + 0.4, y0, y1: sc.w + 0.5 };
}
function scenery({ ctx, w }, V, input, sc, letters) {
  P.walls(ctx, V, sc.obstacles);
  const roomY = input.drive ? V.Y(-sc.t - 2) : V.Y(-sc.t - sc.d / 2);
  if (letters) {
    const x = V.X(sc.ox - Math.min(1.6, (sc.ox - V.x0) / 2));
    P.dim(ctx, x, V.Y(sc.w), x, V.Y(0), 'A');
    P.dim(ctx, V.X(sc.ox), V.Y(0) - 13, V.X(sc.ox + sc.g), V.Y(0) - 13, 'B', { side: -1 });
    if (!input.drive) {
      const y = V.Y(-sc.t) + 16, y2 = V.Y(-sc.t - sc.d);
      if (sc.ox - sc.xi0 > 0.02) P.dim(ctx, V.X(sc.xi0), y, V.X(sc.ox), y, 'C');
      if (sc.xi1 - sc.ox - sc.g > 0.02) P.dim(ctx, V.X(sc.ox + sc.g), y, V.X(sc.xi1), y, 'D');
      P.dim(ctx, V.X(sc.cx), V.Y(-sc.t), V.X(sc.cx), y2, 'E');
    }
    P.text(ctx, input.drive ? 'driveway or yard' : '', V.X(sc.cx), roomY);
  }
  P.text(ctx, 'lane', w - 14, V.Y(sc.w) + 16, { align: 'right' });
}
function drawPlan(g) {
  const input = read(), sc = form.ok() && attempt(() => D.makeScene(input.scene));
  if (!sc) { P.text(g.ctx, 'Enter every measurement to see the plan', g.w / 2, g.h / 2); return; }
  const V = P.fit(boxFor(input, sc), g.w, g.h), c = attempt(() => D.makeCar(input.car));
  scenery(g, V, input, sc, true);
  // the car, for scale, waiting in the lane
  if (c) P.outline(g.ctx, V, D.bodyAt(c, input.approach === 'right' ? sc.cx - 1.2 : sc.cx + 1.2, sc.w / 2, input.approach === 'right' ? Math.PI : 0), P.C.main, [5, 4]);
}
function drawFrame(g, r, i) {
  const V = P.fit(boxFor(r.input, r.sc, r.poses, r.car), g.w, g.h);
  scenery(g, V, r.input, r.sc, false);
  r.sized ??= P.sweep($('cv'), V, r.poses.map((p) => ({ pts: D.bodyAt(r.car, p.x, p.y, p.th), color: P.C.main })));
  r.sized(g.ctx, g.w, g.h);
  for (const j of r.marks) { const p = r.poses[j]; P.outline(g.ctx, V, D.bodyAt(r.car, p.x, p.y, p.th), 'rgba(47,95,208,.45)', [4, 4]); }
  const p = r.poses[i], next = r.poses[Math.min(i + 1, r.poses.length - 1)];
  P.car(g.ctx, V, r.car, p, next.k);
}
function drawVehicle(canvas) {
  const c = attempt(() => D.makeCar(read().car)); if (!c || !form.ok()) return;
  const f = c.B + c.F, r = -c.rearOverhang, w = c.W / 2, wh = (x) => [-1, 1].map((s) => ({ pts: [[x - 0.3, s * (w - 0.08) - 0.1], [x + 0.3, s * (w - 0.08) - 0.1], [x + 0.3, s * (w - 0.08) + 0.1], [x - 0.3, s * (w - 0.08) + 0.1]], color: P.C.mainDark }));
  P.vehicle(canvas, { parts: [{ pts: [[r, -w], [f, -w], [f, w], [r, w]], color: '#b9cbf3' }, ...wh(0), ...wh(c.B)],
    spans: [{ a: r, b: f, n: '1', row: 1 }, { a: 0, b: c.B, n: '3', row: -1 }, { a: c.B, b: f, n: '4', row: -1 }], widths: [{ at: 'back', from: -w, to: w, n: '2' }] });
}
const page = makePage({ drawPlan, drawFrame, drawVehicle });

// --- searching: several grid offsets, forwards from the lane and backwards from parked inside (better for tight
// openings); some insist on 0.6 m of travel between switches, so they find routes a driver can follow where they exist.
const JOBS = [{ backward: true, offset: [0, 0, 0] }, { backward: true, offset: [0.5, 0.5, 0.5], minRun: 0.6 }, { backward: false, offset: [0, 0, 0], minRun: 0.6 },
  { backward: true, offset: [0.5, 0.5, 0.5] }, { backward: false, offset: [0, 0, 0] }, { backward: false, offset: [0.5, 0.5, 0.5] }];
const tiny = (r) => r.segs.slice(1).filter((s) => s.s < 0.5).length;
async function search(input) {
  const sym = Math.abs(input.scene.spaceLeft - input.scene.spaceRight) < 1e-9;
  const sides = input.approach === 'either' ? (sym ? ['left'] : ['left', 'right']) : [input.approach];
  const res = await runner.run(sides.flatMap((approach) => JOBS.map((j) => ({ car: input.car, scene: input.scene, margin: input.margin, approach, ...j }))));
  // routes without moves under half a metre first, then fewest switches, then shortest
  return res.filter((r) => r.ok).sort((a, b) => (tiny(a) > 0) - (tiny(b) > 0) || a.shunts - b.shunts || a.cost - b.cost)[0] ?? noRoute(res);
}

// --- words ---
const fmt = (m) => (form.unit() === 'm' && m >= 0.995 ? `${m.toFixed(1)} m` : form.say(m));
const fmtW = (m, dir = 0) => (form.unit() === 'm' ? `${(dir > 0 ? Math.ceil(m * 100 - 1e-6) / 100 : dir < 0 ? Math.floor(m * 100 + 1e-6) / 100 : m).toFixed(2)} m` : form.say(m, dir));
function wheel(k, R) { const f = Math.round(k * R * 2) / 2; return f === 0 ? 'steering wheel straight' : `steering wheel turned ${Math.abs(f) === 1 ? 'fully' : 'halfway'} ${f > 0 ? 'left' : 'right'}`; }
const turned = (s) => (Math.abs(s.k) > 1e-9 ? `, turning the car through ${Math.round(s.s * Math.abs(s.k) * 180 / Math.PI)}°` : '');
const PIECE = 0.06, count = (s) => Math.max(1, Math.ceil(s.s / PIECE), Math.ceil(Math.abs(s.k) * s.s / 0.25)); // frames per move, as in D.segPoses
function describe(car, scene, start, segs) {
  const out = [], [x, y, th] = start, fwd = Math.cos(th) > 0, sgn = fwd ? 1 : -1, side = y - car.W / 2;
  const hasLead = segs[0].k === 0 && segs[0].dir > 0, lead = hasLead ? segs[0] : { dir: 1, k: 0, s: 0 }, rest = hasLead ? segs.slice(1) : segs;
  const [x1] = D.advance(x, y, th, lead.s, 0);
  // landmark: whichever bumper is closest to either side of the opening when the manoeuvre starts
  const u = (v) => sgn * v, edges = [scene.ox, scene.ox + scene.g].map(u).sort((a, b) => a - b);
  let best = null;
  for (const [bn, bu] of [['front bumper', u(x1) + car.B + car.F], ['back bumper', u(x1) - car.rearOverhang]])
    for (const [en, eu] of [['the near side of the opening', edges[0]], ['the far side of the opening', edges[1]]]) { const d = bu - eu; if (!best || Math.abs(d) < Math.abs(best.d)) best = { bn, en, d }; }
  const rel = Math.abs(best.d) < 0.1 ? 'level with' : best.d > 0 ? `${fmt(best.d)} past` : `${fmt(-best.d)} short of`;
  let idx = hasLead ? count(lead) : 0;
  out.push({ text: `Come along the lane ${fwd ? 'from the left' : 'from the right'}, about ${fmt(side)} from the garage side, and stop when your ${best.bn} is ${rel} ${best.en}.`, from: 0 });
  rest.forEach((s, q) => {
    out.push({ text: `${s.dir > 0 ? 'Drive forward' : 'Reverse'} about ${fmt(s.s)} with the ${wheel(s.k, car.R)}${turned(s)}${q === rest.length - 1 ? '. You’re in.' : '.'}`, from: idx });
    idx += count(s);
  });
  return out;
}
function fail(input, r, triedWidth) {
  if (r.error) { say('bad', 'Those numbers don’t work together', r.error); return; }
  if (triedWidth) { say('bad', `No way found, even with an opening ${fmtW(triedWidth)} wide`, 'So the opening may not be what limits it. It isn’t a proof that nobody could do it.'); return; }
  const { car: c, scene: s, margin: m } = input, w = c.width + 2 * m;
  const why = clashes([['The lane', s.laneWidth, w, 'the car with that gap on both sides'], ['The opening', s.opening, w, 'the car with that gap on both sides'],
    ], fmtW) || (!input.drive && s.garageDepth < c.length + m ? `Parked straight, the car with that gap behind it needs ${fmtW(c.length + m, 1)} of depth; the garage has ${fmtW(s.garageDepth, -1)}.` : '');
  if (why) {
    say('bad', 'No way found to get it in', why);
    // only the opening is plainly too narrow: a wider one may cure it
    if (s.laneWidth >= w - 1e-9 && (input.drive || s.garageDepth >= c.length + m)) offer('How wide would the opening need to be?', () => widen(input));
  } else if (r.reason === 'start') say('bad', 'No way found to line the car up in the lane', 'Not with that gap on both sides.');
  else {
    if (r.reason === 'garage') say('bad', 'No way found to park it inside', 'Parked straight, it comes too close to something for that gap. Check the widths, the room beside the opening and the depth.');
    else if (r.reason === 'cap') say('bad', 'No way found before the search gave up', 'It reached its size limit before finishing, so this is a weaker no.');
    else say('bad', 'No way found to get it in', 'Not with that gap all round. That isn’t a proof that nobody could do it.');
    offer('How wide would the opening need to be?', () => widen(input));
  }
}
function show(input, r, widenedTo, plain) {
  const car = D.makeCar(input.car), sc = D.makeScene(input.scene), segs = r.segs.map((s) => ({ ...s }));
  let start = r.start; // show the last 2.5 m before the first manoeuvre, not the whole lane
  if (segs[0].k === 0 && segs[0].s > 2.5) { start = D.advance(...start, segs[0].dir * (segs[0].s - 2.5), 0); segs[0].s = 2.5; }
  const n = r.shunts, how = segs.at(-1).dir > 0 ? 'forwards' : 'in reverse', poses = D.segPoses(start, segs, PIECE), steps = describe(car, sc, start, segs);
  say('good', widenedTo ? `It would get in with an opening ${fmtW(widenedTo, 1)} wide` : 'Yes, it gets in',
    n === 0 ? `${how === 'forwards' ? 'Forwards' : 'In reverse'}, in one go.` : `${how === 'forwards' ? 'Nose first' : 'Back first'}, switching between forward and reverse ${times(n)}.`);
  if (widenedTo) sayMore(plain ? 'That is the narrowest opening tried at which a way without centimetre-work was found (no move under half a metre, fewer than five switches). It is not a proven narrowest: allow more before you build.'
    : 'No easier way was found up to a metre wider. That is the narrowest opening tried at which any way was found, not a proven narrowest.');
  if (widenedTo && input.grew) sayMore('That is wider than the garage is inside now: the garage would have to be at least as wide as its opening.');
  const t = tiny(r);
  if (t || n >= 5) sayMore(`Very tight: ${t ? `${t === 1 ? 'one move is' : t + ' moves are'} shorter than half a metre` : `that’s ${n} switches`}, which takes centimetre-accurate driving. Real life needs more room: try a bigger gap to keep (say ${fmt(0.15)}) to see a more forgiving way, if there is one.`);
  page.show({ input, car, sc, poses, marks: steps.map((s) => Math.min(s.from, poses.length - 1)).concat(poses.length - 1) }, poses.length, steps);
  $('note').textContent = `This is for a car ${fmtW(car.W)} wide, the width you entered. Mirrors aren’t modelled: fold them, and if they still stick out further, check again with the width over the folded mirrors.`;
}

let job = 0, asked = false, last = null;
function stale(unitsOnly) {
  if (unitsOnly && last) { last(); page.idle(); return; } // same lengths: only the words change
  job++; runner.cancel(); last = null; page.clear();
  say('', 'Numbers changed', 'Press Check for a new answer.');
}
async function check() {
  const id = ++job; runner.cancel(); last = null; page.clear();
  const bad = form.problem(); if (bad) { say('bad', bad); return; }
  const input = read();
  try { D.makeCar(input.car); } catch (e) { fail(input, { error: tidyError(e) }); if (asked) page.bring(); return; }
  say('', 'Working it out…', 'Usually a few seconds.');
  if (asked) page.bring();
  const r = await search(input);
  if (id !== job) return;
  last = () => (r.ok ? show(input, r) : fail(input, r)); last();
}
// "How wide would the opening need to be?": halve between a width with no way found and one that worked (whole cm).
// The opening grows equally on both sides; the garage inside stays as it is unless the opening outgrows it. We report
// a width that worked, not a proven narrowest one.
function widened(input, g) {
  const s = input.scene, d = (g - s.opening) / 2;
  return { ...input, grew: !input.drive && d > Math.min(s.spaceLeft, s.spaceRight) + 1e-9, scene: { ...s, opening: g, openingX: -d, spaceLeft: Math.max(0, s.spaceLeft - d), spaceRight: Math.max(0, s.spaceRight - d) } };
}
// First look for a width with a way that is easy to drive (no move under half a metre, fewer than five switches); only
// if there is none within a metre, settle for any way at all.
const easy = (r) => r.ok && tiny(r) === 0 && r.shunts < 5;
async function widen(input) {
  const id = ++job; last = null; page.clear(); say('', 'Trying wider openings…', 'This can take a minute.');
  const lo = input.scene.opening, his = [Math.round((lo + 1) * 100) / 100];
  const probe = (good) => async (g) => {
    say('', 'Trying wider openings…', `Now ${fmtW(g)}.`);
    const r = await search(widened(input, g));
    return id !== job ? null : good(r) ? r : { ...r, ok: false };
  };
  let w = await widenUntilOk(lo, his, 0.015, probe(easy)), plain = true;
  if (w && !w.ok && !w.result.error) { plain = false; w = await widenUntilOk(lo, his, 0.015, probe((r) => r.ok)); }
  if (!w || id !== job) return;
  last = w.ok ? () => show(widened(input, w.width), w.result, w.width, plain) : () => fail(input, w.result, w.tried); last();
}
$('form').addEventListener('submit', (e) => { e.preventDefault(); asked = true; check(); });
$('share').addEventListener('click', () => form.share($('share')));
if (form.restored) { const p = CARS[$('preset').value]; $('presetNote').textContent = p ? p.note : ''; } else applyPreset();
applyKind(); check();
