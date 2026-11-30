import '../ui/print.js';
import { makeForm } from '../ui/form.js';
import { makeRunner, noRoute } from '../ui/runner.js';
import { makePage, $, say, sayMore, offer, times, tidyError, clashes } from '../ui/page.js';
import { makeInput, widened, unlikely, fiddly, doorInTheWay, weaving } from './model.js';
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
const HINTS = [['dL', 'Back to the tip of your toes or the footplates, whichever is further', 'End to end, with you on it: basket, bumpers, toes'],
  ['dW', 'At the widest point', 'At the widest point: seat, armrests, tiller or your elbows'],
  ['dA', 'Back of the chair to the middle of the drive wheels', 'Back of the scooter to the middle of its back wheels'],
  ['dWf', 'Across your feet or footplates', 'Across the nose, at the very front'],
  ['dLf', 'From the front back to where it is full width; 0 if it’s the same width all along', 'From the nose back to where it is full width; 0 if it’s the same width all along']];
function applyType(fill) {
  const t = TYPES[$('dType').value];
  $('typeHelp').textContent = t.help;
  if (fill) for (const [id, k] of DEV_IDS) if (t[k] !== undefined) form.set(id, t[k]);
  const sc = t.kind === 'scooter';
  for (const [id, chair, scooter] of HINTS) $(id).closest('label').querySelector('.hint').textContent = sc ? scooter : chair;
  document.querySelectorAll('.scooterOnly').forEach((e) => { e.hidden = t.kind !== 'scooter'; });
}
function applyPlace() {
  const corner = $('pKind').value === 'corner';
  document.querySelectorAll('.roomOnly').forEach((e) => { e.hidden = corner || (e.id === 'endLabel' && $('hEnd').value === 'on') || (e.id === 'openLabel' && !$('hDoor').value.startsWith('out')); });
  document.querySelectorAll('.narrowOnly').forEach((e) => { e.hidden = $('hNarrow').value === 'no'; });
  $('gName').textContent = corner ? 'Hallway round the corner' : 'Doorway, clear width';
  $('gHint').textContent = corner ? 'Its width, wall to wall' : $('hDoor').value.startsWith('out') && $('hOpen').value === 'flat' ? 'Door folded back: from frame to frame' : 'Door open: from the frame to the door';
}
// Until someone has put in their own chair, the answer is about the example: say so next to it.
let own = false;
const form = makeForm($('form'), { key: 'wheelchair', units: ['cm', 'in'], onEdit(el, wrong) {
  if (wrong) { job++; runner.cancel(); last = null; page.clear(); say('bad', wrong); return; }
  if (DEV_IDS.some(([id]) => id === el.id)) own = true;
  if (el.id === 'dType') { own = false; applyType(true); form.save(); }
  applyPlace(); stale(el.id === 'units');
} });
const isExample = () => { const t = TYPES[$('dType').value]; return !own && DEV_IDS.every(([id, k]) => t[k] === undefined || Math.abs(form.val(id) - t[k]) < 1e-9); };
function values() {
  const v = { kind: TYPES[$('dType').value].kind, place: $('pKind').value, from: $('hA').value, door: $('hDoor').value, open: $('hOpen').value, end: $('hEnd').value, narrow: $('hNarrow').value };
  for (const id of ['dL', 'dW', 'dWf', 'dLf', 'dA', 'dX', 'hW', 'hG', 'hT', 'hSL', 'hSR', 'hD', 'hE', 'hM', 'hN', 'hNd']) v[id] = form.val(id);
  return v;
}
const read = () => makeInput(values());
const attempt = (f) => { try { return f(); } catch { return null; } };

// --- pictures ---
const PIECE = 0.015, TURN = 0.04; // a frame per 1.5 cm or 2.3 degrees, so turns on the spot are smooth too
const framesOf = (start, segs) => D.segPoses(start, segs.flatMap((g) => { const n = Math.max(1, Math.ceil(g.s / PIECE), Math.ceil(Math.abs(g.k) * g.s / TURN)); return Array.from({ length: n }, () => ({ ...g, s: g.s / n })); }), 1e9);
function boxFor(input, sc, poses, dev) {
  const pts = poses ? poses.flatMap((p) => D.bodyAt(dev, p.x, p.y, p.th)) : [];
  const xs = pts.map((p) => p[0]).concat([Math.max(sc.xi0, sc.ox - 2) - 0.25, Math.min(sc.xi1, sc.ox + sc.g + 2) + 0.25]);
  if (!poses) xs.push(input.approach === 'left' ? sc.ox - 1.5 : sc.ox + sc.g + 1.5);
  if (sc.narrow) xs.push(sc.narrow.x + (input.approach === 'left' ? -0.6 : 0.6)); // show where the narrower part ends
  return { x0: Math.min(...xs) - 0.1, x1: Math.max(...xs) + 0.1, y0: input.corner ? Math.min(-sc.t - 1.2, ...pts.map((p) => p[1])) - 0.15 : -sc.t - sc.d - 0.12, y1: sc.w + 0.14 };
}
function scenery({ ctx, w, h }, V, input, sc, letters) {
  // the room is modelled only as deep as the turn needs: that cut-off is not a wall unless the room really ends there
  const cut = !input.corner && form.val('hD') > sc.d + 1e-9;
  P.walls(ctx, V, sc.obstacles.filter((o, i) => i !== 5 || !cut));
  if (sc.door) P.fill(ctx, V, sc.obstacles.at(-1), P.C.door);
  const left = input.approach === 'left', dir = left ? -1 : 1, edge = left ? sc.ox : sc.ox + sc.g;
  if (letters) {
    // the hallway's width is measured where it is full width: between the narrower part and the turn, or at the turn
    const N = sc.narrow, room = N ? Math.max(0, dir * (N.x - edge)) : Infinity;
    const x = V.X(room < 0.3 ? sc.ox + sc.g / 2 : edge + dir * Math.min(0.9, room / 4, Math.abs((left ? V.x0 : V.x1) - edge) / 2));
    P.dim(ctx, x, V.Y(sc.w), x, V.Y(0), 'A');
    if (N) {
      const nx = V.X(N.x + dir * 0.3), jy = V.Y(N.at === 'door' ? sc.w * 0.8 : sc.w * 0.2);
      P.dim(ctx, nx, V.Y(N.y1), nx, V.Y(N.y0), 'H');
      if (room > 0.05) P.dim(ctx, V.X(Math.min(N.x, edge)), jy, V.X(Math.max(N.x, edge)), jy, 'J');
    }
    P.dim(ctx, V.X(sc.ox), V.Y(0) - 12, V.X(sc.ox + sc.g), V.Y(0) - 12, 'B', { side: -1 });
    if (!input.corner) {
      const y = V.Y(-sc.t - sc.d * 0.62), x0 = Math.max(V.X(sc.xi0), 0), x1 = Math.min(V.X(sc.xi1), w);
      const a = [x0, V.X(sc.ox)], b = [V.X(sc.ox + sc.g), x1];
      P.dim(ctx, ...(left ? [a[0], y, a[1], y] : [b[0], y, b[1], y]), 'E');
      P.dim(ctx, ...(left ? [b[0], y, b[1], y] : [a[0], y, a[1], y]), 'F');
      P.dim(ctx, V.X(sc.cx), V.Y(-sc.t), V.X(sc.cx), Math.min(h, V.Y(-sc.t - sc.d)), 'D');
      const tx = left ? V.X(sc.ox) - 22 : V.X(sc.ox + sc.g) + 22; // the wall is dark: its thickness is drawn beside the tag
      P.tag(ctx, 'C', tx, (V.Y(0) + V.Y(-sc.t)) / 2);
      const end = left ? sc.laneEndRight : sc.laneEndLeft;
      if (end !== undefined) P.dim(ctx, V.X(left ? sc.ox + sc.g : sc.ox), V.Y(sc.w / 2), V.X(left ? sc.ox + sc.g + end : sc.ox - end), V.Y(sc.w / 2), 'G');
    }
    const ay = V.Y(N ? (N.y0 + N.y1) / 2 : sc.w / 2), a0 = left ? 8 : w - 8, d = left ? 1 : -1; // the way you come
    ctx.strokeStyle = P.C.main; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(a0, ay); ctx.lineTo(a0 + 26 * d, ay); ctx.moveTo(a0 + 19 * d, ay - 6); ctx.lineTo(a0 + 26 * d, ay); ctx.lineTo(a0 + 19 * d, ay + 6); ctx.stroke();
  }
}
function drawPlan(g) {
  const input = read(), sc = form.ok() && attempt(() => M.makeHall(input.hall));
  if (!sc) { P.text(g.ctx, 'Enter every measurement to see the plan', g.w / 2, g.h / 2); return; }
  const V = P.fit(boxFor(input, sc), g.w, g.h), d = attempt(() => M.makeDevice(input.dev)), left = input.approach === 'left';
  scenery(g, V, input, sc, true);
  if (d) P.outline(g.ctx, V, D.bodyAt(d, left ? sc.ox + sc.g / 2 : sc.ox + sc.g / 2, sc.w / 2, left ? 0 : Math.PI), P.C.main, [5, 4]); // for scale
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
  for (const r of res) if (r.ok) { r.shunts = realShunts(r.segs); r.fiddly = fiddly({ shunts: r.shunts, moves: moveLengths(r.segs), early: earliest(input, r), weave: Math.max(0, ...movesOf(r.segs).map(weaving)) }); }
  return res.filter((r) => r.ok).sort((a, b) => a.fiddly - b.fiddly || a.shunts - b.shunts || a.cost - b.cost)[0] ?? noRoute(res);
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

// the moves after the drive along the hallway: runs of segments without a change between forward and back
function movesOf(segs) {
  const out = [];
  for (const g of spinsJoin(segs[0].k === 0 && segs[0].dir > 0 ? segs.slice(1) : segs)) { const l = out.at(-1); if (l && l[0].dir === g.dir) l.push(g); else out.push([g]); }
  return out;
}
// distances driven between changes of direction, after the drive along the hallway
function moveLengths(segs) {
  const rest = spinsJoin(segs[0].k === 0 && segs[0].dir > 0 ? segs.slice(1) : segs), out = [];
  let dir = 0, spin = false;
  for (const g of rest) { const s = isSpin(g); if (g.dir === dir) out[out.length - 1] += s ? 0 : g.s; else out.push(s ? 0 : g.s); dir = g.dir; spin ||= s; }
  return spin && out.length === 1 ? [] : out; // one move that is a turn on the spot is fine
}
// how far short of the doorway the first manoeuvre starts (its front, metres)
function earliest(input, r) {
  const dev = M.makeDevice(input.dev), sc = M.makeHall(input.hall), g = r.segs[0], lead = g.k === 0 && g.dir > 0 ? g.s : 0, [x, , th] = r.start, right = Math.cos(th) > 0;
  const front = D.advance(...r.start, lead, 0)[0] + (right ? 1 : -1) * dev.front;
  return right ? sc.ox - front : front - sc.ox - sc.g;
}

// --- words ---
const fmt = (m, dir) => form.say(m, dir);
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
  const [on, from] = [fromLeft ? 'right' : 'left', input.corner ? 'the opening round the corner' : 'the doorway'];
  // through a narrower part that isn't against that wall, the distance is to the narrower part's own edge
  const N = sc.narrow && sc.narrow.y0 > 1e-9 ? sc.narrow : null;
  out.push({ text: `Come ${N ? 'straight through the narrower part' : 'along the hallway'} with ${from} ${N ? 'ahead ' : ''}on your ${on}, your ${on} side about ${fmt(y - dev.W / 2 - (N ? N.y0 : 0))} from ${N ? 'its edge' : 'the wall'} on that side, and stop when your front is ${where} the edge of ${from} you reach first.`, from: 0 });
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
  const { hall: h, dev, margin: m } = input, w = dev.width + 2 * m, side = 'the chair or scooter with that gap on both sides';
  const why = clashes([['The hallway', h.hallWidth, w, side], ...(h.narrow ? [['The narrower part on the way', h.narrow.width, w, side]] : []), [input.corner ? 'The hallway round the corner' : 'The doorway', h.doorWidth, w, side],], fmt) || (!input.corner && form.val('hD') < dev.length + m
    ? `Going straight in needs a room ${fmt(dev.length + m, 1)} deep with that gap; yours is ${fmt(form.val('hD'), -1)}. Turning sideways inside may still work with a wider doorway.` : '');
  const ex = isExample() ? ' This answer is for the example chair or scooter, not yours.' : '';
  if (why) say('bad', `No way found to get it ${what}`, why + ex);
  else if (r.reason === 'start') { say('bad', 'No way found to line it up in the hallway', 'Not with that gap on both sides.' + ex); return; }
  else if (r.reason === 'cap') say('bad', `No way found ${what} before the search gave up`, 'It reached its size limit before finishing, so this is a weaker no.' + ex);
  else say('bad', `No way found to get it ${what}`, 'Not with that gap all round. That isn’t a proof that nobody could do it.' + ex);
  if ((h.hallWidth < w && !input.corner) || (h.narrow && h.narrow.width < w)) return;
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
  const width = by && (input.corner ? `with both parts of the hallway ${fmt(by, 1)} wider (${fmt(sc.w, 1)} and ${fmt(sc.g, 1)})` : `through a doorway ${fmt(sc.g, 1)} wide, ${fmt(by, 1)} more than yours`);
  const hard = r.fiddly;
  say(tight || hard ? 'warn' : 'good', by ? `On paper, it would get ${what} ${width}` : hard ? `Possible on paper, but only with fiddly driving` : `${tight ? 'Only just, on paper' : 'Yes, on paper'}: it gets ${what}`,
    `${n === 0 ? 'In one go, without backing up.' : `Changing between forward and back ${times(n)}.`} The closest it comes to a wall or the door is about ${fmt(gap, -1)}.`);
  if (hard) sayMore('It needs several changes of direction, moves of only a few centimetres, or steering to and fro within one move. Don’t count on this in daily life.');
  if (by) sayMore('That’s the narrowest width tried where a way was found. Real life needs more room, so allow more before you build.');
  else if (tight) sayMore('That’s very tight: real steering is never this exact, and knuckles, feet and bags need room too. Try a bigger gap to keep, to see whether a more forgiving way exists.');
  const sizes = `${input.dev.kind === 'scooter' ? 'a scooter' : 'a chair'} ${fmt(dev.W)} wide and ${fmt(dev.L)} long, a hallway ${fmt(sc.w)} wide and ${input.corner ? `${fmt(sc.g)} round the corner` : `a doorway ${fmt(sc.g)} wide`}${sc.narrow ? `, with a part ${fmt(sc.narrow.width)} wide on the way` : ''}`;
  sayMore(example ? `This is for the example (${sizes}), not yours: enter your own measurements.` : `This is for ${sizes}, on a flat, empty floor. Try it for real before you buy or build.`);
  const steps = describe(input, dev, sc, start, segs);
  page.show({ input, dev, sc, poses, marks: steps.map((s) => Math.min(s.from, poses.length - 1)).concat(poses.length - 1) }, poses.length, steps);
  // how much of the hallway the turn itself takes up (after the straight drive up to it): nothing asks how long or
  // how clear the hallway is, so say what this route relies on
  const used = stretch(dev, sc, poses.slice(steps[1]?.from ?? 0), input.approach === 'left'), thing = input.corner ? 'the corner' : 'the doorway';
  $('note').textContent = `The turn uses the hallway from ${used.before > 0.02 ? `about ${fmt(used.before, 1)} before ${thing}` : `the near edge of ${thing}`}${used.past > 0.02 ? ` to about ${fmt(used.past, 1)} past it` : ''}, after you have come straight along the hallway as in step 1. Along that stretch, and on the way to it, the hallway has to be clear and as wide as you entered.`;
}
// how far before the opening's first edge, and past its second, the outline reaches in these poses
function stretch(dev, sc, poses, fromLeft) {
  const xs = poses.flatMap((p) => D.bodyAt(dev, p.x, p.y, p.th)).filter(([, y]) => y > 0).map(([x]) => x), a = Math.min(...xs), b = Math.max(...xs);
  return fromLeft ? { before: sc.ox - a, past: b - sc.ox - sc.g } : { before: b - sc.ox - sc.g, past: sc.ox - a };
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
  const odd = unlikely(values()); if (odd) { say('bad', /units\?$|narrower part/.test(odd) ? 'Check the sizes' : 'About the door', odd); if (asked) page.bring(); return; }
  const input = read();
  try { M.makeDevice(input.dev); } catch (e) { fail(input, { error: tidyError(e) }); if (asked) page.bring(); return; }
  // an open door across the way in, with too little left to pass: no search can change that
  const blocked = doorInTheWay(values(), fmt);
  if (blocked) { last = () => say('bad', 'It can’t get past the open door', doorInTheWay(values(), fmt) + (isExample() ? ' This answer is for the example chair or scooter, not yours.' : '')); last(); if (asked) page.bring(); return; }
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
  const r = full.ok ? full : good;
  last = () => show(widened(input, hi), r, hi); last();
}
$('form').addEventListener('submit', (e) => { e.preventDefault(); asked = true; check(); });
$('share').addEventListener('click', () => form.share($('share')));
applyType(!form.restored); applyPlace(); check();
