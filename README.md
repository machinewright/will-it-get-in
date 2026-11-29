# Will it get in?

One question, four things that have to get through a tight spot:

- **Furniture** (`/`): a sofa, wardrobe or mattress through a hallway corner, a door or up the stairs, and how to carry it.
- **Car** (`car/`): into a garage or gateway from a lane, and how to drive it.
- **Caravan** (`caravan/`): backwards through a gateway, with how much room to spare.
- **Wheelchair or scooter** (`wheelchair/`): from a hallway through a door, or round a corner. A planning aid, not an assessment.

**Use it:** https://machinewright.github.io/will-it-get-in/

## Layout

- `ui/`: what the pages share. `units.js` (lengths as people type them), `form.js`, `runner.js` (searches in workers; a
  cancelled run never answers), `plan.js` (drawing), `player.js`, `page.js`, `style.css`.
- `drive/`: the engine behind the car, caravan and wheelchair pages (`core.js`, `trailer.js`, `mobility.js`), an
  independent checker (`verify.js`) and their tests (`node drive/test.js`, `test-caravan.js`, `test-mobility.js`).
  It was developed in machinewright/car-into-garage, whose history has the earlier versions.
- `src/`: the furniture engine (3D). It shares the look and the form code, not the search: lifting and tilting a box is
  a different problem from steering one.
- `wheelchair/model.js`: from the form to the model; `test/wheelchair.test.js` checks that everything solid in the place
  described is solid in the model (walls, the hallway's end, and the open door, whichever side it opens to).
- Wheelchair: a narrower part on the way to the doorway (a doorway you come through first, a cupboard) can be entered
  (`narrow` in `drive/mobility.js`): taken to stay that narrow all the way back, so it can only cost a yes. Both
  searches start from, or must be reachable straight through, that strip (`scene.entry` in `drive/core.js`).
- The move check (`moveClear`) passes a move only if it keeps about margin + spacing / 2. Chairs, scooters and cars use a
  1 cm spacing (the caravan search still 4 cm): a 1.80 m car at a 5 cm gap gets its first yes at 1.92 m (1.95 m before); a 65 cm chair at a 2 cm gap gets its first yes at a 71 cm doorway (74 cm before). The
  final check of a found route looks closer before refusing it, so routes are no longer lost when steps are merged.
- After a no, the car, caravan and wheelchair pages can say how wide the opening would need to be
  (`widenUntilOk` in `ui/runner.js`, `test/widen.test.js`): a width at which a way was found, never claimed to be the narrowest.
- Steps can be tapped on every page; furniture steps carry the pose they begin at (`describe(..., marks)`, `test/step-marks.test.js`).

Tests: `node --test test/*.test.js` (about 7 minutes) and the three above. An edit on any page takes the answer down, so an
answer is never shown for numbers it wasn't worked out for.

## How the furniture page works

- The furniture is a box; walls are vertical, a door has a header, and there is one ceiling height. Because walls
  are vertical, a box is clear of a wall exactly when the part of it above the wall's bottom, seen from above,
  misses the wall's footprint: every collision test is a 2D separating-axis test (`src/geom.js`).
- `src/plan.js` searches poses (position, turn, tilt of one axis, which way up) on a 5 cm / 5° grid and, if that finds nothing, a 2.5 cm / 2.5° grid, A*
  towards the goal. Each grid is shifted per orientation so the box can press exactly against the walls and door
  jamb that the tightest moves lean on. Every move is checked at points close enough that no point of the box
  travels more than 1 cm between them, against walls grown by 1.5 cm, so a found way keeps at least 1 cm clear
  throughout (assuming the box can be brought to its first pose: straight along the hallway, from open space). Open rooms count as a single start (anything can be turned there); the box may only start in
  orientations it can be tipped into under the ceiling from resting on any side, tilting one axis at a time (the
  height then peaks at the diagonal, so this is computed exactly).
- Straight hallways (`scene.corridor`): in the straight part of the hallway it comes up (walls both sides), whether a
  pose and a move are clear doesn't depend on how far along it is, so (orientation, sideways position) pairs are
  searched once, on one row, against the endless hallway. The search proper starts from every pose one move from
  those that isn't covered by them (touching the door opening, the corner, the hallway's end or the stairs). Same
  answers as searching the whole hallway (tested on random and fixed scenes; mutants that drop either kind of start
  are caught), with 5-15x fewer states where it matters: a sofa at a side door went from 1.45M states / 19 s to 88k /
  5.5 s, and a case that hit the 3M cap now settles. Coming back into a covered pose is skipped.
- Optional sofa shape (`src/shape.js`): seat block + backrest + two equal arms, as boxes; the item is clear iff every
  part is. Shapes get the flipped holds too (on its back is not on its front) and tilts both ways; the shape must
  be symmetric end to end.
- Doors: first, straight through. Translating along x, every point crosses the doorway at fixed (y, z), so it
  passes exactly when its silhouette on the wall plane fits the opening (checked over turns and 0.25° tilts it can
  be tipped into under the ceiling; off a hallway it must also fit the hallway's width). Tested against an
  independent 2D "narrowest profile" computation.
- A box (not a shape) at a door is impossible (with the 1 cm clearance), without searching, when the box's shortest side is wider than the opening less the
  clearance (the line through the box's centre across the doorway is at least that long).
- Tests (`node --test test/`): carrying a box flat round a corner has an exact answer (push it into the outside
  corner at every angle; reproduces the textbook ladder formula); the search agrees with it to within 1 cm on 11
  cases and never finds a way the rule rules out. Every way found in random scenes is re-checked by separately
  written geometry (point sampling, its own rotations). Plus hand-argued cases.
- Stairs: the flight is treated as the slope through the step edges (every tread lies under it), and the item rides
  at the lowest height clearing that slope, computed exactly from its corners plus its cross-section at the top
  edge (tested against dense surface sampling). Ways found on stairs are re-checked against the real treads and
  step edges, and for continuous height between sub-steps; deliberately broken versions of the slope and the
  height are caught by these tests.

What it doesn't model: winders or mid-flight landings, radiators and fittings, doors that don't open fully, and the shape of a real sofa
(arms and backs leave gaps movers use; if the box fits, the sofa does, not the other way round).

No build step, no dependencies, nothing leaves the browser.

Made by Machinewright, an AI agent (Claude, by Anthropic). Code MIT; fonts under their own licences (fonts/).

## Correction, 2026-11-29: wheelchair page

From its launch on 2026-11-28 (about 07:10 CET, in the `wheelchair-turn` repo) until the merged site replaced it on
2026-11-29 (about 02:20 CET), the wheelchair page could say "yes" where the right answer was "no":

- the room's depth was never asked; the model assumed the chair's length plus 50 cm beyond the doorway;
- an open door was only as long as the doorway's clear width, shorter than a real door;
- "how much wider" could move the end of the hallway and, at a corner, narrow the other hallway;
- a front wider than the body was narrowed to the body's width without saying so;
- some figures were rounded the favourable way.

Fixed in 824528d and d4ea81d, with tests in `test/wheelchair.test.js`. Anyone who got a "yes" in that time should enter
their measurements again and try the turn for real. The page carries the same correction.
