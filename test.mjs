// Проверка маршрутизации на поддельных провайдерах, без интернета: node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ai-test-'));
process.env.RAFFERTY_LANG = 'ru'; process.env.DATA_DIR = dir;
process.env.OFFLINE_DIR = path.join(dir, 'offline');
process.env.AUTO_WAIT_MS = '150';
const realFetch = globalThis.fetch;
const calls = [];
let rules = {};
const sse = (text) => new Response(`data: {"choices":[{"delta":{"role":"assistant"}}]}\n\ndata: {"choices":[{"delta":{"content":"${text}"}}]}\n\ndata: [DONE]\n\n`, { headers: { 'content-type': 'text/event-stream' } });
const list = (...ids) => Response.json({ data: ids.map((id) => ({ id })) });
globalThis.fetch = async (url, opt = {}) => {
  url = String(url);
  if (url.startsWith('http://127.0.0.1:') && url.includes(`:${port}/`)) return realFetch(url, opt);
  const host = new URL(url).host;
  if (opt.method === 'POST') { calls.push([host, JSON.parse(opt.body).model, opt.headers.authorization]); return (rules[host] || (() => new Response('{}', { status: 500 })))(opt); }
  if (host === 'api.groq.com') return opt.headers.authorization === 'Bearer good-key' ? list('openai/gpt-oss-120b', 'whisper-large-v3') : Response.json({ error: { message: 'Invalid API Key' } }, { status: 401 });
  if (host === 'api.kilo.ai') return Response.json({ data: [{ id: 'kilo-auto/free', isFree: true }, { id: 'openai/paid', isFree: false }] });
  if (host === 'text.pollinations.ai') return Response.json([{ name: 'openai-fast', tier: 'anonymous' }]);
  return new Response('{}', { status: 503 });
};
const { server } = await import('./server.mjs');
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;
const base = `http://127.0.0.1:${port}`;
test.after(() => { server.close(); server.closeAllConnections(); fs.rmSync(dir, { recursive: true, force: true }); });
const post = (body, headers = {}) => realFetch(`${base}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify({ messages: [{ role: 'user', content: 'x' }], stream: true, ...body }) });
const putKey = (id, key) => realFetch(`${base}/api/keys/${id}`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ key }) });
const get = async (id) => (await (await realFetch(`${base}/api/state`)).json()).find((p) => p.id === id);

test('неверный ключ не сохраняется и не портит рабочий', async () => {
  assert.equal((await putKey('groq', 'wrong-key')).status, 400);
  assert.equal((await get('groq')).ready, false);
  assert.equal((await putKey('groq', 'good-key')).status, 200);
  assert.equal((await putKey('groq', 'wrong-key')).status, 400);
  const g = await get('groq');
  assert.deepEqual([g.ready, g.keyHint, g.models], [true, '-key', ['openai/gpt-oss-120b']]);
  assert.ok(!JSON.stringify(g).includes('good-key'));
});
test('Авто: лимит и пустой ответ передают вопрос дальше, сбойный встаёт на паузу', async () => {
  rules = {
    'api.groq.com': () => Response.json({ error: { message: 'limit' } }, { status: 429, headers: { 'retry-after': '120' } }),
    'api.kilo.ai': () => new Response('data: [DONE]\n\n', { headers: { 'content-type': 'text/event-stream' } }),
    'text.pollinations.ai': () => sse('ok'),
  };
  calls.length = 0;
  let r = await post({ model: 'auto' });
  assert.match(await r.text(), /"ok"/);
  assert.equal(decodeURIComponent(r.headers.get('x-routed-via')), 'pollinations/openai-fast');
  assert.equal(r.headers.get('x-skipped'), 'groq,kilo');
  assert.deepEqual(calls.map((c) => c[2]), ['Bearer good-key', undefined, undefined]);
  calls.length = 0;
  r = await post({ model: 'auto' });
  await r.text();
  assert.deepEqual(calls.map((c) => c[0]), ['text.pollinations.ai']);
  assert.equal((await get('pollinations')).quota.today, 2);
});
test('ошибка внутри потока тоже считается сбоем', async () => {
  rules['text.pollinations.ai'] = () => new Response('data: {"error":{"message":"boom","code":500}}\n\n', { headers: { 'content-type': 'text/event-stream' } });
  const r = await post({ model: 'pollinations/openai-fast' });
  assert.equal(r.status, 502);
  assert.match((await r.json()).error.message, /boom/);
});
test('Авто не ждёт молчащего: отвечает следующий, молчащий отменяется', async () => {
  await putKey('groq', 'good-key'); // новый ключ снимает паузу
  let aborted = false;
  rules['api.groq.com'] = (opt) => new Promise((_, no) => opt.signal.addEventListener('abort', () => { aborted = true; no(new DOMException('x', 'AbortError')); }));
  rules['text.pollinations.ai'] = () => sse('fast');
  await (await post({ model: 'pollinations/openai-fast' })).text(); // удачный ответ снимает паузу
  const t = Date.now();
  const r = await post({ model: 'auto' });
  assert.match(await r.text(), /fast/);
  assert.ok(Date.now() - t < 1500);
  assert.equal(r.headers.get('x-skipped'), 'groq');
  assert.equal(aborted, true);
  // молчащий запрос тоже израсходован, поэтому он посчитан
  assert.equal((await get('groq')).quota.used, 1);
});
test('суточный лимит: на 100-м запросе Авто перестаёт брать модель', async () => {
  rules['api.groq.com'] = () => sse('g');
  for (let i = 0; i < 99; i++) await (await post({ model: 'groq/openai/gpt-oss-120b' })).text();
  const q = (await get('groq')).quota;
  assert.deepEqual([q.used, q.limit], [100, 100]);
  rules['text.pollinations.ai'] = () => sse('p');
  calls.length = 0;
  await (await post({ model: 'auto' })).text();
  assert.ok(!calls.some((c) => c[0] === 'api.groq.com'));
});
test('платная модель у бесплатного источника отклоняется', async () => {
  calls.length = 0;
  assert.equal((await post({ model: 'kilo/openai/paid' })).status, 400);
  assert.equal(calls.length, 0);
});
test('ответ без потока', async () => {
  rules['api.groq.com'] = () => Response.json({ choices: [{ message: { content: 'целиком' } }] });
  const r = await post({ model: 'groq/openai/gpt-oss-120b', stream: false });
  assert.equal((await r.json()).choices[0].message.content, 'целиком');
});
test('чужие сайты и чужой Host отклоняются', async () => {
  assert.equal((await post({}, { origin: 'https://evil.example' })).status, 403);
  const code = await new Promise((r) => http.get({ port, host: '127.0.0.1', path: '/api/state', headers: { host: 'evil.example' } }, (x) => { x.resume(); r(x.statusCode); }));
  assert.equal(code, 403);
});
test('ключ удаляется с диска', async () => {
  assert.match(fs.readFileSync(path.join(dir, 'keys.json'), 'utf8'), /good-key/);
  await realFetch(`${base}/api/keys/groq`, { method: 'DELETE' });
  assert.doesNotMatch(fs.readFileSync(path.join(dir, 'keys.json'), 'utf8'), /good-key/);
});
test('обрыв связи: модели не наказываются паузой, ответ приходит сам, как только сеть вернулась', async () => {
  const before = rules; const down = () => { throw new TypeError('fetch failed'); };
  rules = new Proxy({}, { get: () => down });
  const call = async (u, body) => (await realFetch(`${base}${u}`, body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {})).json();
  const { chat } = await call('/api/send', { text: 'алло', voice: true, model: 'auto' });
  await new Promise((r) => setTimeout(r, 700));
  const wait = await call(`/api/chats/${chat}`);
  assert.equal(wait.log.at(-1).type, 'note'); assert.match(wait.log.at(-1).text, /Пробую снова/);
  rules = new Proxy({}, { get: () => () => sse('снова тут') });
  const t = Date.now(); let c;
  do { await new Promise((r) => setTimeout(r, 100)); c = await call(`/api/chats/${chat}`); } while (c.status !== 'idle' && Date.now() - t < 6000);
  rules = before;
  assert.equal(c.log.at(-1).text, 'снова тут'); assert.ok(Date.now() - t < 4000);
});
test('модель без инструментов: выбранная вручную всё равно отвечает, без лишнего ожидания', async () => {
  const before = rules; const sent = [];
  rules = new Proxy({}, { get: () => (opt) => { const b = JSON.parse(opt.body); sent.push(b); return b.tools ? Response.json({ error: { message: 'tool use is not supported by the provided model' } }, { status: 400 }) : sse('привет'); } });
  const call = async (u, body) => (await realFetch(`${base}${u}`, body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {})).json();
  const { chat } = await call('/api/send', { text: 'скажи привет', model: 'kilo/kilo-auto/free' });
  const t = Date.now(); let c;
  do { await new Promise((r) => setTimeout(r, 50)); c = await call(`/api/chats/${chat}`); } while (c.status !== 'idle' && Date.now() - t < 5000);
  rules = before;
  assert.equal(c.log.at(-1).text, 'привет'); assert.ok(Date.now() - t < 1500);
  assert.deepEqual(sent.map((b) => Boolean(b.tools)), [true, false]); assert.match(sent[1].messages[0].content, /no tools at all/);
});
