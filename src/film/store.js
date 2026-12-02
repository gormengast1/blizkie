// Кинопрофили и приглашения. Правило приватности: из «Близких» наружу уходят только telegram_id
// взаимно связанных людей. Факты, имена, круги и заметки — никогда.
import { randomBytes } from 'node:crypto';
import { one, all, run, tx } from '../db.js';
import { suggest } from './taste.js';
import { httpError, getPerson } from '../store.js';

export const SCOPES = ['ratings', 'watchlist', 'favorites', 'screenings'];

export function saveProfile(db, uid, personId, profile, { subjectTelegramId = null, scopes = SCOPES } = {}) {
  return tx(db, () => {
    const old = one(db, `SELECT id FROM film_profiles WHERE user_id = ? AND person_id ${personId == null ? 'IS NULL' : '= ?'}`, ...(personId == null ? [uid] : [uid, personId]));
    if (old) { run(db, 'DELETE FROM film_items WHERE profile_id = ?', old.id); run(db, 'DELETE FROM film_profiles WHERE id = ?', old.id); }
    const r = run(db, 'INSERT INTO film_profiles (user_id, person_id, source, username, subject_telegram_id, scopes) VALUES (?, ?, ?, ?, ?, ?)', uid, personId, profile.source, profile.username ?? null, subjectTelegramId, JSON.stringify(scopes));
    const pid = Number(r.lastInsertRowid);
    const ins = db.prepare('INSERT INTO film_items (profile_id, title, year, uri, rating, liked, watched, watchlist, rewatches, last_watched, favorite, added) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
    for (const f of profile.films) {
      const rating = scopes.includes('ratings') ? f.rating : null;
      const wl = scopes.includes('watchlist') && f.watchlist ? 1 : 0;
      if (!f.watched && !wl) continue;
      ins.run(pid, String(f.title), f.year ?? null, f.uri ?? null, rating ?? null, f.liked && scopes.includes('ratings') ? 1 : 0, f.watched ? 1 : 0, wl, f.rewatches || 0, f.last_watched ?? null, f.favorite && scopes.includes('favorites') ? 1 : 0, f.added ?? null);
    }
    return pid;
  });
}

export function loadProfile(db, uid, personId) {
  const p = one(db, `SELECT * FROM film_profiles WHERE user_id = ? AND person_id ${personId == null ? 'IS NULL' : '= ?'}`, ...(personId == null ? [uid] : [uid, personId]));
  if (!p) return null;
  const films = all(db, 'SELECT * FROM film_items WHERE profile_id = ?', p.id).map(f => ({ ...f, liked: !!f.liked, watched: !!f.watched, watchlist: !!f.watchlist, favorite: !!f.favorite }));
  return { ...p, scopes: JSON.parse(p.scopes), films };
}

export function removeProfile(db, uid, personId) {
  const p = one(db, 'SELECT id FROM film_profiles WHERE user_id = ? AND person_id = ?', uid, personId);
  if (p) { run(db, 'DELETE FROM film_items WHERE profile_id = ?', p.id); run(db, 'DELETE FROM film_profiles WHERE id = ?', p.id); }
  run(db, "UPDATE film_invites SET revoked_at = datetime('now') WHERE user_id = ? AND person_id = ? AND revoked_at IS NULL", uid, personId);
}

export function personFilms(db, uid, personId, { screenings = [] } = {}) {
  if (!getPerson(db, uid, personId)) throw httpError(404, 'Нет такого человека');
  const them = loadProfile(db, uid, personId);
  const me = loadProfile(db, uid, null);
  if (!them) return { linked: false, me_linked: Boolean(me), invite: one(db, 'SELECT token, created_at FROM film_invites WHERE user_id = ? AND person_id = ? AND accepted_at IS NULL AND revoked_at IS NULL ORDER BY created_at DESC', uid, personId) || null };
  return { linked: true, me_linked: Boolean(me), source: them.source, username: them.username, scopes: them.scopes, imported_at: them.imported_at, ...suggest(them, me, { screenings: them.scopes.includes('screenings') ? screenings : [] }) };
}

// Приглашение: человек сам решает, что показать, и может отозвать
export function createInvite(db, uid, personId) {
  if (!getPerson(db, uid, personId)) throw httpError(404, 'Нет такого человека');
  const token = randomBytes(9).toString('base64url');
  run(db, 'INSERT INTO film_invites (token, user_id, person_id) VALUES (?, ?, ?)', token, uid, personId);
  return token;
}
export function getInvite(db, token) {
  const i = one(db, 'SELECT i.*, u.first_name AS inviter FROM film_invites i JOIN users u ON u.id = i.user_id WHERE token = ?', token);
  if (!i || i.revoked_at) throw httpError(404, 'Приглашение не найдено или отозвано');
  return i;
}
export function acceptInvite(db, token, subjectTelegramId, profile, scopes) {
  const i = getInvite(db, token);
  if (i.subject_telegram_id && i.subject_telegram_id !== subjectTelegramId) throw httpError(403, 'Это приглашение уже принял другой человек');
  if (i.user_id === subjectTelegramId) throw httpError(400, 'Это приглашение для другого человека');
  const sc = (scopes || SCOPES).filter(s => SCOPES.includes(s));
  saveProfile(db, i.user_id, i.person_id, profile, { subjectTelegramId, scopes: sc });
  run(db, "UPDATE film_invites SET subject_telegram_id = ?, accepted_at = datetime('now') WHERE token = ?", subjectTelegramId, token);
  return { inviter: i.inviter, scopes: sc };
}
// Отзыв со стороны того, чьё это кино: удаляет его фильмы у всех, кому он открыл
export function revokeBySubject(db, subjectTelegramId) {
  const links = all(db, 'SELECT user_id, person_id FROM film_profiles WHERE subject_telegram_id = ?', subjectTelegramId);
  for (const l of links) removeProfile(db, l.user_id, l.person_id);
  run(db, "UPDATE film_invites SET revoked_at = datetime('now') WHERE subject_telegram_id = ? AND revoked_at IS NULL", subjectTelegramId);
  return links.length;
}

// Для сервера Кинокубрика: кто у пользователя в «Близких» и согласился на связь. Только id.
export function linkedForKinokubrik(db, telegramId) {
  const outgoing = all(db, 'SELECT subject_telegram_id AS id FROM film_profiles WHERE user_id = ? AND subject_telegram_id IS NOT NULL', telegramId).map(r => r.id);
  const incoming = all(db, 'SELECT user_id AS id FROM film_profiles WHERE subject_telegram_id = ?', telegramId).map(r => r.id);
  return { telegram_id: telegramId, linked: [...new Set([...outgoing, ...incoming])].map(id => ({ telegram_id: id, mutual: outgoing.includes(id) && incoming.includes(id) })) };
}
