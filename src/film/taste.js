// Вкус человека в его собственной шкале. Пороги — проценты, а не звёзды:
// на экспорте @gormengast средняя оценка 3,05 и 5★ только у 2% фильмов, у другого человека шкала другая.
const ADORE_SHARE = 0.05;   // верхние 5% оценок — «обожает»
const LIKE_SHARE = 0.25;    // верхние 25% — «нравится»

export function thresholds(films) {
  const r = films.map(f => f.rating).filter(x => x != null).sort((a, b) => b - a);
  if (r.length < 8) return { adore: 4.5, like: 4, scale: r.length }; // мало оценок — разумные звёзды
  const at = share => r[Math.min(r.length - 1, Math.floor(r.length * share))];
  const mean = r.reduce((s, x) => s + x, 0) / r.length;
  return { adore: Math.max(at(ADORE_SHARE), mean + 0.5), like: Math.max(at(LIKE_SHARE), mean), scale: r.length, mean };
}

// Сила любви к фильму: оценка в своей шкале + любимый в профиле + пересмотры + лайк
export function loveScore(f, t) {
  let s = 0;
  if (f.rating != null) s += f.rating >= t.adore ? 3 : f.rating >= t.like ? 1.5 : f.rating < (t.mean ?? 3) - 0.5 ? -2 : 0;
  if (f.favorite) s += 4;
  if (f.rewatches) s += Math.min(2, f.rewatches);
  if (f.liked && (f.rating == null || f.rating >= t.like)) s += 0.5;
  return s;
}

export function summarize(profile) {
  const films = profile.films, t = thresholds(films);
  const scored = films.filter(f => f.watched).map(f => ({ ...f, love: loveScore(f, t) }));
  const adored = scored.filter(f => f.love >= 3).sort((a, b) => b.love - a.love || (b.last_watched || '').localeCompare(a.last_watched || ''));
  const decades = {};
  for (const f of adored) if (f.year) decades[Math.floor(f.year / 10) * 10] = (decades[Math.floor(f.year / 10) * 10] || 0) + 1;
  const topDecade = Object.entries(decades).sort((a, b) => b[1] - a[1])[0];
  const rewatched = scored.filter(f => f.rewatches > 0).sort((a, b) => b.rewatches - a.rewatches);
  const watchlist = films.filter(f => f.watchlist).sort((a, b) => (b.added || '').localeCompare(a.added || ''));
  return {
    watched: scored.length, rated: t.scale, thresholds: t,
    favorites: adored.filter(f => f.favorite), adored, rewatched, watchlist,
    top_decade: topDecade ? Number(topDecade[0]) : null,
    recent: scored.filter(f => f.last_watched).sort((a, b) => b.last_watched.localeCompare(a.last_watched)).slice(0, 5),
  };
}

const k = f => `${f.title.toLowerCase()}|${f.year}`;

// Совпадение вкусов: корреляция оценок в собственных шкалах на общих фильмах
export function overlap(a, b) {
  const ma = new Map(a.films.filter(f => f.rating != null).map(f => [k(f), f.rating]));
  const pairs = b.films.filter(f => f.rating != null && ma.has(k(f))).map(f => [ma.get(k(f)), f.rating]);
  if (pairs.length < 10) return { common: pairs.length, score: null };
  const mean = i => pairs.reduce((s, p) => s + p[i], 0) / pairs.length;
  const m0 = mean(0), m1 = mean(1);
  let num = 0, d0 = 0, d1 = 0;
  for (const [x, y] of pairs) { num += (x - m0) * (y - m1); d0 += (x - m0) ** 2; d1 += (y - m1) ** 2; }
  const r = d0 && d1 ? num / Math.sqrt(d0 * d1) : 0;
  return { common: pairs.length, score: Math.round(((r + 1) / 2) * 100) }; // 0–100, 50 — вкусы не связаны
}

// Подсказки для пары «я» (может отсутствовать) и «близкий»
export function suggest(them, me = null, { screenings = [] } = {}) {
  const S = summarize(them);
  const out = { together: [], recommend: [], shared: [], gifts: [], screenings: [] };
  const theirs = new Map(them.films.map(f => [k(f), f]));
  if (me) {
    const M = summarize(me);
    const mine = new Map(me.films.map(f => [k(f), f]));
    const myLove = new Map(M.adored.map(f => [k(f), f]));
    // Посмотреть вместе: у них в «хочу посмотреть», а ты это любишь — тебе есть что показать
    for (const f of S.watchlist) if (myLove.has(k(f))) out.together.push({ ...pick(f), why: `в «хочу посмотреть», а ты поставил ${stars(myLove.get(k(f)).rating)}` });
    // Оба хотите посмотреть
    for (const f of S.watchlist) if (mine.get(k(f))?.watchlist) out.together.push({ ...pick(f), why: 'вы оба хотите посмотреть' });
    // Посоветовать: твоё любимое, которого они не видели и не отметили как «не моё»
    for (const f of M.adored) { const t = theirs.get(k(f)); if (!t || (!t.watched && !t.watchlist)) out.recommend.push({ ...pick(f), why: f.favorite ? 'твой любимый фильм' : `ты поставил ${stars(f.rating)}` }); }
    // Общая любовь — тема для разговора и шпаргалки
    const theirLove = new Set(S.adored.map(k));
    for (const f of M.adored) if (theirLove.has(k(f))) out.shared.push({ ...pick(f), why: 'вы оба его любите' });
  }
  // Подарок или вечер кино: недавно добавленное в «хочу посмотреть»
  out.gifts = S.watchlist.slice(0, 5).map(f => ({ ...pick(f), why: 'в «хочу посмотреть»' }));
  // Показы Киноклуба (Кинокубрик): фильмы из их «хочу посмотреть» или любимых
  const wanted = new Set([...S.watchlist, ...S.adored].map(k));
  out.screenings = screenings.filter(s => wanted.has(k(s))).map(s => ({ ...pick(s), at: s.at, place: s.place, why: theirs.get(k(s))?.watchlist ? 'давно хочет посмотреть' : 'один из любимых' }));
  for (const key of Object.keys(out)) out[key] = dedupe(out[key]).slice(0, key === 'gifts' ? 5 : 4);
  return { summary: { watched: S.watched, rated: S.rated, top_decade: S.top_decade, favorites: S.favorites.slice(0, 4).map(pick), adored: S.adored.slice(0, 8).map(pick), rewatched: S.rewatched.slice(0, 3).map(f => ({ ...pick(f), rewatches: f.rewatches })), watchlist_count: S.watchlist.length, recent: S.recent.map(pick) }, overlap: me ? overlap(me, them) : null, ...out };
}

const pick = f => ({ title: f.title, year: f.year, uri: f.uri || null });
const stars = r => r == null ? '' : `${String(r).replace('.', ',')}★`;
function dedupe(list) { const seen = new Set(); return list.filter(x => { const kk = k(x); if (seen.has(kk)) return false; seen.add(kk); return true; }); }
