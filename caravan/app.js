import '../ui/print.js';
import { makeForm } from '../ui/form.js';
import { makeRunner, noRoute, widenUntilOk } from '../ui/runner.js';
import { makePage, $, say, sayMore, offer, times, tidyError, clashes } from '../ui/page.js';
import { CARS, CAR_IDS } from '../ui/cars.js';
import * as P from '../ui/plan.js';
const D = self.DriveIn, T = self.Trailer, runner = makeRunner('worker.js');

// Typical caravan sizes, not particular models: overall length, width, hitch to axle, hitch to body.
const VANS = { s: { L: 5.6, W: 2.15, A: 4.1, F: 1.0 }, m: { L: 6.6, W: 2.2, A: 4.7, F: 1.1 }, l: { L: 7.4, W: 2.3, A: 5.2, F: 1.2 } };
const VAN_IDS = [['tL', 'L'], ['tW', 'W'], ['tA', 'A'], ['tF', 'F']];
const noteCar = () => { const p = CARS[$('preset').value]; $('presetNote').textContent = p ? p.note : ''; };
const applyCar = () => { const p = CARS[$('preset').value]; noteCar(); if (p) for (const [id, k] of CAR_IDS) form.set(id, p[k]); };
const applyVan = () => { const p = VANS[$('cpreset').value]; if (p) for (const [id, k] of VAN_IDS) form.set(id, p[k]); };
const form = makeForm($('form'), { key: 'caravan', units: ['m', 'ft'], onEdit(el, wrong) {
  if (wrong) { job++; runner.cancel(); last = null; page.clear(); say('bad', wrong); return; }
  if (el.id === 'preset') applyCar(); else if (el.id === 'cpreset') applyVan();
  else if (CAR_IDS.some(([id]) => id === el.id)) { $('preset').value = ''; noteCar(); }
  else if (VAN_IDS.some(([id]) => id === el.id)) $('cpreset').value = '';
  form.save(); stale(el.id === 'units');
} });
function read() {
  const n = form.val, car = { length: n('cL'), width: n('cW'), wheelbase: n('cB'), frontOverhang: n('cF'), turningCircle: n('cD') };
  return { rig: { car, hitch: car.length - car.wheelbase - car.frontOverhang + n('cT'),
      trailer: { axleToHitch: n('tA'), bodyLength: n('tL') - n('tF'), axleToRear: n('tL') - n('tA'), width: n('tW') } },
    scene: { laneWidth: n('sW'), opening: n('sG'), spaceLeft: n('sSL'), spaceRight: n('sSR'), garageDepth: n('sD') }, approach: $('sA').value };
}
const attempt = (f) => { try { return f(); } catch { return null; } };

// --- pictures ---
const PIECE = 0.08;
const bodies = (rig, p) => [D.bodyAt(rig.car, p[0], p[1], p[2]), T.trailerAt(rig, ...p)];
function boxFor(sc, poses, rig) {
  const pts = poses ? poses.flatMap((q) => bodies(rig, q.p).flat()) : [];
  const xs = pts.map((p) => p[0]).concat(poses ? [sc.ox - 1.5, sc.ox + sc.g + 1.5] : [sc.cx - 7, sc.cx + 7]);
  return { x0: Math.min(...xs) - 0.4, x1: Math.max(...xs) + 0.4, y0: -sc.t - Math.min(sc.d, 12) - 0.5, y1: sc.w + 0.5 };
}
function scenery({ ctx, w }, V, sc, letters) {
  P.walls(ctx, V, sc.obstacles);
  if (letters) {
    const x = V.X(sc.ox - 2.5), y = V.Y(-sc.t) + 16;
    P.dim(ctx, x, V.Y(sc.w), x, V.Y(0), 'A');
    P.dim(ctx, V.X(sc.ox), V.Y(0) - 13, V.X(sc.ox + sc.g), V.Y(0) - 13, 'B', { side: -1 });
    if (sc.ox - sc.xi0 > 0.02) P.dim(ctx, V.X(sc.xi0), y, V.X(sc.ox), y, 'C');
    if (sc.xi1 - sc.ox - sc.g > 0.02) P.dim(ctx, V.X(sc.ox + sc.g), y, V.X(sc.xi1), y, 'D');
    P.dim(ctx, V.X(sc.cx), V.Y(-sc.t), V.X(sc.cx), V.Y(-sc.t - Math.min(sc.d, 12)), 'E');
  }
  P.text(ctx, 'lane', w - 14, V.Y(sc.w) + 16, { align: 'right' });
}
function drawPlan(g) {
  const sc = form.ok() && attempt(() => D.makeScene(read().scene));
  if (!sc) { P.text(g.ctx, 'Enter every measurement to see the plan', g.w / 2, g.h / 2); return; }
  scenery(g, P.fit(boxFor(sc), g.w, g.h), sc, true);
}
function drawFrame(g, r, i) {
  const V = P.fit(boxFor(r.sc, r.poses, r.rig), g.w, g.h), { ctx } = g;
  scenery(g, V, r.sc, false);
  r.sized ??= P.sweep($('cv'), V, r.poses.flatMap((q) => { const [c, t] = bodies(r.rig, q.p); return [{ pts: t, color: P.C.tow }, { pts: c, color: P.C.main }]; }));
  r.sized(ctx, g.w, g.h);
  for (const j of r.marks) { const [c, t] = bodies(r.rig, r.poses[j].p); P.outline(ctx, V, c, 'rgba(47,95,208,.4)', [4, 4]); P.outline(ctx, V, t, 'rgba(138,86,20,.5)', [4, 4]); }
  const { p } = r.poses[i], k = r.poses[Math.min(i + 1, r.poses.length - 1)].k;
  P.fill(ctx, V, bodies(r.rig, p)[1], P.C.tow);
  P.car(ctx, V, r.rig.car, { x: p[0], y: p[1], th: p[2] }, k);
  if (r.was) { // a gateway wider than today's: two marks where its sides are now
    const d = (r.sc.g - r.was) / 2, { ox, t } = r.sc;
    for (const x of [ox + d, ox + r.sc.g - d]) { ctx.beginPath(); ctx.moveTo(V.X(x), V.Y(-t - 1.5)); ctx.lineTo(V.X(x), V.Y(1.2)); ctx.setLineDash([5, 3]); ctx.strokeStyle = "#d6336c"; ctx.lineWidth = 2; ctx.stroke(); ctx.setLineDash([]); }
  }
  if (r.stop > 0 && i < r.stop) { const t = bodies(r.rig, r.poses[r.stop].p)[1][4]; P.text(ctx, 'stop here', V.X(t[0]), V.Y(t[1]) - 12, { color: P.C.towDark, weight: 600, size: 13 }); }
}
function drawVehicle(canvas) {
  const rig = form.ok() && attempt(() => T.makeRig(read().rig)); if (!rig) return;
  const c = rig.car, f = c.B + c.F, r = -c.rearOverhang, w = c.W / 2, hx = -rig.c, ax = hx - rig.Lt, n = form.val, back = hx - n('tL'), front = hx - n('tF'), tw = n('tW') / 2;
  const wh = (x, y) => [-1, 1].map((s) => ({ pts: [[x - 0.3, s * y - 0.1], [x + 0.3, s * y - 0.1], [x + 0.3, s * y + 0.1], [x - 0.3, s * y + 0.1]], color: P.C.mainDark }));
  P.vehicle(canvas, { parts: [{ pts: rig.poly.map(([a, b]) => [a + ax, b]), color: '#f0d5ad' }, { pts: [[r, -w], [f, -w], [f, w], [r, w]], color: '#b9cbf3' }, ...wh(0, w - 0.08), ...wh(c.B, w - 0.08), ...wh(ax, tw - 0.08)],
    spans: [{ a: r, b: f, n: '1', row: 1 }, { a: 0, b: c.B, n: '3', row: -1 }, { a: c.B, b: f, n: '4', row: -1 }, { a: back, b: hx, n: '7', row: 1 }, { a: ax, b: hx, n: '9', row: -1 }, { a: front, b: hx, n: '10', row: -2 }],
    widths: [{ at: 'front', from: -w, to: w, n: '2' }, { at: 'back', from: -tw, to: tw, n: '8' }] });
}
const page = makePage({ drawPlan, drawFrame, drawVehicle });

// --- searching ---
const OFFSETS = [[0, 0, 0, 0], [0.5, 0.5, 0.5, 0.5]];
// moves under half a metre after the approach (the approach itself is a smooth steering path)
const tinyMoves = r => { const f = r.segs.findIndex(g => g.dir < 0); if (f < 0) return 0; const g2 = []; for (const g of r.segs.slice(f)) { const l = g2.at(-1); if (l && l.dir === g.dir) l.s += g.s; else g2.push({ ...g }); } return g2.filter(g => g.s < 0.5).length; };
async function search(input, gap, grace = 3000, quiet = false) {
  const s = input.scene, sym = Math.abs(s.spaceLeft - s.spaceRight) < 1e-9;
  // a symmetric drive: approaching from the right is the mirror image, but the grids differ, so both still help
  const sides = input.approach === 'either' ? ['left', 'right'] : [input.approach];
  const jobs = sides.flatMap((approach) => OFFSETS.map((offset) => ({ rig: input.rig, scene: s, margin: gap, approach, offset })));
  if (sym && input.approach === 'either') jobs.splice(3, 1); // three searches are enough for a symmetric drive
  // once one search has a route, the others get a few seconds more (some would grind on to their cap)
  const res = await runner.run(jobs, { grace, onProgress: quiet ? undefined : (d, n) => say('', 'Working it out…', `Trying with ${fmtGap(gap)} to spare all round (${d} of ${n} searches done).`) });
  return res.filter((r) => r.ok).sort((a, b) => (tinyMoves(a) > 0) - (tinyMoves(b) > 0) || a.shunts - b.shunts || a.cost - b.cost)[0] ?? noRoute(res);
}

// --- words ---
const fmtGap = (m) => (form.unit() === 'm' ? `${Math.round(m * 100)} cm` : `${Math.round(m / 0.0254)} in`);
const fmt = (m) => (form.unit() !== 'm' ? form.say(m) : m < 0.95 ? `${Math.round(m * 10) * 10} cm` : `${(Math.round(m * 2) / 2).toFixed(1).replace('.0', '')} m`);
function wheel(k, R) {
  const f = Math.round(k * R * 2) / 2;
  return f === 0 ? 'straight' : `${Math.abs(f) === 1 ? 'fully' : 'halfway'} ${f > 0 ? 'left' : 'right'}`;
}
// one step per switch between forward and reverse; within a step, the steering in order
function describe(rig, scene, start, segs) {
  const out = [], fwd = Math.cos(start[2]) > 0, sgn = fwd ? 1 : -1;
  let split = segs.findIndex(g => g.dir < 0); if (split < 0) split = segs.length;
  const lead = segs.slice(0, split), rest = segs.slice(split);
  let p1 = start;
  for (const g of lead) p1 = T.rigAdvance(rig, ...p1, g.dir * g.s, g.k);
  const side = Math.min(...D.bodyAt(rig.car, ...p1.slice(0, 3)).concat(T.trailerAt(rig, ...p1)).map(q => q[1]));
  const back = Math.min(...T.trailerAt(rig, ...p1).map(q => sgn * q[0]));
  const edges = [scene.ox, scene.ox + scene.g].map(v => sgn * v).sort((a, b) => a - b);
  let L = null;
  for (const [en, eu] of [['the near side of the gateway', edges[0]], ['the far side of the gateway', edges[1]]]) { const d = back - eu; if (!L || Math.abs(d) < Math.abs(L.d)) L = { en, d }; }
  const rel = Math.abs(L.d) < 0.1 ? 'level with' : L.d > 0 ? `${fmt(L.d)} past` : `${fmt(-L.d)} short of`;
  // angles at the stop, measured from the lane; positive = pointing away from the gateway side
  const dev = a => Math.round(sgn * Math.atan2(Math.sin(a - (fwd ? 0 : Math.PI)), Math.cos(a - (fwd ? 0 : Math.PI))) * 180 / Math.PI);
  const carA = dev(p1[2]), vanA = dev(p1[3]);
  const carT = Math.abs(carA) < 3 ? 'the car straight along the lane' : `the car's nose angled about ${Math.abs(carA)}° ${carA > 0 ? 'away from' : 'towards'} the gateway side`;
  const vanT = Math.abs(vanA) < 3 ? 'the caravan straight' : `the back of the caravan angled about ${Math.abs(vanA)}° ${vanA > 0 ? 'towards' : 'away from'} the gateway side`;
  const pose = Math.abs(carA) < 3 && Math.abs(vanA) < 3 ? 'with the caravan straight behind you'
    : `steering out a little and back as you go (as in the picture), so that you stop with ${carT} and ${vanT}`;
  const count = g => Math.max(1, Math.ceil(g.s / PIECE));
  if (!rest.length) return [{ text: `Drive it in forwards, ${fwd ? 'coming from the left' : 'coming from the right'}, along the path in the picture. The caravan ends up through the gateway nose first.`, from: 0 }];
  let idx = lead.reduce((a, g) => a + count(g), 0);
  out.push({ text: `Come along the lane ${fwd ? 'from the left' : 'from the right'}, about ${fmt(side)} from the gateway side, ${pose}. Stop when the back of the caravan is ${rel} ${L.en}.`, from: 0 });
  let idxPose = p1;
  for (let i = 0; i < rest.length;) {
    let j = i; while (j + 1 < rest.length && rest[j + 1].dir === rest[i].dir) j++;
    const grp = rest.slice(i, j + 1), n = grp.reduce((a, g) => a + count(g), 0), total = grp.reduce((a, g) => a + g.s, 0);
    const verb = rest[i].dir > 0 ? 'Pull forward' : 'Reverse';
    // which way the back of the caravan swings during each part, so a driver can check against what they see
    let q = idxPose;
    const how = grp.map(g => {
      const q2 = T.rigAdvance(rig, ...q, g.dir * g.s, g.k);
      // does the caravan turn clockwise or anticlockwise relative to the car? Seen by a driver facing forward,
      // its back end then goes to their left or right
      const rel = a => Math.atan2(Math.sin(a), Math.cos(a));
      const d = rel((q2[3] - q2[2]) - (q[3] - q[2])); q = q2;
      const swing = Math.abs(d) < 0.03 ? '' : ` (the back of the caravan goes to your ${d < 0 ? 'left' : 'right'})`;
      return `${fmt(g.s)} with the steering wheel ${wheel(g.k, rig.car.R)}${swing}`;
    }).join(', then ');
    idxPose = q;
    const body = grp.length === 1 ? `${verb} about ${how}` : `${verb} about ${fmt(total)}: ${how}`;
    out.push({ text: `${body}${j === rest.length - 1 ? '. The caravan is through the gateway.' : '.'}`, from: idx });
    idx += n; i = j + 1;
  }
  return out;
}

const ASK = 'How wide would the gateway need to be?';
function fail(r, input, tried) {
  if (r.error) { say('bad', 'Those numbers don’t work together', r.error); return; }
  if (tried) { say('bad', `No way found, even with a gateway ${form.say(tried)} wide`, 'So the gateway may not be what limits it: look at the lane’s width. It isn’t a proof that nobody could do it.'); return; }
  const s = input.scene, t = input.rig.trailer, w = Math.max(t.width, 0) + 0.1;
  const gate = ['The gateway', s.opening, w, 'the caravan with 5 cm each side'];
  // what a wider gateway can't cure is said alone; a gateway that is plainly too narrow still gets the offer below
  const fixed = clashes([['The lane', s.laneWidth, Math.max(w, input.rig.car.width + 0.1), 'the wider of car and caravan, with 5 cm each side,'],
    ['The drive’s length', s.garageDepth, t.bodyLength + 0.05, 'the caravan’s box with 5 cm behind it']], form.say);
  const why = [clashes([gate], form.say), fixed].filter(Boolean).join(' ');
  if (why) say('bad', 'No way found to get it in', why);
  else if (r.reason === 'start') say('bad', 'No way found to line the car and caravan up in the lane');
  else if (r.reason === 'garage') say('bad', 'No way found to place the caravan on the drive', 'Parked straight with 5 cm to spare, something is in the way. Check the gateway width, the room beside it and the drive length against the caravan’s width and length.');
  else if (r.reason === 'cap') say('bad', 'No way found before the searches gave up', 'Even with only 5 cm to spare. They reached their size limit before finishing, so this is a weaker no.');
  else say('bad', 'No way found to get it in', 'Even with only 5 cm to spare all round. A motor mover may still get it in.');
  if (!fixed && r.reason !== 'start') offer(ASK, () => widen(input));
}
function show(r, input, gap, widenedTo) {
  const rig = T.makeRig(input.rig), sc = D.makeScene(input.scene), all = T.rigPoses(rig, r.start, r.segs, PIECE);
  // picture and animation start shortly before the stop, not with the whole approach
  const first = r.segs.findIndex((s) => s.dir < 0);
  const stopAt = first < 0 ? 0 : r.segs.slice(0, first).reduce((n, s) => n + Math.max(1, Math.ceil(s.s / PIECE)), 0), cut = Math.max(0, stopAt - 40), poses = all.slice(cut);
  const dirs = r.segs.slice(first < 0 ? r.segs.length : first).map((s) => s.dir).filter((d, i, a) => i === 0 || d !== a[i - 1]);
  const pulls = dirs.slice(0, -1).filter((d) => d > 0).length;
  const how = dirs.at(-1) < 0 ? (pulls ? `You can reverse it in, pulling forward ${times(pulls)} to straighten up` : 'You can reverse it in, in one go')
    : `It goes in forwards${dirs.length ? `, switching between forward and reverse ${times(dirs.length)} on the way` : ''}`;
  if (widenedTo) say('good', `It would go in with a gateway ${form.say(widenedTo, 1)} wide`, `${how.replace('You can reverse it in', 'Reversed in').replace('It goes in', 'Going in')}, with at least ${fmtGap(gap)} to spare all round. That is ${form.say(widenedTo - input.was, 1)} wider than now, taken equally from both sides${input.grew ? ', and wider than the drive behind it is now: the drive would have to be at least as wide as the gateway' : ''}. It is a width that worked, not a proven narrowest.`);
  else if (gap >= 0.3) say('good', 'Yes, you can get it in', `${how}, with at least ${fmtGap(gap)} to spare all round.`);
  else if (gap >= 0.15) say('warn', 'Yes, but it’s tight', `${how}, with only ${fmtGap(gap)} to spare (no way was found with ${fmtGap(0.3)}).`);
  else say('bad', 'Probably not', `The only way found leaves just ${fmtGap(gap)} to spare all round (none with ${fmtGap(0.15)}), too little to steer a caravan by eye. A motor mover may get it in. The steps below show that way, for interest.`);
  if (!widenedTo && gap < 0.15) offer(ASK, () => widen(input));
  const t = tinyMoves(r);
  if (t && gap >= 0.15) sayMore(`${t === 1 ? 'One move is' : t + ' moves are'} shorter than half a metre, which takes careful inching.`);
  const steps = describe(rig, sc, r.start, r.segs).map((s) => ({ ...s, from: Math.max(0, s.from - cut) }));
  page.show({ rig, sc, was: widenedTo ? input.was : 0, poses, stop: stopAt - cut, marks: steps.slice(1).map((s) => Math.min(s.from, poses.length - 1)).concat(poses.length - 1) }, poses.length, steps);
  $('note').textContent = (widenedTo ? 'The two red dashed marks show where the gateway’s sides are today. ' : '') + 'Steering positions are for the car’s wheel. In real life you correct as you go: watch the caravan, not the numbers.';
}

let job = 0, asked = false, last = null;
function stale(unitsOnly) {
  if (unitsOnly && last) { last(); page.idle(); return; }
  job++; runner.cancel(); last = null; page.clear();
  say('', 'Numbers changed', 'Press Check for a new answer.');
}
async function check() {
  const id = ++job; runner.cancel(); last = null; page.clear();
  const bad = form.problem(); if (bad) { say('bad', bad); return; }
  const input = read();
  try { T.makeRig(input.rig); } catch (e) { fail({ error: tidyError(e) }); if (asked) page.bring(); return; }
  say('', 'Working it out…', 'This can take a minute.');
  if (asked) page.bring();
  // generous gaps first: the answer says how much room to spare there is, not just yes or no
  for (const gap of [0.3, 0.15, 0.05]) {
    const r = await search(input, gap);
    if (id !== job) return;
    if (r.ok) { last = () => show(r, input, gap); break; }
    last = () => fail(r, input);
    if (r.error) break;
  }
  last();
}
// "How wide would the gateway need to be?": a gateway through which a way was found with 15 cm to spare all round,
// the least this page calls doable by eye. The gateway grows equally on both sides; the drive behind it stays as it is
// unless the gateway outgrows it. Widths in steps of 5 cm; up to 5 m wider than now.
const WIDEN_GAP = 0.15;
function widened(input, g) {
  const s = input.scene, d = (g - s.opening) / 2;
  return { ...input, was: input.was ?? s.opening, grew: d > Math.min(s.spaceLeft, s.spaceRight) + 1e-9, scene: { ...s, opening: g, openingX: -d, spaceLeft: Math.max(0, s.spaceLeft - d), spaceRight: Math.max(0, s.spaceRight - d) } };
}
async function widen(input) {
  const id = ++job; last = null; page.clear(); say('', 'Trying wider gateways…', 'This can take a minute or two.');
  // nothing narrower than the caravan plus the gaps is worth trying
  const lo = Math.max(input.scene.opening, Math.ceil((input.rig.trailer.width + 2 * WIDEN_GAP) * 20 - 1e-6) / 20 - 0.05), up = (a) => Math.round((lo + a) * 100) / 100;
  const w = await widenUntilOk(lo, [up(0.5), up(1), up(2.5), up(5)], 0.05, async (g) => {
    say('', 'Trying wider gateways…', `Now ${form.say(g)}.`);
    const r = await search(widened(input, g), WIDEN_GAP, 0, true); // any way will do while narrowing down
    return id === job ? r : null;
  });
  if (!w || id !== job) return;
  if (!w.ok) { last = () => fail(w.result, input, w.tried); last(); return; }
  const wide = widened(input, w.width), r = await search(wide, WIDEN_GAP, 3000, true); // now the best way at that width
  if (id !== job) return;
  const best = r.ok ? r : w.result;
  last = () => show(best, wide, WIDEN_GAP, w.width); last();
}
$('form').addEventListener('submit', (e) => { e.preventDefault(); asked = true; check(); });
$('share').addEventListener('click', () => form.share($('share')));
if (!form.restored) { applyCar(); applyVan(); } else noteCar();
check();
