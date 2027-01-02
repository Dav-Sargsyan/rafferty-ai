// Поиск в интернете и чтение страниц
import dns from 'node:dns/promises';
import net from 'node:net';
import { get } from './net.mjs';
import { tr, lang } from './lang.mjs';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) RaffertyAI/1.0';
const plain = (s) => s.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#(x?)([0-9a-f]+);/gi, (_, x, n) => { try { return String.fromCodePoint(parseInt(n, x ? 16 : 10)); } catch { return ''; } }).replace(/[ \t]+/g, ' ').trim();

export async function searchWeb(query, signal) {
  const res = await get(`https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`, { headers: { 'user-agent': UA, 'accept-language': lang() === 'en' ? 'en' : 'ru,en;q=0.8' }, signal: AbortSignal.any([signal, AbortSignal.timeout(12_000)]) });
  const html = await res.text();
  const out = [];
  for (const part of html.split(/class="result results_links/).slice(1)) {
    const a = /class="result__a"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/.exec(part);
    if (!a || /class="badge--ad/.test(part)) continue;
    const link = new URL(plain(a[1]), 'https://duckduckgo.com');
    const url = link.searchParams.get('uddg') || link.href;
    if (!/^https?:/.test(url)) continue;
    out.push({ title: plain(a[2]), url, text: plain(/class="result__snippet"[^>]*>([\s\S]*?)<\/a>/.exec(part)?.[1] || '') });
    if (out.length >= 7) break;
  }
  if (!out.length) throw new Error(tr('Поиск сейчас не отвечает'));
  return out;
}

// Внутренние адреса компьютера и домашней сети модели недоступны
export function isPrivate(ip) {
  if (net.isIPv4(ip)) { const [a, b] = ip.split('.').map(Number); return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 100 && b >= 64 && b < 128) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b < 32) || (a === 192 && b === 168); }
  const x = ip.toLowerCase();
  const v4 = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(x);
  return v4 ? isPrivate(v4[1]) : x === '::1' || x === '::' || /^(fc|fd|fe[89ab]|ff)/.test(x) || x.startsWith('::ffff:');
}
async function checkUrl(raw) {
  const u = new URL(raw);
  if (!/^https?:$/.test(u.protocol)) throw new Error('Only http and https pages can be opened');
  const host = u.hostname.replace(/^\[|\]$/g, '');
  const list = net.isIP(host) ? [{ address: host }] : await dns.lookup(host, { all: true });
  if (!list.length || list.some((x) => isPrivate(x.address))) throw new Error('This address belongs to the local network and is closed');
  return u.href;
}
export async function readPage(url, signal) {
  let next = url;
  let res;
  for (let hop = 0; ; hop++) {
    next = await checkUrl(next);
    res = await get(next, { redirect: 'manual', headers: { 'user-agent': UA, 'accept-language': lang() === 'en' ? 'en' : 'ru,en;q=0.8' }, signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]) });
    const to = res.status >= 300 && res.status < 400 && res.headers.get('location');
    if (!to) break;
    if (hop === 5) throw new Error('Too many redirects');
    next = new URL(to, next).href;
  }
  if (!res.ok) throw new Error(`The site answered ${res.status}`);
  const type = res.headers.get('content-type') || '';
  if (!/text|json|xml/.test(type)) throw new Error(`This is not a text page (${type || 'unknown type'})`);
  let raw = '';
  const dec = new TextDecoder(/charset=([\w-]+)/i.exec(type)?.[1] || 'utf-8');
  for await (const c of res.body) { raw += dec.decode(c, { stream: true }); if (raw.length > 1_500_000) break; }
  if (!/html/.test(type)) return { title: '', url: next, text: raw.slice(0, 14_000) };
  const title = plain(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(raw)?.[1] || '');
  const body = (/<(article|main)[\s>][\s\S]*<\/\1>/i.exec(raw)?.[0] || raw)
    .replace(/<(script|style|noscript|svg|nav|footer|header|form|iframe)[\s>][\s\S]*?<\/\1>/gi, ' ').replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<\/(p|div|li|h[1-6]|tr|section|blockquote)>|<br[^>]*>/gi, '\n');
  return { title, url: next, text: plain(body).replace(/\s*\n\s*/g, '\n').slice(0, 14_000) };
}
