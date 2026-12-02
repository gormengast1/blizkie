import { readFileSync, existsSync } from 'node:fs';

// Простая загрузка .env без зависимостей
function loadEnv(path = '.env') {
  if (!existsSync(path)) return;
  for (const line of readFileSync(path, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}
loadEnv();

const env = process.env;
export const config = {
  botToken: env.BOT_TOKEN || '',
  publicUrl: (env.PUBLIC_URL || '').replace(/\/$/, ''),
  port: Number(env.PORT || 8080),
  dbPath: env.DB_PATH || './data/blizkie.db',
  tzDefault: env.TZ_DEFAULT || 'Asia/Tashkent',
  botMode: env.BOT_MODE || 'polling',
  webhookSecret: env.WEBHOOK_SECRET || '',
  ai: {
    baseUrl: (env.AI_BASE_URL || 'https://api.openai.com/v1').replace(/\/$/, ''),
    apiKey: env.AI_API_KEY || '',
    model: env.AI_MODEL || 'gpt-4o-mini',
    sttModel: env.AI_STT_MODEL || 'whisper-1',
    dailyLimit: Number(env.AI_DAILY_LIMIT || 60),
  },
  // Кинокубрик: адрес сервера и общий секрет для подписи запросов между серверами
  kk: { url: env.KK_URL || '', secret: env.KK_SECRET || '', city: env.KK_CITY || 'Tashkent' },
  devUserId: env.DEV_USER_ID ? Number(env.DEV_USER_ID) : null,
  // Правила продукта (У8: пороги в конфиге, а не в коде экранов)
  rules: {
    trashDays: 30,
    undoSeconds: 5,
    briefMinutesBefore: 60,
    earlyMeetingHour: 10,     // встречи раньше — шпаргалка накануне вечером
    afterMeetingHours: 2,
    staleFactDays: { size: 365, default: 730 },
    pauseFactor: 2,           // «давно не на связи» = пауза вдвое длиннее обычной
    quietFrom: 22, quietTo: 8,
    digestHour: 10,
    holidayLeadDays: 3,
  },
};
