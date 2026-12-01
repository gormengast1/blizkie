// Напоминания. Правила (этап 3): не больше одного сообщения в день, кроме встреч,
// которые человек назначил сам; вопрос дня не приходит уведомлением; здоровье — никогда в уведомлениях.
import * as S from './store.js';
import { all, one, run } from './db.js';
import { config } from './config.js';
import { localParts, humanDate } from './time.js';
import { kb, webAppButton } from './telegram.js';
import { processRecord } from './records.js';
import { decline } from '../web/ru.js';

const inQuiet = (u, hour) => u.quiet_from > u.quiet_to ? (hour >= u.quiet_from || hour < u.quiet_to) : (hour >= u.quiet_from && hour < u.quiet_to);
function once(db, uid, day, kind, ref = '') {
  const r = run(db, 'INSERT OR IGNORE INTO sent_notifications (user_id, day, kind, ref) VALUES (?, ?, ?, ?)', uid, day, kind, String(ref));
  return r.changes > 0;
}

// Текст шпаргалки без здоровья (У12)
export function briefText(db, uid, meeting) {
  const b = S.brief(db, uid, meeting.person_id);
  const lines = [`Через час: ${(meeting.title || 'встреча').toLowerCase()} с ${decline(meeting.person, 'ins')}.`];
  if (b.ask[0]) lines.push(`Спросить: ${b.ask[0].value}`);
  const mind = b.mind.find(f => !f.health);
  if (mind) lines.push(`Учесть: ${mind.value}`);
  if (b.avoid[0]) lines.push(`Обходить: ${b.avoid[0].value}`);
  if (b.mind.some(f => f.health) || S.listFacts(db, uid, meeting.person_id).some(f => f.health)) lines.push('Есть «Нельзя» — посмотри в карточке');
  if (lines.length === 1) lines.push('Записей о нём пока мало. После встречи расскажи, что нового узнал');
  return lines.join('\n');
}

export async function tick(db, tg, now = new Date()) {
  const sent = [];
  for (const u of all(db, 'SELECT * FROM users')) {
    const { day, hour, minute } = localParts(now, u.tz);
    // 1. Шпаргалки и вопрос после встречи — исключение из правила «одно в день»
    if (u.notify_briefs) {
      for (const m of all(db, `SELECT m.*, p.name AS person FROM meetings m JOIN people p ON p.id = m.person_id WHERE m.user_id = ? AND m.deleted_at IS NULL AND (m.brief_sent = 0 OR m.after_sent = 0)`, u.id)) {
        const at = new Date(m.at).getTime();
        const mlocal = localParts(new Date(at), u.tz);
        const early = mlocal.hour < config.rules.earlyMeetingHour;
        const briefAt = early ? at - (mlocal.hour + 4) * 3600e3 : at - config.rules.briefMinutesBefore * 60e3; // ранние — накануне ~20:00
        if (!m.brief_sent && now.getTime() >= briefAt && now.getTime() < at) {
          await tg.send(u.id, briefText(db, u.id, m), kb([[webAppButton('Открыть шпаргалку', `#/brief/${m.id}`)]]));
          run(db, 'UPDATE meetings SET brief_sent = 1 WHERE id = ?', m.id); sent.push(['brief', u.id]);
        }
        if (!m.after_sent && now.getTime() >= at + config.rules.afterMeetingHours * 3600e3 && !inQuiet(u, hour)) {
          await tg.send(u.id, `Как прошло с ${decline(m.person, 'ins')}? Если узнал что-то новое — надиктуй, я запомню. Можно не отвечать`);
          run(db, 'UPDATE meetings SET after_sent = 1 WHERE id = ?', m.id); sent.push(['after', u.id]);
        }
      }
    }
    // 2. Сводка дня — одно сообщение в выбранный час
    if (hour === u.digest_hour && minute < 10 && !inQuiet(u, hour)) {
      const t = S.today(db, u.id, now);
      const parts = [];
      if (u.notify_dates) for (const d of t.dates.filter(d => d.in_days === 0 || d.in_days === config.rules.holidayLeadDays)) parts.push(d.in_days === 0 ? `Сегодня: ${d.title}` : `${humanDate(d.day)}: ${d.title}`);
      if (u.notify_pause && t.pause[0]) parts.push(`Давно не слышались с ${decline(t.pause[0].name, 'ins')}`);
      if (parts.length && once(db, u.id, day, 'digest')) {
        const text = u.discreet ? 'Есть что-то важное на сегодня — загляни' : parts.join('\n');
        await tg.send(u.id, text, kb([[webAppButton('Открыть «Сегодня»')]]));
        sent.push(['digest', u.id]);
      }
    }
  }
  return sent;
}

// Ночное обслуживание: свежесть фактов, корзина, отложенные разборы
export async function nightly(db, now = new Date()) {
  const day = now.toISOString().slice(0, 10);
  const stale = S.markStale(db, day);
  const purged = S.purgeExpired(db);
  let reparsed = 0;
  for (const r of all(db, "SELECT * FROM records WHERE status IN ('pending','deferred') AND text IS NOT NULL AND deleted_at IS NULL LIMIT 500")) {
    await processRecord(db, r.user_id, r).then(() => reparsed++).catch(() => {});
  }
  return { stale, purged, reparsed };
}

export function startScheduler(db, tg) {
  let lastNight = '';
  const loop = async () => {
    const now = new Date();
    try { await tick(db, tg, now); } catch (e) { console.error('tick', e.message); }
    const d = now.toISOString().slice(0, 10);
    if (now.getUTCHours() === 22 && lastNight !== d) { lastNight = d; nightly(db, now).catch(e => console.error('nightly', e.message)); } // 03:00 в Ташкенте
  };
  loop();
  return setInterval(loop, 60e3);
}
