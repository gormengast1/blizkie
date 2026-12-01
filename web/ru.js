// Склонение имён для текстов интерфейса и бота. Общий модуль для сервера и Mini App.
// Падежи: gen (кого: «день рождения Мадины»), dat (кому: «подарить Мадине»),
// acc (кого: «про Тимура»), ins (с кем: «с Тимуром»), pre (о ком: «о Нигоре»).
const HUSH = /[жшчщц]$/i, VELAR = /[гкхжшчщ]$/i;
const VOWEL = /[аеёиоуыэюя]$/i;
const FIXED = /^(мама|папа|бабушка|дедушка|сестра|брат)$/i;

function word(w, kase, isSurname = false) {
  const low = w.toLowerCase();
  if (isSurname) {
    if (/(ова|ева|ёва|ина|ына)$/.test(low)) return w.slice(0, -1) + ({ gen: 'ой', dat: 'ой', acc: 'у', ins: 'ой', pre: 'ой' }[kase]);
    if (/(ов|ев|ёв|ин|ын)$/.test(low)) return w + ({ gen: 'а', dat: 'у', acc: 'а', ins: 'ым', pre: 'е' }[kase]);
    return w;
  }
  if (/ия$/.test(low)) return w.slice(0, -1) + ({ gen: 'и', dat: 'и', acc: 'ю', ins: 'ей', pre: 'и' }[kase]);
  if (/а$/.test(low)) {
    const stem = w.slice(0, -1);
    return stem + ({ gen: VELAR.test(stem) ? 'и' : 'ы', dat: 'е', acc: 'у', ins: HUSH.test(stem) ? 'ей' : 'ой', pre: 'е' }[kase]);
  }
  if (/я$/.test(low)) return w.slice(0, -1) + ({ gen: 'и', dat: 'е', acc: 'ю', ins: 'ей', pre: 'е' }[kase]);
  if (/й$/.test(low)) return w.slice(0, -1) + ({ gen: 'я', dat: 'ю', acc: 'я', ins: 'ем', pre: 'е' }[kase]);
  if (/ь$/.test(low)) return w; // Любовь, Игорь — оставляем как есть, чтобы не ошибиться в роде
  if (VOWEL.test(low)) return w; // несклоняемые: Нигорахон-опа не трогаем, «Мухаммаду» и т.п.
  return w + ({ gen: 'а', dat: 'у', acc: 'а', ins: HUSH.test(low) ? 'ем' : 'ом', pre: 'е' }[kase]);
}

export function decline(name, kase) {
  if (!name || kase === 'nom') return name || '';
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1 && FIXED.test(parts[0])) {
    const lowerFirst = parts[0][0] === parts[0][0].toLowerCase();
    const r = word(parts[0], kase);
    return lowerFirst ? r : r;
  }
  return parts.map((p, i) => word(p, kase, i > 0)).join(' ');
}

// 1 факт, 2 факта, 5 фактов
export function plural(n, [one, few, many]) {
  const a = Math.abs(n) % 100, b = a % 10;
  return `${n} ${a > 10 && a < 20 ? many : b === 1 ? one : b >= 2 && b <= 4 ? few : many}`;
}
export function savedText(r) {
  const parts = [];
  if (r.facts?.length) parts.push(plural(r.facts.length, ['факт', 'факта', 'фактов']));
  if (r.tasks?.length) parts.push(plural(r.tasks.length, ['дело', 'дела', 'дел']));
  if (r.meeting) parts.push('встречу');
  if (r.birthday) parts.push('день рождения');
  return parts.length ? `Сохранил ${parts.join(', ')}` : 'Сохранил';
}
