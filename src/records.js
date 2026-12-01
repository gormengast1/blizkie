// Сценарий записи: текст/голос → разбор → черновик → подтверждение → факты.
// Ни одна ветка не теряет сказанное (схема «Запись всегда заканчивается сохранением или понятным выходом»).
import * as S from './store.js';
import { parseRules } from './parser/rules.js';
import { parseAI, aiEnabled } from './parser/ai.js';
import { localParts, fromLocal } from './time.js';
import { decline } from '../web/ru.js';

export async function processRecord(db, uid, record, { personId = null, now = new Date(), useAI = aiEnabled() } = {}) {
  const u = S.getUser(db, uid);
  const people = S.listPeople(db, uid);
  const today = localParts(now, u.tz).day;
  let draft;
  let deferred = false;
  if (useAI && S.aiAllowed(db, uid, u.tz, now)) {
    try { draft = await parseAI(record.text, people, { today, defaultPersonId: personId }); S.aiCount(db, uid, u.tz, now); }
    catch { draft = parseRules(record.text, people, { defaultPersonId: personId, today }); }
  } else {
    if (useAI) deferred = true; // предел дня: правила сейчас, ИИ-разбор утром
    draft = parseRules(record.text, people, { defaultPersonId: personId, today });
  }
  draft.deferred = deferred;
  // конфликты размеров: предложить замену
  for (const it of draft.items) {
    const c = S.findConflict(db, uid, it.person_id, it.category, it.value);
    if (c) it.replaces = { id: c.id, value: c.value };
  }
  const empty = !draft.items.length && !draft.tasks.length && !draft.meeting && !draft.birthday;
  const status = draft.ambiguous.length ? 'needs_answer' : (empty ? 'note' : 'parsed');
  const question = draft.ambiguous.length ? `Кто из них: ${draft.ambiguous[0].options.map(o => o.name).join(' или ')}?` : null;
  return { record: S.updateRecord(db, record.id, { status, draft, question }), draft };
}

// Ответ на «две Дилнозы»: перепривязать и разобрать заново с выбранным человеком
export async function resolveAmbiguity(db, uid, recordId, personId, opts = {}) {
  const rec = db.prepare('SELECT * FROM records WHERE id = ? AND user_id = ?').get(recordId, uid);
  if (!rec) throw S.httpError(404, 'Нет записи');
  return processRecord(db, uid, rec, { ...opts, personId });
}

// Сохранить черновик. keep — индексы пунктов items, которые человек оставил (по умолчанию все)
export function commitDraft(db, uid, recordId, { keep = null, keepTasks = null, meeting = true } = {}) {
  const rec = db.prepare('SELECT * FROM records WHERE id = ? AND user_id = ?').get(recordId, uid);
  if (!rec) throw S.httpError(404, 'Нет записи');
  const draft = JSON.parse(rec.draft || '{}');
  const u = S.getUser(db, uid);
  const saved = { facts: [], tasks: [], meeting: null, birthday: null };
  (draft.items || []).forEach((it, i) => {
    if (keep && !keep.includes(i)) return;
    const f = it.replaces ? S.replaceFact(db, uid, it.replaces.id, { category: it.category, value: it.value, recordId })
      : S.addFact(db, uid, it.person_id, { category: it.category, value: it.value, recordId, shaping: it.category === 'influence' });
    saved.facts.push(f);
  });
  (draft.tasks || []).forEach((t, i) => { if (!keepTasks || keepTasks.includes(i)) saved.tasks.push(S.addTask(db, uid, { ...t, record_id: recordId })); });
  if (draft.meeting && meeting) {
    const at = fromLocal(draft.meeting.day, draft.meeting.time, u.tz).toISOString();
    saved.meeting = S.addMeeting(db, uid, { person_id: draft.meeting.person_id, at, title: draft.meeting.title });
  }
  if (draft.birthday) { S.updatePerson(db, uid, draft.birthday.person_id, { birthday: draft.birthday.md }); saved.birthday = draft.birthday; }
  const touched = new Set([...saved.facts.map(f => f.person_id), ...saved.tasks.map(t => t.person_id).filter(Boolean)]);
  for (const pid of touched) S.updatePerson(db, uid, pid, { last_contact_at: new Date().toISOString() });
  S.updateRecord(db, recordId, { status: 'saved' });
  return saved;
}

// «Вернуть» за 5 секунд: удалить всё, что создала запись
export function undoRecord(db, uid, recordId) {
  db.prepare("UPDATE facts SET deleted_at = datetime('now') WHERE record_id = ? AND user_id = ?").run(recordId, uid);
  db.prepare("UPDATE tasks SET deleted_at = datetime('now') WHERE record_id = ? AND user_id = ?").run(recordId, uid);
  S.updateRecord(db, recordId, { status: 'parsed' });
}

// Текст черновика для бота
export function draftText(draft) {
  const lines = [];
  const byPerson = {};
  for (const it of draft.items) (byPerson[it.person] ||= []).push(it);
  for (const [p, items] of Object.entries(byPerson)) {
    lines.push(`Про ${decline(p, 'acc')}:`);
    items.forEach(it => lines.push(`${it.unsure ? '◌' : '✓'} ${it.value} · ${S.CATEGORIES[it.category]}${it.replaces ? ` (вместо «${it.replaces.value}»)` : ''}`));
  }
  for (const t of draft.tasks) lines.push(`☐ Дело: ${t.title}${t.person ? ` · ${t.person}` : ''}${t.due ? ` · до ${t.due}` : ''}`);
  if (draft.meeting) lines.push(`Встреча с ${decline(draft.meeting.person, 'ins')}: ${draft.meeting.day} в ${draft.meeting.time}. Шпаргалка придёт за час`);
  if (draft.birthday) lines.push(`День рождения ${decline(draft.birthday.person, 'gen')}: ${draft.birthday.md.split('-').reverse().join('.')}`);
  if (draft.deferred) lines.push('\nСегодня записей очень много: разобрал попроще, утром перепроверю');
  return lines.join('\n');
}
