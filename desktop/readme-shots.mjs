// Снимки для README на чистых данных: electron readme-shots.mjs
import { app, BrowserWindow, nativeTheme } from 'electron';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const ROOT = path.join(import.meta.dirname, '..');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rafferty-shots-'));
Object.assign(process.env, { DATA_DIR: path.join(dir, 'data'), OFFLINE_DIR: path.join(dir, 'offline'), WORK_ROOT: path.join(dir, 'work') });
app.setPath('userData', path.join(dir, 'profile'));
app.disableHardwareAcceleration();
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
app.whenReady().then(async () => {
  nativeTheme.themeSource = 'dark';
  const { server } = await import('../server.mjs');
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const win = new BrowserWindow({ width: 1240, height: 840, useContentSize: true, show: false, webPreferences: { offscreen: { deviceScaleFactor: 1 } } });
  const save = async (name) => fs.writeFileSync(path.join(ROOT, 'docs', name), (await win.webContents.capturePage()).toPNG());
  const js = (c) => win.webContents.executeJavaScript(c);
  await win.loadURL(`http://localhost:${server.address().port}/`);
  await wait(6000);
  await js(`document.querySelector('#helloText').textContent = 'Чем займёмся?'; 1`);
  await wait(300); await save('home.png');
  await js(`[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Настройки').click(); 1`);
  await wait(1000);
  await js(`[...document.querySelectorAll('#hubTabs button')].find((b) => b.textContent.includes('Без интернета')).click(); 1`);
  await wait(3500); await save('offline.png');
  app.exit(0);
}).catch((e) => { console.log(e); app.exit(1); });
