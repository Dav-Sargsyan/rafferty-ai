// Язык программы: выбор, сохранение, полнота перевода
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { setupLang, setLang, lang, tr, pageHtml, pageScript } from './lang.mjs';
import { judge } from './judge.mjs';
import { whenText } from './schedule.mjs';

delete process.env.RAFFERTY_LANG;
const fresh = () => fs.mkdtempSync(path.join(os.tmpdir(), 'ai-lang-'));

test('у каждого русского текста есть английский, и все подстановки на месте', () => {
  const out = JSON.parse(execFileSync(process.execPath, ['--expose-internals', path.join(import.meta.dirname, 'lang-check.cjs')], { encoding: 'utf8' }));
  assert.deepEqual(out, { miss: [], loose: [], unused: [], places: [] });
});

test('выбор сохраняется, прежним пользователям язык не меняем', () => {
  const dir = fresh();
  assert.equal(setupLang(dir, true), 'ru');
  setLang('en');
  assert.equal(setupLang(dir, true), 'en');
  assert.throws(() => setLang('xx'));
  assert.equal(lang(), 'en');
  assert.ok(['ru', 'en'].includes(setupLang(fresh())));
});

test('перевод подставляет значения, русский текст остаётся как был', () => {
  setupLang(fresh(), true);
  assert.equal(tr`Осталось ${3} из ${5} ${tr('на сегодня')}`, 'Осталось 3 из 5 на сегодня');
  assert.equal(whenText({ kind: 'weekly', at: '09:00', days: [1, 5] }), 'пн, пт в 09:00');
  const html = fs.readFileSync(path.join(import.meta.dirname, 'public', 'index.html'), 'utf8');
  assert.equal(pageHtml(html), html);
  setLang('en');
  assert.equal(tr`Осталось ${3} из ${5} ${tr('на сегодня')}`, '3 of 5 left today');
  assert.equal(tr('нет такого ключа $& {0}'), 'нет такого ключа $& {0}');
  assert.equal(whenText({ kind: 'weekly', at: '09:00', days: [1, 5] }), 'Mon, Fri at 09:00');
  assert.equal(whenText({ kind: 'once', at: '09:00', date: '2027-01-02' }), '2 Jan 2027 at 09:00');
  assert.doesNotMatch(pageHtml(html), /[А-яЁё]/);
  const page = {}; new Function('window', pageScript())(page);
  assert.equal(page.tr`Версия ${'$&'}`, 'Version $&');
});

test('сложность английских вопросов оценивается так же, как русских', () => {
  const level = (t) => judge([{ role: 'user', content: t }]).level;
  for (const t of ['hi', 'good morning', 'thanks', "what's the capital of France", 'translate cat to French']) assert.equal(level(t), 0, t);
  for (const t of ['Build a landing page for my cafe', 'write a script that renames files', 'Prove that there are infinitely many primes', 'Compare these two contracts step by step']) assert.equal(level(t), 2, t);
  for (const t of ['Why do cats purr when they sleep?', 'Give me ideas for a birthday present for my brother']) assert.equal(level(t), 1, t);
});
