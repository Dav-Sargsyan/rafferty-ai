// Выход в интернет: напрямую, через прокси из настроек Windows (его ставят VPN-программы) или через свой.
// Обычный fetch системный прокси не замечает, поэтому туннель строим сами, без сторонних библиотек.
import http from 'node:http';
import https from 'node:https';
import netCore from 'node:net';
import tls from 'node:tls';
import zlib from 'node:zlib';
import { Readable } from 'node:stream';
import { execFile } from 'node:child_process';
import { tr } from './lang.mjs';

const LOCAL = /^(localhost|127\.|\[?::1\]?$|0\.0\.0\.0$)/i;

// Сервис отвечает, но не пускает из этой страны. Это не беда ключа и не беда модели
export function closedHere(host, status, text = '') {
  if (status === 451) return true;
  if (![400, 401, 403].includes(status)) return false;
  if (/location is not supported|unsupported_country|error code: 1009/i.test(text)) return true;
  if (/(country|region|territory)[^.\n]{0,40}(not (supported|available|allowed)|unsupported|restricted|blocked)/i.test(text)) return true;
  if (/(not (supported|available|allowed)|unsupported|restricted) (in|for|from) (your|this) (current )?(country|region|territory|location)/i.test(text)) return true;
  // Groq страну не называет: просто не пускает из сети
  return status === 403 && /groq/.test(host) && /check your network settings|^\s*forbidden\s*$|"message"\s*:\s*"forbidden"/i.test(text);
}

export function parseProxy(text) {
  let s = String(text || '').trim();
  if (!s) return null;
  if (!/^[a-z0-9]+:\/\//i.test(s)) s = `http://${s}`;
  let u;
  try { u = new URL(s); } catch { return null; }
  const kind = u.protocol.slice(0, -1).replace(/^socks5?h?$/, 'socks');
  if (!['http', 'https', 'socks'].includes(kind) || !u.hostname) return null;
  const port = Number(u.port) || { http: 80, https: 443, socks: 1080 }[kind];
  return { kind, host: u.hostname.replace(/^\[|\]$/g, ''), port, user: decodeURIComponent(u.username), pass: decodeURIComponent(u.password), id: `${kind}://${u.username ? `${u.username}:${u.password}@` : ''}${u.hostname}:${port}` };
}
// Windows хранит либо один адрес на всё, либо «http=…;https=…;socks=…»
export function parseWindows(server) {
  if (!/=/.test(server)) return parseProxy(server);
  const by = Object.fromEntries(server.split(';').map((x) => x.trim().split('=')).filter((x) => x[1]).map(([k, v]) => [k.toLowerCase(), v]));
  return parseProxy(by.https || by.http) || (by.socks ? parseProxy(`socks5://${by.socks.replace(/^\w+:\/\//, '')}`) : null);
}
// То же самое словами браузера: «PROXY 127.0.0.1:10809; DIRECT»
export function parsePac(line) {
  const m = /^(PROXY|HTTPS|SOCKS5?)\s+([^\s;]+)/i.exec(String(line).trim());
  return m ? parseProxy(`${{ PROXY: 'http', HTTPS: 'https' }[m[1].toUpperCase()] || 'socks5'}://${m[2]}`) : null;
}

const fail = (message) => Object.assign(new Error(message), { proxy: true });
// Соединение с нужным сайтом сквозь прокси. Имя сайта превращает в адрес сам прокси
export function openTunnel(px, host, port, ms = 10_000) {
  return new Promise((resolve, reject) => {
    const s = px.kind === 'https' ? tls.connect({ host: px.host, port: px.port, servername: netCore.isIP(px.host) ? undefined : px.host }) : netCore.connect({ host: px.host, port: px.port });
    let step = 0; let buf = Buffer.alloc(0); let done = false;
    const end = (e) => { if (done) return; done = true; clearTimeout(timer); s.removeListener('data', take); if (e) { s.destroy(); reject(e.proxy ? e : fail({ ECONNREFUSED: tr('По этому адресу ничего не отвечает. Проверьте, что прокси запущен и порт верный'), ENOTFOUND: tr('Такого адреса нет. Проверьте, нет ли опечатки'), ETIMEDOUT: tr('Прокси не ответил вовремя') }[e.code] || tr`Прокси не отвечает: ${e.code || e.message}`)); } else { if (buf.length) { s.pause(); s.unshift(buf); setImmediate(() => s.resume()); } resolve(s); } };
    const timer = setTimeout(() => end(fail(tr('Прокси не ответил вовремя'))), ms);
    const ask = () => { const h = Buffer.from(host); s.write(Buffer.concat([Buffer.from([5, 1, 0, 3, h.length]), h, Buffer.from([port >> 8, port & 255])])); step = 2; };
    const take = (d) => {
      buf = Buffer.concat([buf, d]);
      if (px.kind !== 'socks') {
        const at = buf.indexOf('\r\n\r\n');
        if (at < 0) { if (buf.length > 32_000) end(fail(tr('Прокси ответил непонятно'))); return; }
        const code = Number(/^HTTP\/1\.\d (\d{3})/.exec(buf.toString('latin1', 0, at))?.[1]);
        buf = buf.subarray(at + 4);
        return end(code === 200 ? null : fail(code === 407 ? tr('Прокси просит логин и пароль') : code ? tr`Прокси отказал: ${code}` : tr('По этому адресу не прокси')));
      }
      if (step === 0) {
        if (buf.length < 2) return;
        const how = buf[1]; if (buf[0] !== 5) return end(fail(tr('По этому адресу не SOCKS5')));
        buf = buf.subarray(2);
        if (how === 0) return ask();
        if (how !== 2) return end(fail(tr('Прокси просит логин и пароль')));
        const u = Buffer.from(px.user); const p = Buffer.from(px.pass);
        s.write(Buffer.concat([Buffer.from([1, u.length]), u, Buffer.from([p.length]), p])); step = 1;
      } else if (step === 1) {
        if (buf.length < 2) return;
        if (buf[1] !== 0) return end(fail(tr('Логин или пароль прокси не подошли')));
        buf = buf.subarray(2); ask();
      } else {
        if (buf.length < 5) return;
        if (buf[1] !== 0) return end(fail(tr('Прокси не смог открыть сайт')));
        const size = 6 + (buf[3] === 1 ? 4 : buf[3] === 4 ? 16 : 1 + buf[4]);
        if (buf.length < size) return;
        buf = buf.subarray(size); end();
      }
    };
    s.on('error', end); s.on('close', () => end(fail(tr('Прокси закрыл соединение')))); s.on('data', take);
    s.once(px.kind === 'https' ? 'secureConnect' : 'connect', () => {
      if (px.kind === 'socks') return s.write(px.user ? Buffer.from([5, 2, 0, 2]) : Buffer.from([5, 1, 0]));
      const at = `${host}:${port}`;
      s.write(`CONNECT ${at} HTTP/1.1\r\nHost: ${at}\r\n${px.user ? `Proxy-Authorization: Basic ${Buffer.from(`${px.user}:${px.pass}`).toString('base64')}\r\n` : ''}\r\n`);
    });
  });
}

const agents = new Map();
function agentsFor(px) {
  if (agents.has(px.id)) return agents.get(px.id);
  const plain = new http.Agent({ keepAlive: true }); const safe = new https.Agent({ keepAlive: true });
  plain.createConnection = (o, cb) => { openTunnel(px, o.host, Number(o.port)).then((s) => cb(null, s), cb); };
  safe.createConnection = (o, cb) => {
    openTunnel(px, o.host, Number(o.port)).then((socket) => {
      const t = tls.connect({ socket, servername: netCore.isIP(o.host) ? undefined : o.host, ALPNProtocols: ['http/1.1'], ca: o.ca });
      const bad = (e) => { t.destroy(); cb(e); };
      t.once('error', bad); t.once('secureConnect', () => { t.removeListener('error', bad); cb(null, t); });
    }, cb);
  };
  const pair = { 'http:': plain, 'https:': safe };
  agents.set(px.id, pair);
  return pair;
}

// Тот же fetch, только сквозь прокси
export async function fetchVia(px, url, opt = {}, hop = 0) {
  const u = new URL(url); const { signal } = opt;
  signal?.throwIfAborted();
  const headers = Object.fromEntries(new Headers(opt.headers));
  let body = null;
  if (opt.body !== undefined && opt.body !== null) {
    const pack = new Response(opt.body);
    body = Buffer.from(await pack.arrayBuffer());
    headers['content-type'] ??= pack.headers.get('content-type') || 'application/octet-stream';
    headers['content-length'] = String(body.length);
  }
  const method = (opt.method || 'GET').toUpperCase();
  const once = () => new Promise((resolve, reject) => {
    const req = (u.protocol === 'http:' ? http : https).request({ host: u.hostname.replace(/^\[|\]$/g, ''), port: u.port || (u.protocol === 'http:' ? 80 : 443), path: u.pathname + u.search, method, headers: { accept: '*/*', ...headers }, agent: agentsFor(px)[u.protocol] });
    let res;
    const stop = () => { const e = signal.reason; reject(e); req.destroy(); res?.destroy(e); };
    signal?.addEventListener('abort', stop, { once: true });
    req.on('error', (e) => { signal?.removeEventListener('abort', stop); e.reused = req.reusedSocket; reject(e); });
    req.on('response', (r) => { res = r; r.on('close', () => signal?.removeEventListener('abort', stop)); resolve(r); });
    req.end(body);
  });
  let res;
  // Сервер мог закрыть старое соединение как раз перед нашим запросом
  try { res = await once(); } catch (e) { if (!e.reused || signal?.aborted) throw e; res = await once(); }
  const to = [301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location;
  if (to && opt.redirect !== 'manual') {
    res.resume();
    if (hop > 9) throw new Error(tr('Слишком много переадресаций'));
    const next = new URL(to, u); const same = [307, 308].includes(res.statusCode);
    if (next.origin !== u.origin) { delete headers.authorization; delete headers['x-api-key']; }
    if (!same) { delete headers['content-type']; delete headers['content-length']; }
    return fetchVia(px, next.href, { ...opt, headers, method: same ? method : 'GET', body: same ? opt.body : undefined }, hop + 1);
  }
  const out = new Headers();
  for (let i = 0; i < res.rawHeaders.length; i += 2) out.append(res.rawHeaders[i], res.rawHeaders[i + 1]);
  const unzip = { gzip: zlib.createGunzip, br: zlib.createBrotliDecompress, deflate: zlib.createInflate }[out.get('content-encoding')];
  let stream = res;
  if (unzip) { out.delete('content-encoding'); out.delete('content-length'); stream = unzip(); res.on('error', (e) => stream.destroy(e)); res.pipe(stream); }
  const empty = [204, 205, 304].includes(res.statusCode) || method === 'HEAD';
  if (empty) res.resume();
  return new Response(empty ? null : Readable.toWeb(stream), { status: res.statusCode, statusText: res.statusMessage, headers: out });
}

const reg = () => new Promise((ok) => {
  if (process.platform !== 'win32') return ok(null);
  execFile('reg', ['query', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings'], { windowsHide: true, timeout: 3000 }, (e, text = '') => {
    const on = /ProxyEnable\s+REG_DWORD\s+0x1/i.test(text); const at = /ProxyServer\s+REG_SZ\s+(\S+)/i.exec(text)?.[1];
    ok(!e && on && at ? parseWindows(at) : null);
  });
});

// ---------- выбор дороги ----------
let conf = { mode: 'auto', url: '', hosts: {} };
let keep = () => {};
let seen = { at: 0, px: null }; // что сейчас стоит в Windows
let downUntil = 0; // VPN закрыли, а настройка осталась: идём напрямую
const open = new Map(); // сайт -> { at, ok }: открывается ли напрямую

export function setupNet(saved, save) { conf = { mode: 'auto', url: '', hosts: {}, ...saved }; keep = save; }
export async function systemProxy(url = 'https://openrouter.ai/') {
  // В приложении спрашиваем сам Chromium: он понимает и файлы автонастройки
  if (globalThis.raffertyProxy) return parsePac(await globalThis.raffertyProxy(url).catch(() => ''));
  if (Date.now() - seen.at > 15_000) seen = { at: Date.now(), px: await reg() };
  return seen.px;
}
export async function netState() {
  const own = parseProxy(conf.url); const win = await systemProxy();
  return { mode: conf.mode, own: own ? `${own.kind === 'socks' ? 'socks5' : own.kind}://${own.user ? `${own.user}:•••@` : ''}${own.host}:${own.port}` : '', system: win ? `${win.host}:${win.port}` : '' };
}
export function setNet(next) { conf = { ...conf, ...next, hosts: {} }; open.clear(); downUntil = 0; seen.at = 0; keep(conf); }
export const forgetRoutes = () => { conf.hosts = {}; open.clear(); downUntil = 0; seen.at = 0; };
export const viaProxy = (url) => conf.mode === 'own' && Boolean(conf.hosts[new URL(url).host]);

// Провайдер может молча глотать соединение. Проверяем заранее, чтобы не ждать десять секунд на каждом вопросе
function reachable(u) {
  const hit = open.get(u.host);
  if (hit && Date.now() - hit.at < 30 * 60_000) return hit.ok;
  const ok = new Promise((done) => {
    const s = tls.connect({ host: u.hostname, port: Number(u.port) || 443, servername: u.hostname });
    const end = (v) => { clearTimeout(t); s.destroy(); done(v); };
    const t = setTimeout(() => end(false), 3500);
    s.once('secureConnect', () => end(true)); s.once('error', () => end(false));
  });
  open.set(u.host, { at: Date.now(), ok });
  return ok;
}

export async function get(url, opt = {}) {
  const u = new URL(url);
  const direct = () => globalThis.fetch(url, opt);
  if (conf.mode === 'off' || LOCAL.test(u.hostname)) return direct();
  if (conf.mode === 'auto') {
    // VPN включён для всей системы: ведём себя как браузер
    const px = Date.now() > downUntil ? await systemProxy(u.href) : null;
    if (!px) return direct();
    try { return await fetchVia(px, url, opt); } catch (e) { if (!e.proxy || opt.signal?.aborted) throw e; downUntil = Date.now() + 60_000; return direct(); }
  }
  // Свой прокси тратим только на сайты, которые сами не открываются
  const px = parseProxy(conf.url);
  if (!px) return direct();
  const around = async () => { const r = await fetchVia(px, url, opt); if (!conf.hosts[u.host]) { conf.hosts[u.host] = Date.now(); keep(conf); } return r; };
  if (Date.now() - conf.hosts[u.host] < 7 * 864e5) return around();
  if (u.protocol === 'https:' && !(await reachable(u))) return around();
  let res;
  try { res = await direct(); } catch (e) { if (opt.signal?.aborted) throw e; return around(); }
  if (closedHere(u.host, res.status, [400, 401, 403].includes(res.status) ? await res.clone().text() : '')) { res.body?.cancel().catch(() => {}); return around(); }
  return res;
}
