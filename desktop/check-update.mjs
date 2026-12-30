// Проверка обновления вживую: установленная старая версия должна сама найти, поставить и запустить новую
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
const dir = path.resolve(process.argv[2]);
const home = path.join(import.meta.dirname, 'out', 'test-home');
const version = () => JSON.parse(fs.readFileSync(path.join(dir, 'resources', 'app', 'package.json'), 'utf8')).version;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const began = Date.now();
const say = (...a) => console.log(((Date.now() - began) / 1000).toFixed(1), ...a);
say('было', version());
const child = spawn(path.join(dir, 'Rafferty AI.exe'), ['--remote-debugging-port=9333'], { env: { ...process.env, RAFFERTY_HOME: home }, stdio: 'ignore' });
let page;
for (let i = 0; i < 40 && !page; i++) { await wait(400); page = await fetch('http://127.0.0.1:9333/json').then((r) => r.json()).then((l) => l.find((x) => x.url.includes('localhost:42'))).catch(() => null); }
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((r) => { ws.onopen = r; });
let n = 0; const wants = new Map();
ws.onmessage = (e) => { const m = JSON.parse(e.data); wants.get(m.id)?.(m.result); };
const js = (code) => new Promise((r) => { wants.set(++n, (x) => r(x?.result?.value)); ws.send(JSON.stringify({ id: n, method: 'Runtime.evaluate', params: { expression: code, awaitPromise: true, returnByValue: true } })); });
let last = '';
for (let i = 0; i < 200; i++) {
  const s = JSON.parse(await js('window.desktop.updateState().then(JSON.stringify)'));
  const line = `${s.status} ${s.next} ${s.error}`;
  if (line !== last) { say(line); last = line; }
  if (s.status === 'ready') { say('кнопка:', await js("document.getElementById('update').innerText")); break; }
  if (s.status === 'error' || s.status === 'latest') break;
  await wait(400);
}
if (!last.startsWith('ready')) { child.kill(); process.exit(1); }
js('window.desktop.updateInstall()');
await new Promise((r) => child.once('exit', r));
say('старая закрылась');
let up = false;
for (let i = 0; i < 80 && !up; i++) { await wait(500); up = await fetch('http://localhost:4242/').then((r) => r.ok, () => false); }
say('новая запустилась:', up, 'версия', version());
execFileSync('powershell', ['-NoProfile', '-Command', `Get-CimInstance Win32_Process | Where-Object { $_.ExecutablePath -eq '${path.join(dir, 'Rafferty AI.exe')}' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }`]);
process.exit(up ? 0 : 1);
