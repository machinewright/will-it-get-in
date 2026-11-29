// drive-in core: can a car get from a lane into a garage, and how?
// Units: metres, radians. Pose = rear-axle centre (x, y) and heading th.
// Scene: lane along x with y in [0, w]; solid beyond y = w (wall or parked cars).
// Garage side y < 0: door wall of thickness t with an opening x in [ox, ox + g];
// behind it a garage interior of width gi (centred on the opening) and depth d.
'use strict';

const BIG = 1e3;

// Car from spec-sheet numbers. D = kerb-to-kerb turning circle (diameter, outer front wheel).
// Track T unknown on most sheets: we use a conservative lower bound (narrower track => larger
// rear-axle radius => harder turns), so a "yes" is not bought by an optimistic radius.
function makeCar({ length, width, wheelbase, frontOverhang, turningCircle, track }) {
  const L = length, W = width, B = wheelbase, F = frontOverhang;
  // catch typical slips (centimetres or feet typed into metres, radius for diameter) before anything else
  if (!(W > 1 && W < 3.2)) throw new Error('the width should be between 1 and 3.2 m (3.3 to 10.5 ft); 1.75 to 2.1 m for most cars. Is it in the right units?');
  if (!(L > W && L < 13)) throw new Error('the length should be more than the width and less than 13 m (43 ft). Is it in the right units?');
  if (!(turningCircle < 2.5 * L + 6)) throw new Error('that turning circle is far bigger than a vehicle this long has; the kerb-to-kerb figure is usually 9.5 to 13 m (31 to 43 ft) for cars. Is it in the right units?');
  const rearOverhang = L - B - F;
  if (!(rearOverhang > 0)) throw new Error('length must exceed wheelbase + front overhang');
  const T = track ?? Math.max(W - 0.45, 0.6 * W);
  const half = turningCircle / 2;
  if (!(half > B)) throw new Error('turning circle too small for this wheelbase');
  const R = Math.sqrt(half * half - B * B) - T / 2; // min radius of rear-axle centre
  // a real car's wheels steer at most ~45-50 degrees (tan 48 deg ~ 1.1); anything tighter is a typo,
  // most often the turning radius entered where the diameter belongs
  if (!(Number.isFinite(R) && R >= B / 1.1)) throw new Error('that turning circle is too tight for this wheelbase. Did you enter the turning radius? The kerb-to-kerb turning circle is the diameter, usually 9.5 to 13 m (31 to 43 ft) for cars');
  const body = [[-rearOverhang, -W / 2], [B + F, -W / 2], [B + F, W / 2], [-rearOverhang, W / 2]];
  const rho = Math.max(...body.map(([a, b]) => Math.hypot(a, b))); // farthest body point from axle
  return { L, W, B, F, rearOverhang, T, R, body, rho };
}

function rect(x0, y0, x1, y1) { return [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]; }

// Either garageWidth (centred on the opening) or spaceLeft/spaceRight: room inside the garage beside the
// opening, left and right as seen from the lane (left = smaller x).
// laneEndLeft / laneEndRight (optional): the lane (hallway) ends this far beyond the opening's left / right edge
// (0 = flush with the opening, as in an L-shaped corner).
function makeScene({ laneWidth: w, opening: g, wallThickness: t = 0.25, garageWidth, garageDepth: d, openingX: ox = 0, spaceLeft, spaceRight, laneEndLeft, laneEndRight }) {
  let xi0, xi1;
  if (spaceLeft !== undefined || spaceRight !== undefined) { xi0 = ox - Math.max(0, spaceLeft ?? 0); xi1 = ox + g + Math.max(0, spaceRight ?? 0); }
  else { const gi0 = Math.max(garageWidth ?? g, g); xi0 = ox + g / 2 - gi0 / 2; xi1 = ox + g / 2 + gi0 / 2; }
  const gi = xi1 - xi0, cx = (xi0 + xi1) / 2;
  const obstacles = [
    rect(-BIG, w, BIG, BIG),            // far side of the lane
    rect(-BIG, -t, ox, 0),              // door wall, left of opening
    rect(ox + g, -t, BIG, 0),           // door wall, right of opening
    rect(-BIG, -BIG, xi0, -t),          // garage left side and beyond
    rect(xi1, -BIG, BIG, -t),           // garage right side and beyond
    rect(-BIG, -BIG, BIG, -t - d),      // back wall
  ];
  if (laneEndRight !== undefined) obstacles.push(rect(ox + g + laneEndRight, 0, BIG, w));
  if (laneEndLeft !== undefined) obstacles.push(rect(-BIG, 0, ox - laneEndLeft, w));
  return { w, g, t, gi, d, ox, cx, xi0, xi1, obstacles, laneEndLeft, laneEndRight };
}

function bodyAt(car, x, y, th) {
  const c = Math.cos(th), s = Math.sin(th);
  return car.body.map(([a, b]) => [x + a * c - b * s, y + a * s + b * c]);
}

// --- exact clearance between two convex polygons (0 if they overlap) ---
function segDist(p, a, b) { // distance from point p to segment ab
  const dx = b[0] - a[0], dy = b[1] - a[1];
  let u = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy);
  u = Math.max(0, Math.min(1, u));
  return Math.hypot(p[0] - a[0] - u * dx, p[1] - a[1] - u * dy);
}
function overlap(P, Q) { // SAT for convex polygons
  for (const poly of [P, Q]) {
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length];
      const nx = b[1] - a[1], ny = a[0] - b[0];
      let pmin = Infinity, pmax = -Infinity, qmin = Infinity, qmax = -Infinity;
      for (const v of P) { const d = v[0] * nx + v[1] * ny; pmin = Math.min(pmin, d); pmax = Math.max(pmax, d); }
      for (const v of Q) { const d = v[0] * nx + v[1] * ny; qmin = Math.min(qmin, d); qmax = Math.max(qmax, d); }
      if (pmax < qmin || qmax < pmin) return false;
    }
  }
  return true;
}
function polyDist(P, Q) {
  if (overlap(P, Q)) return 0;
  let best = Infinity;
  for (const [A, Bp] of [[P, Q], [Q, P]])
    for (const v of A)
      for (let i = 0; i < Bp.length; i++) best = Math.min(best, segDist(v, Bp[i], Bp[(i + 1) % Bp.length]));
  return best;
}
// same as polyDist(P, box) for an axis-aligned box [[x0,y0],[x1,y0],[x1,y1],[x0,y1]], faster:
// car corners use the point-to-box formula; box corners only if they could be the closest feature.
// same for any convex polygon P (n vertices)
function boxPolyDistN(P, Q, mx, my, hd) {
  if (overlap(P, Q)) return 0;
  const x0 = Q[0][0], y0 = Q[0][1], x1 = Q[2][0], y1 = Q[2][1], n = P.length;
  let best = Infinity;
  for (const v of P) best = Math.min(best, Math.hypot(Math.max(x0 - v[0], 0, v[0] - x1), Math.max(y0 - v[1], 0, v[1] - y1)));
  for (const v of Q) {
    if (Math.hypot(v[0] - mx, v[1] - my) - hd >= best) continue;
    for (let i = 0; i < n; i++) best = Math.min(best, segDist(v, P[i], P[(i + 1) % n]));
  }
  return best;
}
function boxPolyDist(P, Q, mx, my, hd) {
  if (overlap(P, Q)) return 0;
  const x0 = Q[0][0], y0 = Q[0][1], x1 = Q[2][0], y1 = Q[2][1];
  let best = Infinity;
  for (const v of P) best = Math.min(best, Math.hypot(Math.max(x0 - v[0], 0, v[0] - x1), Math.max(y0 - v[1], 0, v[1] - y1)));
  for (const v of Q) {
    if (Math.hypot(v[0] - mx, v[1] - my) - hd >= best) continue;
    for (let i = 0; i < 4; i++) best = Math.min(best, segDist(v, P[i], P[(i + 1) & 3]));
  }
  return best;
}
function clearance(car, scene, x, y, th) {
  const P = bodyAt(car, x, y, th);
  // lower bound per block: distance from the body's centre to the box minus the body's half-diagonal
  let mx, my, hd;
  const quad = P.length === 4;
  if (quad) { mx = (P[0][0] + P[2][0]) / 2; my = (P[0][1] + P[2][1]) / 2; hd = Math.hypot(car.L, car.W) / 2; }
  else { // any convex body (e.g. a wheelchair narrower at the footplates): centre of its vertices, farthest vertex
    if (!car.ctr) { const n = car.body.length, cu = car.body.reduce((a, v) => a + v[0], 0) / n, cv = car.body.reduce((a, v) => a + v[1], 0) / n;
      car.ctr = [cu, cv, Math.max(...car.body.map(v => Math.hypot(v[0] - cu, v[1] - cv)))]; }
    const c = Math.cos(th), s = Math.sin(th);
    mx = x + car.ctr[0] * c - car.ctr[1] * s; my = y + car.ctr[0] * s + car.ctr[1] * c; hd = car.ctr[2];
  }
  let best = Infinity;
  for (const o of scene.obstacles) {
    const dx = Math.max(o[0][0] - mx, 0, mx - o[2][0]), dy = Math.max(o[0][1] - my, 0, my - o[2][1]);
    if (Math.hypot(dx, dy) - hd >= best) continue;
    best = Math.min(best, quad ? boxPolyDist(P, o, mx, my, hd) : boxPolyDistN(P, o, mx, my, hd));
  }
  return best;
}

// Move along an arc of signed length s (negative = reverse) with curvature k.
function advance(x, y, th, s, k) {
  if (Math.abs(k) < 1e-12) return [x + s * Math.cos(th), y + s * Math.sin(th), th];
  const th2 = th + s * k;
  return [x + (Math.sin(th2) - Math.sin(th)) / k, y - (Math.cos(th2) - Math.cos(th)) / k, th2];
}

// Sound move check. Along the move every body point travels at most speed = 1 + rho*|k| per metre of
// rear-axle travel, so clearance changes at most that fast. Between two samples a metre-distance D apart
// with clearances ca and cb, clearance never drops below (ca + cb - D*speed) / 2. We step by
// (ca - margin)/speed (where nothing can be hit), but at least delta/speed, and demand that bound >= margin.
function moveClear(car, scene, x, y, th, s, k, margin, delta = 0.04, c0) {
  const speed = 1 + car.rho * Math.abs(k), S = Math.abs(s), sg = Math.sign(s), dmin = delta / speed;
  let ca = c0 ?? clearance(car, scene, x, y, th), u = 0;
  if (ca < margin) return false;
  while (u < S) {
    const D = Math.min(S - u, Math.max(dmin, (ca - margin) / speed));
    const [a, b, c] = advance(x, y, th, sg * (u + D), k);
    const cb = clearance(car, scene, a, b, c);
    if (cb < margin || (ca + cb - D * speed) / 2 < margin) return false;
    u += D; ca = cb;
  }
  return true;
}

function inGarage(car, scene, x, y, th, behind = 0) {
  return bodyAt(car, x, y, th).every(([, py]) => py <= -scene.t - behind);
}

// Min-heap keyed on f.
class Heap {
  constructor() { this.a = []; }
  push(item) { const a = this.a; a.push(item); let i = a.length - 1;
    while (i > 0) { const p = (i - 1) >> 1; if (a[p].f <= a[i].f) break; [a[p], a[i]] = [a[i], a[p]]; i = p; } }
  pop() { const a = this.a, top = a[0], last = a.pop();
    if (a.length) { a[0] = last; let i = 0;
      for (;;) { const l = 2 * i + 1, r = l + 1; let m = i;
        if (l < a.length && a[l].f < a[m].f) m = l; if (r < a.length && a[r].f < a[m].f) m = r;
        if (m === i) break; [a[m], a[i]] = [a[i], a[m]]; i = m; } }
    return top; }
  get size() { return this.a.length; }
}

// Hybrid A*: minimise shunts first (big penalty per change of direction), then distance.
// Not complete (fixed step and steering set), so "no" means "no way found", never a proof.
function plan(car, scene, opts = {}) {
  const margin = opts.margin ?? 0.05, step = opts.step ?? 0.3, cell = opts.cell ?? 0.1;
  const nTh = opts.headings ?? 72, steerCost = opts.steerCost ?? 1.5, shuntCost = opts.shuntCost ?? 20, maxStates = opts.maxStates ?? 400000;
  const minRun = opts.minRun ?? 0; // shortest move between two switches of direction (and the last move)
  // sample spacing of the move check (see moveClear): a move passes only if it keeps about margin + delta / 2, so
  // 4 cm (cars, with their 5 cm margin and metres of room) costs a chair in a doorway 2 cm a side; mobility.js asks for less
  const delta = opts.delta;
  const xMin = scene.ox - 12 - car.L, xMax = scene.ox + scene.g + 12 + car.L;
  const ks = opts.ks ?? [-1, -0.5, 0, 0.5, 1].map(f => f / car.R);
  // near-spin turns (wheelchairs): cap the turn per step at maxTurn; cars never reach the cap (unchanged)
  const maxTurn = opts.maxTurn ?? 6 * Math.PI / nTh, turnCost = opts.turnCost ?? 0;
  const stepK = k => Math.min(step, maxTurn / Math.max(Math.abs(k), 1e-12));
  // Starts: driving along the lane from the left (heading 0) and/or the right (heading pi), at any
  // sideways position where the car fits (every cell row), far enough away that the lane is plain there.
  let starts;
  if (opts.start) starts = [opts.start];
  else {
    starts = [];
    const from = opts.approach ?? 'left';
    // rows across the lane, or across scene.entry = [from, to], the part of its width that is open far back where
    // you come from (mobility.js: a narrower stretch on the way)
    const [lo, hi] = scene.entry ?? [0, scene.w], mid = (lo + hi) / 2;
    for (let y = mid; y > lo + car.W / 2; y -= cell) for (const yy of y === mid ? [y] : [y, lo + hi - y]) {
      if (from !== 'right') starts.push([xMin + 2, yy, 0]);
      if (from !== 'left') starts.push([xMax - 2, yy, Math.PI]);
    }
    starts = starts.filter(p => clearance(car, scene, ...p) >= margin);
    // you reach a start by coming straight through the entry strip, however far back it ends (it may end before the
    // starts, where the check above can't see it): keep the gap from its sides too
    if (scene.entry) starts = starts.filter(p => p[1] - car.W / 2 >= lo + margin - 1e-12 && p[1] + car.W / 2 <= hi - margin + 1e-12);
  }
  if (!starts.length || clearance(car, scene, ...starts[0]) < margin) return { ok: false, reason: 'start' };
  const keyDir = opts.keyDir ?? false, off = opts.offset ?? [0, 0, 0];
  const key = (x, y, th, dir = 0) => {
    const a = ((Math.round(th / (2 * Math.PI / nTh) + off[2]) % nTh) + nTh) % nTh;
    return Math.round(x / cell + off[0]) + ',' + Math.round(y / cell + off[1]) + ',' + a + (keyDir ? ',' + dir : '');
  };
  // heuristic: how far the body still sticks out, or the distance the rear-axle centre still has to
  // travel to reach where it must end up (inside the garage, at least m0 from its sides), whichever is more
  const m0 = Math.min(car.W / 2, car.rearOverhang), gx0 = scene.cx - scene.gi / 2 + m0, gx1 = scene.cx + scene.gi / 2 - m0, gy = -scene.t - m0;
  const hw = opts.hWeight ?? 2;
  const h = (x, y, th) => hw * Math.max(Math.max(0, Math.max(...bodyAt(car, x, y, th).map(p => p[1])) + scene.t),
    Math.hypot(Math.max(gx0 - x, 0, x - gx1), Math.max(0, y - gy)));
  const nodes = [], heap = new Heap(), seen = new Map();
  for (const st of starts) {
    const kk = key(...st); if (seen.has(kk)) continue;
    nodes.push({ x: st[0], y: st[1], th: st[2], g: 0, dir: 0, parent: -1, k: 0, run: Infinity });
    seen.set(kk, nodes.length - 1); heap.push({ f: h(...st), i: nodes.length - 1 });
  }
  let expanded = 0;
  while (heap.size) {
    const { i } = heap.pop(); const n = nodes[i];
    if (n.closed) continue; n.closed = true; expanded++;
    if (n.run >= minRun - 1e-9 && inGarage(car, scene, n.x, n.y, n.th)) return { ok: true, path: rebuild(nodes, i), expanded, states: nodes.length };
    if (nodes.length > maxStates) return { ok: false, reason: 'cap', expanded, states: nodes.length };
    const c0 = clearance(car, scene, n.x, n.y, n.th);
    for (const dir of (opts.forwardOnly ? [1] : [1, -1])) for (const k of ks) {
      const sk = stepK(k), [x, y, th] = advance(n.x, n.y, n.th, dir * sk, k);
      if (x < xMin || x > xMax) continue;
      const kk = key(x, y, th, dir);
      if (n.dir && n.dir !== dir && n.run < minRun - 1e-9) continue; // no switching before minRun metres
      const g = n.g + sk + turnCost * Math.abs(k) * sk + (n.dir && n.dir !== dir ? shuntCost : 0) + (k !== n.k ? steerCost : 0);
      const j = seen.get(kk);
      if (j !== undefined && (nodes[j].closed || nodes[j].g <= g)) continue;
      if (!moveClear(car, scene, n.x, n.y, n.th, dir * sk, k, margin, delta, c0)) continue;
      nodes.push({ x, y, th, g, dir, parent: i, k, s: sk, run: dir === n.dir ? n.run + sk : sk });
      seen.set(kk, nodes.length - 1);
      heap.push({ f: g + h(x, y, th), i: nodes.length - 1 });
    }
  }
  return { ok: false, reason: 'exhausted', expanded, states: nodes.length };
}

// Backward search: start from every pose parked inside the garage (facing in or out) and drive out
// until the car is wholly in the lane, then turn it exactly parallel to the lane with one arc. Car moves
// are reversible, so this route run backwards is a way in. The tight part (lining up with the opening)
// is where this search starts, with exact poses, instead of where a forward search has to hit it.
// Returns the way in as segments {dir, k, s} from a lane pose `start` (3 m of plain driving first).
function planBack(car, scene, opts = {}) {
  const margin = opts.margin ?? 0.05, step = opts.step ?? 0.3, cell = opts.cell ?? 0.1;
  const nTh = opts.headings ?? 72, steerCost = opts.steerCost ?? 1.5, shuntCost = opts.shuntCost ?? 20, maxStates = opts.maxStates ?? 400000;
  const minRun = opts.minRun ?? 0; // shortest move between two switches of direction (and the last move)
  // sample spacing of the move check (see moveClear): a move passes only if it keeps about margin + delta / 2, so
  // 4 cm (cars, with their 5 cm margin and metres of room) costs a chair in a doorway 2 cm a side; mobility.js asks for less
  const delta = opts.delta;
  const xMin = scene.ox - 12 - car.L, xMax = scene.ox + scene.g + 12 + car.L;
  const ks = opts.ks ?? [-1, -0.5, 0, 0.5, 1].map(f => f / car.R);
  // near-spin turns (wheelchairs): cap the turn per step at maxTurn; cars never reach the cap (unchanged)
  const maxTurn = opts.maxTurn ?? 6 * Math.PI / nTh, turnCost = opts.turnCost ?? 0;
  const stepK = k => Math.min(step, maxTurn / Math.max(Math.abs(k), 1e-12));
  const target = (opts.approach ?? 'left') === 'right' ? Math.PI : 0;
  const off = opts.offset ?? [0, 0, 0];
  const key = (x, y, th) => {
    const a = ((Math.round(th / (2 * Math.PI / nTh) + off[2]) % nTh) + nTh) % nTh;
    return Math.round(x / cell + off[0]) + ',' + Math.round(y / cell + off[1]) + ',' + a;
  };
  const ys = (x, y, th) => bodyAt(car, x, y, th).map(p => p[1]);
  // the strip of the lane you come along: all of its width, or scene.entry where it is narrower far back (a pose
  // outside that strip can't be driven to in a straight line, so it is no place to end; the drive-up check below
  // would refuse it anyway, this only keeps the search from wandering there)
  const [lo, hi] = scene.entry ?? [0, scene.w];
  const inLane = (x, y, th) => { const v = ys(x, y, th); return Math.min(...v) >= lo + margin && Math.max(...v) <= hi - margin; };
  const hw = opts.hWeight ?? 2;
  const h = (x, y, th) => { const v = ys(x, y, th); return hw * (Math.max(0, lo + margin - Math.min(...v)) + (scene.entry ? Math.max(0, Math.max(...v) - (hi - margin)) : 0)); };
  const nodes = [], heap = new Heap(), seen = new Map();
  for (const th of [-Math.PI / 2, Math.PI / 2])
    // parked poses near the opening only (a big yard would otherwise give thousands of starts)
    for (let x = Math.max(scene.xi0, scene.ox - car.L); x <= Math.min(scene.xi1, scene.ox + scene.g + car.L) + 1e-9; x += cell)
      for (let y = -scene.t; y >= -scene.t - Math.min(scene.d, car.L + 2); y -= cell) {
        // a hair inside, so that the way in, driven forwards with its rounding, still ends wholly inside
        if (!inGarage(car, scene, x, y, th, 1e-6) || clearance(car, scene, x, y, th) < margin) continue;
        const kk = key(x, y, th); if (seen.has(kk)) continue;
        nodes.push({ x, y, th, g: 0, dir: 0, parent: -1, k: 0, run: 0 });
        seen.set(kk, nodes.length - 1); heap.push({ f: h(x, y, th), i: nodes.length - 1 });
      }
  if (!nodes.length) return { ok: false, reason: 'garage' };
  // a way in ends its drive-up lying along the lane inside that strip: if the car is too wide for it, there is none
  if (scene.entry && hi - lo < car.W + 2 * margin) return { ok: false, reason: 'start', states: 0 };
  let expanded = 0;
  while (heap.size) {
    const { i } = heap.pop(); const n = nodes[i];
    if (n.closed) continue; n.closed = true; expanded++;
    if (n.run >= minRun - 1e-9 && inLane(n.x, n.y, n.th)) {
      // finishing arc to lie exactly along the lane
      let d = target - n.th; d = Math.atan2(Math.sin(d), Math.cos(d));
      let fin = null;
      if (Math.abs(d) < 1e-9) fin = { dir: 1, k: 0, s: 0 };
      else if (Math.abs(d) < Math.PI / 3) for (const k of ks.filter(k => k !== 0).sort((u, v) => Math.abs(v) - Math.abs(u))) {
        const sl = d / k, dir = Math.sign(sl);
        const e = advance(n.x, n.y, n.th, sl, k);
        if (inLane(...e) && moveClear(car, scene, n.x, n.y, n.th, sl, k, margin, delta)) { fin = { dir, k, s: Math.abs(sl) }; break; }
      }
      if (fin) {
        // forward-time route: lane pose -> ... -> parked pose
        const segs = [];
        let [x, y, th] = advance(n.x, n.y, n.th, fin.dir * fin.s, fin.k);
        if (fin.s > 0) segs.push({ dir: -fin.dir, k: fin.k, s: fin.s });
        for (let j = i; nodes[j].parent >= 0; j = nodes[j].parent) segs.push({ dir: -nodes[j].dir, k: nodes[j].k, s: nodes[j].s });
        const lead = 3, start = advance(x, y, target, -lead, 0);
        // the whole drive up to here must be clear too, from as far away as a forward search would start (something
        // may stand in the lane, such as an open door: a pose just past it can't be driven to in a straight line);
        // if it isn't, this pose is not the end and the search goes on
        const far = Math.max(lead, target === 0 ? x - (xMin + 2) : xMax - 2 - x);
        if (moveClear(car, scene, ...advance(x, y, target, -far, 0), far, 0, margin, delta))
          return { ok: true, start, segs: tidy([{ dir: 1, k: 0, s: lead }, ...segs]), expanded, states: nodes.length };
      }
    }
    if (nodes.length > maxStates) return { ok: false, reason: 'cap', expanded, states: nodes.length };
    const c0 = clearance(car, scene, n.x, n.y, n.th);
    for (const dir of [1, -1]) for (const k of ks) {
      const sk = stepK(k), [x, y, th] = advance(n.x, n.y, n.th, dir * sk, k);
      if (x < xMin || x > xMax) continue;
      const kk = key(x, y, th);
      if (n.dir && n.dir !== dir && n.run < minRun - 1e-9) continue; // no switching before minRun metres
      const g = n.g + sk + turnCost * Math.abs(k) * sk + (n.dir && n.dir !== dir ? shuntCost : 0) + (k !== n.k ? steerCost : 0);
      const j = seen.get(kk);
      if (j !== undefined && (nodes[j].closed || nodes[j].g <= g)) continue;
      if (!moveClear(car, scene, n.x, n.y, n.th, dir * sk, k, margin, delta, c0)) continue;
      nodes.push({ x, y, th, g, dir, parent: i, k, s: sk, run: dir === n.dir ? n.run + sk : sk });
      seen.set(kk, nodes.length - 1);
      heap.push({ f: g + h(x, y, th), i: nodes.length - 1 });
    }
  }
  return { ok: false, reason: 'exhausted', expanded, states: nodes.length };
}

function rebuild(nodes, i) {
  const out = [];
  for (; i >= 0; i = nodes[i].parent) { const n = nodes[i]; out.push({ x: n.x, y: n.y, th: n.th, dir: n.dir, k: n.k }); }
  out.reverse();
  let shunts = 0;
  for (let j = 2; j < out.length; j++) if (out[j].dir !== out[j - 1].dir) shunts++;
  return { poses: out, shunts };
}


// --- route clean-up ---------------------------------------------------------------------------
// The search moves in 0.3 m steps on a 10 cm grid, so its routes have little forward/back jiggles and
// wandering. Here a route is a list of segments {dir, k, s} (direction, curvature, length) from a start
// pose. We try removing segments and re-fitting the lengths of the others (pattern search), and keep a
// change only if the whole route still passes the same sound check as the search (zero "deficit" below
// means every moveClear would pass) and ends in the garage, and it costs less.
function toSegments(poses) {
  const segs = [];
  for (let i = 1; i < poses.length; i++) {
    const p = poses[i - 1], q = poses[i];
    const s = Math.abs(q.k) < 1e-12 ? Math.hypot(q.x - p.x, q.y - p.y) : Math.abs((q.th - p.th) / q.k);
    const last = segs.at(-1);
    if (last && last.dir === q.dir && last.k === q.k) last.s += s; else segs.push({ dir: q.dir, k: q.k, s });
  }
  return segs;
}
// cost of a route: length, plus a penalty per switch of direction, per change of steering, and per move
// shorter than half a metre (other than the drive along the lane), which needs centimetre-accurate driving
function segCost(segs, steerCost = 1.5, shuntCost = 20, tinyCost = 10) {
  let c = 0;
  for (let i = 0; i < segs.length; i++) {
    c += segs[i].s;
    if (i && segs[i].s < 0.5 && Math.abs(segs[i].k) < 2) c += tinyCost; // a turn on the spot is not a fiddly move
    if (i) { if (segs[i].dir !== segs[i - 1].dir) c += shuntCost; if (segs[i].k !== segs[i - 1].k) c += steerCost; }
  }
  return c;
}
// deficit: sum of shortfalls below the needed clearance at moveClear's own sample points (0 => all clear);
// goal: how far the car still sticks out of the garage at the end (0 => inside).
function evalSegs(car, scene, start, segs, margin, delta = 0.04) {
  let [x, y, th] = start, deficit = 0;
  for (const { dir, k, s } of segs) {
    const speed = 1 + car.rho * Math.abs(k);
    const n = Math.max(1, Math.ceil(s * speed / delta)), need = margin + s * speed / n / 2;
    const h = s * speed / n; // how much clearance can drop from one sample to the next
    for (let i = 0; i <= n; i++) {
      const [a, b, c] = advance(x, y, th, (dir * s * i) / n, k);
      const cl = clearance(car, scene, a, b, c);
      if (cl < need) deficit += need - cl;
      else i += Math.floor((cl - need) / h); // the samples skipped all have clearance >= need: no deficit
    }
    [x, y, th] = advance(x, y, th, dir * s, k);
  }
  const goal = Math.max(0, Math.max(...bodyAt(car, x, y, th).map(p => p[1])) + scene.t);
  return { deficit, goal, end: [x, y, th] };
}
function feasible(car, scene, start, segs, margin) {
  let [x, y, th] = start;
  for (const { dir, k, s } of segs) {
    // moveClear's bound holds for any sample spacing, and a finer one is only less wasteful. A move the search passed
    // in its own steps can fail at the usual spacing once neighbouring steps are merged (the samples fall elsewhere
    // and the route keeps barely more than the margin): look closer before calling it blocked.
    if (![0.04, 0.01, 0.0025].some(delta => moveClear(car, scene, x, y, th, dir * s, k, margin, delta))) return false;
    [x, y, th] = advance(x, y, th, dir * s, k);
  }
  return inGarage(car, scene, x, y, th);
}
function tidy(segs) { // drop empty segments, merge neighbours that drive the same way
  const out = [];
  for (const g of segs) {
    if (g.s < 1e-6) continue;
    const last = out.at(-1);
    if (last && last.dir === g.dir && last.k === g.k) last.s += g.s; else out.push({ ...g });
  }
  return out;
}
// pattern search on segment lengths; f(segs) -> number to minimise (Infinity = reject)
function patternSearch(segs, f, idx, steps = [0.6, 0.3, 0.15, 0.05, 0.02], maxEvals = 400) {
  let best = segs.map(g => ({ ...g })), fb = f(best), evals = 1;
  for (const d of steps) {
    let improved = true;
    while (improved && evals < maxEvals) {
      improved = false;
      for (const i of idx) for (const sgn of [1, -1]) {
        if (i >= best.length) continue;
        const cand = best.map(g => ({ ...g }));
        cand[i].s = Math.max(0, cand[i].s + sgn * d * Math.min(1, 2 / Math.max(Math.abs(cand[i].k), 1e-12)));
        const fc = f(cand); evals++;
        if (fc < fb - 1e-9) { best = cand; fb = fc; improved = true; }
      }
    }
  }
  return { segs: best, f: fb };
}
function smooth(car, scene, start, segs0, margin, opts = {}) {
  // the vehicle model: a plain car by default; trailer.js passes one for a car towing a caravan
  const M = opts.model ?? {
    evalSegs: (st, sg) => evalSegs(car, scene, st, sg, margin, opts.delta),
    feasible: (st, sg) => feasible(car, scene, st, sg, margin),
    advance: (p, d, k) => advance(...p, d, k),
  };
  const deadline = Date.now() + (opts.ms ?? 3000);
  let best = tidy(segs0);
  if (!M.feasible(start, best)) return best;
  const all = sg => sg.map((_, i) => i);
  let improved = true;
  while (improved && Date.now() < deadline) {
    improved = false;
    const cb = segCost(best);
    // candidate edits: fold a segment into the same-direction one two places earlier (turns "sawing",
    // back-forth-back-forth in short moves, into one longer back-and-forth), remove one segment, or
    // two neighbours (a forward/back jiggle)
    const edits = [];
    for (let i = 0; i + 2 < best.length; i++) if (best[i].dir === best[i + 2].dir) edits.push({ at: i, fold: true });
    for (let i = 0; i < best.length; i++) edits.push({ at: i, del: [i] });
    for (let i = 0; i + 1 < best.length; i++) edits.push({ at: i, del: [i, i + 1] });
    const size = e => e.fold ? 0 : e.del.reduce((a, i) => a + best[i].s, 0);
    edits.sort((a, b) => size(a) - size(b));
    for (const e of edits) {
      if (Date.now() > deadline) break;
      // never touch the first segment: it is the drive along the lane, which the step wording relies on
      if (e.at === 0) continue;
      let cand;
      if (e.fold) {
        cand = best.map(g => ({ ...g }));
        cand[e.at].s += cand[e.at + 2].s;
        cand.splice(e.at + 2, 1);
        cand = tidy(cand);
      } else cand = tidy(best.filter((_, i) => !e.del.includes(i)));
      if (segCost(cand) >= cb) continue;
      // segments well before the edit are unchanged: repair only the rest, from the pose they reach
      const m = Math.max(0, Math.min(e.at - 3, cand.length - 1));
      let pm = start;
      for (const g of cand.slice(0, m)) pm = M.advance(pm, g.dir * g.s, g.k);
      const badFrom = sg => { const ev = M.evalSegs(pm, sg); return ev.deficit * 100 + ev.goal; };
      const sub = cand.slice(m);
      const r = patternSearch(sub, badFrom, all(sub), [0.6, 0.3, 0.15, 0.05, 0.02], 300);
      if (r.f > 0) continue;
      const c2 = tidy(cand.slice(0, m).concat(r.segs));
      if (!M.feasible(start, c2)) continue;
      if (segCost(c2) < cb - 1e-6) { best = c2; improved = true; break; }
    }
  }
  // finally shorten what can be shortened
  let p1 = start;
  if (best.length > 1) p1 = M.advance(start, best[0].dir * best[0].s, best[0].k);
  const costFrom = sg => { const ev = M.evalSegs(p1, sg); return ev.deficit === 0 && ev.goal === 0 ? segCost(sg) : Infinity; };
  const rest = best.length > 1 ? best.slice(1) : best;
  const p = patternSearch(rest, costFrom, all(rest), [0.3, 0.1, 0.03], 600);
  const fin = tidy(best.length > 1 ? [best[0], ...p.segs] : p.segs);
  return M.feasible(start, fin) ? fin : best;
}
// segments -> poses in pieces of at most `piece` metres (arc endpoints, as the verifier expects)
function segPoses(start, segs, piece = 0.3) {
  let [x, y, th] = start; const out = [{ x, y, th, dir: 0, k: 0 }];
  for (const { dir, k, s } of segs) {
    const n = Math.max(1, Math.ceil(s / piece), Math.ceil(Math.abs(k) * s / 0.25));
    for (let i = 0; i < n; i++) { [x, y, th] = advance(x, y, th, dir * s / n, k); out.push({ x, y, th, dir, k }); }
  }
  return out;
}

// One full answer for one grid offset and approach: search, then clean up the route.
function solve(car, scene, opts = {}) {
  let start, raw, states;
  if (opts.backward) {
    const r = planBack(car, scene, opts);
    if (!r.ok) return { ok: false, reason: r.reason, states: r.states };
    start = r.start; raw = r.segs; states = r.states;
  } else {
    const r = plan(car, scene, opts);
    if (!r.ok) return { ok: false, reason: r.reason, states: r.states };
    const P = r.path.poses; start = [P[0].x, P[0].y, P[0].th]; raw = toSegments(P); states = r.states;
  }
  const segs = smooth(car, scene, start, raw, opts.margin ?? 0.05, { ms: opts.smoothMs ?? 1500, delta: opts.delta });
  // never hand on a route that steers tighter than the car can or fails the search's own sound check
  if (!segs.every(g => Number.isFinite(g.s) && g.s >= 0 && Math.abs(g.k) <= 1 / car.R * (1 + 1e-9))) return { ok: false, reason: 'internal', states: 0 };
  if (!feasible(car, scene, start, segs, opts.margin ?? 0.05)) return { ok: false, reason: 'internal', states: 0 };
  let shunts = 0;
  for (let i = 1; i < segs.length; i++) if (segs[i].dir !== segs[i - 1].dir) shunts++;
  return { ok: true, start, segs, shunts, cost: segCost(segs), states };
}

if (typeof module !== 'undefined') module.exports = { makeCar, makeScene, bodyAt, clearance, advance, moveClear, inGarage, plan, polyDist, boxPolyDist, toSegments, segCost, evalSegs, feasible, smooth, segPoses, solve, planBack, Heap, boxPolyDistN };
if (typeof self !== 'undefined' && typeof module === 'undefined') self.DriveIn = { makeCar, makeScene, bodyAt, plan, inGarage, toSegments, smooth, segPoses, segCost, solve, advance, Heap, polyDist, clearance, boxPolyDistN };
