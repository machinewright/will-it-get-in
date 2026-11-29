// Drawing for the driving pages: a floor plan at true scale with lettered measurements, and a small drawing of the
// vehicle with numbered ones. The letters and numbers are the ones on the form's fields.
export const C = { wall: '#3a404c', floor: '#ffffff', ink: '#15181e', muted: '#667080', line: '#c9ced6', main: '#2f5fd0', mainDark: '#1b3d8f', tow: '#d08a2e', towDark: '#8a5614', glass: '#e9effb', door: '#9a6a35' };
const FONT = 'Inter, system-ui, sans-serif';

// Size the canvas to its box. Returns { ctx, w, h } in CSS pixels.
export function prepare(canvas) {
  const dpr = window.devicePixelRatio || 1, w = canvas.clientWidth, h = canvas.clientHeight;
  const W = Math.round(w * dpr), H = Math.round(h * dpr);
  if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, w, h);
  return { ctx, w, h };
}
// Map the box [x0,x1]×[y0,y1] (metres, y up) into w×h, centred, same scale both ways.
export function fit(box, w, h, pad = 0) {
  const k = Math.min((w - 2 * pad) / (box.x1 - box.x0), (h - 2 * pad) / (box.y1 - box.y0));
  const ox = (w - (box.x1 - box.x0) * k) / 2, oy = (h - (box.y1 - box.y0) * k) / 2;
  const x0 = box.x0 - ox / k, y1 = box.y1 + oy / k;
  return { k, X: (x) => (x - x0) * k, Y: (y) => (y1 - y) * k, x0, x1: x0 + w / k, y0: y1 - h / k, y1 };
}
export function path(ctx, V, pts) { ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(V.X(x), V.Y(y)) : ctx.moveTo(V.X(x), V.Y(y)))); ctx.closePath(); }
export function fill(ctx, V, pts, color) { path(ctx, V, pts); ctx.fillStyle = color; ctx.fill(); }
export function walls(ctx, V, obstacles) {
  ctx.fillStyle = C.wall;
  for (const o of obstacles) {
    const ax = Math.max(o[0][0], V.x0 - 1), ay = Math.max(o[0][1], V.y0 - 1), bx = Math.min(o[2][0], V.x1 + 1), by = Math.min(o[2][1], V.y1 + 1);
    if (ax < bx && ay < by) ctx.fillRect(V.X(ax) - 0.3, V.Y(by) - 0.3, (bx - ax) * V.k + 0.6, (by - ay) * V.k + 0.6);
  }
}
export function text(ctx, s, x, y, { color = C.muted, size = 12, weight = 500, align = 'center' } = {}) {
  ctx.font = `${weight} ${size}px ${FONT}`; ctx.textAlign = align; ctx.textBaseline = 'middle'; ctx.fillStyle = color; ctx.fillText(s, x, y);
}
export function tag(ctx, s, x, y) {
  ctx.beginPath(); ctx.arc(x, y, 9.5, 0, 7); ctx.fillStyle = C.ink; ctx.fill();
  ctx.lineWidth = 1.5; ctx.strokeStyle = '#fff'; ctx.stroke();
  text(ctx, s, x, y + 0.5, { color: '#fff', size: 11, weight: 650 });
}
// A measurement in pixels: a thin line with end ticks and its tag in the middle (or beside it when it's short).
export function dim(ctx, x1, y1, x2, y2, label, { side = 1 } = {}) {
  const L = Math.hypot(x2 - x1, y2 - y1), ux = L ? (x2 - x1) / L : 1, uy = L ? (y2 - y1) / L : 0;
  ctx.strokeStyle = C.ink; ctx.lineWidth = 1.25; ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2);
  for (const [x, y] of [[x1, y1], [x2, y2]]) { ctx.moveTo(x - uy * 4, y + ux * 4); ctx.lineTo(x + uy * 4, y - ux * 4); }
  ctx.stroke();
  const off = L < 30 ? 15 * side : 0;
  tag(ctx, label, (x1 + x2) / 2 - uy * off, (y1 + y2) / 2 + ux * off);
}
const place = (p, pts) => { const c = Math.cos(p.th), s = Math.sin(p.th); return pts.map(([a, b]) => [p.x + a * c - b * s, p.y + a * s + b * c]); };
const box = (a0, a1, b0, b1) => [[a0, b0], [a1, b0], [a1, b1], [a0, b1]];
// Turned by d radians about (a, b): front wheels.
const wheel = (a, b, len, wid, d = 0) => { const c = Math.cos(d), s = Math.sin(d); return box(-len / 2, len / 2, -wid / 2, wid / 2).map(([u, v]) => [a + u * c - v * s, b + u * s + v * c]); };
// The outlines drawn are exactly the ones that were checked: no rounded corners, nothing sticking out (wheels are inside).
export function car(ctx, V, c, p, k = 0) {
  const f = c.B + c.F, r = -c.rearOverhang, w = c.W / 2;
  fill(ctx, V, place(p, box(r, f, -w, w)), C.main);
  const d = Math.atan(k * c.B), y = w - 0.16;
  for (const sg of [-1, 1]) { fill(ctx, V, place(p, wheel(0, sg * y, 0.6, 0.18)), C.mainDark); fill(ctx, V, place(p, wheel(c.B, sg * (y - 0.06), 0.56, 0.17, d)), C.mainDark); }
  const L = f - r, iw = w - 0.2;
  fill(ctx, V, place(p, [[f - 0.36 * L, -iw], [f - 0.27 * L, -iw - 0.05], [f - 0.27 * L, iw + 0.05], [f - 0.36 * L, iw]]), C.glass);
  fill(ctx, V, place(p, [[r + 0.1 * L, -iw], [r + 0.15 * L, -iw + 0.05], [r + 0.15 * L, iw - 0.05], [r + 0.1 * L, iw]]), C.glass);
}
// Chair or scooter: its outline, drive (or back) wheels, and an arrow at the front.
export function device(ctx, V, d, p) {
  fill(ctx, V, place(p, d.body), C.main);
  for (const sg of [-1, 1]) fill(ctx, V, place(p, box(Math.max(-0.15, -d.rearOverhang), Math.min(0.15, d.front), sg > 0 ? d.W / 2 - 0.05 : -d.W / 2, sg > 0 ? d.W / 2 : -d.W / 2 + 0.05)), C.mainDark);
  fill(ctx, V, place(p, [[d.front - 0.17, -0.08], [d.front - 0.05, 0], [d.front - 0.17, 0.08]]), C.glass);
}
export function outline(ctx, V, pts, color, dash = []) { path(ctx, V, pts); ctx.setLineDash(dash); ctx.strokeStyle = color; ctx.lineWidth = 1.25; ctx.stroke(); ctx.setLineDash([]); }
// The floor the vehicle sweeps over, as one even tint (drawn opaque off screen, then laid down faintly).
export function sweep(canvas, V, shapes) {
  const off = document.createElement('canvas'); off.width = canvas.width; off.height = canvas.height;
  const o = off.getContext('2d'), dpr = window.devicePixelRatio || 1; o.setTransform(dpr, 0, 0, dpr, 0, 0);
  for (const { pts, color } of shapes) fill(o, V, pts, color);
  return (ctx, w, h) => { ctx.save(); ctx.globalAlpha = 0.14; ctx.drawImage(off, 0, 0, w, h); ctx.restore(); };
}
// Vehicle drawing for the form. parts: closed outlines {pts, color}; spans: {a, b, n, row} along the length
// (row > 0 above, < 0 below), widths: {at, from, to, n} across it. Front is to the right.
export function vehicle(canvas, { parts, spans, widths = [] }) {
  const { ctx, w, h } = prepare(canvas); if (!w) return;
  const all = parts.flatMap((q) => q.pts), xs = all.map((q) => q[0]), ys = all.map((q) => q[1]);
  const up = Math.max(0, ...spans.map((s) => s.row)), down = Math.max(0, ...spans.map((s) => -s.row)), R = 25, side = 34;
  const b = { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
  const V0 = fit(b, w - 2 * side, h - (up + down) * R - 12), V = { ...V0, X: (x) => side + V0.X(x), Y: (y) => up * R + 6 + V0.Y(y) };
  for (const q of parts) fill(ctx, V, q.pts, q.color);
  for (const s of spans) {
    const y = s.row > 0 ? V.Y(b.y1) - s.row * R + 9 : V.Y(b.y0) - s.row * R - 9;
    ctx.strokeStyle = C.line; ctx.lineWidth = 1;
    for (const x of [s.a, s.b]) { ctx.beginPath(); ctx.moveTo(V.X(x), y); ctx.lineTo(V.X(x), s.row > 0 ? V.Y(b.y1) : V.Y(b.y0)); ctx.stroke(); }
    dim(ctx, V.X(s.a), y, V.X(s.b), y, s.n);
  }
  for (const s of widths) { const x = s.at === 'back' ? V.X(b.x0) - 16 : V.X(b.x1) + 16; dim(ctx, x, V.Y(s.to), x, V.Y(s.from), s.n, { side: s.at === 'back' ? -1 : 1 }); }
}
