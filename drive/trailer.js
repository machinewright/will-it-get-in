// trailer.js: a car towing a one-axle caravan or trailer. Can the caravan be got through a gateway?
// Units: metres, radians. Rig pose: car rear-axle centre (x, y), car heading th, trailer heading ps.
// Hitch (tow ball) is c behind the car's rear axle; trailer axle is Lt behind the hitch.
// Trailer kinematics (no sideways slip at its wheels): d(ps)/ds = (sin(th - ps) - c k cos(th - ps)) / Lt,
// where s is the car's signed rear-axle travel and k its curvature.
'use strict';
const C = typeof module !== 'undefined' ? require('./core.js') : self.DriveIn;

// trailer outline in its own frame (origin = trailer axle, +x towards the hitch): the box body plus an
// A-frame drawn as a triangle from the full width of the body's front to the hitch. Real A-frames are
// narrower, so this errs on the safe side. Convex pentagon.
function makeRig({ car, hitch, trailer }) {
  const cr = C.makeCar(car);
  const { axleToHitch: Lt, bodyLength, axleToRear, width: Wt } = trailer;
  const front = bodyLength - axleToRear;
  if (!(Lt > 0 && front > 0 && axleToRear > 0 && front < Lt)) throw new Error('“hitch to body” must be shorter than “hitch to axle”, which must be shorter than the overall length');
  if (!(hitch >= cr.rearOverhang && hitch < cr.rearOverhang + 1.5)) throw new Error('the tow ball should be just behind the back bumper: its distance from the rear axle is a little more than the car\'s rear overhang');
  if (!(Wt >= 1 && Wt <= 3 && Lt >= 1 && Lt <= 9)) throw new Error('the caravan should be 1 to 3 m wide with its axle 1 to 9 m behind the hitch; are the numbers in the right units?');
  const poly = [[-axleToRear, -Wt / 2], [front, -Wt / 2], [Lt, 0], [front, Wt / 2], [-axleToRear, Wt / 2]];
  // farthest trailer point from the hitch (for the speed bound) and from the trailer centre (for culling)
  const rT = Math.max(...poly.map(([a, b]) => Math.hypot(a - Lt, b)));
  const cx = (front - axleToRear) / 2;
  const rC = Math.max(...poly.map(([a, b]) => Math.hypot(a - cx, b)));
  // The car must not touch its own caravan. That depends only on the angle between them, so find the
  // smallest angle at which the car body comes within 5 cm of the caravan's box or of a 1.2 m wide A-frame
  // (real A-frames are about that wide where they meet the box), and keep the jackknife limit below it.
  const aBase = Math.min(0.6, Wt / 2);
  const inner = [[[-axleToRear, -Wt / 2], [front, -Wt / 2], [front, Wt / 2], [-axleToRear, Wt / 2]], [[front, -aBase], [Lt, 0], [front, aBase]]];
  let contact = Math.PI / 2;
  for (let d = 0; d <= 90; d += 0.25) {
    const ph = d * Math.PI / 180, c0 = Math.cos(-ph), s0 = Math.sin(-ph);
    // car at the origin, heading 0; caravan hangs from the hitch at angle -ph
    const hx = -hitch, ax = hx - Lt * c0, ay = -Lt * s0;
    const near = inner.some(P => C.polyDist(cr.body, P.map(([a, b]) => [ax + a * c0 - b * s0, ay + a * s0 + b * c0])) < 0.05);
    if (near) { contact = ph; break; }
  }
  const jack = Math.min(trailer.jackknife ?? Math.PI / 3, contact - 0.5 * Math.PI / 180);
  if (!(jack > 10 * Math.PI / 180)) throw new Error('the car and the caravan would touch as soon as you turn: check the tow ball and hitch numbers');
  return { car: cr, c: hitch, Lt, Wt, poly, inner, rT, cx, rC, jack, contact };
}

function hitchAt(rig, x, y, th) { return [x - rig.c * Math.cos(th), y - rig.c * Math.sin(th)]; }
function trailerAt(rig, x, y, th, ps) {
  const [hx, hy] = hitchAt(rig, x, y, th), ax = hx - rig.Lt * Math.cos(ps), ay = hy - rig.Lt * Math.sin(ps);
  const co = Math.cos(ps), si = Math.sin(ps);
  return rig.poly.map(([a, b]) => [ax + a * co - b * si, ay + a * si + b * co]);
}

// distance from a convex polygon to the scene's blocks (0 if touching/overlapping)
function polyClearance(P, scene, mx, my, r) {
  let best = Infinity;
  for (const o of scene.obstacles) {
    const dx = Math.max(o[0][0] - mx, 0, mx - o[2][0]), dy = Math.max(o[0][1] - my, 0, my - o[2][1]);
    if (Math.hypot(dx, dy) - r >= best) continue;
    best = Math.min(best, C.boxPolyDistN(P, o, mx, my, r));
  }
  return best;
}
function rigClearance(rig, scene, x, y, th, ps) {
  const cc = C.clearance(rig.car, scene, x, y, th);
  const T = trailerAt(rig, x, y, th, ps);
  const [hx, hy] = hitchAt(rig, x, y, th), ax = hx - rig.Lt * Math.cos(ps), ay = hy - rig.Lt * Math.sin(ps);
  const mx = ax + rig.cx * Math.cos(ps), my = ay + rig.cx * Math.sin(ps);
  return Math.min(cc, polyClearance(T, scene, mx, my, rig.rC));
}

// move the rig by signed car travel s at curvature k (RK4 for the trailer angle, pieces of <= 5 cm)
function rigAdvance(rig, x, y, th, ps, s, k) {
  const n = Math.max(1, Math.ceil(Math.abs(s) / 0.05)), h = s / n;
  const f = (t, p) => (Math.sin(t - p) - rig.c * k * Math.cos(t - p)) / rig.Lt;
  for (let i = 0; i < n; i++) {
    const t0 = th, t1 = th + k * h / 2, t2 = th + k * h;
    const a = f(t0, ps), b = f(t1, ps + h * a / 2), cc = f(t1, ps + h * b / 2), d = f(t2, ps + h * cc);
    ps += h * (a + 2 * b + 2 * cc + d) / 6;
    [x, y, th] = C.advance(x, y, th, h, k);
  }
  return [x, y, th, ps];
}

// Sound move check, as in core.moveClear: car points move at most 1 + rho|k| per metre of car travel; trailer
// points at most |hitch speed| + |d ps/ds| * rT <= (1 + c|k|)(1 + rT/Lt). Clearance changes no faster than the larger.
// Also keeps the angle between car and trailer within the jackknife limit at every sample.
function rigMoveClear(rig, scene, x, y, th, ps, s, k, margin, delta = 0.04, c0) {
  const speed = Math.max(1 + rig.car.rho * Math.abs(k), (1 + rig.c * Math.abs(k)) * (1 + rig.rT / rig.Lt));
  const S = Math.abs(s), sg = Math.sign(s), dmin = delta / speed;
  let ca = c0 ?? rigClearance(rig, scene, x, y, th, ps), u = 0, p = [x, y, th, ps];
  if (ca < margin) return false;
  while (u < S) {
    const D = Math.min(S - u, Math.max(dmin, (ca - margin) / speed));
    p = rigAdvance(rig, ...p, sg * D, k);
    if (Math.abs(Math.atan2(Math.sin(p[2] - p[3]), Math.cos(p[2] - p[3]))) > rig.jack) return false;
    const cb = rigClearance(rig, scene, ...p);
    if (cb < margin || (ca + cb - D * speed) / 2 < margin) return false;
    u += D; ca = cb;
  }
  return true;
}

// goal: the caravan's BODY wholly through the opening (the A-frame may still stick out: you unhitch and push
// the last bit by hand or with a motor mover). poly = [rearL, frontL, hitch, frontR, rearR]
function trailerThrough(rig, scene, x, y, th, ps) {
  return trailerAt(rig, x, y, th, ps).every(([, py], i) => i === 2 || py <= -scene.t);
}

// Forward hybrid A* over (x, y, th, ps). Starts: the rig straight along the lane, any sideways position.
// Goal: the caravan wholly through the opening. "No" is "no way found", never a proof.
function planRig(rig, scene, opts = {}) {
  const margin = opts.margin ?? 0.05, step = opts.step ?? 0.3, cell = opts.cell ?? 0.15;
  const nTh = opts.headings ?? 72, nPh = opts.phiBins ?? 6; // phi bin width = 360/nTh * ... see key
  const steerCost = 1.5, shuntCost = opts.shuntCost ?? 20, maxStates = opts.maxStates ?? 400000, minRun = opts.minRun ?? 0;
  const car = rig.car, R = car.R, ks = [-1, -0.5, 0, 0.5, 1].map(f => f / R);
  const xMin = scene.ox - 14 - car.L - rig.Lt, xMax = scene.ox + scene.g + 14 + car.L + rig.Lt;
  const from = opts.approach ?? 'left', off = opts.offset ?? [0, 0, 0, 0];
  const starts = [];
  for (let y = scene.w / 2; y > Math.max(car.W, rig.Wt) / 2; y -= cell) for (const yy of y === scene.w / 2 ? [y] : [y, scene.w - y]) {
    if (from !== 'right') starts.push([xMin + rig.Lt + 3, yy, 0, 0]);
    if (from !== 'left') starts.push([xMax - rig.Lt - 3, yy, Math.PI, Math.PI]);
  }
  const ok0 = starts.filter(p => rigClearance(rig, scene, ...p) >= margin);
  if (!ok0.length) return { ok: false, reason: 'start' };
  const dTh = 2 * Math.PI / nTh, dPh = (opts.phiStep ?? 6) * Math.PI / 180;
  const key = (x, y, th, ps) => {
    const a = ((Math.round(th / dTh + off[2]) % nTh) + nTh) % nTh;
    const ph = Math.round(Math.atan2(Math.sin(th - ps), Math.cos(th - ps)) / dPh + off[3]);
    return Math.round(x / cell + off[0]) + ',' + Math.round(y / cell + off[1]) + ',' + a + ',' + ph;
  };
  const hw = opts.hWeight ?? 2;
  // heuristic: the trailer axle has to go through the middle part of the opening and at least axleToRear
  // beyond the wall; also, how far the caravan still sticks out
  const gx0 = scene.ox + rig.Wt / 2, gx1 = scene.ox + scene.g - rig.Wt / 2, gm = (gx0 + gx1) / 2, deep = -scene.t - rig.poly[0][0] * -1;
  const h = (x, y, th, ps) => {
    const [hx, hy] = hitchAt(rig, x, y, th), ax = hx - rig.Lt * Math.cos(ps), ay = hy - rig.Lt * Math.sin(ps);
    const out = Math.max(0, Math.max(...trailerAt(rig, x, y, th, ps).map(p => p[1])) + scene.t);
    let d;
    if (ay > -scene.t) { const mx = Math.min(Math.max(ax, Math.min(gx0, gm)), Math.max(gx1, gm)); d = Math.hypot(ax - mx, ay + scene.t) + (-scene.t - deep); }
    else d = Math.max(0, ay - deep);
    return hw * Math.max(out, d);
  };
  const nodes = [], heap = new C.Heap(), seen = new Map();
  for (const st of ok0) {
    const kk = key(...st); if (seen.has(kk)) continue;
    nodes.push({ p: st, g: 0, dir: 0, parent: -1, k: 0, run: Infinity });
    seen.set(kk, nodes.length - 1); heap.push({ f: h(...st), i: nodes.length - 1 });
  }
  let expanded = 0;
  while (heap.size) {
    const { i } = heap.pop(); const n = nodes[i];
    if (n.closed) continue; n.closed = true; expanded++;
    if (n.run >= minRun - 1e-9 && trailerThrough(rig, scene, ...n.p)) return { ok: true, ...rebuildRig(nodes, i, step), expanded, states: nodes.length };
    if (nodes.length > maxStates) return { ok: false, reason: 'cap', expanded, states: nodes.length };
    const c0 = rigClearance(rig, scene, ...n.p);
    for (const dir of [1, -1]) for (const k of ks) {
      if (n.dir && n.dir !== dir && n.run < minRun - 1e-9) continue;
      const q = rigAdvance(rig, ...n.p, dir * step, k);
      if (q[0] < xMin || q[0] > xMax) continue;
      const kk = key(...q);
      const g = n.g + step + (n.dir && n.dir !== dir ? shuntCost : 0) + (k !== n.k ? steerCost : 0);
      const j = seen.get(kk);
      if (j !== undefined && (nodes[j].closed || nodes[j].g <= g)) continue;
      if (!rigMoveClear(rig, scene, ...n.p, dir * step, k, margin, undefined, c0)) continue;
      nodes.push({ p: q, g, dir, parent: i, k, run: dir === n.dir ? n.run + step : step });
      seen.set(kk, nodes.length - 1);
      heap.push({ f: g + h(...q), i: nodes.length - 1 });
    }
  }
  return { ok: false, reason: 'exhausted', expanded, states: nodes.length };
}

// Backward search: start from the caravan parked through the opening (nose towards the lane, or tail towards it),
// the car hitched at a few angles, and drive the rig out until it lies in the lane with the car along the lane
// and the caravan within `straight` of straight behind it. Run backwards, that is a way in. Reversing a caravan is
// unstable; pulling it out forwards is not, which is why this direction is much easier to search.
function planRigBack(rig, scene, opts = {}) {
  const margin = opts.margin ?? 0.05, step = opts.step ?? 0.3, cell = opts.cell ?? 0.15;
  const nTh = opts.headings ?? 72, steerCost = 1.5, shuntCost = opts.shuntCost ?? 20, maxStates = opts.maxStates ?? 400000, minRun = opts.minRun ?? 0;
  const straight = opts.straight ?? 1.5 * Math.PI / 180;
  const car = rig.car, R = car.R, ks = [-1, -0.5, 0, 0.5, 1].map(f => f / R);
  const xMin = scene.ox - 30 - car.L - rig.Lt, xMax = scene.ox + scene.g + 30 + car.L + rig.Lt;
  const target = (opts.approach ?? 'left') === 'right' ? Math.PI : 0, off = opts.offset ?? [0, 0, 0, 0];
  const dTh = 2 * Math.PI / nTh, dPh = (opts.phiStep ?? 6) * Math.PI / 180;
  const key = (x, y, th, ps) => {
    const a = ((Math.round(th / dTh + off[2]) % nTh) + nTh) % nTh;
    const ph = Math.round(Math.atan2(Math.sin(th - ps), Math.cos(th - ps)) / dPh + off[3]);
    return Math.round(x / cell + off[0]) + ',' + Math.round(y / cell + off[1]) + ',' + a + ',' + ph;
  };
  const allY = (x, y, th, ps) => C.bodyAt(car, x, y, th).concat(trailerAt(rig, x, y, th, ps)).map(p => p[1]);
  const inLane = (x, y, th, ps) => { const v = allY(x, y, th, ps); return Math.min(...v) >= margin && Math.max(...v) <= scene.w - margin; };
  const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
  const hw = opts.hWeight ?? 2;
  const h = (x, y, th, ps) => hw * (Math.max(0, margin - Math.min(...allY(x, y, th, ps))) + 2 * Math.abs(wrap(ps - target)) + 2 * Math.abs(wrap(th - target)));
  const nodes = [], heap = new C.Heap(), seen = new Map();
  // parked seeds: caravan axle across the opening, a few rows deep; car hitched at angle phi
  const rows = Math.ceil((rig.Lt + 1.5) / cell);
  for (const ps of [Math.PI / 2, -Math.PI / 2]) for (const ph of [0, -0.2, 0.2, -0.4, 0.4, -0.6, 0.6, -0.8, 0.8, -1.0, 1.0])
    for (let ax = scene.ox; ax <= scene.ox + scene.g + 1e-9; ax += cell)
      for (let r = 0; r < rows; r++) {
        // place the trailer so its axle is at (ax, ay); car from hitch and heading th = ps + ph
        const ay = -scene.t - 0.05 - r * cell - (ps > 0 ? rig.poly[1][0] : -rig.poly[0][0]);
        const hx = ax + rig.Lt * Math.cos(ps), hy = ay + rig.Lt * Math.sin(ps), th = ps + ph;
        const x = hx + rig.c * Math.cos(th), y = hy + rig.c * Math.sin(th);
        if (!trailerThrough(rig, scene, x, y, th, ps) || rigClearance(rig, scene, x, y, th, ps) < margin) continue;
        const kk = key(x, y, th, ps); if (seen.has(kk)) continue;
        nodes.push({ p: [x, y, th, ps], g: 0, dir: 0, parent: -1, k: 0, run: 0 });
        seen.set(kk, nodes.length - 1); heap.push({ f: h(x, y, th, ps), i: nodes.length - 1 });
      }
  if (!nodes.length) return { ok: false, reason: 'garage' };
  let expanded = 0, ctrlSteps = 0;
  // budget for the straightening attempts in controller steps, not attempts: most attempts touch a wall within a
  // few dozen steps, and counting those as whole attempts used the budget up long before the search got close
  const maxCtrlSteps = opts.maxCtrlSteps ?? 90000;
  while (heap.size) {
    const { i } = heap.pop(); const n = nodes[i];
    if (n.closed) continue; n.closed = true; expanded++;
    let [x, y, th, ps] = n.p;
    // once out in the lane, try to bring car and caravan in line along it by BACKING (in this backward
    // search; in the real, forward-time route that is gentle forward driving along the lane, which is stable,
    // so a driver arriving in line gets the same result). Cascaded trailer-backing control with continuous
    // steering; every move is checked like any other.
    let tail = [];
    let fin = Math.abs(wrap(th - target)) <= straight && Math.abs(wrap(ps - target)) <= straight && inLane(x, y, th, ps);
    if (!fin && ctrlSteps < maxCtrlSteps && Math.abs(wrap(ps - target)) < 0.7 && Math.abs(wrap(th - ps)) < 0.7 && inLane(x, y, th, ps)) {
      const cst = 0.1, clamp = (v, a) => Math.max(-a, Math.min(a, v)), mid = scene.w / 2, sgnT = Math.sign(Math.cos(target));
      let p = n.p, c0 = rigClearance(rig, scene, ...p);
      for (let it = 0; it < 1500 && !fin; it++, ctrlSteps++) {
        const phi = wrap(p[2] - p[3]), psRef = target + clamp(0.1 * (p[1] - mid) * sgnT, 0.35);
        const phd = Math.asin(clamp(1.2 * wrap(p[3] - psRef) * rig.Lt, 0.8));
        const k = clamp((Math.sin(phi) / rig.Lt + 4 * (phi - phd)) / (1 + rig.c * Math.cos(phi) / rig.Lt), 1 / R);
        if (!rigMoveClear(rig, scene, ...p, -cst, k, margin, undefined, c0)) break;
        p = rigAdvance(rig, ...p, -cst, k); c0 = undefined;
        if (p[0] < xMin || p[0] > xMax) break;
        tail.push({ dir: -1, k, s: cst });
        fin = Math.abs(wrap(p[2] - target)) <= straight && Math.abs(wrap(p[3] - target)) <= straight && inLane(...p);
      }
      if (fin) [x, y, th, ps] = p; else tail = [];
    }
    if (fin && (n.run >= minRun - 1e-9 || tail.length)) {
      // forward-time route: lead-in (3 m of driving along the lane, simulated backwards from here), then
      // this chain reversed (each move driven the other way)
      const lead = 3, start = rigAdvance(rig, x, y, th, ps, -lead, 0);
      const segs = [{ dir: 1, k: 0, s: lead }];
      // the straightening tail, driven the other way and in reverse order, comes first
      for (let q = tail.length - 1; q >= 0; q--) {
        const m = { dir: -tail[q].dir, k: tail[q].k, s: tail[q].s }, last = segs.at(-1);
        if (last.dir === m.dir && last.k === m.k) last.s += m.s; else segs.push(m);
      }
      for (let j = i; nodes[j].parent >= 0; j = nodes[j].parent) {
        const m = { dir: -nodes[j].dir, k: nodes[j].k, s: step }, last = segs.at(-1);
        if (last.dir === m.dir && last.k === m.k) last.s += step; else segs.push(m);
      }
      let shunts = 0;
      for (let q = 1; q < segs.length; q++) if (segs[q].dir !== segs[q - 1].dir) shunts++;
      return { ok: true, start, segs, shunts, expanded, states: nodes.length };
    }
    if (opts._probe && expanded % 20000 === 0) { const tY = Math.min(...trailerAt(rig, ...n.p).map(p => p[1])); console.log('exp', expanded, 'trailer minY', tY.toFixed(2), 'car th', (n.p[2]*180/Math.PI).toFixed(0), 'phi', (wrap(n.p[2]-n.p[3])*180/Math.PI).toFixed(0), 'h', h(...n.p).toFixed(2)); }
    if (nodes.length > maxStates && opts._probe) { let b = null; for (const n of nodes) if (n.closed && (!b || h(...n.p) < h(...b.p))) b = n;
      const [x, y, th, ps] = b.p; console.log('CAP best h', h(x, y, th, ps).toFixed(2), 'pose', x.toFixed(2), y.toFixed(2), 'th', (th * 180 / Math.PI).toFixed(0), 'ps', (ps * 180 / Math.PI).toFixed(0), 'minY', Math.min(...allY(x, y, th, ps)).toFixed(2), 'maxY', Math.max(...allY(x, y, th, ps)).toFixed(2), 'inLane', inLane(x, y, th, ps)); }
    if (nodes.length > maxStates) return { ok: false, reason: 'cap', expanded, states: nodes.length };
    const c0 = rigClearance(rig, scene, ...n.p);
    for (const dir of [1, -1]) for (const k of ks) {
      if (n.dir && n.dir !== dir && n.run < minRun - 1e-9) continue;
      const q = rigAdvance(rig, ...n.p, dir * step, k);
      if (q[0] < xMin || q[0] > xMax) continue;
      const kk = key(...q);
      const g = n.g + step + (n.dir && n.dir !== dir ? shuntCost : 0) + (k !== n.k ? steerCost : 0);
      const j = seen.get(kk);
      if (j !== undefined && (nodes[j].closed || nodes[j].g <= g)) continue;
      if (!rigMoveClear(rig, scene, ...n.p, dir * step, k, margin, undefined, c0)) continue;
      nodes.push({ p: q, g, dir, parent: i, k, run: dir === n.dir ? n.run + step : step });
      seen.set(kk, nodes.length - 1);
      heap.push({ f: g + h(...q), i: nodes.length - 1 });
    }
  }
  if (opts._probe) { let b = null; for (const n of nodes) if (n.closed && (!b || h(...n.p) < h(...b.p))) b = n;
    const [x, y, th, ps] = b.p; console.log('best h', h(x, y, th, ps).toFixed(2), 'pose', x.toFixed(2), y.toFixed(2), (th * 180 / Math.PI).toFixed(0), (ps * 180 / Math.PI).toFixed(0), 'minY', Math.min(...allY(x, y, th, ps)).toFixed(2), 'maxY', Math.max(...allY(x, y, th, ps)).toFixed(2)); }
  return { ok: false, reason: 'exhausted', expanded, states: nodes.length };
}

// route as segments {dir, k, s} from the start pose (consecutive equal moves merged)
function rebuildRig(nodes, i, step) {
  const chain = [];
  for (; i >= 0; i = nodes[i].parent) chain.push(nodes[i]);
  chain.reverse();
  const segs = [];
  for (const n of chain.slice(1)) {
    const last = segs.at(-1);
    if (last && last.dir === n.dir && last.k === n.k) last.s += step; else segs.push({ dir: n.dir, k: n.k, s: step });
  }
  let shunts = 0;
  for (let j = 1; j < segs.length; j++) if (segs[j].dir !== segs[j - 1].dir) shunts++;
  return { start: chain[0].p, segs, shunts };
}

// The move check's bound holds for any sample spacing; a finer one only wastes less. Merged moves are sampled at
// other places than the search's own steps, so a move that fails at 4 cm is looked at again at 1 cm before it is refused.
function rigFeasible(rig, scene, start, segs, margin) {
  let p = start;
  for (const { dir, k, s } of segs) {
    if (!rigMoveClear(rig, scene, ...p, dir * s, k, margin) && !rigMoveClear(rig, scene, ...p, dir * s, k, margin, 0.01)) return false;
    p = rigAdvance(rig, ...p, dir * s, k);
  }
  return trailerThrough(rig, scene, ...p);
}
function rigPoses(rig, start, segs, piece = 0.1) {
  let p = start; const out = [{ p, dir: 0, k: 0 }];
  for (const { dir, k, s } of segs) {
    const n = Math.max(1, Math.ceil(s / piece));
    for (let i = 0; i < n; i++) { p = rigAdvance(rig, ...p, dir * s / n, k); out.push({ p, dir, k }); }
  }
  return out;
}

// for core.smooth: deficit below the needed clearance at sample points (0 => every move passes rigMoveClear's
// bound), plus jackknife overshoot; goal = how far the caravan body still sticks out of the opening
function rigModel(rig, scene, margin, delta = 0.04) {
  const speedOf = k => Math.max(1 + rig.car.rho * Math.abs(k), (1 + rig.c * Math.abs(k)) * (1 + rig.rT / rig.Lt));
  return {
    advance: (p, d, k) => rigAdvance(rig, ...p, d, k),
    feasible: (st, sg) => rigFeasible(rig, scene, st, sg, margin),
    evalSegs: (st, sg) => {
      let p = st, deficit = 0;
      for (const { dir, k, s } of sg) {
        const speed = speedOf(k), n = Math.max(1, Math.ceil(s * speed / delta)), need = margin + s * speed / n / 2;
        for (let i = 0; i <= n; i++) {
          if (i) p = rigAdvance(rig, ...p, dir * s / n, k);
          const ph = Math.abs(Math.atan2(Math.sin(p[2] - p[3]), Math.cos(p[2] - p[3])));
          if (ph > rig.jack) deficit += (ph - rig.jack) * 10;
          const cl = rigClearance(rig, scene, ...p);
          if (cl < need) deficit += need - cl;
        }
      }
      const goal = Math.max(0, Math.max(...trailerAt(rig, ...p).filter((_, i) => i !== 2).map(q => q[1])) + scene.t);
      return { deficit, goal };
    },
  };
}
// how far (m) the caravan's axle strays from the planned path if you start the same moves with the caravan
// exactly in line instead of the small angle the route starts with
function offsetReliance(rig, p, segs) {
  let a = p, b = [p[0], p[1], p[2], p[2]], worst = 0;
  const axle = q => { const [hx, hy] = hitchAt(rig, q[0], q[1], q[2]); return [hx - rig.Lt * Math.cos(q[3]), hy - rig.Lt * Math.sin(q[3])]; };
  for (const { dir, k, s } of segs) {
    const n = Math.max(1, Math.ceil(s / 0.1));
    for (let i = 0; i < n; i++) {
      a = rigAdvance(rig, ...a, dir * s / n, k); b = rigAdvance(rig, ...b, dir * s / n, k);
      const [ax, ay] = axle(a), [bx, by] = axle(b); worst = Math.max(worst, Math.hypot(ax - bx, ay - by));
    }
  }
  return worst;
}
// search (backward) + clean-up + final sound check, like core.solve
function solveRig(rig, scene, opts = {}) {
  const margin = opts.margin ?? 0.05;
  const r = planRigBack(rig, scene, { straight: 0.1 * Math.PI / 180, ...opts });
  if (!r.ok) return { ok: false, reason: r.reason, states: r.states };
  // the forward approach (everything before the first reverse) is kept as it is; tidy only what follows
  let split = r.segs.findIndex(g => g.dir < 0); if (split < 0) split = r.segs.length;
  let p2 = r.start;
  for (const g of r.segs.slice(0, split)) p2 = rigAdvance(rig, ...p2, g.dir * g.s, g.k);
  const rest = split < r.segs.length ? C.smooth(rig.car, scene, p2, r.segs.slice(split), margin, { ms: opts.smoothMs ?? 2000, model: rigModel(rig, scene, margin) }) : [];
  const segs = r.segs.slice(0, split).concat(rest);
  // if you stop with the caravan nearly straight, the rest must also work when it is exactly straight (keeping
  // a third of the gap, and staying within 30 cm of the planned path): otherwise the route leans on a small
  // offset growing while reversing, which no driver could reproduce
  const phi2 = Math.atan2(Math.sin(p2[2] - p2[3]), Math.cos(p2[2] - p2[3]));
  if (Math.abs(phi2) < 3 * Math.PI / 180 && rest.length &&
      (offsetReliance(rig, p2, rest) > 0.3 || !rigFeasible(rig, scene, [p2[0], p2[1], p2[2], p2[2]], rest, margin / 3)))
    return { ok: false, reason: 'sensitive', states: r.states };
  if (!segs.every(g => Number.isFinite(g.s) && g.s >= 0 && Math.abs(g.k) <= 1 / rig.car.R * (1 + 1e-9)) || !rigFeasible(rig, scene, r.start, segs, margin))
    return { ok: false, reason: 'internal', states: r.states };
  let shunts = 0;
  for (let i = 1; i < segs.length; i++) if (segs[i].dir !== segs[i - 1].dir) shunts++;
  return { ok: true, start: r.start, segs, shunts, cost: C.segCost(segs), states: r.states };
}

const Trailer = { makeRig, hitchAt, trailerAt, rigClearance, rigAdvance, rigMoveClear, trailerThrough, planRig, planRigBack, rigFeasible, rigModel, solveRig, rigPoses };
if (typeof module !== 'undefined') module.exports = Trailer; else self.Trailer = Trailer;
