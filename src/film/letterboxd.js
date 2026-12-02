// Экспорт Letterboxd → единый кинопрофиль (тот же вид, что будет отдавать Кинокубрик по API)
import { readZip } from './zip.js';

export function parseCsv(text) {
  const rows = []; let row = [], cell = '', q = false;
  text = text.replace(/^﻿/, '');
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; }
    else if (ch === '"') q = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const [head, ...rest] = rows.filter(r => r.length > 1 || r[0]);
  return rest.map(r => Object.fromEntries(head.map((h, i) => [h.trim(), r[i] ?? ''])));
}

const key = (name, year) => `${name.trim().toLowerCase()}|${year}`;

// Профиль: films[key] = { title, year, uri, rating, liked, watched, watchlist, rewatches, last_watched, favorite }
export function profileFromLetterboxd(zipBuffer) {
  const files = readZip(zipBuffer);
  const get = name => { const f = Object.entries(files).find(([k]) => k === name || k.endsWith('/' + name)); return f ? parseCsv(f[1].toString('utf8')) : []; };
  if (!get('watched.csv').length && !get('ratings.csv').length) throw new Error('В архиве нет watched.csv и ratings.csv — это точно экспорт Letterboxd?');
  const films = {};
  const film = (r) => films[key(r.Name, r.Year)] ||= { title: r.Name.trim(), year: Number(r.Year) || null, uri: r['Letterboxd URI'] || null, rating: null, liked: false, watched: false, watchlist: false, rewatches: 0, last_watched: null, favorite: false };
  for (const r of get('watched.csv')) { const f = film(r); f.watched = true; f.last_watched ||= r.Date; }
  for (const r of get('ratings.csv')) if (r.Rating) film(r).rating = Number(r.Rating);
  for (const r of get('likes/films.csv')) film(r).liked = true;
  for (const r of get('watchlist.csv')) { const f = film(r); if (!f.watched) { f.watchlist = true; f.added = r.Date; } }
  for (const r of get('diary.csv')) { const f = film(r); f.watched = true; if (r.Rewatch === 'Yes') f.rewatches++; const d = r['Watched Date'] || r.Date; if (!f.last_watched || d > f.last_watched) f.last_watched = d; }
  const profile = get('profile.csv')[0] || {};
  const favUris = (profile['Favorite Films'] || '').split(',').map(s => s.trim()).filter(Boolean);
  const byUri = Object.values(films).reduce((m, f) => (f.uri && (m[f.uri] = f), m), {});
  for (const u of favUris) if (byUri[u]) byUri[u].favorite = true;
  return { source: 'letterboxd', username: profile.Username || null, films: Object.values(films), reviews: get('reviews.csv').length };
}
