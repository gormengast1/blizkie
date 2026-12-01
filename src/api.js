// REST API для Mini App. Каждый запрос подписан initData Telegram.
import { randomBytes } from 'node:crypto';
import * as S from './store.js';
import { one, all, run } from './db.js';
import { verifyInitData } from './auth.js';
import { processRecord, commitDraft, undoRecord, resolveAmbiguity } from './records.js';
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

  on('GET', '/api/me', ({ uid }) => ({ user: S.getUser(db, uid), circles: S.circles(db, uid), counts: one(db, 'SELECT (SELECT COUNT(*) FROM people WHERE user_id = ? AND deleted_at IS NULL) people, (SELECT COUNT(*) FROM facts WHERE user_id = ? AND deleted_at IS NULL) facts', uid, uid) }));
  on('PATCH', '/api/me', ({ uid, body }) => S.updateUser(db, uid, body));
  on('DELETE', '/api/me', ({ uid }) => {
    for (const t of ['facts', 'people', 'records', 'tasks', 'meetings', 'questionnaires', 'circles', 'ai_usage', 'sent_notifications']) run(db, `DELETE FROM ${t} WHERE user_id = ?`, uid);
    run(db, 'DELETE FROM fact_history WHERE fact_id NOT IN (SELECT id FROM facts)');
    run(db, 'DELETE FROM users WHERE id = ?', uid);
    return { ok: true };
  });
  on('PATCH', '/api/circles/:id', ({ uid, p, body }) => { S.updateCircle(db, uid, N(p.id), body.contact_every_days ?? null); return S.circles(db, uid); });
  on('GET', '/api/today', ({ uid }) => S.today(db, uid));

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
    return { person, facts, hidden_private: hidden, tasks, influence: facts.filter(f => f.shaping || f.category === 'influence') };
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
    const { record, draft } = await processRecord(db, uid, rec, { personId: body.person_id ? N(body.person_id) : null });
    return { record, draft };
  });
  on('POST', '/api/records/:id/commit', ({ uid, p, body }) => commitDraft(db, uid, N(p.id), body));
  on('POST', '/api/records/:id/undo', ({ uid, p }) => { undoRecord(db, uid, N(p.id)); return { ok: true }; });
  on('POST', '/api/records/:id/resolve', async ({ uid, p, body }) => resolveAmbiguity(db, uid, N(p.id), N(body.person_id)));

  on('GET', '/api/tasks', ({ uid }) => S.listTasks(db, uid));
  on('POST', '/api/tasks', ({ uid, body }) => S.addTask(db, uid, body));
  on('PATCH', '/api/tasks/:id', ({ uid, p, body }) => S.updateTask(db, uid, N(p.id), body));

  on('GET', '/api/meetings', ({ uid }) => S.listMeetings(db, uid, new Date(Date.now() - 6 * 3600e3).toISOString()));
  on('GET', '/api/meetings/:id/brief', ({ uid, p }) => {
    const m = one(db, 'SELECT m.*, p.name AS person, p.color FROM meetings m JOIN people p ON p.id = m.person_id WHERE m.id = ? AND m.user_id = ?', N(p.id), uid);
    if (!m) throw S.httpError(404, 'Нет встречи');
    return { meeting: m, ...S.brief(db, uid, m.person_id) };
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
    const body = ['POST', 'PATCH', 'DELETE'].includes(req.method) ? await readJson(req) : {};
    try {
      const out = await fn({ uid: user.id, tgUser: user, p: match.groups || {}, q: url.searchParams, body });
      return send(res, 200, out ?? { ok: true });
    } catch (e) { return send(res, e.status || 500, { error: e.status ? e.message : 'Что-то пошло не так. Запись не потерялась — попробуй ещё раз' }); }
  }
  return send(res, 404, { error: 'Нет такого адреса' });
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
