// From the numbers on the wheelchair page (metres) to the model that is searched. Pure functions, tested in
// test/wheelchair.test.js: each simplification here must make the answer more cautious, never less.
const LEAF_EXTRA = 0.10; // an open door's leaf is longer than the clear width: the clear width is what is left of it
const WALL_AROUND_CORNER = 0.12;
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
      door: v.door === 'none' ? undefined : { hinge: (v.door === 'near') === left ? 'left' : 'right', leaf: v.hG + LEAF_EXTRA } };
    if (v.end === 'ends') { if (left) hall.endRight = v.hE; else hall.endLeft = v.hE; }
  }
  return { dev, hall, margin: v.hM, approach: v.from, corner: v.place === 'corner' };
}
// Widen the doorway equally on both sides (room unchanged), or, round a corner, widen both legs by the same amount.
export function widened(input, by) {
  const h = input.hall;
  if (input.corner) return { ...input, hall: { ...h, hallWidth: h.hallWidth + by, doorWidth: h.doorWidth + by } };
  const d = by / 2;
  return { ...input, hall: { ...h, doorWidth: h.doorWidth + by, spaceLeft: Math.max(0, h.spaceLeft - d), spaceRight: Math.max(0, h.spaceRight - d),
    endLeft: h.endLeft === undefined ? undefined : Math.max(0, h.endLeft - d), endRight: h.endRight === undefined ? undefined : Math.max(0, h.endRight - d),
    door: h.door ? { ...h.door, leaf: h.door.leaf + by } : undefined } };
}
