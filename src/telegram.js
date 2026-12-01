// Тонкий клиент Telegram Bot API на fetch
import { config } from './config.js';

export class Telegram {
  constructor(token = config.botToken, { fetchImpl = globalThis.fetch } = {}) {
    this.token = token; this.fetch = fetchImpl;
    this.base = `https://api.telegram.org/bot${token}`;
  }
  async call(method, params = {}) {
    const res = await this.fetch(`${this.base}/${method}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(params) });
    const data = await res.json();
    if (!data.ok) { const e = new Error(`${method}: ${data.description}`); e.code = data.error_code; throw e; }
    return data.result;
  }
  send(chat_id, text, extra = {}) { return this.call('sendMessage', { chat_id, text, ...extra }); }
  edit(chat_id, message_id, text, extra = {}) { return this.call('editMessageText', { chat_id, message_id, text, ...extra }); }
  answer(callback_query_id, text) { return this.call('answerCallbackQuery', { callback_query_id, text }); }
  async download(file_id) {
    const f = await this.call('getFile', { file_id });
    const res = await this.fetch(`https://api.telegram.org/file/bot${this.token}/${f.file_path}`);
    return Buffer.from(await res.arrayBuffer());
  }
}

export const kb = rows => ({ reply_markup: { inline_keyboard: rows } });
export const webAppButton = (text, path = '') => ({ text, web_app: { url: `${config.publicUrl}/${path}` } });
