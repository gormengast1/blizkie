# Аудит Mini App «Близкие»: задачи (нажатия), зоны нажатия, контраст, вылеты. Запуск: python3 audit.py <label> <port>
import sys, json, time
from playwright.sync_api import sync_playwright
import os
label, port = sys.argv[1], sys.argv[2]
OUT = os.environ.get('AUDIT_OUT', 'audit-out'); os.makedirs(OUT, exist_ok=True)
BASE = f'http://127.0.0.1:{port}/'
ROUTES = ['', 'people', 'person/1/map', 'person/1', 'ask', 'me', 'feed', 'dates', 'circles', 'tasks', 'trash', 'export', 'remind', 'lang', 'free', 'people/new', 'brief/1']
ROUTES += [r for r in sys.argv[3].split(',')] if len(sys.argv) > 3 else []
CHECK_JS = r'''() => {
  const W = innerWidth, out = { small: [], contrast: [], overflow: [] };
  const lum = c => { const m = c.match(/[\d.]+/g); if (!m) return null; const [r,g,b] = m.slice(0,3).map(v => { v/=255; return v <= .04045 ? v/12.92 : ((v+.055)/1.055)**2.4; }); return { L: .2126*r+.7152*g+.0722*b, a: m[3] === undefined ? 1 : +m[3] }; };
  const bgOf = el => { for (let e = el; e; e = e.parentElement) { const c = getComputedStyle(e).backgroundColor; const l = lum(c); if (l && l.a > .5) return l.L; } return lum(getComputedStyle(document.body).backgroundColor).L; };
  const vis = el => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && r.left > -5000; };
  for (const el of document.querySelectorAll('a[href], button, input, select, textarea, [role=switch], [role=checkbox]')) {
    if (!vis(el) || el.closest('[aria-hidden=true]')) continue;
    const r = el.getBoundingClientRect();
    if ((r.height < 43.5 || r.width < 43.5) && !(el.tagName === 'INPUT' && ['radio','checkbox'].includes(el.type) && el.closest('label'))) out.small.push(`${el.tagName.toLowerCase()} ${Math.round(r.width)}×${Math.round(r.height)} «${(el.innerText||el.getAttribute('aria-label')||'').trim().slice(0,30)}»`);
    if (r.right > W + 1) out.overflow.push((el.innerText||'').slice(0,30));
  }
  for (const el of document.querySelectorAll('body *')) {
    if (!vis(el) || el.closest('[aria-hidden=true]')) continue;
    const own = [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim());
    if (!own) continue;
    const s = getComputedStyle(el); const fg = lum(s.color); if (!fg) continue;
    const bg = bgOf(el); const ratio = (Math.max(fg.L,bg)+.05)/(Math.min(fg.L,bg)+.05);
    const size = parseFloat(s.fontSize), bold = +s.fontWeight >= 600; const need = (size >= 24 || (size >= 18.66 && bold)) ? 3 : 4.5;
    if (ratio < need - 0.05) out.contrast.push(`${ratio.toFixed(2)} «${el.textContent.trim().slice(0,30)}»`);
    const r = el.getBoundingClientRect(); if (r.right > W + 1) out.overflow.push(el.textContent.trim().slice(0,30));
  }
  return out;
}'''
def tasks(pg):
    res = {}
    def go(h): pg.goto(BASE + '#/' + h); pg.wait_for_timeout(500)
    def tap(sel):
        pg.click(sel, timeout=3000); pg.wait_for_timeout(350); return 1
    # T1 записать факт: имя в тексте, человек вручную не выбирается
    try:
        go(''); n = 0
        n += tap('.fab')
        pg.fill('#cap-text', 'Мадина любит гранатовый сок'); pg.wait_for_timeout(400); n += tap('[data-act=cap-send]')
        if pg.query_selector('[data-act=commit]'): n += tap('[data-act=commit]')
        pg.goto(BASE + '#/person/1'); pg.wait_for_timeout(500); assert 'гранатовый сок' in pg.inner_text('body').lower()
        res['T1 записать факт'] = n
    except Exception as e: res['T1 записать факт'] = f'не вышло: {str(e)[:60]}'
    # T2 найти «Нельзя» Мадины
    try:
        go(''); n = 0
        if 'Нельзя' not in pg.inner_text('body') or 'киви' not in pg.inner_text('body'):
            n += tap('a[href="#/people"]'); n += tap('a[href="#/person/1"]')
        assert 'киви' in pg.inner_text('body').lower()
        res['T2 найти «Нельзя»'] = n
    except Exception as e: res['T2 найти «Нельзя»'] = f'не вышло: {str(e)[:60]}'
    # T3 подготовиться к встрече
    try:
        go(''); n = tap('a[href^="#/brief/"]'); assert 'Спросить' in pg.inner_text('body'); res['T3 шпаргалка'] = n
    except Exception as e: res['T3 шпаргалка'] = f'не вышло: {str(e)[:60]}'
    # T4 принять ответ из анкеты (черновик факта Нигоры)
    try:
        go(''); n = 0
        if pg.query_selector('[data-act=review]'): n += tap('[data-act=review]')
        else: n += tap('a[href="#/people"]'); n += tap('text=Нигора')
        pg.wait_for_selector('[data-act=draft-confirm]', timeout=1500); n += tap('[data-act=draft-confirm]')
        res['T4 принять ответ анкеты'] = n
    except Exception: res['T4 принять ответ анкеты'] = 'невозможно: нет кнопки «принять»'
    # T5 ответить на вопрос дня
    try:
        go(''); n = 0
        n += tap('.person-tile [data-act=capture]'); pg.fill('#cap-text', 'плов по-ташкентски'); pg.wait_for_timeout(400); n += tap('[data-act=cap-send]')
        if pg.query_selector('[data-act=commit]'): n += tap('[data-act=commit]')
        res['T5 вопрос дня'] = n
    except Exception as e: res['T5 вопрос дня'] = f'не вышло: {str(e)[:60]}'
    return res
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    report = {'label': label, 'checks': {}}
    for theme in ['light', 'dark']:
        for w in [360, 390, 720]:
            pg = b.new_page(viewport={'width': w, 'height': 844}, color_scheme=theme)
            pg.route('**/telegram.org/**', lambda r: r.abort()); pg.route('**/fonts.googleapis.com/**', lambda r: r.abort())
            agg = {'small': [], 'contrast': [], 'overflow': []}
            for r in ROUTES:
                pg.goto(BASE + '#/' + r); pg.wait_for_timeout(450)
                o = pg.evaluate(CHECK_JS)
                for k in agg: agg[k] += [f'{r or "today"}: {x}' for x in o[k]]
                if w == 390: pg.screenshot(path=f'{OUT}/{label}_{theme}_{(r or "today").replace("/","_")}.png', full_page=True)
            report['checks'][f'{theme}_{w}'] = {k: len(set(v)) for k, v in agg.items()}
            report.setdefault('details', {})[f'{theme}_{w}'] = {k: sorted(set(v))[:80] for k, v in agg.items()}
            pg.close()
    pg = b.new_page(viewport={'width': 390, 'height': 844})
    pg.route('**/telegram.org/**', lambda r: r.abort()); pg.route('**/fonts.googleapis.com/**', lambda r: r.abort())
    report['tasks'] = tasks(pg)
    b.close()
json.dump(report, open(f'{OUT}/{label}.json', 'w'), ensure_ascii=False, indent=1)
print(json.dumps({'checks': report['checks'], 'tasks': report['tasks']}, ensure_ascii=False, indent=1))
