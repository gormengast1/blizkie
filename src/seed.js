// Тестовые данные из канона проекта: node src/seed.js [user_id]
import { config } from './config.js';
import { openDb } from './db.js';
import * as S from './store.js';

export function seed(db, uid) {
  S.ensureUser(db, { id: uid, first_name: 'Равшан' });
  const P = (name, o) => S.createPerson(db, uid, { name, ...o });
  const mad = P('Мадина', { relation: 'партнёр', circle: 'Самые близкие', birthday: '12-12', color: 'tur' });
  const mama = P('Мама', { relation: 'мама', circle: 'Семья', birthday: '03-03', color: 'plum' });
  const tim = P('Тимур', { relation: 'друг', circle: 'Друзья', color: 'laz' });
  const az = P('Азиз', { relation: 'друг', circle: 'Друзья', color: 'saf' });
  const nig = P('Нигора', { relation: 'сестра Мадины', circle: 'Семья', color: 'pis' });
  const bah = P('Бахтиёр', { relation: 'коллега', circle: 'Дальние', birthday: '02-03', color: 'apr' });
  const dil = P('Дилноза', { relation: 'подруга Мадины', circle: 'Друзья', color: 'laz' });
  P('Дилноза Каримова', { relation: 'коллега', circle: 'Дальние', color: 'apr' });
  const F = (p, category, value, source = 'said') => S.addFact(db, uid, p.id, { category, value, source });
  F(mad, 'never', 'Киви'); F(mad, 'never', 'Лилии — аллергия'); F(mad, 'never', 'Сюрпризы при людях');
  F(mad, 'likes', 'Белые пионы, не розовые'); F(mad, 'likes', 'Снимает на плёнку'); F(mad, 'likes', 'Миядзаки, пересматривает всё', 'seen');
  F(mad, 'size', 'Кольцо 16,5'); F(mad, 'size', 'Обувь 38'); F(mad, 'work', 'Готовится в магистратуру');
  F(mad, 'influence', 'Детство у бабушки Хадичи в Намангане');
  F(mama, 'likes', 'Пионы'); F(mama, 'size', 'Обувь 37'); F(mama, 'gift_idea', 'Мечтает весной съездить в Самарканд');
  F(tim, 'work', 'Сдал IELTS 28 ноября, волновался за speaking'); F(tim, 'never', 'Больше не пьёт кофе'); F(tim, 'other', 'Переезд родителей — обходить, расскажет сам', 'seen');
  F(az, 'other', 'Ищет квартиру ближе к работе');
  F(bah, 'likes', 'Рыбалка');
  F(dil, 'never', 'Не ест мясо'); F(dil, 'never', 'Аллергия на орехи');
  for (const v of ['Не дарить: косметику', 'Одежда M', 'Обувь 36']) S.addFact(db, uid, nig.id, { category: v.startsWith('Не') ? 'never' : 'size', value: v, source: 'form' });
  const ago = d => new Date(Date.now() - d * 864e5).toISOString();
  S.updatePerson(db, uid, az.id, { last_contact_at: ago(35) }); S.updatePerson(db, uid, mad.id, { last_contact_at: ago(0) });
  S.updatePerson(db, uid, tim.id, { last_contact_at: ago(1) }); S.updatePerson(db, uid, mama.id, { last_contact_at: ago(4) });
  S.updatePerson(db, uid, bah.id, { last_contact_at: ago(21) }); S.updatePerson(db, uid, nig.id, { last_contact_at: ago(9) });
  S.addTask(db, uid, { title: 'Заказать столик, без киви в меню', person_id: mad.id, due: S.addDays(new Date().toISOString().slice(0, 10), 6) });
  S.addTask(db, uid, { title: 'Подписать открытку', person_id: mad.id });
  S.addTask(db, uid, { title: 'Спросить, нашёл ли квартиру', person_id: az.id });
  const done = S.addTask(db, uid, { title: 'Купить серьги как у сестры', person_id: mad.id }); S.updateTask(db, uid, done.id, { done: true });
  const at = new Date(); at.setHours(at.getHours() + 3, 30, 0, 0);
  S.addMeeting(db, uid, { person_id: tim.id, at: at.toISOString(), title: 'Ужин' });
  return { mad, mama, tim, az, nig, bah, dil };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const uid = Number(process.argv[2] || config.devUserId || 1);
  seed(openDb(config.dbPath), uid);
  console.log(`Готово: тестовые данные для пользователя ${uid}`);
}
