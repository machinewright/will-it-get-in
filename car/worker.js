importScripts('../drive/core.js');
// One search: one grid offset and one approach direction. The page runs several at once and keeps the best.
onmessage = ({ data }) => {
  try {
    const car = DriveIn.makeCar(data.car), scene = DriveIn.makeScene(data.scene);
    postMessage(DriveIn.solve(car, scene, { margin: data.margin, approach: data.approach, offset: data.offset, backward: data.backward, minRun: data.minRun, smoothMs: 3000, maxStates: data.maxStates ?? 250000 }));
  } catch (e) { postMessage({ error: e.message }); }
};
