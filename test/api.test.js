import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../src/db.js';
import { createApp } from '../src/server.js';
import { signInitData } from '../src/auth.js';
import { config } from '../src/config.js';
import { seed } from '../src/seed.js';

const UID = 2002;
let server, base, headers;
before(async () => {
  config.botToken = 'test:token';
  const db = openDb(':memory:');
  seed(db, UID);
  server = createApp({ db });
  await new Promise(r => server.listen(0, r));
  base = `http://127.0.0.1:${server.address().port}`;
  const init = signInitData({ auth_date: String(Math.floor(Date.now() / 1000)), user: JSON.stringify({ id: UID, first_name: 'Равшан' }) }, config.botToken);
  headers = { 'content-type': 'application/json', 'x-telegram-init-data': init };
});
after(() => server.close());
const api = async (path, method = 'GET', body) => { const r = await fetch(base + path, { method, headers, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, data: await r.json() }; };

test('без подписи Telegram API закрыт', async () => {
  const r = await fetch(base + '/api/me');
  assert.equal(r.status, 401);
});

test('Mini App отдаётся статикой', async () => {
  const r = await fetch(base + '/');
  assert.equal(r.status, 200);
  assert.match(await r.text(), /telegram-web-app\.js/);
});

test('полный путь: запись → черновик → сохранение → карточка → корзина', async () => {
  const people = (await api('/api/people')).data;
  const mad = people.find(p => p.name === 'Мадина');
  const { data: rec } = await api('/api/records', 'POST', { text: 'любит белый шоколад', person_id: mad.id });
  assert.equal(rec.record.status, 'parsed');
  const { data: saved } = await api(`/api/records/${rec.record.id}/commit`, 'POST', {});
  assert.equal(saved.facts[0].value, 'Белый шоколад');
  const { data: card } = await api(`/api/people/${mad.id}`);
  const fact = card.facts.find(f => f.value === 'Белый шоколад');
  assert.ok(fact);
  assert.equal((await api(`/api/facts/${fact.id}`, 'DELETE')).status, 200);
  const trash = (await api('/api/trash')).data;
  assert.ok(trash.some(t => t.id === fact.id && t.kind === 'fact'));
});

test('анкета: ссылка, ответы ложатся черновиками', async () => {
  const people = (await api('/api/people')).data;
  const mama = people.find(p => p.name === 'Мама');
  const { data: form } = await api('/api/forms', 'POST', { person_id: mama.id });
  assert.equal((await api(`/api/forms/${form.token}`)).data.answered, false);
  const { data: r } = await api(`/api/forms/${form.token}`, 'POST', { answers: { never: 'Цитрусы', clothes: 'M', ring: 'Не знаю', birthday: '03-03' } });
  assert.equal(r.count, 3);
  const card = (await api(`/api/people/${mama.id}`)).data;
  assert.ok(card.facts.some(f => f.value === 'Цитрусы' && f.status === 'draft' && f.source === 'form'));
});

test('«Спросить» без ИИ отвечает из фактов и учитывает «Нельзя»', async () => {
  const { data } = await api('/api/ask', 'POST', { q: 'что подарить Мадине' });
  assert.match(data.answer, /Нельзя/);
  assert.match(data.answer, /пионы/i);
});

test('«Сегодня» отдаёт сводку', async () => {
  const { status, data } = await api('/api/today');
  assert.equal(status, 200);
  assert.ok(data.people >= 8);
});

test('предпросмотр при наборе понимает человека и раздел без сохранения', async () => {
  const { data } = await api('/api/preview', 'POST', { text: 'Тимур не пьёт кофе' });
  assert.equal(data.items[0].person, 'Тимур');
  assert.equal(data.items[0].category, 'Нельзя');
  const recs = (await api('/api/records')).data;
  assert.ok(!recs.some(r => r.text === 'Тимур не пьёт кофе'));
});

test('сохранение одним нажатием: без сомнений — сразу в карточку, с сомнением — на проверку', async () => {
  const people = (await api('/api/people')).data;
  const tim = people.find(p => p.name === 'Тимур');
  const ok = (await api('/api/records', 'POST', { text: 'любит Бухару', person_id: tim.id, autosave: true })).data;
  assert.equal(ok.saved.facts[0].value, 'Бухару');
  const amb = (await api('/api/records', 'POST', { text: 'Дилноза просила рецепт', autosave: true })).data;
  assert.equal(amb.saved, undefined);
  assert.equal(amb.record.status, 'needs_answer');
});

test('поиск по фактам: «орех» находит Дилнозу', async () => {
  const { data } = await api('/api/search?q=' + encodeURIComponent('орех'));
  assert.equal(data[0].name, 'Дилноза');
  assert.match(data[0].hits[0].value, /орех/i);
});

test('карточка отдаёт подсказки «чего не знаешь» и подарки', async () => {
  const people = (await api('/api/people')).data;
  const bah = people.find(p => p.name === 'Бахтиёр');
  const { data } = await api(`/api/people/${bah.id}`);
  assert.ok(data.gaps.some(g => g.category === 'never'));
  const mad = (await api(`/api/people/${people.find(p => p.name === 'Мадина').id}`)).data;
  assert.ok(mad.gifts.bought.some(t => /серьги/i.test(t.title)));
});

test('ответы анкеты видны на «Сегодня» и принимаются', async () => {
  const t = (await api('/api/today')).data;
  const draft = t.drafts[0];
  assert.ok(draft);
  await api(`/api/facts/${draft.id}`, 'PATCH', { status: 'active' });
  const t2 = (await api('/api/today')).data;
  assert.ok(!t2.drafts.some(f => f.id === draft.id));
});

test('голос без ключа ИИ — понятная ошибка, а не падение', async () => {
  const r = await fetch(base + '/api/voice', { method: 'POST', headers: { ...headers, 'content-type': 'audio/webm' }, body: new Uint8Array([1, 2, 3]) });
  assert.equal(r.status, 501);
  assert.match((await r.json()).error, /боту/);
});
