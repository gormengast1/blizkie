// Доменная логика: люди, факты, записи, дела, встречи, корзина.
// Каждый объект умеет пять действий (У3): создать, показать, изменить, удалить в корзину, вернуть.
import { one, all, run, tx } from './db.js';
import { config } from './config.js';
import { localParts, addDays, daysBetween, nextOccurrence } from './time.js';
import { decline } from '../web/ru.js';

export const COLORS = ['tur', 'saf', 'laz', 'pis', 'plum', 'apr'];
export const CATEGORIES = {
  likes: 'Любит', never: 'Нельзя', size: 'Размер', food: 'Еда', gift_idea: 'Идея подарка',
  date: 'Дата', work: 'Работа', influence: 'Карта влияний', other: 'Разное',
};
const DEFAULT_CIRCLES = [
  ['Самые близкие', 1, null], ['Семья', 2, 7], ['Друзья', 3, 14], ['Дальние', 4, null],
];

// ---------- пользователи ----------
export function ensureUser(db, tg) {
  let u = one(db, 'SELECT * FROM users WHERE id = ?', tg.id);
  if (!u) {
    tx(db, () => {
      run(db, 'INSERT INTO users (id, first_name, username, lang) VALUES (?, ?, ?, ?)', tg.id, tg.first_name || '', tg.username || '', tg.language_code === 'uz' ? 'uz' : 'ru');
      for (const [name, sort, every] of DEFAULT_CIRCLES) run(db, 'INSERT INTO circles (user_id, name, sort, contact_every_days) VALUES (?, ?, ?, ?)', tg.id, name, sort, every);
    });
    u = one(db, 'SELECT * FROM users WHERE id = ?', tg.id);
  }
  return u;
}
export const getUser = (db, id) => one(db, 'SELECT * FROM users WHERE id = ?', id);
export function updateUser(db, id, patch) {
  const allowed = ['lang', 'tz', 'digest_hour', 'quiet_from', 'quiet_to', 'discreet', 'notify_dates', 'notify_pause', 'notify_briefs', 'holidays', 'onboarded'];
  for (const [k, v] of Object.entries(patch)) if (allowed.includes(k)) run(db, `UPDATE users SET ${k} = ? WHERE id = ?`, typeof v === 'object' ? JSON.stringify(v) : v, id);
  return getUser(db, id);
}
export const circles = (db, uid) => all(db, 'SELECT * FROM circles WHERE user_id = ? ORDER BY sort', uid);
export function updateCircle(db, uid, id, every) {
  run(db, 'UPDATE circles SET contact_every_days = ? WHERE id = ? AND user_id = ?', every, id, uid);
}

// ---------- люди ----------
export function listPeople(db, uid) {
  return all(db, `SELECT p.*, c.name AS circle, COALESCE(p.contact_every_days, c.contact_every_days) AS every,
      (SELECT COUNT(*) FROM facts f WHERE f.person_id = p.id AND f.deleted_at IS NULL AND f.status IN ('active','check')) AS facts
    FROM people p LEFT JOIN circles c ON c.id = p.circle_id
    WHERE p.user_id = ? AND p.deleted_at IS NULL AND p.merged_into IS NULL ORDER BY p.name`, uid);
}
export function getPerson(db, uid, id) {
  return one(db, `SELECT p.*, c.name AS circle, COALESCE(p.contact_every_days, c.contact_every_days) AS every
    FROM people p LEFT JOIN circles c ON c.id = p.circle_id WHERE p.id = ? AND p.user_id = ? AND p.deleted_at IS NULL`, id, uid);
}
function nextColor(db, uid) {
  const used = all(db, 'SELECT color, COUNT(*) n FROM people WHERE user_id = ? AND deleted_at IS NULL GROUP BY color', uid);
  const count = Object.fromEntries(used.map(r => [r.color, r.n]));
  return COLORS.slice().sort((a, b) => (count[a] || 0) - (count[b] || 0))[0];
}
export function createPerson(db, uid, { name, relation = null, circle = 'Друзья', birthday = null, color = null }) {
  if (!name?.trim()) throw httpError(400, 'Нужно имя');
  const c = one(db, 'SELECT id FROM circles WHERE user_id = ? AND name = ?', uid, circle) || one(db, 'SELECT id FROM circles WHERE user_id = ? ORDER BY sort LIMIT 1 OFFSET 2', uid);
  const r = run(db, 'INSERT INTO people (user_id, name, relation, circle_id, birthday, color) VALUES (?, ?, ?, ?, ?, ?)',
    uid, name.trim(), relation, c?.id ?? null, birthday, color && COLORS.includes(color) ? color : nextColor(db, uid));
  return getPerson(db, uid, Number(r.lastInsertRowid));
}
export function updatePerson(db, uid, id, patch) {
  const p = getPerson(db, uid, id); if (!p) throw httpError(404, 'Нет такого человека');
  for (const k of ['name', 'relation', 'birthday', 'color', 'contact_every_days', 'last_contact_at']) if (k in patch) run(db, `UPDATE people SET ${k} = ?, updated_at = datetime('now') WHERE id = ?`, patch[k], id);
  if (patch.circle) { const c = one(db, 'SELECT id FROM circles WHERE user_id = ? AND name = ?', uid, patch.circle); if (c) run(db, 'UPDATE people SET circle_id = ? WHERE id = ?', c.id, id); }
  return getPerson(db, uid, id);
}
export function trashPerson(db, uid, id) {
  run(db, "UPDATE people SET deleted_at = datetime('now') WHERE id = ? AND user_id = ?", id, uid);
}
// Найти людей по имени из текста: точное совпадение имени или первого слова
export function matchPeople(db, uid, name) {
  const n = name.toLowerCase().replace(/[ауыяеоюи]$/u, '');
  return listPeople(db, uid).filter(p => {
    const pn = p.name.toLowerCase();
    return pn === name.toLowerCase() || pn.split(' ')[0].replace(/[ауыяеоюи]$/u, '') === n || (p.relation || '').toLowerCase() === name.toLowerCase();
  });
}

// ---------- факты ----------
const HEALTH_RE = /аллерг|нельзя|не ест|не пьёт|не пьет|непереносим|allergi|mumkin emas/i;
export function listFacts(db, uid, personId, { includePrivate = false } = {}) {
  return all(db, `SELECT * FROM facts WHERE user_id = ? AND person_id = ? AND deleted_at IS NULL AND status IN ('active','check','draft')
    ${includePrivate ? '' : 'AND private = 0'} ORDER BY category = 'never' DESC, updated_at DESC`, uid, personId);
}
export function getFact(db, uid, id) { return one(db, 'SELECT * FROM facts WHERE id = ? AND user_id = ?', id, uid); }
export function factHistory(db, id) { return all(db, 'SELECT * FROM fact_history WHERE fact_id = ? ORDER BY at DESC, id DESC', id); }

export function addFact(db, uid, personId, { category = 'other', value, source = 'said', status = 'active', recordId = null, priv = false, shaping = false }) {
  if (!getPerson(db, uid, personId)) throw httpError(404, 'Нет такого человека');
  if (!value?.trim()) throw httpError(400, 'Пустой факт');
  if (!CATEGORIES[category]) category = 'other';
  const health = category === 'never' || HEALTH_RE.test(value) ? 1 : 0;
  const checkDays = category === 'size' ? config.rules.staleFactDays.size : (category === 'never' ? null : config.rules.staleFactDays.default);
  const checkAfter = checkDays ? new Date(Date.now() + checkDays * 86400000).toISOString().slice(0, 10) : null;
  // Противоречие: тот же размер/категория-размер с другим значением → старое в историю
  return tx(db, () => {
    const r = run(db, `INSERT INTO facts (user_id, person_id, category, value, source, status, private, health, shaping, record_id, check_after)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, uid, personId, category, value.trim(), source, status, priv ? 1 : 0, health, shaping ? 1 : 0, recordId, checkAfter);
    const id = Number(r.lastInsertRowid);
    run(db, 'INSERT INTO fact_history (fact_id, value, note) VALUES (?, ?, ?)', id, value.trim(), 'записано');
    run(db, "UPDATE people SET updated_at = datetime('now') WHERE id = ?", personId);
    return getFact(db, uid, id);
  });
}
export function findConflict(db, uid, personId, category, value) {
  if (category !== 'size') return null;
  const key = sizeKey(value);
  if (!key) return null;
  return listFacts(db, uid, personId, { includePrivate: true }).find(f => f.category === 'size' && sizeKey(f.value) === key && f.value !== value) || null;
}
function sizeKey(v) { const m = v.toLowerCase().match(/кольц|обув|одежд|джинс|рубаш|платья|uzuk|poyabzal/); return m ? m[0].slice(0, 4) : null; }

export function updateFact(db, uid, id, patch) {
  const f = getFact(db, uid, id); if (!f || f.deleted_at) throw httpError(404, 'Нет такого факта');
  tx(db, () => {
    if (patch.value && patch.value !== f.value) {
      run(db, "UPDATE facts SET value = ?, updated_at = datetime('now'), status = 'active' WHERE id = ?", patch.value.trim(), id);
      run(db, 'INSERT INTO fact_history (fact_id, value, note) VALUES (?, ?, ?)', id, patch.value.trim(), 'уточнено');
    }
    for (const k of ['category', 'private', 'shaping', 'status']) if (k in patch) run(db, `UPDATE facts SET ${k} = ? WHERE id = ?`, patch[k], id);
    if (patch.confirm) run(db, "UPDATE facts SET status = 'active', check_after = ?, updated_at = datetime('now') WHERE id = ?", new Date(Date.now() + config.rules.staleFactDays.default * 86400000).toISOString().slice(0, 10), id);
  });
  return getFact(db, uid, id);
}
// Заменить старый факт новым: старый уходит в историю (stale)
export function replaceFact(db, uid, oldId, newFact) {
  return tx(db, () => {
    const old = getFact(db, uid, oldId);
    const nf = addFactNoTx(db, uid, old.person_id, newFact);
    run(db, "UPDATE facts SET status = 'stale', replaced_by = ? WHERE id = ?", nf, oldId);
    return getFact(db, uid, nf);
  });
}
function addFactNoTx(db, uid, personId, { category, value, source = 'said', recordId = null }) {
  const health = category === 'never' || HEALTH_RE.test(value) ? 1 : 0;
  const r = run(db, 'INSERT INTO facts (user_id, person_id, category, value, source, health, record_id) VALUES (?, ?, ?, ?, ?, ?, ?)', uid, personId, category, value, source, health, recordId);
  run(db, 'INSERT INTO fact_history (fact_id, value, note) VALUES (?, ?, ?)', Number(r.lastInsertRowid), value, 'записано');
  return Number(r.lastInsertRowid);
}
export function trashFact(db, uid, id) { run(db, "UPDATE facts SET deleted_at = datetime('now') WHERE id = ? AND user_id = ?", id, uid); }

// «Нужна проверка»: срок свежести истёк (кроме «Нельзя» — оно не устаревает само)
export function markStale(db, today) {
  return run(db, "UPDATE facts SET status = 'check' WHERE status = 'active' AND category != 'never' AND check_after IS NOT NULL AND check_after <= ? AND deleted_at IS NULL", today).changes;
}

// ---------- корзина ----------
export function trash(db, uid) {
  const left = at => Math.max(0, config.rules.trashDays - Math.floor((Date.now() - Date.parse(at + 'Z')) / 86400000));
  const items = [
    ...all(db, 'SELECT id, name AS title, deleted_at FROM people WHERE user_id = ? AND deleted_at IS NOT NULL', uid).map(r => ({ ...r, kind: 'person' })),
    ...all(db, `SELECT f.id, f.value AS title, f.deleted_at, p.name AS person FROM facts f JOIN people p ON p.id = f.person_id WHERE f.user_id = ? AND f.deleted_at IS NOT NULL`, uid).map(r => ({ ...r, kind: 'fact' })),
    ...all(db, 'SELECT id, title, deleted_at FROM tasks WHERE user_id = ? AND deleted_at IS NOT NULL', uid).map(r => ({ ...r, kind: 'task' })),
    ...all(db, "SELECT id, COALESCE(text, 'Голосовое') AS title, deleted_at FROM records WHERE user_id = ? AND deleted_at IS NOT NULL", uid).map(r => ({ ...r, kind: 'record' })),
  ];
  return items.map(i => ({ ...i, days_left: left(i.deleted_at) })).sort((a, b) => a.days_left - b.days_left);
}
const TABLE = { person: 'people', fact: 'facts', task: 'tasks', record: 'records', meeting: 'meetings' };
export function restore(db, uid, kind, id) {
  if (!TABLE[kind]) throw httpError(400, 'Неизвестный тип');
  run(db, `UPDATE ${TABLE[kind]} SET deleted_at = NULL WHERE id = ? AND user_id = ?`, id, uid);
}
export function purge(db, uid, kind, id) {
  if (!TABLE[kind]) throw httpError(400, 'Неизвестный тип');
  run(db, `DELETE FROM ${TABLE[kind]} WHERE id = ? AND user_id = ? AND deleted_at IS NOT NULL`, id, uid);
}
export function purgeExpired(db) {
  const cutoff = `-${config.rules.trashDays} days`;
  let n = 0;
  for (const t of Object.values(TABLE)) n += run(db, `DELETE FROM ${t} WHERE deleted_at IS NOT NULL AND deleted_at < datetime('now', ?)`, cutoff).changes;
  return n;
}

// ---------- записи, дела, встречи ----------
export function addRecord(db, uid, { kind = 'text', text = null, voice_file_id = null, duration = null, status = 'pending' }) {
  const r = run(db, 'INSERT INTO records (user_id, kind, text, voice_file_id, duration, status) VALUES (?, ?, ?, ?, ?, ?)', uid, kind, text, voice_file_id, duration, status);
  return one(db, 'SELECT * FROM records WHERE id = ?', Number(r.lastInsertRowid));
}
export function updateRecord(db, id, patch) {
  for (const k of ['text', 'status', 'draft', 'question']) if (k in patch) run(db, `UPDATE records SET ${k} = ? WHERE id = ?`, typeof patch[k] === 'object' && patch[k] !== null ? JSON.stringify(patch[k]) : patch[k], id);
  return one(db, 'SELECT * FROM records WHERE id = ?', id);
}
export const listRecords = (db, uid, limit = 100) => all(db, 'SELECT * FROM records WHERE user_id = ? AND deleted_at IS NULL ORDER BY id DESC LIMIT ?', uid, limit);

export function addTask(db, uid, { title, person_id = null, due = null, record_id = null }) {
  if (!title?.trim()) throw httpError(400, 'Пустое дело');
  const r = run(db, 'INSERT INTO tasks (user_id, person_id, title, due, record_id) VALUES (?, ?, ?, ?, ?)', uid, person_id, title.trim(), due, record_id);
  return one(db, 'SELECT * FROM tasks WHERE id = ?', Number(r.lastInsertRowid));
}
export function listTasks(db, uid) {
  return all(db, `SELECT t.*, p.name AS person, p.color FROM tasks t LEFT JOIN people p ON p.id = t.person_id
    WHERE t.user_id = ? AND t.deleted_at IS NULL ORDER BY t.done_at IS NOT NULL, t.due IS NULL, t.due, t.id`, uid);
}
export function updateTask(db, uid, id, patch) {
  if ('done' in patch) run(db, "UPDATE tasks SET done_at = CASE WHEN ? THEN datetime('now') ELSE NULL END WHERE id = ? AND user_id = ?", patch.done ? 1 : 0, id, uid);
  for (const k of ['title', 'due', 'person_id']) if (k in patch) run(db, `UPDATE tasks SET ${k} = ? WHERE id = ? AND user_id = ?`, patch[k], id, uid);
  if (patch.trash) run(db, "UPDATE tasks SET deleted_at = datetime('now') WHERE id = ? AND user_id = ?", id, uid);
  return one(db, 'SELECT * FROM tasks WHERE id = ?', id);
}

export function addMeeting(db, uid, { person_id, at, title = null, place = null }) {
  if (!getPerson(db, uid, person_id)) throw httpError(404, 'Нет такого человека');
  const r = run(db, 'INSERT INTO meetings (user_id, person_id, at, title, place) VALUES (?, ?, ?, ?, ?)', uid, person_id, at, title, place);
  return one(db, 'SELECT * FROM meetings WHERE id = ?', Number(r.lastInsertRowid));
}
export const listMeetings = (db, uid, fromIso) => all(db, `SELECT m.*, p.name AS person, p.color FROM meetings m JOIN people p ON p.id = m.person_id
  WHERE m.user_id = ? AND m.deleted_at IS NULL AND m.at >= ? ORDER BY m.at`, uid, fromIso);

// ---------- шпаргалка ----------
// Три вещи: что спросить (свежие события), что учесть (нельзя/привычки), чего избегать (темы)
export function brief(db, uid, personId) {
  const facts = listFacts(db, uid, personId);
  const ask = facts.filter(f => ['work', 'other', 'date'].includes(f.category)).slice(0, 1);
  const mind = facts.filter(f => ['never', 'food', 'likes'].includes(f.category)).slice(0, 1);
  const avoid = facts.filter(f => /не трогать|избегать|обходить|болезнен|не спрашивать/i.test(f.value)).slice(0, 1);
  return { ask, mind, avoid, tasks: listTasks(db, uid).filter(t => t.person_id === personId && !t.done_at) };
}

// ---------- экран «Сегодня» ----------
export function today(db, uid, now = new Date()) {
  const u = getUser(db, uid);
  const { day } = localParts(now, u.tz);
  const people = listPeople(db, uid);
  const dates = upcomingDates(db, uid, day, 30);
  const pause = people.filter(p => p.every && p.last_contact_at).map(p => ({ ...p, days: daysBetween(p.last_contact_at.slice(0, 10), day) }))
    .filter(p => p.days >= p.every * config.rules.pauseFactor).sort((a, b) => b.days / b.every - a.days / a.every);
  const meetings = listMeetings(db, uid, now.toISOString()).filter(m => localParts(new Date(m.at), u.tz).day === day);
  const pending = one(db, "SELECT COUNT(*) n FROM records WHERE user_id = ? AND status IN ('pending','deferred') AND deleted_at IS NULL", uid).n;
  const tasks = listTasks(db, uid).filter(t => !t.done_at);
  const checks = all(db, "SELECT f.*, p.name AS person FROM facts f JOIN people p ON p.id = f.person_id WHERE f.user_id = ? AND f.status = 'check' AND f.deleted_at IS NULL LIMIT 3", uid);
  const drafts = all(db, "SELECT f.*, p.name AS person, p.color FROM facts f JOIN people p ON p.id = f.person_id WHERE f.user_id = ? AND f.status = 'draft' AND f.deleted_at IS NULL AND p.deleted_at IS NULL ORDER BY f.id", uid);
  const factsTotal = one(db, "SELECT COUNT(*) n FROM facts WHERE user_id = ? AND status IN ('active','check') AND deleted_at IS NULL", uid).n;
  return { day, facts_total: factsTotal, drafts, people_list: people.slice(0, 3).map(p => ({ id: p.id, name: p.name, color: p.color })), people: people.length, question: questionOfDay(db, uid, day, people), meetings, dates, pause: pause.slice(0, 2), pending, tasks: tasks.slice(0, 5), tasks_open: tasks.length, checks };
}

export function upcomingDates(db, uid, day, horizon = 120) {
  const out = [];
  for (const p of listPeople(db, uid)) {
    if (!p.birthday) continue;
    const d = nextOccurrence(p.birthday, day);
    const n = daysBetween(day, d);
    if (n <= horizon) out.push({ kind: 'birthday', day: d, in_days: n, person_id: p.id, person: p.name, color: p.color, title: `День рождения ${decline(p.name, 'gen')}` });
  }
  const u = getUser(db, uid);
  const on = JSON.parse(u.holidays || '[]');
  for (const h of HOLIDAYS) {
    if (!on.includes(h.id) || !h.md) continue;
    const d = nextOccurrence(h.md, day); const n = daysBetween(day, d);
    if (n <= horizon) out.push({ kind: 'holiday', day: d, in_days: n, title: h.name, holiday: h.id });
  }
  return out.sort((a, b) => a.in_days - b.in_days);
}
// Лунные праздники (хайиты) без фиксированной даты: дата подтягивается из таблицы на сервере
export const HOLIDAYS = [
  { id: 'newyear', name: 'Новый год', md: '01-01' }, { id: 'defenders', name: 'День защитников Родины', md: '01-14' },
  { id: 'march8', name: '8 Марта', md: '03-08' }, { id: 'navruz', name: 'Навруз', md: '03-21' },
  { id: 'teacher', name: 'День учителя', md: '10-01' }, { id: 'ramazon', name: 'Рамазан хайит', md: null }, { id: 'qurbon', name: 'Курбан хайит', md: null },
];

// Вопрос дня: только в приложении, никогда уведомлением (У11); без здоровья
// Вопрос и раздел, куда ляжет ответ: ответ не нужно проверять отдельным шагом
const QUESTIONS = [
  ['Что {dat} точно нельзя: еда, цветы, темы?', 'never'], ['Какой у {gen} размер обуви?', 'size'], ['Какое блюдо {nom} любит больше всего?', 'food'],
  ['О чём {nom} мечтает в этом году?', 'gift_idea'], ['Какая песня у {gen} любимая?', 'likes'], ['Как {nom} любит отдыхать?', 'likes'],
  ['Какой подарок {nom} вспоминает до сих пор?', 'likes'], ['Чего {nom} не любит?', 'never'], ['Где {dat} хочется побывать?', 'gift_idea'],
];
export function questionOfDay(db, uid, day, people) {
  if (!people.length) return null;
  const close = people.filter(p => ['Самые близкие', 'Семья'].includes(p.circle));
  const pool = close.length ? close : people;
  const seed = [...day].reduce((s, c) => s + c.charCodeAt(0), 0);
  const p = pool[seed % pool.length];
  const [q, category] = QUESTIONS[seed % QUESTIONS.length];
  return { person_id: p.id, person: p.name, color: p.color, category, text: q.replace(/\{(nom|gen|dat)\}/g, (_, k) => decline(p.name, k)) };
}

// ---------- поиск по именам и фактам (как в Clay: «орехи» находит Дилнозу) ----------
export function search(db, uid, q) {
  const s = q.trim().toLowerCase(); if (s.length < 2) return [];
  const out = [];
  for (const p of listPeople(db, uid)) {
    const nameHit = p.name.toLowerCase().includes(s) || (p.relation || '').toLowerCase().includes(s);
    const facts = listFacts(db, uid, p.id).filter(f => f.value.toLowerCase().includes(s) || (CATEGORIES[f.category] || '').toLowerCase().includes(s));
    if (nameHit || facts.length) out.push({ ...p, hits: facts.slice(0, 3).map(f => ({ id: f.id, value: f.value, category: f.category })) });
  }
  return out;
}

// ---------- чего не знаешь (подсказки, как в Apple Journal) ----------
const GAP_PROMPTS = [['never', 'Что нельзя: еда, цветы, темы', 'Нельзя '], ['likes', 'Что любит', 'Любит '], ['size', 'Размер обуви или одежды', 'Размер обуви '], ['gift_idea', 'О чём мечтает', 'Мечтает о '], ['date', 'День рождения', 'День рождения ']];
export function gaps(db, uid, personId) {
  const p = getPerson(db, uid, personId); if (!p) return [];
  const have = new Set(listFacts(db, uid, personId, { includePrivate: true }).map(f => f.category));
  if (p.birthday) have.add('date');
  return GAP_PROMPTS.filter(([c]) => !have.has(c)).map(([category, label, template]) => ({ category, label, template }));
}

// ---------- экспорт ----------
export function exportAll(db, uid, { includePrivate = false } = {}) {
  const people = listPeople(db, uid).map(p => ({ ...p, facts: listFacts(db, uid, p.id, { includePrivate }) }));
  return { exported_at: new Date().toISOString(), people, tasks: listTasks(db, uid), records: listRecords(db, uid, 10000) };
}
export function toCsv(data) {
  const esc = v => `"${String(v ?? '').replaceAll('"', '""')}"`;
  const rows = [['person', 'category', 'value', 'source', 'updated_at']];
  for (const p of data.people) for (const f of p.facts) rows.push([p.name, CATEGORIES[f.category] || f.category, f.value, f.source, f.updated_at]);
  return rows.map(r => r.map(esc).join(',')).join('\n');
}
export function toVcard(data) {
  return data.people.map(p => ['BEGIN:VCARD', 'VERSION:3.0', `FN:${p.name}`, p.birthday ? `BDAY:${p.birthday.length === 5 ? '--' + p.birthday.replace('-', '') : p.birthday}` : null, p.relation ? `NOTE:${p.relation}` : null, 'END:VCARD'].filter(Boolean).join('\r\n')).join('\r\n');
}

// ---------- предел ИИ ----------
export function aiAllowed(db, uid, tz, now = new Date()) {
  const { day } = localParts(now, tz);
  const r = one(db, 'SELECT count FROM ai_usage WHERE user_id = ? AND day = ?', uid, day);
  return (r?.count || 0) < config.ai.dailyLimit;
}
export function aiCount(db, uid, tz, now = new Date()) {
  const { day } = localParts(now, tz);
  run(db, 'INSERT INTO ai_usage (user_id, day, count) VALUES (?, ?, 1) ON CONFLICT(user_id, day) DO UPDATE SET count = count + 1', uid, day);
}

export function httpError(status, message) { const e = new Error(message); e.status = status; return e; }
export { addDays };
