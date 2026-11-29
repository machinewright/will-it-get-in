importScripts('../drive/core.js');
// One search: one grid offset and one approach direction. The page runs several at once and keeps the best.
// the move check's sample spacing: a move passes only if it keeps about the gap + half of this (see drive/core.js);
// at the default 4 cm a 1.80 m car with a 5 cm gap got its first yes at a 1.95 m opening, at 1 cm at 1.92 m
const DELTA = 0.01;
onmessage = ({ data }) => {
  try {
    const car = DriveIn.makeCar(data.car), scene = DriveIn.makeScene(data.scene);
    postMessage(DriveIn.solve(car, scene, { margin: data.margin, approach: data.approach, offset: data.offset, backward: data.backward, minRun: data.minRun, smoothMs: 3000, maxStates: data.maxStates ?? 250000, delta: DELTA }));
  } catch (e) { postMessage({ error: e.message }); }
};
