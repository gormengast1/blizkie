// Бот: запись голосом и текстом, разбор с подтверждением, /meet, /ask, ответы на сомнения
import * as S from './store.js';
import { processRecord, commitDraft, undoRecord, resolveAmbiguity, draftText } from './records.js';
import { aiEnabled, transcribe } from './parser/ai.js';
import { answer } from './ask.js';
import { kb, webAppButton } from './telegram.js';
import { config } from './config.js';
import { decline, savedText } from '../web/ru.js';
import { revokeBySubject } from './film/store.js';

const HELP = `Расскажи мне что-нибудь о близком человеке — голосом или текстом. Например:
«Мадина любит белые пионы»
«у мамы размер обуви 37»
«в субботу ужинаем с Тимуром в 19:30»

Я разберу и покажу, что понял, прежде чем сохранить.
/ask — спросить о близких
/meet — запланировать встречу`;

export function createBot(db, tg) {
  async function handleText(uid, chatId, text, { personId = null } = {}) {
    const rec = S.addRecord(db, uid, { kind: 'text', text });
    return showDraft(uid, chatId, rec, personId);
  }

  async function showDraft(uid, chatId, rec, personId = null) {
    const { record, draft } = await processRecord(db, uid, rec, { personId });
    if (record.status === 'needs_answer') {
      const amb = draft.ambiguous[0];
      return tg.send(chatId, `У тебя несколько человек с именем ${amb.word}. О ком это?\nНе угадываю, чтобы факт не ушёл не тому`,
        kb([...amb.options.map(o => [{ text: `${o.name}${o.relation ? ` · ${o.relation}` : ''}`, callback_data: `who:${rec.id}:${o.id}` }]), [{ text: 'Это новый человек', callback_data: `new:${rec.id}` }]]));
    }
    if (record.status === 'note') {
      if (!S.listPeople(db, uid).length) return tg.send(chatId, 'Сохранил как заметку. Сначала добавь человека, о ком будешь записывать — так я пойму, к кому это относится', kb([[webAppButton('Добавить человека', '#/people/new')]]));
      return tg.send(chatId, 'Сохранил как заметку: не понял, к кому это относится. Назови имя — и разложу по карточке', kb([[webAppButton('Открыть ленту', '#/feed')]]));
    }
    const count = draft.items.length + draft.tasks.length + (draft.meeting ? 1 : 0) + (draft.birthday ? 1 : 0);
    return tg.send(chatId, draftText(draft), kb([[{ text: `Сохранить ${count}`, callback_data: `save:${rec.id}` }, { text: 'Исправить', callback_data: `fix:${rec.id}` }]]));
  }

  async function onMessage(msg) {
    const uid = msg.from.id, chatId = msg.chat.id;
    S.ensureUser(db, msg.from);
    const text = msg.text?.trim();
    if (text?.startsWith('/start')) {
      const param = text.split(' ')[1];
      if (param?.startsWith('film_')) return tg.send(chatId, 'Тебя приглашают открыть своё кино в «Близких»: оценки и «хочу посмотреть». Решаешь ты, отозвать можно в любой момент — /stopfilms', kb([[webAppButton('Посмотреть, что откроется', `#/film/${param.slice(5)}`)]]));
      if (param?.startsWith('form_')) return tg.send(chatId, 'Тебе прислали анкету — она откроется здесь', kb([[webAppButton('Открыть анкету', `#/form/${param.slice(5)}`)]]));
      return tg.send(chatId, `Привет! Я помогу помнить, что важно твоим близким.\n\n${HELP}`, kb([[webAppButton('Открыть Близкие')]]));
    }
    if (text === '/help') return tg.send(chatId, HELP);
    if (text === '/stopfilms') { const n = revokeBySubject(db, uid); return tg.send(chatId, n ? `Закрыл твоё кино у ${n} чел. Фильмы у них удалены` : 'Твоё кино никому не открыто'); }
    if (text?.startsWith('/ask')) {
      const q = text.slice(4).trim();
      if (!q) return tg.send(chatId, 'Напиши вопрос после команды: /ask что подарить маме');
      const a = await answer(db, uid, q);
      return tg.send(chatId, a.answer, kb([[webAppButton('Открыть в приложении', '#/ask')]]));
    }
    if (text?.startsWith('/meet')) {
      const q = text.slice(5).trim();
      if (!q) return tg.send(chatId, 'Напиши после команды, с кем и когда: /meet ужин с Тимуром в субботу в 19:30');
      return handleText(uid, chatId, q);
    }
    if (msg.voice) {
      const rec = S.addRecord(db, uid, { kind: 'voice', voice_file_id: msg.voice.file_id, duration: msg.voice.duration });
      if (!aiEnabled()) { S.updateRecord(db, rec.id, { status: 'note' }); return tg.send(chatId, 'Голосовое сохранил. Распознавать голос я пока не умею на этом сервере — напиши то же текстом, и я разложу по карточкам'); }
      try {
        const audio = await tg.download(msg.voice.file_id);
        const t = await transcribe(audio);
        const r2 = S.updateRecord(db, rec.id, { text: t });
        return showDraft(uid, chatId, r2);
      } catch {
        S.updateRecord(db, rec.id, { status: 'pending' });
        return tg.send(chatId, 'Голосовое сохранил, но разобрать не вышло. Попробую ещё раз чуть позже — запись не пропадёт');
      }
    }
    if (text) return handleText(uid, chatId, text);
  }

  async function onCallback(cb) {
    const uid = cb.from.id, chatId = cb.message.chat.id, mid = cb.message.message_id;
    const [action, recId, extra] = cb.data.split(':');
    const id = Number(recId);
    if (action === 'save') {
      const saved = commitDraft(db, uid, id);
      await tg.answer(cb.id, 'Сохранено');
      return tg.edit(chatId, mid, savedText(saved), kb([[{ text: 'Вернуть', callback_data: `undo:${id}` }, webAppButton('Открыть', '#/feed')]]));
    }
    if (action === 'undo') { undoRecord(db, uid, id); await tg.answer(cb.id, 'Вернул'); return tg.edit(chatId, mid, 'Отменил сохранение. Запись осталась в ленте'); }
    if (action === 'fix') { await tg.answer(cb.id); return tg.send(chatId, 'Напиши, как правильно, — разберу заново. Или поправь в приложении', kb([[webAppButton('Поправить', `#/record/${id}`)]])); }
    if (action === 'who') {
      await tg.answer(cb.id);
      const { draft } = await resolveAmbiguity(db, uid, id, Number(extra));
      const count = draft.items.length + draft.tasks.length;
      return tg.edit(chatId, mid, draftText(draft) || 'Сохранил заметкой', kb([[{ text: `Сохранить ${count}`, callback_data: `save:${id}` }, { text: 'Исправить', callback_data: `fix:${id}` }]]));
    }
    if (action === 'new') { await tg.answer(cb.id); return tg.send(chatId, 'Добавь нового человека — и я привяжу к нему запись', kb([[webAppButton('Новый человек', `#/people/new?record=${id}`)]])); }
    return tg.answer(cb.id);
  }

  async function onUpdate(update) {
    try {
      if (update.message) await onMessage(update.message);
      else if (update.callback_query) await onCallback(update.callback_query);
    } catch (e) { console.error('update failed', e.message); }
  }

  async function poll(signal) {
    let offset = 0;
    await tg.call('deleteWebhook', {}).catch(() => {});
    while (!signal?.aborted) {
      try {
        const updates = await tg.call('getUpdates', { offset, timeout: 25 });
        for (const u of updates) { offset = u.update_id + 1; await onUpdate(u); }
      } catch (e) { console.error('poll', e.message); await new Promise(r => setTimeout(r, 3000)); }
    }
  }

  async function setup() {
    await tg.call('setMyCommands', { commands: [{ command: 'ask', description: 'Спросить о близких' }, { command: 'meet', description: 'Запланировать встречу' }, { command: 'help', description: 'Как записывать' }] });
    if (config.publicUrl) await tg.call('setChatMenuButton', { menu_button: { type: 'web_app', text: 'Близкие', web_app: { url: config.publicUrl + '/' } } });
    if (config.botMode === 'webhook') await tg.call('setWebhook', { url: `${config.publicUrl}/tg/webhook`, secret_token: config.webhookSecret || undefined, allowed_updates: ['message', 'callback_query'] });
  }

  return { onUpdate, poll, setup, handleText };
}
