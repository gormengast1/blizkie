import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY,               -- Telegram user id
  first_name TEXT, username TEXT,
  lang TEXT NOT NULL DEFAULT 'ru',      -- ru | uz (латиница)
  tz TEXT NOT NULL DEFAULT 'Asia/Tashkent',
  digest_hour INTEGER NOT NULL DEFAULT 10,
  quiet_from INTEGER NOT NULL DEFAULT 22, quiet_to INTEGER NOT NULL DEFAULT 8,
  discreet INTEGER NOT NULL DEFAULT 1,  -- скромные уведомления
  notify_dates INTEGER NOT NULL DEFAULT 1, notify_pause INTEGER NOT NULL DEFAULT 1, notify_briefs INTEGER NOT NULL DEFAULT 1,
  holidays TEXT NOT NULL DEFAULT '["newyear","march8","navruz","ramazon","qurbon"]',
  pin_hash TEXT,
  onboarded INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS circles (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL, name TEXT NOT NULL, sort INTEGER NOT NULL,
  contact_every_days INTEGER            -- NULL = только даты
);
CREATE TABLE IF NOT EXISTS people (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  name TEXT NOT NULL, relation TEXT, color TEXT NOT NULL,
  circle_id INTEGER, contact_every_days INTEGER,
  birthday TEXT,                        -- MM-DD или YYYY-MM-DD
  last_contact_at TEXT,
  merged_into INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  deleted_at TEXT
);
CREATE TABLE IF NOT EXISTS facts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL, person_id INTEGER NOT NULL,
  category TEXT NOT NULL,               -- likes | never | size | food | gift_idea | date | work | influence | other
  value TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'said',  -- said | seen | self | form
  status TEXT NOT NULL DEFAULT 'active',-- draft | active | check | stale | note
  private INTEGER NOT NULL DEFAULT 0,   -- под PIN
  health INTEGER NOT NULL DEFAULT 0,    -- аллергии и «нельзя»: никогда в уведомления (У12)
  shaping INTEGER NOT NULL DEFAULT 0,   -- «это сформировало» → карта влияний
  record_id INTEGER, replaced_by INTEGER,
  check_after TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  deleted_at TEXT
);
CREATE TABLE IF NOT EXISTS fact_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  fact_id INTEGER NOT NULL, value TEXT NOT NULL, note TEXT,
  at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS records (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  kind TEXT NOT NULL DEFAULT 'text',    -- text | voice
  text TEXT, voice_file_id TEXT, duration INTEGER,
  status TEXT NOT NULL DEFAULT 'pending', -- pending | parsed | needs_answer | deferred | note | saved
  draft TEXT,                           -- JSON разбора до подтверждения
  question TEXT,                        -- что спросить у человека (две Дилнозы)
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  deleted_at TEXT
);
CREATE TABLE IF NOT EXISTS tasks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL, person_id INTEGER,
  title TEXT NOT NULL, due TEXT, done_at TEXT, record_id INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  deleted_at TEXT
);
CREATE TABLE IF NOT EXISTS meetings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL, person_id INTEGER NOT NULL,
  title TEXT, at TEXT NOT NULL, place TEXT,
  brief_sent INTEGER NOT NULL DEFAULT 0, after_sent INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  deleted_at TEXT
);
CREATE TABLE IF NOT EXISTS questionnaires (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  token TEXT NOT NULL UNIQUE,
  user_id INTEGER NOT NULL, person_id INTEGER,
  answers TEXT, answered_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS ai_usage (
  user_id INTEGER NOT NULL, day TEXT NOT NULL, count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, day)
);
CREATE TABLE IF NOT EXISTS sent_notifications (
  user_id INTEGER NOT NULL, day TEXT NOT NULL, kind TEXT NOT NULL, ref TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (user_id, day, kind, ref)
);
-- Кино: профиль человека (person_id) или самого пользователя (person_id IS NULL)
CREATE TABLE IF NOT EXISTS film_profiles (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL, person_id INTEGER,
  source TEXT NOT NULL,                 -- letterboxd | kinokubrik
  username TEXT, subject_telegram_id INTEGER,
  scopes TEXT NOT NULL DEFAULT '["ratings","watchlist","favorites"]',
  imported_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS film_items (
  profile_id INTEGER NOT NULL, title TEXT NOT NULL, year INTEGER, uri TEXT,
  rating REAL, liked INTEGER, watched INTEGER, watchlist INTEGER, rewatches INTEGER, last_watched TEXT, favorite INTEGER, added TEXT
);
CREATE INDEX IF NOT EXISTS film_items_profile ON film_items(profile_id);
CREATE TABLE IF NOT EXISTS film_invites (
  token TEXT PRIMARY KEY, user_id INTEGER NOT NULL, person_id INTEGER NOT NULL,
  subject_telegram_id INTEGER, accepted_at TEXT, revoked_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS facts_person ON facts(person_id);
CREATE INDEX IF NOT EXISTS people_user ON people(user_id);
CREATE INDEX IF NOT EXISTS records_user ON records(user_id);
`;

export function openDb(path) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  db.exec(SCHEMA);
  return db;
}

// Маленькие помощники
export const one = (db, sql, ...a) => db.prepare(sql).get(...a);
export const all = (db, sql, ...a) => db.prepare(sql).all(...a);
export const run = (db, sql, ...a) => db.prepare(sql).run(...a);

export function tx(db, fn) {
  db.exec('BEGIN');
  try { const r = fn(); db.exec('COMMIT'); return r; }
  catch (e) { db.exec('ROLLBACK'); throw e; }
}
