// Runs a list of searches in workers, a few at a time. Starting a new run, or cancel(), ends the old one: its
// promise never resolves, so an answer can't appear for numbers that have since changed.
export function makeRunner(url) {
  let live = [], runId = 0;
  const kill = () => { live.forEach((w) => w.terminate()); live = []; };
  const cancel = () => { kill(); runId++; };
  // grace: once one search has a route, how long (ms) the others get to find a better one; Infinity = wait for all
  function run(jobs, { grace = Infinity, onProgress } = {}) {
    cancel();
    const id = runId, par = Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1)), results = [];
    return new Promise((resolve) => {
      let next = 0, timer = null, over = false;
      const finish = () => { if (over || id !== runId) return; over = true; clearTimeout(timer); kill(); resolve(results); };
      const launch = () => {
        if (over || id !== runId || next >= jobs.length) return;
        const job = jobs[next++], w = new Worker(url);
        live.push(w);
        const got = (data) => {
          w.terminate(); live = live.filter((x) => x !== w);
          if (over || id !== runId) return;
          results.push({ ...data, approach: job.approach });
          onProgress?.(results.length, jobs.length);
          if (data.ok && grace < Infinity && timer === null) timer = setTimeout(finish, grace);
          if (results.length === jobs.length) finish(); else launch();
        };
        w.onmessage = ({ data }) => got(data);
        w.onerror = (e) => { e.preventDefault(); got({ error: 'The search stopped unexpectedly. Reload the page and try again.' }); };
        w.postMessage(job);
      };
      for (let i = 0; i < par; i++) launch();
    });
  }
  return { run, cancel };
}
// No route: the firmest reason any search gave.
export const noRoute = (results) => results.find((r) => r.error) ?? { ok: false, reason: ['start', 'garage', 'exhausted', 'cap'].find((w) => results.some((r) => r.reason === w)) ?? 'exhausted' };
// "How wide would it need to be?": try the wider sizes in `his` in turn until one works, then halve between the last
// size with no way found and the one that worked, down to `tol`. probe(width) resolves to a search result, or to null
// when the page has moved on (then so does this). Reports a width that worked, not a proven narrowest one:
// a search that finds no way at one width says nothing certain about the widths below it.
export async function widenUntilOk(lo, his, tol, probe) {
  let hi = null, good = null;
  for (const h of his) {
    const r = await probe(h); if (!r) return null;
    if (r.ok) { hi = h; good = r; break; }
    if (r.error) return { ok: false, tried: h, result: r };
    lo = h;
  }
  if (hi === null) return { ok: false, tried: his.at(-1), result: { ok: false } };
  while (hi - lo > tol + 1e-9) {
    const mid = Math.round((lo + hi) / 2 * 100) / 100; if (mid <= lo || mid >= hi) break;
    const r = await probe(mid); if (!r) return null;
    if (r.ok) { hi = mid; good = r; } else lo = mid;
  }
  return { ok: true, width: hi, result: good };
}
