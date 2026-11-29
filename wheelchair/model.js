// From the numbers on the wheelchair page (metres) to the model that is searched. Pure functions, tested in
// test/wheelchair.test.js: each simplification here must make the answer more cautious, never less.
const LEAF_EXTRA = 0.10; // an open door's leaf is longer than the clear width: the clear width is what is left of it
const WALL_AROUND_CORNER = 0.12;
const FLAT = 0.11; // as FLAT_DOOR in drive/mobility.js (test/wheelchair.test.js checks they agree)
// v.door: 'near' / 'far' (opens into the room, hinged on the side you come from / the far side), 'outnear' / 'outfar'
// (opens into the hallway; v.open says whether it stands 'square' across the hallway or is folded 'flat' against the
// hallway wall), 'none'.
function doorOf(v, left) {
  if (v.door === 'none') return undefined;
  const out = v.door.startsWith('out'), near = v.door.endsWith('near');
  return { hinge: near === left ? 'left' : 'right', leaf: v.hG + LEAF_EXTRA, ...(out ? { side: 'hall', flat: v.open === 'flat' } : {}) };
}
export function makeInput(v) {
  const dev = { kind: v.kind, length: v.dL, width: v.dW, axleFromBack: v.dA, frontWidth: v.dWf, frontLength: v.dLf };
  if (v.kind === 'scooter') dev.turnRadius = v.dX / 2;
  const left = v.from === 'left';
  let hall;
  if (v.place === 'corner') {
    hall = { hallWidth: v.hW, doorWidth: v.hG, wall: WALL_AROUND_CORNER, spaceLeft: 0, spaceRight: 0, depth: Math.max(2.5, v.dL + 1) };
    if (left) hall.endRight = 0; else hall.endLeft = 0;
  } else {
    // the form asks by "the side you come from" / "the far side"; inside the model left = smaller x
    hall = { hallWidth: v.hW, doorWidth: v.hG, wall: v.hT, spaceLeft: left ? v.hSL : v.hSR, spaceRight: left ? v.hSR : v.hSL,
      // only the part of the room near the door matters: modelling less of it can only make the answer more cautious,
      // but never model more room than there is
      depth: Math.min(v.hD, v.dL + 0.5),
      door: doorOf(v, left) };
    if (v.end === 'ends') { if (left) hall.endRight = v.hE; else hall.endLeft = v.hE; }
  }
  // v.narrow: on the way to the doorway the hallway is only v.hN wide, as far as v.hNd before the doorway's (or the
  // corner's) nearer edge; the way through is on the doorway's 'door' side, in the 'mid'dle or on the 'far' side
  if (v.narrow && v.narrow !== 'no' && v.hN < v.hW) hall.narrow = { from: v.from, width: v.hN, dist: v.hNd, at: v.narrow };
  return { dev, hall, margin: v.hM, approach: v.from, corner: v.place === 'corner' };
}
// Sizes that are probably a slip of unit or digit. Returns a sentence, or null.
export function unlikely(v) {
  const room = v.place === 'room', out = (x, a, b) => !(x >= a && x <= b);
  if (out(v.hW, 0.5, 4)) return 'The hallway should be between 50 cm and 4 m wide (20 to 157 in). Is it in the right units?';
  if (out(v.hG, 0.4, room ? 2 : 4)) return room ? 'The doorway should be between 40 cm and 2 m wide (16 to 79 in). Is it in the right units?' : 'The hallway round the corner should be between 40 cm and 4 m wide (16 to 157 in). Is it in the right units?';
  if (v.narrow && v.narrow !== 'no') {
    if (out(v.hN, 0.4, 4) || v.hNd > 30) return 'The narrower part should be between 40 cm and 4 m wide (16 to 157 in), and end at most 30 m (98 ft) before the turn. Are they in the right units?';
    if (v.hN >= v.hW) return 'The narrower part on the way is entered as wide as the hallway or wider. Enter its clear width, or choose “is no narrower”.';
  }
  if (v.hM > 0.5) return 'The gap to keep should be at most 50 cm (20 in). Is it in the right units?';
  if (room && out(v.hT, 0.03, 1)) return 'The wall should be between 3 cm and 1 m thick (1 to 39 in). Is it in the right units?';
  if (room && out(v.hD, 0.3, 30)) return 'The room should be between 30 cm and 30 m deep. Is it in the right units?';
  if (room && (v.hSL > 30 || v.hSR > 30 || (v.end === 'ends' && v.hE > 30))) return 'The room beside the doorway and the end of the hallway should be at most 30 m (98 ft). Are they in the right units?';
  if (room && v.door === 'out') return 'Choose which side the door is hinged on: it opens into the hallway.'; // from a link made before hinge sides were asked
  if (room && v.door.startsWith('out')) {
    // the leaf is taken as 10 cm longer than the clear width: where that can't stand square or lie flat, it would stop part-open
    if (v.open !== 'flat' && v.hW < v.hG + LEAF_EXTRA) return 'The door of a doorway that wide can’t stand open at a right angle in a hallway this narrow: it would stop part-open against the wall opposite, and a part-open door isn’t covered.';
    if (v.open === 'flat' && v.door === 'outfar' && v.end === 'ends' && v.hE < v.hG + LEAF_EXTRA) return 'The hallway ends too close to the doorway for the door to fold back flat there. Choose “at a right angle” if it stands open that way.';
  }
  return null;
}
// What the page says of a "no" when an open door in the hallway is plainly in the way. Returns a sentence or ''.
export function doorInTheWay(v, say) {
  if (v.place !== 'room' || v.door !== 'outnear') return '';
  const need = Math.min(v.dW, v.dL) + 2 * v.hM, left = v.open === 'flat' ? v.hW - FLAT : v.hW - (v.hG + LEAF_EXTRA);
  if (left >= need - 1e-9) return '';
  return v.open === 'flat' ? `Folded back, the door and its handle take about ${say(FLAT, 1)} of the hallway beside the doorway, leaving ${say(Math.max(0, left), -1)}; the chair or scooter with that gap on both sides needs ${say(need, 1)}.`
    : `The open door stands across the hallway on the side you come from${left > 0 ? `, leaving about ${say(left, -1)} to pass` : ''}; the chair or scooter with that gap on both sides needs ${say(need, 1)}. If the door can fold right back against the wall, choose that.`;
}
// Routes nobody would drive casually: many changes between forward and back, a move of only a few centimetres, or
// backing and shuffling long before the doorway. moves: the distances between changes of direction, metres.
// weave: the most times any one move swaps between turning left and turning right (see weaving below).
export const fiddly = ({ shunts, moves, early, weave = 0 }) => shunts >= 3 || moves.some((s) => s < 0.15) || early > 2 || weave >= 3;
// How often one move (segments {dir, k, s} driven without changing between forward and back) swaps between turning
// left and turning right. Turns under 4 degrees count as straight. Swinging out once before a turn is ordinary
// driving (one swap); three swaps is steering to and fro.
export function weaving(move) {
  let n = 0, last = 0;
  for (const g of move) { if (g.s * Math.abs(g.k) * 180 / Math.PI < 4) continue; const side = Math.sign(g.dir * g.k); if (last && side !== last) n++; last = side; }
  return n;
}
// Widen the doorway equally on both sides (room unchanged), or, round a corner, widen both legs by the same amount.
export function widened(input, by) {
  const h = input.hall;
  // round a corner, the hallway you come along widens by its far wall moving back: a narrower part on the way stays
  // where it is and as wide as it is (it does not slide along with that wall)
  if (input.corner) { const n = h.narrow, y0 = n && (n.at === 'door' ? 0 : n.at === 'far' ? h.hallWidth - n.width : (h.hallWidth - n.width) / 2);
    return { ...input, hall: { ...h, hallWidth: h.hallWidth + by, doorWidth: h.doorWidth + by, narrow: n && { ...n, y0 } } }; }
  const d = by / 2;
  // the narrower part on the way stays where it is: the doorway's edge comes closer to it, or even passes its end
  // (then it stands in front of the wider opening: a negative distance, never cut off at 0)
  return { ...input, hall: { ...h, narrow: h.narrow && { ...h.narrow, dist: h.narrow.dist - d }, doorWidth: h.doorWidth + by, spaceLeft: Math.max(0, h.spaceLeft - d), spaceRight: Math.max(0, h.spaceRight - d),
    endLeft: h.endLeft === undefined ? undefined : Math.max(0, h.endLeft - d), endRight: h.endRight === undefined ? undefined : Math.max(0, h.endRight - d),
    door: h.door ? { ...h.door, leaf: h.door.leaf + by } : undefined } };
}
