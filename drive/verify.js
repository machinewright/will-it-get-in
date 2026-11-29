// Independent route checker: does NOT use core.js's polygon distance or move sampling.
// Samples the route every 2 mm of rear-axle travel (and 0.1 degree of turn), samples the car's
// outline every 5 mm, and checks each point's distance to every solid block (axis-aligned
// rectangles) with the plain point-to-box formula; also checks no block corner lies inside the car.
'use strict';
function boxDist(px, py, [[x0, y0], , [x1, y1]]) {
  const dx = Math.max(x0 - px, 0, px - x1), dy = Math.max(y0 - py, 0, py - y1);
  return Math.hypot(dx, dy);
}
function outline(car) {
  const pts = [], b = car.body, n4 = b.length;
  for (let i = 0; i < n4; i++) {
    const [a0, b0] = b[i], [a1, b1] = b[(i + 1) % n4];
    const n = Math.ceil(Math.hypot(a1 - a0, b1 - b0) / 0.005);
    for (let j = 0; j < n; j++) pts.push([a0 + (a1 - a0) * j / n, b0 + (b1 - b0) * j / n]);
  }
  return pts;
}
function poseOK(car, scene, pts, x, y, th, need) {
  const c = Math.cos(th), s = Math.sin(th);
  for (const [a, b] of pts) {
    const px = x + a * c - b * s, py = y + a * s + b * c;
    for (const o of scene.obstacles) if (boxDist(px, py, o) < need) return false;
  }
  // block corners inside the car body (car frame test)
  const [[ra], , [fa]] = car.body, hw = car.W / 2, quad = car.body.length === 4;
  for (const o of scene.obstacles) for (const [ox, oy] of o) {
    const dx = ox - x, dy = oy - y, u = dx * c + dy * s, v = -dx * s + dy * c;
    if (quad ? (u > ra && u < fa && Math.abs(v) < hw) : inConvex(car.body, u, v)) return false;
  }
  return true;
}
// poses: [{x,y,th,dir,k}], each pose reached from the previous one by an arc of curvature k.
function verifyPath(car, scene, poses, need) {
  const pts = outline(car);
  for (let i = 1; i < poses.length; i++) {
    const p = poses[i - 1], q = poses[i];
    const steps = Math.max(1, Math.ceil(Math.max(Math.hypot(q.x - p.x, q.y - p.y) / 0.002, Math.abs(q.th - p.th) / 0.0017)));
    // reconstruct the arc from its endpoints (independent of core.advance)
    for (let j = 0; j <= steps; j++) {
      const f = j / steps; let x, y, th;
      if (Math.abs(q.th - p.th) < 1e-9) { x = p.x + (q.x - p.x) * f; y = p.y + (q.y - p.y) * f; th = p.th; }
      else {
        // centre of turn: on the normal through p at signed radius r = 1/k
        const r = 1 / q.k, cx = p.x - r * Math.sin(p.th), cy = p.y + r * Math.cos(p.th);
        th = p.th + (q.th - p.th) * f; x = cx + r * Math.sin(th); y = cy - r * Math.cos(th);
      }
      if (!poseOK(car, scene, pts, x, y, th, need)) return { ok: false, at: i, f };
    }
    // the arc must really end at q (catches a mismatched k)
    if (Math.abs(q.th - p.th) > 1e-9) {
      const r = 1 / q.k, cx = p.x - r * Math.sin(p.th), cy = p.y + r * Math.cos(p.th);
      if (Math.hypot(cx + r * Math.sin(q.th) - q.x, cy - r * Math.cos(q.th) - q.y) > 1e-6) return { ok: false, at: i, arc: true };
      if (Math.abs(q.k) > 1 / car.R + 1e-9) return { ok: false, at: i, tooTight: true };
    }
  }
  return { ok: true };
}

// Caravan routes. Independent of trailer.js: integrates the trailer angle with plain Euler steps of 1 mm
// (d psi/ds = (sin(th - psi) - c k cos(th - psi)) / Lt), moves the car along exact arcs, samples both
// outlines every 5 mm, and checks every 4 mm of travel. rig: { car, c, Lt, poly (trailer outline in its frame,
// origin at its axle), jack }. segs: [{dir, k, s}] from start [x, y, th, psi].
function outlinePts(poly, step = 0.005) {
  const pts = [];
  for (let i = 0; i < poly.length; i++) {
    const [a0, b0] = poly[i], [a1, b1] = poly[(i + 1) % poly.length];
    const n = Math.ceil(Math.hypot(a1 - a0, b1 - b0) / step);
    for (let j = 0; j < n; j++) pts.push([a0 + (a1 - a0) * j / n, b0 + (b1 - b0) * j / n]);
  }
  return pts;
}
function inConvex(poly, px, py) { // strictly inside a convex polygon given in counter-clockwise order
  for (let i = 0; i < poly.length; i++) {
    const [ax, ay] = poly[i], [bx, by] = poly[(i + 1) % poly.length];
    if ((bx - ax) * (py - ay) - (by - ay) * (px - ax) <= 0) return false;
  }
  return true;
}
function verifyRig(rig, scene, start, segs, need) {
  const carPts = outlinePts(rig.car.body), trPts = outlinePts(rig.poly);
  const reachC = carPts.reduce((m, [a, b]) => Math.max(m, Math.hypot(a, b)), 0);
  const reachT = trPts.reduce((m, [a, b]) => Math.max(m, Math.hypot(a, b)), 0);
  let [x, y, th, ps] = start, travelled = 0, nextCheck = 0;
  const check = () => {
    if (Math.abs(Math.atan2(Math.sin(th - ps), Math.cos(th - ps))) > rig.jack + 1e-3) return 'jackknife';
    const hx = x - rig.c * Math.cos(th), hy = y - rig.c * Math.sin(th);
    const ax = hx - rig.Lt * Math.cos(ps), ay = hy - rig.Lt * Math.sin(ps);
    for (const [ox, oy, cth, pts, reach, body] of [[x, y, th, carPts, reachC, rig.car.body], [ax, ay, ps, trPts, reachT, rig.poly]]) {
      const co = Math.cos(cth), si = Math.sin(cth);
      const near = scene.obstacles.filter(o => boxDist(ox, oy, o) < reach + need);
      for (const [a, b] of pts) { const px = ox + a * co - b * si, py = oy + a * si + b * co; for (const o of near) if (boxDist(px, py, o) < need) return 'touch'; }
      const world = body.map(([a, b]) => [ox + a * co - b * si, oy + a * si + b * co]);
      for (const o of near) for (const [qx, qy] of o) if (inConvex(world, qx, qy)) return 'corner inside';
    }
    // the car must not overlap its own caravan (box, or the A-frame rig.inner describes)
    if (rig.inner) {
      const co = Math.cos(th), si = Math.sin(th), ct = Math.cos(ps), st = Math.sin(ps);
      const carW = rig.car.body.map(([a, b]) => [x + a * co - b * si, y + a * si + b * co]);
      for (const P of rig.inner) {
        const W = P.map(([a, b]) => [ax + a * ct - b * st, ay + a * st + b * ct]);
        for (const [px, py] of carPts.map(([a, b]) => [x + a * co - b * si, y + a * si + b * co])) if (inConvex(W, px, py)) return 'car hits caravan';
        for (const [px, py] of outlinePts(P).map(([a, b]) => [ax + a * ct - b * st, ay + a * st + b * ct])) if (inConvex(carW, px, py)) return 'car hits caravan';
      }
    }
    return null;
  };
  let why = check();
  if (why) return { ok: false, at: 0, why };
  for (let i = 0; i < segs.length; i++) {
    const { dir, k, s } = segs[i];
    if (Math.abs(k) > 1 / rig.car.R + 1e-9) return { ok: false, at: i, why: 'too tight' };
    const n = Math.max(1, Math.round(s / 0.001)), h = dir * s / n;
    for (let j = 0; j < n; j++) {
      ps += h * (Math.sin(th - ps) - rig.c * k * Math.cos(th - ps)) / rig.Lt;
      if (Math.abs(k) < 1e-12) { x += h * Math.cos(th); y += h * Math.sin(th); }
      else { const t2 = th + h * k; x += (Math.sin(t2) - Math.sin(th)) / k; y -= (Math.cos(t2) - Math.cos(th)) / k; th = t2; }
      travelled += Math.abs(h);
      if (travelled >= nextCheck || j === n - 1) { why = check(); if (why) return { ok: false, at: i, why }; nextCheck = travelled + 0.004; }
    }
  }
  // body (all but the A-frame tip, index 2) through the opening
  const hx = x - rig.c * Math.cos(th), hy = y - rig.c * Math.sin(th), ax = hx - rig.Lt * Math.cos(ps), ay = hy - rig.Lt * Math.sin(ps);
  const through = rig.poly.every(([a, b], i) => i === 2 || ay + a * Math.sin(ps) + b * Math.cos(ps) <= -scene.t + 1e-9);
  return through ? { ok: true, end: [x, y, th, ps] } : { ok: false, why: 'not through' };
}
module.exports = { verifyPath, verifyRig };
