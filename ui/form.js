import { parseLen, showLen, sayLen } from './units.js';
// The form of one page. Length fields are <input data-len="4.37"> (default, metres; data-zero allows 0). Everything is
// kept in this browser and can be put in a link.
export function makeForm(form, { key, units, onEdit, onUnits }) {
  const lens = [...form.querySelectorAll('input[data-len]')], sels = [...form.querySelectorAll('select[id]')];
  const unitSel = form.querySelector('#units');
  const unit = () => unitSel.value;
  const val = (id) => form.querySelector('#' + id)._m;
  const set = (id, m) => { const el = form.querySelector('#' + id); el._m = m; el.value = showLen(m, unit()); el.removeAttribute('aria-invalid'); };
  const suffix = () => form.querySelectorAll('.suffix').forEach((e) => { e.textContent = { m: 'm', cm: 'cm', in: 'in', ft: 'ft in' }[unit()]; });
  const visible = (el) => !el.closest('[hidden]');
  const snapshot = () => ({ u: unit(), ...Object.fromEntries(lens.filter((e) => e._m >= 0).map((e) => [e.id, +e._m.toFixed(5)])), ...Object.fromEntries(sels.filter((s) => s !== unitSel).map((s) => [s.id, s.value])) });
  const save = () => { try { localStorage.setItem('will-it-get-in/' + key, JSON.stringify(snapshot())); } catch { /* private mode */ } };
  function restore(s) {
    if (!s || typeof s !== 'object') return false;
    if (units.includes(s.u)) unitSel.value = s.u;
    for (const e of sels) if (e !== unitSel && typeof s[e.id] === 'string' && [...e.options].some((o) => o.value === s[e.id])) e.value = s[e.id];
    for (const e of lens) if (typeof s[e.id] === 'number' && s[e.id] >= 0 && s[e.id] < 1000) e._m = s[e.id];
    return true;
  }
  const readHash = () => { try { const m = location.hash.match(/^#c=(.+)$/); return m ? JSON.parse(decodeURIComponent(m[1])) : null; } catch { return null; } };
  const readStore = () => { try { return JSON.parse(localStorage.getItem('will-it-get-in/' + key)); } catch { return null; } };
  for (const e of lens) e._m = parseFloat(e.dataset.len);
  const restored = restore(readHash()) || restore(readStore());
  for (const e of lens) e.value = showLen(e._m, unit());
  suffix();
  // the numbers in a link are only the starting point: after an edit a reload must not bring them back
  const dropHash = () => { if (location.hash.startsWith('#c=')) history.replaceState(null, '', location.pathname + location.search); };
  form.addEventListener('input', (ev) => {
    const el = ev.target;
    if (el.dataset.len !== undefined) { el._m = parseLen(el.value, unit()); el.removeAttribute('aria-invalid'); }
    if (el !== unitSel) { dropHash(); save(); onEdit(el); }
  });
  unitSel.addEventListener('change', () => { for (const e of lens) if (e._m >= 0) e.value = showLen(e._m, unit()); suffix(); save(); onUnits?.(); onEdit(unitSel); });
  // Enter in a field and leave it: show the length the way it was understood.
  form.addEventListener('focusout', (ev) => { const el = ev.target; if (el.dataset.len !== undefined && el._m >= 0) el.value = showLen(el._m, unit()); });
  const bad = () => lens.filter((e) => visible(e) && !(e._m > 0 || (e._m === 0 && e.dataset.zero !== undefined)));
  const label = (el) => [...el.closest('label').querySelector('.name').childNodes].filter((n) => !n.classList?.contains('tag')).map((n) => n.textContent).join('').trim();
  function problem() {
    const b = bad();
    for (const e of lens) e.setAttribute('aria-invalid', b.includes(e) ? 'true' : 'false');
    if (!b.length) return null;
    b[0].focus();
    return `Enter “${label(b[0])}”${b[0].dataset.zero !== undefined ? ' (0 is fine).' : ' (a length above zero).'}`;
  }
  async function share(button) {
    const wrong = problem(); if (wrong) { onEdit(bad()[0], wrong); return; } // a link with a blank would show someone else's default
    const url = location.href.split('#')[0] + '#c=' + encodeURIComponent(JSON.stringify(snapshot())), was = button.textContent;
    history.replaceState(null, '', url);
    try { await navigator.clipboard.writeText(url); button.textContent = 'Link copied'; } catch { button.textContent = 'The link is in the address bar'; }
    setTimeout(() => { button.textContent = was; }, 2500);
  }
  return { val, set, unit, problem, save, share, restored, ok: () => !bad().length, say: (m, dir) => sayLen(m, unit(), dir) };
}
