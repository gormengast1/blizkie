// Близкие — Mini App. Без сборки и зависимостей.
import { decline, savedText } from './ru.js';
const tg = window.Telegram?.WebApp;
const inTg = Boolean(tg?.initData);
const $app = document.getElementById('app');
const $layer = document.getElementById('layer');
document.body.classList.toggle('in-tg', inTg);

// ---------- тема и Telegram ----------
function applyTheme() {
  const dark = inTg ? tg.colorScheme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  if (inTg) { const bg = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim(); tg.setHeaderColor?.(bg); tg.setBackgroundColor?.(bg); tg.setBottomBarColor?.(bg); }
}
if (inTg) { tg.ready(); tg.expand(); tg.onEvent('themeChanged', applyTheme); tg.BackButton.onClick(() => history.back()); }
applyTheme();
const haptic = { tap: () => tg?.HapticFeedback?.impactOccurred('light'), ok: () => tg?.HapticFeedback?.notificationOccurred('success'), err: () => tg?.HapticFeedback?.notificationOccurred('error'), pick: () => tg?.HapticFeedback?.selectionChanged() };
const flag = (k, v) => { try { if (v === undefined) return localStorage.getItem('blizkie.' + k) === '1'; localStorage.setItem('blizkie.' + k, v ? '1' : '0'); } catch { return false; } };

// ---------- API и очередь без сети ----------
const QKEY = 'blizkie.queue';
const queue = { get() { try { return JSON.parse(localStorage.getItem(QKEY) || '[]'); } catch { return []; } }, set(v) { try { localStorage.setItem(QKEY, JSON.stringify(v)); } catch {} } };
async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch(path, { method, headers: { 'content-type': 'application/json', 'x-telegram-init-data': tg?.initData || '' }, body: body ? JSON.stringify(body) : undefined });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || 'Ошибка'), { status: res.status });
  return data;
}
async function flushQueue() {
  const q = queue.get(); if (!q.length || !navigator.onLine) return;
  const rest = [];
  for (const item of q) { try { await api('/api/records', { method: 'POST', body: item }); } catch { rest.push(item); } }
  queue.set(rest);
}
addEventListener('online', () => flushQueue().then(route));

// ---------- помощники разметки ----------
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const P = {
  cal: '<rect x="3" y="4" width="18" height="17" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
  users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
  ask: '<path d="M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.4 8.4 0 0 1 3.8-.9h.5a8.5 8.5 0 0 1 8 8v.5z"/>',
  me: '<circle cx="12" cy="8" r="4"/><path d="M4 21v-1a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v1"/>',
  mic: '<rect x="9" y="2" width="6" height="12" rx="3"/><path d="M19 10v1a7 7 0 0 1-14 0v-1M12 18v4"/>',
  chev: '<path d="M9 18l6-6-6-6"/>', down: '<path d="M6 9l6 6 6-6"/>', plus: '<path d="M12 5v14M5 12h14"/>', check: '<path d="M20 6L9 17l-5-5"/>', close: '<path d="M18 6L6 18M6 6l12 12"/>', film: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 4v16M17 4v16M3 9h4M3 15h4M17 9h4M17 15h4"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/>', ban: '<circle cx="12" cy="12" r="9"/><path d="M5.6 5.6l12.8 12.8"/>',
  lock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>', more: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
  history: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5M12 7v5l3 2"/>', trash: '<path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/>',
  wifioff: '<path d="M2 2l20 20"/><path d="M8.5 16.5a5 5 0 0 1 7 0"/><path d="M5 12.9a10 10 0 0 1 5.2-2.7"/><path d="M2 8.8a15 15 0 0 1 4.2-2.6"/><path d="M10.7 5.1A15 15 0 0 1 22 8.8"/>',
  feed: '<path d="M4 5h16M4 10h16M4 15h10M4 20h7"/>', circle: '<circle cx="12" cy="12" r="9"/>', clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><path d="M12 3a14 14 0 0 1 0 18a14 14 0 0 1 0-18z"/>', download: '<path d="M12 3v12"/><path d="M7 10l5 5 5-5"/><path d="M5 21h14"/>',
  undo: '<path d="M9 14L4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 0 10h-3"/>', edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
  sprout: '<path d="M12 21v-9"/><path d="M12 12c0-4 3-7 8-7 0 5-3 7-8 7z"/><path d="M12 14c0-3-2-5-7-5 0 4 2 5 7 5z"/>', gift: '<rect x="3" y="8" width="18" height="4" rx="1"/><path d="M12 8v13M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>', eye: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
};
const ic = (n, s = 20) => `<svg aria-hidden="true" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" style="flex:none">${P[n] || ''}</svg>`;
const av = (p, size = 40) => `<span class="av c-${esc(p.color || 'tur')}" style="width:${size}px;height:${size}px;background:var(--c-mid);color:var(--c-ink);font-size:${size >= 72 ? 28 : size >= 40 ? 20 : size >= 28 ? 15 : 13}px" aria-hidden="true">${esc((p.name || p.person || '?')[0])}</span>`;
// Чекбокс: видимый квадрат 24 px, зона нажатия 44 px
const checkBtn = (t, act) => `<button class="check" type="button" role="checkbox" aria-checked="${Boolean(t.done_at)}" data-act="${act}" data-id="${t.id}" data-done="${t.done_at ? 1 : 0}" aria-label="Готово: ${esc(t.title)}"><span>${t.done_at ? ic('check', 16) : ''}</span></button>`;
const head = (title, sub = '', right = '') => `<header class="head"><div>${sub ? `<span class="muted sub">${esc(sub)}</span>` : ''}<h1>${esc(title)}</h1></div>${right}</header>`;
const sec = (t, extra = '') => `<div class="sec"><h3>${esc(t)}</h3>${extra}</div>`;
const row = ({ lead = '', title, sub = '', go = '', act = '', trail = null, attrs = '' }) => {
  const tr = trail ?? (go ? `<span class="muted">${ic('chev', 18)}</span>` : '');
  const inner = `${lead}<span class="grow"><span>${esc(title)}</span>${sub ? `<span class="muted">${esc(sub)}</span>` : ''}</span>${tr}`;
  return go ? `<a class="row" href="${go}" ${attrs}>${inner}</a>` : act ? `<button class="row" type="button" data-act="${act}" ${attrs}>${inner}</button>` : `<div class="row" ${attrs}>${inner}</div>`;
};
const CAT = { likes: 'Любит', never: 'Нельзя', size: 'Размер', food: 'Еда', gift_idea: 'Идея подарка', date: 'Дата', work: 'Работа', influence: 'Карта влияний', other: 'Разное' };
const SRC = { said: 'со слов', seen: 'заметил', self: 'записано', form: 'анкета' };
const MON = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
const WD = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'];
const dayHuman = d => { const [y, m, dd] = d.split('-').map(Number); return `${dd} ${MON[m - 1]}`; };
const wd = d => { const [y, m, dd] = d.split('-').map(Number); return WD[new Date(Date.UTC(y, m - 1, dd)).getUTCDay()]; };
const daysWord = n => n % 10 === 1 && n % 100 !== 11 ? 'день' : [2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100) ? 'дня' : 'дней';

// ---------- главная кнопка: MainButton в Telegram, своя вне его ----------
let mainHandler = null;
function setMain(label, fn, { secondary = null } = {}) {
  mainHandler = fn;
  if (inTg) {
    tg.MainButton.offClick(onMain); tg.MainButton.setParams({ text: label, color: css('--accent'), text_color: css('--on'), is_visible: true, is_active: true }); tg.MainButton.onClick(onMain);
    if (secondary && tg.SecondaryButton) { tg.SecondaryButton.offClick(onSecondary); secHandler = secondary.fn; tg.SecondaryButton.setParams({ text: secondary.label, is_visible: true, position: 'left' }); tg.SecondaryButton.onClick(onSecondary); }
    else tg.SecondaryButton?.hide();
  }
  return `<div class="mainbar"><div style="display:flex;gap:8px">${secondary ? `<button class="btn ghost" style="flex:1" type="button" data-act="secondary">${esc(secondary.label)}</button>` : ''}<button class="btn primary" style="flex:1" type="button" data-act="main">${esc(label)}</button></div></div>`;
}
let secHandler = null;
function onMain() { haptic.tap(); mainHandler?.(); }
function onSecondary() { secHandler?.(); }
function clearMain() { mainHandler = null; secHandler = null; if (inTg) { tg.MainButton.hide(); tg.SecondaryButton?.hide(); } }
const css = v => getComputedStyle(document.documentElement).getPropertyValue(v).trim();

// ---------- вкладки ----------
const TABS = [['#/', 'cal', 'Сегодня'], ['#/people', 'users', 'Люди'], ['#/ask', 'ask', 'Спросить'], ['#/me', 'me', 'Я']];
function tabbar(active) {
  return `<div class="tabbar"><nav aria-label="Разделы">${TABS.map(([h, i, l]) => `<a href="${h}" ${h === active ? 'aria-current="page"' : ''}>${ic(i, 22)}<span>${l}</span></a>`).join('')}</nav>
    <button class="fab" type="button" data-act="capture" aria-label="Запомнить">${ic('mic', 24)}</button></div>`;
}

// ---------- тост с отменой ----------
let toastTimer;
function toast(text, undo = null) {
  clearTimeout(toastTimer);
  const el = document.createElement('div'); el.className = 'toast'; el.setAttribute('role', 'status');
  el.innerHTML = `${ic('check')}<span style="flex:1">${esc(text)}</span>${undo ? '<button type="button">Вернуть</button>' : ''}`;
  document.querySelector('.toast')?.remove(); document.body.append(el);
  if (undo) el.querySelector('button').onclick = async () => { el.remove(); await undo(); route(); };
  toastTimer = setTimeout(() => el.remove(), 5000);
}

// ---------- лист снизу ----------
// Лист снизу: фокус внутри, Esc закрывает, фокус возвращается туда, откуда открыли (WCAG 2.4.3)
let sheetOpener = null;
function sheet(html, { onClose, label = 'Окно' } = {}) {
  if (!$layer.innerHTML) sheetOpener = document.activeElement;
  $layer.innerHTML = `<div class="dim" data-act="close-sheet"></div><div class="sheet" role="dialog" aria-modal="true" aria-label="${esc(label)}" tabindex="-1"><span class="grab" aria-hidden="true"></span>${html}</div>`;
  $layer._onClose = onClose;
  const first = $layer.querySelector('.sheet textarea, .sheet input:not([type=checkbox]), .sheet button, .sheet a');
  (first || $layer.querySelector('.sheet')).focus();
}
function closeSheet() { if (!$layer.innerHTML) return; $layer.innerHTML = ''; $layer._onClose?.(); sheetOpener?.focus?.(); sheetOpener = null; }
document.addEventListener('keydown', e => {
  if (!$layer.innerHTML) return;
  if (e.key === 'Escape') { e.preventDefault(); closeSheet(); }
  if (e.key === 'Tab') {
    const f = [...$layer.querySelectorAll('.sheet button, .sheet a[href], .sheet input, .sheet textarea, .sheet select')].filter(x => !x.disabled && x.offsetParent);
    if (!f.length) return;
    if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f.at(-1).focus(); }
    else if (!e.shiftKey && document.activeElement === f.at(-1)) { e.preventDefault(); f[0].focus(); }
  }
});

// ---------- состояние ----------
const state = { me: null, peopleView: localStorage.getItem('blizkie.view') || 'list', sort: 'pause', unlocked: {} };
async function me() { if (!state.me) state.me = await api('/api/me'); return state.me; }

// ---------- экраны ----------
async function screenToday() {
  const [t, m] = await Promise.all([api('/api/today'), me()]);
  const waiting = queue.get().length + (t.pending || 0);
  const [y, mo, d] = t.day.split('-').map(Number);
  const sub = `${['Воскресенье', 'Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница', 'Суббота'][new Date(Date.UTC(y, mo - 1, d)).getUTCDay()]}, ${dayHuman(t.day)}`;
  let h = head('Сегодня', sub, `<a class="iconbtn" href="#/people?search=1" aria-label="Поиск">${ic('search')}</a>`);
  if (!t.people) return h + firstPerson() + tabbar('#/');
  if (waiting) h += `<a class="neutral" href="#/feed">${ic('wifioff')}<span class="grow"><span>${waiting} ${waiting === 1 ? 'запись ждёт' : 'записи ждут'} разбора</span><span class="muted">Разберу, как только появится связь</span></span>${ic('chev', 18)}</a>`;
  // Первые три факта — путь к пользе за первую минуту (Duolingo)
  if (t.facts_total < 3) {
    const p = t.people_list[0];
    h += `<div class="tile c-${esc(p.color)}"><div style="display:flex;justify-content:space-between;align-items:baseline"><b style="font-weight:500">Первые 3 факта</b><span class="muted">${t.facts_total} из 3</span></div>
      <div class="bar" role="progressbar" aria-valuenow="${t.facts_total}" aria-valuemax="3" aria-label="Прогресс"><span style="width:${t.facts_total / 3 * 100}%"></span></div>
      <p class="t2" style="margin:12px 0">Три факта — и подсказки начнут работать: шпаргалки, идеи подарков, «Нельзя» перед встречей</p>
      <button class="btn pill wide" style="background:var(--c-deep);color:var(--c-light)" type="button" data-act="capture" data-person="${p.id}">Рассказать о ${esc(decline(p.name, 'pre'))}</button></div>`;
  } else if (!flag('activated')) {
    h += `<div class="tile"><div style="display:flex;gap:12px;align-items:center"><span class="seedbig" aria-hidden="true"><span class="seed"></span><span class="seed"></span><span class="seed"></span></span><b style="font-weight:500;flex:1">Подсказки включены</b></div>
      <p class="t2" style="margin:8px 0 12px">Завтра здесь будет первый вопрос дня. Чтобы не искать Близкие в чатах — добавь на главный экран</p>
      <div style="display:flex;gap:8px">${inTg && tg.addToHomeScreen ? '<button class="btn dark pill" style="flex:1" type="button" data-act="home-screen">На главный экран</button>' : ''}<button class="btn ghost pill" style="flex:1" type="button" data-act="dismiss-activated">Понятно</button></div></div>`;
  }
  if (t.drafts.length) {
    const who = [...new Set(t.drafts.map(f => f.person))];
    h += `<button class="tile" type="button" data-act="review" style="width:calc(100% - 32px);text-align:left;display:flex;gap:12px;align-items:center">${ic('feed', 22)}<span class="grow" style="flex:1;display:flex;flex-direction:column;gap:2px"><b style="font-weight:500">${esc(who.join(', '))}: ${t.drafts.length} ${t.drafts.length === 1 ? 'ответ ждёт' : 'ответа ждут'} проверки</b><span class="muted">Из анкеты. Принять или убрать — по одному нажатию</span></span>${ic('chev', 18)}</button>`;
  }
  if (t.question) h += `<div class="tile person-tile c-${esc(t.question.color)}" style="padding:20px"><div style="display:flex;align-items:center;gap:8px">${av({ name: t.question.person, color: t.question.color }, 28)}<span class="muted" style="color:inherit">Вопрос дня о ${esc(decline(t.question.person, 'pre'))}</span></div>
    <p style="margin:12px 0 0;font-size:20px;line-height:26px;font-weight:500">${esc(t.question.text)}</p>
    <div style="display:flex;gap:8px;margin-top:16px"><button class="btn pill" style="flex:1;background:var(--c-deep);color:var(--c-light)" type="button" data-act="capture" data-person="${t.question.person_id}" data-cat="${esc(t.question.category)}" data-hint="${esc(t.question.text)}">Ответить</button>
    <button class="btn pill" style="flex:1;background:var(--c-light);color:var(--c-ink)" type="button" data-act="ask-later" data-person="${t.question.person_id}" data-text="${esc(t.question.text)}">Узнаю позже</button></div></div>`;
  for (const mt of t.meetings) h += `<a class="tile person-tile c-${esc(mt.color)}" href="#/brief/${mt.id}" style="display:flex;align-items:center;gap:12px">${av(mt, 36)}<span class="grow" style="flex:1"><b style="font-weight:500">${esc(mt.title || 'Встреча')} с ${esc(decline(mt.person, 'ins'))} в ${new Date(mt.at).toLocaleTimeString('ru', { hour: '2-digit', minute: '2-digit' })}</b><br><span class="muted" style="color:inherit">Шпаргалка: что спросить и что учесть</span></span>${ic('chev', 18)}</a>`;
  const bd = t.dates.find(x => x.kind === 'birthday');
  if (bd) {
    const tasks = t.tasks.filter(x => x.person_id === bd.person_id);
    h += `<div class="tile c-${esc(bd.color)}"><a href="#/person/${bd.person_id}" style="display:flex;align-items:center;gap:16px"><span class="bignum"><b>${bd.in_days}</b><span class="muted" style="color:inherit">${daysWord(bd.in_days)}</span></span><span style="flex:1"><b style="font-weight:500">${esc(bd.title)}</b><br><span class="muted">${wd(bd.day)}, ${dayHuman(bd.day)}</span></span>${ic('chev', 18)}</a>
      ${tasks.map(x => `<div class="row" style="padding:0;min-height:44px">${checkBtn(x, 'task-done')}<span class="grow">${esc(x.title)}</span>${x.due ? `<span class="muted">до ${dayHuman(x.due)}</span>` : ''}</div>`).join('')}
      ${t.film_gift && t.film_gift.person_id === bd.person_id ? `<div class="row" style="padding:0;min-height:44px"><span class="t2" style="width:24px;display:flex;justify-content:center">${ic('film', 18)}</span><span class="grow"><span>Идея: «${esc(t.film_gift.title)}»</span><span class="muted">${esc(t.film_gift.why)}</span></span></div>` : ''}
      <a href="#/tasks" style="display:inline-flex;align-items:center;gap:4px;min-height:44px;font-weight:500">Все дела · ${t.tasks_open}${ic('chev', 16)}</a></div>`;
  } else if (t.tasks_open) h += `<a class="tile" href="#/tasks" style="display:flex;justify-content:space-between"><span>Открытых дел: ${t.tasks_open}</span>${ic('chev', 18)}</a>`;
  for (const p of t.pause) h += `<div class="tile"><div style="display:flex;align-items:center;gap:12px">${av(p, 44)}<div style="flex:1"><b style="font-weight:500">${esc(p.name)}</b><br><span class="muted">${Math.round(p.days / 7)} нед. без связи · обычно раз в ${p.every} дн.</span></div></div>
    <div style="display:flex;gap:16px;margin-top:4px"><a href="#/person/${p.id}" style="min-height:44px;display:inline-flex;align-items:center;gap:6px;font-weight:500;color:var(--ink)">Открыть карточку${ic('chev', 16)}</a><button type="button" data-act="contacted" data-id="${p.id}" style="min-height:44px;border:0;background:transparent;color:var(--text3)">Мы на связи</button></div></div>`;
  for (const c of t.checks) h += `<div class="neutral">${ic('history')}<span class="grow"><span>${esc(c.person)}: ${esc(c.value)}. Ещё актуально?</span></span><button class="btn dark pill" style="padding:0 16px" type="button" data-act="fact-confirm" data-id="${c.id}">Да</button></div>`;
  return h + tabbar('#/');
}

// Первый человек прямо на «Сегодня»: без отдельного экрана настройки
function firstPerson() {
  actions['fp-rel'] = el => { el.parentElement.querySelectorAll('.chip').forEach(c => c.setAttribute('aria-pressed', c === el)); haptic.pick(); };
  actions['fp-save'] = async () => {
    const name = document.getElementById('fp-name').value.trim();
    if (!name) { const f = document.getElementById('fp-name'); f.setAttribute('aria-invalid', 'true'); document.getElementById('fp-err').hidden = false; f.focus(); haptic.err(); return; }
    const rel = document.querySelector('[data-act=fp-rel][aria-pressed=true]')?.dataset.v || 'Друг';
    const circle = { 'Партнёр': 'Самые близкие', 'Семья': 'Семья', 'Друг': 'Друзья', 'Коллега': 'Дальние' }[rel];
    const p = await api('/api/people', { method: 'POST', body: { name, relation: rel.toLowerCase(), circle } });
    haptic.ok(); state.me = null; await route(); openCapture(p.id, 'Например: киви и лилии', 'Нельзя ');
  };
  return `<div class="tile" style="padding:20px"><h2>О ком помнить первым?</h2><p class="t2" style="margin:4px 0 16px">Одного человека хватит. Остальных добавишь голосом</p>
    <label for="fp-name" style="font-weight:500">Имя</label><input id="fp-name" class="field" style="margin-top:8px" autocomplete="off" aria-describedby="fp-err"><p id="fp-err" class="err" hidden>Напиши имя — например, Мадина</p>
    <p style="margin:16px 0 8px;font-weight:500">Кто это тебе</p><div class="chips">${['Партнёр', 'Семья', 'Друг', 'Коллега'].map((v, i) => `<button class="chip" type="button" data-act="fp-rel" data-v="${v}" aria-pressed="${i === 0}">${v}</button>`).join('')}</div>
    <button class="btn primary wide" style="margin-top:20px" type="button" data-act="fp-save">Дальше</button></div>`;
}

async function screenPeople() {
  const people = await api('/api/people');
  const sorted = [...people].sort(state.sort === 'name' ? (a, b) => a.name.localeCompare(b.name) : (a, b) => (pauseOf(b) - pauseOf(a)));
  let h = head('Люди', `${people.length} чел. · ${people.reduce((s, p) => s + p.facts, 0)} фактов`, `<a class="iconbtn" href="#/people/new" aria-label="Добавить человека">${ic('plus')}</a>`);
  h += `<label class="search">${ic('search', 18)}<span class="sr">Поиск по именам и фактам</span><input id="people-q" type="search" data-search placeholder="Имя или факт: «орехи», «38»" autocomplete="off"></label><div id="search-out" aria-live="polite"></div>`;
  h += `<div style="display:flex;gap:8px;padding:12px 16px 0">${[['#/dates', 'cal', 'Даты'], ['#/feed', 'feed', 'Лента'], ['#/circles', 'circle', 'Круги']].map(([g, i, l]) => `<a class="btn ghost" style="flex:1;height:44px;padding:0 8px" href="${g}">${ic(i, 18)}${l}</a>`).join('')}</div>`;
  h += `<div style="display:flex;justify-content:space-between;align-items:center;padding:12px 16px 0"><button type="button" data-act="sort" style="height:44px;border:0;background:transparent;display:inline-flex;align-items:center;gap:6px">${state.sort === 'name' ? 'По имени' : 'Давно не на связи'}${ic('down', 16)}</button>
    <div role="group" aria-label="Вид" style="display:flex;padding:2px;border-radius:12px;background:var(--raised)">${['grid', 'list'].map(v => `<button type="button" data-act="view" data-v="${v}" aria-pressed="${state.peopleView === v}" aria-label="${v === 'grid' ? 'Плитки' : 'Список'}" style="width:44px;height:44px;border:0;border-radius:10px;background:${state.peopleView === v ? 'var(--surface)' : 'transparent'}">${ic(v, 18)}</button>`).join('')}</div></div>`;
  if (!people.length) return h + `<div class="neutral">${ic('users')}<span class="grow"><span>Здесь будут твои люди</span><span class="muted">Добавь первого — или скажи боту «Мадина любит белые пионы»</span></span></div>` + tabbar('#/people');
  h += '<div id="people-list">';
  if (state.peopleView === 'grid') h += `<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:8px;padding:12px 16px 0">${sorted.map(p => `<a data-name="${esc(p.name.toLowerCase())}" class="tile person-tile c-${esc(p.color)}" href="#/person/${p.id}" style="margin:0;min-height:132px;display:flex;flex-direction:column;gap:10px">${av(p)}<b style="font-weight:500">${esc(p.name)}</b><span class="muted" style="color:inherit">${esc(p.circle || '')} · ${p.facts} фактов</span></a>`).join('')}</div>`;
  else h += `<div class="box" style="margin-top:12px">${sorted.map(p => { const hot = pauseOf(p) >= 2; return row({ lead: av(p), title: p.name, sub: `${p.circle || ''}${p.relation ? ' · ' + p.relation : ''}`, go: `#/person/${p.id}`, attrs: `data-name="${esc(p.name.toLowerCase())}"`, trail: `<span class="muted" style="display:inline-flex;gap:6px;align-items:center;${hot ? 'color:var(--text);font-weight:500' : ''}">${hot ? '<span class="seed"></span>' : ''}${p.last_contact_at ? agoText(p.last_contact_at) : ''}</span>` }); }).join('')}</div>
    <p class="muted" style="margin:12px 20px 0">Зёрнышком отмечены те, с кем пауза вдвое дольше обычной</p>`;
  h += '</div>';
  if (new URLSearchParams(location.hash.split('?')[1]).get('search')) setTimeout(() => document.getElementById('people-q')?.focus(), 50);
  return h + tabbar('#/people');
}
const daysAgo = iso => Math.floor((Date.now() - Date.parse(iso)) / 864e5);
const agoText = iso => { const d = daysAgo(iso); return d < 1 ? 'сегодня' : d < 14 ? `${d} дн` : `${Math.round(d / 7)} нед`; };
const pauseOf = p => p.every && p.last_contact_at ? daysAgo(p.last_contact_at) / p.every : 0;

async function screenPerson(id) {
  const [d, films] = await Promise.all([api(`/api/people/${id}${state.unlocked[id] ? '?unlocked=1' : ''}`), api(`/api/people/${id}/films`).catch(() => null)]);
  const p = d.person;
  const never = d.facts.filter(f => f.category === 'never' && f.status !== 'draft');
  const drafts = d.facts.filter(f => f.status === 'draft');
  const sizes = d.facts.filter(f => f.category === 'size' && f.status !== 'draft').slice(0, 2);
  const stats = [];
  if (p.birthday) stats.push(['ДР', p.birthday.slice(-5).split('-').reverse().join('.')]);
  for (const s of sizes) { const m = s.value.match(/^(\S+)\s+(.+)$/); stats.push(m ? [m[1], m[2]] : ['Размер', s.value]); }
  const left = `<header class="c-${esc(p.color)}" style="padding:16px 20px;background:var(--c-soft);color:var(--c-ink);display:flex;flex-direction:column;gap:12px">
      <div style="display:flex;align-items:center;gap:16px">${av(p, 72)}<div style="flex:1;min-width:0"><h1>${esc(p.name)}</h1><span class="muted" style="color:inherit">${esc([p.relation, p.circle].filter(Boolean).join(' · '))}</span></div>
      <button class="iconbtn" style="background:var(--c-light);color:var(--c-ink)" type="button" data-act="person-menu" data-id="${p.id}" aria-label="Ещё: переименовать, удалить">${ic('more')}</button></div>
      ${stats.length ? `<div style="display:flex;gap:8px">${stats.map(([k, v]) => `<div style="flex:1;min-width:0;padding:10px 12px;border-radius:14px;background:var(--c-light)"><span class="muted" style="color:inherit">${esc(k)}</span><br><span style="font-size:20px;line-height:26px;font-weight:500">${esc(v)}</span></div>`).join('')}</div>` : ''}</header>
    ${never.length ? `<div class="c-${esc(p.color)}" style="margin:16px 16px 0;padding:12px 16px;border-radius:16px;background:var(--c-deep);color:var(--c-light);display:flex;flex-direction:column;gap:8px"><div style="display:flex;gap:12px;align-items:center">${ic('ban')}<span>Нельзя: ${esc(never.map(f => f.value.toLowerCase()).join(', '))}</span></div><span class="muted" style="color:inherit;display:flex;gap:6px;align-items:center">${ic('lock', 14)}Видишь только ты · в уведомления не попадает</span></div>` : ''}
    ${drafts.length ? `<div class="tile"><b style="font-weight:500">Из анкеты: ${drafts.length} ${drafts.length === 1 ? 'ответ' : 'ответа'} ждут проверки</b>${drafts.map(f => `<div class="row" style="padding:0">${'<span class="grow"><span>' + esc(f.value) + '</span><span class="muted">' + esc(CAT[f.category] || '') + '</span></span>'}<button class="iconbtn" type="button" data-act="draft-reject" data-id="${f.id}" aria-label="Убрать: ${esc(f.value)}">${ic('close')}</button><button class="iconbtn" type="button" data-act="draft-confirm" data-id="${f.id}" aria-label="Принять: ${esc(f.value)}" style="background:var(--text);color:var(--bg)">${ic('check')}</button></div>`).join('')}</div>` : ''}
    ${d.gaps.length ? `<div class="tile"><b style="font-weight:500">Чего ещё не знаешь</b><div class="chips" style="margin-top:12px">${d.gaps.slice(0, 4).map(g => `<button class="chip" type="button" data-act="capture" data-person="${p.id}" data-prefill="${esc(g.template)}">${esc(g.label)}</button>`).join('')}</div>
      <button class="btn dark pill wide" style="margin-top:12px" type="button" data-act="send-form" data-id="${p.id}">Спросить анкетой</button></div>` : ''}
    ${d.hidden_private ? `<button class="btn ghost wide" style="margin:12px 16px 0;width:calc(100% - 32px);border-style:dashed" type="button" data-act="unlock" data-id="${p.id}">${ic('lock', 18)}Личных фактов: ${d.hidden_private}</button>` : ''}`;
  const rest = d.facts.filter(f => f.category !== 'never' && f.status !== 'draft' && f.category !== 'gift_idea');
  const right = `${sec('Что важно', `<span class="muted">${d.facts.length} ${d.facts.length % 10 === 1 && d.facts.length !== 11 ? 'факт' : 'фактов'}</span>`)}
    ${rest.length ? `<div class="box">${rest.map(f => row({ title: f.value, sub: `${CAT[f.category] || f.category}${f.status === 'check' ? ' · ещё актуально?' : ''}`, act: 'fact', attrs: `data-id="${f.id}"`, trail: `<span class="pill">${esc(SRC[f.source] || '')}</span>` })).join('')}</div>`
      : `<div class="neutral">${ic('mic')}<span class="grow"><span>Пока пусто</span><span class="muted">Скажи, что знаешь: что любит, что нельзя, размеры</span></span></div>`}
    ${d.gifts.ideas.length || d.gifts.bought.length ? sec('Подарки') + `<div class="box">${d.gifts.ideas.map(f => row({ lead: `<span class="t2">${ic('gift')}</span>`, title: f.value, sub: 'идея', act: 'fact', attrs: `data-id="${f.id}"` })).join('')}${d.gifts.bought.map(t => row({ lead: `<span style="color:var(--pos)">${ic('check')}</span>`, title: t.title, sub: 'куплено — в идеи не попадёт' })).join('')}</div>` : ''}
    ${films ? filmBlock(p, films) : ''}
    <a class="tile" href="#/person/${p.id}/map" style="display:flex;gap:12px;align-items:center">${ic('sprout', 22)}<span style="flex:1"><b style="font-weight:500">Что сформировало</b><br><span class="muted">${d.influence.length ? esc(d.influence.slice(0, 3).map(f => f.value).join(', ')) : 'Детство, места, люди и привычки — карта влияний'}</span></span>${ic('chev', 18)}</a>
    ${d.tasks.filter(t => !t.done_at).length ? sec('Дела') + `<div class="box">${d.tasks.filter(t => !t.done_at).map(t => row({ lead: checkBtn(t, 'task-done'), title: t.title, sub: t.due ? 'до ' + dayHuman(t.due) : '' })).join('')}</div>` : ''}`;
  return `<main class="has-main"><div class="card-layout"><div>${left}</div><div>${right}</div></div></main>` + setMain(`Запомнить о ${decline(p.name, 'pre')}`, () => openCapture(p.id), { secondary: { label: 'Спросить', fn: () => { location.hash = '#/ask'; } } });
}

// Кино из Кинокубрика или Letterboxd — только то, что человек сам открыл
const filmLine = f => `${esc(f.title)}${f.year ? ` <span class="muted">${f.year}</span>` : ''}`;
function filmBlock(p, f) {
  const gen = decline(p.name, 'gen');
  if (!f.linked) return `<div class="tile"><div style="display:flex;gap:12px">${ic('film', 22)}<div style="flex:1"><b style="font-weight:500">Кино ${esc(gen)}</b><p class="muted" style="margin:2px 0 0">С согласия ${esc(gen)} увидишь любимые фильмы и «хочу посмотреть» — для подарков и вечеров кино</p></div></div>
    <button class="btn dark pill wide" style="margin-top:12px" type="button" data-act="film-invite" data-id="${p.id}">${f.invite ? 'Отправить приглашение ещё раз' : 'Пригласить открыть кино'}</button>${f.invite ? '<p class="muted" style="margin:8px 0 0;text-align:center">Приглашение отправлено, ждём ответа</p>' : ''}</div>`;
  const s = f.summary;
  const list = (title, items, why = true) => items.length ? `<div style="margin-top:12px"><span class="muted">${title}</span>${items.map(x => `<div class="row" style="padding:0;min-height:44px"><span class="grow"><span>${filmLine(x)}</span>${why && x.why ? `<span class="muted">${esc(x.why)}</span>` : ''}</span></div>`).join('')}</div>` : '';
  const loves = (s.favorites.length ? s.favorites : s.adored).slice(0, 4);
  const sub = [`${s.watched.toLocaleString('ru')} фильмов`, f.source === 'kinokubrik' ? 'Кинокубрик' : 'Letterboxd', f.overlap?.score != null ? `вкусы совпадают на ${f.overlap.score}%` : null].filter(Boolean).join(' · ');
  return sec('Кино', `<button class="linkbtn" type="button" data-act="film-unlink" data-id="${p.id}" style="font-size:13px">Отключить</button>`) + `<div class="box" style="padding:4px 16px 12px">
    <p class="muted" style="margin:12px 0 0">${esc(sub)}</p>
    ${loves.length ? `<div style="margin-top:12px"><span class="muted">Обожает</span><div class="chips" style="margin-top:8px">${loves.map(x => `<span class="pill" style="height:auto;min-height:32px;padding:4px 12px;font-size:15px;color:var(--text)">${esc(x.title)}</span>`).join('')}</div></div>` : ''}
    ${list('Посмотреть вместе', f.together)}${list('Посоветуй', f.recommend)}${list('Вы оба любите', f.shared)}
    ${f.screenings.length ? list('Показы Киноклуба', f.screenings.map(x => ({ ...x, why: `${x.place || ''} · ${x.at ? new Date(x.at).toLocaleString('ru', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) : ''} · ${x.why}` }))) : ''}
    ${list('Подарок или вечер кино', f.gifts.slice(0, 3))}
    ${!f.me_linked ? `<a class="neutral" style="margin:12px 0 0" href="#/my-films">${ic('film')}<span class="grow"><span>Загрузи своё кино — появится «посмотреть вместе»</span></span>${ic('chev', 18)}</a>` : ''}</div>`;
}

// Экран согласия: человек сам решает, какое кино открыть
async function screenFilmInvite(token) {
  const i = await api(`/api/film-invite/${token}`);
  if (i.accepted) return head('Кино уже открыто') + `<p class="t2" style="margin:12px 20px">Ты уже открыл(а) кино для ${esc(decline(i.inviter, 'gen'))}. Закрыть можно командой /stopfilms в боте</p>`;
  const scopes = { ratings: true, watchlist: true, favorites: true, screenings: true };
  const L = { ratings: ['Оценки и лайки', 'чтобы понимать, что тебе нравится'], favorites: ['Любимые фильмы профиля', 'четыре главных'], watchlist: ['«Хочу посмотреть»', 'подсказки для подарков и вечеров кино'], screenings: ['Показы Киноклуба', 'позовёт, если покажут то, что ты хочешь посмотреть'] };
  actions['scope'] = el => { scopes[el.dataset.k] = el.getAttribute('aria-checked') !== 'true'; el.setAttribute('aria-checked', scopes[el.dataset.k]); haptic.pick(); };
  const send = async body => {
    const q = Object.keys(scopes).filter(k => scopes[k]).join(',');
    const res = await fetch(`/api/film-invite/${token}/accept?scopes=${q}`, { method: 'POST', headers: { 'content-type': body ? 'application/zip' : 'application/json', 'x-telegram-init-data': tg?.initData || '' }, body: body || '{}' });
    const data = await res.json(); if (!res.ok) throw new Error(data.error);
    haptic.ok(); clearMain();
    $app.innerHTML = `<main><div style="text-align:center;padding:56px 32px 0"><h1>Готово</h1><p class="t2">${esc(i.inviter)} теперь видит ${data.films.toLocaleString('ru')} фильмов: только то, что ты выбрал(а). Закрыть — /stopfilms в боте</p></div></main>`;
  };
  actions['film-file'] = () => document.getElementById('lbx').click();
  setTimeout(() => document.getElementById('lbx')?.addEventListener('change', e => { const f = e.target.files[0]; if (f) send(f).catch(err => toast(err.message)); }), 0);
  return head(`${i.inviter} хочет видеть твоё кино`) + `<p class="t2" style="margin:8px 20px 0">Это для подарков и вечеров кино в «Близких». Выбери, что открыть</p>`
    + `<div class="box" style="margin-top:16px">${Object.entries(L).filter(([k]) => k !== 'screenings' || i.kinokubrik).map(([k, [t, s]]) => row({ title: t, sub: s, trail: `<button class="switch" type="button" role="switch" aria-checked="true" data-act="scope" data-k="${k}" aria-label="${esc(t)}"></button>` })).join('')}</div>`
    + `<div class="neutral">${ic('lock')}<span class="grow"><span>${esc(i.inviter)} не увидит</span><span class="muted">Рецензии, дневник по дням и комментарии. И ничего из того, что ${esc(i.inviter)} записывает о тебе, — это только его записи</span></span></div>`
    + `<input id="lbx" type="file" accept=".zip,application/zip" hidden>`
    + (i.kinokubrik ? setMain('Открыть из Кинокубрика', () => send(null).catch(err => toast(err.message)), { secondary: { label: 'Файл Letterboxd', fn: () => document.getElementById('lbx').click() } })
      : `<p class="muted" style="margin:16px 20px 0">Нужен экспорт Letterboxd: letterboxd.com → Settings → Import &amp; Export → Export your data. Загрузи ZIP как есть</p>` + setMain('Загрузить экспорт Letterboxd', () => document.getElementById('lbx').click()));
}

// Своё кино — для «посмотреть вместе» и «посоветуй»
async function screenMyFilms() {
  const m = await api('/api/me/films');
  actions['my-file'] = () => document.getElementById('my-lbx').click();
  setTimeout(() => document.getElementById('my-lbx')?.addEventListener('change', async e => {
    const f = e.target.files[0]; if (!f) return; toast('Загружаю…');
    const res = await fetch('/api/me/films', { method: 'POST', headers: { 'content-type': 'application/zip', 'x-telegram-init-data': tg?.initData || '' }, body: f });
    const data = await res.json(); if (!res.ok) { toast(data.error); haptic.err(); return; }
    haptic.ok(); toast(`Загружено: ${data.films.toLocaleString('ru')} фильмов`); route();
  }), 0);
  return head('Моё кино', m.linked ? `${m.films.toLocaleString('ru')} фильмов · ${m.username || m.source}` : 'Видишь только ты')
    + `<div class="neutral" style="margin-top:16px">${ic('film')}<span class="grow"><span>Зачем</span><span class="muted">Сравню с кино близких: что посмотреть вместе, что им посоветовать, что вы оба любите. Твои фильмы никто не видит</span></span></div>`
    + `<input id="my-lbx" type="file" accept=".zip,application/zip" hidden>`
    + (m.linked ? `<button class="btn ghost wide" style="margin:16px;width:calc(100% - 32px)" type="button" data-act="my-films-delete">Удалить моё кино</button>` : '')
    + `<p class="muted" style="margin:12px 20px 0">Экспорт Letterboxd: letterboxd.com → Settings → Import &amp; Export → Export your data. Когда появится Кинокубрик, кино подтянется само</p>`
    + setMain(m.linked ? 'Обновить из Letterboxd' : 'Загрузить экспорт Letterboxd', () => document.getElementById('my-lbx').click());
}

// Карта влияний: ближе к центру — важнее; категория — формой, не цветом
async function screenMap(id) {
  const d = await api(`/api/people/${id}`);
  const p = d.person, items = d.influence;
  const W = Math.min(innerWidth - 32, 420), C = W / 2, R = [W * .2, W * .33, W * .46];
  const nodes = items.slice(0, 15).map((f, i) => { const ring = i < 3 ? 0 : i < 8 ? 1 : 2; const k = [3, 5, 7][ring]; const idx = ring === 0 ? i : ring === 1 ? i - 3 : i - 8; const a = -Math.PI / 2 + idx * 2 * Math.PI / k + ring * .4; return { f, x: C + R[ring] * Math.cos(a), y: C + R[ring] * Math.sin(a) }; });
  const svg = `<svg viewBox="0 0 ${W} ${W}" width="${W}" height="${W}" role="img" aria-label="Карта влияний ${esc(decline(p.name, 'gen'))}" style="display:block;margin:16px auto 0;overflow:visible">
    ${R.map((r, i) => `<circle cx="${C}" cy="${C}" r="${r}" fill="none" stroke="var(--seedq)" ${i ? `stroke-dasharray="${i * 3} ${i * 3}"` : ''}/>`).join('')}
    <circle cx="${C}" cy="${C}" r="24" fill="var(--c-deep)"/><text x="${C}" y="${C + 6}" text-anchor="middle" font-size="17" font-weight="500" fill="var(--c-light)">${esc(p.name[0])}</text>
    ${nodes.map(n => `<g role="link" tabindex="0" data-act="fact" data-id="${n.f.id}" style="cursor:pointer"><circle cx="${n.x}" cy="${n.y}" r="22" fill="transparent"/><circle cx="${n.x}" cy="${n.y}" r="6" fill="var(--c-deep)"/><text x="${n.x}" y="${n.y + 22}" text-anchor="middle" font-size="13" fill="var(--text)">${esc(n.f.value.length > 18 ? n.f.value.slice(0, 17) + '…' : n.f.value)}</text></g>`).join('')}</svg>`;
  return `<div class="c-${esc(p.color)}">` + head(`Что сформировало ${decline(p.name, 'acc')}`, `${items.length} на карте`) + (items.length ? svg + `<p class="muted" style="text-align:center;margin:12px 20px 0">Ближе к центру — то, что важнее для ${esc(decline(p.name, 'gen'))}. Нажми на точку, чтобы открыть</p>`
    : `<div class="neutral" style="margin-top:16px">${ic('sprout')}<span class="grow"><span>Карта пока пустая</span><span class="muted">Расскажи о детстве, местах, людях и привычках — например, «выросла у бабушки в Намангане». Или отметь факт «Это сформировало»</span></span></div>`) + `</div>` + setMain('Добавить на карту', () => openCapture(p.id, 'Например: выросла у бабушки в Намангане', 'В детстве '));
}

async function openFact(id) {
  const { fact: f, history } = await api(`/api/facts/${id}`);
  sheet(`<span class="muted">${esc(CAT[f.category] || '')}</span><h2 style="margin:8px 0 16px">${esc(f.value)}</h2>
    <div class="row" style="padding:12px 0">${ic('eye')}<span class="grow"><span>Откуда</span><span class="muted">${esc(SRC[f.source] || '')} · ${esc(f.created_at.slice(0, 10))}</span></span></div>
    <div class="row" style="padding:12px 0">${ic('sprout')}<span class="grow"><span>Это сформировало</span><span class="muted">Покажу на карте влияний</span></span><button class="switch" type="button" role="switch" aria-checked="${Boolean(f.shaping)}" data-act="fact-shaping" data-id="${f.id}" aria-label="Это сформировало"></button></div>
    <div class="row" style="padding:12px 0">${ic('lock')}<span class="grow"><span>Личный факт</span><span class="muted">Скрыт, пока не откроешь</span></span><button class="switch" type="button" role="switch" aria-checked="${Boolean(f.private)}" data-act="fact-private" data-id="${f.id}" aria-label="Личный факт"></button></div>
    <div style="padding:12px 0;border-top:1px solid var(--line)"><span class="muted">История</span>${history.map(x => `<div style="display:flex;gap:12px;margin-top:8px"><span class="muted" style="width:88px">${esc(x.at.slice(0, 10))}</span><span style="flex:1">${esc(x.note)}: ${esc(x.value)}</span></div>`).join('')}</div>
    <div style="display:flex;gap:8px;margin-top:8px"><button class="btn dark" style="flex:1" type="button" data-act="fact-edit" data-id="${f.id}">${ic('edit', 18)}Изменить</button><button class="btn ghost" style="flex:1" type="button" data-act="fact-trash" data-id="${f.id}">${ic('trash', 18)}В корзину</button></div>
    <p class="muted" style="text-align:center;margin:8px 0 0">Из корзины можно вернуть 30 дней</p>`);
}

// Запись: человек и раздел понимаются из фразы прямо при наборе (как Quick Entry в Things)
async function openCapture(personId = null, hint = '', prefill = '', category = null) {
  const [people, m] = await Promise.all([api('/api/people'), me()]);
  let chosen = personId ? Number(personId) : null, auto = null, timer = null, gapsFor = {};
  const chipsHtml = () => [...people].sort((a, b) => ((chosen ?? auto) === b.id) - ((chosen ?? auto) === a.id)).map(p => { const on = (chosen ?? auto) === p.id; return `<button class="chip c-${esc(p.color)}" type="button" data-act="cap-person" data-id="${p.id}" aria-pressed="${on}" style="padding:0 14px 0 4px;${on ? 'background:var(--c-deep);color:var(--c-light);border:0' : 'background:var(--c-soft);color:var(--c-ink);border:0'}">${av(p, 32)}${esc(p.name)}</button>`; }).join('');
  const voice = m.ai ? `<button class="iconbtn" type="button" data-act="cap-voice" aria-label="Надиктовать" style="background:var(--soft);color:var(--ink)">${ic('mic')}</button>`
    : (m.bot ? `<a class="iconbtn" href="https://t.me/${esc(m.bot)}" data-act="open-bot" aria-label="Надиктовать боту">${ic('mic')}</a>` : '');
  sheet(`<div style="display:flex;justify-content:space-between;align-items:center"><h2 id="cap-title">Запомнить</h2><button type="button" class="linkbtn" data-act="close-sheet">Закрыть</button></div>
    <div class="scroller" style="padding:8px 0 0" id="cap-people" role="group" aria-label="О ком">${chipsHtml()}<a class="chip" href="#/people/new" data-act="close-sheet">${ic('plus', 18)}Новый</a></div>
    <div id="cap-gaps" class="chips" style="margin-top:12px"></div>
    <div style="display:flex;gap:8px;align-items:flex-start;margin-top:12px"><label class="sr" for="cap-text">Что запомнить</label><textarea id="cap-text" class="field" rows="3" placeholder="${esc(hint || 'Мадина любит белые пионы')}" aria-describedby="cap-preview"></textarea>${voice}</div>
    <div id="cap-preview" aria-live="polite" style="min-height:44px;margin-top:8px"></div>
    <button class="btn primary wide" style="margin-top:4px" type="button" data-act="cap-send">Сохранить</button>
    <p class="muted" style="margin:8px 0 0;text-align:center">${m.ai ? 'Можно голосом: нажми микрофон и говори' : 'Голосом — в чате с ботом'}. Без сети тоже можно</p>`, { label: 'Запомнить' });
  const ta = document.getElementById('cap-text');
  if (prefill) ta.value = prefill;
  const showGaps = async () => {
    const id = chosen ?? auto; const box = document.getElementById('cap-gaps'); if (!box) return;
    if (!id) { box.innerHTML = ''; return; }
    gapsFor[id] ||= (await api(`/api/people/${id}`)).gaps;
    box.innerHTML = gapsFor[id].length ? `<span class="muted" style="width:100%">Чего ещё не знаешь</span>${gapsFor[id].slice(0, 3).map(g => `<button class="chip" type="button" data-act="cap-tpl" data-t="${esc(g.template)}">${esc(g.label)}</button>`).join('')}` : '';
  };
  const preview = async () => {
    const text = ta.value.trim(); const box = document.getElementById('cap-preview'); if (!box) return;
    if (!text) { box.innerHTML = ''; auto = null; return; }
    try {
      const d = await api('/api/preview', { method: 'POST', body: { text, person_id: chosen } });
      const names = [...new Set(d.items.map(i => i.person_id))];
      const prevAuto = auto; auto = !chosen && names.length === 1 ? names[0] : null;
      if (auto !== prevAuto) { document.getElementById('cap-people').innerHTML = chipsHtml() + `<a class="chip" href="#/people/new" data-act="close-sheet">${ic('plus', 18)}Новый</a>`; showGaps(); }
      const parts = d.items.map(i => `<span class="pill" style="height:auto;min-height:28px;padding:4px 10px">${esc(i.person)} · ${esc(i.category)}: ${esc(i.value)}</span>`);
      if (d.meeting) parts.push(`<span class="pill" style="height:auto;min-height:28px;padding:4px 10px">Встреча с ${esc(decline(d.meeting.person, 'ins'))}: ${dayHuman(d.meeting.day)}, ${d.meeting.time}</span>`);
      d.tasks.forEach(t => parts.push(`<span class="pill" style="height:auto;min-height:28px;padding:4px 10px">Дело: ${esc(t.title)}</span>`));
      if (d.birthday) parts.push(`<span class="pill" style="height:auto;min-height:28px;padding:4px 10px">ДР ${esc(decline(d.birthday.person, 'gen'))}: ${d.birthday.md.split('-').reverse().join('.')}</span>`);
      if (d.ambiguous.length) parts.push(`<span class="muted">Несколько человек с именем ${esc(d.ambiguous[0].word)} — выбери выше</span>`);
      box.innerHTML = parts.length ? `<div class="chips" style="gap:6px">${parts.join('')}</div>` : `<span class="muted">${(chosen ?? auto) ? 'Продолжи фразу — разложу по карточке' : 'Выбери, о ком это, — и разложу по карточке'}</span>`;
    } catch { box.innerHTML = ''; }
  };
  ta.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(preview, 250); });
  showGaps();
  actions['cap-person'] = el => { const id = Number(el.dataset.id); chosen = chosen === id ? null : id; document.getElementById('cap-people').innerHTML = chipsHtml() + `<a class="chip" href="#/people/new" data-act="close-sheet">${ic('plus', 18)}Новый</a>`; haptic.pick(); showGaps(); preview(); };
  actions['cap-tpl'] = el => { ta.value = el.dataset.t + ta.value; ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); preview(); };
  actions['cap-voice'] = el => recordVoice(el, ta, preview);
  actions['cap-send'] = async () => {
    const text = ta.value.trim(); if (!text) { ta.focus(); haptic.err(); return; }
    const body = { text, person_id: chosen ?? auto, autosave: true, category };
    if (!navigator.onLine) { queue.set([...queue.get(), body]); closeSheet(); toast('Сохранил, разберу, когда появится сеть'); return route(); }
    try {
      const r = await api('/api/records', { method: 'POST', body });
      if (r.saved) { haptic.ok(); closeSheet(); toast(savedText(r.saved), () => api(`/api/records/${r.record.id}/undo`, { method: 'POST' })); return route(); }
      showDraft(r);
    } catch { queue.set([...queue.get(), body]); closeSheet(); toast('Сохранил, разберу позже'); route(); }
  };
  ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); if (prefill) preview();
}

// Голос прямо в Mini App: запись → расшифровка → текст в поле для проверки
let recorder = null;
async function recordVoice(btn, ta, after) {
  if (recorder?.state === 'recording') { recorder.stop(); return; }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const chunks = []; recorder = new MediaRecorder(stream);
    recorder.ondataavailable = e => chunks.push(e.data);
    recorder.onstop = async () => {
      stream.getTracks().forEach(t => t.stop()); btn.setAttribute('aria-pressed', 'false'); btn.innerHTML = ic('mic');
      const blob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' });
      ta.placeholder = 'Расшифровываю…';
      const res = await fetch('/api/voice', { method: 'POST', headers: { 'content-type': blob.type.startsWith('audio/') ? blob.type : 'audio/webm', 'x-telegram-init-data': tg?.initData || '' }, body: blob });
      const data = await res.json();
      if (!res.ok) { toast(data.error); haptic.err(); return; }
      ta.value = (ta.value ? ta.value + ' ' : '') + data.text; after();
    };
    recorder.start(); haptic.tap(); btn.setAttribute('aria-pressed', 'true'); btn.innerHTML = `<span class="rec" aria-hidden="true"></span>`; btn.setAttribute('aria-label', 'Остановить запись');
  } catch { toast('Нет доступа к микрофону. Разреши его в настройках Telegram или скажи боту в чате'); haptic.err(); }
}

function showDraft({ record, draft }) {
  if (record.status === 'needs_answer') {
    const a = draft.ambiguous[0];
    return sheet(`<h2>Несколько человек с именем ${esc(a.word)}</h2><p class="t2">О ком это? Не угадываю, чтобы факт не ушёл не тому</p>
      <div class="box" style="margin:0">${a.options.map(o => row({ title: o.name, sub: o.relation || '', act: 'resolve', attrs: `data-rec="${record.id}" data-id="${o.id}"` })).join('')}</div>
      <a class="btn ghost wide" style="margin-top:12px" href="#/people/new?record=${record.id}" data-act="close-sheet">Это новый человек</a>`, { label: 'О ком запись' });
  }
  if (record.status === 'note') return sheet(`<h2>Сохранил заметкой</h2><p class="t2">Не понял, к кому это относится. Выбери человека и сохрани ещё раз — или поправь в ленте</p><a class="btn dark wide" href="#/feed" data-act="close-sheet">Открыть ленту</a>`, { label: 'Заметка' });
  const items = draft.items.map((it, i) => `<label class="row" style="padding:8px 0"><input type="checkbox" checked data-keep="${i}" class="cb"><span class="grow"><span>${esc(it.value)}</span><span class="muted">${esc(it.person)} · ${esc(CAT[it.category] || '')}${it.unsure ? ' · не уверен, проверь' : ''}${it.replaces ? ` · вместо «${esc(it.replaces.value)}»` : ''}</span></span></label>`).join('');
  const extra = [...draft.tasks.map(t => `Дело: ${t.title}${t.person ? ' · ' + t.person : ''}`), draft.meeting ? `Встреча с ${decline(draft.meeting.person, 'ins')}: ${dayHuman(draft.meeting.day)} в ${draft.meeting.time}. Шпаргалка придёт за час` : null, draft.birthday ? `День рождения ${decline(draft.birthday.person, 'gen')}: ${draft.birthday.md.split('-').reverse().join('.')}` : null].filter(Boolean);
  sheet(`<h2>Проверь, что я понял</h2>${draft.deferred ? '<p class="muted">Сегодня записей очень много: разобрал попроще, утром перепроверю</p>' : ''}
    <div>${items}</div>${extra.map(e => `<div class="row" style="padding:8px 0">${ic('check')}<span class="grow">${esc(e)}</span></div>`).join('')}
    <div style="display:flex;gap:8px;margin-top:12px"><button class="btn ghost" style="flex:1" type="button" data-act="capture">Исправить</button><button class="btn primary" style="flex:1" type="button" data-act="commit" data-id="${record.id}">Сохранить</button></div>`, { label: 'Проверка записи' });
}

// Ответы из анкеты: принять или убрать по одному нажатию
async function openReview() {
  const t = await api('/api/today');
  if (!t.drafts.length) { closeSheet(); return route(); }
  sheet(`<h2>Ответы ждут проверки</h2><p class="t2" style="margin:4px 0 12px">Принятое ляжет в карточку, убранное — в корзину на 30 дней</p>
    <div class="box" style="margin:0">${t.drafts.map(f => row({ lead: av({ name: f.person, color: f.color }, 32), title: f.value, sub: `${f.person} · ${CAT[f.category] || ''}`, trail: `<span style="display:flex;gap:4px"><button class="iconbtn" type="button" data-act="draft-reject" data-id="${f.id}" aria-label="Убрать: ${esc(f.value)}">${ic('close')}</button><button class="iconbtn" type="button" data-act="draft-confirm" data-id="${f.id}" aria-label="Принять: ${esc(f.value)}" style="background:var(--text);color:var(--bg)">${ic('check')}</button></span>` })).join('')}</div>
    <button class="btn primary wide" style="margin-top:12px" type="button" data-act="draft-all">Принять все (${t.drafts.length})</button>`, { label: 'Проверка ответов' });
}

async function screenAsk() {
  return head('Спросить', 'Отвечаю только из того, что ты записал') + `<div style="padding:16px 16px 0">
    <label class="sr" for="ask-q">Вопрос</label><textarea id="ask-q" class="field" placeholder="Что подарить маме на 8 Марта"></textarea>
    <div class="chips" style="margin-top:12px">${['Кто из гостей не ест мясо', 'Что нельзя Мадине', 'Какой размер обуви у мамы'].map(q => `<button class="chip small" type="button" data-act="ask-tpl">${q}</button>`).join('')}</div>
    <button class="btn dark wide" style="margin-top:12px" type="button" data-act="ask">Спросить</button></div><div id="ask-out"></div>` + tabbar('#/ask');
}

async function screenMe() {
  const m = await me();
  const r = (i, t, s, g) => row({ lead: `<span class="t2">${ic(i)}</span>`, title: t, sub: s, go: g });
  return head('Я', `${m.user.first_name || ''}`) + `<a class="tile" href="#/free" style="display:flex;gap:12px;align-items:flex-start;margin-top:16px"><span style="flex:none;width:40px;height:40px;border-radius:20px;background:var(--soft);display:flex;align-items:center;justify-content:center"><span class="seed"></span></span><span style="flex:1"><b style="font-weight:500">Всё бесплатно</b><br><span class="muted">Люди, факты, разбор записей, ответы и шпаргалки — без счётчиков и оплаты</span></span>${ic('chev', 18)}</a>`
    + sec('Моё') + `<div class="box">${r('globe', 'Язык и праздники', m.user.lang === 'uz' ? "O'zbekcha" : 'Русский', '#/lang')}${r('clock', 'Напоминания', `сводка в ${m.user.digest_hour}:00`, '#/remind')}${r('circle', 'Круги и частота', 'как часто напоминать о связи', '#/circles')}${r('film', 'Моё кино', 'Letterboxd или Кинокубрик — для «посмотреть вместе»', '#/my-films')}</div>`
    + sec('Данные') + `<div class="box">${r('download', 'Выгрузить всё', 'JSON, CSV или vCard в чат с ботом', '#/export')}${r('trash', 'Корзина', 'удаляется навсегда через 30 дней', '#/trash')}
      <button class="row" type="button" data-act="delete-account" style="color:var(--ink)">${ic('ban')}<span class="grow">Удалить аккаунт и все данные</span></button></div>` + tabbar('#/me');
}

async function screenFeed() {
  const recs = await api('/api/records');
  const q = queue.get();
  const STATUS = { pending: 'ждёт разбора', deferred: 'разберу утром', needs_answer: 'ждёт ответа', note: 'заметка', parsed: 'ждёт проверки', saved: '' };
  let h = head('Лента записей', `${recs.length + q.length} записей · всё, что ты рассказал`);
  if (q.length) h += sec('Ждут сети') + q.map(x => `<div class="tile">${ic('wifioff', 18)} <span class="muted">ждёт сети</span><p style="margin:8px 0 0">«${esc(x.text)}»</p></div>`).join('');
  h += recs.map(r => `<div class="tile"><div style="display:flex;gap:8px;align-items:center"><span class="t2">${ic(r.kind === 'voice' ? 'mic' : 'feed', 18)}</span><span class="muted" style="flex:1">${r.kind === 'voice' ? `Голосовое${r.duration ? ', 0:' + String(r.duration).padStart(2, '0') : ''}` : 'Текст'} · ${esc(r.created_at.slice(0, 16).replace('T', ' '))}</span>${STATUS[r.status] ? `<span class="pill">${STATUS[r.status]}</span>` : ''}</div>
    ${r.text ? `<p style="margin:8px 0 0">«${esc(r.text)}»</p>` : ''}${r.status === 'needs_answer' || r.status === 'parsed' ? `<button class="btn ghost pill" style="margin-top:12px" type="button" data-act="reopen" data-id="${r.id}">${r.status === 'needs_answer' ? 'Ответить' : 'Проверить и сохранить'}</button>` : ''}</div>`).join('');
  if (!recs.length && !q.length) h += `<div class="neutral">${ic('mic')}<span class="grow"><span>Записей пока нет</span><span class="muted">Нажми на микрофон или напиши боту</span></span></div>`;
  return h + setMain('Запомнить', () => openCapture());
}

async function screenDates() {
  const { dates } = await api('/api/dates');
  const byMonth = {};
  for (const d of dates) (byMonth[d.day.slice(0, 7)] ||= []).push(d);
  let h = head('Даты', 'Ближайшие 4 месяца');
  for (const [ym, list] of Object.entries(byMonth)) {
    const mn = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'][Number(ym.slice(5)) - 1];
    h += sec(mn) + `<div class="box">${list.map(d => row({ lead: `<span style="width:44px;display:flex;flex-direction:column;align-items:center"><span style="font-size:20px;line-height:26px;font-weight:500">${Number(d.day.slice(8))}</span><span class="muted">${wd(d.day)}</span></span>`, title: d.title, sub: d.in_days === 0 ? 'сегодня' : `через ${d.in_days} ${daysWord(d.in_days)}`, go: d.person_id ? `#/person/${d.person_id}` : '', trail: d.person_id ? av({ name: d.person, color: d.color }, 32) : `<span class="t2">${ic('globe')}</span>` })).join('')}</div>`;
  }
  if (!dates.length) h += `<div class="neutral">${ic('cal')}<span class="grow"><span>Дат пока нет</span><span class="muted">Скажи «у мамы день рождения 3 марта» — и я буду помнить</span></span></div>`;
  return h + setMain('Добавить дату', () => openCapture());
}

async function screenCircles() {
  const [m, people] = await Promise.all([me(), api('/api/people')]);
  const opts = [[null, 'только даты'], [7, 'раз в неделю'], [14, 'раз в 2 недели'], [30, 'раз в месяц']];
  return head('Круги и частота', 'Как часто напоминать о связи') + `<div class="neutral" style="margin-top:16px">${ic('clock')}<span class="grow"><span>Напомню, когда пауза станет вдвое длиннее обычной</span></span></div>`
    + m.circles.map(c => `<div class="tile"><div style="display:flex;justify-content:space-between;align-items:center;gap:8px"><b style="font-weight:500">${esc(c.name)}</b>
      <label class="sr" for="cf${c.id}">Частота</label><select id="cf${c.id}" data-act-change="circle-freq" data-id="${c.id}" class="field" style="width:auto;border-radius:22px">${opts.map(([v, l]) => `<option value="${v ?? ''}" ${c.contact_every_days === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
      <div class="chips" style="margin-top:12px">${people.filter(p => p.circle_id === c.id).map(p => `<a class="chip small c-${esc(p.color)}" href="#/person/${p.id}" style="background:var(--c-soft);color:var(--c-ink);border:0;padding:0 10px 0 2px">${av(p, 28)}${esc(p.name)}</a>`).join('') || '<span class="muted">Пока никого</span>'}</div></div>`).join('');
}

async function screenTasks() {
  const tasks = await api('/api/tasks');
  const open = tasks.filter(t => !t.done_at), done = tasks.filter(t => t.done_at);
  const tr = t => row({ lead: checkBtn(t, 'task-toggle'), title: t.title, sub: [t.person, t.due ? 'до ' + dayHuman(t.due) : 'без срока'].filter(Boolean).join(' · '), trail: `<button type="button" class="iconbtn" style="background:transparent" data-act="task-trash" data-id="${t.id}" aria-label="В корзину">${ic('trash', 18)}</button>` });
  return head('Все дела', `${open.length} открытых · ${done.length} готово`) + (open.length ? sec('Открытые') + `<div class="box">${open.map(tr).join('')}</div>` : `<div class="neutral" style="margin-top:16px">${ic('check')}<span class="grow"><span>Открытых дел нет</span></span></div>`)
    + (done.length ? sec('Готово') + `<div class="box">${done.slice(0, 20).map(tr).join('')}</div>` : '') + setMain('Добавить дело', () => openCapture());
}

async function screenTrash() {
  const items = await api('/api/trash');
  const K = { person: 'Карточка', fact: 'Факт', task: 'Дело', record: 'Запись' };
  return head('Корзина', `${items.length} · через 30 дней удаляется навсегда`) + (items.length ? `<div class="box" style="margin-top:16px">${items.map(i => row({ title: i.title, sub: `${K[i.kind]}${i.person ? ' · ' + i.person : ''} · ещё ${i.days_left} ${daysWord(i.days_left)}`, trail: `<button class="chip small" type="button" data-act="restore" data-kind="${i.kind}" data-id="${i.id}">${ic('undo', 14)}Вернуть</button>` })).join('')}</div>`
    : `<div class="neutral" style="margin-top:16px">${ic('trash')}<span class="grow"><span>Корзина пуста</span><span class="muted">Удалённое лежит здесь 30 дней</span></span></div>`);
}

async function screenExport() {
  return head('Выгрузить всё', 'Файл придёт в чат с ботом') + sec('Формат') + `<div class="box">${[['json', 'JSON', 'чтобы перенести в другое приложение'], ['csv', 'CSV', 'таблица для Excel или Google Таблиц'], ['vcard', 'vCard', 'имена и даты для контактов телефона']].map(([v, t, s], i) => `<label class="row"><input type="radio" name="fmt" value="${v}" ${i === 0 ? 'checked' : ''} style="width:22px;height:22px;accent-color:var(--text)"><span class="grow"><span>${t}</span><span class="muted">${s}</span></span></label>`).join('')}</div>
    <div class="box" style="margin-top:24px"><label class="row"><span class="t2">${ic('lock')}</span><span class="grow"><span>Включить личные факты</span><span class="muted">по умолчанию выключено</span></span><input type="checkbox" id="exp-priv" style="width:22px;height:22px;accent-color:var(--text)"></label></div>
    <div class="neutral">${ic('eye')}<span class="grow"><span class="muted" style="color:var(--text2)">«Нельзя» и аллергии войдут в файл. Файл видишь только ты, пока сам его не перешлёшь</span></span></div>` + setMain('Выгрузить', doExport);
}
async function doExport() {
  const fmt = document.querySelector('input[name=fmt]:checked')?.value || 'json';
  const r = await api('/api/export', { method: 'POST', body: { format: fmt, include_private: document.getElementById('exp-priv')?.checked } });
  if (r.sent) { haptic.ok(); toast('Файл отправлен в чат с ботом'); }
  else { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([r.content])); a.download = r.name; a.click(); }
}

async function screenRemind() {
  const m = await me(); const u = m.user;
  const sw = (k, t, s) => row({ title: t, sub: s, trail: `<button class="switch" type="button" role="switch" aria-checked="${Boolean(u[k])}" data-act="user-toggle" data-k="${k}" aria-label="${esc(t)}"></button>` });
  return head('Напоминания') + sec('Когда') + `<div class="box">${row({ title: 'Сводка дня', sub: 'одно сообщение', trail: `<select class="field" style="width:auto" data-act-change="digest-hour" aria-label="Час сводки">${[8, 9, 10, 11, 12, 18, 19, 20].map(h => `<option ${u.digest_hour === h ? 'selected' : ''} value="${h}">${h}:00</option>`).join('')}</select>` })}${row({ title: 'Тихие часы', sub: `${u.quiet_from}:00–${String(u.quiet_to).padStart(2, '0')}:00 ничего не присылаю` })}</div>`
    + sec('О чём') + `<div class="box">${sw('notify_dates', 'Даты и праздники', 'за 3 дня и в сам день')}${sw('notify_pause', 'Давно не на связи', 'по правилу кругов')}${sw('notify_briefs', 'Шпаргалка перед встречей', 'за час, только для встреч, что ты назначил')}${row({ title: 'Вопрос дня', sub: 'только на экране «Сегодня», уведомлением не приходит' })}</div>`
    + sec('Как выглядит') + `<div class="box">${sw('discreet', 'Скромно на экране блокировки', 'без имён и подробностей')}</div><p class="muted" style="margin:12px 20px 0">Не больше одного сообщения в день. Исключение — встречи, которые ты назначил сам. Аллергии и «Нельзя» в уведомления не попадают</p>`;
}

async function screenLang() {
  const [m, d] = await Promise.all([me(), api('/api/dates')]);
  return head('Язык и праздники') + sec('Язык приложения') + `<div class="box">${[['ru', 'Русский', ''], ['uz', "O'zbekcha", 'lotin yozuvida · перевод готовится']].map(([v, t, s]) => `<label class="row"><input type="radio" name="lang" value="${v}" ${m.user.lang === v ? 'checked' : ''} data-act-change="lang" style="width:22px;height:22px;accent-color:var(--text)"><span class="grow"><span>${t}</span>${s ? `<span class="muted">${s}</span>` : ''}</span></label>`).join('')}</div>
    <p class="muted" style="margin:8px 20px 0">Записи понимаю на русском и узбекском, латиницей и кириллицей</p>` + sec('Праздники')
    + `<div class="box">${d.holidays.map(h => row({ title: h.name, sub: h.md ? dayHuman('2000-' + h.md) : 'по лунному календарю, дата подтянется сама', trail: `<button class="switch" type="button" role="switch" aria-checked="${d.enabled.includes(h.id)}" data-act="holiday" data-id="${h.id}" aria-label="${esc(h.name)}"></button>` })).join('')}</div>`;
}

async function screenFree() {
  const r = (i, t, s) => row({ lead: `<span class="t2">${ic(i)}</span>`, title: t, sub: s });
  return head('Близкие бесплатны', 'Без подписки, рекламы и счётчиков') + sec('Что входит') + `<div class="box">${r('users', 'Люди, факты, даты, поиск', 'без ограничений')}${r('mic', 'Разбор голосовых и текста', 'обычно разбираю сразу')}${r('ask', '«Спросить» и идеи подарков', 'ответы только из твоих записей')}${r('history', 'Шпаргалки перед встречами', 'за час до встречи')}${r('download', 'Выгрузка всех данных', 'в любой момент')}</div>`
    + sec('Чего здесь не будет') + `<div class="box">${r('ban', 'Рекламы', 'ни в приложении, ни в уведомлениях')}${r('eye', 'Продажи и показа твоих записей', 'они нужны только тебе')}</div>`
    + `<div class="neutral" style="margin-top:24px">${ic('clock')}<span class="grow"><b style="font-weight:500">Одно правило</b><span>Если за день набралось очень много записей, остальные сохраню и разберу утром. Это защита от ботов — обычно до этого предела далеко</span></span></div>`;
}

async function screenNewPerson(params) {
  const circles = (await me()).circles;
  let rel = 'Друг', circle = 'Друзья';
  setTimeout(() => document.getElementById('np-name')?.focus(), 50);
  actions['np-rel'] = el => { rel = el.dataset.v; el.parentElement.querySelectorAll('.chip').forEach(c => c.setAttribute('aria-pressed', c === el)); haptic.pick(); };
  actions['np-circle'] = el => { circle = el.dataset.v; el.parentElement.querySelectorAll('.chip').forEach(c => c.setAttribute('aria-pressed', c === el)); haptic.pick(); };
  const save = async () => {
    const name = document.getElementById('np-name').value.trim(); if (!name) return document.getElementById('np-name').focus();
    const bd = document.getElementById('np-bd').value;
    const p = await api('/api/people', { method: 'POST', body: { name, relation: rel, circle, birthday: bd ? bd.slice(5) : null, record_id: params.get('record') } });
    haptic.ok(); location.replace(`#/person/${p.id}`);
  };
  return head('Новый человек') + `<div style="padding:16px 20px 0"><label for="np-name" style="font-weight:500">Имя</label><input id="np-name" class="field" style="margin-top:8px" autocomplete="off"></div>
    <div style="padding:20px 20px 0"><p style="margin:0 0 12px;font-weight:500">Кто он(а) тебе</p><div class="chips">${['Партнёр', 'Семья', 'Друг', 'Коллега'].map(v => `<button class="chip" type="button" data-act="np-rel" data-v="${v}" aria-pressed="${v === rel}">${v}</button>`).join('')}</div></div>
    <div style="padding:20px 20px 0"><p style="margin:0 0 12px;font-weight:500">Круг</p><div class="chips">${circles.map(c => `<button class="chip" type="button" data-act="np-circle" data-v="${esc(c.name)}" aria-pressed="${c.name === circle}">${esc(c.name)}</button>`).join('')}</div></div>
    <div style="padding:20px 20px 0"><label for="np-bd" style="font-weight:500">День рождения <span class="muted">· если знаешь</span></label><input id="np-bd" type="date" class="field" style="margin-top:8px"></div>
    <div class="neutral" style="margin-top:20px">${ic('ask')}<span class="grow"><span class="muted" style="color:var(--text2)">Пустых полей не будет: остальное спрошу по ходу</span></span></div>` + setMain('Создать карточку', save);
}

async function screenBrief(id) {
  const b = await api(`/api/meetings/${id}/brief`);
  const m = b.meeting;
  const item = (icon, kind, f) => f ? `<div style="display:flex;gap:14px;padding:16px">${ic(icon, 22)}<div><span class="muted" style="color:inherit">${kind}</span><p style="margin:4px 0 0;font-size:20px;line-height:26px;font-weight:500">${esc(f.value)}</p></div></div>` : '';
  const film = b.film?.shared ? { value: `вы оба любите «${b.film.shared.title}»` } : b.film?.recent ? { value: `недавно смотрел(а) «${b.film.recent.title}»` } : null;
  const body = item('ask', 'Спросить', b.ask[0]) + item('check', 'Учесть', b.mind[0]) + item('ban', 'Обходить', b.avoid[0]) + item('film', 'Поговорить о кино', film);
  return head(`${m.title || 'Встреча'} с ${decline(m.person, 'ins')}`, new Date(m.at).toLocaleString('ru', { weekday: 'long', hour: '2-digit', minute: '2-digit' }))
    + (body ? `<div class="c-${esc(m.color)}" style="margin:16px 16px 0;border-radius:20px;background:var(--c-soft);color:var(--c-ink)">${body}</div>` : `<div class="neutral" style="margin-top:16px">${ic('feed')}<span class="grow"><span>О ${esc(decline(m.person, 'pre'))} записано мало</span><span class="muted">После встречи расскажи, что нового узнал</span></span></div>`)
    + b.tasks.map(t => `<div class="neutral">${ic('check')}<span class="grow">${esc(t.title)}</span></div>`).join('')
    + `<div class="neutral">${ic('mic')}<span class="grow"><span class="muted" style="color:var(--text2)">Через пару часов после встречи спрошу одним сообщением, что нового узнал. Можно не отвечать</span></span></div>` + setMain('Спасибо, готов', () => history.back());
}

// Анкета для близкого (открывается по ссылке startapp=form_<token>)
async function screenForm(token) {
  const f = await api(`/api/forms/${token}`);
  if (f.answered) return head('Анкета уже заполнена') + `<p class="t2" style="margin:12px 20px">Спасибо! Если что-то изменилось, ${esc(f.inviter)} может прислать новую ссылку</p>`;
  const A = {}; let step = 1;
  const q = (key, label, opts, multi = false, hint = '') => `<div style="padding:20px 20px 0"><p style="margin:0 0 12px;font-weight:500">${label}</p><div class="chips">${opts.map(o => `<button class="chip" type="button" data-act="form-pick" data-k="${key}" data-v="${esc(o)}" data-multi="${multi}" aria-pressed="false">${esc(o)}</button>`).join('')}</div>${hint ? `<p class="muted" style="margin:8px 0 0">${hint}</p>` : ''}</div>`;
  actions['form-pick'] = el => {
    const k = el.dataset.k, v = el.dataset.v, multi = el.dataset.multi === 'true';
    if (multi) { const s = new Set((A[k] || '').split(', ').filter(Boolean)); s.has(v) ? s.delete(v) : s.add(v); A[k] = [...s].join(', '); el.setAttribute('aria-pressed', s.has(v)); }
    else { A[k] = v; el.parentElement.querySelectorAll('.chip').forEach(c => c.setAttribute('aria-pressed', c === el)); }
    haptic.pick();
  };
  const steps = {
    1: () => `<h1 style="margin:20px 20px 0">${esc(f.inviter)} хочет помнить, что тебе важно</h1><p class="t2" style="margin:8px 20px 0">Пара минут — и он не перепутает размер и не подарит то, что тебе нельзя</p>`
      + q('never', 'Есть аллергия или что-то нельзя?', ['Орехи', 'Цитрусы', 'Лактоза', 'Цветы', 'Нет'], true) + q('clothes', 'Размер одежды', ['XS', 'S', 'M', 'L', 'XL']) + q('joy', 'Что точно порадует', ['Книги', 'Техника', 'Впечатления', 'Еда', 'Сделанное руками'], true, 'Можно несколько'),
    2: () => `<h2 style="margin:20px 20px 0">Даты и размеры</h2><div style="padding:20px 20px 0"><label for="f-bd" style="font-weight:500">День рождения</label><input id="f-bd" type="date" class="field" style="margin-top:8px"></div>`
      + q('shoes', 'Размер обуви', ['35', '36', '37', '38', '39', '40', '41', '42', '43', '44']) + q('ring', 'Размер кольца', ['15', '16', '16,5', '17', '18', 'Не знаю'], false, '«Не знаю» — тоже ответ'),
    3: () => `<h2 style="margin:20px 20px 0">Почти всё</h2>` + q('no_gift', 'Что лучше не дарить', ['Косметику', 'Сладкое', 'Цветы', 'Одежду'], true)
      + `<div style="padding:20px 20px 0"><label for="f-note" style="font-weight:500">Что ещё стоит знать <span class="muted">· необязательно</span></label><textarea id="f-note" class="field" style="margin-top:8px"></textarea></div>`,
  };
  const next = async () => {
    if (step === 2) { const bd = document.getElementById('f-bd').value; if (bd) A.birthday = bd.slice(5); }
    if (step < 3) { step++; draw(); return; }
    A.note = document.getElementById('f-note').value.trim();
    const r = await api(`/api/forms/${token}`, { method: 'POST', body: { answers: A } });
    haptic.ok(); clearMain();
    $app.innerHTML = `<main><div style="text-align:center;padding:56px 32px 0"><h1>Готово, ${esc(f.inviter)} увидит</h1><p class="t2">Ответов: ${r.count}. Изменится что-то — открой ссылку снова</p></div>
      <div class="tile"><b style="font-weight:500">Хочешь так же помнить о своих?</b><p class="t2" style="margin:4px 0 12px">Близкие — записная книжка о тех, кто тебе дорог. Бесплатно, внутри Telegram</p><a class="btn dark wide" href="#/">Попробовать</a></div></main>`;
  };
  const draw = () => {
    $app.innerHTML = `<main class="has-main"><div role="progressbar" aria-valuenow="${step}" aria-valuemax="3" style="display:flex;gap:6px;padding:16px 20px 0">${[1, 2, 3].map(i => `<span style="flex:1;height:4px;border-radius:2px;background:${i <= step ? 'var(--accent)' : 'var(--raised)'}"></span>`).join('')}</div>${steps[step]()}
      <div class="neutral" style="margin-top:24px">${ic('lock')}<span class="grow"><span class="muted" style="color:var(--text2)">Ответы увидит только ${esc(f.inviter)}. Любой вопрос можно пропустить</span></span></div></main>` + setMain(step < 3 ? 'Дальше' : `Отправить ${decline(f.inviter, 'dat')}`, next);
  };
  draw();
  return null;
}

// ---------- маршруты ----------
const ROOTS = ['', 'people', 'ask', 'me'];
const ROUTES = [
  [/^$/, screenToday], [/^people$/, screenPeople], [/^people\/new$/, screenNewPerson], [/^person\/(\d+)$/, screenPerson], [/^person\/(\d+)\/map$/, screenMap], [/^ask$/, screenAsk], [/^me$/, screenMe],
  [/^feed$/, screenFeed], [/^dates$/, screenDates], [/^circles$/, screenCircles], [/^tasks$/, screenTasks], [/^trash$/, screenTrash], [/^export$/, screenExport],
  [/^remind$/, screenRemind], [/^lang$/, screenLang], [/^free$/, screenFree], [/^brief\/(\d+)$/, screenBrief], [/^film\/([\w-]+)$/, screenFilmInvite], [/^my-films$/, screenMyFilms], [/^form\/([\w-]+)$/, screenForm],
];
async function route() {
  const [path, qs] = location.hash.replace(/^#\/?/, '').split('?');
  const params = new URLSearchParams(qs || '');
  clearMain(); closeSheet();
  if (inTg) ROOTS.includes(path) ? tg.BackButton.hide() : tg.BackButton.show();
  const found = ROUTES.find(([re]) => re.test(path));
  if (!found) { location.hash = '#/'; return; }
  const arg = path.match(found[0])[1];
  $app.innerHTML = `<main><div style="padding:20px"><span class="skel" style="width:40%;height:14px"></span><span class="skel" style="width:60%;height:28px;margin-top:8px"></span></div>${'<div class="tile"><span class="skel" style="width:70%;height:14px"></span><span class="skel" style="width:90%;height:12px;margin-top:8px"></span></div>'.repeat(3)}</main>`;
  try {
    const html = await found[1](arg ?? params, params);
    if (html !== null) $app.innerHTML = /<main/.test(html) ? html : `<main${/class="mainbar"/.test(html) ? ' class="has-main"' : ''}>${html}</main>`;
    // Таб-бар и mainbar держим вне <main>, чтобы они были fixed
    const m = $app.querySelector('main'); const extra = m?.querySelectorAll(':scope > .tabbar, :scope > .mainbar'); extra?.forEach(e => $app.append(e));
  } catch (e) {
    $app.innerHTML = `<main>${head('Не загрузилось')}<div class="neutral" style="margin-top:16px">${ic('wifioff')}<span class="grow"><span>${esc(e.status === 401 ? 'Открой Близкие из Telegram — так я узнаю, что это ты' : e.message)}</span><span class="muted">Записи, сделанные без сети, сохранены на телефоне</span></span></div><button class="btn dark" style="margin:16px" type="button" data-act="retry">Повторить</button></main>`;
  }
  window.scrollTo(0, 0);
}

// ---------- действия ----------
const actions = {
  main: () => onMain(), secondary: () => onSecondary(), retry: () => route(), 'close-sheet': () => closeSheet(),
  capture: el => openCapture(el.dataset.person, el.dataset.hint, el.dataset.prefill, el.dataset.cat),
  review: () => openReview(),
  'film-invite': async el => {
    const r = await api(`/api/people/${el.dataset.id}/film-invite`, { method: 'POST', body: {} });
    if (!r.link) { toast('Ссылка появится, когда бот будет подключён'); return route(); }
    const url = `https://t.me/share/url?url=${encodeURIComponent(r.link)}&text=${encodeURIComponent('Открой мне своё кино в «Близких» — чтобы дарить и звать в кино точнее')}`;
    inTg ? tg.openTelegramLink(url) : window.open(url, '_blank'); route();
  },
  'film-unlink': async el => { await api(`/api/people/${el.dataset.id}/films`, { method: 'DELETE' }); haptic.pick(); toast('Кино отключено'); route(); },
  'my-films-delete': async () => { await api('/api/me/films', { method: 'DELETE' }); toast('Удалено'); route(); },
  'draft-confirm': async el => { await api(`/api/facts/${el.dataset.id}`, { method: 'PATCH', body: { status: 'active' } }); haptic.ok(); $layer.innerHTML ? openReview() : route(); },
  'draft-reject': async el => { await api(`/api/facts/${el.dataset.id}`, { method: 'DELETE' }); haptic.pick(); $layer.innerHTML ? openReview() : route(); },
  'draft-all': async () => { const t = await api('/api/today'); for (const f of t.drafts) await api(`/api/facts/${f.id}`, { method: 'PATCH', body: { status: 'active' } }); haptic.ok(); closeSheet(); toast(`Принял ${t.drafts.length}`); route(); },
  'home-screen': () => { tg.addToHomeScreen(); flag('activated', 1); },
  'dismiss-activated': () => { flag('activated', 1); if (inTg && tg.requestWriteAccess) tg.requestWriteAccess(() => {}); route(); },
  'open-bot': el => { if (inTg) { tg.openTelegramLink(el.href); } else window.open(el.href, '_blank'); },
  fact: el => openFact(el.dataset.id),
  'fact-confirm': async el => { await api(`/api/facts/${el.dataset.id}`, { method: 'PATCH', body: { confirm: true } }); haptic.ok(); route(); },
  'fact-shaping': async el => { const v = el.getAttribute('aria-checked') !== 'true'; await api(`/api/facts/${el.dataset.id}`, { method: 'PATCH', body: { shaping: v ? 1 : 0 } }); el.setAttribute('aria-checked', v); haptic.pick(); },
  'fact-private': async el => { const v = el.getAttribute('aria-checked') !== 'true'; await api(`/api/facts/${el.dataset.id}`, { method: 'PATCH', body: { private: v ? 1 : 0 } }); el.setAttribute('aria-checked', v); haptic.pick(); },
  'fact-edit': async el => {
    const { fact } = await api(`/api/facts/${el.dataset.id}`);
    sheet(`<h2>Изменить факт</h2><label class="sr" for="fe">Факт</label><textarea id="fe" class="field" style="margin-top:12px">${esc(fact.value)}</textarea><button class="btn primary wide" style="margin-top:12px" type="button" data-act="fact-save" data-id="${fact.id}">Сохранить</button>`);
  },
  'fact-save': async el => { await api(`/api/facts/${el.dataset.id}`, { method: 'PATCH', body: { value: document.getElementById('fe').value } }); haptic.ok(); toast('Сохранено, старое — в истории'); route(); },
  'fact-trash': async el => { const id = el.dataset.id; await api(`/api/facts/${id}`, { method: 'DELETE' }); closeSheet(); toast('Факт в корзине', () => api('/api/trash/restore', { method: 'POST', body: { kind: 'fact', id } })); route(); },
  commit: async el => {
    const keep = [...document.querySelectorAll('[data-keep]')].filter(c => c.checked).map(c => Number(c.dataset.keep));
    const id = el.dataset.id;
    const r = await api(`/api/records/${id}/commit`, { method: 'POST', body: { keep } });
    haptic.ok(); closeSheet();
    toast(savedText(r), () => api(`/api/records/${id}/undo`, { method: 'POST' }));
    route();
  },
  resolve: async el => { const r = await api(`/api/records/${el.dataset.rec}/resolve`, { method: 'POST', body: { person_id: Number(el.dataset.id) } }); showDraft(r); },
  reopen: async el => { const recs = await api('/api/records'); const r = recs.find(x => x.id === Number(el.dataset.id)); if (r) showDraft({ record: r, draft: r.draft }); },
  'task-done': async el => { await api(`/api/tasks/${el.dataset.id}`, { method: 'PATCH', body: { done: true } }); haptic.ok(); route(); },
  'task-toggle': async el => { await api(`/api/tasks/${el.dataset.id}`, { method: 'PATCH', body: { done: el.dataset.done !== '1' } }); haptic.pick(); route(); },
  'task-trash': async el => { const id = el.dataset.id; await api(`/api/tasks/${id}`, { method: 'PATCH', body: { trash: true } }); toast('Дело в корзине', () => api('/api/trash/restore', { method: 'POST', body: { kind: 'task', id } })); route(); },
  'ask-later': async el => { await api('/api/tasks', { method: 'POST', body: { title: `Спросить: ${el.dataset.text}`, person_id: Number(el.dataset.person) } }); toast('Добавил в дела'); },
  contacted: async el => { await api(`/api/people/${el.dataset.id}`, { method: 'PATCH', body: { last_contact_at: new Date().toISOString() } }); haptic.ok(); route(); },
  sort: () => { state.sort = state.sort === 'name' ? 'pause' : 'name'; route(); },
  view: el => { state.peopleView = el.dataset.v; try { localStorage.setItem('blizkie.view', state.peopleView); } catch {} route(); },
  'ask-tpl': el => { document.getElementById('ask-q').value = el.textContent; },
  ask: async () => {
    const q = document.getElementById('ask-q').value.trim(); if (!q) return;
    const out = document.getElementById('ask-out'); out.innerHTML = '<div class="tile"><span class="skel" style="width:80%;height:14px"></span><span class="skel" style="width:60%;height:14px;margin-top:8px"></span></div>';
    const r = await api('/api/ask', { method: 'POST', body: { q } });
    out.innerHTML = `<div class="tile" style="white-space:pre-line">${esc(r.answer)}</div>${(r.ideas || []).map(i => `<div class="tile"><b style="font-weight:500">${esc(i.title)}</b><br><span class="muted">${esc(i.why || '')}</span></div>`).join('')}`;
  },
  'person-menu': el => sheet(`<h2>Что сделать</h2><div class="box" style="margin:12px 0 0">${row({ lead: ic('edit'), title: 'Переименовать', act: 'person-rename', attrs: `data-id="${el.dataset.id}"` })}${row({ lead: ic('trash'), title: 'Удалить в корзину', sub: '30 дней можно вернуть', act: 'person-trash', attrs: `data-id="${el.dataset.id}"` })}</div>`),
  'person-rename': el => sheet(`<h2>Новое имя</h2><input id="pr" class="field" style="margin-top:12px"><button class="btn primary wide" style="margin-top:12px" type="button" data-act="person-rename-save" data-id="${el.dataset.id}">Сохранить</button>`),
  'person-rename-save': async el => { const name = document.getElementById('pr').value.trim(); if (!name) return; await api(`/api/people/${el.dataset.id}`, { method: 'PATCH', body: { name } }); route(); },
  'person-trash': async el => { const id = el.dataset.id; await api(`/api/people/${id}`, { method: 'DELETE' }); closeSheet(); location.hash = '#/people'; toast('Карточка в корзине', () => api('/api/trash/restore', { method: 'POST', body: { kind: 'person', id } })); },
  'send-form': async el => {
    const r = await api('/api/forms', { method: 'POST', body: { person_id: Number(el.dataset.id) } });
    if (!r.link) return toast('Ссылка появится, когда бот будет подключён');
    const url = `https://t.me/share/url?url=${encodeURIComponent(r.link)}&text=${encodeURIComponent('Ответь на пару вопросов — хочу помнить, что тебе важно')}`;
    inTg ? tg.openTelegramLink(url) : window.open(url, '_blank');
  },
  unlock: el => {
    const open = () => { state.unlocked[el.dataset.id] = true; haptic.ok(); route(); };
    const bm = inTg ? tg.BiometricManager : null;
    if (!bm) return open();
    bm.init(() => {
      if (!bm.isBiometricAvailable) return open();
      const go = () => bm.authenticate({ reason: 'Открыть личные факты' }, ok => ok ? open() : haptic.err());
      bm.isAccessGranted ? go() : bm.requestAccess({ reason: 'Чтобы личные факты открывались только тобой' }, granted => granted ? go() : open());
    });
  },
  restore: async el => { await api('/api/trash/restore', { method: 'POST', body: { kind: el.dataset.kind, id: Number(el.dataset.id) } }); haptic.ok(); toast('Вернул'); route(); },
  'user-toggle': async el => { const v = el.getAttribute('aria-checked') !== 'true'; await api('/api/me', { method: 'PATCH', body: { [el.dataset.k]: v ? 1 : 0 } }); el.setAttribute('aria-checked', v); state.me = null; haptic.pick(); },
  holiday: async el => { const d = await api('/api/dates'); const s = new Set(d.enabled); s.has(el.dataset.id) ? s.delete(el.dataset.id) : s.add(el.dataset.id); await api('/api/me', { method: 'PATCH', body: { holidays: [...s] } }); el.setAttribute('aria-checked', s.has(el.dataset.id)); haptic.pick(); },
  'delete-account': () => {
    const go = async ok => { if (!ok) return; await api('/api/me', { method: 'DELETE' }); state.me = null; location.hash = '#/'; toast('Аккаунт и все данные удалены'); };
    const msg = 'Удалить аккаунт, всех людей и все записи? Это нельзя отменить';
    inTg ? tg.showPopup({ title: 'Удалить всё?', message: msg, buttons: [{ id: 'del', type: 'destructive', text: 'Удалить всё' }, { type: 'cancel' }] }, id => go(id === 'del')) : go(confirm(msg));
  },
};
const changeActions = {
  'circle-freq': async el => { await api(`/api/circles/${el.dataset.id}`, { method: 'PATCH', body: { contact_every_days: el.value ? Number(el.value) : null } }); state.me = null; haptic.pick(); },
  'digest-hour': async el => { await api('/api/me', { method: 'PATCH', body: { digest_hour: Number(el.value) } }); state.me = null; },
  lang: async el => { await api('/api/me', { method: 'PATCH', body: { lang: el.value } }); state.me = null; toast(el.value === 'uz' ? 'Узбекский перевод интерфейса готовится — записи уже понимаю' : 'Готово'); },
};
document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]'); if (!el) return;
  const fn = actions[el.dataset.act]; if (!fn) return;
  if (el.tagName !== 'A') e.preventDefault();
  Promise.resolve(fn(el)).catch(err => { haptic.err(); toast(err.message || 'Не вышло. Попробуй ещё раз'); });
});
document.addEventListener('change', e => { const el = e.target.closest('[data-act-change]'); if (el) changeActions[el.dataset.actChange]?.(el).catch(err => toast(err.message)); });
let searchTimer;
document.addEventListener('input', e => {
  if (!e.target.matches('[data-search]')) return;
  const q = e.target.value.trim(); clearTimeout(searchTimer);
  const list = document.getElementById('people-list'), out = document.getElementById('search-out');
  if (q.length < 2) { list.hidden = false; out.innerHTML = ''; return; }
  searchTimer = setTimeout(async () => {
    const r = await api('/api/search?q=' + encodeURIComponent(q));
    list.hidden = true;
    out.innerHTML = r.length ? `<div class="box" style="margin-top:12px">${r.map(p => row({ lead: av(p), title: p.name, sub: p.hits.length ? p.hits.map(h => h.value).join(' · ') : (p.relation || p.circle || ''), go: `#/person/${p.id}` })).join('')}</div>`
      : `<div class="neutral">${ic('search')}<span class="grow"><span>Ничего не нашёл по «${esc(q)}»</span><span class="muted">Ищу по именам и всем фактам: «орехи», «38», «пионы»</span></span></div>`;
  }, 200);
});
document.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('g[data-act]')) { e.preventDefault(); e.target.dispatchEvent(new MouseEvent('click', { bubbles: true })); } });
addEventListener('hashchange', route);

// старт: глубокая ссылка startapp=form_<token>
const start = tg?.initDataUnsafe?.start_param;
if (start?.startsWith('form_') && !location.hash) location.hash = `#/form/${start.slice(5)}`;
if (start?.startsWith('film_') && !location.hash) location.hash = `#/film/${start.slice(5)}`;
flushQueue().finally(route);
