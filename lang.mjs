// Язык программы. Русский текст в коде и есть ключ словаря: tr('Новый чат') или tr`Осталось ${n}`.
// Английский берём из en.json. При первом запуске язык берётся из Windows, дальше хранится выбор человека.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const EN = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'en.json'), 'utf8'));
const known = (l) => (l === 'ru' || l === 'en' ? l : '');
let file = '';
let now = '';

// Язык самой Windows, а не формат дат: у русской системы бывает английский формат и наоборот
function windowsLang() {
  for (const [key, name] of [['HKCU\\Control Panel\\Desktop', 'PreferredUILanguages'], ['HKCU\\Control Panel\\Desktop\\MuiCached', 'MachinePreferredUILanguages']]) {
    try {
      const out = execFileSync('reg', ['query', key, '/v', name], { encoding: 'utf8', windowsHide: true, timeout: 4000, stdio: ['ignore', 'pipe', 'ignore'] });
      const hit = /REG_MULTI_SZ\s+([A-Za-z-]+)/.exec(out);
      if (hit) return /^ru/i.test(hit[1]) ? 'ru' : 'en';
    } catch { /* смотрим дальше */ }
  }
  return /^ru/i.test(Intl.DateTimeFormat().resolvedOptions().locale) ? 'ru' : 'en';
}

// used - программой уже пользовались до появления английского: язык под человеком не меняем
export function setupLang(dir, used = false) {
  file = path.join(dir, 'lang.json');
  let saved = '';
  try { saved = known(JSON.parse(fs.readFileSync(file, 'utf8')).lang); } catch { /* ещё не выбран */ }
  now = known(process.env.RAFFERTY_LANG) || saved || (used ? 'ru' : windowsLang());
  if (!saved && !process.env.RAFFERTY_LANG) setLang(now);
  return now;
}
export const lang = () => (now ||= known(process.env.RAFFERTY_LANG) || windowsLang());
export function setLang(l) {
  if (!known(l)) throw Object.assign(new Error(tr('Такого языка нет')), { http: 400 });
  now = l;
  if (file) fs.writeFileSync(file, JSON.stringify({ lang: l }));
}
export const locale = () => (lang() === 'en' ? 'en-GB' : 'ru');

const fill = (s, vals) => s.replace(/\{(\d)\}/g, (m, i) => (i in vals ? vals[i] : m));
export function tr(s, ...vals) {
  const key = Array.isArray(s) ? s.reduce((a, part, i) => `${a}{${i - 1}}${part}`) : s;
  return fill((lang() === 'en' && EN[key]) || key, vals);
}

// Страница получает язык и словарь отдельным файлом до своих скриптов
export const pageScript = () => `window.LANG=${JSON.stringify(lang())};window.EN=${lang() === 'en' ? JSON.stringify(EN).replace(/</g, '\\u003c') : '{}'};\n${fill.toString().replace(/^/, 'const fill=')};
window.tr=(s,...vals)=>{const key=Array.isArray(s)?s.reduce((a,part,i)=>a+'{'+(i-1)+'}'+part):s;return fill(window.EN[key]||key,vals);};
window.LOCALE=window.LANG==='en'?'en-GB':'ru';`;
export const pageHtml = (html) => (lang() === 'ru' ? html : html.replace('<html lang="ru">', '<html lang="en">')
  .replace(/>([^<>]*[А-яЁё][^<>]*)</g, (m, s) => `>${tr(s)}<`).replace(/="([^"<>]*[А-яЁё][^"<>]*)"/g, (m, s) => `="${tr(s)}"`));
