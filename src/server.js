import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from './config.js';
import { openDb } from './db.js';
import { ensureUser } from './store.js';
import { routes, handleApi, authenticate, readJson, send } from './api.js';
import { Telegram } from './telegram.js';
import { createBot } from './bot.js';
import { startScheduler } from './scheduler.js';
import { verify, applyWebhook } from './film/kinokubrik.js';
import { linkedForKinokubrik } from './film/store.js';

const WEB = fileURLToPath(new URL('../web/', import.meta.url));
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json' };

export function createApp({ db, tg = null, bot = null, botUsername = '' }) {
  const R = routes(db, { tg, botUsername });
  return createServer(async (req, res) => {
    const url = new URL(req.url, 'http://local');
    // Вебхук Telegram
    if (url.pathname === '/tg/webhook' && req.method === 'POST') {
      if (config.webhookSecret && req.headers['x-telegram-bot-api-secret-token'] !== config.webhookSecret) return send(res, 403, { error: 'forbidden' });
      const update = await readJson(req);
      send(res, 200, { ok: true });
      return bot?.onUpdate(update);
    }
    if (url.pathname === '/health') return send(res, 200, { ok: true });
    // Сервер Кинокубрика: только подписанные запросы, только telegram_id
    if (url.pathname.startsWith('/kk/')) {
      const raw = req.method === 'POST' ? await new Promise(r => { let d = ''; req.on('data', c => d += c); req.on('end', () => r(d)); }) : '';
      if (!verify(config.kk.secret, req, url.pathname + url.search, raw)) return send(res, 401, { error: 'bad signature' });
      if (url.pathname === '/kk/v1/linked' && req.method === 'GET') return send(res, 200, linkedForKinokubrik(db, Number(url.searchParams.get('telegram_id'))));
      if (url.pathname === '/kk/webhook' && req.method === 'POST') return send(res, 200, applyWebhook(db, JSON.parse(raw || '{}')));
      return send(res, 404, { error: 'not found' });
    }
    if (url.pathname.startsWith('/api/')) {
      const user = authenticate(req);
      if (!user) return send(res, 401, { error: 'Открой Близкие из Telegram' });
      ensureUser(db, user);
      return handleApi(req, res, url, R, user);
    }
    // Статика Mini App
    const path = normalize(url.pathname === '/' ? '/index.html' : url.pathname).replace(/^(\.\.[/\\])+/, '');
    try {
      const file = await readFile(join(WEB, path));
      res.writeHead(200, { 'content-type': TYPES[extname(path)] || 'application/octet-stream', 'cache-control': path.endsWith('.html') ? 'no-cache' : 'public, max-age=3600' });
      res.end(file);
    } catch { send(res, 404, { error: 'Нет такого файла' }); }
  });
}

// Запуск
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const db = openDb(config.dbPath);
  let tg = null, bot = null, botUsername = '';
  if (config.botToken) {
    tg = new Telegram(config.botToken);
    bot = createBot(db, tg);
    try { botUsername = (await tg.call('getMe')).username; await bot.setup(); } catch (e) { console.error('Не удалось настроить бота:', e.message); }
    if (config.botMode === 'polling') bot.poll();
    startScheduler(db, tg);
  } else console.warn('BOT_TOKEN не задан: работает только Mini App в режиме разработки (DEV_USER_ID)');
  createApp({ db, tg, bot, botUsername }).listen(config.port, () => console.log(`Близкие: http://localhost:${config.port} · бот ${botUsername ? '@' + botUsername : 'выключен'} · ИИ ${config.ai.apiKey ? 'включён' : 'выключен, разбор по правилам'}`));
}
