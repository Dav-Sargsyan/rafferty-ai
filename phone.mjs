// Доступ с телефона по домашней сети. Выключен, пока человек сам не включит.
// Пускаем только по секретной ссылке, а ключи и настройки с телефона не меняются.
import http from 'node:http';
import os from 'node:os';
import crypto from 'node:crypto';
import { tr } from './lang.mjs';

const CLOSED = (method, p) => /^\/api\/(phone|import)(\/|$)/.test(p) || (method !== 'GET' && /^\/api\/(keys|offline|packs|lang)(\/|$)/.test(p));
export const homeAddresses = (nets = os.networkInterfaces()) => Object.entries(nets).flatMap(([name, l]) => (l || []).filter((a) => a.family === 'IPv4' && !a.internal && /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(a.address)).map((a) => ({ name, ip: a.address })))
  .sort((a, b) => /vethernet|virtual|wsl|docker|vpn|tap|hyper/i.test(a.name) - /vethernet|virtual|wsl|docker|vpn|tap|hyper/i.test(b.name));
const same = (a, b) => { const [x, y] = [a, b].map((v) => crypto.createHash('sha256').update(String(v)).digest()); return crypto.timingSafeEqual(x, y); };

export function createPhone({ readJson, writeJson, handler, port = 4300, addresses = homeAddresses, bind = '0.0.0.0' }) {
  let conf = readJson('phone.json', { on: false, token: '' });
  let server = null;
  let error = '';
  const live = new Set();
  const save = () => writeJson('phone.json', conf);
  async function open() {
    if (server) return;
    conf.token ||= crypto.randomBytes(18).toString('base64url');
    const s = http.createServer((req, res) => {
      const no = (code, text) => { res.writeHead(code, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }); res.end(`<!DOCTYPE html><meta name="viewport" content="width=device-width"><body style="font:18px/1.5 system-ui;padding:15vh 24px;text-align:center;background:#212121;color:#f3f3f3">${text}`); };
      const at = s.address()?.port;
      if (!addresses().some((a) => req.headers.host === `${a.ip}:${at}`)) return no(403, tr('Неверный адрес'));
      const url = new URL(req.url, 'http://x');
      const key = url.searchParams.get('k');
      if (key !== null) {
        if (!same(key, conf.token)) return no(403, tr('Ссылка устарела. Отсканируйте новый код в настройках Rafferty AI на компьютере.'));
        // Ссылку открывает камера, для браузера это чужой переход. Поэтому без мгновенной переадресации:
        // сначала своя страница, и уже она открывает программу. Чужие запросы отсекает проверка origin ниже
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'set-cookie': `rafferty=${conf.token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=31536000`, 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' });
        return res.end('<!DOCTYPE html><meta name="viewport" content="width=device-width"><meta http-equiv="refresh" content="1;url=/"><body style="background:#212121"><script>location.replace("/")</script>');
      }
      if (!same(/(?:^|;\s*)rafferty=([\w-]+)/.exec(req.headers.cookie || '')?.[1] || '', conf.token)) return no(401, tr('Отсканируйте код в настройках Rafferty AI на компьютере.'));
      if (req.headers.origin && req.headers.origin !== `http://${req.headers.host}`) return no(403, tr('Чужой запрос'));
      if (url.pathname === '/phone.webmanifest') {
        // У ярлыка на главном экране своё хранилище, поэтому он каждый раз входит по ключу
        res.writeHead(200, { 'content-type': 'application/manifest+json', 'cache-control': 'no-store' });
        return res.end(JSON.stringify({ name: 'Rafferty AI', short_name: 'Rafferty', start_url: `/?k=${conf.token}`, scope: '/', display: 'standalone', background_color: '#212121', theme_color: '#212121', icons: [{ src: '/icon.svg', sizes: 'any', type: 'image/svg+xml' }] }));
      }
      if (CLOSED(req.method, url.pathname)) { res.writeHead(403, { 'content-type': 'application/json; charset=utf-8' }); return res.end(JSON.stringify({ error: { message: tr('Это меняется только на компьютере') } })); }
      req.phone = true;
      handler(req, res);
    });
    s.on('connection', (c) => { live.add(c); c.on('close', () => live.delete(c)); });
    await new Promise((ok, no) => { s.once('error', no); s.listen(port, bind, ok); }).catch((e) => { error = e.code === 'EADDRINUSE' ? tr('Порт 4300 занят другой программой') : e.message; throw Object.assign(new Error(error), { http: 400 }); });
    server = s; error = '';
  }
  const close = () => { server?.close(); for (const c of live) c.destroy(); server = null; };
  const state = () => ({ on: Boolean(server), error, links: server ? addresses().map((a) => ({ name: a.name, url: `http://${a.ip}:${server.address().port}/?k=${conf.token}` })) : [] });
  return {
    state, close,
    start: async () => { if (conf.on) await open().catch(() => {}); },
    async set({ on, reset }) { if (reset) { conf.token = ''; close(); } conf.on = Boolean(on); if (conf.on) await open(); else close(); save(); return state(); },
  };
}
