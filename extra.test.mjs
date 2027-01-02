// Документы, расписание, проверка второй моделью, браузер, телефон, видео
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import zlib from 'node:zlib';
import net from 'node:net';
import crypto from 'node:crypto';
import { createChats } from './chats.mjs';
import { docx, xlsx, pptx, html } from './office.mjs';
import { readDoc } from './docs.mjs';
import { checkWhen, createSchedule, nextRun, whenText } from './schedule.mjs';
import { createPhone } from './phone.mjs';
import { createVideos } from './video.mjs';
import { sentences } from './public/voice.js';
import { createDiscord, createStory } from './desktop/discord.mjs';

process.env.RAFFERTY_LANG = 'ru';
const dir = fs.realpathSync(fs.mkdtempSync(path.join(import.meta.dirname, '.test-')));
test.after(() => fs.rmSync(dir, { recursive: true, force: true }));
const call = (name, args) => ({ role: 'assistant', content: '', tool_calls: [{ id: crypto.randomUUID(), type: 'function', function: { name, arguments: JSON.stringify(args) } }] });
const say = (content) => ({ role: 'assistant', content });
const inflate = (zip, name) => { const at = zip.indexOf(name); return zlib.inflateRawSync(zip.subarray(at + name.length, at + name.length + zip.readUInt32LE(at - 12))).toString(); };
const store = () => { const d = fs.mkdtempSync(path.join(dir, 'd-')); return { dataDir: d, readJson: (n, x) => { try { return JSON.parse(fs.readFileSync(path.join(d, n), 'utf8')); } catch { return x; } }, writeJson: (n, v) => fs.writeFileSync(path.join(d, n), JSON.stringify(v)) }; };
function setup(script, more = {}) {
  const seen = []; const s = store();
  const chats = createChats({ ...s, images: {}, workRoot: path.join(dir, `w-${crypto.randomUUID()}`), browser: () => null, print: () => null, ...more,
    think: async (o) => { seen.push({ ...structuredClone({ messages: o.messages, tools: o.tools.map((t) => t.function.name) }), kind: o.kind, model: o.model, avoid: o.avoid }); const m = script.shift() || say('готово'); if (m.content) o.onText?.(m.content); return { message: m, via: o.kind === 'check' ? 'other/checker' : 'test/model', ms: 5, tokens: { in: 1, out: 1 } }; } });
  const req = async (method, url, body) => { let out; assert.ok(await chats.handle({ method }, {}, url, { send: (r, c, v) => { out = v; }, readBody: async () => body }), url); return out; };
  const until = async (id, f) => { for (let i = 0; i < 400; i++) { const c = chats.get(id); if (f(c)) return c; await new Promise((r) => setTimeout(r, 10)); } throw new Error(`не дождались: ${chats.get(id)?.status}`); };
  const answer = async (id, decision, text) => { const c = await until(id, (x) => x.pending); const item = JSON.parse(JSON.stringify(c.log.find((i) => i.n === c.pending.n))); await req('POST', `/api/chats/${id}/answer`, { n: c.pending.n, decision, text }); return item; };
  return { chats, seen, req, until, answer, idle: (id) => until(id, (c) => c.status === 'idle'), send: async (b) => (await req('POST', '/api/send', b)).chat };
}

test('документы: созданное читается обратно, опасные формулы и разметка обезврежены', async () => {
  const word = await readDoc('a.docx', docx('# Заголовок\n\nТекст **жирный** & <тег>\n\n- один\n- два\n\n| А | Б |\n|---|---|\n| 1 | 2 |'));
  for (const x of ['Заголовок', 'жирный & <тег>', 'один', '2']) assert.ok(word.includes(x), x);
  const sheet = xlsx([{ name: 'Счёт/1', rows: [['Имя', 'Сумма'], ['Аня', 10.5], ['Код', '007'], ['Итог', '=SUM(B2:B2)'], ['Плохая', '=WEBSERVICE("http://x")']] }, { name: 'Счёт 1', rows: [['a']] }]);
  const text = await readDoc('a.xlsx', sheet);
  assert.ok(text.includes('007') && text.includes('10.5') && text.includes('=WEBSERVICE'));
  assert.ok((await readDoc('a.pptx', pptx([{ title: 'Привет', subtitle: 'мир' }, { title: 'Второй', bullets: ['пункт'] }]))).includes('пункт'));
  for (const [f, re] of [['30000', /s="5"><v>30000/], ['2.5', /s="3"><v>2.5/], ['15%', /s="6"><v>0.15/]]) assert.match(inflate(xlsx([{ name: 'a', rows: [['x'], [f]] }]), 'xl/worksheets/sheet1.xml'), re);
  assert.throws(() => xlsx([]), /sheet/); assert.throws(() => pptx([]), /slide/);
  assert.ok(!html('<script>alert(1)</script> [x](javascript:alert(1))', '</title><script>').includes('<script'));
});
test('make_document: файл в своей папке сразу, поверх чужого только с разрешения', async () => {
  const s = setup([call('make_document', { kind: 'word', name: '../../отчёт', text: '# Привет' }), say('готов')]);
  const id = await s.send({ text: 'сделай отчёт' });
  const c = await s.idle(id); const item = c.log.find((i) => i.file) || assert.fail(JSON.stringify(c.log));
  assert.ok(fs.existsSync(item.file.path) && item.file.path.startsWith(c.work));
  assert.equal(item.args.text, undefined);
  assert.equal(s.chats.madeFile(id, item.n).path, item.file.path);
  const folder = fs.mkdtempSync(path.join(dir, 'p-')); fs.writeFileSync(path.join(folder, 'a.docx'), 'старое');
  const t = setup([call('make_document', { kind: 'word', name: 'a', text: 'новое' }), say('ок')]);
  const id2 = await t.send({ text: 'x', folder });
  await t.answer(id2, 'no'); await t.idle(id2);
  assert.equal(fs.readFileSync(path.join(folder, 'a.docx'), 'utf8'), 'старое');
});
test('расписание: время, дни недели, опоздание, разовое выключается', () => {
  const mon = new Date(2026, 5, 1, 10, 0).getTime(); // понедельник
  const at = (w) => new Date(nextRun(w, mon));
  assert.equal(at({ kind: 'daily', at: '09:00' }).getDate(), 2);
  assert.equal(at({ kind: 'daily', at: '11:00' }).getDate(), 1);
  assert.equal(at({ kind: 'weekly', at: '09:00', days: [1] }).getDate(), 8);
  assert.equal(at({ kind: 'weekly', at: '09:00', days: [7] }).getDate(), 7);
  assert.throws(() => checkWhen({ kind: 'once', date: '2020-01-01', at: '10:00' }), /прошло/);
  assert.throws(() => checkWhen({ kind: 'interval', minutes: 1 }), /15 минут/);
  assert.equal(whenText({ kind: 'weekly', at: '09:00', days: [1, 5] }), 'пн, пт в 09:00');
  let now = mon; const runs = []; const s = store();
  const plan = createSchedule({ ...s, now: () => now, run: (t) => { runs.push(t.title); return 'chat'; } });
  plan.add({ title: 'утро', task: 'x', when: { kind: 'daily', at: '11:00' } });
  plan.tick(); assert.deepEqual(runs, []);
  now += 2 * 36e5; plan.tick(); plan.tick(); assert.deepEqual(runs, ['утро']);
  now += 3 * 864e5 + 20 * 36e5; plan.tick(); assert.equal(runs.length, 1); // сильно опоздали: ждём следующего раза
  plan.stop();
  const again = createSchedule({ ...s, now: () => now, run: () => 'c' }); assert.equal(again.list().length, 1); again.stop();
});
test('модель планирует только с разрешения, даже в режиме «без вопросов», дело идёт в новый чат', async () => {
  const s = setup([call('schedule', { action: 'add', title: 'Новости', task: 'Найди новости', when: { kind: 'daily', at: '09:00' } }), say('ок'), say('новости')]);
  const id = await s.send({ text: 'каждое утро новости', mode: 'all' });
  const item = await s.answer(id, 'yes'); assert.equal(item.plan.text, 'каждый день в 09:00'); assert.equal(item.canAll, false);
  await s.idle(id);
  const [t] = await s.req('GET', '/api/schedule'); assert.equal(t.title, 'Новости');
  const r = await s.req('POST', `/api/schedule/${t.id}/run`, {});
  const c = await s.idle(r.chat); assert.equal(c.title, 'Новости'); assert.equal(c.from, t.id);
});
test('«тщательно»: другая модель находит ошибку, ответ переписывается, проверка одна', async () => {
  const long = 'Столица Австралии это Сидней, крупнейший город страны и главный порт на побережье.';
  const s = setup([say(long), say('{"ok":false,"problems":["столица Канберра"]}'), say('Столица Австралии Канберра.')]);
  const id = await s.send({ text: 'столица Австралии?', effort: 'best' });
  const c = await s.idle(id);
  const texts = c.log.filter((i) => i.type === 'text').map((i) => i.text);
  assert.deepEqual(texts, ['Столица Австралии Канберра.']);
  assert.equal(s.seen[1].kind, 'check'); assert.equal(s.seen[1].avoid, 'test/model'); assert.equal(s.seen.length, 3);
  const f = setup([say(long)]); const id2 = await f.send({ text: 'x', effort: 'fast' }); await f.idle(id2);
  assert.equal(f.seen[0].model, 'auto/fast'); assert.equal(f.seen.length, 1);
  const bad = setup([say(long), say('не json')]); const id3 = await bad.send({ text: 'x', effort: 'best' });
  assert.ok((await bad.idle(id3)).log.some((i) => i.text === long));
});
test('браузер: рискованная кнопка всегда спрашивает, страница помечает чат', async () => {
  const acts = []; const page = { title: 'Магазин', url: 'https://shop.example/', host: 'shop.example', text: 'Товар', elements: [{ type: 'button', name: 'Оплатить заказ', value: '' }, { type: 'link', name: 'Каталог', value: '' }], problem: '' };
  const s = setup([call('use_browser', {}), call('browser', { actions: [{ type: 'click', element: 1 }], what: 'Открывает каталог' }), call('browser', { actions: [{ type: 'click', element: 0 }], what: 'Платит' }), say('ок')], { browser: () => ({ act: async (l) => { acts.push(...l); return page; } }) });
  const id = await s.send({ text: 'посмотри', mode: 'all' });
  const item = await s.answer(id, 'no'); assert.match(item.risk, /Оплатить заказ/); assert.equal(item.canAll, false);
  const c = await s.idle(id); assert.equal(acts.length, 1); assert.ok(c.tainted);
  const none = setup([say('x')]); const id2 = await none.send({ text: 'x' }); await none.idle(id2); assert.ok(!none.seen[0].tools.includes('use_browser'));
});
test('телефон: без кода не пускает, ключи закрыты, чужой адрес и сайт отклоняются', async () => {
  const hits = []; const s = store();
  const phone = createPhone({ ...s, port: 0, bind: '127.0.0.1', addresses: () => [{ name: 'Wi-Fi', ip: '127.0.0.1' }], handler: (req, res) => { hits.push([req.url, req.phone]); res.end('ok'); } });
  const st = await phone.set({ on: true }); const base = new URL(st.links[0].url);
  const get = (p, headers = {}, method = 'GET') => new Promise((ok, no) => http.request({ host: '127.0.0.1', port: base.port, path: p, method, headers }, (r) => { r.resume(); ok(r); }).on('error', no).end());
  assert.equal((await get('/')).statusCode, 401);
  assert.equal((await get('/?k=wrong')).statusCode, 403);
  const enter = await get(base.pathname + base.search); assert.equal(enter.statusCode, 200); // переадресация теряла вход при открытии из камеры
  const set = enter.headers['set-cookie'][0]; assert.match(set, /HttpOnly; SameSite=Lax/); const cookie = set.split(';')[0];
  assert.equal((await get('/api/chats', { cookie })).statusCode, 200);
  assert.equal((await get('/api/offline', { cookie })).statusCode, 200);
  for (const [m, p] of [['PUT', '/api/keys/groq'], ['POST', '/api/offline/place'], ['GET', '/api/phone'], ['POST', '/api/import']]) assert.equal((await get(p, { cookie }, m)).statusCode, 403, p);
  assert.equal((await get('/phone.webmanifest', { cookie })).statusCode, 200); assert.equal((await get('/phone.webmanifest')).statusCode, 401);
  assert.equal((await get('/api/send', { cookie, origin: 'http://evil.com' }, 'POST')).statusCode, 403);
  assert.equal((await get('/', { cookie, host: 'evil.com' })).statusCode, 403);
  assert.equal((await get('/', { cookie, origin: 'http://evil.com' })).statusCode, 403);
  assert.equal(hits.length, 2); assert.ok(hits.every((x) => x[1]));
  const fresh = await phone.set({ on: true, reset: true }); assert.notEqual(fresh.links[0].url, st.links[0].url);
  await phone.set({ on: false }); assert.equal(phone.state().on, false);
});
test('видео: ждёт готовности, сохраняет файл, не принимает чужое вместо видео', async () => {
  const mp4 = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypisom'), Buffer.alloc(40)]); let polls = 0; let body = mp4; let sent;
  const get = async (u, o) => (u.endsWith('/v1/videos') ? (sent = JSON.parse(o.body), Response.json({ video_id: 'v1' })) : u.includes('/agnesapi') ? Response.json(polls++ ? { status: 'completed', url: 'https://cdn.example/v.mp4' } : { status: 'processing', progress: 40 }) : new Response(body));
  const v = createVideos({ ...store(), getKey: () => ({ key: 'k' }), translate: async (x) => x, get }); const stages = [];
  const r = await v.make({ prompt: 'кот', seconds: 60 }, new AbortController().signal, (s, p) => stages.push([s, p]));
  assert.equal(sent.seconds, '12'); assert.deepEqual(stages[0], ['Снимаем', 0.4]); assert.ok(fs.existsSync(v.file(r.file))); assert.equal(v.file('../keys.json'), null);
  body = Buffer.from('<html>ошибка</html>'); await assert.rejects(v.make({ prompt: 'x' }, new AbortController().signal), /не видео/);
  assert.ok(v.remove(r.id)); assert.equal(v.list().length, 0);
});
test('Discord: показывает занятие без личного, закрывается, переживает перезапуск Discord', async () => {
  const name = `\\\\?\\pipe\\rafferty-test-${crypto.randomUUID()}`; const got = []; const conns = [];
  const frame = (op, o) => { const b = Buffer.from(JSON.stringify(o)); const h = Buffer.alloc(8); h.writeInt32LE(op, 0); h.writeInt32LE(b.length, 4); return Buffer.concat([h, b]); };
  const fake = net.createServer((c) => { conns.push(c); c.on('error', () => {}); c.on('data', (d) => { for (let at = 0; at < d.length;) { const n = d.readInt32LE(at + 4); const m = JSON.parse(d.subarray(at + 8, at + 8 + n)); got.push([d.readInt32LE(at), m]); if (m.client_id) { const r = frame(1, { cmd: 'DISPATCH', evt: 'READY' }); c.write(r.subarray(0, 5)); setTimeout(() => c.write(r.subarray(5)), 10); } at += 8 + n; } }); });
  await new Promise((r) => fake.listen(name + '-1', r)); // нулевой канал занят другой копией, берём следующий
  const story = createStory(); const d = createDiscord({ id: '123', pipe: (n) => `${name}-${n}`, gap: 30, retry: 60 });
  const until = async (f) => { for (let i = 0; i < 200 && !f(); i++) await new Promise((r) => setTimeout(r, 10)); assert.ok(f()); };
  story.take({ chat: 'a', meta: { status: 'working', title: 'Секретная тема', folder: 'C:/личное' } }); story.take({ chat: 'a', item: { type: 'step', tool: 'draw_image', args: { prompt: 'тайна' } } }); story.take({ chat: 'a', item: { type: 'text', text: 'личный ответ', via: 'nvidia/qwen/qwen4-35b-a3b' } });
  d.set(story.activity().show); d.turn(true);
  await until(() => got.length === 2);
  const a = got[1][1].args.activity; assert.equal(a.details, 'Рисует картинку'); assert.equal(a.state, 'Модель Qwen4 35B A3B'); assert.match(a.assets.large_image, /discord\/draw\.gif/);
  for (const f of [...fs.readFileSync(path.join(import.meta.dirname, 'desktop/discord.mjs'), 'utf8').match(/const SCENE = \{(.+?)\};/)[1].matchAll(/: '(\w+)'/g)].map((m) => m[1]).concat('idle', 'think')) assert.ok(fs.existsSync(path.join(import.meta.dirname, 'docs/discord', `${f}.gif`)), f); assert.ok(!/Секретн|тайна|личн/.test(JSON.stringify(got)));
  d.set(story.activity().show); await new Promise((r) => setTimeout(r, 60)); assert.equal(got.length, 2); // то же самое не шлём
  story.take({ chat: 'a', meta: { status: 'idle' } }); assert.ok(story.activity().idle);
  conns[0].destroy(); await until(() => got.length === 4); // сам подключился снова
  d.turn(false); await until(() => conns[1].destroyed); fake.close();
});
test('речь делится на предложения, незаконченное ждёт', () => {
  assert.deepEqual(sentences('Привет! Как дела', false), { out: ['Привет!'], at: 7 });
  assert.deepEqual(sentences(' Как **дела**', true).out, ['Как дела']);
  assert.deepEqual(sentences('Число 3.14 важно. Да.', true).out, ['Число 3.14 важно.', 'Да.']);
});
