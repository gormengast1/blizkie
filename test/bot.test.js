import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../src/db.js';
import { seed } from '../src/seed.js';
import { createBot } from '../src/bot.js';

const UID = 3003;
function fakeTg() {
  const calls = [];
  return { calls, base: 'x', send: async (chat, text, extra) => { calls.push({ m: 'send', text, extra }); return { message_id: calls.length }; },
    edit: async (chat, id, text, extra) => { calls.push({ m: 'edit', text, extra }); }, answer: async () => {}, call: async () => ({}) };
}
const msg = text => ({ message: { from: { id: UID, first_name: 'Равшан' }, chat: { id: UID }, text } });
const cb = data => ({ callback_query: { id: 'q', from: { id: UID }, message: { chat: { id: UID }, message_id: 1 }, data } });

test('бот: запись → черновик с кнопками → сохранить → «Вернуть»', async () => {
  const db = openDb(':memory:'); seed(db, UID);
  const tg = fakeTg(); const bot = createBot(db, tg);
  await bot.onUpdate(msg('Тимур любит Бухару'));
  const draft = tg.calls.at(-1);
  assert.match(draft.text, /Про Тимура:/);
  const save = draft.extra.reply_markup.inline_keyboard[0][0];
  assert.equal(save.text, 'Сохранить 1');
  await bot.onUpdate(cb(save.callback_data));
  assert.equal(tg.calls.at(-1).text, 'Сохранил 1 факт');
  assert.equal(tg.calls.at(-1).extra.reply_markup.inline_keyboard[0][0].text, 'Вернуть');
});

test('бот: две Дилнозы — кнопки выбора, потом черновик', async () => {
  const db = openDb(':memory:'); seed(db, UID);
  const tg = fakeTg(); const bot = createBot(db, tg);
  await bot.onUpdate(msg('Дилноза просила рецепт плова без мяса'));
  const q = tg.calls.at(-1);
  assert.match(q.text, /О ком это/);
  const first = q.extra.reply_markup.inline_keyboard[0][0];
  await bot.onUpdate(cb(first.callback_data));
  assert.match(tg.calls.at(-1).text, /Про Дилнозу/);
});

test('бот: /meet и /ask', async () => {
  const db = openDb(':memory:'); seed(db, UID);
  const tg = fakeTg(); const bot = createBot(db, tg);
  await bot.onUpdate(msg('/meet ужин с Тимуром завтра в 19:30'));
  assert.match(tg.calls.at(-1).text, /Встреча с Тимуром/);
  await bot.onUpdate(msg('/ask что нельзя Дилнозе'));
  assert.match(tg.calls.at(-1).text, /мяс|орех/i);
});
