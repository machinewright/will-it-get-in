import './ui/print.js';
import { corner, sideDoor, roomDoor, stairs } from './src/scene.js';
import { reachOf } from './src/plan.js';
import { makeView } from './src/view.js';
import { sofa } from './src/shape.js';
import { parseLen } from './ui/units.js';

const $ = (s) => document.querySelector(s);
const BUILD = { corner, sideDoor, roomDoor, stairs: (p) => stairs({ ...p, turn: p.b > 0 }) };
const SPOT = { corner: 'the corner', sideDoor: 'the door', roomDoor: 'the door', stairs: 'the stairs' };

// Fields for each kind of tight spot (values kept in cm). The letters match the diagram.
const FIELDS = {
  corner: [
    ['a', 'A', 'Hallway you come along', 'its width', 100],
    ['b', 'B', 'Hallway you turn into', 'its width', 100],
    ['ceiling', 'C', 'Ceiling height', 'at the corner', 240],
  ],
  sideDoor: [
    ['a', 'A', 'Hallway width', 'in front of the door', 100],
    ['b', 'B', 'Door opening', 'width, door open', 80],
    ['doorH', 'C', 'Door opening', 'height', 200],
    ['t', 'D', 'Wall thickness', 'frame to frame', 12],
    ['past', 'E', 'Hallway beyond the door', '0 if the door is at the end', 100],
    ['ceiling', 'F', 'Ceiling height', 'in the hallway', 240],
  ],
  roomDoor: [
    ['b', 'A', 'Door opening', 'width, door open', 80],
    ['doorH', 'B', 'Door opening', 'height', 200],
    ['t', 'C', 'Wall thickness', 'frame to frame', 12],
    ['ceiling', 'D', 'Ceiling height', 'the lower of the two', 240],
  ],
  stairs: [
    ['w', 'A', 'Stair width', 'wall to wall, or to the handrail', 85],
    ['n', 'B', 'Number of steps', 'up to the floor above', 13],
    ['rise', 'C', 'Step height', 'one step (or floor to floor ÷ steps)', 20],
    ['going', 'D', 'Step depth', 'front edge to front edge', 22.5],
    ['headroom', 'E', 'Headroom', 'lowest point: straight up from a step edge', 200],
    ['hc', 'F', 'Ceiling height', 'downstairs and upstairs', 240],
    ['b', 'G', 'Hallway at the top', 'its width; 0 if straight on', 90],
  ],
};
const NOTES = {
  corner: 'How long the hallways are doesn’t matter here: each is taken to run on as far as it needs to. Measure their widths at the narrowest, wall to wall (skirting boards, radiators and door frames stick out).',
  sideDoor: 'Measure the door opening with the door fully open, between the door stops (and the open door itself, if it sticks into the opening). It works the same in either direction: hallway into room, or room into hallway.',
  roomDoor: 'For a door between two rooms, or the front door from outside. Measure the opening with the door fully open, between the door stops.',
  stairs: 'Headroom (E): find where the ceiling comes lowest over the stairs (usually the edge of the floor above) and measure straight up from the edge of the step below it. The hallway at the bottom is taken to be as wide as the stairs. G is the hallway the top of the stairs turns into; 0 if you go straight on.',
};

// ---- State, units ----
const DEFAULT = { unit: 'cm', L: 200, D: 90, H: 85, kind: 'corner', spot: {}, isSofa: false, shape: { seatH: 45, backT: 20, armH: 62, armW: 15 } };
const SHAPE_KEYS = ['seatH', 'backT', 'armH', 'armW'];
let state = load();
const IN = 2.54;
const show = (cm) => (state.unit === 'in' ? +(cm / IN).toFixed(1) : +cm.toFixed(1));
const typed = (el) => parseLen(el.value, state.unit) * 100; // what a length field says, in cm
const fmt = (cm) => (state.unit === 'in' ? `${(cm / IN).toFixed(1)} in` : `${Math.round(cm)} cm`);

const fmtUp = (cm) => (state.unit === 'in' ? `${(Math.ceil(cm / IN * 10 - 1e-6) / 10).toFixed(1)} in` : `${Math.ceil(cm - 1e-6)} cm`);
const fmtDown = (cm) => (state.unit === 'in' ? `${(Math.floor(cm / IN * 10 + 1e-6) / 10).toFixed(1)} in` : `${Math.floor(cm + 1e-6)} cm`);
function valid(s) {
  const pos = (v) => typeof v === 'number' && Number.isFinite(v) && v > 0 && v < 5000;
  if (!s || typeof s !== 'object' || !Object.hasOwn(FIELDS, s.kind) || !['cm', 'in'].includes(s.unit ?? 'cm')) return false;
  if (s.spot !== undefined && (typeof s.spot !== 'object' || s.spot === null || Array.isArray(s.spot))) return false;
  if (![s.L ?? 1, s.D ?? 1, s.H ?? 1].every(pos)) return false;
  if (s.isSofa !== undefined && typeof s.isSofa !== 'boolean') return false;
  if (s.shape !== undefined && (typeof s.shape !== 'object' || s.shape === null || !Object.entries(s.shape).every(([k, v]) => SHAPE_KEYS.includes(k) && typeof v === 'number' && Number.isFinite(v) && v >= 0 && v < 5000))) return false;
  for (const [k, vals] of Object.entries(s.spot ?? {})) {
    if (!Object.hasOwn(FIELDS, k) || typeof vals !== 'object' || vals === null) return false;
    for (const [key, v] of Object.entries(vals)) if (!FIELDS[k].some((f) => f[0] === key) || !(pos(v) || ((key === 'past' || (k === 'stairs' && key === 'b')) && v === 0))) return false;
  }
  return true;
}
const filled = (s) => (s && typeof s === 'object' ? Object.fromEntries(Object.entries(s).filter(([, v]) => v !== null)) : s); // an empty value counts as not given
function load() {
  try {
    const m = location.hash.match(/^#c=(.+)$/);
    if (m) { const s = filled(JSON.parse(decodeURIComponent(m[1]))); if (valid(s)) return { ...DEFAULT, ...s }; }
  } catch { /* ignore */ }
  try { const s = filled(JSON.parse(localStorage.getItem('will-it-get-in'))); if (valid(s)) return { ...DEFAULT, ...s }; } catch { /* ignore */ }
  return structuredClone(DEFAULT);
}
const save = () => { try { localStorage.setItem('will-it-get-in', JSON.stringify(state)); } catch { /* private mode */ } };
const spotVal = (k, key) => state.spot[k]?.[key] ?? FIELDS[k].find((f) => f[0] === key)[4];
// Round defaults for people measuring in inches (used while a field still holds its untouched cm default).
const IN_DEFAULT = { L: 84, D: 36, H: 34, a: 40, b: 32, ceiling: 96, doorH: 80, t: 5, past: 40, seatH: 18, backT: 8, armH: 25, armW: 6, w: 34, rise: 7.5, going: 9, headroom: 80, hc: 96 };
const CM_DEFAULT = { L: 200, D: 90, H: 85 };
function shown(key, cm, isDefault) { return state.unit === 'in' && isDefault && key in IN_DEFAULT ? IN_DEFAULT[key] : show(cm); }

// ---- Form ----
function renderForm() {
  $('#unit').value = state.unit;
  for (const id of ['L', 'D', 'H']) $('#' + id).value = shown(id, state[id], state[id] === CM_DEFAULT[id]);
  $('#isSofa').checked = !!state.isSofa; $('#sofaFields').hidden = !state.isSofa;
  for (const k of SHAPE_KEYS) { const v = state.shape?.[k] ?? DEFAULT.shape[k]; $('#' + k).value = shown(k, v, v === DEFAULT.shape[k]); }
  document.querySelectorAll('input[name=kind]').forEach((r) => { r.checked = r.value === state.kind; });
  $('#spotFields').innerHTML = FIELDS[state.kind].map(([key, letter, label, hint]) =>
    `<label class="f"><span class="name"><b class="tag">${letter}</b>${label}</span><span class="hint">${hint}</span><span class="inp"><input id="f-${key}" data-key="${key}" data-print="${label === 'Door opening' ? `${label}, ${hint}` : label}" autocomplete="off" inputmode="${key === 'n' ? 'numeric' : 'text'}" value="${esc(key === 'n' ? String(spotVal(state.kind, key)) : String(shown(key, spotVal(state.kind, key), state.spot[state.kind]?.[key] === undefined)))}">${key === 'n' ? '' : '<i class="suffix" aria-hidden="true"></i>'}</span></label>`).join('');
  $('#spotNote').textContent = NOTES[state.kind];
  $('#diagram').innerHTML = DIAGRAM[state.kind];
  document.querySelectorAll('.suffix').forEach((e) => { e.textContent = state.unit; });
}

const zeroOK = (key) => key === 'past' || (state.kind === 'stairs' && key === 'b');
const isCount = (key) => state.kind === 'stairs' && key === 'n';
function readForm() {
  const errs = [];
  const num = (el) => { const v = typed(el); if (!(v > 0)) { errs.push(el); return NaN; } return v; };
  const dims = ['L', 'D', 'H'].map((id) => num($('#' + id)));
  const params = {};
  let countErr = false;
  for (const el of document.querySelectorAll('#spotFields input')) {
    const key = el.dataset.key;
    if (isCount(key)) { const v = Number(el.value); if (!(Number.isInteger(v) && v >= 2 && v <= 30)) { countErr = true; errs.push(el); } params[key] = v; }
    else if (zeroOK(key)) { const v = typed(el); if (!(v >= 0)) errs.push(el); params[key] = Math.max(0, v || 0); }
    else params[key] = num(el);
  }
  let shape = null;
  if (state.isSofa) {
    shape = {};
    for (const k of SHAPE_KEYS) { const el = $('#' + k), v = typed(el); if (!(v >= 0) || (v === 0 && (k === 'seatH' || k === 'backT'))) errs.push(el); shape[k] = v; }
  }
  return { dims, params, errs, shape, countErr };
}

// Sizes are kept in cm, from what was typed (converted once); switching units only changes the display, so
// switching back and forth never drifts.
document.querySelector('#form').addEventListener('input', (e) => {
  const el = e.target;
  if (el.type !== 'text') return;
  dropHash(); clearAnswer('Numbers changed');
  const v = isCount(el.dataset.key) ? Number(el.value) : typed(el);
  if (!(v >= 0)) return;
  if (['L', 'D', 'H'].includes(el.id)) state[el.id] = v;
  else if (SHAPE_KEYS.includes(el.id)) state.shape = { ...DEFAULT.shape, ...state.shape, [el.id]: v };
  else if (el.dataset.key) state.spot[state.kind] = { ...state.spot[state.kind], [el.dataset.key]: isCount(el.dataset.key) ? Math.round(v) : v };
  save();
});
$('#isSofa').addEventListener('change', () => { state.isSofa = $('#isSofa').checked; dropHash(); $('#sofaFields').hidden = !state.isSofa; save(); clearAnswer('Numbers changed'); });
$('#unit').addEventListener('change', () => { state.unit = $('#unit').value; renderForm(); save(); clearAnswer('Units changed'); });
document.querySelectorAll('input[name=kind]').forEach((r) => r.addEventListener('change', () => { state.kind = r.value; dropHash(); renderForm(); save(); clearAnswer('Tight spot changed'); }));
const dropHash = () => { if (location.hash.startsWith('#c=')) history.replaceState(null, '', location.pathname + location.search); };
// An answer belongs to the sizes it was worked out for: hide it when those change or a new check starts.
function clearAnswer(why) {
  runId++; stop(); if (worker) { worker.terminate(); worker = null; }
  clearInterval(timer); $('#go').disabled = false; $('#status').textContent = '';
  $('#showhow').hidden = true; $('#caveat').hidden = true; $('#wider').textContent = ''; $('#longest').textContent = '';
  if (why) { $('#verdict').className = 'verdict'; $('#verdict').innerHTML = `<strong>${why}</strong><span>Press Check for a new answer.</span>`; }
}

// ---- Checking ----
let worker = null, runId = 0, timer = null, asked = false;
$('#form').addEventListener('submit', (e) => { e.preventDefault(); asked = true; check(); });

const complain = (t) => { $('#verdict').className = 'verdict bad'; $('#verdict').innerHTML = `<strong>Check the sizes</strong><span>${esc(t)}</span>`; };
function check() {
  clearAnswer();
  const { dims, params, errs, shape, countErr } = readForm();
  if (shape && !errs.length) { const t = sofa({ L: dims[0], D: dims[1], H: dims[2], ...shape }); if (t.error) { complain(t.error); return; } }
  for (const el of document.querySelectorAll('#form .inp input')) el.setAttribute('aria-invalid', errs.includes(el) ? 'true' : 'false');
  if (errs.length) { complain(countErr ? 'The number of steps must be a whole number from 2 to 30.' : `Please fill in every size (lengths above zero${state.kind === 'stairs' ? '; 0 is fine for the hallway at the top' : ''}).`); errs[0].focus(); return; }
  if (params.doorH && params.doorH > params.ceiling) params.doorH = params.ceiling;
  if (state.kind === 'stairs') {
    const p = params, why = p.headroom > p.hc - p.rise ? `The headroom can't be more than the ceiling height less one step (${fmt(p.hc - p.rise)}): over the first step the ceiling is at most that high above it.`
      : p.headroom < p.hc - p.n * p.rise ? `With ${p.n} steps of ${fmt(p.rise)} the floor above is ${fmt(p.n * p.rise)} up, so the headroom is at least the ceiling height less that (${fmt(p.hc - p.n * p.rise)}). Check the sizes.`
        : p.rise > p.going * 1.5 || p.rise < 10 ? 'Check the step height and depth: that would be a ladder, or barely a step.' : '';
    if (why) { complain(why); return; }
  }
  save();
  if (worker) worker.terminate();
  worker = new Worker('worker.js', { type: 'module' });
  const id = ++runId, t0 = performance.now(), kind = state.kind;
  $('#go').disabled = true;
  const tick = () => { $('#verdict').innerHTML = `<strong>Checking…</strong><span>${((performance.now() - t0) / 1000).toFixed(0)} s</span>`; };
  $('#verdict').className = 'verdict'; tick(); if (asked) bring(); timer = setInterval(tick, 1000);
  worker.onmessage = (e) => {
    const m = e.data;
    if (m.id !== id) return;
    if (m.type === 'result') { clearInterval(timer); $('#go').disabled = false; showResult(m, shape ? sofa({ L: dims[0], D: dims[1], H: dims[2], ...shape }) : dims, kind, params); $('#status').textContent = m.found ? 'Now working out the longest that would get through…' : 'Now working out what would make it fit…'; }
    else if (m.type === 'wider') showWider(m, kind);
    else if (m.type === 'longest') { clearInterval(timer); $('#status').textContent = ''; showLongest(m, dims, !!shape); }
    else if (m.type === 'error') { clearInterval(timer); $('#go').disabled = false; complain('Something went wrong: ' + m.message); }
  };
  worker.postMessage({ id, dims, kind, params, shape });
}

function showResult(m, dims, kind, params) {
  const v = $('#verdict');
  $('#longest').textContent = ''; $('#wider').textContent = '';
  $('#caveat').hidden = m.found || !!dims.parts;
  stop();
  if (m.found) {
    v.className = 'verdict good';
    v.innerHTML = `<strong>Yes, it gets through</strong><span>With at least 1 cm to spare all round, from the moment it reaches ${SPOT[kind]}. Here's how to carry it:</span>`;
    $('#steps').innerHTML = m.steps.map((s) => `<li><button type="button" title="Show this step">${esc(s)}</button></li>`).join('');
    $('#showhow').hidden = false;
    setupAnimation(m, dims, kind, params);
  } else {
    v.className = 'verdict bad';
    $('#showhow').hidden = true;
    if (m.doorTooSmall) {
      const s = Math.min(...dims);
      v.innerHTML = `<strong>No, this box can't go through this door with 1 cm to spare</strong><span>Its shortest side (${fmt(s)}) is wider than the opening less a 1 cm margin each side (${fmt(params.b - 2)}). However you turn it, the line through its middle, across the doorway, is at least that long.</span>`;
    } else if (m.noStart) {
      v.innerHTML = kind === 'roomDoor' ? `<strong>No: I found no way to start it through the door</strong><span>Check the sizes: in no position I tried does its leading part fit the opening.</span>`
        : kind === 'stairs' ? `<strong>No: I couldn't fit it into the hallway at the foot of the stairs</strong><span>That hallway is taken to be as wide as the stairs (A). In every position I tried that fits under the ceiling, it's wider than that (keeping about 1.5 cm each side).</span>`
        : `<strong>No: I couldn't fit it into the hallway before ${SPOT[kind]}</strong><span>In every position I tried that fits under the ceiling, it's wider than the hallway (keeping about 1.5 cm each side).</span>`;
    } else if (m.capped) {
      v.innerHTML = `<strong>I couldn't settle this one</strong><span>The search grew too big for a browser before it found a way or ran out of options. It's close either way: measure again carefully.</span>`;
    } else {
      v.innerHTML = `<strong>No: I found no way to get it through</strong><span>The search tried every way of sliding, turning, tilting and standing it on end, in small steps, keeping about 1.5 cm from everything at each step. A way that needs less room to spare than that could still exist, so if it's close, measure again.</span>`;
    }
  }
  draw();
}

function showWider(m, kind) {
  if (m.atLeast) { $('#wider').innerHTML = `The opening would have to be at least ${fmtUp(m.atLeast)} wide for this box. That much is certain; whether it would be enough, I couldn't settle quickly.`; return; }
  const what = kind === 'corner' ? `both hallways ${fmtUp(m.by)} wider (${fmtUp(m.to[0])} and ${fmtUp(m.to[1])})`
    : kind === 'stairs' ? (m.keys.length > 1 ? `the stairs and the hallway at the top both ${fmtUp(m.by)} wider (${fmtUp(m.to[0])} and ${fmtUp(m.to[1])})` : `stairs ${fmtUp(m.by)} wider (${fmtUp(m.to[0])})`)
      : `a door opening ${fmtUp(m.by)} wider (${fmtUp(m.to[0])})`;
  $('#wider').innerHTML = `It would get through with ${what}.`;
}

function showLongest(m, dims, isSofa) {
  const what = `with this depth (${fmt(dims[1])}) and height (${fmt(dims[2])})`;
  let t;
  if (m.value) t = isSofa
    ? `A sofa of this shape (${what.replace('with ', 'same ')}, seat, back and arms) gets through here at <b>${fmtDown(m.value)}</b> long; at a centimetre longer I found no way. (Its arms sit at its ends, so a shorter sofa isn't simply a part of a longer one: check other lengths on their own.)`
    : `A box ${what} gets through here up to <b>${fmtDown(m.value)}</b> long. (I found a way at that length, and none a centimetre longer.)`;
  else if (m.atLeast) t = `Length isn't what limits it here: ${isSofa ? 'one' : 'a box'} ${what} got through at every length I tried, up to ${fmtDown(m.atLeast)}.`;
  else if (m.between) t = `${isSofa ? 'A sofa' : 'A box'} ${what} gets through here up to at least ${fmtDown(m.between[0])} long; I couldn't settle lengths between that and ${fmt(m.between[1])} (the searches got too long).`;
  else if (m.none || m.skip) t = '';
  else t = 'I couldn\'t work out the longest that would get through (the searches got too long).';
  $('#longest').innerHTML = t; $('#longest').hidden = !t;
}

function bring() { const el = $('#stage'), t = el.getBoundingClientRect().top; if (t < 0 || t > innerHeight * 0.4) el.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' }); }

// ---- Animation ----
let view = null, frames = [], total = 0, playing = false, tNow = 0, raf = 0, lastTs = 0, stepT = [], until = null;

function setupAnimation(m, dims, kind, params) {
  const scene = BUILD[kind]({ ...params, reach: reachOf(dims) });
  view = makeView($('#view'), scene, dims);
  view.setMode($('#vAbove').getAttribute('aria-pressed') === 'true' ? 'above' : 'angled');
  // Frames: one segment per move, lasting in proportion to how far the box travels.
  const P = m.path, reach = reachOf(dims);
  frames = []; total = 0;
  for (let i = 1; i < P.length; i++) {
    const A = P[i - 1], B = P[i];
    let dy = B.yaw - A.yaw; if (dy > Math.PI) dy -= 2 * Math.PI; if (dy < -Math.PI) dy += 2 * Math.PI;
    const len = A.hold === B.hold ? Math.hypot(B.x - A.x, B.y - A.y) + reach * (Math.abs(dy) + Math.abs(B.pitch - A.pitch)) : 0;
    frames.push({ A, B, dy, t0: total, len });
    total += len;
  }
  view.setRoute(m.path);
  // when each step begins, along the animation: the step being shown is marked, and a tap on a step plays it
  stepT = m.marks.map((k) => (k >= frames.length ? total : frames[k].t0));
  tNow = 0; draw();
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) play();
}

function poseAt(t) {
  if (!frames.length) return null;
  for (const f of frames) {
    if (t <= f.t0 + f.len || f === frames.at(-1)) {
      if (f.len === 0) return f.B;
      const u = Math.min(1, Math.max(0, (t - f.t0) / f.len));
      return { hold: f.A.hold, x: f.A.x + u * (f.B.x - f.A.x), y: f.A.y + u * (f.B.y - f.A.y), yaw: f.A.yaw + u * f.dy, pitch: f.A.pitch + u * (f.B.pitch - f.A.pitch) };
    }
  }
  return frames.at(-1).B;
}
// the step being shown: the last one that has begun (steps that begin together: the last of them)
const stepNow = () => stepT.reduce((c, t, i) => (t <= tNow + 1e-6 ? i : c), 0);
function draw() {
  if (view) view.draw(poseAt(tNow)); $('#scrub').value = total ? Math.round((tNow / total) * 1000) : 0;
  const now = stepNow();
  $('#scrub').setAttribute('aria-valuetext', total && stepT.length ? `Step ${now + 1} of ${stepT.length}` : '');
  [...$('#steps').children].forEach((li, i) => { li.classList.toggle('now', i === now); if (i === now) li.setAttribute('aria-current', 'step'); else li.removeAttribute('aria-current'); });
}
const SPEED = 60; // cm (of box travel) per second
function stepAnim(ts) {
  if (!playing) return;
  const dt = lastTs ? (ts - lastTs) / 1000 : 0; lastTs = ts;
  tNow += dt * SPEED;
  const end = until ?? total;
  if (tNow >= end) { tNow = end; draw(); stop(); return; }
  draw(); raf = requestAnimationFrame(stepAnim);
}
function play() { if (tNow >= total) tNow = 0; playing = true; lastTs = 0; $('#play').textContent = 'Pause'; raf = requestAnimationFrame(stepAnim); }
function stop() { playing = false; until = null; cancelAnimationFrame(raf); $('#play').textContent = tNow >= total && total > 0 ? 'Play again' : 'Play'; }
$('#play').addEventListener('click', () => (playing ? stop() : play()));
// a tap on a step: show where it begins and play as far as the next step (with reduced motion: jump to its end)
$('#steps').addEventListener('click', (e) => {
  const li = e.target.closest('li'); if (!li || !total) return;
  const i = [...$('#steps').children].indexOf(li), from = stepT[i], to = stepT.find((t, j) => j > i && t > from + 1e-6) ?? total;
  stop(); tNow = from;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches || to <= from) { tNow = to; draw(); stop(); return; }
  draw(); play(); until = to;
});
$('#scrub').addEventListener('input', () => { stop(); tNow = (+$('#scrub').value / 1000) * total; draw(); });
for (const [id, mode] of [['#vAngled', 'angled'], ['#vAbove', 'above']]) {
  $(id).addEventListener('click', () => {
    $('#vAngled').setAttribute('aria-pressed', String(mode === 'angled')); $('#vAbove').setAttribute('aria-pressed', String(mode === 'above'));
    if (view) { view.setMode(mode); draw(); }
  });
}
addEventListener('resize', () => draw());

$('#share').addEventListener('click', async () => {
  const { errs } = readForm(); if (errs.length) { clearAnswer(); complain('Fill in every size first: a link with a blank would show someone else’s number.'); errs[0].focus(); return; }
  const url = location.href.split('#')[0] + '#c=' + encodeURIComponent(JSON.stringify({ unit: state.unit, L: state.L, D: state.D, H: state.H, kind: state.kind, spot: { [state.kind]: state.spot[state.kind] }, isSofa: !!state.isSofa, shape: state.shape }));
  history.replaceState(null, '', url);
  try { await navigator.clipboard.writeText(url); $('#share').textContent = 'Link copied'; } catch { $('#share').textContent = 'Link is in the address bar'; }
  setTimeout(() => { $('#share').textContent = 'Copy a link to this check'; }, 2500);
});

const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

// ---- Diagrams (floor plans, from above) ----
const W = '#3a404c', T = 'font: 600 14px Inter, system-ui, sans-serif; fill: #15181e';
const tag = (x, y, s) => `<circle cx="${x}" cy="${y}" r="10" fill="#15181e"/><text x="${x}" y="${y + 4.5}" text-anchor="middle" style="${T}; fill:#fff; font-size:12px">${s}</text>`;
const arrow = (x1, y1, x2, y2) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#15181e" stroke-width="1.5" marker-start="url(#ah)" marker-end="url(#ah)"/>`;
const DEFS = '<defs><marker id="ah" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0 1 L9 5 L0 9 z" fill="#15181e"/></marker><marker id="ahb" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M0 1 L9 5 L0 9 z" fill="#2f5fd0"/></marker></defs>';
const DIAGRAM = {
  corner: `${DEFS}<path d="M20 170 V10 H310 V20 H30 V170 Z M100 170 V90 H310 V100 H110 V170 Z" fill="${W}"/>
    <path d="M30 170 V20 H310 V90 H100 V170 Z" fill="#fff"/>
    ${arrow(32, 140, 98, 140)}${tag(65, 125, 'A')}${arrow(250, 22, 250, 88)}${tag(268, 55, 'B')}
    <text x="40" y="60" style="${T}; font-weight:400; font-size:12px; fill:#667080">C: ceiling height</text>
    <path d="M65 168 v-18" stroke="#2f5fd0" stroke-width="2.5" marker-end="url(#ahb)"/><text x="125" y="166" style="${T}; font-weight:400; font-size:12px; fill:#2f5fd0">← you come in</text>`,
  sideDoor: `${DEFS}<rect x="40" y="0" width="10" height="170" fill="${W}"/><rect x="130" y="0" width="16" height="70" fill="${W}"/><rect x="130" y="130" width="16" height="40" fill="${W}"/>
    <rect x="50" y="0" width="80" height="170" fill="#fff"/><rect x="146" y="20" width="160" height="150" fill="#fff"/>
    <rect x="40" y="0" width="106" height="8" fill="${W}"/>
    ${arrow(52, 150, 128, 150)}${tag(90, 135, 'A')}${arrow(160, 72, 160, 128)}${tag(178, 100, 'B')}
    ${arrow(130, 60, 146, 60)}${tag(138, 44, 'D')}${arrow(115, 10, 115, 68)}${tag(100, 40, 'E')}
    <text x="190" y="160" style="${T}; font-weight:400; font-size:12px; fill:#667080">room</text>
    <text x="160" y="40" style="${T}; font-weight:400; font-size:12px; fill:#667080">C: door height, F: ceiling</text>`,
  roomDoor: `${DEFS}<rect x="150" y="0" width="18" height="55" fill="${W}"/><rect x="150" y="125" width="18" height="45" fill="${W}"/>
    ${arrow(185, 57, 185, 123)}${tag(203, 90, 'A')}${arrow(150, 40, 168, 40)}${tag(159, 22, 'C')}
    <text x="40" y="95" style="${T}; font-weight:400; font-size:12px; fill:#667080">this side</text>
    <text x="20" y="20" style="${T}; font-weight:400; font-size:12px; fill:#667080">B: door height, D: ceiling</text>`,
  stairs: `${DEFS}<path d="M0 150 H60 V137 H82 V124 H104 V111 H126 V98 H148 V85 H170 V72 H320 V170 H0 Z" fill="${W}"/><rect x="0" y="72" width="92" height="12" fill="${W}"/>
    <line x1="49" y1="150" x2="170" y2="78.5" stroke="#667080" stroke-dasharray="3 3"/>
    ${arrow(25, 86, 25, 148)}${tag(40, 115, 'F')}${arrow(92, 87, 92, 117)}${tag(106, 98, 'E')}
    ${arrow(150, 98, 172, 98)}${tag(162, 116, 'D')}${arrow(182, 86, 182, 98)}${tag(197, 92, 'C')}
    <text x="212" y="112" style="${T}; font-weight:400; font-size:12px; fill:#fff">B: steps (6 drawn)</text>
    <text x="212" y="130" style="${T}; font-weight:400; font-size:12px; fill:#fff">A: stair width</text>
    <text x="212" y="148" style="${T}; font-weight:400; font-size:12px; fill:#fff">G: hallway at top</text>
    <text x="8" y="20" style="${T}; font-weight:400; font-size:12px; fill:#667080">From the side. Dashes: the slope through</text>
    <text x="8" y="36" style="${T}; font-weight:400; font-size:12px; fill:#667080">the step edges. E: lowest headroom.</text>`,
};

renderForm();
check();
