// Дела по расписанию. Время местное, пропущенное из-за выключенного компьютера догоняем один раз
import crypto from 'node:crypto';
import { tr, lang, locale } from './lang.mjs';

const DAY = 864e5;
export function nextRun(w, from = Date.now()) {
  if (w.kind === 'interval') return from + w.minutes * 60_000;
  if (w.kind === 'once') { const t = new Date(`${w.date}T${w.at}`).getTime(); return t > from ? t : 0; }
  const [h, m] = w.at.split(':').map(Number);
  for (let i = 0; i < 8; i++) {
    const d = new Date(from); d.setDate(d.getDate() + i); d.setHours(h, m, 0, 0);
    // Дни недели: понедельник 1, воскресенье 7
    if (d.getTime() > from && (w.kind === 'daily' || w.days.includes(d.getDay() || 7))) return d.getTime();
  }
  return 0;
}
export function checkWhen(w = {}) {
  const bad = (m) => { throw Object.assign(new Error(m), { http: 400 }); };
  if (w.kind === 'interval') { const minutes = Math.round(Number(w.minutes)); if (!(minutes >= 15 && minutes <= 10_080)) bad(tr('Повторять можно не чаще раза в 15 минут')); return { kind: 'interval', minutes }; }
  if (!/^([01]?\d|2[0-3]):[0-5]\d$/.test(w.at || '')) bad(tr('Укажите время, например 09:00'));
  const at = w.at.padStart(5, '0');
  if (w.kind === 'once') { if (!/^\d{4}-\d{2}-\d{2}$/.test(w.date || '') || !nextRun({ kind: 'once', date: w.date, at })) bad(tr('Это время уже прошло')); return { kind: 'once', date: w.date, at }; }
  if (w.kind === 'weekly') { const days = [...new Set((w.days || []).map(Number))].filter((d) => d >= 1 && d <= 7).sort(); if (!days.length) bad(tr('Выберите дни недели')); return { kind: 'weekly', at, days }; }
  if (w.kind !== 'daily') bad(tr('Выберите, когда повторять'));
  return { kind: 'daily', at };
}
const NAMES = ['', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс'];
export const whenText = (w) => (w.kind === 'interval' ? (w.minutes % 60 ? tr`каждые ${w.minutes} мин` : w.minutes === 60 ? tr('каждый час') : tr`каждые ${w.minutes / 60} ч`) : w.kind === 'once' ? tr`${lang() === 'en' ? new Date(`${w.date}T12:00`).toLocaleDateString(locale(), { day: 'numeric', month: 'short', year: 'numeric' }) : w.date.split('-').reverse().join('.')} в ${w.at}` : w.kind === 'weekly' ? tr`${w.days.map((d) => tr(NAMES[d])).join(', ')} в ${w.at}` : tr`каждый день в ${w.at}`);

export function createSchedule({ readJson, writeJson, run, onChange = () => {}, now = Date.now }) {
  let list = readJson('schedule.json', []);
  const save = () => { writeJson('schedule.json', list); onChange(); };
  const get = (id) => { const t = list.find((x) => x.id === id); if (!t) throw Object.assign(new Error(tr('Такого дела нет')), { http: 404 }); return t; };
  function tick() {
    let changed = false;
    for (const t of list) {
      if (!t.on || !t.next || t.next > now()) continue;
      const late = now() - t.next;
      // Опоздали больше чем на полдня: ежедневное ждёт следующего раза, разовое всё равно выполняем
      if (late < DAY / 2 || (t.when.kind === 'once' && late < 7 * DAY)) { try { t.chat = run(t); t.last = now(); t.error = ''; } catch (e) { t.error = e.message; } }
      t.next = nextRun(t.when, now());
      if (!t.next) t.on = false;
      changed = true;
    }
    if (changed) save();
  }
  const timer = setInterval(tick, 15_000); timer.unref?.();
  return {
    tick, list: () => list.map((t) => ({ ...t, text: whenText(t.when) })),
    add(b) {
      const title = String(b.title || '').trim().slice(0, 80); const task = String(b.task || '').trim().slice(0, 6000);
      if (!title || !task) throw Object.assign(new Error(tr('Нужны название и задание')), { http: 400 });
      if (list.length >= 50) throw Object.assign(new Error(tr('Слишком много дел, удалите лишние')), { http: 400 });
      const when = checkWhen(b.when);
      const t = { id: crypto.randomUUID(), title, task, when, project: b.project || '', on: true, created: now(), next: nextRun(when, now()), last: 0, chat: '' };
      list = [t, ...list]; save();
      return { ...t, text: whenText(when) };
    },
    change(id, b) {
      const t = get(id);
      if (b.when) t.when = checkWhen(b.when);
      if (typeof b.title === 'string' && b.title.trim()) t.title = b.title.trim().slice(0, 80);
      if (typeof b.task === 'string' && b.task.trim()) t.task = b.task.trim().slice(0, 6000);
      if (typeof b.on === 'boolean') t.on = b.on;
      if (t.on) { t.next = nextRun(t.when, now()); if (!t.next) t.on = false; }
      save();
    },
    remove(id) { get(id); list = list.filter((t) => t.id !== id); save(); },
    now(id) { const t = get(id); t.chat = run(t); t.last = now(); save(); return t.chat; },
    stop: () => clearInterval(timer),
  };
}
