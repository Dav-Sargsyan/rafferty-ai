// Режим «Вместе»: план, работа, обсуждение, общий ответ. Модели поддельные
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createChats } from './chats.mjs';
import { parseTalk } from './team.mjs';

process.env.RAFFERTY_LANG = 'ru';
const dir = fs.realpathSync(fs.mkdtempSync(path.join(import.meta.dirname, '.test-')));
test.after(() => fs.rmSync(dir, { recursive: true, force: true }));
const crewOf = (ids, bench = []) => async () => ({ members: ids.map((id) => ({ lane: [[id, 50]] })), bench: bench.map((id) => [[id, 40]]) });
const HARD = 'Сравни подробно три способа отопления дома и посчитай расходы за год';
const PLAN = JSON.stringify({ mode: 'split', parts: [{ title: 'Газ', task: 'газ' }, { title: 'Тепловой насос', task: 'насос' }, { title: 'Дрова', task: 'дрова' }] });

function setup(reply, more = {}) {
  const d = fs.mkdtempSync(path.join(dir, 'd-')); const seen = [];
  const chats = createChats({ dataDir: d, readJson: (n, x) => x, writeJson: () => {}, images: {}, workRoot: path.join(d, 'w'), browser: () => null, print: () => null, crew: crewOf(['a/one', 'b/two', 'c/three']), teamLimits: { stuck: 150, work: 3000, talk: 3000, grace: 400 },
    web: { searchWeb: async (q) => [{ title: q, url: 'https://x.example', text: 'цена 100' }], readPage: async () => ({ text: '' }) }, ...more,
    think: async (o) => {
      const who = o.lane?.[0][0] || ''; const text = JSON.stringify(o.messages);
      const step = o.kind !== 'team' ? 'final' : /You lead a team/.test(text) ? 'plan' : /REVISED/.test(text) ? 'talk' : 'work';
      const x = { who, step, kind: o.kind, messages: structuredClone(o.messages), tools: o.tools.map((t) => t.function.name), prefer: o.prefer, deep: o.deep }; seen.push(x);
      const m = await reply(x, o); const message = typeof m === 'string' ? { role: 'assistant', content: m } : m;
      if (message.content) o.onText?.(message.content);
      return { message, via: who || 'a/one', ms: 5, tokens: { in: 10, out: 5 } };
    } });
  const api = async (method, url, body) => { let out; await chats.handle({ method }, {}, url, { send: (r, c, v) => { out = v; }, readBody: async () => body }); return out; };
  const until = async (id, f) => { for (let i = 0; i < 500; i++) { const c = chats.get(id); if (f(c)) return c; await new Promise((r) => setTimeout(r, 10)); } throw new Error('не дождались'); };
  return { chats, seen, api, until, run: async (b) => until((await api('POST', '/api/send', { effort: 'team', ...b })).chat, (c) => c.status === 'idle') };
}
const hang = (o) => new Promise((_, no) => { o.signal.addEventListener('abort', () => no(new Error('Остановлено')), { once: true }); });

test('обсуждение разбирается, даже если модель украсила ответ', () => {
  const r = parseTalk(`**TO 2:** Ошибка в сумме: 3×4 это 12, а не 14.\nвторая строка\n- TO 3: OK\nTO 1: себе\n**REVISED:**\n${'исправленный текст '.repeat(5)}`, 1, 3);
  assert.deepEqual(r.notes, [{ to: 2, text: 'Ошибка в сумме: 3×4 это 12, а не 14.\nвторая строка' }, { to: 3, ok: true }]);
  assert.match(r.text, /^исправленный/);
  assert.deepEqual(parseTalk('TO 2: OK\nREVISED:\nSAME', 1, 3), { notes: [{ to: 2, ok: true }], text: '' });
  assert.deepEqual(parseTalk('TO 2: OK. Всё посчитано верно.\nTO 3: OK, но сумма другая', 1, 3).notes, [{ to: 2, ok: true }, { to: 3, text: 'OK, но сумма другая' }]);
  assert.deepEqual(parseTalk('просто болтовня', 1, 3), { notes: [], text: '' });
});

test('план, одновременная работа, обсуждение и один общий ответ', async () => {
  let now = 0; let most = 0;
  const s = setup(async (x) => {
    if (x.step === 'plan') return PLAN;
    if (x.step === 'work') {
      if (x.who === 'b/two' && !x.messages.some((m) => m.role === 'tool')) return { role: 'assistant', content: '', tool_calls: [{ id: crypto.randomUUID(), type: 'function', function: { name: 'web_search', arguments: '{"query":"насос"}' } }] };
      most = Math.max(most, ++now); await new Promise((r) => setTimeout(r, 30)); now--; return `черновик ${x.who}`;
    }
    if (x.step === 'talk') return x.who === 'a/one' ? `TO 2: Расход завышен вдвое.\nTO 3: OK\nREVISED:\nSAME` : x.who === 'b/two' ? `TO 1: OK\nTO 3: OK\nREVISED:\n${'исправленный расчёт насоса '.repeat(4)}` : 'TO 1: OK\nTO 2: OK\nREVISED:\nSAME';
    return 'Общий ответ';
  });
  const c = await s.run({ text: HARD });
  assert.ok(most >= 2, 'работают одновременно');
  assert.deepEqual(s.seen.map((x) => x.step).filter((x) => x !== 'work'), ['plan', 'talk', 'talk', 'talk', 'final']);
  assert.ok(s.seen.filter((x) => x.step === 'work').every((x) => !x.tools.some((t) => /write|edit|run_command|computer|document/.test(t))), 'команда ничего не меняет сама');
  const end = s.seen.at(-1); const brief = end.messages.at(-1).content;
  assert.ok(brief.includes('черновик a/one') && brief.includes('исправленный расчёт') && brief.includes('Расход завышен') && !brief.includes('черновик b/two'));
  assert.deepEqual(end.prefer, ['a/one', 'b/two', 'c/three']); assert.ok(end.deep);
  const { team, state } = c.log.find((i) => i.tool === 'team');
  assert.equal(state, 'done'); assert.equal(team.stage, 'final'); assert.equal(team.mode, 'split');
  assert.deepEqual(team.crew.map((m) => [m.title, m.state, Boolean(m.fixed)]), [['Газ', 'done', false], ['Тепловой насос', 'done', true], ['Дрова', 'done', false]]);
  assert.equal(c.log.at(-1).text, 'Общий ответ'); assert.ok(c.tainted);
  assert.ok(!JSON.stringify(c.messages).includes('черновик'), 'черновики не тратят лимиты дальше');
  assert.equal(c.tokens.n, s.seen.length);
});

test('одна зависла, другая отказала: команда обходится без них', async () => {
  const s = setup((x, o) => (x.step === 'plan' ? 'не json' : x.step === 'work' && x.who === 'b/two' ? hang(o) : x.step === 'talk' ? 'TO 3: OK\nREVISED:\nSAME' : x.step === 'final' ? 'Итог' : `работа ${x.who}`));
  const c = await s.run({ text: HARD }); const { team } = c.log.find((i) => i.tool === 'team');
  assert.equal(team.mode, 'same'); assert.deepEqual(team.crew.map((m) => m.state), ['done', 'late', 'done']); assert.equal(c.log.at(-1).text, 'Итог');
  const all = setup((x) => { if (x.kind === 'team') throw new Error('занята'); return 'Одна справилась'; });
  const d = await all.run({ text: HARD });
  assert.equal(d.log.find((i) => i.tool === 'team').state, 'failed'); assert.equal(d.log.at(-1).text, 'Одна справилась');
});

test('отказавшую и замолчавшую меняет запасная, каждая запасная работает за одну', async () => {
  const s = setup((x, o) => { if (x.step === 'plan') return PLAN; if (x.who === 'b/two') throw new Error('занята'); if (x.who === 'c/three') return hang(o); return x.step === 'talk' ? 'TO 1: OK\nREVISED:\nSAME' : x.step === 'final' ? 'Итог' : `работа ${x.who}`; }, { crew: crewOf(['a/one', 'b/two', 'c/three'], ['d/four', 'e/five']) });
  const c = await s.run({ text: HARD }); const { crew } = c.log.find((i) => i.tool === 'team').team;
  assert.deepEqual(crew.map((m) => [m.via, m.state, m.text]), [['a/one', 'done', 'работа a/one'], ['d/four', 'done', 'работа d/four'], ['e/five', 'done', 'работа e/five']]);
});

test('пропавшую часть доделывает главная', async () => {
  const s = setup((x) => { if (x.step === 'plan') return PLAN; if (x.step === 'work' && x.who === 'b/two') throw new Error('занята'); return x.step === 'talk' ? 'TO 1: OK\nREVISED:\nSAME' : 'работа'; });
  const c = await s.run({ text: HARD }); assert.equal(c.log.find((i) => i.tool === 'team').team.crew[1].state, 'failed');
  assert.match(s.seen.at(-1).messages.at(-1).content, /do them yourself in full\n- Тепловой насос: насос/);
});

test('простой вопрос и нехватка моделей: отвечает одна', async () => {
  const s = setup(() => 'Привет!'); await s.run({ text: 'привет' }); assert.deepEqual(s.seen.map((x) => x.kind), ['chat']);
  const few = setup(() => 'Ответ', { crew: crewOf(['a/one']) }); const c = await few.run({ text: HARD });
  assert.match(c.log.find((i) => i.type === 'note').text, /не хватает сильных/); assert.equal(few.seen.length, 1);
});

test('«Стоп» останавливает всех', async () => {
  const s = setup((x, o) => (x.step === 'plan' ? PLAN : hang(o)));
  const { chat } = await s.api('POST', '/api/send', { text: HARD, effort: 'team' });
  await s.until(chat, (c) => c.log.find((i) => i.tool === 'team')?.team.stage === 'work');
  await s.api('POST', `/api/chats/${chat}/stop`, {});
  const c = await s.until(chat, (x) => x.status === 'idle');
  assert.equal(c.log.find((i) => i.tool === 'team').state, 'stopped'); assert.equal(c.log.at(-1).text, 'Остановлено'); assert.ok(!s.seen.some((x) => x.step === 'final'));
});
