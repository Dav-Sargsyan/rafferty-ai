// Ищет русские тексты без английского перевода: node --expose-internals lang-check.cjs
// Разбирает код разборщиком, который уже есть внутри Node. Печатает JSON {miss, unused, places}
const acorn = require('internal/deps/acorn/acorn/dist/acorn');
const walk = require('internal/deps/acorn/acorn-walk/dist/walk');
const fs = require('fs');
const path = require('path');

const RU = /[А-яЁё]/;
const FILES = ['app', 'chat', 'plans', 'voice', 'md'].map((f) => `public/${f}.js`).concat(['server', 'providers', 'chats', 'docs', 'images', 'net', 'offline', 'packs', 'phone', 'schedule', 'video', 'web', 'work', 'team', 'office', 'ranking', 'usage', 'lang', 'desktop/main', 'desktop/browser', 'desktop/updater', 'desktop/discord'].map((f) => `${f}.mjs`));
const read = (f) => fs.readFileSync(path.join(__dirname, f), 'utf8');
const SKIP = new Set(['Русский', 'Язык программы', 'пусто']); // переключатель языка понятен на обоих, «пусто» человек не видит
const keys = new Map();
const loose = []; // русский текст внутри функции, который забыли завернуть в tr

for (const m of read('public/index.html').matchAll(/>([^<>]*[А-яЁё][^<>]*)<|="([^"<>]*[А-яЁё][^"<>]*)"/g)) keys.set(m[1] ?? m[2], 'index.html');
for (const f of FILES) {
  walk.fullAncestor(acorn.parse(read(f), { ecmaVersion: 'latest', sourceType: 'module', locations: true }), (n, _, all) => {
    const up = all.at(-2);
    const text = n.type === 'Literal' && typeof n.value === 'string' && !n.regex && RU.test(n.value);
    const tpl = n.type === 'TemplateLiteral' && n.quasis.some((q) => RU.test(q.value.cooked));
    if ((!text && !tpl) || all.some((x) => x.type === 'CallExpression' && x.callee.name === 'trace')) return;
    const at = `${f}:${n.loc.start.line}`;
    const call = up.type === 'CallExpression' && (up.callee.name || up.callee.property?.name);
    if (call === 'plural') { keys.set(up.arguments.slice(1).map((x) => x.value).join('|'), at); return; }
    if (tpl) { if (up.type === 'TaggedTemplateExpression' && up.tag.name === 'tr') keys.set(n.quasis.reduce((s, q, i) => `${s}${i ? `{${i - 1}}` : ''}${q.value.cooked}`, ''), at); else loose.push(at); return; }
    if (SKIP.has(n.value) || (f === 'work.mjs' && call !== 'tr')) return; // в work.mjs это русские имена программ для поиска
    keys.set(n.value, at);
    if (call !== 'tr' && f.startsWith('public/')) loose.push(at);
  });
}
const en = JSON.parse(read('en.json'));
const holes = (s) => [...new Set(s.match(/\{\d\}/g) || [])].sort().join();
console.log(JSON.stringify({
  miss: [...keys].filter(([k]) => !en[k]).map(([k, at]) => `${at} ${k}`), loose,
  unused: Object.keys(en).filter((k) => !keys.has(k)),
  places: Object.entries(en).filter(([k, v]) => holes(k) !== holes(v) || RU.test(v)).map(([k]) => k),
}));
