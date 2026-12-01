import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../src/db.js';
import * as S from '../src/store.js';
import { verifyInitData, signInitData } from '../src/auth.js';
import { parseRules } from '../src/parser/rules.js';
import { processRecord, commitDraft, undoRecord, resolveAmbiguity } from '../src/records.js';
import { seed } from '../src/seed.js';
import { tick, briefText } from '../src/scheduler.js';
import { config } from '../src/config.js';
import { fromLocal, localParts, nextOccurrence } from '../src/time.js';

const UID = 1001;
const fresh = () => { const db = openDb(':memory:'); const p = seed(db, UID); return { db, p }; };

test('initData: верная подпись принимается, подделка и старая — нет', () => {
  const token = '123:ABC';
  const now = Date.now();
  const good = signInitData({ auth_date: String(Math.floor(now / 1000)), user: JSON.stringify({ id: 7, first_name: 'Равшан' }) }, token);
  assert.equal(verifyInitData(good, token, 3600, now).user.id, 7);
  assert.equal(verifyInitData(good.replace('7', '8'), token, 3600, now), null);
  assert.equal(verifyInitData(good, 'other:token', 3600, now), null);
  const old = signInitData({ auth_date: String(Math.floor(now / 1000) - 90000), user: JSON.stringify({ id: 7 }) }, token);
  assert.equal(verifyInitData(old, token, 3600, now), null);
});

test('разбор по правилам: категории, встреча, дата, дело', () => {
  const people = [{ id: 1, name: 'Мадина' }, { id: 2, name: 'Мама', relation: 'мама' }, { id: 3, name: 'Тимур' }, { id: 6, name: 'Бахтиёр' }];
  const T = '2026-11-28';
  assert.deepEqual(parseRules('Мадине нельзя киви и лилии', people, { today: T }).items[0], { person_id: 1, person: 'Мадина', category: 'never', value: 'Киви и лилии', unsure: false });
  assert.equal(parseRules('у мамы размер обуви 37', people, { today: T }).items[0].category, 'size');
  const m = parseRules('в воскресенье ужинаем с Тимуром в 19:30', people, { today: T }).meeting;
  assert.deepEqual([m.person_id, m.day, m.time], [3, '2026-11-29', '19:30']);
  assert.equal(parseRules('день рождения у Бахтиёра 3 февраля', people, { today: T }).birthday.md, '02-03');
  assert.equal(parseRules('напомнить заказать столик для Мадины', people, { today: T }).tasks[0].title, 'Заказать столик для Мадины');
  // «мамины манты» в записи про Мадину — про Мадину, а не про маму
  assert.equal(parseRules('мамины манты, но только с тыквой', people, { today: T, defaultPersonId: 1 }).items[0].person_id, 1);
});

test('две Дилнозы: бот не угадывает, а спрашивает', async () => {
  const { db } = fresh();
  const rec = S.addRecord(db, UID, { text: 'Дилноза просила рецепт плова без мяса' });
  const { record, draft } = await processRecord(db, UID, rec, { useAI: false });
  assert.equal(record.status, 'needs_answer');
  assert.equal(draft.ambiguous[0].options.length, 2);
  const pick = draft.ambiguous[0].options.find(o => o.name === 'Дилноза');
  const r2 = await resolveAmbiguity(db, UID, rec.id, pick.id, { useAI: false });
  assert.equal(r2.record.status, 'parsed');
  assert.equal(r2.draft.items[0].person_id, pick.id);
});

test('сохранение, отмена за 5 секунд и корзина', async () => {
  const { db, p } = fresh();
  const rec = S.addRecord(db, UID, { text: 'Мадина любит керамику' });
  await processRecord(db, UID, rec, { useAI: false });
  const saved = commitDraft(db, UID, rec.id);
  assert.equal(saved.facts.length, 1);
  assert.ok(S.listFacts(db, UID, p.mad.id).some(f => f.value === 'Керамику'));
  undoRecord(db, UID, rec.id);
  assert.ok(!S.listFacts(db, UID, p.mad.id).some(f => f.value === 'Керамику'));
  const t = S.trash(db, UID);
  assert.ok(t.some(i => i.kind === 'fact' && i.title === 'Керамику' && i.days_left === 30));
  const item = t.find(i => i.title === 'Керамику');
  S.restore(db, UID, 'fact', item.id);
  assert.ok(S.listFacts(db, UID, p.mad.id).some(f => f.value === 'Керамику'));
});

test('противоречие размеров: старое уходит в историю', async () => {
  const { db, p } = fresh();
  const rec = S.addRecord(db, UID, { text: 'у Мадины размер обуви 39' });
  const { draft } = await processRecord(db, UID, rec, { useAI: false });
  assert.equal(draft.items[0].replaces.value, 'Обувь 38');
  commitDraft(db, UID, rec.id);
  const sizes = S.listFacts(db, UID, p.mad.id).filter(f => f.category === 'size').map(f => f.value);
  assert.ok(!sizes.includes('Обувь 38'));
});

test('«Нельзя» и аллергии помечены как здоровье и не устаревают', () => {
  const { db, p } = fresh();
  const f = S.listFacts(db, UID, p.dil.id).find(x => x.value.includes('орехи'));
  assert.equal(f.health, 1);
  assert.equal(f.check_after, null);
  const n = S.markStale(db, '2099-01-01');
  assert.ok(n > 0);
  assert.ok(S.listFacts(db, UID, p.dil.id).filter(x => x.category === 'never').every(x => x.status === 'active'));
});

test('скрытый дневной предел ИИ: после 60 разборов — правила и разбор утром', async () => {
  const { db } = fresh();
  const tz = S.getUser(db, UID).tz;
  for (let i = 0; i < config.ai.dailyLimit; i++) S.aiCount(db, UID, tz);
  assert.equal(S.aiAllowed(db, UID, tz), false);
  const rec = S.addRecord(db, UID, { text: 'Тимур любит Бухару' });
  const { draft } = await processRecord(db, UID, rec, { useAI: true });
  assert.equal(draft.deferred, true);
  assert.equal(draft.engine, 'rules');
  assert.equal(draft.items[0].person, 'Тимур');
});

test('«Сегодня»: вопрос дня, давно не на связи, встречи, даты', () => {
  const { db } = fresh();
  const t = S.today(db, UID);
  assert.ok(t.question.text.length > 10);
  assert.equal(t.pause[0].name, 'Азиз');
  assert.ok(t.tasks_open >= 3);
  assert.ok(S.upcomingDates(db, UID, '2026-11-29', 120).some(d => d.title === 'День рождения Мадины' && d.in_days === 13));
});

test('шпаргалка не показывает здоровье (У12)', () => {
  const { db, p } = fresh();
  const m = S.listMeetings(db, UID, new Date(0).toISOString())[0];
  const text = briefText(db, UID, { ...m, person: 'Тимур' });
  assert.ok(!text.includes('кофе'), text);
  assert.ok(text.includes('Есть «Нельзя»'));
  assert.ok(text.includes('IELTS'));
});

test('напоминания: шпаргалка за час, вопрос после встречи — по одному разу', async () => {
  const { db, p } = fresh();
  const tz = S.getUser(db, UID).tz;
  const at = fromLocal('2026-11-29', '19:30', tz);
  db.prepare('DELETE FROM meetings').run();
  S.addMeeting(db, UID, { person_id: p.tim.id, at: at.toISOString(), title: 'Ужин' });
  const sent = [];
  const tg = { send: async (id, text) => sent.push(text) };
  await tick(db, tg, new Date(at.getTime() - 50 * 60e3));
  await tick(db, tg, new Date(at.getTime() - 40 * 60e3));
  assert.equal(sent.filter(s => s.startsWith('Через час')).length, 1);
  await tick(db, tg, new Date(at.getTime() + 2.1 * 3600e3));
  assert.equal(sent.filter(s => s.startsWith('Как прошло')).length, 1);
});

test('экспорт: CSV и vCard', () => {
  const { db } = fresh();
  const data = S.exportAll(db, UID);
  assert.ok(S.toCsv(data).includes('"Мадина","Любит","Белые пионы, не розовые"'));
  assert.ok(S.toVcard(data).includes('BDAY:--1212'));
});

test('время: пояс Ташкента и ближайшая дата', () => {
  const d = fromLocal('2026-11-29', '19:30', 'Asia/Tashkent');
  assert.equal(d.toISOString(), '2026-11-29T14:30:00.000Z');
  assert.equal(localParts(d, 'Asia/Tashkent').hour, 19);
  assert.equal(nextOccurrence('03-03', '2026-11-29'), '2027-03-03');
});
