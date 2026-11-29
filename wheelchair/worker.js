importScripts('../drive/core.js', '../drive/mobility.js');
// One search: one grid offset, one approach direction, forwards or backwards. The page runs several and keeps the best.
onmessage = ({ data }) => {
  try {
    const dev = Mobility.makeDevice(data.dev), sc = Mobility.makeHall(data.hall);
    postMessage(DriveIn.solve(dev, sc, Mobility.opts(dev, { margin: data.margin, approach: data.approach, offset: data.offset,
      backward: data.backward, smoothMs: 1500, maxStates: 250000 })));
  } catch (e) { postMessage({ error: e.message }); }
};
