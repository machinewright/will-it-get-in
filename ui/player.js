// Plays a list of frames under a picture: play/pause, a scrubber, and a list of steps you can tap.
// markup: #play, #scrub, #steps. draw(i) draws frame i, or the resting picture if there are no frames (i = -1).
export function makePlayer({ play, scrub, steps, controls, draw, fps = 33 }) {
  let n = 0, at = 0, playing = false, raf = 0, last = 0, rows = [], until = null;
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  function show() {
    draw(n ? Math.round(at) : -1);
    scrub.value = n > 1 ? Math.round(at / (n - 1) * 1000) : 0;
    const now = current();
    scrub.setAttribute('aria-valuetext', now >= 0 ? `Step ${now + 1} of ${rows.length}` : '');
    rows.forEach((r, i) => { r.li.classList.toggle('now', i === now); if (i === now) r.li.setAttribute('aria-current', 'step'); else r.li.removeAttribute('aria-current'); });
  }
  const current = () => { let c = rows.length ? 0 : -1; rows.forEach((r, i) => { if (Math.round(at) >= r.from) c = i; }); return c; };
  const label = () => { play.textContent = playing ? 'Pause' : n && at >= n - 1 ? 'Play again' : 'Play'; };
  function tick(ts) {
    if (!playing) return;
    if (last) at += Math.min(0.1, (ts - last) / 1000) * fps;
    last = ts;
    const end = until ?? n - 1;
    if (at >= end) { at = end; stop(); show(); return; }
    show(); raf = requestAnimationFrame(tick);
  }
  function start(to = null) { if (!n) return; until = to; playing = true; last = 0; cancelAnimationFrame(raf); raf = requestAnimationFrame(tick); label(); }
  function stop() { playing = false; until = null; cancelAnimationFrame(raf); label(); }
  play.addEventListener('click', () => { if (playing) { stop(); return; } if (at >= n - 1) at = 0; start(); });
  scrub.addEventListener('input', () => { at = scrub.value / 1000 * Math.max(0, n - 1); stop(); show(); });
  // Load a route. steps: [{ text, from }] where from = index of the frame the step starts at.
  function load(count, list) {
    stop(); n = count; at = 0; steps.replaceChildren(); rows = [];
    list.forEach((s, i) => {
      const li = document.createElement('li'), b = document.createElement('button');
      b.type = 'button'; b.textContent = s.text; b.title = 'Show this step';
      b.addEventListener('click', () => { const to = rows[i + 1]?.from ?? n - 1; at = Math.min(s.from, n - 1); show(); if (calm.matches) { at = Math.min(to, n - 1); stop(); show(); } else start(Math.min(to, n - 1)); });
      li.append(b); steps.append(li); rows.push({ li, from: s.from });
    });
    controls.hidden = !n; show(); label();
    if (n && !calm.matches) start();
  }
  const clear = () => load(0, []);
  return { load, clear, redraw: show };
}
