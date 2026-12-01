# The printed page: what was entered must be listed exactly as the form shows it, and only fields in use. Serve the repo's parent
# on :8765, then run this. Uses the browsers' own beforeprint event; the PDF itself can only be made by Chromium.
from playwright.sync_api import sync_playwright
import os
B = os.environ.get('URL', 'http://127.0.0.1:8765/sofa/'); bad = 0
def ok(n, c, x=''):
    global bad; bad += not c; print('ok  ' if c else 'FAIL', n, '' if c else x)
def rows(pg):
    pg.evaluate("dispatchEvent(new Event('beforeprint'))")
    return pg.eval_on_selector_all('.printed dl > div', "a=>a.map(d=>[d.children[0].textContent,d.children[1].textContent])")
# oracle: what is actually laid out on screen, in order (not the code's own idea of 'hidden')
SEEN = "[...document.querySelectorAll('form input:not([type=radio]):not([type=checkbox]), form select')].filter(e=>e.offsetParent&&!e.closest('h2')).map(e=>e.tagName=='SELECT'?e.selectedOptions[0].textContent:e.value+(e.parentElement.querySelector('.suffix')?' '+e.parentElement.querySelector('.suffix').textContent:''))"
with sync_playwright() as p:
    for bn in ('chromium', 'firefox', 'webkit'):
        b = getattr(p, bn).launch(); print('==', bn)
        for path, edits in (('', [('#L', '211')]), ('car/', [('#sW', '4.4')]), ('caravan/', [('#tW', '2.3')]), ('wheelchair/', [('#hG', '78')])):
            pg = b.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e))); pg.goto(B + path); pg.wait_for_timeout(1500)
            def same(tag):
                r = rows(pg); got = [v for k, v in r]; want = pg.evaluate(SEEN)
                if path == '': got = [v for k, v in r if k != 'The tight spot' and v != 'yes']
                ok(f'{path or "furniture"} {tag}: list is what the form shows ({len(want)})', got == want, f'\n{got}\n{want}')
                ok(f'{path or "furniture"} {tag}: every row has a name', all(k for k, v in r)); names = [k for k, v in r]
                ok(f'{path or "furniture"} {tag}: names differ', len(set(names)) == len(names), names)
            same('start')
            for s, v in edits: pg.fill(s, v)
            same('edited')
            if path == '':
                for k in ('sideDoor', 'roomDoor', 'stairs'): pg.locator(f'input[value={k}]').check(force=True); same(k)
                pg.locator('#isSofa').check(); same('sofa shape'); pg.fill('#L', "6' 8\""); ok('typed units kept', ['Length', "6' 8\""] in rows(pg))
            if path == 'car/': pg.select_option('#sKind', 'drive'); same('drive')
            if path == 'wheelchair/':
                pg.select_option('#hEnd', 'ends'); pg.select_option('#hNarrow', 'mid'); pg.select_option('#hDoor', 'outnear'); same('all extras')
                pg.select_option('#pKind', 'corner'); same('corner'); pg.locator('#dType').select_option(index=3); same('another type')
            ok('no page error', not errs, errs); pg.close()
        b.close()
print('failures', bad); raise SystemExit(bad > 0)
