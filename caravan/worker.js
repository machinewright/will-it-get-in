importScripts('../drive/core.js', '../drive/trailer.js');
// One search: one approach direction and one grid offset. The page runs several at once and keeps the best.
onmessage = ({ data }) => {
  try {
    const rig = Trailer.makeRig(data.rig), scene = DriveIn.makeScene(data.scene);
    postMessage(Trailer.solveRig(rig, scene, { margin: data.margin, approach: data.approach, offset: data.offset, maxStates: 300000, smoothMs: 3000 }));
  } catch (e) { postMessage({ error: e.message }); }
};
