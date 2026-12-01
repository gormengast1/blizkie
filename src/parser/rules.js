// Разбор записи без ИИ: работает всегда, даже без ключа и при пределе дня.
// Возвращает черновик { items, tasks, meeting, birthday, ambiguous, unknownPerson }
import { MON } from '../time.js';

const REL = {
  мама: ['мама', 'мамы', 'маме', 'маму', 'мамой', 'мамин', 'мамина', 'ona', 'onam', 'onamga'],
  папа: ['папа', 'папы', 'папе', 'папу', 'папой', 'ota', 'otam'],
};
const WEEKDAYS = { 'воскресенье': 0, 'понедельник': 1, 'вторник': 2, 'среду': 3, 'среда': 3, 'четверг': 4, 'пятницу': 5, 'пятница': 5, 'субботу': 6, 'суббота': 6 };

function stem(name) { return name.toLowerCase().replace(/[аяыиуюеоьй]$/u, ''); }
function escapeRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

// Найти упоминания людей в тексте. people: [{id, name, relation}]
export function findMentions(text, people) {
  const low = text.toLowerCase();
  const found = [];
  for (const p of people) {
    const forms = new Set();
    const first = p.name.split(/\s+/)[0];
    forms.add(stem(first));
    const rel = (p.relation || '').toLowerCase();
    for (const [key, list] of Object.entries(REL)) if (p.name.toLowerCase() === key || rel === key) list.forEach(f => forms.add(f));
    for (const f of forms) {
      const re = new RegExp(`(^|[^\\p{L}])(${escapeRe(f)}\\p{L}{0,3})(?=[^\\p{L}]|$)`, 'iu');
      const m = low.match(re);
      if (m) { found.push({ person: p, word: m[2], index: m.index + m[1].length }); break; }
    }
  }
  return found.sort((a, b) => a.index - b.index);
}

// Группы людей с одинаковым словом-упоминанием (две Дилнозы)
function groupAmbiguous(mentions) {
  const byWord = {};
  for (const m of mentions) (byWord[stem(m.word)] ||= []).push(m.person);
  return Object.values(byWord).filter(g => g.length > 1);
}

const CAT_RULES = [
  ['never', /(аллерги\p{L}*|нельзя|не ест|не пь[её]т|не любит|не дарить|непереносим\p{L}*|mumkin emas)/iu],
  ['size', /(размер|кольц\p{L}*|обув\p{L}*|\bр-р\b)\D{0,20}(\d{2}([.,]\d)?|xs|s|m|l|xl)/iu],
  ['gift_idea', /(подарить|хочет|мечтает|идея подарка|мечтает о)/iu],
  ['likes', /(любит|нравится|обожает|в восторге от|yoqtiradi)/iu],
  ['food', /(ест|пь[её]т|блюдо|кухн)/iu],
  ['work', /(работа\p{L}*|учится|сдал\p{L}*|экзамен|ielts|магистратур\p{L}*|ищет квартиру)/iu],
];
const TASK_RE = /^(напомни(ть)?|надо|нужно|не забыть|купить|заказать|позвонить|спросить|записаться|подписать)(?=\s|$)/iu;
const MEET_RE = /(ужин\p{L}*|обед\p{L}*|встреч\p{L}*|кофе с|завтрак\p{L}*|видимся|увидимся)/iu;
const TIME_RE = /(?:в\s*)?(\d{1,2})[:.](\d{2})/;
const DATE_RE = new RegExp(`(\\d{1,2})\\s+(${MON.map(m => m.slice(0, 4)).join('|')})\\p{L}*`, 'iu');

export function parseDayRef(text, today) {
  const low = text.toLowerCase();
  const [y, m, d] = today.split('-').map(Number);
  const base = new Date(Date.UTC(y, m - 1, d));
  const iso = dt => dt.toISOString().slice(0, 10);
  if (/послезавтра/.test(low)) return iso(new Date(base.getTime() + 2 * 864e5));
  if (/завтра/.test(low)) return iso(new Date(base.getTime() + 864e5));
  if (/сегодня/.test(low)) return today;
  for (const [w, n] of Object.entries(WEEKDAYS)) if (new RegExp(`(^|\\s)(в|во)\\s+${w}`).test(low)) {
    let add = (n - base.getUTCDay() + 7) % 7; if (add === 0) add = 7;
    return iso(new Date(base.getTime() + add * 864e5));
  }
  const dm = low.match(DATE_RE);
  if (dm) {
    const mon = MON.findIndex(x => x.startsWith(dm[2].slice(0, 4))) + 1;
    let yy = y; const cand = `${yy}-${String(mon).padStart(2, '0')}-${String(dm[1]).padStart(2, '0')}`;
    if (cand < today) yy++;
    return `${yy}-${String(mon).padStart(2, '0')}-${String(dm[1]).padStart(2, '0')}`;
  }
  return null;
}

function cleanValue(clause, mention) {
  let v = clause;
  if (mention) v = v.replace(new RegExp(`(^|[^\\p{L}])${escapeRe(mention.word)}([^\\p{L}]|$)`, 'iu'), '$1$2');
  v = v.replace(/^\s*(у|про|о|об|а|и|еще|ещё|кстати|она|он)\s+/iu, '').replace(/\s+/g, ' ').replace(/^[\s,:—-]+|[\s,.;:—-]+$/g, '');
  v = v.replace(/\s+(для|у|с|со|о|об|про|к|ко)$/iu, '');
  v = v.replace(/^(любит|нравится|обожает|нельзя|аллергия на|мечтает о|мечтает|хочет|в детстве)(\s+|$)/iu, '');
  return v ? v[0].toUpperCase() + v.slice(1) : '';
}

export function parseRules(text, people, { defaultPersonId = null, today = new Date().toISOString().slice(0, 10) } = {}) {
  const draft = { items: [], tasks: [], meeting: null, birthday: null, ambiguous: [], unknownPerson: null, engine: 'rules' };
  if (!text?.trim()) return draft;
  const mentions = findMentions(text, people);
  const groups = groupAmbiguous(mentions);
  // Человек уже выбран (ответ на «о ком это?» или лист записи) — эта группа решена
  const resolved = new Set(defaultPersonId ? groups.filter(g => g.some(p => p.id === defaultPersonId)).flat().map(p => p.id) : []);
  draft.ambiguous = groups.filter(g => !g.some(p => resolved.has(p.id))).map(g => ({ word: g[0].name.split(' ')[0], options: g.map(p => ({ id: p.id, name: p.name, relation: p.relation })) }));
  const unique = mentions.filter(m => !draft.ambiguous.some(a => a.options.some(o => o.id === m.person.id)));
  const fallback = defaultPersonId ? people.find(p => p.id === defaultPersonId) : (unique.length === 1 ? unique[0].person : null);

  // Встреча
  const meet = text.match(MEET_RE);
  const tm = text.match(TIME_RE);
  if (meet && tm) {
    const who = unique[0]?.person || fallback;
    const day = parseDayRef(text, today) || today;
    if (who) draft.meeting = { person_id: who.id, person: who.name, day, time: `${tm[1].padStart(2, '0')}:${tm[2]}`, title: cleanValue(meet[0], null) };
    if (!who && draft.ambiguous.length) return draft;
  }

  const clauses = text.split(/[.;!?\n]+|,\s*(?:а|и|ещё|еще|кстати)\s+|\s+и\s+(?=(?:она|он|ещё|еще|в детстве|у неё|у него)\b)/iu).map(s => s.trim()).filter(Boolean);
  let current = fallback;
  for (const clause of clauses) {
    let cm = findMentions(clause, people).filter(m => !draft.ambiguous.some(a => a.options.some(o => o.id === m.person.id)));
    // Человек выбран заранее: притяжательное «мамины манты» — это про предмет, а не про маму
    if (defaultPersonId) cm = cm.filter(m => !(/(ин|ина|ины|ино)$/u.test(m.word) && !/ин[аы]?$/u.test(m.person.name.split(' ')[0].toLowerCase())));
    if (cm.length) current = resolved.has(cm[0].person.id) ? fallback : cm[0].person;
    if (!current) { if (!draft.ambiguous.length) draft.unknownPerson = clause; continue; }
    const mention = cm[0];
    if (draft.meeting && MEET_RE.test(clause) && TIME_RE.test(clause)) continue; // эта часть фразы — встреча
    // День рождения
    if (/(день рождени|др\b|tug'?ilgan)/iu.test(clause)) {
      const day = parseDayRef(clause, today);
      if (day) { draft.birthday = { person_id: current.id, person: current.name, md: day.slice(5) }; continue; }
    }
    if (TASK_RE.test(clause.replace(new RegExp(`^${mention ? escapeRe(mention.word) : '$^'}\\s*`, 'iu'), ''))) {
      draft.tasks.push({ person_id: current.id, person: current.name, title: cleanValue(clause.replace(/^(напомни(ть)?|не забыть)\s*/iu, ''), null), due: parseDayRef(clause, today) });
      continue;
    }
    let category = 'other';
    for (const [cat, re] of CAT_RULES) if (re.test(clause)) { category = cat; break; }
    if (/в детстве|детств|бабушк|дедушк|переезд|вырос/iu.test(clause)) category = 'influence';
    let value = cleanValue(clause, mention);
    if (category === 'size') { // единый вид размера: «Обувь 38», «Кольцо 16,5», «Одежда M»
      const m = clause.match(/(обув\p{L}*|кольц\p{L}*|одежд\p{L}*)\D{0,20}?(\d{2}(?:[.,]\d)?|xs|s|m|l|xl)\b/iu);
      if (m) { const k = m[1].toLowerCase(); value = `${k.startsWith('об') ? 'Обувь' : k.startsWith('ко') ? 'Кольцо' : 'Одежда'} ${m[2].toUpperCase()}`; }
    }
    if (value) draft.items.push({ person_id: current.id, person: current.name, category, value, unsure: category === 'other' });
  }
  return draft;
}
