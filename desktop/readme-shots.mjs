// Снимки программы на чистых данных, без личного.
// electron readme-shots.mjs            - два снимка для README в docs
// electron readme-shots.mjs site папка - экраны для сайта на двух языках: hub, models, plans (1860×1200)
import { app, BrowserWindow, nativeTheme } from 'electron';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const ROOT = path.join(import.meta.dirname, '..');
const [what, to] = process.argv.slice(2);
const site = what === 'site';
const out = site ? path.resolve(to || path.join(ROOT, 'data', 'site')) : path.join(ROOT, 'docs');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rafferty-shots-'));
Object.assign(process.env, { DATA_DIR: path.join(dir, 'data'), OFFLINE_DIR: path.join(dir, 'offline'), WORK_ROOT: path.join(dir, 'work') });
app.setPath('userData', path.join(dir, 'profile'));
app.disableHardwareAcceleration();
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
app.whenReady().then(async () => {
  nativeTheme.themeSource = 'dark';
  fs.mkdirSync(out, { recursive: true });
  const { server } = await import('../server.mjs');
  const { setLang } = await import('../lang.mjs');
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const win = new BrowserWindow({ width: 1240, height: site ? 800 : 840, useContentSize: true, show: false, webPreferences: { offscreen: { deviceScaleFactor: site ? 1.5 : 1 } } });
  const js = (c) => win.webContents.executeJavaScript(c);
  const open = async () => { await win.loadURL(`http://localhost:${server.address().port}/`); if (site) await win.webContents.insertCSS('* { scrollbar-width: none !important; } ::-webkit-scrollbar { display: none !important; }'); await wait(6000); };
  const view = async (name, ms) => { await js(`document.querySelector('[data-view=${name}]').click(); 1`); await wait(ms); };
  const shot = async () => (await win.webContents.capturePage()).toPNG();
  if (site) {
    for (const l of ['en', 'ru']) {
      setLang(l);
      await open();
      for (const name of ['hub', 'models', 'plans']) {
        await view(name, 3000);
        const png = await shot();
        fs.writeFileSync(path.join(out, `${name}.${l}.png`), png);
        const webp = await js(`(async () => { const i = new Image(); i.src = 'data:image/png;base64,${png.toString('base64')}'; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; c.getContext('2d').drawImage(i, 0, 0); return c.toDataURL('image/webp', 0.9); })()`);
        fs.writeFileSync(path.join(out, `${name}.${l}.webp`), Buffer.from(webp.split(',')[1], 'base64'));
      }
    }
  } else {
    setLang('ru');
    await open();
    await js(`document.querySelector('#helloText').textContent = 'Чем займёмся?'; 1`);
    await wait(300); fs.writeFileSync(path.join(out, 'home.png'), await shot());
    await view('hub', 1000);
    await js(`document.querySelectorAll('#hubTabs button')[1].click(); 1`);
    await wait(3500); fs.writeFileSync(path.join(out, 'offline.png'), await shot());
  }
  app.exit(0);
}).catch((e) => { console.log(e); app.exit(1); });
