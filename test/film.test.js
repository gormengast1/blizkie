import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { openDb } from '../src/db.js';
import * as S from '../src/store.js';
import { seed } from '../src/seed.js';
import { writeZip, readZip } from '../src/film/zip.js';
import { profileFromLetterboxd } from '../src/film/letterboxd.js';
import { thresholds, suggest, overlap } from '../src/film/taste.js';
import * as F from '../src/film/store.js';
import { sign, applyWebhook, fetchProfile } from '../src/film/kinokubrik.js';
import { createApp } from '../src/server.js';
import { signInitData } from '../src/auth.js';
import { config } from '../src/config.js';

const FIX = JSON.parse(readFileSync(new URL('./fixtures/letterboxd-madina.json', import.meta.url), 'utf8'));
const madinaZip = () => writeZip(FIX);
const UID = 4004, MADINA_TG = 5005;

// «Я»: свой вкус для «посмотреть вместе» и «посоветовать»
const meProfile = { source: 'letterboxd', username: 'me', films: [
  { title: 'Paterson', year: 2016, rating: 5, watched: true, favorite: true },
  { title: 'Moonlight', year: 2016, rating: 5, watched: true },
  { title: 'Spirited Away', year: 2001, rating: 5, watched: true },
  { title: 'Andrei Rublev', year: 1966, rating: 5, watched: true },
  { title: 'Stalker', year: 1979, rating: 5, watched: true },
  { title: 'Dune', year: 2021, watched: false, watchlist: true },
  ...Array.from({ length: 12 }, (_, i) => ({ title: `Filler ${i}`, year: 2000 + i, rating: 2 + (i % 3) * 0.5, watched: true })),
] };

test('ZIP: запись и чтение без зависимостей', () => {
  const files = readZip(writeZip({ 'a.csv': 'x,y\n1,2\n', 'dir/b.csv': 'привет' }));
  assert.equal(files['a.csv'].toString(), 'x,y\n1,2\n');
  assert.equal(files['dir/b.csv'].toString(), 'привет');
  assert.throws(() => readZip(Buffer.from('not a zip at all, definitely not a zip file')), /не ZIP/);
});

test('Letterboxd: оценки, лайки, «хочу посмотреть», пересмотры, любимые', () => {
  const p = profileFromLetterboxd(madinaZip());
  const spirited = p.films.find(f => f.title === 'Spirited Away');
  assert.equal(spirited.rating, 5); assert.equal(spirited.favorite, true); assert.equal(spirited.rewatches, 1); assert.equal(spirited.liked, true);
  assert.equal(p.films.filter(f => f.watchlist).length, 6);
  assert.equal(p.reviews, 1);
});

test('пороги вкуса — в собственной шкале человека, а не в звёздах', () => {
  const harsh = { films: Array.from({ length: 100 }, (_, i) => ({ rating: i < 3 ? 4 : i < 30 ? 3 : 2 })) };
  const kind = { films: Array.from({ length: 100 }, (_, i) => ({ rating: i < 30 ? 5 : 4.5 })) };
  assert.ok(thresholds(harsh.films).adore <= 4, 'у строгого зрителя 4★ — это уже «обожает»');
  assert.ok(thresholds(kind.films).adore >= 5, 'у доброго зрителя «обожает» только 5★');
});

test('подсказки: вместе, посоветовать, общая любовь, подарки', () => {
  const s = suggest(profileFromLetterboxd(madinaZip()), meProfile);
  assert.ok(s.together.some(f => f.title === 'Moonlight' && /5★/.test(f.why)), 'Moonlight у неё в «хочу», а я поставил 5');
  assert.ok(s.together.some(f => f.title === 'Dune' && /оба/.test(f.why)));
  assert.ok(s.recommend.some(f => f.title === 'Andrei Rublev'));
  assert.ok(!s.recommend.some(f => f.title === 'Stalker'), 'не советуем то, что уже в её «хочу посмотреть»');
  assert.ok(!s.recommend.some(f => f.title === 'Paterson'), 'не советуем то, что она видела');
  assert.ok(s.shared.some(f => f.title === 'Spirited Away'));
  assert.equal(s.summary.favorites[0].title, 'Spirited Away');
  assert.ok(s.gifts.length > 0);
});

test('совпадение вкусов считается только при 10+ общих оценках', () => {
  assert.equal(overlap(meProfile, profileFromLetterboxd(madinaZip())).score, null);
  const a = { films: Array.from({ length: 20 }, (_, i) => ({ title: `F${i}`, year: 2000, rating: 1 + (i % 5) })) };
  assert.ok(overlap(a, a).score >= 99);
});

let db, server, base, headers, people;
before(async () => {
  config.botToken = 'test:token'; config.kk = { url: '', secret: 'kk-secret', city: 'Tashkent' };
  db = openDb(':memory:'); seed(db, UID); people = S.listPeople(db, UID);
  server = createApp({ db }); await new Promise(r => server.listen(0, r)); base = `http://127.0.0.1:${server.address().port}`;
  headers = id => ({ 'x-telegram-init-data': signInitData({ auth_date: String(Math.floor(Date.now() / 1000)), user: JSON.stringify({ id, first_name: id === UID ? 'Равшан' : 'Мадина' }) }, config.botToken) });
});
after(() => server.close());
const api = async (path, id, method = 'GET', body, ct = 'application/json') => {
  const r = await fetch(base + path, { method, headers: { ...headers(id), 'content-type': ct }, body: body ? (Buffer.isBuffer(body) ? body : JSON.stringify(body)) : undefined });
  return { status: r.status, data: await r.json() };
};

test('приглашение: Мадина сама открывает своё кино, выбирая что показать', async () => {
  const mad = people.find(p => p.name === 'Мадина');
  const { data: inv } = await api(`/api/people/${mad.id}/film-invite`, UID, 'POST', {});
  assert.equal((await api(`/api/film-invite/${inv.token}`, MADINA_TG)).data.inviter, 'Равшан');
  const r = await api(`/api/film-invite/${inv.token}/accept?scopes=watchlist,favorites`, MADINA_TG, 'POST', madinaZip(), 'application/zip');
  assert.equal(r.status, 200);
  const films = (await api(`/api/people/${mad.id}/films`, UID)).data;
  assert.equal(films.linked, true);
  assert.ok(films.gifts.length > 0);
  const stored = F.loadProfile(db, UID, mad.id);
  assert.ok(stored.films.every(f => f.rating == null), 'оценки не открыты — их нет в базе вообще');
  // чужой человек не может принять уже принятое приглашение
  assert.equal((await api(`/api/film-invite/${inv.token}/accept`, 6006, 'POST', madinaZip(), 'application/zip')).status, 403);
});

test('свой кинопрофиль включает «посмотреть вместе»', async () => {
  const mad = people.find(p => p.name === 'Мадина');
  const meZip = writeZip({ 'watched.csv': 'Date,Name,Year,Letterboxd URI\n2024-01-01,Moonlight,2016,u1\n', 'ratings.csv': 'Date,Name,Year,Letterboxd URI,Rating\n2024-01-01,Moonlight,2016,u1,5\n' });
  assert.equal((await api('/api/me/films', UID, 'POST', meZip, 'application/zip')).status, 200);
  const films = (await api(`/api/people/${mad.id}/films`, UID)).data;
  assert.equal(films.me_linked, true);
  assert.ok(films.together.some(f => f.title === 'Moonlight'));
});

test('УТЕЧКА: Кинокубрик получает только telegram_id — ни фактов, ни имён, ни заметок', async () => {
  const path = `/kk/v1/linked?telegram_id=${MADINA_TG}`, ts = Math.floor(Date.now() / 1000);
  const res = await fetch(base + path, { headers: { 'x-kk-timestamp': String(ts), 'x-kk-signature': sign('kk-secret', 'GET', path, '', ts) } });
  assert.equal(res.status, 200);
  const text = await res.text();
  const data = JSON.parse(text);
  assert.deepEqual(data.linked, [{ telegram_id: UID, mutual: false }]);
  const secrets = [...people.map(p => p.name), ...people.flatMap(p => S.listFacts(db, UID, p.id, { includePrivate: true }).map(f => f.value)), 'партнёр', 'Самые близкие'];
  for (const s of secrets) assert.ok(!text.includes(s), `утекло: ${s}`);
  assert.deepEqual(Object.keys(data).sort(), ['linked', 'telegram_id']);
  assert.deepEqual(Object.keys(data.linked[0]).sort(), ['mutual', 'telegram_id']);
});

test('подпись: без неё и со старой отметкой времени — отказ', async () => {
  assert.equal((await fetch(base + '/kk/v1/linked?telegram_id=1')).status, 401);
  const path = '/kk/v1/linked?telegram_id=1', ts = Math.floor(Date.now() / 1000) - 3600;
  assert.equal((await fetch(base + path, { headers: { 'x-kk-timestamp': String(ts), 'x-kk-signature': sign('kk-secret', 'GET', path, '', ts) } })).status, 401);
});

test('вебхук Кинокубрика обновляет «хочу посмотреть», а отзыв удаляет всё', () => {
  const tim = people.find(p => p.name === 'Тимур');
  F.saveProfile(db, UID, tim.id, { source: 'kinokubrik', username: 'tim', films: [{ title: 'Whiplash', year: 2014, rating: 4, watched: true }] }, { subjectTelegramId: 7007 });
  applyWebhook(db, { event: 'watchlist.added', telegram_id: 7007, film: { title: 'Aftersun', year: 2022 }, at: '2026-12-01' });
  assert.ok(F.loadProfile(db, UID, tim.id).films.some(f => f.title === 'Aftersun' && f.watchlist));
  applyWebhook(db, { event: 'link.revoked', telegram_id: 7007 });
  assert.equal(F.loadProfile(db, UID, tim.id), null);
});

test('/stopfilms: тот, чьё это кино, закрывает его у всех', async () => {
  const r = await api('/api/films/revoke-all', MADINA_TG, 'POST', {});
  assert.equal(r.data.removed, 1);
  const mad = people.find(p => p.name === 'Мадина');
  assert.equal((await api(`/api/people/${mad.id}/films`, UID)).data.linked, false);
});

test('клиент Кинокубрика подписывает запрос и разбирает ответ', async () => {
  config.kk = { url: 'https://kk.example', secret: 'kk-secret', city: 'Tashkent' };
  let seen;
  const fetchImpl = async (url, opts) => { seen = { url, opts }; return { ok: true, status: 200, json: async () => ({ username: 'madina', films: [{ title: 'Aftersun', year: 2022, rating: 4.5, watched: true }] }) }; };
  const p = await fetchProfile(5005, ['ratings'], { fetchImpl });
  assert.equal(p.films[0].title, 'Aftersun');
  const path = new URL(seen.url).pathname + new URL(seen.url).search;
  assert.equal(seen.opts.headers['x-kk-signature'], sign('kk-secret', 'GET', path, '', Number(seen.opts.headers['x-kk-timestamp'])));
  config.kk = { url: '', secret: 'kk-secret', city: 'Tashkent' };
});
