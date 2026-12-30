import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createUpdater, newer, REPO, ASSET } from './updater.mjs';

const dir = fs.mkdtempSync(path.join(import.meta.dirname, '.test-'));
test.after(() => fs.rmSync(dir, { recursive: true, force: true }));
const exe = Buffer.from('установщик');
const sha = crypto.createHash('sha256').update(exe).digest('hex');
const site = (over = {}, body = exe) => { const seen = []; const get = async (url) => { seen.push(url); return url.includes('api.github.com') ? Response.json({ tag_name: 'v1.2.0', body: 'новое', assets: [{ name: ASSET, size: body.length, digest: `sha256:${sha}`, browser_download_url: `https://github.com/${REPO}/releases/download/v1.2.0/${ASSET}`, ...over }] }) : new Response(body); }; return { get, seen }; };

test('версии сравниваются по числам, мусор не считается новой', () => {
  assert.ok(newer('1.10.0', '1.9.9'));
  for (const [a, b] of [['1.0.0', '1.0.0'], ['1.0.0', '1.0.1'], ['2.0.0-beta', '1.0.0'], ['abc', '1.0.0']]) assert.equal(newer(a, b), false);
});
test('новая версия скачивается, повторно не качается, старые файлы убираются', async () => {
  const d = path.join(dir, 'a');
  fs.mkdirSync(d);
  fs.writeFileSync(path.join(d, '1.1.0.exe'), 'x');
  const s = site();
  const u = createUpdater({ version: '1.0.0', dir: d, get: s.get });
  assert.equal((await u.check()).status, 'ready');
  assert.deepEqual(fs.readFileSync(u.file()), exe);
  assert.deepEqual(fs.readdirSync(d), ['1.2.0.exe']);
  const again = createUpdater({ version: '1.0.0', dir: d, get: s.get });
  await again.check();
  assert.equal(s.seen.filter((x) => x.includes('/download/')).length, 1);
});
test('подменённый файл, чужой адрес и выпуск без суммы отклоняются', async () => {
  for (const s of [site({}, Buffer.from('подмена')), site({ browser_download_url: 'https://evil.example/x.exe' }), site({ digest: null })]) {
    const d = fs.mkdtempSync(path.join(dir, 'b-'));
    const u = createUpdater({ version: '1.0.0', dir: d, get: s.get });
    assert.equal((await u.check()).status, 'error');
    assert.equal(u.file(), '');
    assert.deepEqual(fs.readdirSync(d), []);
  }
});
test('та же версия ничего не качает', async () => {
  const s = site();
  assert.equal((await createUpdater({ version: '1.2.0', dir, get: s.get }).check()).status, 'latest');
  assert.equal(s.seen.length, 1);
});
