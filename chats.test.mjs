// Движок чата на поддельных моделях, экране и сайтах
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import { createChats } from './chats.mjs';
import { createPacks } from './packs.mjs';
import { createUsage } from './usage.mjs';
import { familyKey, buildScores } from './ranking.mjs';
import { checkFolder, findApp, isTerminal } from './work.mjs';
import { isPrivate, readPage } from './web.mjs';

process.env.RAFFERTY_LANG = 'ru';
const dir = fs.realpathSync(fs.mkdtempSync(path.join(import.meta.dirname, '.test-')));
test.after(() => fs.rmSync(dir, { recursive: true, force: true }));
const call = (name, args) => ({ role: 'assistant', content: '', tool_calls: [{ id: crypto.randomUUID(), type: 'function', function: { name, arguments: JSON.stringify(args) } }] });
const many = (...l) => ({ role: 'assistant', content: '', tool_calls: l.flatMap((x) => x.tool_calls) });
const say = (content) => ({ role: 'assistant', content });

function setup(script, { screen, dataDir = fs.mkdtempSync(path.join(dir, 'd-')), web } = {}) {
  const project = fs.mkdtempSync(path.join(dir, 'p-'));
  const seen = [];
  const readJson = (n, d) => { try { return JSON.parse(fs.readFileSync(path.join(dataDir, n), 'utf8')); } catch { return d; } };
  const chats = createChats({
    dataDir, readJson, writeJson: (n, v) => fs.writeFileSync(path.join(dataDir, n), JSON.stringify(v)), images: {}, makeScreen: screen, workRoot: path.join(dir, 'work'), web,
    think: async (o) => { seen.push(structuredClone({ messages: o.messages, tools: o.tools.map((t) => t.function.name), need: o.need })); let m = script.shift(); if (typeof m === 'function') m = await m(o); m ||= say('готово'); if (m.content) o.onText?.(m.content); return { message: m, via: 'test/model', ms: 5, tokens: { in: 100, out: 10 } }; },
  });
  const req = async (method, url, body) => { let out; const hit = await chats.handle({ method }, {}, url, { send: (r, c, v) => { out = v; }, readBody: async () => body }); assert.ok(hit, url); return out; };
  const until = async (id, f) => { for (let i = 0; i < 500; i++) { const c = chats.get(id); if (f(c)) return c; await new Promise((r) => setTimeout(r, 12)); } throw new Error(`не дождались, статус ${chats.get(id)?.status}`); };
  const idle = (id) => until(id, (c) => c.status === 'idle');
  const send = async (b) => (await req('POST', '/api/send', b)).chat;
  const reply = async (id, decision, text) => { const c = await until(id, (x) => x.pending); await req('POST', `/api/chats/${id}/answer`, { n: c.pending.n, decision, text }); };
  return { chats, project, seen, req, until, idle, send, reply, dataDir };
}

test('обычный вопрос: один ход, инструменты не включаются, чат сохраняется и переживает перезапуск', async () => {
  const s = setup([say('Привет!')]);
  const id = await s.send({ text: 'привет' });
  const c = await s.idle(id);
  assert.deepEqual(c.log.map((i) => [i.type, i.text]), [['user', 'привет'], ['text', 'Привет!']]);
  assert.equal(s.seen.length, 1);
  assert.ok(s.seen[0].tools.includes('web_search') && !s.seen[0].tools.includes('run_command') && !s.seen[0].tools.includes('computer'));
  const again = setup([say('помню')], { dataDir: s.dataDir });
  await again.send({ chat: id, text: 'ещё' });
  await again.idle(id);
  assert.deepEqual(again.seen[0].messages.slice(1).map((m) => m.content), ['привет', 'Привет!', 'ещё']);
});
test('правки ждут разрешения, отказ ничего не меняет, отмена возвращает файлы', async () => {
  const s = setup([call('use_files', {}), call('write_file', { path: 'a.txt', content: 'новое' }), call('write_file', { path: 'a.txt', content: 'новое' }), call('write_file', { path: 'sub/b.txt', content: 'б' })]);
  const a = path.join(s.project, 'a.txt');
  fs.writeFileSync(a, 'старое');
  const id = await s.send({ text: 'x', folder: s.project });
  await s.reply(id, 'no');
  await s.until(id, (c) => c.pending);
  assert.equal(fs.readFileSync(a, 'utf8'), 'старое');
  await s.reply(id, 'all');
  await s.idle(id);
  assert.equal(fs.readFileSync(a, 'utf8'), 'новое');
  assert.ok(fs.existsSync(path.join(s.project, 'sub/b.txt')));
  await s.req('POST', `/api/chats/${id}/undo`, {});
  assert.equal(fs.readFileSync(a, 'utf8'), 'старое');
  assert.ok(!fs.existsSync(path.join(s.project, 'sub/b.txt')));
});
test('без выбранной папки у чата своя, создаётся только при записи', async () => {
  const s = setup([call('list_files', { path: '.' }), call('write_file', { path: '../../вне.txt', content: 'внутри' })]);
  const id = await s.send({ text: 'Сделай сайт', mode: 'edits' });
  const c = await s.idle(id);
  assert.ok(c.work.startsWith(path.join(dir, 'work')));
  assert.ok(!fs.existsSync(path.join(dir, 'вне.txt')) && !fs.existsSync(path.join(dir, 'work', 'вне.txt')));
});
test('за пределы папки не выйти: ни через .., ни через ссылку, ни по полному пути', async () => {
  const s = setup([call('read_file', { path: '../secret.txt' }), call('read_file', { path: 'link/secret.txt' }), call('write_file', { path: path.join(dir, 'x.txt'), content: '1' })]);
  fs.writeFileSync(path.join(dir, 'secret.txt'), 'секрет');
  fs.symlinkSync(dir, path.join(s.project, 'link'), 'junction');
  const id = await s.send({ text: 'x', folder: s.project, mode: 'all' });
  const c = await s.idle(id);
  assert.equal(c.log.filter((i) => i.state === 'failed').length, 3);
  assert.ok(!JSON.stringify(s.seen).includes('секрет') && !fs.existsSync(path.join(dir, 'x.txt')));
});
test('системные папки и корень диска не открываются', () => {
  for (const f of [process.env.SystemRoot, 'C:\\', process.env.USERPROFILE, '', path.join(dir, 'нет')]) assert.throws(() => checkFolder(f));
});
test('опасная команда спрашивает даже в режиме «всё разрешено»', async () => {
  const s = setup([call('run_command', { command: 'Write-Output привет', why: 'печать' }), call('run_command', { command: 'Write-Output второй; exit 3', why: 'печать' }), call('run_command', { command: 'Remove-Item a.txt', why: 'удаление' })]);
  fs.writeFileSync(path.join(s.project, 'a.txt'), '1');
  const id = await s.send({ text: 'x', folder: s.project, mode: 'all' });
  const c = await s.until(id, (x) => x.pending);
  assert.equal(c.log.at(-1).canAll, false);
  assert.match(s.seen[1].messages.at(-1).content, /Exit code: 0\s+привет/);
  assert.match(s.seen[2].messages.at(-1).content, /Exit code: 3/);
  await s.reply(id, 'no');
  await s.idle(id);
  assert.ok(fs.existsSync(path.join(s.project, 'a.txt')));
});
test('«Стоп» прерывает команду, после него разговор продолжается', async () => {
  const s = setup([call('run_command', { command: 'Start-Sleep 60', why: 'сон' })]);
  const id = await s.send({ text: 'x', folder: s.project, mode: 'all' });
  await s.until(id, (c) => c.log.at(-1).tool === 'run_command' && c.log.at(-1).state === 'run');
  await new Promise((r) => setTimeout(r, 400));
  const began = Date.now();
  await s.req('POST', `/api/chats/${id}/stop`, {});
  await s.idle(id);
  assert.ok(Date.now() - began < 5000);
  await s.send({ chat: id, text: 'дальше' });
  await s.idle(id);
  const m = s.seen.at(-1).messages;
  assert.deepEqual(m.filter((x) => x.role === 'tool').map((x) => x.tool_call_id), m.flatMap((x) => x.tool_calls || []).map((x) => x.id));
});
test('фоновая команда живёт, её вывод виден, её можно остановить', async () => {
  let cid;
  const s = setup([call('run_command', { command: 'Write-Output старт; Start-Sleep 40', why: 'сервер', background: true }), (o) => { cid = /id: (\w+)/.exec(o.messages.at(-1).content)[1]; assert.match(o.messages.at(-1).content, /Still running[\s\S]*старт/); return call('command_output', { id: cid, stop: true }); }]);
  const id = await s.send({ text: 'x', folder: s.project, mode: 'all' });
  await s.idle(id);
  assert.match(s.seen[2].messages.at(-1).content, /Exit code/);
});
test('компьютер: одно разрешение, пачка действий за ход, понятные ошибки программ', async () => {
  const done = [];
  const state = { ok: true, window: 'Блокнот', width: 1920, height: 1080, image: 'QUJD', text: 'Без имени', windows: ['5|Блокнот', '7|Почта'], elements: [{ type: 'Button', name: 'Файл', x: 50, y: 20 }] };
  const screen = () => ({ closed: false, close() {}, async send(c) { done.push(c); return c.do === 'apps' ? { ok: true, apps: [{ name: 'Paint', id: 'paint!app' }, { name: 'Windows PowerShell', id: 'x\\powershell.exe' }] } : { ...state, done: c.actions?.length }; } });
  const act = (...actions) => call('computer', { actions, what: 'дело' });
  const s = setup([call('use_computer', {}), act({ type: 'open', target: 'паинт' }, { type: 'click', element: 0 }, { type: 'click', x: 500, y: 500 }, { type: 'type', text: 'привет' }, { type: 'focus', target: '1' }), act({ type: 'open', target: 'powershell' }), act({ type: 'open', target: 'Фотошоп' }), act({ type: 'click', element: 99 })], { screen });
  const signals = [];
  s.chats.events.on('screen', (on) => signals.push(on));
  const id = await s.send({ text: 'открой' });
  await s.until(id, (c) => c.pending);
  assert.equal(done.length, 0);
  await s.reply(id, 'yes');
  await s.idle(id);
  assert.deepEqual(done.find((c) => c.do === 'act').actions, [{ do: 'launch', app: 'paint!app' }, { do: 'click', x: 50, y: 20, double: false, button: 'left' }, { do: 'click', x: 960, y: 540, double: false, button: 'left' }, { do: 'type', text: 'привет' }, { do: 'focus', handle: '7' }]);
  const out = s.seen.map((x) => x.messages.findLast((m) => m.role === 'tool')?.content || '');
  assert.match(out[3], /use_files/);
  assert.match(out[4], /no program "Фотошоп"/);
  assert.match(out[5], /does not exist/);
  assert.equal(s.seen[2].need, 'screen');
  assert.ok(JSON.stringify(s.seen[2].messages).includes('QUJD'));
  assert.deepEqual(signals, [true, false]);
  assert.ok(!fs.readFileSync(path.join(s.dataDir, 'chats', `${id}.json`), 'utf8').includes('image_url'));
});
test('понятная просьба включает инструменты сразу, разрешение на экран одно за ответ', async () => {
  const state = { ok: true, window: 'Блокнот', width: 100, height: 100, text: '', windows: [], elements: [] };
  const s = setup([call('computer', { actions: [], what: 'смотрю' }), call('computer', { actions: [], what: 'ещё' })], { screen: () => ({ close() {}, send: async () => state }) });
  const id = await s.send({ text: 'Открой блокнот' });
  assert.equal(s.seen[0].need, 'screen');
  assert.ok(s.seen[0].tools.includes('computer'));
  await s.reply(id, 'yes');
  const c = await s.idle(id);
  assert.equal(c.log.filter((i) => i.tool === 'computer' && i.state === 'done').length, 2);
  const f = setup([]);
  await f.idle(await f.send({ text: 'Напиши скрипт на python' }));
  assert.ok(f.seen[0].tools.includes('run_command') && !f.seen[0].tools.includes('computer'));
  const p = setup([]);
  await p.idle(await p.send({ text: 'Почему небо голубое?' }));
  assert.equal(p.seen[0].need, '');
});
test('поиск идёт параллельно, после чужих страниц память спрашивает разрешение', async () => {
  let now = 0; let peak = 0;
  const web = { searchWeb: async (q) => { peak = Math.max(peak, ++now); await new Promise((r) => setTimeout(r, 40)); now--; return [{ title: q, url: 'https://e.com', text: 't' }]; } };
  const s = setup([many(call('web_search', { query: 'а' }), call('web_search', { query: 'б' })), call('remember', { text: 'запомни это' })], { web });
  const id = await s.send({ text: 'найди', mode: 'all' });
  await s.reply(id, 'no');
  await s.idle(id);
  assert.equal(peak, 2);
  assert.deepEqual(await s.req('GET', '/api/memory'), []);
  const t = setup([call('remember', { text: 'Зовут Аня' })]);
  await t.idle(await t.send({ text: 'запомни' }));
  await t.idle(await t.send({ text: 'как меня зовут' }));
  assert.match(t.seen.at(-1).messages[0].content, /Зовут Аня/);
});
test('сообщение вдогонку доходит до модели на следующем шаге', async () => {
  let id;
  const s = setup([call('list_files', { path: '.' }), async () => { while (!id) await new Promise((r) => setTimeout(r, 2)); await s.send({ chat: id, text: 'и ещё вот это' }); return say('понял'); }, say('учёл')]);
  id = await s.send({ text: 'x', folder: s.project });
  const c = await s.idle(id);
  assert.equal(s.seen.at(-1).messages.at(-1).content, 'и ещё вот это');
  assert.equal(c.log.at(-1).text, 'учёл');
});
test('проекты: общие указания и папка, закрепление, поиск, повтор с правкой', async () => {
  const s = setup([say('раз'), say('два')]);
  const p = await s.req('POST', '/api/projects', { name: 'Сайт', folder: s.project, instructions: 'Пиши кратко' });
  const id = await s.send({ text: 'первый вопрос', project: p.id });
  await s.idle(id);
  assert.match(s.seen[0].messages[0].content, /Пиши кратко/);
  assert.ok(s.seen[0].tools.includes('run_command'));
  await s.req('PATCH', `/api/chats/${id}`, { pinned: true, title: 'Новое имя' });
  const l = await s.req('GET', '/api/chats');
  assert.deepEqual([l.chats[0].pinned, l.chats[0].title, l.projects[0].name], [true, 'Новое имя', 'Сайт']);
  assert.equal((await s.req('POST', '/api/find', { text: 'ПЕРВЫЙ' }))[0].id, id);
  await s.req('POST', `/api/chats/${id}/retry`, { n: 0, text: 'другой вопрос' });
  const c = await s.idle(id);
  assert.deepEqual(c.log.map((i) => i.text), ['другой вопрос', 'два']);
  assert.deepEqual(s.seen[1].messages.slice(1).map((m) => m.content), ['другой вопрос']);
});
test('длинная переписка сжимается, но вызовы и ответы остаются парами', async () => {
  const s = setup(Array.from({ length: 14 }, () => call('read_file', { path: 'big.txt' })));
  fs.writeFileSync(path.join(s.project, 'big.txt'), 'слово '.repeat(6000));
  await s.idle(await s.send({ text: 'читай', folder: s.project }));
  for (const { messages: m } of s.seen) { assert.ok(JSON.stringify(m).length < 190_000); assert.deepEqual(m.filter((x) => x.role === 'tool').map((x) => x.tool_call_id), m.flatMap((x) => x.tool_calls || []).map((x) => x.id)); }
});
test('расход считается по моделям и чатам', () => {
  const u = createUsage({ readJson: (n, d) => d, writeJson: () => {} });
  u.add({ provider: 'a', model: 'm', chat: 'c1', usage: { prompt_tokens: 100, completion_tokens: 20 } });
  assert.equal(u.add({ provider: 'b', model: 'k', chat: 'c1', input: 'x'.repeat(330), output: 'y' }).exact, false);
  const r = u.report();
  assert.deepEqual([r.models[0].id, r.models[0].in, r.chats[0].n, r.days.at(-1).n], ['a/m', 100, 2, 2]);
  u.flush();
});
test('адреса домашней сети закрыты, программы находятся по обиходным именам', async () => {
  for (const ip of ['127.0.0.1', '10.1.2.3', '192.168.0.1', '172.20.0.1', '169.254.169.254', '::1', 'fd00::1', '::ffff:127.0.0.1', '0.0.0.0']) assert.ok(isPrivate(ip), ip);
  assert.ok(!isPrivate('8.8.8.8'));
  await assert.rejects(readPage('http://localhost:1/', new AbortController().signal), /local network/);
  const apps = [{ name: 'Notepad', id: 'n' }, { name: 'Проводник', id: 'e' }, { name: 'Telegram Desktop', id: 't' }];
  assert.deepEqual(['блокнот', 'explorer', 'Телеграм'].map((q) => findApp(apps, q).app?.id), ['n', 'e', 't']);
  assert.ok(isTerminal('', 'cmd') && !isTerminal('n', 'Notepad'));
});
test('набор докачивается после паузы, порченый файл не принимается', async () => {
  const data = crypto.randomBytes(600_000);
  const sha = crypto.createHash('sha256').update(data).digest('hex');
  const ranges = [];
  const site = http.createServer((q, r) => { const from = Number(q.headers.range?.match(/\d+/)?.[0] || 0); ranges.push(from); r.writeHead(from ? 206 : 200, { 'content-length': data.length - from }); r.write(data.subarray(from, from + 200_000)); setTimeout(() => r.end(data.subarray(from + 200_000)), 300); });
  await new Promise((ok) => site.listen(0, '127.0.0.1', ok));
  const root = fs.mkdtempSync(path.join(dir, 'packs-'));
  const packs = createPacks(root, { a: { title: 'A', note: '', files: [{ url: `http://127.0.0.1:${site.address().port}/f`, to: 'm/a.bin', mb: 0.6, sha }] } });
  const job = packs.start('a');
  while (!fs.existsSync(path.join(root, 'm/a.bin.part')) || !fs.statSync(path.join(root, 'm/a.bin.part')).size) await new Promise((r) => setTimeout(r, 10));
  packs.pause('a');
  await job;
  assert.equal(packs.ready('a'), false);
  await packs.start('a');
  assert.ok(packs.ready('a') && ranges[1] > 0);
  assert.deepEqual(fs.readFileSync(path.join(root, 'm/a.bin')), data);
  site.close(); site.closeAllConnections();
});
test('одинаковые модели разных сервисов сходятся, сильная оценена выше', () => {
  assert.equal(familyKey('z-ai/glm-5.3:free'), familyKey('@cf/zai-org/glm-5.3'));
  assert.equal(familyKey('nvidia/nemotron-3-ultra-550b-a55b:free'), 'nemotron-3-ultra');
  assert.notEqual(familyKey('gemma-4-31b-it'), familyKey('gemma-4-26b-a4b-it'));
  const s = new Map(buildScores([{ id: 'a/big', benchmarks: { artificial_analysis: { intelligence_index: 50 } } }, { id: 'a/none' }]));
  assert.deepEqual([s.get('big').mind, s.get('none').mind], [50, 0]);
});
test('Word и Excel превращаются в текст, испорченный документ объясняется словами', async () => {
  const { readDoc } = await import('./docs.mjs');
  const zlib = await import('node:zlib');
  const zip = (files) => {
    const local = []; const central = []; let at = 0;
    for (const [name, text] of Object.entries(files)) {
      const data = zlib.deflateRawSync(Buffer.from(text)); const n = Buffer.from(name);
      const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(8, 8); h.writeUInt32LE(data.length, 18); h.writeUInt16LE(n.length, 26);
      const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(8, 10); c.writeUInt32LE(data.length, 20); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(at, 42);
      local.push(h, n, data); central.push(c, n); at += 30 + n.length + data.length;
    }
    const dirs = Buffer.concat(central); const e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(Object.keys(files).length, 10); e.writeUInt32LE(at, 16);
    return Buffer.concat([...local, dirs, e]);
  };
  assert.equal(await readDoc('a.docx', zip({ 'word/document.xml': '<w:p><w:t>Счёт &amp; акт</w:t></w:p><w:tbl><w:tr><w:tc><w:p><w:t>Цена</w:t></w:p></w:tc><w:tc><w:p><w:t>100</w:t></w:p></w:tc></w:tr></w:tbl>' })), 'Счёт & акт\nЦена\t100');
  assert.equal(await readDoc('a.xlsx', zip({ 'xl/workbook.xml': '<sheet name="Лист" sheetId="1"/>', 'xl/sharedStrings.xml': '<si><t>Чай</t></si>', 'xl/worksheets/sheet1.xml': '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1"><v>7</v></c></row>' })), '## Лист\nЧай\t\t7');
  await assert.rejects(readDoc('a.docx', Buffer.from('мусор')), /повреждён/);
  await assert.rejects(readDoc('a.pdf', Buffer.from('мусор')), /PDF/);
});
