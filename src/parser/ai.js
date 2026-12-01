// Разбор и ответы через OpenAI-совместимый API. Без ключа модуль молчит, работает правило.
import { config } from '../config.js';
import { CATEGORIES } from '../store.js';

export const aiEnabled = () => Boolean(config.ai.apiKey);

async function chat(messages, { json = true, timeoutMs = 8000 } = {}) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(`${config.ai.baseUrl}/chat/completions`, {
      method: 'POST', signal: ctrl.signal,
      headers: { 'content-type': 'application/json', authorization: `Bearer ${config.ai.apiKey}` },
      body: JSON.stringify({ model: config.ai.model, temperature: 0.1, messages, ...(json ? { response_format: { type: 'json_object' } } : {}) }),
    });
    if (!res.ok) throw new Error(`AI ${res.status}`);
    const data = await res.json();
    return data.choices?.[0]?.message?.content || '';
  } finally { clearTimeout(t); }
}

const PARSE_PROMPT = `Ты разбираешь короткие заметки человека о его близких для записной книжки.
Верни JSON: {"items":[{"person_id":number,"category":string,"value":string,"unsure":boolean}],
"tasks":[{"person_id":number,"title":string,"due":"YYYY-MM-DD"|null}],
"meeting":{"person_id":number,"day":"YYYY-MM-DD","time":"HH:MM","title":string}|null,
"birthday":{"person_id":number,"md":"MM-DD"}|null,
"ambiguous":[{"word":string,"options":[{"id":number}]}]}
Категории: ${Object.entries(CATEGORIES).map(([k, v]) => `${k} (${v})`).join(', ')}.
Правила: используй только person_id из списка людей. Если имя подходит к двум людям — не угадывай, верни ambiguous.
value — короткая формулировка факта без имени, с заглавной буквы, на языке заметки. Не выдумывай того, чего нет в заметке.
Аллергии и запреты — категория never. Детство, семья, переезды, то, что сформировало человека — influence.
Текст может быть на русском или узбекском, латиницей или кириллицей.`;

export async function parseAI(text, people, { today, defaultPersonId }) {
  const list = people.map(p => `${p.id}: ${p.name}${p.relation ? ` (${p.relation})` : ''}`).join('\n');
  const content = await chat([
    { role: 'system', content: PARSE_PROMPT },
    { role: 'user', content: `Сегодня ${today}.${defaultPersonId ? ` Человек выбран заранее: ${defaultPersonId}.` : ''}\nЛюди:\n${list}\n\nЗаметка: ${text}` },
  ]);
  const raw = JSON.parse(content);
  const ids = new Set(people.map(p => p.id));
  const name = id => people.find(p => p.id === id)?.name;
  const draft = { items: [], tasks: [], meeting: null, birthday: null, ambiguous: [], unknownPerson: null, engine: 'ai' };
  for (const i of raw.items || []) if (ids.has(i.person_id) && i.value) draft.items.push({ person_id: i.person_id, person: name(i.person_id), category: CATEGORIES[i.category] ? i.category : 'other', value: String(i.value).slice(0, 300), unsure: Boolean(i.unsure) });
  for (const t of raw.tasks || []) if (ids.has(t.person_id) && t.title) draft.tasks.push({ person_id: t.person_id, person: name(t.person_id), title: String(t.title).slice(0, 200), due: /^\d{4}-\d{2}-\d{2}$/.test(t.due || '') ? t.due : null });
  const m = raw.meeting;
  if (m && ids.has(m.person_id) && /^\d{4}-\d{2}-\d{2}$/.test(m.day) && /^\d{2}:\d{2}$/.test(m.time)) draft.meeting = { person_id: m.person_id, person: name(m.person_id), day: m.day, time: m.time, title: m.title || 'Встреча' };
  const b = raw.birthday;
  if (b && ids.has(b.person_id) && /^\d{2}-\d{2}$/.test(b.md)) draft.birthday = { person_id: b.person_id, person: name(b.person_id), md: b.md };
  for (const a of raw.ambiguous || []) {
    const opts = (a.options || []).filter(o => ids.has(o.id)).map(o => ({ id: o.id, name: name(o.id) }));
    if (opts.length > 1) draft.ambiguous.push({ word: a.word, options: opts });
  }
  return draft;
}

// «Спросить»: отвечать только из фактов, честно говорить, если данных мало
export async function answerAI(question, factsByPerson) {
  const ctx = factsByPerson.map(p => `${p.name}:\n${p.facts.map(f => `- [${f.id}] ${CATEGORIES[f.category] || f.category}: ${f.value}`).join('\n')}`).join('\n\n');
  const content = await chat([
    { role: 'system', content: 'Отвечай только по фактам из записной книжки. Если фактов не хватает, так и скажи и предложи, что узнать. Учитывай «Нельзя» и не предлагай то, что уже куплено или подарено. Верни JSON {"answer":string,"fact_ids":number[],"ideas":[{"title":string,"why":string,"fact_id":number}]}' },
    { role: 'user', content: `Записи:\n${ctx}\n\nВопрос: ${question}` },
  ], { timeoutMs: 15000 });
  return JSON.parse(content);
}

// Голос → текст (Whisper-совместимый эндпоинт)
export async function transcribe(buffer, filename = 'voice.ogg') {
  const form = new FormData();
  form.append('model', config.ai.sttModel);
  form.append('file', new Blob([buffer]), filename);
  const res = await fetch(`${config.ai.baseUrl}/audio/transcriptions`, { method: 'POST', headers: { authorization: `Bearer ${config.ai.apiKey}` }, body: form });
  if (!res.ok) throw new Error(`STT ${res.status}`);
  return (await res.json()).text || '';
}
