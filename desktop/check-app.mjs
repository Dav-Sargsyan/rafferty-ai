// Запускает собранное приложение на отдельной папке данных и проверяет его изнутри
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
const exe = process.argv[2] || path.join(import.meta.dirname, 'out', 'Rafferty AI-win32-x64', 'Rafferty AI.exe');
const home = path.join(import.meta.dirname, 'out', 'test-home');
const child = spawn(exe, ['--remote-debugging-port=9333'], { env: { ...process.env, RAFFERTY_HOME: home }, stdio: ['ignore', 'pipe', 'pipe'] });
let log = ''; child.stdout.on('data', (d) => { log += d; }); child.stderr.on('data', (d) => { log += d; });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let page;
for (let i = 0; i < 40 && !page; i++) { await wait(400); page = await fetch('http://127.0.0.1:9333/json').then((r) => r.json()).then((l) => l.find((x) => x.url.includes('localhost:42'))).catch(() => null); }
if (!page) { console.log('окно не открылось', log.slice(-1500)); child.kill(); process.exit(1); }
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((r) => { ws.onopen = r; });
let n = 0; const wants = new Map();
ws.onmessage = (e) => { const m = JSON.parse(e.data); wants.get(m.id)?.(m.result || m.error); };
const cdp = (method, params = {}) => new Promise((r) => { wants.set(++n, r); ws.send(JSON.stringify({ id: n, method, params })); });
const js = async (code) => (await cdp('Runtime.evaluate', { expression: code, awaitPromise: true, returnByValue: true })).result?.value;
const shot = async (name) => fs.writeFileSync(path.join(import.meta.dirname, 'out', name), Buffer.from((await cdp('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
await wait(3500);
await shot('app-1.png');
console.log(await js(`(async()=>{const st=await(await fetch('/api/state')).json();const r=await fetch('/api/keys/custom',{method:'PUT',headers:{'content-type':'application/json'},body:JSON.stringify({base:'http://127.0.0.1:9/v1',key:'proverka-shifra-123'})});return JSON.stringify({title:document.title,origin:location.origin,desktop:Object.keys(window.desktop||{}),node:typeof require,ready:st.filter(p=>p.ready).map(p=>p.id),save:r.status,crypt:(await fetch('/api/offline').then(r=>r.json())).packs.map(p=>p.title+' '+p.gb)})})()`));
const keys = fs.readFileSync(path.join(home, 'data', 'keys.json'), 'utf8');
console.log('ключ на диске зашифрован:', !keys.includes('proverka') && keys.includes('sealed'));
await js(`document.querySelector('#chatInput').value='Привет! Ответь одним коротким предложением.';document.querySelector('#chatForm').requestSubmit();1`);
console.log(await js(`(async()=>{const t=Date.now();while(!document.querySelector('.bot .via')&&Date.now()-t<20000)await new Promise(r=>setTimeout(r,200));return (Date.now()-t)+' мс: '+document.querySelector('.bot:last-of-type')?.innerText})()`));
await js(`document.querySelector('[data-view=models]').click();1`);
await js(`new Promise(r=>setTimeout(()=>{document.querySelectorAll('#modelTabs button')[5].click();setTimeout(r,1500)},900))`);
await shot('app-2.png');
await js(`fetch('/api/keys/custom',{method:'DELETE'}).then(()=>1)`);
if (log.trim()) console.log('журнал:', log.split('\n').filter((l) => !/DevTools|GPU|gpu/.test(l)).join('\n').slice(0, 600));
cdp('Browser.close');
await Promise.race([new Promise((r) => child.once('exit', r)), wait(4000)]);
console.log('закрылось само:', child.exitCode !== null);
child.kill();
process.exit(0);
