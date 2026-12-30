// Агенты и загрузка наборов на поддельных моделях, экране и сайте
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import { createAgents } from './agent.mjs';
import { createPacks } from './packs.mjs';
import { familyKey, buildScores } from './ranking.mjs';

const dir = fs.realpathSync(fs.mkdtempSync(path.join(import.meta.dirname, '.test-')));
test.after(() => fs.rmSync(dir, { recursive: true, force: true }));
const call = (name, args) => ({ role: 'assistant', content: '', tool_calls: [{ id: crypto.randomUUID(), type: 'function', function: { name, arguments: JSON.stringify(args) } }] });

function setup(script, makeHelper) {
  const project = fs.mkdtempSync(path.join(dir, 'p-'));
  const seen = [];
  const agents = createAgents({
    dataDir: fs.mkdtempSync(path.join(dir, 'd-')), readJson: (n, d) => d, writeJson: () => {}, makeHelper,
    think: async ({ messages }) => { seen.push(structuredClone(messages)); const m = script.shift(); return { message: typeof m === 'function' ? m() : m || call('finish', { summary: 'готово' }), via: 'test/model' }; },
  });
  const until = async (id, f) => { for (let i = 0; i < 400; i++) { const t = agents.get(id); if (f(t)) return t; await new Promise((r) => setTimeout(r, 15)); } throw new Error(`не дождались: ${agents.get(id).status}`); };
  const post = (id, action, body) => agents.handle({ method: 'POST' }, {}, `/api/agent/${id}/${action}`, { send: () => {}, sendError: (r, c, m) => { throw new Error(m); }, readBody: async () => body });
  const reply = async (id, decision, text) => { const t = await until(id, (x) => x.pending); await post(id, 'answer', { n: t.pending.n, decision, text }); };
  return { agents, project, seen, until, post, reply };
}
const ended = (t) => ['done', 'failed', 'stopped'].includes(t.status);
const lastTool = (seen) => seen.at(-1).findLast((m) => m.role === 'tool').content;

test('правки ждут разрешения, отказ ничего не меняет, отмена возвращает файлы', async () => {
  const s = setup([call('write_file', { path: 'a.txt', content: 'новое' }), call('write_file', { path: 'a.txt', content: 'новое' }), call('write_file', { path: 'sub/b.txt', content: 'б' })]);
  fs.writeFileSync(path.join(s.project, 'a.txt'), 'старое');
  const { id } = s.agents.start({ kind: 'code', goal: 'x', folder: s.project });
  await s.reply(id, 'no');
  await s.until(id, (t) => t.pending);
  assert.equal(fs.readFileSync(path.join(s.project, 'a.txt'), 'utf8'), 'старое');
  await s.reply(id, 'all');
  const t = await s.until(id, ended);
  assert.equal(t.status, 'done');
  assert.equal(fs.readFileSync(path.join(s.project, 'a.txt'), 'utf8'), 'новое');
  assert.ok(fs.existsSync(path.join(s.project, 'sub/b.txt')));
  await s.post(id, 'undo', {});
  assert.equal(fs.readFileSync(path.join(s.project, 'a.txt'), 'utf8'), 'старое');
  assert.ok(!fs.existsSync(path.join(s.project, 'sub/b.txt')));
});
test('за пределы папки не выйти: ни через .., ни через ссылку, ни по полному пути', async () => {
  const s = setup([call('read_file', { path: '../secret.txt' }), call('read_file', { path: 'link/secret.txt' }), call('write_file', { path: path.join(dir, 'x.txt'), content: '1' })]);
  fs.writeFileSync(path.join(dir, 'secret.txt'), 'секрет');
  fs.symlinkSync(dir, path.join(s.project, 'link'), 'junction');
  const { id } = s.agents.start({ kind: 'code', goal: 'x', folder: s.project });
  const t = await s.until(id, ended);
  assert.equal(t.log.filter((i) => i.type === 'step' && i.state === 'failed').length, 3);
  assert.ok(!JSON.stringify(s.seen).includes('секрет'));
  assert.ok(!fs.existsSync(path.join(dir, 'x.txt')));
});
test('системные папки и корень диска не открываются', () => {
  const s = setup([]);
  for (const folder of [process.env.SystemRoot, 'C:\\', process.env.USERPROFILE, '', path.join(dir, 'нет')]) assert.throws(() => s.agents.start({ kind: 'code', goal: 'x', folder }));
});
test('опасная команда спрашивает даже после «разрешить всё»', async () => {
  const s = setup([call('run_command', { command: 'Write-Output привет', why: 'печать' }), call('run_command', { command: 'Write-Output второй; exit 3', why: 'печать' }), call('run_command', { command: 'Remove-Item a.txt', why: 'удаление' })]);
  fs.writeFileSync(path.join(s.project, 'a.txt'), '1');
  const { id } = s.agents.start({ kind: 'code', goal: 'x', folder: s.project });
  await s.reply(id, 'all');
  const t = await s.until(id, (x) => x.pending && x.log.at(-1).args.command.startsWith('Remove'));
  assert.equal(t.log.at(-1).canAll, false);
  assert.match(s.seen[1].at(-1).content, /Exit code: 0\s+привет/);
  assert.match(s.seen[2].at(-1).content, /Exit code: 3/);
  await s.reply(id, 'no');
  await s.until(id, ended);
  assert.ok(fs.existsSync(path.join(s.project, 'a.txt')));
});
test('«Стоп» прерывает долгую команду, после него можно продолжить', async () => {
  const s = setup([call('run_command', { command: 'Start-Sleep 60', why: 'сон' })]);
  const { id } = s.agents.start({ kind: 'code', goal: 'x', folder: s.project });
  await s.reply(id, 'yes');
  await new Promise((r) => setTimeout(r, 400));
  const began = Date.now();
  s.agents.stop(id);
  assert.equal((await s.until(id, ended)).status, 'stopped');
  assert.ok(Date.now() - began < 5000);
  await s.post(id, 'message', { text: 'дальше' });
  assert.equal((await s.until(id, (t) => t.status === 'done')).status, 'done');
  const m = s.seen.at(-1);
  const calls = m.flatMap((x) => x.tool_calls || []).map((c) => c.id);
  assert.deepEqual(m.filter((x) => x.role === 'tool').map((x) => x.tool_call_id), calls);
});
test('компьютер: клик по элементу и по координатам, снимок уходит модели, без разрешения мышь не двигается', async () => {
  const done = [];
  const helper = () => ({ closed: false, close() { this.closed = true; }, async send(c) { done.push(c); return c.do === 'look' ? { ok: true, window: 'Блокнот', width: 1920, height: 1080, image: 'QUJD', elements: [{ type: 'Button', name: 'Файл', x: 50, y: 20 }] } : { ok: true }; } });
  const s = setup([call('look', {}), call('click', { element: 0, what: 'Файл' }), call('click', { element: 0, what: 'Файл' }), call('click', { x: 500, y: 500, what: 'центр' }), call('open', { target: 'powershell' }), call('open', { target: 'C:\\x.exe' })], helper);
  const { id } = s.agents.start({ kind: 'screen', goal: 'x' });
  await s.reply(id, 'no');
  await s.until(id, (t) => t.pending);
  assert.deepEqual(done.map((c) => c.do), ['look']);
  assert.throws(() => s.agents.start({ kind: 'screen', goal: 'y' }), /уже управляет/);
  await s.reply(id, 'all');
  const t = await s.until(id, ended);
  assert.deepEqual(done.filter((c) => c.do === 'click').map((c) => [c.x, c.y]), [[50, 20], [960, 540]]);
  assert.ok(!done.some((c) => c.do === 'open'));
  assert.equal(t.log.filter((i) => i.state === 'failed').length, 2);
  assert.ok(s.seen[1].at(-1).content[1].image_url.url.endsWith('QUJD'));
});
test('набор докачивается после паузы, порченый файл не принимается', async () => {
  const data = crypto.randomBytes(600_000);
  const sha = crypto.createHash('sha256').update(data).digest('hex');
  let ranges = [];
  const site = http.createServer((q, r) => {
    const from = Number(q.headers.range?.match(/\d+/)?.[0] || 0);
    ranges.push(from);
    r.writeHead(from ? 206 : 200, { 'content-length': data.length - from });
    r.write(data.subarray(from, from + 200_000));
    setTimeout(() => r.end(data.subarray(from + 200_000)), 300);
  });
  await new Promise((ok) => site.listen(0, '127.0.0.1', ok));
  const url = `http://127.0.0.1:${site.address().port}/f`;
  const root = fs.mkdtempSync(path.join(dir, 'packs-'));
  const packs = createPacks(root, { a: { title: 'A', note: '', files: [{ url, to: 'm/a.bin', mb: 0.6, sha }] } });
  const job = packs.start('a');
  while (!fs.existsSync(path.join(root, 'm/a.bin.part')) || !fs.statSync(path.join(root, 'm/a.bin.part')).size) await new Promise((r) => setTimeout(r, 10));
  packs.pause('a');
  await job;
  assert.equal(packs.ready('a'), false);
  assert.ok(packs.state()[0].percent > 0);
  await packs.start('a');
  assert.equal(packs.state()[0].error, '');
  assert.ok(packs.ready('a'));
  assert.ok(ranges[1] > 0);
  assert.deepEqual(fs.readFileSync(path.join(root, 'm/a.bin')), data);
  packs.remove('a');
  assert.equal(packs.ready('a'), false);
  site.close();
  site.closeAllConnections();
});
test('одинаковые модели разных сервисов сходятся, сильная оценена выше', () => {
  assert.equal(familyKey('z-ai/glm-5.3:free'), familyKey('@cf/zai-org/glm-5.3'));
  assert.equal(familyKey('Meta-Llama-3_3-70B-Instruct'), familyKey('@cf/meta/llama-3.3-70b-instruct-fp8-fast'));
  assert.equal(familyKey('nvidia/nemotron-3-ultra-550b-a55b:free'), 'nemotron-3-ultra');
  assert.notEqual(familyKey('gemma-4-31b-it'), familyKey('gemma-4-26b-a4b-it'));
  const s = new Map(buildScores([{ id: 'a/big', benchmarks: { artificial_analysis: { intelligence_index: 50 } } }, { id: 'a/none' }]));
  assert.deepEqual([s.get('big').mind, s.get('none').mind], [50, 0]);
});
