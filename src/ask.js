// «Спросить»: ответ только из записанного. Без ИИ — поиск по фактам.
import * as S from './store.js';
import { aiEnabled, answerAI } from './parser/ai.js';
import { findMentions } from './parser/rules.js';

export async function answer(db, uid, question) {
  const u = S.getUser(db, uid);
  const people = S.listPeople(db, uid);
  const mentioned = findMentions(question, people).map(m => m.person);
  const scope = mentioned.length ? mentioned : people;
  const ctx = scope.map(p => ({ name: p.name, id: p.id, facts: S.listFacts(db, uid, p.id) }));
  // Уже купленное и подаренное не предлагаем
  const bought = S.listTasks(db, uid).filter(t => t.done_at && /куп|подар/i.test(t.title));
  if (aiEnabled() && S.aiAllowed(db, uid, u.tz)) {
    try {
      const r = await answerAI(question + (bought.length ? `\nУже куплено: ${bought.map(b => b.title).join('; ')}` : ''), ctx);
      S.aiCount(db, uid, u.tz);
      return { answer: r.answer, ideas: r.ideas || [], fact_ids: r.fact_ids || [], engine: 'ai' };
    } catch { /* падаем в поиск */ }
  }
  return search(ctx, question);
}

function search(ctx, question) {
  const words = question.toLowerCase().match(/\p{L}{4,}/gu) || [];
  const stems = words.map(w => w.slice(0, 5));
  const giftQ = /подар|sovg/i.test(question);
  // Вопрос про раздел карточки: «что нельзя», «какой размер», «что любит»
  const cats = new Set();
  if (/нельзя|аллерг|не ест|не пь|mumkin/i.test(question)) cats.add('never');
  if (/размер|обув|кольц|одежд|o'lcham/i.test(question)) cats.add('size');
  if (/люб|нрав|yoqtir/i.test(question)) { cats.add('likes'); cats.add('food'); }
  if (giftQ) ['gift_idea', 'likes', 'never'].forEach(c => cats.add(c));
  const hits = [];
  for (const p of ctx) for (const f of p.facts) {
    const v = f.value.toLowerCase();
    const relevant = stems.some(s => v.includes(s)) || cats.has(f.category);
    if (relevant) hits.push({ person: p.name, ...f });
  }
  if (!hits.length) return { answer: 'В записях об этом пока ничего нет. Спроси у человека или запиши, когда узнаешь — тогда отвечу', ideas: [], fact_ids: [], engine: 'search' };
  const never = hits.filter(h => h.category === 'never');
  const rest = hits.filter(h => h.category !== 'never');
  const lines = [];
  if (never.length) lines.push(giftQ ? `Учти «Нельзя»: ${never.map(n => n.value.toLowerCase()).join('; ')}` : never.map(n => `${n.person} — нельзя: ${n.value.toLowerCase()}`).join('\n'));
  lines.push(...rest.slice(0, 6).map(h => `${h.person}: ${h.value}`));
  return { answer: lines.join('\n'), ideas: rest.filter(h => ['gift_idea', 'likes'].includes(h.category)).slice(0, 3).map(h => ({ title: h.value, why: S.CATEGORIES[h.category], fact_id: h.id })), fact_ids: hits.map(h => h.id), engine: 'search' };
}
