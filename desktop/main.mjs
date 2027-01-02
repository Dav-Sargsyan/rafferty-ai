// Окно приложения Rafferty AI
import { app, BrowserWindow, clipboard, dialog, globalShortcut, ipcMain, Menu, nativeTheme, net, Notification, safeStorage, screen, session, shell, Tray } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createUpdater } from './updater.mjs';
import { createBrowser } from './browser.mjs';
import { createDiscord, createStory } from './discord.mjs';
import { tr, lang, locale } from './lang.mjs';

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
let tray;
let quick;
let surf;
let quitting = false; // закрытие окна прячет программу к часам, а это настоящий выход
const HOTKEY = 'Control+Shift+Space';
const prefs = { tray: true, hotkey: true, autostart: false, discord: false, told: false };
const discord = createDiscord({ tr });
const story = createStory(undefined, tr);
// Окно спрятано и дел нет: в профиле не висим
const tell = () => { const a = story.activity(); discord.set(win && !win.isDestroyed() && !win.isVisible() && a.idle ? null : a.show); };
const prefsFile = () => path.join(app.getPath('userData'), 'desktop.json');
const keep = () => { fs.mkdirSync(app.getPath('userData'), { recursive: true }); fs.writeFileSync(prefsFile(), JSON.stringify(prefs)); };
let leaving = false; // Windows выключается: установку не начинаем
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { front(); });
  app.whenReady().then(start).catch((e) => { dialog.showErrorBox(tr('Rafferty AI не запустилась'), e.stack || String(e)); app.exit(1); });
}

async function start() {
  Menu.setApplicationMenu(null);
  const home = app.getPath('userData');
  process.env.DATA_DIR = path.join(home, 'data');
  process.env.OFFLINE_DIR = path.join(home, 'offline');
  if (safeStorage.isEncryptionAvailable()) globalThis.raffertySecrets = { on: (s) => safeStorage.encryptString(s).toString('base64'), off: (s) => safeStorage.decryptString(Buffer.from(s, 'base64')) };
  try { Object.assign(prefs, JSON.parse(fs.readFileSync(prefsFile(), 'utf8'))); } catch { /* первый запуск */ }
  surf = createBrowser({ tr, icon: path.join(HERE, 'icon.ico') });
  globalThis.raffertyBrowser = surf;
  globalThis.raffertyPrint = print;
  globalThis.raffertyProxy = (url) => session.defaultSession.resolveProxy(url); // VPN-программы прописывают прокси в Windows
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
  win.once('ready-to-show', () => { if (!process.argv.includes('--hidden')) win.show(); });
  win.on('close', (e) => {
    if (quitting || !prefs.tray || !tray) return;
    e.preventDefault();
    win.hide();
    if (!prefs.told && Notification.isSupported()) { prefs.told = true; keep(); new Notification({ title: tr('Rafferty AI осталась у часов'), body: tr('Дела по расписанию и быстрое окно продолжают работать. Полностью закрыть можно правой кнопкой по значку.') }).show(); }
  });
  win.on('closed', () => { quick?.destroy(); surf.close(); if (overlay && !overlay.isDestroyed()) overlay.destroy(); app.quit(); });
  nativeTheme.on('updated', () => { if (!win.isDestroyed()) win.setTitleBarOverlay(bar()); });

  const own = (e) => ours(e.senderFrame?.url || '');
  ipcMain.handle('pick-folder', async (e) => (own(e) ? (await dialog.showOpenDialog(win, { title: tr('Папка проекта'), properties: ['openDirectory', 'createDirectory'] })).filePaths[0] : undefined));
  ipcMain.handle('save-pdf', async (e, id, title) => {
    if (!own(e) || !/^[0-9a-f-]{36}$/.test(id)) return false;
    const { filePath } = await dialog.showSaveDialog(win, { defaultPath: `${String(title || tr('Страница')).replace(/[\\/:*?"<>|]/g, '')}.pdf`, filters: [{ name: 'PDF', extensions: ['pdf'] }] });
    if (!filePath) return false;
    const page = new BrowserWindow({ show: false, width: 1000, height: 1400, webPreferences: { sandbox: true, contextIsolation: true } });
    try { await page.loadURL(`${origin}/preview/${id}`); await new Promise((ok) => setTimeout(ok, 700)); fs.writeFileSync(filePath, await page.webContents.printToPDF({ printBackground: true, pageSize: 'A4' })); } finally { page.destroy(); }
    return true;
  });
  ipcMain.on('theme', (e, t) => { if (own(e)) nativeTheme.themeSource = { light: 'light', dark: 'dark' }[t] || 'system'; });
  ipcMain.on('stop', (e) => { if (e.sender === overlay?.webContents) chats.stopWork(); });
  ipcMain.handle('open-file', async (e, id, n, folder) => {
    const f = own(e) && chats.madeFile(String(id), n);
    if (!f || !/\.(docx|xlsx|pptx|pdf)$/i.test(f.path) || !fs.existsSync(f.path)) return tr('Файл перенесён или удалён');
    if (folder) { shell.showItemInFolder(f.path); return ''; }
    return shell.openPath(f.path);
  });
  ipcMain.handle('settings', (e, patch) => {
    if (!own(e)) return null;
    for (const k of ['tray', 'hotkey', 'autostart', 'discord']) if (typeof patch?.[k] === 'boolean') prefs[k] = patch[k];
    if (patch) { keep(); apply(); }
    return { ...prefs, hotkeyOk: !prefs.hotkey || globalShortcut.isRegistered(HOTKEY), discordState: discord.available ? discord.state() : null };
  });
  ipcMain.on('quick-size', (e, h) => { if (e.sender === quick?.webContents) quick.setBounds({ height: Math.max(120, Math.min(640, Math.round(Number(h) || 0))) }); });
  ipcMain.on('quick-hide', (e) => { if (e.sender === quick?.webContents) quick.hide(); });
  ipcMain.on('quick-open', (e, id) => { if (e.sender !== quick?.webContents) return; quick.hide(); front(); if (/^[0-9a-f-]{36}$/.test(id)) win.webContents.send('open-chat', id); });
  ipcMain.on('show-browser', (e) => { if (own(e)) surf.show(); });
  makeTray();
  makeQuick(origin);
  apply();
  globalShortcut.register('Control+Alt+Q', () => chats.stopWork());
  chats.events.on('screen', (on) => { holding = on; watch(on); });
  chats.events.on('event', (e) => { story.take(e); tell(); });
  // Язык сменили в настройках: своё окно страница обновит сама, остальное обновляем мы
  chats.events.on('lang', () => { tell(); quick?.webContents.reload(); if (!holding && overlay && !overlay.isDestroyed()) overlay.destroy(); });
  win.on('show', tell); win.on('hide', tell); tell();
  // Долгое дело закончилось, а окно свёрнуто или закрыто другим: сообщаем
  const states = new Map();
  chats.events.on('event', (e) => {
    if (!e.meta) return;
    const was = states.get(e.chat);
    states.set(e.chat, e.meta.status);
    if (win.isDestroyed() || win.isFocused() || holding || was === e.meta.status || !was || !Notification.isSupported()) return;
    if (e.meta.status !== 'waiting' && !(e.meta.status === 'idle' && was === 'working')) return;
    const n = new Notification({ title: e.meta.title, body: e.meta.status === 'waiting' ? tr('Нужен ваш ответ') : tr('Готово'), silent: false });
    n.on('click', () => { if (win.isMinimized()) win.restore(); win.show(); win.focus(); });
    n.show();
  });
  // Модель ждёт ответа: показываем окно, после ответа снова убираем
  chats.events.on('event', (e) => { if (holding && e.meta && (e.meta.status === 'waiting') !== asking) { asking = e.meta.status === 'waiting'; watch(!asking); } });

  updater = createUpdater({ version: app.getVersion(), dir: path.join(home, 'updates'), get: (url, o) => net.fetch(url, o), tr, onChange: (s) => { if (!win.isDestroyed()) win.webContents.send('update', s); } });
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
  throw new Error(tr('Не нашлось свободного порта'));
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
    overlay.loadFile(path.join(HERE, 'overlay.html'), { query: { lang: lang(), text: tr('Rafferty управляет мышью'), stop: tr('Стоп') } });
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
  if (relaunch) { quitting = true; app.quit(); }
}

app.on('will-quit', () => { discord.turn(false); tray?.destroy(); chats?.stopAll(); finish(); globalShortcut.unregisterAll(); install(false); });
app.on('window-all-closed', () => app.quit());
app.on('before-quit', () => { quitting = true; });

// ---------- у часов ----------
const front = () => { if (!win || win.isDestroyed()) return; if (win.isMinimized()) win.restore(); win.show(); win.focus(); };
function apply() {
  if (globalShortcut.isRegistered(HOTKEY)) globalShortcut.unregister(HOTKEY);
  if (prefs.hotkey) globalShortcut.register(HOTKEY, toggleQuick);
  discord.turn(prefs.discord);
  if (app.isPackaged && !process.env.RAFFERTY_HOME) app.setLoginItemSettings({ openAtLogin: prefs.autostart, args: ['--hidden'] });
}
function makeTray() {
  tray = new Tray(path.join(HERE, 'icon.ico'));
  tray.setToolTip('Rafferty AI');
  tray.on('click', front);
  const menu = () => {
    const next = chats.schedule.list().filter((t) => t.on && t.next).sort((a, b) => a.next - b.next)[0];
    const when = next && new Date(next.next).toLocaleString(locale(), { weekday: 'short', hour: '2-digit', minute: '2-digit' });
    tray.popUpContextMenu(Menu.buildFromTemplate([
      { label: tr('Открыть Rafferty AI'), click: front },
      { label: tr('Быстрый вопрос'), accelerator: prefs.hotkey ? HOTKEY : undefined, click: toggleQuick },
      { type: 'separator' },
      { label: next ? tr`Дальше: ${next.title.slice(0, 40)}, ${when}` : tr('Дел по расписанию нет'), enabled: Boolean(next), click: () => { front(); win.webContents.send('open-chat', 'plans'); } },
      { label: tr('Остановить всю работу'), click: () => chats.stopWork() },
      ...(updater?.file() ? [{ label: tr`Обновить до ${updater.state().next}`, click: () => install(true) }] : []),
      { type: 'separator' },
      { label: tr('Выйти'), click: () => { quitting = true; app.quit(); } },
    ]));
  };
  tray.on('right-click', menu);
}

// ---------- быстрое окно ----------
function makeQuick(origin) {
  quick = new BrowserWindow({ width: 720, height: 140, show: false, frame: false, transparent: true, resizable: false, skipTaskbar: true, alwaysOnTop: true, hasShadow: false, icon: path.join(HERE, 'icon.ico'), webPreferences: { preload: path.join(HERE, 'preload.cjs'), contextIsolation: true, sandbox: true, spellcheck: false } });
  quick.setAlwaysOnTop(true, 'pop-up-menu');
  quick.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:\/\//.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  quick.webContents.on('will-navigate', (e, url) => { if (new URL(url).origin !== origin) e.preventDefault(); });
  quick.on('blur', () => { if (!quick.webContents.isDevToolsOpened()) quick.hide(); });
  quick.on('close', (e) => { if (!quitting) { e.preventDefault(); quick.hide(); } });
  quick.loadURL(`${origin}/?quick=1`);
}
async function toggleQuick() {
  if (!quick || quick.isDestroyed()) return;
  if (quick.isVisible()) return quick.hide();
  const { workArea: a } = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  quick.setBounds({ x: Math.round(a.x + (a.width - 720) / 2), y: Math.round(a.y + a.height * 0.2), width: 720 });
  quick.show();
  quick.focus();
  const text = await Promise.resolve(clipboard.readText()).catch(() => ''); // в новых Electron чтение с ожиданием
  if (!quick.isDestroyed()) quick.webContents.send('quick', String(text || '').slice(0, 6000));
}

// ---------- PDF ----------
async function print(html) {
  const file = path.join(app.getPath('temp'), `rafferty-${process.pid}-${Date.now()}.html`);
  fs.writeFileSync(file, html);
  const page = new BrowserWindow({ show: false, webPreferences: { sandbox: true, contextIsolation: true, javascript: false } });
  try { await page.loadFile(file); return await page.webContents.printToPDF({ printBackground: true, preferCSSPageSize: true }); } finally { page.destroy(); fs.rmSync(file, { force: true }); }
}
