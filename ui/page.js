// What the three driving pages share: the answer card, the plan with its letters, and keeping the two honest.
// An answer belongs to the numbers it was worked out for: any edit stops the search and takes the answer down.
import { makePlayer } from './player.js';
import { prepare } from './plan.js';
export const $ = (id) => document.getElementById(id);
const glue = (t) => t.replace(/(\d) (cm|m|in|ft)\b/g, '$1\u00a0$2'); // keep a number and its unit on one line
export function say(cls, head, body = '') {
  const v = $('verdict'); v.className = 'verdict ' + cls; v.replaceChildren();
  const s = document.createElement('strong'); s.textContent = glue(head); v.append(s);
  if (body) { const b = document.createElement('span'); b.textContent = glue(body); v.append(b); }
}
export function sayMore(text, cls) { const b = document.createElement('span'); b.textContent = glue(text); if (cls) b.className = cls; $('verdict').append(b); }
export function offer(text, onclick) { const b = document.createElement('button'); b.type = 'button'; b.textContent = text; b.onclick = onclick; $('verdict').append(b); }
export const times = (n) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`);
// Plain comparisons that explain a no: [what, size, needed size]. Only those that really clash are said.
export const clashes = (list, fmt) => list.filter(([, have, need]) => have < need - 1e-9).map(([what, have, need, why]) => {
  const a = fmt(have, -1), b = fmt(need, 1);
  return `${what} is ${a === b ? 'just under ' : ''}${a}; ${why} needs ${b}.`;
}).join(' ');
export function makePage({ drawPlan, drawFrame, drawVehicle }) {
  const cv = $('cv'), plan = $('plan');
  let route = null;
  const player = makePlayer({ play: $('play'), scrub: $('scrub'), steps: $('steps'), controls: $('controls'),
    draw: (i) => { const g = prepare(cv); if (!g.w) return; if (i >= 0 && route) drawFrame(g, route, i); else drawPlan(g); } });
  const idle = () => { const g = prepare(plan); if (g.w) drawPlan(g); drawVehicle?.($('veh')); };
  function clear() { route = null; player.clear(); $('note').textContent = ''; idle(); }
  function show(r, frames, steps) { route = r; player.load(frames, steps); idle(); }
  // The sweep is drawn at canvas size, so a route is told when the size has changed.
  new ResizeObserver(() => { if (route) route.sized = null; player.redraw(); idle(); }).observe(cv);
  document.fonts?.ready.then(() => { player.redraw(); idle(); });
  const bring = () => { const s = $('stage'), r = s.getBoundingClientRect(); if (r.top < 0 || r.top > innerHeight * 0.4) s.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' }); };
  return { clear, show, idle, bring, redraw: () => { player.redraw(); idle(); } };
}
export const tidyError = (e) => e.message.replace(/[^?.]$/, '$&.');
