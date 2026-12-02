// Связь с сервером Кинокубрика. Контракт — docs/kinokubrik-openapi.yaml.
// Запросы между серверами подписываются HMAC-SHA256 общим секретом; окно — 5 минут.
import { createHmac, timingSafeEqual } from 'node:crypto';
import { config } from '../config.js';
import { all, run } from '../db.js';
import { revokeBySubject } from './store.js';

export const kkEnabled = () => Boolean(config.kk.url && config.kk.secret);

export function sign(secret, method, path, body, ts) {
  return createHmac('sha256', secret).update(`${ts}.${method.toUpperCase()}.${path}.${body || ''}`).digest('hex');
}
export function verify(secret, req, path, body, now = Date.now()) {
  const ts = Number(req.headers['x-kk-timestamp']), sig = String(req.headers['x-kk-signature'] || '');
  if (!secret || !ts || Math.abs(now / 1000 - ts) > 300) return false;
  const a = Buffer.from(sign(secret, req.method, path, body, ts), 'hex'), b = Buffer.from(sig, 'hex');
  return a.length === b.length && timingSafeEqual(a, b);
}

async function call(method, path, { fetchImpl = fetch, body = null } = {}) {
  const ts = Math.floor(Date.now() / 1000), raw = body ? JSON.stringify(body) : '';
  const res = await fetchImpl(config.kk.url.replace(/\/$/, '') + path, { method, body: raw || undefined, headers: { 'content-type': 'application/json', 'x-kk-timestamp': String(ts), 'x-kk-signature': sign(config.kk.secret, method, path, raw, ts) } });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Кинокубрик ответил ${res.status}`);
  return res.json();
}

// Кинопрофиль пользователя Кинокубрика в том же виде, что и импорт Letterboxd
export async function fetchProfile(telegramId, scopes, opts) {
  const data = await call('GET', `/v1/users/by-telegram/${telegramId}/films?scopes=${scopes.join(',')}`, opts);
  return data ? { source: 'kinokubrik', username: data.username, films: data.films } : null;
}

let cache = { at: 0, items: [] };
export async function screenings(city = 'Tashkent', opts) {
  if (!kkEnabled()) return [];
  if (Date.now() - cache.at < 3600e3) return cache.items;
  try { cache = { at: Date.now(), items: (await call('GET', `/v1/kinoclub/screenings?city=${encodeURIComponent(city)}`, opts))?.screenings || [] }; }
  catch { /* показы — приятное дополнение, без них всё работает */ }
  return cache.items;
}
export function resetScreeningsCache() { cache = { at: 0, items: [] }; }

// Вебхук от Кинокубрика: новая оценка, «хочу посмотреть», отзыв согласия
export function applyWebhook(db, evt) {
  const profiles = all(db, "SELECT id, scopes FROM film_profiles WHERE subject_telegram_id = ? AND source = 'kinokubrik'", evt.telegram_id);
  if (evt.event === 'link.revoked' || evt.event === 'user.deleted') return { revoked: revokeBySubject(db, evt.telegram_id) };
  if (!['film.rated', 'film.watched', 'watchlist.added', 'watchlist.removed'].includes(evt.event)) return { ignored: true };
  const f = evt.film || {};
  for (const p of profiles) {
    const sc = JSON.parse(p.scopes);
    if (evt.event.startsWith('watchlist') && !sc.includes('watchlist')) continue;
    run(db, 'DELETE FROM film_items WHERE profile_id = ? AND lower(title) = lower(?) AND year IS ?', p.id, f.title, f.year ?? null);
    if (evt.event === 'watchlist.removed') continue;
    run(db, 'INSERT INTO film_items (profile_id, title, year, uri, rating, liked, watched, watchlist, rewatches, last_watched, favorite, added) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, 0, ?)',
      p.id, f.title, f.year ?? null, f.uri ?? null, sc.includes('ratings') ? f.rating ?? null : null, sc.includes('ratings') && f.liked ? 1 : 0,
      evt.event === 'watchlist.added' ? 0 : 1, evt.event === 'watchlist.added' ? 1 : 0, evt.at || null, evt.event === 'watchlist.added' ? evt.at || null : null);
  }
  return { updated: profiles.length };
}
