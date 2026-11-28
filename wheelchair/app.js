import { makeForm } from '../ui/form.js';
import { makeRunner, noRoute } from '../ui/runner.js';
import { makePage, $, say, sayMore, offer, times, tidyError } from '../ui/page.js';
import { makeInput, widened } from './model.js';
import * as P from '../ui/plan.js';
const D = self.DriveIn, M = self.Mobility, runner = makeRunner('worker.js');

// Example devices (metres). Not any particular model: people measure their own.
const TYPES = {
  manual: { kind: 'chair', L: 1.05, W: 0.66, Wf: 0.42, Lf: 0.35, A: 0.3, help: 'Manual wheelchair: drive wheels at the back. Width: across the push rims, plus your hands or elbows if they stick out further.' },
  rwd: { kind: 'chair', L: 1.15, W: 0.64, Wf: 0.45, Lf: 0.35, A: 0.35, help: 'Power chair with the drive wheels at the back.' },
  mwd: { kind: 'chair', L: 1.1, W: 0.64, Wf: 0.45, Lf: 0.35, A: 0.55, help: 'Power chair with the drive wheels in the middle (it turns round on the spot about the middle).' },
  fwd: { kind: 'chair', L: 1.15, W: 0.64, Wf: 0.45, Lf: 0.3, A: 0.8, help: 'Power chair with the drive wheels at the front (the back swings out when it turns).' },
  scooter: { kind: 'scooter', L: 1.25, W: 0.6, Wf: 0.4, Lf: 0.45, A: 0.2, X: 2.4, help: 'Mobility scooter: steered by the tiller, driven by the back wheels.' },
};
const DEV_IDS = [['dL', 'L'], ['dW', 'W'], ['dWf', 'Wf'], ['dLf', 'Lf'], ['dA', 'A'], ['dX', 'X']];
function applyType(fill) {
  const t = TYPES[$('dType').value];
  $('typeHelp').textContent = t.help;
  if (fill) for (const [id, k] of DEV_IDS) if (t[k] !== undefined) form.set(id, t[k]);
  document.querySelectorAll('.scooterOnly').forEach((e) => { e.hidden = t.kind !== 'scooter'; });
}
function applyPlace() {
  const corner = $('pKind').value === 'corner';
  document.querySelectorAll('.roomOnly').forEach((e) => { e.hidden = corner || (e.id === 'endLabel' && $('hEnd').value === 'on'); });
  $('gName').textContent = corner ? 'Hallway round the corner' : 'Doorway, clear width';
  $('gHint').textContent = corner ? 'Its width, wall to wall' : 'Door open: from the frame to the door';
}
// Until someone has put in their own chair, the answer is about the example: say so next to it.
let own = false;
const form = makeForm($('form'), { key: 'wheelchair', units: ['cm', 'in'], onEdit(el) {
  if (DEV_IDS.some(([id]) => id === el.id)) own = true;
  if (el.id === 'dType') { own = false; applyType(true); form.save(); }
  applyPlace(); stale(el.id === 'units');
} });
const isExample = () => { const t = TYPES[$('dType').value]; return !own && DEV_IDS.every(([id, k]) => t[k] === undefined || Math.abs(form.val(id) - t[k]) < 1e-9); };
function read() {
  const v = { kind: TYPES[$('dType').value].kind, place: $('pKind').value, from: $('hA').value, door: $('hDoor').value, end: $('hEnd').value };
  for (const id of ['dL', 'dW', 'dWf', 'dLf', 'dA', 'dX', 'hW', 'hG', 'hT', 'hSL', 'hSR', 'hD', 'hE', 'hM']) v[id] = form.val(id);
  return makeInput(v);
}
const attempt = (f) => { try { return f(); } catch { return null; } };

// --- pictures ---
const PIECE = 0.015, TURN = 0.04; // a frame per 1.5 cm or 2.3 degrees, so turns on the spot are smooth too
const framesOf = (start, segs) => D.segPoses(start, segs.flatMap((g) => { const n = Math.max(1, Math.ceil(g.s / PIECE), Math.ceil(Math.abs(g.k) * g.s / TURN)); return Array.from({ length: n }, () => ({ ...g, s: g.s / n })); }), 1e9);
function boxFor(input, sc, poses, dev) {
  const pts = poses ? poses.flatMap((p) => D.bodyAt(dev, p.x, p.y, p.th)) : [];
  const xs = pts.map((p) => p[0]).concat([Math.max(sc.xi0, sc.ox - 2) - 0.25, Math.min(sc.xi1, sc.ox + sc.g + 2) + 0.25]);
  if (!poses) xs.push(input.approach === 'left' ? sc.ox - 1.5 : sc.ox + sc.g + 1.5);
  return { x0: Math.min(...xs) - 0.1, x1: Math.max(...xs) + 0.1, y0: input.corner ? Math.min(-sc.t - 1.2, ...pts.map((p) => p[1])) - 0.15 : -sc.t - sc.d - 0.12, y1: sc.w + 0.14 };
}
function scenery({ ctx, w, h }, V, input, sc, letters) {
  // the room is modelled only as deep as the turn needs: that cut-off is not a wall unless the room really ends there
  const cut = !input.corner && form.val('hD') > sc.d + 1e-9;
  P.walls(ctx, V, sc.obstacles.filter((o, i) => i !== 5 || !cut));
  if (sc.door) P.fill(ctx, V, sc.obstacles.at(-1), P.C.door);
  const left = input.approach === 'left', dir = left ? -1 : 1, edge = left ? sc.ox : sc.ox + sc.g;
  if (letters) {
    const x = V.X(edge + dir * Math.min(0.9, Math.abs((left ? V.x0 : V.x1) - edge) / 2));
    P.dim(ctx, x, V.Y(sc.w), x, V.Y(0), 'A');
    P.dim(ctx, V.X(sc.ox), V.Y(0) - 12, V.X(sc.ox + sc.g), V.Y(0) - 12, 'B', { side: -1 });
    if (!input.corner) {
      const y = V.Y(-sc.t - sc.d * 0.62), x0 = Math.max(V.X(sc.xi0), 0), x1 = Math.min(V.X(sc.xi1), w);
      const a = [x0, V.X(sc.ox)], b = [V.X(sc.ox + sc.g), x1];
      P.dim(ctx, ...(left ? [a[0], y, a[1], y] : [b[0], y, b[1], y]), 'D');
      P.dim(ctx, ...(left ? [b[0], y, b[1], y] : [a[0], y, a[1], y]), 'E');
      P.dim(ctx, V.X(sc.cx), V.Y(-sc.t), V.X(sc.cx), Math.min(h, V.Y(-sc.t - sc.d)), 'F');
      const tx = left ? V.X(sc.ox) - 22 : V.X(sc.ox + sc.g) + 22; // the wall is dark: its thickness is drawn beside the tag
      P.tag(ctx, 'C', tx, (V.Y(0) + V.Y(-sc.t)) / 2);
      const end = left ? sc.laneEndRight : sc.laneEndLeft;
      if (end !== undefined) P.dim(ctx, V.X(left ? sc.ox + sc.g : sc.ox), V.Y(sc.w / 2), V.X(left ? sc.ox + sc.g + end : sc.ox - end), V.Y(sc.w / 2), 'G');
    }
    P.text(ctx, left ? 'you come in →' : '← you come in', left ? 12 : w - 12, V.Y(sc.w) + 15, { align: left ? 'left' : 'right', color: P.C.main });
  }
}
function drawPlan(g) {
  const input = read(), sc = form.ok() && attempt(() => M.makeHall(input.hall));
  if (!sc) { P.text(g.ctx, 'Enter every measurement to see the plan', g.w / 2, g.h / 2); return; }
  scenery(g, P.fit(boxFor(input, sc), g.w, g.h), input, sc, true);
}
function drawFrame(g, r, i) {
  const V = P.fit(boxFor(r.input, r.sc, r.poses, r.dev), g.w, g.h), at = (p) => D.bodyAt(r.dev, p.x, p.y, p.th);
  scenery(g, V, r.input, r.sc, false);
  r.sized ??= P.sweep($('cv'), V, r.poses.map((p) => ({ pts: at(p), color: P.C.main })));
  r.sized(g.ctx, g.w, g.h);
  for (const j of r.marks) P.outline(g.ctx, V, at(r.poses[j]), 'rgba(47,95,208,.45)', [4, 4]);
  P.device(g.ctx, V, r.dev, r.poses[i]);
}
function drawVehicle(canvas) {
  const d = form.ok() && attempt(() => M.makeDevice(read().dev)); if (!d) return;
  const w = d.W / 2, wf = Math.min(w, form.val('dWf') / 2), xf = d.front - form.val('dLf');
  P.vehicle(canvas, { parts: [{ pts: d.body, color: '#b9cbf3' }, ...[-1, 1].map((s) => ({ pts: [[Math.max(-0.15, -d.rearOverhang), s * w], [Math.min(0.15, d.front), s * w], [Math.min(0.15, d.front), s * (w - 0.05)], [Math.max(-0.15, -d.rearOverhang), s * (w - 0.05)]], color: P.C.mainDark }))],
    spans: [{ a: -d.rearOverhang, b: d.front, n: '1', row: 1 }, { a: -d.rearOverhang, b: 0, n: '3', row: -1 }, ...(form.val('dLf') > 0 ? [{ a: xf, b: d.front, n: '5', row: -1 }] : [])],
    widths: [{ at: 'back', from: -w, to: w, n: '2' }, { at: 'front', from: -wf, to: wf, n: '4' }] });
}
const page = makePage({ drawPlan, drawFrame, drawVehicle });

// --- searching ---
const JOBS = [{ backward: true, offset: [0, 0, 0] }, { backward: true, offset: [0.5, 0.5, 0.5] }, { backward: false, offset: [0, 0, 0] }, { backward: false, offset: [0.5, 0.5, 0.5] }];
// grace 0: only "is there a way?"
async function search(input, grace = 3000) {
  const res = await runner.run(JOBS.map((j) => ({ dev: input.dev, hall: input.hall, margin: input.margin, approach: input.approach, ...j })), { grace });
  for (const r of res) if (r.ok) r.shunts = realShunts(r.segs);
  return res.filter((r) => r.ok).sort((a, b) => a.shunts - b.shunts || a.cost - b.cost)[0] ?? noRoute(res);
}
// a turn on the spot (only chairs: k = 1/R = 100 per metre; no scooter turns tighter than ~8) is the same motion
// whether the search stored it as forward or back: it is not a switch between forward and back
const isSpin = g => Math.abs(g.k) >= 20;
function realShunts(segs) {
  let n = 0, prev = 0;
  for (const g of segs) { if (isSpin(g)) continue; if (prev && g.dir !== prev) n++; prev = g.dir; }
  return n;
}
// give each turn on the spot the direction of the move it belongs to (the next one, or else the one before);
// flipping dir and k together keeps the turn exactly the same
function spinsJoin(segs) {
  const out = segs.map(g => ({ ...g }));
  for (let i = 0; i < out.length; i++) if (isSpin(out[i])) {
    const nb = out.slice(i + 1).find(g => !isSpin(g)) ?? out.slice(0, i).reverse().find(g => !isSpin(g));
    if (nb && nb.dir !== out[i].dir) { out[i].dir = -out[i].dir; out[i].k = -out[i].k; }
  }
  return out;
}

// --- words ---
const fmt = (m) => form.say(m);
// reversing, "turning right" is easy to misread (the back swings the other way): say which way you end up facing
const turnTo = (deg, side, dir) => dir > 0 ? `turning about ${deg}° to the ${side}` : `so you end up facing about ${deg}° further to the ${side}`;
function stepText(dev, g, last) {
  const deg = Math.round(g.s * Math.abs(g.k) * 180 / Math.PI);
  // turning left or right, as the rider sees it: forward with k > 0 or backward with k < 0 turns the device anticlockwise = left
  const side = (g.dir * g.k > 0) ? 'left' : 'right';
  let t;
  if (dev.kind === 'chair' && Math.abs(g.k) >= 1 / dev.R - 1e-6) t = `Turn on the spot about ${deg}° to the ${side}`;
  else if (Math.abs(g.k) < 1e-9) t = `${g.dir > 0 ? 'Go forward' : 'Back up'} ${fmt(g.s)}, straight`;
  else {
    const how = dev.kind === 'scooter' ? `with the tiller turned ${Math.abs(g.k * dev.R) > 0.75 ? 'fully' : 'halfway'} ${g.k > 0 ? 'left' : 'right'}`
      : `on a ${Math.abs(g.k) > 2.4 ? 'tight' : Math.abs(g.k) > 1.2 ? 'moderate' : 'gentle'} curve`;
    t = `${g.dir > 0 ? 'Go forward' : 'Back up'} ${fmt(g.s)} ${how}, ${turnTo(deg, side, g.dir)}`;
  }
  return t + (last ? '. You\'re through.' : '.');
}
function groupText(dev, gr, last) {
  // parts in order: straight runs and turns (same-side neighbours added up); turns under 4 degrees count as straight
  const parts = [];
  for (const g of gr) {
    const deg = g.s * Math.abs(g.k) * 180 / Math.PI, side = g.dir * g.k > 0 ? 'left' : 'right';
    const spot = dev.kind === 'chair' && Math.abs(g.k) >= 1 / dev.R - 1e-6;
    const kind = deg < 4 && !spot ? 'straight' : side, p = parts.at(-1);
    if (p && p.kind === kind) { p.dist += g.s; p.deg += deg; p.spot = p.spot || spot; } else parts.push({ kind, dist: g.s, deg, spot });
  }
  // fold tiny straight bits (< 5 cm) into the turn before or after them
  for (let i = parts.length - 1; i >= 0; i--) if (parts[i].kind === 'straight' && parts[i].dist < 0.05 && parts.length > 1) {
    const into = parts[i - 1] ?? parts[i + 1]; into.dist += parts[i].dist; parts.splice(i, 1);
  }
  for (let i = parts.length - 1; i > 0; i--) if (parts[i].kind === parts[i - 1].kind) { const a = parts[i - 1]; a.dist += parts[i].dist; a.deg += parts[i].deg; a.spot ||= parts[i].spot; parts.splice(i, 1); }
  const said = parts.map(p => p.kind === 'straight' ? `${fmt(p.dist)} straight`
    : p.dist < 0.03 && p.spot ? `turn on the spot about ${Math.round(p.deg)}° to the ${p.kind}`
    : `${fmt(p.dist)} ${turnTo(Math.round(p.deg), p.kind, gr[0].dir)}${p.spot ? ' (partly on the spot)' : ''}`);
  const verb = gr[0].dir > 0 ? 'go forward' : 'back up', end = last ? '. You\'re through.' : '.';
  const cap = t => t[0].toUpperCase() + t.slice(1);
  // a turn on the spot first: "Turn on the spot …, then go forward: …"
  if (said.length > 1 && said[0].startsWith('turn on the spot')) return `${cap(said[0])}, then ${verb}: ${said.slice(1).join(', then ')}${end}`;
  return `${cap(verb)}: ${said.join(', then ')}${end}`;
}
function describe(input, dev, sc, start, segs) {
  const out = [], [x, y, th] = start, fromLeft = Math.cos(th) > 0;
  const hasLead = segs[0].k === 0 && segs[0].dir > 0, lead = hasLead ? segs[0] : { s: 0 }, rest = hasLead ? segs.slice(1) : segs;
  const [x1] = D.advance(x, y, th, lead.s, 0);
  const frontAt = x1 + (fromLeft ? 1 : -1) * dev.front;
  const near = fromLeft ? sc.ox : sc.ox + sc.g, dist = (fromLeft ? 1 : -1) * (frontAt - near);
  const count = g => Math.max(1, Math.ceil(g.s / PIECE), Math.ceil(Math.abs(g.k) * g.s / TURN));
  let idx = hasLead ? count(lead) : 0;
  const where = Math.abs(dist) < 0.03 ? 'level with' : dist > 0 ? `${fmt(dist)} past` : `${fmt(-dist)} short of`;
  out.push({ text: `Come along the hallway ${fromLeft ? 'from the left' : 'from the right'}, with your side about ${fmt(y - dev.W / 2)} from the ${input.corner ? 'side you\'ll turn towards' : 'doorway wall'}, and stop when your front is ${where} the edge of the ${input.corner ? 'opening round the corner' : 'doorway'} you reach first.`, from: 0 });
  // one step per change between forward and back: the little curves inside it are told as one move with its turns
  // in order (the picture shows the exact path)
  const groups = [];
  for (const g of spinsJoin(rest)) { const last = groups.at(-1); if (last && last[0].dir === g.dir) last.push(g); else groups.push([g]); }
  groups.forEach((gr, q) => {
    const n = gr.reduce((a, g) => a + count(g), 0), lastStep = q === groups.length - 1;
    out.push({ text: gr.length === 1 ? stepText(dev, gr[0], lastStep) : groupText(dev, gr, lastStep), from: idx });
    idx += n;
  });
  return out;
}

function fail(input, r, triedBy) {
  if (r.error) { say('bad', 'Those numbers don’t work together', r.error); return; }
  const what = input.corner ? 'round the corner' : 'into the room';
  if (triedBy) { say('bad', `No way found, even ${fmt(triedBy)} wider`, 'So this width may not be what limits it. It isn’t a proof that nobody could do it.'); return; }
  if (r.reason === 'start') { say('bad', 'No: it doesn’t fit along the hallway', 'Not with that gap on both sides.'); return; }
  if (r.reason === 'garage') say('bad', input.corner ? 'No: it doesn’t fit in the hallway round the corner' : 'No: it doesn’t fit through that doorway and wholly into the room', 'Even straight on, not with that gap all round.');
  else if (r.reason === 'cap') say('bad', `No way found ${what} in the time the search had`, 'It gave up before finishing, so this is a weaker no.');
  else say('bad', `No way found to get it ${what}`, 'Not with that gap all round. That isn’t a proof that nobody could do it.');
  offer(input.corner ? 'How much wider would the hallway need to be?' : 'How wide would the doorway need to be?', () => widen(input));
}
function spare(dev, sc, start, segs) {
  // the smallest gap anywhere along the route (sampled finely; the route itself is checked soundly by the search)
  let m = Infinity;
  let [x, y, th] = start;
  for (const g of segs) {
    const n = Math.max(1, Math.ceil(g.s / 0.005), Math.ceil(Math.abs(g.k) * g.s / 0.005)); // 5 mm or 0.3 degree
    for (let i = 1; i <= n; i++) { const [a, b, c] = D.advance(x, y, th, g.dir * g.s * i / n, g.k); m = Math.min(m, D.clearance(dev, sc, a, b, c)); }
    [x, y, th] = D.advance(x, y, th, g.dir * g.s, g.k);
  }
  return m;
}
function show(input, r, by) {
  const dev = M.makeDevice(input.dev), sc = M.makeHall(input.hall), segs = r.segs.map((s) => ({ ...s }));
  let start = r.start; // show the last 1.2 m before the first manoeuvre
  if (segs[0].k === 0 && segs[0].s > 1.2) { start = D.advance(...start, segs[0].dir * (segs[0].s - 1.2), 0); segs[0].s = 1.2; }
  const poses = framesOf(start, segs), n = r.shunts, gap = spare(dev, sc, start, segs), tight = gap < 0.05, example = isExample();
  const what = input.corner ? 'round the corner' : 'into the room';
  const width = by && (input.corner ? `with both parts of the hallway ${fmt(by)} wider (${fmt(sc.w)} and ${fmt(sc.g)})` : `through a doorway ${fmt(sc.g)} wide, ${fmt(by)} more than yours`);
  say(tight ? 'warn' : 'good', by ? `On paper, it would get ${what} ${width}` : `${tight ? 'Only just, on paper' : 'Yes, on paper'}: it gets ${what}`,
    `${n === 0 ? 'In one go, without backing up.' : `Changing between forward and back ${times(n)}.`} The closest it comes to a wall or the door is about ${fmt(gap)}.`);
  if (by) sayMore('That’s the narrowest width tried where a way was found. Real life needs more room, so allow more before you build.');
  else if (tight) sayMore('That’s very tight: real steering is never this exact, and knuckles, feet and bags need room too. Try a bigger gap to keep, to see whether a more forgiving way exists.');
  sayMore(example ? 'This answer is for the example chair or scooter, not yours: enter your own measurements.' : 'This is for a flat, empty floor. Try it for real before you buy or build.');
  const steps = describe(input, dev, sc, start, segs);
  page.show({ input, dev, sc, poses, marks: steps.map((s) => Math.min(s.from, poses.length - 1)).concat(poses.length - 1) }, poses.length, steps);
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
  try { M.makeDevice(input.dev); } catch (e) { fail(input, { error: tidyError(e) }); if (asked) page.bring(); return; }
  say('', 'Working it out…', 'Usually a few seconds.');
  if (asked) page.bring();
  const r = await search(input);
  if (id !== job) return;
  last = () => (r.ok ? show(input, r) : fail(input, r)); last();
}
// Try 30 cm wider, then 60; then halve down to 1 cm. The probes only ask whether there is a way at all; the route shown
// comes from a full search at the final width.
async function widen(input) {
  const id = ++job; last = null; page.clear(); say('', 'Trying wider…', 'This can take a minute.');
  const has = (by) => search(widened(input, by), 0), note = (by) => say('', 'Trying wider…', `Now ${fmt(by)} wider.`);
  let lo = 0, hi = 0.3, good = await has(hi);
  if (id !== job) return;
  if (!good.ok) {
    lo = hi; hi = 0.6; note(hi); good = await has(hi);
    if (id !== job) return;
    if (!good.ok) { last = () => fail(input, good, 0.6); last(); return; }
  }
  while (hi - lo > 0.015) {
    const mid = Math.round((lo + hi) / 2 * 100) / 100; if (mid <= lo || mid >= hi) break;
    note(mid);
    const r = await has(mid);
    if (id !== job) return;
    if (r.ok) { hi = mid; good = r; } else lo = mid;
  }
  say('', `Found a way at ${fmt(hi)} wider`, 'Looking for the simplest one…');
  const full = await search(widened(input, hi));
  if (id !== job) return;
  const r = full.ok && full.shunts <= good.shunts ? full : good;
  last = () => show(widened(input, hi), r, hi); last();
}
$('form').addEventListener('submit', (e) => { e.preventDefault(); asked = true; check(); });
$('share').addEventListener('click', () => form.share($('share')));
applyType(!form.restored); applyPlace(); check();
