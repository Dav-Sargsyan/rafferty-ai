// Отдельное окно браузера, которым управляет модель. Своё хранилище: входы на сайты не смешиваются с чатом
import { BrowserWindow, session } from 'electron';
import { isPrivate } from './web.mjs';

// Находит на странице всё, что можно нажать или заполнить, и нумерует
const SCAN = `(() => {
  const seen = []; const out = [];
  const name = (e) => (e.getAttribute('aria-label') || e.labels?.[0]?.innerText || e.placeholder || e.innerText || e.title || e.alt || e.querySelector?.('img')?.alt || e.name || '').trim().replace(/\\s+/g, ' ').slice(0, 80);
  for (const e of document.querySelectorAll('a[href],button,input:not([type=hidden]),textarea,select,summary,[role=button],[role=link],[role=checkbox],[role=radio],[role=tab],[role=menuitem],[role=option],[role=combobox],[contenteditable=true],[onclick]')) {
    if (seen.length >= 130) break;
    const r = e.getBoundingClientRect(); const s = getComputedStyle(e);
    if (r.width < 4 || r.height < 4 || s.visibility === 'hidden' || s.display === 'none' || e.disabled || seen.some((x) => x.contains(e) && x.tagName === 'A' && e.tagName !== 'INPUT')) continue;
    const t = e.tagName.toLowerCase(); const n = name(e);
    if (!n && !['input', 'textarea', 'select'].includes(t)) continue;
    seen.push(e);
    out.push({ type: t === 'a' ? 'link' : t === 'input' ? 'input ' + e.type : e.getAttribute('role') || t, name: n, value: e.type === 'password' ? '' : e.type === 'checkbox' || e.type === 'radio' ? (e.checked ? 'on' : 'off') : t === 'select' ? e.selectedOptions[0]?.text.slice(0, 60) : typeof e.value === 'string' && t !== 'button' ? e.value.slice(0, 80) : '' });
  }
  window.__raf = seen;
  return { title: document.title.slice(0, 160), elements: out, text: (document.body?.innerText || '').replace(/[ \\t]+/g, ' ').replace(/\\n\\s*\\n+/g, '\\n').slice(0, 7000) };
})()`;
const WORLD = 917;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export function createBrowser({ icon, tr = (s) => s, onOpen = () => {} }) {
  let win = null;
  let blocked = '';
  const local = (url) => { try { const u = new URL(url); if (!/^(https?|wss?):$/.test(u.protocol)) return !/^(data|blob|about):$/.test(u.protocol); const h = u.hostname.replace(/^\[|\]$/g, ''); return h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || (/^[\d.]+$|:/.test(h) && isPrivate(h)); } catch { return true; } };
  function open() {
    if (win && !win.isDestroyed()) return win;
    const s = session.fromPartition('persist:agent');
    s.setPermissionRequestHandler((w, what, done) => done(false));
    s.setPermissionCheckHandler(() => false);
    s.webRequest.onBeforeRequest((d, done) => done({ cancel: local(d.url) }));
    s.removeAllListeners('will-download');
    s.on('will-download', (e, item) => { e.preventDefault(); blocked = `The site tried to download "${item.getFilename()}". Downloads are off, tell the user.`; });
    win = new BrowserWindow({ width: 1180, height: 820, title: tr('Браузер Rafferty'), icon, show: false, autoHideMenuBar: true, webPreferences: { session: s, sandbox: true, contextIsolation: true, nodeIntegration: false } });
    const wc = win.webContents;
    wc.setUserAgent(wc.getUserAgent().replace(/\s(rafferty-ai|Rafferty AI|Electron)\/\S+/gi, ''));
    wc.setWindowOpenHandler(({ url }) => { if (!local(url)) wc.loadURL(url).catch(() => {}); return { action: 'deny' }; });
    wc.on('will-navigate', (e, url) => { if (local(url)) e.preventDefault(); });
    wc.on('will-prevent-unload', (e) => e.preventDefault());
    win.on('closed', () => { win = null; });
    win.showInactive();
    onOpen(win);
    return win;
  }
  const js = (code) => win.webContents.executeJavaScriptInIsolatedWorld(WORLD, [{ code }]);
  async function settle(max = 9000) {
    const t = Date.now(); await wait(180);
    while (win && !win.isDestroyed() && win.webContents.isLoadingMainFrame() && Date.now() - t < max) await wait(100);
    // Страницы дорисовываются сами: ждём, пока текст перестанет меняться
    let last = -1;
    while (Date.now() - t < Math.min(max, 3500)) { const n = await js('document.body ? document.body.innerText.length : 0').catch(() => 0); if (n === last && n > 0) break; last = n; await wait(220); }
  }
  const find = async (n) => { const r = await js(`(() => { const e = (window.__raf || [])[${Number(n)}]; if (!e || !e.isConnected) return null; e.scrollIntoView({ block: 'center', behavior: 'instant' }); const b = e.getBoundingClientRect(); return { x: Math.round(b.x + Math.min(b.width / 2, 300)), y: Math.round(b.y + b.height / 2), type: e.type || '', tag: e.tagName }; })()`); if (!r) throw new Error(`Element ${n} is gone. Read the page again.`); return r; };
  async function one(a) {
    const wc = win.webContents;
    const click = (p) => { for (const type of ['mouseMove', 'mouseDown', 'mouseUp']) wc.sendInputEvent({ type, x: p.x, y: p.y, button: 'left', clickCount: 1 }); };
    switch (a.type) {
      case 'open': { let u = String(a.url || a.text || '').trim(); if (!/^https?:\/\//i.test(u)) u = `https://${u}`; if (local(u)) throw new Error('Local addresses are closed'); await wc.loadURL(u).catch((e) => { if (!/ERR_ABORTED/.test(e.message)) throw new Error(`The page did not open: ${e.code || e.message}`); }); break; }
      case 'click': click(await find(a.element)); break;
      case 'fill': {
        const p = await find(a.element);
        if (p.type === 'password') throw new Error('This is a password field. Ask the user to type it in the browser window.');
        await js(`(() => { const e = window.__raf[${Number(a.element)}]; e.focus(); if (e.select) e.select(); else getSelection().selectAllChildren(e); })()`);
        const text = String(a.text ?? '').slice(0, 5000);
        await wait(90);
        await wc.insertText(text);
        await wait(260);
        // Многие сайты подменяют поле, как только в него встали: находим новое и вводим ещё раз
        const lost = await js(`(() => { const n = ${Number(a.element)}; const want = ${JSON.stringify(text)}; const has = (e) => e && e.isConnected && (e.value ?? e.innerText ?? '').includes(want.trim().slice(0, 40)); const old = window.__raf[n]; if (has(old)) return false; const field = (e) => e && e.matches?.('input,textarea,[contenteditable=true]') && e.type !== 'password'; const same = [...document.querySelectorAll('input,textarea')].find((e) => field(e) && e.getBoundingClientRect().width > 4 && ((old.name && e.name === old.name) || (old.placeholder && e.placeholder === old.placeholder))); const e = old.isConnected ? old : field(document.activeElement) ? document.activeElement : same; if (!e) return false; window.__raf[n] = e; if (has(e)) return false; e.focus(); e.select?.(); return true; })()`);
        if (lost) { await wait(150); await wc.insertText(text); }
        break;
      }
      case 'choose': { const ok = await js(`(() => { const e = window.__raf[${Number(a.element)}]; const w = ${JSON.stringify(String(a.text || '').toLowerCase())}; const o = e && [...(e.options || [])].find((x) => x.text.trim().toLowerCase() === w) || e && [...(e.options || [])].find((x) => x.text.toLowerCase().includes(w)); if (!o) return false; e.value = o.value; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`); if (!ok) throw new Error('No such option in the list'); break; }
      case 'press': { const k = { enter: 'Enter', tab: 'Tab', escape: 'Escape', esc: 'Escape', space: 'Space', down: 'Down', up: 'Up', pagedown: 'PageDown', backspace: 'Backspace' }[String(a.key || '').toLowerCase()]; if (!k) throw new Error('Unknown key'); wc.sendInputEvent({ type: 'keyDown', keyCode: k }); if (k === 'Enter') wc.sendInputEvent({ type: 'char', keyCode: '\u000d' }); wc.sendInputEvent({ type: 'keyUp', keyCode: k }); break; }
      case 'scroll': await js(`window.scrollBy({ top: ${a.direction === 'up' ? -1 : 1} * innerHeight * 0.85, behavior: 'instant' })`); break;
      case 'back': wc.navigationHistory.goBack(); break;
      case 'wait': await wait(Math.min(10, Math.max(1, Number(a.seconds) || 1)) * 1000); break;
      default: throw new Error(`Unknown action ${a.type}`);
    }
  }
  return {
    async act(actions, { picture = false, signal } = {}) {
      open();
      let problem = ''; blocked = '';
      for (const a of actions) {
        if (signal?.aborted || !win) break;
        try { await one(a); } catch (e) { problem = e.message; break; }
        await settle(a.type === 'open' ? 15_000 : 7000);
        // После перехода номера элементов уже другие: снимаем страницу заново
        if (['click', 'press', 'back', 'open'].includes(a.type)) await js(SCAN).catch(() => {});
      }
      if (!win) throw new Error('The user closed the browser window');
      const s = await js(SCAN).catch(() => ({ title: '', elements: [], text: '' }));
      const url = win.webContents.getURL();
      let image;
      if (picture || (s.text.length < 60 && s.elements.length < 3 && /^https?:/.test(url))) { const i = await win.webContents.capturePage(); image = i.resize({ width: Math.min(1100, i.getSize().width) }).toJPEG(62).toString('base64'); }
      return { ...s, url: url || 'about:blank', host: /^https?:/.test(url) ? new URL(url).host : '', problem: problem || blocked, image };
    },
    show: () => { if (win) { win.show(); win.focus(); } },
    close: () => { win?.destroy(); win = null; },
  };
}
