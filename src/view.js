// Draws the scene and the box at a pose on a canvas: a simple perspective view (or straight down from above).
// The walls are drawn as in a cutaway model: those behind the way through stand at full height, those in front of it
// are cut off just above the floor (with a faint outline where they face you); the walkable floor is tinted.

import { holdsFor, rotation, orient, liftOf, rampAt } from './geom.js';

export function makeView(canvas, scene, dims) {
  const ctx = canvas.getContext('2d');
  const W = scene.window; // { x0, x1, y0, y1 }: the part of the floor plan worth showing
  const cx = (W.x0 + W.x1) / 2, cy = (W.y0 + W.y1) / 2;
  const span = Math.max(W.x1 - W.x0, W.y1 - W.y0);
  // Wall prisms clipped to the window, up to the ceiling.
  const top = scene.ceiling;
  const blocks = scene.blocks.map((b) => ({ x0: Math.max(b.x0, W.x0), x1: Math.min(b.x1, W.x1), y0: Math.max(b.y0, W.y0), y1: Math.min(b.y1, W.y1), zb: b.zb }))
    .filter((b) => b.x1 > b.x0 + 0.01 && b.y1 > b.y0 + 0.01);
  let mode = 'angled', route = [], track = [];

  // The wall surfaces: every stretch of a block's side that has free floor in front of it, with a slab WALL_T thick
  // behind it (the blocks themselves are as thick as the model happens to make them, which says nothing to the eye).
  const WALL_T = 9, STUB = 7;
  const solidAt = (x, y) => scene.blocks.some((b) => b.zb === 0 && x > b.x0 && x < b.x1 && y > b.y0 && y < b.y1);
  const inWin = (x, y) => x > W.x0 && x < W.x1 && y > W.y0 && y < W.y1;
  const panels = [];
  for (const b of blocks) {
    if (b.zb !== 0) continue;
    // side: fixed coordinate c on axis ax (0: x, 1: y), outward normal sign sg, running from s0 to s1 on the other axis
    for (const [ax, c, sg, lo, hi] of [[0, b.x0, -1, b.y0, b.y1], [0, b.x1, 1, b.y0, b.y1], [1, b.y0, -1, b.x0, b.x1], [1, b.y1, 1, b.x0, b.x1]]) {
      const freeAt = (s) => { const o = c + sg * 0.5, x = ax ? s : o, y = ax ? o : s; return inWin(x, y) && !solidAt(x, y); };
      const n = Math.max(1, Math.ceil((hi - lo) / 2));
      let from = null;
      for (let i = 0; i <= n; i++) {
        const ok = i < n && freeAt(lo + (i + 0.5) * (hi - lo) / n);
        if (ok && from === null) from = lo + i * (hi - lo) / n;
        if (!ok && from !== null) {
          const to = lo + i * (hi - lo) / n, d = Math.min(WALL_T, ax ? b.y1 - b.y0 : b.x1 - b.x0), c2 = c - sg * d;
          // where the wall runs on into a corner with another wall, the slab does too
          const m = c - sg * d / 2, on = (s) => (ax ? solidAt(s, m) : solidAt(m, s));
          const e0 = on(from - d / 2) ? from - d : from, e1 = on(to + d / 2) ? to + d : to;
          const box = ax ? { x0: e0, x1: e1, y0: Math.min(c, c2), y1: Math.max(c, c2) } : { x0: Math.min(c, c2), x1: Math.max(c, c2), y0: e0, y1: e1 };
          panels.push({ ax, c, sg, s0: from, s1: to, box, of: b });
          from = null;
        }
      }
    }
  }
  // Points of the free floor, to tell which walls stand in front of it as seen from the camera.
  const samples = [];
  { const st = Math.max(8, span / 40);
    for (let x = W.x0 + st / 2; x < W.x1; x += st) for (let y = W.y0 + st / 2; y < W.y1; y += st) if (!solidAt(x, y)) samples.push([x, y]); }
  // Does the wall surface p, at its full height, hide the free floor (or the air 60 cm over it) from the eye?
  // (More than a sliver of it: over 3% of the points.)
  function hides(p, eye) {
    let n = 0; const most = Math.max(3, 0.03 * 2 * samples.length);
    for (const [x, y] of samples) for (const z of [0, 60]) {
      const q = [x, y, z], e = eye[p.ax], t = (p.c - e) / (q[p.ax] - e);
      if (!(t > 0 && t < 0.999)) continue;
      const o = p.ax ? 0 : 1, s = eye[o] + t * (q[o] - eye[o]), zz = eye[2] + t * (z - eye[2]);
      if (s > p.s0 && s < p.s1 && zz > 0 && zz < top && Math.abs(q[p.ax] - p.c) > 1 && ++n >= most) return true;
    }
    return false;
  }

  function camera() {
    if (mode === 'above') { // straight down from far away: practically a floor plan, north (+y) up
      const dist = span * 50;
      return { eye: [cx, cy, dist], f: [0, 0, -1], r: [1, 0, 0], u: [0, 1, 0], dist };
    }
    // Look from the side the box comes from (scene.viewFrom: angle in the floor plan, radians), raised.
    const az = scene.viewFrom ?? -Math.PI / 2, el = mode === 'above' ? Math.PI / 2 - 1e-3 : scene.viewEl ?? 0.95;
    const dist = span * (scene.viewOrtho ? 50 : 2.6); // (far away: practically a side elevation)
    const eye = [cx + Math.cos(az) * Math.cos(el) * dist, cy + Math.sin(az) * Math.cos(el) * dist, (scene.viewZ ?? top * 0.35) + Math.sin(el) * dist];
    const target = [cx, cy, mode === 'above' ? 0 : scene.viewZ ?? top * 0.2];
    const f = norm(sub(target, eye)), r = norm(cross(f, [0, 0, 1])), u = cross(r, f);
    return { eye, f, r, u, dist };
  }

  // A wall stands at full height only if it hides none of the way through; the others are cut off low, as in a model.
  // (Worked out once for each of the two views.)
  const splits = {};
  function splitFor(cam) {
    if (splits[mode]) return splits[mode];
    const split = splits[mode] = panels.map((p) => {
      const mid = p.ax ? [(p.s0 + p.s1) / 2, p.c, 0] : [p.c, (p.s0 + p.s1) / 2, 0], n = p.ax ? [0, p.sg, 0] : [p.sg, 0, 0];
      const towards = dot(n, sub(cam.eye, mid)) > 0;
      return { p, towards, hides: towards && hides(p, cam.eye) };
    });
    // one piece of wall is drawn one way: if any side of it that faces you is in the way, all of it is cut
    for (const s of split) s.back = mode !== 'above' && s.towards && !split.some((o) => o.p.of === s.p.of && o.hides);
    return split;
  }

  // How far to zoom and where to centre so that everything drawn fits (the floor, the walls as high as they are drawn,
  // what hangs overhead, the stairs, and the box all along its route): measured at zoom 1, then scaled with a margin.
  function frameFor(cam, split, w, h) {
    const pts = [], flat = mode === 'above';
    for (const x of [W.x0, W.x1]) for (const y of [W.y0, W.y1]) pts.push([x, y, 0]);
    if (!flat) {
      for (const s of split) if (s.back || s.towards || scene.stairs) for (const x of [s.p.box.x0, s.p.box.x1]) for (const y of [s.p.box.y0, s.p.box.y1]) pts.push([x, y, top]);
      for (const b of blocks) if (b.zb > 0) for (const x of [b.x0, b.x1]) for (const y of [b.y0, b.y1]) pts.push([x, y, top]);
      pts.push(...route);
    }
    let a = Infinity, b = -Infinity, c = Infinity, d = -Infinity;
    for (const p of pts) { const q = sub(p, cam.eye), z = dot(q, cam.f), X = dot(q, cam.r) * cam.dist / z, Y = dot(q, cam.u) * cam.dist / z; a = Math.min(a, X); b = Math.max(b, X); c = Math.min(c, Y); d = Math.max(d, Y); }
    return { k: 0.94 * Math.min(w / (b - a), h / (d - c)), mx: (a + b) / 2, my: (c + d) / 2 };
  }

  function project(cam, p, w, h) {
    const d = sub(p, cam.eye), z = dot(d, cam.f), k = cam.dist / z, F = cam.frame;
    return [w / 2 + (dot(d, cam.r) * k - F.mx) * F.k, h / 2 - (dot(d, cam.u) * k - F.my) * F.k, z];
  }

  function prism(x0, x1, y0, y1, z0, z1) {
    const v = [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]];
    return [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]].map((f) => f.map((i) => v[i]));
  }

  function boxFaces(pose) {
    const o = orient(dims, rotation(holdsFor(dims)[pose.hold], pose.yaw, pose.pitch));
    const lift = scene.ramp ? liftOf(scene.ramp, o, pose.y) : 0; // carried up the stairs
    const V = [];
    for (let i = 0; i < o.verts.length / 3; i++) V.push([pose.x + o.verts[3 * i], pose.y + o.verts[3 * i + 1], lift + o.verts[3 * i + 2]]);
    // Each part's vertices are indexed by bits (1: +length, 2: +depth, 4: +height).
    const F = [[0, 2, 6, 4], [1, 5, 7, 3], [0, 4, 5, 1], [2, 3, 7, 6], [0, 1, 3, 2], [4, 6, 7, 5]];
    const faces = [];
    for (let q = 0; q < V.length / 8; q++) for (const f of F) faces.push(f.map((i) => V[8 * q + i]));
    return { faces, V };
  }

  function draw(pose) {
    const dpr = window.devicePixelRatio || 1, w = canvas.clientWidth, h = canvas.clientHeight;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const cam = camera(), split = splitFor(cam); cam.frame = frameFor(cam, split, w, h);
    const P = (p) => project(cam, p, w, h);
    const poly = (pts, fill, stroke, lw = 1) => {
      ctx.beginPath(); pts.forEach((p, i) => { const q = P(p); if (i) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]); }); ctx.closePath();
      if (fill) { ctx.fillStyle = fill; ctx.fill(); }
      if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw; ctx.stroke(); }
    };
    const facing = (f) => { const n = cross(sub(f[1], f[0]), sub(f[2], f[0])); return dot(n, sub(cam.eye, f[0])) > 0; };
    const sorted = (fs) => fs.filter(facing).map((f) => ({ f, d: dot(sub(centroid(f), cam.eye), cam.f) })).sort((p, q) => q.d - p.d).map((o) => o.f);
    const rect = (r, z) => [[r.x0, r.y0, z], [r.x1, r.y0, z], [r.x1, r.y1, z], [r.x0, r.y1, z]];
    const level = (f) => f.every((p) => p[2] === f[0][2]);
    const CUT = '#3a404c', EDGE = 'rgba(58,64,76,0.55)';
    // Floor: tinted where you can walk, left as paper where the model is solid.
    poly(rect(W, 0), '#eceff4', null);
    for (const b of blocks) if (b.zb === 0) poly(rect(b, 0), '#fff', null);
    const above = mode === 'above', stairs = !!scene.stairs;
    const wallFace = (f) => {
      if (level(f)) return poly(f, CUT, CUT, 0.6); // the cut top
      const n = norm(cross(sub(f[1], f[0]), sub(f[2], f[0])));
      const k = Math.round(214 + 22 * Math.abs(n[0])); // the two wall directions get two greys
      poly(f, `rgb(${k},${k + 3},${k + 8})`, EDGE, 1);
    };
    for (const f of sorted(split.filter((s) => s.back).flatMap((s) => prism(s.p.box.x0, s.p.box.x1, s.p.box.y0, s.p.box.y1, 0, top)))) wallFace(f);
    // Stairs: each step as a solid block, then the floor above, drawn back to front.
    if (scene.stairs) {
      const st = scene.stairs, H = st.n * st.rise, xr = st.turn ? W.x1 : st.w;
      const solids = [];
      for (let i = 1; i < st.n; i++) solids.push(prism(0, st.w, (i - 1) * st.going, i * st.going, 0, i * st.rise));
      solids.push(prism(0, xr, st.Y0, W.y1, 0, H));
      for (const f of sorted(solids.flat())) { const up = level(f) && f[0][2] > 0; poly(f, up ? '#f3f5f8' : '#c9ced8', EDGE); }
    }
    // The walls in front: only their foot (seen from above: every wall is drawn like this, as on a floor plan).
    if (above) for (const s of split) poly(rect(s.p.box, 0), CUT, null);
    else if (!stairs) for (const f of sorted(split.filter((s) => !s.back).flatMap((s) => prism(s.p.box.x0, s.p.box.x1, s.p.box.y0, s.p.box.y1, 0, STUB)))) poly(f, CUT, CUT, 0.6);
    if (pose) {
      const { faces, V } = boxFaces(pose);
      // Where its middle travels, on the floor.
      if (track.length > 1 && !stairs) {
        ctx.save(); ctx.setLineDash([2, 6]); ctx.lineCap = 'round'; ctx.strokeStyle = 'rgba(35,74,166,0.6)'; ctx.lineWidth = 1.6; ctx.beginPath();
        let pen = false; // only the part over the floor that is shown
        for (let i = 1; i < track.length; i++) {
          const A = track[i - 1], B = track[i], k = Math.max(1, Math.ceil(Math.hypot(B[0] - A[0], B[1] - A[1]) / 5));
          for (let j = i === 1 ? 0 : 1; j <= k; j++) {
            const x = A[0] + (B[0] - A[0]) * j / k, y = A[1] + (B[1] - A[1]) * j / k;
            if (!inWin(x, y)) { pen = false; continue; }
            const q = P([x, y, 0]); if (pen) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]); pen = true;
          }
        }
        ctx.stroke(); ctx.restore();
      }
      // Shadow: the convex hull of the corners on the floor.
      const hull = convexHull(V.map((v) => [v[0], v[1]]));
      poly(hull.map(([x, y]) => [x, y, scene.ramp ? rampAt(scene.ramp, y) + 0.5 : 0]), 'rgba(30,40,60,0.22)', null);
      const light = norm([0.3, -0.5, 0.8]);
      for (const f of sorted(faces)) {
        const n = norm(cross(sub(f[1], f[0]), sub(f[2], f[0])));
        const k = 0.55 + 0.45 * Math.max(0, dot(n, light));
        poly(f, `rgb(${Math.round(47 * k + 14)},${Math.round(95 * k + 18)},${Math.round(208 * k + 22)})`, '#1b3d8f', 1.2);
      }
    }
    // Over the box, see-through: what hangs overhead (the wall above a door, the floor above the stairs), and the
    // outline of the cut walls that face you, so a doorway keeps its sides.
    for (const b of blocks) if (b.zb > 0) {
      if (above) { ctx.save(); ctx.setLineDash([5, 4]); poly(rect(b, 0), null, 'rgba(122,75,0,0.8)', 1.2); ctx.restore(); continue; }
      for (const f of sorted(prism(b.x0, b.x1, b.y0, b.y1, b.zb, top))) poly(f, 'rgba(190,140,70,0.34)', 'rgba(122,75,0,0.55)');
    }
    if (!above && !stairs) for (const s of split) if (!s.back && s.towards) {
      const p = s.p, f = p.ax ? [[p.s0, p.c, 0], [p.s1, p.c, 0], [p.s1, p.c, top], [p.s0, p.c, top]] : [[p.c, p.s0, 0], [p.c, p.s1, 0], [p.c, p.s1, top], [p.c, p.s0, top]];
      poly(f, 'rgba(120,130,148,0.07)', 'rgba(58,64,76,0.38)');
    }
  }

  return { draw, setMode: (m) => { mode = m; }, setRoute: (poses) => { route = poses.flatMap((p) => boxFaces(p).V); track = poses.map((p) => [p.x, p.y]); if (Math.hypot(track.at(-1)[0] - track[0][0], track.at(-1)[1] - track[0][1]) < 40) track = []; } };
}

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const centroid = (f) => [0, 1, 2].map((r) => f.reduce((s, p) => s + p[r], 0) / f.length);

function convexHull(pts) {
  const p = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [], hi = [];
  for (const q of p) { while (lo.length >= 2 && cr(lo.at(-2), lo.at(-1), q) <= 0) lo.pop(); lo.push(q); }
  for (const q of p.reverse()) { while (hi.length >= 2 && cr(hi.at(-2), hi.at(-1), q) <= 0) hi.pop(); hi.push(q); }
  return lo.slice(0, -1).concat(hi.slice(0, -1));
}
