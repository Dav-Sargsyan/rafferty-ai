// Кто отвечает: сильная против быстрой, закрытая страна и выход через прокси. Без интернета
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import net from 'node:net';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ai-route-'));
process.env.RAFFERTY_LANG = 'ru'; process.env.DATA_DIR = dir; process.env.OFFLINE_DIR = path.join(dir, 'offline'); process.env.AUTO_WAIT_MS = '100';
const row = (mind, code) => ({ name: '', mind, code, sees: false, tools: true, exact: true });
fs.writeFileSync(path.join(dir, 'scores.json'), JSON.stringify([['big-a', row(40, 1350)], ['big-b', row(36, 1320)], ['mid', row(26, 1250)], ['tiny', row(5, 1010)]]));
fs.writeFileSync(path.join(dir, 'net.json'), JSON.stringify({ mode: 'off' }));
const realFetch = globalThis.fetch;
const sse = (text) => new Response(`data: {"choices":[{"delta":{"content":"${text}"}}]}\n\ndata: [DONE]\n\n`, { headers: { 'content-type': 'text/event-stream' } });
const rest = (ms, signal) => new Promise((ok, no) => { const t = setTimeout(ok, ms); signal?.addEventListener('abort', () => { clearTimeout(t); no(new DOMException('x', 'AbortError')); }); });
const list = (...ids) => Response.json({ data: ids.map((id) => ({ id, isFree: true })) });
let act = {}; let asked = []; let outside = null; let google = () => list('models/gemini-3.8-flash');
globalThis.fetch = async (url, opt = {}) => {
  url = String(url); const { host } = new URL(url);
  if (host.startsWith('127.0.0.1')) return realFetch(url, opt);
  if (outside && host.endsWith('.test')) return outside(url, opt);
  if (opt.method === 'POST' && host === 'api.kilo.ai') { const { model } = JSON.parse(opt.body); asked.push(model); return act[model](opt); }
  if (host === 'api.kilo.ai') return list('x/big-a', 'x/big-b', 'x/mid', 'x/tiny');
  if (host === 'generativelanguage.googleapis.com') return google();
  return new Response('{}', { status: 503 });
};
const { server } = await import('./server.mjs');
const { judge } = await import('./judge.mjs');
const N = await import('./net.mjs');
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;
test.after(() => { server.close(); server.closeAllConnections(); fs.rmSync(dir, { recursive: true, force: true }); });
const call = async (u, body, method = 'POST') => { const r = await realFetch(`${base}${u}`, body ? { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {}); return { status: r.status, body: await r.json() }; };
const ask = async (text) => { asked = []; const t = Date.now(); const r = await realFetch(`${base}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model: 'auto', stream: true, messages: [{ role: 'user', content: text }] }) }); return { text: await r.text(), via: decodeURIComponent(r.headers.get('x-routed-via') || ''), ms: Date.now() - t }; };
const HARD = 'Реши уравнение и докажи, что других решений нет';

test('сложность вопроса: пустяк, обычный, задача, продолжение задачи', () => {
  const of = (...t) => judge(t.map((content) => ({ role: 'user', content }))).level;
  for (const t of ['привет', 'спасибо!', 'переведи слово dog', 'столица Перу', 'hi']) assert.equal(of(t), 0, t);
  for (const t of ['посоветуй фильм на вечер', 'почему небо голубое', 'как отстирать вино']) assert.equal(of(t), 1, t);
  for (const t of [HARD, 'напиши скрипт на питоне для сортировки файлов', 'сделай сайт для кофейни', 'проанализируй договор аренды', 'write a python function', 'x'.repeat(900)]) assert.equal(of(t), 2, t);
  assert.equal(of('напиши код змейки', 'не работает'), 2);
  assert.equal(of('напиши код змейки', 'спасибо'), 0);
  assert.equal(judge([{ role: 'user', content: 'исправь баг в функции' }]).code, true);
});
test('сложная задача: слабая начала раньше, но отвечает сильная', async () => {
  act = { 'x/big-a': async (o) => { await rest(330, o.signal); return sse('умно'); }, 'x/big-b': (o) => rest(5000, o.signal), 'x/mid': () => { throw new TypeError('fetch failed'); }, 'x/tiny': () => sse('глупо') };
  const r = await ask(HARD);
  assert.match(r.text, /умно/); assert.equal(r.via, 'kilo/x/big-a'); assert.ok(!asked.includes('x/tiny'));
});
test('ответ попроще придерживают ради сильной, но не бесконечно', async () => {
  const slow = (ms, text) => async (o) => { await rest(ms, o.signal); return sse(text); };
  act = { 'x/big-a': slow(400, 'умно'), 'x/big-b': () => new Response('{}', { status: 500 }), 'x/mid': slow(30, 'средне'), 'x/tiny': () => sse('глупо') };
  await realFetch(base + '/api/families'); // прогрев
  assert.match((await ask('докажи теорему Пифагора')).text, /умно|средне/);
  act['x/big-a'] = (o) => rest(9000, o.signal);
  const r = await ask('докажи теорему Виета'); assert.match(r.text, /средне/); assert.ok(r.ms < 1500);
});
test('сильные отказали: сразу отвечает слабая, без ожидания', async () => {
  const no = () => new Response('{}', { status: 500 });
  act = { 'x/big-a': no, 'x/big-b': no, 'x/mid': no, 'x/tiny': () => sse('как смогла') };
  const { chat } = (await call('/api/send', { text: HARD, model: 'auto' })).body;
  const t = Date.now(); let c;
  do { await new Promise((r) => setTimeout(r, 30)); c = (await call(`/api/chats/${chat}`)).body; } while (c.status !== 'idle' && Date.now() - t < 5000);
  const last = c.log.findLast((i) => i.type === 'text');
  assert.equal(last.text, 'как смогла'); assert.equal(last.weak, true); assert.ok(Date.now() - t < 1500);
});
test('Google закрыт для страны: ключ сохраняется, виноватым не считается', async () => {
  google = () => Response.json([{ error: { code: 400, message: 'User location is not supported for the API use.', status: 'FAILED_PRECONDITION' } }], { status: 400 });
  const r = await call('/api/keys/google', { key: 'AIza-test-key' }, 'PUT');
  assert.deepEqual([r.status, r.body.closed, r.body.checked], [200, true, false]);
  const g = (await call('/api/state')).body.find((p) => p.id === 'google');
  assert.equal(g.closed, true); assert.match(g.error, /страны/); assert.deepEqual(g.models, []);
});
test('отказ по стране отличается от неверного ключа и нехватки прав', () => {
  assert.ok(N.closedHere('api.groq.com', 403, 'Access denied. Please check your network settings.'));
  assert.ok(N.closedHere('api.openai.com', 403, '{"error":{"code":"unsupported_country_region_territory","message":"Country, region, or territory not supported"}}'));
  assert.ok(N.closedHere('x', 403, 'This model is not available in your region'));
  assert.ok(!N.closedHere('api.groq.com', 401, 'Invalid API Key')); assert.ok(!N.closedHere('x', 403, 'Forbidden')); assert.ok(!N.closedHere('x', 400, 'Unsupported parameter: tools'));
});
test('адрес прокси: свой, из Windows и из автонастройки', () => {
  const id = (p) => p && `${p.kind} ${p.host} ${p.port}`;
  assert.equal(id(N.parseProxy('127.0.0.1:10809')), 'http 127.0.0.1 10809');
  assert.equal(id(N.parseProxy('socks5://u:p%40@h.io:1080')), 'socks h.io 1080'); assert.equal(N.parseProxy('socks5://u:p%40@h.io').pass, 'p@');
  assert.equal(id(N.parseWindows('http=127.0.0.1:1;https=127.0.0.1:2')), 'http 127.0.0.1 2'); assert.equal(id(N.parseWindows('socks=127.0.0.1:3')), 'socks 127.0.0.1 3');
  assert.equal(id(N.parsePac('PROXY 127.0.0.1:7890; DIRECT')), 'http 127.0.0.1 7890'); assert.equal(N.parsePac('DIRECT'), null); assert.equal(N.parseProxy('ftp://x'), null);
});

// Два настоящих прокси: любой сайт ведут на наш маленький сервер
const site = http.createServer(async (req, res) => { let b = ''; for await (const c of req) b += c; if (req.url === '/go') { res.writeHead(302, { location: '/end' }); return res.end(); } if (req.url === '/slow') { res.write('a'); return; } res.end(JSON.stringify({ host: req.headers.host, method: req.method, b, auth: req.headers.authorization })); });
await new Promise((r) => site.listen(0, '127.0.0.1', r));
const pipe = (s) => { const t = net.connect(site.address().port, '127.0.0.1'); s.pipe(t).pipe(s); t.on('error', () => s.destroy()); s.on('error', () => t.destroy()); s.on('close', () => t.destroy()); };
let passed = 0;
const web = net.createServer((s) => s.once('data', (d) => { passed++; if (!/proxy-authorization: basic dTpw/i.test(d)) return s.end('HTTP/1.1 407 No\r\n\r\n'); s.write('HTTP/1.1 200 OK\r\n\r\n'); pipe(s); }).on('error', () => {}));
const socks = net.createServer((s) => { s.on('error', () => {}); s.once('data', () => { s.write(Buffer.from([5, 0])); s.once('data', (d) => { passed++; assert.equal(d.toString('utf8', 5, 5 + d[4]), 'shut.test'); s.write(Buffer.from([5, 0, 0, 1, 0, 0, 0, 0, 0, 0])); pipe(s); }); }); });
await Promise.all([web, socks].map((x) => new Promise((r) => x.listen(0, '127.0.0.1', r))));
const wires = new Set(); for (const x of [web, socks]) x.on('connection', (s) => wires.add(s));
test.after(() => { for (const x of [site, web, socks]) x.close(); site.closeAllConnections(); for (const s of wires) s.destroy(); });

test('через HTTP и SOCKS5: запрос, тело, переадресация, остановка', async () => {
  for (const url of [`http://u:p@127.0.0.1:${web.address().port}`, `socks5://127.0.0.1:${socks.address().port}`]) {
    const px = N.parseProxy(url);
    const j = await (await N.fetchVia(px, 'http://shut.test/x', { method: 'POST', body: 'привет', headers: { authorization: 'Bearer k' } })).json();
    assert.deepEqual(j, { host: 'shut.test', method: 'POST', b: 'привет', auth: 'Bearer k' });
    assert.equal((await (await N.fetchVia(px, 'http://shut.test/go')).json()).method, 'GET');
    const c = new AbortController(); const r = await N.fetchVia(px, 'http://shut.test/slow', { signal: c.signal });
    setTimeout(() => c.abort(), 30); await assert.rejects(r.text());
  }
  await assert.rejects(N.fetchVia(N.parseProxy(`127.0.0.1:${web.address().port}`), 'http://shut.test/'), /логин и пароль/);
});
test('свой прокси включается только для закрытых сайтов и запоминает их', async () => {
  let saved; N.setupNet({ mode: 'own', url: `http://u:p@127.0.0.1:${web.address().port}` }, (c) => { saved = c; });
  let straight = 0;
  outside = (url) => { straight++; return /shut/.test(url) ? Response.json({ error: { message: 'User location is not supported for the API use.' } }, { status: 400 }) : Response.json({ ok: 1 }); };
  passed = 0;
  assert.equal((await (await N.get('http://open.test/')).json()).ok, 1); assert.equal(passed, 0);
  assert.equal((await (await N.get('http://shut.test/')).json()).host, 'shut.test'); assert.ok(saved.hosts['shut.test']);
  const n = straight; await N.get('http://shut.test/'); assert.equal(straight, n);
  assert.ok(!(await N.netState()).own.includes('u:p@'));
  N.setupNet({ mode: 'off' }, () => {}); outside = null;
});
