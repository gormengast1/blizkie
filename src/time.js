// Время в часовом поясе человека без библиотек
export function localParts(date, tz) {
  const f = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const p = Object.fromEntries(f.formatToParts(date).map(x => [x.type, x.value]));
  return { day: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour), minute: Number(p.minute), year: Number(p.year), month: Number(p.month), date: Number(p.day) };
}

// Смещение пояса в минутах для момента
function tzOffsetMin(date, tz) {
  const p = localParts(date, tz);
  const asUtc = Date.UTC(p.year, p.month - 1, p.date, p.hour, p.minute);
  return Math.round((asUtc - Math.floor(date.getTime() / 60000) * 60000) / 60000);
}

// Местные «YYYY-MM-DD HH:MM» → Date (UTC)
export function fromLocal(day, hhmm, tz) {
  const [y, m, d] = day.split('-').map(Number);
  const [h, mi] = (hhmm || '00:00').split(':').map(Number);
  const guess = new Date(Date.UTC(y, m - 1, d, h, mi));
  return new Date(guess.getTime() - tzOffsetMin(guess, tz) * 60000);
}

export function addDays(day, n) {
  const [y, m, d] = day.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return t.toISOString().slice(0, 10);
}

export function daysBetween(a, b) {
  const pa = a.split('-').map(Number), pb = b.split('-').map(Number);
  return Math.round((Date.UTC(pb[0], pb[1] - 1, pb[2]) - Date.UTC(pa[0], pa[1] - 1, pa[2])) / 86400000);
}

// Ближайшая дата для MM-DD (или YYYY-MM-DD) начиная с today
export function nextOccurrence(mmdd, today) {
  const md = mmdd.length > 5 ? mmdd.slice(5) : mmdd;
  const y = Number(today.slice(0, 4));
  let cand = `${y}-${md}`;
  if (cand < today) cand = `${y + 1}-${md}`;
  return cand;
}

const WD = ['воскресенье', 'понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота'];
const MON = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
export function humanDate(day, withWeekday = true) {
  const [y, m, d] = day.split('-').map(Number);
  const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  const s = `${d} ${MON[m - 1]}`;
  return withWeekday ? `${WD[wd][0].toUpperCase() + WD[wd].slice(1)}, ${s}` : s;
}
export { MON, WD };
