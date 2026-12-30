// Окно приложения Rafferty AI
import { app, BrowserWindow, dialog, globalShortcut, ipcMain, Menu, nativeTheme, net, Notification, safeStorage, screen, session, shell } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createUpdater } from './updater.mjs';

const HERE = import.meta.dirname;
app.setName('Rafferty AI');
app.setAppUserModelId('ai.rafferty.desktop');
// Рядом лежат тяжёлые модели, поэтому папка локальная, а не переносимая между компьютерами
app.setPath('userData', process.env.RAFFERTY_HOME || path.join(process.env.LOCALAPPDATA || app.getPath('appData'), 'Rafferty AI'));

let win;
let overlay;
let chats;
let finish = () => {};
let updater;
let leaving = false; // Windows выключается: установку не начинаем
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.show(); win.focus(); } });
  app.whenReady().then(start).catch((e) => { dialog.showErrorBox('Rafferty AI не запустилась', e.stack || String(e)); app.exit(1); });
}

async function start() {
  Menu.setApplicationMenu(null);
  const home = app.getPath('userData');
  process.env.DATA_DIR = path.join(home, 'data');
  process.env.OFFLINE_DIR = path.join(home, 'offline');
  if (safeStorage.isEncryptionAvailable()) globalThis.raffertySecrets = { on: (s) => safeStorage.encryptString(s).toString('base64'), off: (s) => safeStorage.decryptString(Buffer.from(s, 'base64')) };
  const core = await import('./server.mjs');
  chats = core.chats;
  finish = core.finish;
  const port = await listen(core.server);
  const origin = `http://localhost:${port}`;
  core.warmUp();

  // Странице разрешён только микрофон, и только нашей
  const ours = (url) => { try { return new URL(url).origin === origin; } catch { return false; } };
  session.defaultSession.setPermissionRequestHandler((wc, what, done, d) => done(ours(wc.getURL()) && (what === 'clipboard-sanitized-write' || (what === 'media' && !d.mediaTypes?.includes('video')))));
  session.defaultSession.setPermissionCheckHandler((wc, what, from) => ours(from) && ['media', 'clipboard-sanitized-write'].includes(what));

  win = new BrowserWindow({
    width: 1240, height: 840, minWidth: 420, minHeight: 560, show: false, icon: path.join(HERE, 'icon.ico'), title: 'Rafferty AI',
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#212121' : '#ffffff', titleBarStyle: 'hidden', titleBarOverlay: bar(),
    webPreferences: { preload: path.join(HERE, 'preload.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false },
  });
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:\/\//.test(url) && !ours(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (!ours(url)) e.preventDefault(); });
  win.once('ready-to-show', () => win.show());
  win.on('closed', () => { if (overlay && !overlay.isDestroyed()) overlay.destroy(); app.quit(); });
  nativeTheme.on('updated', () => { if (!win.isDestroyed()) win.setTitleBarOverlay(bar()); });

  const own = (e) => ours(e.senderFrame?.url || '');
  ipcMain.handle('pick-folder', async (e) => (own(e) ? (await dialog.showOpenDialog(win, { title: 'Папка проекта', properties: ['openDirectory', 'createDirectory'] })).filePaths[0] : undefined));
  ipcMain.handle('save-pdf', async (e, id, title) => {
    if (!own(e) || !/^[0-9a-f-]{36}$/.test(id)) return false;
    const { filePath } = await dialog.showSaveDialog(win, { defaultPath: `${String(title || 'Страница').replace(/[\\/:*?"<>|]/g, '')}.pdf`, filters: [{ name: 'PDF', extensions: ['pdf'] }] });
    if (!filePath) return false;
    const page = new BrowserWindow({ show: false, width: 1000, height: 1400, webPreferences: { sandbox: true, contextIsolation: true } });
    try { await page.loadURL(`${origin}/preview/${id}`); await new Promise((ok) => setTimeout(ok, 700)); fs.writeFileSync(filePath, await page.webContents.printToPDF({ printBackground: true, pageSize: 'A4' })); } finally { page.destroy(); }
    return true;
  });
  ipcMain.on('theme', (e, t) => { if (own(e)) nativeTheme.themeSource = { light: 'light', dark: 'dark' }[t] || 'system'; });
  ipcMain.on('stop', (e) => { if (e.sender === overlay?.webContents) chats.stopAll(); });
  globalShortcut.register('Control+Alt+Q', () => chats.stopAll());
  chats.events.on('screen', (on) => { holding = on; watch(on); });
  // Долгое дело закончилось, а окно свёрнуто или закрыто другим: сообщаем
  const states = new Map();
  chats.events.on('event', (e) => {
    if (!e.meta) return;
    const was = states.get(e.chat);
    states.set(e.chat, e.meta.status);
    if (win.isDestroyed() || win.isFocused() || holding || was === e.meta.status || !was || !Notification.isSupported()) return;
    if (e.meta.status !== 'waiting' && !(e.meta.status === 'idle' && was === 'working')) return;
    const n = new Notification({ title: e.meta.title, body: e.meta.status === 'waiting' ? 'Нужен ваш ответ' : 'Готово', silent: false });
    n.on('click', () => { if (win.isMinimized()) win.restore(); win.show(); win.focus(); });
    n.show();
  });
  // Модель ждёт ответа: показываем окно, после ответа снова убираем
  chats.events.on('event', (e) => { if (holding && e.meta && (e.meta.status === 'waiting') !== asking) { asking = e.meta.status === 'waiting'; watch(!asking); } });

  updater = createUpdater({ version: app.getVersion(), dir: path.join(home, 'updates'), get: (url, o) => net.fetch(url, o), onChange: (s) => { if (!win.isDestroyed()) win.webContents.send('update', s); } });
  ipcMain.handle('update-state', (e) => (own(e) ? updater.state() : null));
  ipcMain.handle('update-check', (e) => (own(e) ? updater.check() : null));
  ipcMain.handle('update-install', (e) => { if (own(e) && updater.file()) install(true); });
  win.on('session-end', () => { leaving = true; });
  await win.loadURL(origin);
  if (app.isPackaged) { setTimeout(() => updater.check(), 8000); setInterval(() => updater.check(), 6 * 3600_000); }
}
const bar = () => ({ height: 48, color: '#00000000', symbolColor: nativeTheme.shouldUseDarkColors ? '#f3f3f3' : '#0d0d0d' });

// Постоянный порт: к нему привязана история чатов
async function listen(server) {
  for (let port = 4242; port < 4252; port++) {
    const ok = await new Promise((done) => {
      const no = (e) => { server.off('listening', yes); done(e.code === 'EADDRINUSE' || e.code === 'EACCES' ? false : e); };
      const yes = () => { server.off('error', no); done(true); };
      server.once('error', no).once('listening', yes).listen(port, '127.0.0.1');
    });
    if (ok === true) return port;
    if (ok) throw ok;
  }
  throw new Error('Не нашлось свободного порта');
}

// Пока агент управляет компьютером, наше окно свёрнуто, а сверху видна плашка со «Стоп»
let holding = false;
let asking = false;
function watch(on) {
  if (!win || win.isDestroyed()) return;
  if (on) { asking = false; showOverlay(); win.minimize(); } else {
    if (overlay && !overlay.isDestroyed()) overlay.hide();
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
  }
}
function showOverlay() {
  if (!overlay || overlay.isDestroyed()) {
    const { workArea: a } = screen.getPrimaryDisplay();
    overlay = new BrowserWindow({
      width: 380, height: 64, x: Math.round(a.x + (a.width - 380) / 2), y: a.y + 10, frame: false, transparent: true, resizable: false, movable: true, focusable: false, skipTaskbar: true, show: false, hasShadow: false,
      webPreferences: { preload: path.join(HERE, 'preload.cjs'), contextIsolation: true, sandbox: true },
    });
    overlay.setAlwaysOnTop(true, 'screen-saver');
    overlay.setContentProtection(true); // агент эту плашку на снимках не видит и сам её не нажмёт
    overlay.loadFile(path.join(HERE, 'overlay.html'));
  }
  overlay.showInactive();
}

// Установщик работает отдельно от программы: дожидается её закрытия и заменяет файлы
let installing = false;
function install(relaunch) {
  const file = updater?.file();
  if (installing || leaving || !file || !fs.existsSync(file)) return;
  installing = true;
  spawn(file, [relaunch ? '/SILENT' : '/VERYSILENT', '/SP-', '/SUPPRESSMSGBOXES', '/NORESTART', `/RELAUNCH=${relaunch ? 1 : 0}`], { detached: true, stdio: 'ignore' }).unref();
  if (relaunch) app.quit();
}

app.on('will-quit', () => { chats?.stopAll(); finish(); globalShortcut.unregisterAll(); install(false); });
app.on('window-all-closed', () => app.quit());
