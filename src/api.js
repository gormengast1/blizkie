// REST API для Mini App. Каждый запрос подписан initData Telegram.
import { randomBytes } from 'node:crypto';
import * as S from './store.js';
import { one, all, run } from './db.js';
import { verifyInitData } from './auth.js';
import { processRecord, commitDraft, undoRecord, resolveAmbiguity } from './records.js';
import { parseRules } from './parser/rules.js';
import { aiEnabled, transcribe } from './parser/ai.js';
import * as F from './film/store.js';
import { profileFromLetterboxd } from './film/letterboxd.js';
import { kkEnabled, fetchProfile, screenings } from './film/kinokubrik.js';
import { answer } from './ask.js';
import { config } from './config.js';
import { localParts } from './time.js';

export function authenticate(req, { botToken = config.botToken, devUserId = config.devUserId } = {}) {
  const init = req.headers['x-telegram-init-data'];
  const v = init ? verifyInitData(init, botToken) : null;
  if (v) return v.user;
  const local = ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket?.remoteAddress);
  if (devUserId && local) return { id: devUserId, first_name: 'Dev' };
  return null;
}

// Маршруты: [метод, шаблон, обработчик(ctx)]
export function routes(db, { tg = null, botUsername = '' } = {}) {
  const R = [];
  const on = (m, p, fn) => R.push([m, new RegExp('^' + p.replace(/:(\w+)/g, '(?<$1>[^/]+)') + '$'), fn]);
  const N = v => Number(v);

  on('GET', '/api/me', ({ uid }) => ({ ai: aiEnabled(), bot: botUsername, user: S.getUser(db, uid), circles: S.circles(db, uid), counts: one(db, 'SELECT (SELECT COUNT(*) FROM people WHERE user_id = ? AND deleted_at IS NULL) people, (SELECT COUNT(*) FROM facts WHERE user_id = ? AND deleted_at IS NULL) facts', uid, uid) }));
  on('PATCH', '/api/me', ({ uid, body }) => S.updateUser(db, uid, body));
  on('DELETE', '/api/me', ({ uid }) => {
    for (const t of ['facts', 'people', 'records', 'tasks', 'meetings', 'questionnaires', 'circles', 'ai_usage', 'sent_notifications']) run(db, `DELETE FROM ${t} WHERE user_id = ?`, uid);
    run(db, 'DELETE FROM fact_history WHERE fact_id NOT IN (SELECT id FROM facts)');
    run(db, 'DELETE FROM users WHERE id = ?', uid);
    return { ok: true };
  });
  on('PATCH', '/api/circles/:id', ({ uid, p, body }) => { S.updateCircle(db, uid, N(p.id), body.contact_every_days ?? null); return S.circles(db, uid); });
  on('GET', '/api/today', ({ uid }) => {
    const t = S.today(db, uid);
    const bd = t.dates.find(d => d.kind === 'birthday');
    if (bd) { const f = F.personFilms(db, uid, bd.person_id); if (f.linked && f.gifts[0]) t.film_gift = { person_id: bd.person_id, ...f.gifts[0] }; }
    return t;
  });

  on('GET', '/api/people', ({ uid }) => S.listPeople(db, uid));
  on('POST', '/api/people', ({ uid, body }) => {
    const person = S.createPerson(db, uid, body);
    if (body.record_id) resolveAmbiguity(db, uid, N(body.record_id), person.id).catch(() => {});
    return person;
  });
  on('GET', '/api/people/:id', ({ uid, p, q }) => {
    const person = S.getPerson(db, uid, N(p.id)); if (!person) throw S.httpError(404, 'Нет такого человека');
    const unlocked = q.get('unlocked') === '1';
    const facts = S.listFacts(db, uid, person.id, { includePrivate: unlocked });
    const hidden = unlocked ? 0 : one(db, 'SELECT COUNT(*) n FROM facts WHERE person_id = ? AND private = 1 AND deleted_at IS NULL', person.id).n;
    const tasks = S.listTasks(db, uid).filter(t => t.person_id === person.id);
    const gifts = { ideas: facts.filter(f => f.category === 'gift_idea'), bought: tasks.filter(t => t.done_at && /куп|подар/i.test(t.title)) };
    return { person, facts, hidden_private: hidden, tasks, gifts, gaps: S.gaps(db, uid, person.id), influence: facts.filter(f => f.shaping || f.category === 'influence') };
  });
  on('PATCH', '/api/people/:id', ({ uid, p, body }) => S.updatePerson(db, uid, N(p.id), body));
  on('DELETE', '/api/people/:id', ({ uid, p }) => { S.trashPerson(db, uid, N(p.id)); return { ok: true, days: config.rules.trashDays }; });

  on('POST', '/api/people/:id/facts', ({ uid, p, body }) => S.addFact(db, uid, N(p.id), { ...body, source: body.source || 'self' }));
  on('GET', '/api/facts/:id', ({ uid, p }) => { const f = S.getFact(db, uid, N(p.id)); if (!f) throw S.httpError(404, 'Нет факта'); return { fact: f, history: S.factHistory(db, f.id) }; });
  on('PATCH', '/api/facts/:id', ({ uid, p, body }) => S.updateFact(db, uid, N(p.id), body));
  on('DELETE', '/api/facts/:id', ({ uid, p }) => { S.trashFact(db, uid, N(p.id)); return { ok: true, days: config.rules.trashDays }; });

  on('GET', '/api/records', ({ uid }) => S.listRecords(db, uid).map(r => ({ ...r, draft: r.draft ? JSON.parse(r.draft) : null })));
  on('POST', '/api/records', async ({ uid, body }) => {
    const rec = S.addRecord(db, uid, { kind: 'text', text: String(body.text || '').slice(0, 4000) });
    if (body.offline) return rec;
    let { record, draft } = await processRecord(db, uid, rec, { personId: body.person_id ? N(body.person_id) : null });
    // Ответ на вопрос дня: раздел известен из вопроса
    if (body.category && S.CATEGORIES[body.category] && draft.items.some(i => i.unsure)) {
      draft.items = draft.items.map(i => i.unsure ? { ...i, category: body.category, unsure: false } : i);
      record = S.updateRecord(db, record.id, { draft });
    }
    // Сохранить сразу, если сомнений нет: проверка — тостом «Вернуть», а не лишним экраном
    if (body.autosave && record.status === 'parsed' && !draft.items.some(i => i.unsure)) return { record, draft, saved: commitDraft(db, uid, record.id) };
    return { record, draft };
  });
  on('POST', '/api/records/:id/commit', ({ uid, p, body }) => commitDraft(db, uid, N(p.id), body));
  on('POST', '/api/records/:id/undo', ({ uid, p }) => { undoRecord(db, uid, N(p.id)); return { ok: true }; });
  on('POST', '/api/records/:id/resolve', async ({ uid, p, body }) => resolveAmbiguity(db, uid, N(p.id), N(body.person_id)));

  // Предпросмотр при наборе — только правила, без ИИ и без записи в базу
  on('POST', '/api/preview', ({ uid, body }) => {
    const u = S.getUser(db, uid);
    const d = parseRules(String(body.text || '').slice(0, 1000), S.listPeople(db, uid), { defaultPersonId: body.person_id ? N(body.person_id) : null, today: localParts(new Date(), u.tz).day });
    return { items: d.items.map(i => ({ person_id: i.person_id, person: i.person, category: S.CATEGORIES[i.category], value: i.value, unsure: i.unsure })), tasks: d.tasks, meeting: d.meeting, birthday: d.birthday, ambiguous: d.ambiguous };
  });
  on('GET', '/api/search', ({ uid, q }) => S.search(db, uid, q.get('q') || ''));
  on('POST', '/api/voice', async ({ body }) => {
    if (!aiEnabled()) throw S.httpError(501, 'Распознавание голоса не подключено. Скажи то же боту в чате или напиши текстом');
    return { text: await transcribe(body.audio, 'voice.webm') };
  });
  // ---------- кино ----------
  on('GET', '/api/people/:id/films', async ({ uid, p }) => F.personFilms(db, uid, N(p.id), { screenings: await screenings(config.kk.city) }));
  on('DELETE', '/api/people/:id/films', ({ uid, p }) => { F.removeProfile(db, uid, N(p.id)); return { ok: true }; });
  on('POST', '/api/people/:id/film-invite', ({ uid, p }) => { const token = F.createInvite(db, uid, N(p.id)); return { token, link: botUsername ? `https://t.me/${botUsername}?startapp=film_${token}` : null }; });
  on('GET', '/api/me/films', ({ uid }) => { const pr = F.loadProfile(db, uid, null); return pr ? { linked: true, source: pr.source, username: pr.username, films: pr.films.length } : { linked: false }; });
  on('POST', '/api/me/films', ({ uid, body }) => {
    if (!body.raw) throw S.httpError(400, 'Пришли ZIP-архив экспорта Letterboxd');
    const pr = profileFromLetterboxd(body.raw); F.saveProfile(db, uid, null, pr); return { linked: true, username: pr.username, films: pr.films.length };
  });
  on('DELETE', '/api/me/films', ({ uid }) => { db.prepare('DELETE FROM film_items WHERE profile_id IN (SELECT id FROM film_profiles WHERE user_id = ? AND person_id IS NULL)').run(uid); db.prepare('DELETE FROM film_profiles WHERE user_id = ? AND person_id IS NULL').run(uid); return { ok: true }; });
  // Экран согласия для того, чьё это кино
  on('GET', '/api/film-invite/:token', ({ p }) => { const i = F.getInvite(db, p.token); return { inviter: i.inviter, accepted: Boolean(i.accepted_at), kinokubrik: kkEnabled(), scopes: F.SCOPES }; });
  on('POST', '/api/film-invite/:token/accept', async ({ p, q, body, tgUser }) => {
    const scopes = (q.get('scopes') || body.scopes?.join?.(',') || F.SCOPES.join(',')).split(',');
    let profile;
    if (body.raw) profile = profileFromLetterboxd(body.raw);
    else if (kkEnabled()) profile = await fetchProfile(tgUser.id, scopes);
    if (!profile) throw S.httpError(400, kkEnabled() ? 'В Кинокубрике нет твоего профиля. Загрузи экспорт Letterboxd' : 'Загрузи экспорт Letterboxd: Settings → Import & Export → Export your data');
    const r = F.acceptInvite(db, p.token, tgUser.id, profile, scopes);
    if (tg) tg.send(F.getInvite(db, p.token).user_id, `${tgUser.first_name || 'Человек'} открыл(а) тебе своё кино: ${profile.films.length} фильмов. Смотри в карточке`).catch(() => {});
    return { ok: true, inviter: r.inviter, scopes: r.scopes, films: profile.films.length };
  });
  on('POST', '/api/films/revoke-all', ({ tgUser }) => ({ ok: true, removed: F.revokeBySubject(db, tgUser.id) }));
  on('GET', '/api/tasks', ({ uid }) => S.listTasks(db, uid));
  on('POST', '/api/tasks', ({ uid, body }) => S.addTask(db, uid, body));
  on('PATCH', '/api/tasks/:id', ({ uid, p, body }) => S.updateTask(db, uid, N(p.id), body));

  on('GET', '/api/meetings', ({ uid }) => S.listMeetings(db, uid, new Date(Date.now() - 6 * 3600e3).toISOString()));
  on('GET', '/api/meetings/:id/brief', ({ uid, p }) => {
    const m = one(db, 'SELECT m.*, p.name AS person, p.color FROM meetings m JOIN people p ON p.id = m.person_id WHERE m.id = ? AND m.user_id = ?', N(p.id), uid);
    if (!m) throw S.httpError(404, 'Нет встречи');
    const f = F.personFilms(db, uid, m.person_id);
    return { meeting: m, ...S.brief(db, uid, m.person_id), film: f.linked ? { shared: f.shared[0] || null, together: f.together[0] || null, recent: f.summary.recent[0] || null } : null };
  });
  on('GET', '/api/dates', ({ uid }) => { const u = S.getUser(db, uid); return { dates: S.upcomingDates(db, uid, localParts(new Date(), u.tz).day, 120), holidays: S.HOLIDAYS, enabled: JSON.parse(u.holidays) }; });
  on('POST', '/api/ask', ({ uid, body }) => answer(db, uid, String(body.q || '').slice(0, 500)));

  on('GET', '/api/trash', ({ uid }) => S.trash(db, uid));
  on('POST', '/api/trash/restore', ({ uid, body }) => { S.restore(db, uid, body.kind, N(body.id)); return { ok: true }; });
  on('POST', '/api/trash/purge', ({ uid, body }) => { S.purge(db, uid, body.kind, N(body.id)); return { ok: true }; });

  on('POST', '/api/export', async ({ uid, body }) => {
    const data = S.exportAll(db, uid, { includePrivate: Boolean(body.include_private) });
    const fmt = ['json', 'csv', 'vcard'].includes(body.format) ? body.format : 'json';
    const content = fmt === 'csv' ? S.toCsv(data) : fmt === 'vcard' ? S.toVcard(data) : JSON.stringify(data, null, 2);
    const name = `blizkie-${new Date().toISOString().slice(0, 10)}.${fmt === 'vcard' ? 'vcf' : fmt}`;
    if (tg) {
      const form = new FormData();
      form.append('chat_id', String(uid)); form.append('document', new Blob([content]), name);
      form.append('caption', 'Твои данные из Близких. Файл видишь только ты, пока сам его не перешлёшь');
      await fetch(`${tg.base}/sendDocument`, { method: 'POST', body: form });
      return { sent: true, name };
    }
    return { sent: false, name, content };
  });

  // Анкета для близкого
  on('POST', '/api/forms', ({ uid, body }) => {
    const token = randomBytes(9).toString('base64url');
    run(db, 'INSERT INTO questionnaires (token, user_id, person_id) VALUES (?, ?, ?)', token, uid, body.person_id ? N(body.person_id) : null);
    return { token, link: botUsername ? `https://t.me/${botUsername}?startapp=form_${token}` : null };
  });
  on('GET', '/api/forms/:token', ({ p }) => {
    const f = one(db, 'SELECT q.*, u.first_name AS inviter FROM questionnaires q JOIN users u ON u.id = q.user_id WHERE token = ?', p.token);
    if (!f) throw S.httpError(404, 'Анкета не найдена');
    return { inviter: f.inviter, answered: Boolean(f.answered_at) };
  });
  on('POST', '/api/forms/:token', async ({ p, body, tgUser }) => {
    const f = one(db, 'SELECT * FROM questionnaires WHERE token = ?', p.token);
    if (!f) throw S.httpError(404, 'Анкета не найдена');
    let personId = f.person_id;
    if (!personId) personId = S.createPerson(db, f.user_id, { name: tgUser.first_name || 'Без имени', circle: 'Друзья' }).id;
    const A = body.answers || {};
    const map = [['never', 'never'], ['clothes', 'size'], ['shoes', 'size'], ['ring', 'size'], ['joy', 'likes'], ['no_gift', 'never'], ['note', 'other']];
    let n = 0;
    for (const [key, cat] of map) {
      const v = A[key]; if (!v || v === 'Не знаю' || v === 'Нет') continue;
      const value = key === 'clothes' ? `Одежда ${v}` : key === 'shoes' ? `Обувь ${v}` : key === 'ring' ? `Кольцо ${v}` : key === 'no_gift' ? `Не дарить: ${v}` : String(v);
      S.addFact(db, f.user_id, personId, { category: cat, value, source: 'form', status: 'draft' }); n++;
    }
    if (A.birthday) { S.updatePerson(db, f.user_id, personId, { birthday: A.birthday }); n++; }
    run(db, "UPDATE questionnaires SET answers = ?, answered_at = datetime('now'), person_id = ? WHERE id = ?", JSON.stringify(A), personId, f.id);
    if (tg) tg.send(f.user_id, `${tgUser.first_name || 'Человек'} заполнил(а) анкету: ${n} ответов. Проверь и сохрани`).catch(() => {});
    return { ok: true, count: n };
  });

  return R;
}

export async function handleApi(req, res, url, R, user) {
  for (const [m, re, fn] of R) {
    if (m !== req.method) continue;
    const match = url.pathname.match(re);
    if (!match) continue;
    const ct = req.headers['content-type'] || '';
    const body = ct.startsWith('audio/') ? { audio: await readRaw(req) } : /zip|octet-stream/.test(ct) ? { raw: await readRaw(req, 60e6) } : ['POST', 'PATCH', 'DELETE'].includes(req.method) ? await readJson(req) : {};
    try {
      const out = await fn({ uid: user.id, tgUser: user, p: match.groups || {}, q: url.searchParams, body });
      return send(res, 200, out ?? { ok: true });
    } catch (e) { return send(res, e.status || 500, { error: e.status ? e.message : 'Что-то пошло не так. Запись не потерялась — попробуй ещё раз' }); }
  }
  return send(res, 404, { error: 'Нет такого адреса' });
}

export function readRaw(req, limit = 10e6) {
  return new Promise((resolve, reject) => {
    const chunks = []; let n = 0;
    req.on('data', c => { n += c.length; if (n > limit) { reject(S.httpError(413, 'Запись слишком длинная')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks))); req.on('error', reject);
  });
}
export function readJson(req, limit = 1e6) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', c => { data += c; if (data.length > limit) { reject(S.httpError(413, 'Слишком большой запрос')); req.destroy(); } });
    req.on('end', () => { try { resolve(data ? JSON.parse(data) : {}); } catch { resolve({}); } });
    req.on('error', reject);
  });
}
export function send(res, status, obj) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(obj));
}
