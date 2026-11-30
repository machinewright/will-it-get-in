// On paper the form is replaced by a plain list of what was entered, so a printed answer says what it is the answer to.
// Only fields in use are listed: those not hidden, for this kind of turn or vehicle.
const inUse = (el) => { for (let e = el; e && e.tagName !== 'FORM'; e = e.parentElement) if (e.hidden || e.style.display === 'none') return false; return true; };
const words = (el) => { const c = el.cloneNode(true); c.querySelectorAll('.tag, .hint').forEach((x) => x.remove()); return c.textContent.trim(); };
export function inputsList(form) {
  const rows = [];
  let card = null;
  for (const el of form.querySelectorAll('input, select')) {
    if (!inUse(el)) continue;
    const in_ = el.closest('.card');
    if (in_ !== card && !el.closest('h2')) { card = in_; const h = in_?.querySelector('h2')?.firstChild; if (h) rows.push([h.textContent.trim()]); }
    const label = el.closest('label'), name = el.dataset.print ?? (label && words(label.querySelector('.name') ?? label));
    if (el.type === 'radio') { if (el.checked) rows.push([document.getElementById(el.closest('[aria-labelledby]')?.getAttribute('aria-labelledby'))?.textContent ?? '', words(label)]); continue; }
    if (el.type === 'checkbox') { if (el.checked) rows.push([name, 'yes']); continue; }
    if (el.tagName === 'SELECT') { if (!el.closest('h2')) rows.push([name, el.selectedOptions[0]?.textContent ?? '']); continue; }
    const suffix = el.parentElement.querySelector('.suffix')?.textContent.trim() ?? '', typed = el.value.trim();
    rows.push([name, /^[\d.,]+$/.test(typed) ? `${typed} ${suffix}`.trim() : typed || 'not filled in']);
  }
  return rows;
}
const box = document.createElement('div'); box.className = 'printed';
document.querySelector('#stage').prepend(box);
addEventListener('beforeprint', () => {
  let dl = null; const p = document.createElement('p'); box.replaceChildren();
  for (const [k, v] of inputsList(document.querySelector('form.panel'))) {
    if (v === undefined) { const h = document.createElement('h2'); h.textContent = k; dl = document.createElement('dl'); box.append(h, dl); continue; }
    const d = document.createElement('div'), dt = document.createElement('dt'), dd = document.createElement('dd');
    dt.textContent = k; dd.textContent = v; d.append(dt, dd); dl.append(d);
  }
  p.textContent = location.origin + location.pathname;
  box.append(p);
});
