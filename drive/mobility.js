// Mobility scooters and wheelchairs on top of core.js. Units: metres, radians.
// A device is a car-like object for core.js: body polygon in the frame of the point that moves without
// sliding sideways (scooter: rear axle centre; wheelchair: centre of the drive-wheel axle), its smallest
// turning radius R for that point, and rho (farthest body point from it).
'use strict';
const core = typeof module !== 'undefined' ? require('./core.js') : self.DriveIn;

// kind: 'scooter' (front wheel(s) steer, rear wheels drive), or 'chair' (two drive wheels that can turn
// in opposite directions, so it turns on the spot about the middle of the drive axle).
// length, width: overall, including footplates, the rider's feet and knees, tiller, baskets.
// axleFromBack: distance from the back of the device to the drive axle (scooter: rear axle).
// Scooter only: wheelbase (rear axle to front axle) and turnRadius as the maker quotes it. Both common
// definitions in the trade (the radius of the circle needed to turn round, or half of the "turning
// circle" diameter) are the circle swept by the outermost corner, so we read it that way.
// Optional frontWidth / frontLength: the front part (footplates and feet, or a 3-wheel scooter's nose) is narrower:
// full width up to frontLength from the front, then a straight taper to frontWidth at the very front.
// Measure so the real outline lies inside that shape.
function makeDevice({ kind, length: L, width: W, axleFromBack: a, wheelbase: B, turnRadius: X, frontWidth: Wf, frontLength: Lf }) {
  if (!(W > 0.3 && W < 1.5)) throw new Error('the width should be between 30 and 150 cm (12 to 59 in). Is it in the right units?');
  if (!(L > 0.5 && L < 2.6)) throw new Error('the length should be between 50 and 260 cm (20 to 102 in). Is it in the right units?');
  if (!(a >= 0 && a <= L)) throw new Error('the drive wheels must be within the length of the device');
  const front = L - a, back = a;
  if (Wf !== undefined && Lf > 0 && Wf > W + 1e-6) throw new Error('the front is wider than the widest point. Enter the widest measurement of all as the width');
  let body = [[-back, -W / 2], [front, -W / 2], [front, W / 2], [-back, W / 2]];
  if (Wf !== undefined && Wf < W - 1e-6 && Lf > 0) {
    if (!(Wf > 0.1)) throw new Error('the front width should be at least 10 cm');
    if (!(Lf < L)) throw new Error('the narrower front part must be shorter than the whole device');
    const xs = front - Lf; // full width ends here
    body = [[-back, -W / 2], [xs, -W / 2], [front, -Wf / 2], [front, Wf / 2], [xs, W / 2], [-back, W / 2]];
  }
  const rho = Math.max(...body.map(([u, v]) => Math.hypot(u, v)));
  let R;
  // note: the scooter radius below needs the final body, so it is worked out here, after the outline
  if (kind === 'chair') R = 0.01; // turns on the spot (1 cm: the search needs a finite radius)
  else if (kind === 'scooter') {
    if (B !== undefined && !(B > 0.3 && B < front + 1e-9)) throw new Error('the wheelbase must be shorter than the distance from the rear axle to the front');
    // outer front corner at (front, W/2) sweeps the quoted radius: X^2 = front^2 + (R + W/2)^2
    const least = Math.ceil(200 * front) / 100; // the nose alone, turning about the back axle, sweeps this much
    if (!(X > front)) throw new Error(`that turning circle is too small: turning about its back axle, the front of this scooter alone sweeps a circle ${Math.round(least * 100)} cm (${Math.ceil(least / 0.0254)} in) across. Enter the diameter (twice the radius), and check the length and the back axle`);
    // the outermost corner sweeps radius X: every corner (u, v) has u^2 + (R + |v|)^2 <= X^2, one with equality
    R = Math.min(...body.map(([u, v]) => Math.sqrt(Math.max(0, X * X - u * u)) - Math.abs(v)));
    if (!(R > 0)) throw new Error('that turning circle is too small for a scooter this size. Enter the diameter (twice the radius), in the right units');
    // the front wheel steers at most ~80 degrees on any scooter: R >= B / tan(80 deg)
    // no wheelbase given (the page doesn't ask): assume at least 70% of the rear axle to front distance
    if (!(R >= (B ?? 0.7 * front) / Math.tan(80 * Math.PI / 180))) throw new Error('that turning circle is tighter than a scooter of this length can steer. Enter the diameter (twice the radius), and check the length and the back axle');
  } else throw new Error('unknown kind');
  return { kind, L, W, B: B ?? 0, F: 0, rearOverhang: back, front, body, rho, R, T: W };
}

// Hallway along x (width w); a doorway (clear width g) in the wall at y = 0, the room behind it.
// door: { hinge: 'left'|'right', leaf, side, flat } - a door standing open, as a board from the hinge side of the
// opening (left = smaller x, as seen from the hallway). side 'room' (default): it opens into the room and stands
// at 90 degrees, 4 cm thick. side 'hall': it opens into the hallway; at 90 degrees it stands across the hallway
// (as far as the wall opposite, at most); with flat: true it is folded right back against the hallway wall beside
// the opening, where it takes FLAT_DOOR of the hallway's width along its length (the door, and the handle
// trapped behind it that keeps it off the wall).
// spaceLeft / spaceRight: room inside beside the opening; depth: how deep the room is (or the far corridor).
// endLeft / endRight: the hallway ends this far beyond the opening (undefined: it carries on).
const DOOR_THICK = 0.04, FLAT_DOOR = 0.11;
// narrow: { from: 'left'|'right', width, dist, at: 'door'|'mid'|'far', y0 } - on the way to the doorway the hallway is
// only `width` wide (a doorway you come through, a cupboard, a chimney breast), up to `dist` before the opening's
// nearer edge; the open part lies against the doorway's wall, in the middle, or against the wall opposite. It is
// taken to be that narrow all the way back from there: a short narrowing is easier than that, never harder.
function makeHall({ hallWidth, doorWidth, wall = 0.12, spaceLeft = 2, spaceRight = 2, depth = 3, endLeft, endRight, door, narrow }) {
  const sc = core.makeScene({ laneWidth: hallWidth, opening: doorWidth, wallThickness: wall, garageDepth: depth, openingX: 0,
    spaceLeft, spaceRight, laneEndLeft: endLeft, laneEndRight: endRight });
  const box = (x0, x1, y0, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  if (narrow && narrow.width < hallWidth) {
    // dist may be negative: asked how wide the doorway would need to be, the page widens it towards a narrower part
    // that stays where it is, and may then stand in front of the opening
    if (!(narrow.width > 0)) throw new Error('the narrow part needs a width above zero');
    // narrow.y0: where the open part begins, measured from the doorway's wall, when it is not where `at` would put
    // it in a hallway this wide (the page widens a hallway by moving the wall opposite; the narrower part stays put)
    const y0 = narrow.y0 ?? (narrow.at === 'door' ? 0 : narrow.at === 'far' ? hallWidth - narrow.width : (hallWidth - narrow.width) / 2), y1 = Math.min(hallWidth, y0 + narrow.width);
    const [x0, x1] = narrow.from === 'right' ? [doorWidth + narrow.dist, 1e3] : [-1e3, -narrow.dist];
    if (y0 > 1e-9) sc.obstacles.push(box(x0, x1, 0, y0));
    if (y1 < hallWidth - 1e-9) sc.obstacles.push(box(x0, x1, y1, hallWidth));
    sc.entry = [y0, y1]; sc.narrow = { ...narrow, y0, y1, x: narrow.from === 'right' ? x0 : x1 };
  }
  if (door && door.leaf > 0) {
    const right = door.hinge === 'right';
    const across = (y0, y1) => (right ? box(doorWidth, doorWidth + DOOR_THICK, y0, y1) : box(-DOOR_THICK, 0, y0, y1));
    if (door.side !== 'hall') sc.obstacles.push(across(-wall - door.leaf, -wall));
    else if (!door.flat) sc.obstacles.push(across(0, Math.min(door.leaf, hallWidth)));
    else sc.obstacles.push(right ? box(doorWidth, doorWidth + door.leaf, 0, FLAT_DOOR) : box(-door.leaf, 0, 0, FLAT_DOOR));
    sc.door = door;
  }
  return sc;
}

// Search options suited to small devices (the car defaults are for a 2 m lane and 4 m cars).
// delta: the move check's sample spacing. A move passes only if it keeps about margin + delta / 2 throughout, so the
// cars' 4 cm would refuse a 65 cm chair any doorway under 73 cm at a 2 cm gap (measured: first yes at 74 cm, and
// 71 cm with 1 cm; 4 mm gained one more centimetre for no less work).
function opts(dev, extra = {}) {
  return { step: 0.1, cell: 0.03, margin: 0.02, headings: 72, turnCost: dev.kind === 'chair' ? 0.15 : 0,
    shuntCost: 6, maxStates: 300000, delta: 0.01,
    // a wheelchair can drive arcs of any radius: offer a few between straight and on the spot
    ks: dev.kind === 'chair' ? [0, 0.8, -0.8, 1.6, -1.6, 3.2, -3.2, 1 / dev.R, -1 / dev.R] : undefined, ...extra };
}

if (typeof module !== 'undefined') module.exports = { makeDevice, makeHall, opts, FLAT_DOOR };
if (typeof self !== 'undefined' && typeof module === 'undefined') self.Mobility = { makeDevice, makeHall, opts, FLAT_DOOR };
