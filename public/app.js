import { markdown } from './md.js';
import { createChat } from './chat.js';
import { createVoice } from './voice.js';
import { createPlans } from './plans.js';

const QUICK = new URLSearchParams(location.search).has('quick');
const PHONE = !/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
document.body.classList.toggle('quick', QUICK);
document.body.classList.toggle('phone', PHONE);
if (PHONE) document.head.append(Object.assign(document.createElement('link'), { rel: 'manifest', href: '/phone.webmanifest', crossOrigin: 'use-credentials' }));

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) k in n ? (n[k] = v) : n.setAttribute(k, v);
  n.append(...kids.flat().filter((k) => k !== null && k !== undefined && k !== false && k !== ''));
  return n;
};
const ICONS = {
  star: '<path d="m12 3.800 2.500 5.200 5.700.800-4.100 4 1 5.700-5.100-2.700-5.100 2.700 1-5.700-4.100-4 5.700-.800z"/>',
  clock: '<circle cx="12" cy="12" r="8.500"/><path d="M12 7.500V12l3 2"/>', film: '<rect x="3" y="5" width="13" height="14" rx="3"/><path d="m16 10.500 5-3v9l-5-3"/>', wave: '<path d="M4 10v4M8 7v10M12 4v16M16 8v8M20 10.500v3"/>', phone: '<rect x="6.500" y="2.500" width="11" height="19" rx="3"/><path d="M11 18.500h2"/>', play: '<path d="M8 5.500v13l10.500-6.500z" fill="currentColor"/>', mute: '<path d="M4 9.500v5h3.500L12 18.500v-13L7.500 9.500z"/><path d="m16 10 4 4M20 10l-4 4"/>', gem: '<path d="M7 4.500h10l4 5.500-9 10L3 10z"/><path d="M3 10h18M9 10l3 10 3-10-2-5.500"/>', doc: '<path d="M7 3h6.500L19 8.500V19a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z"/><path d="M8.500 12h7M8.500 16h5"/>',
  panel: '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M9 4v16"/>',
  edit: '<path d="M12 4H7a3 3 0 0 0-3 3v10a3 3 0 0 0 3 3h10a3 3 0 0 0 3-3v-5"/><path d="M18.4 3.6a1.9 1.9 0 0 1 2.7 2.7L13 14.4 9.5 15l.6-3.5z"/>',
  image: '<rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="8.5" cy="9.5" r="1.5"/><path d="m4 17 4.5-4 3.5 3 3.5-4 5 5"/>',
  columns: '<rect x="3" y="4" width="7.5" height="16" rx="2"/><rect x="13.5" y="4" width="7.5" height="16" rx="2"/>',
  grid: '<rect x="4" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5"/>',
  spark: '<path d="M12 3.500l1.900 5.100a2.500 2.500 0 0 0 1.500 1.500L20.500 12l-5.100 1.900a2.500 2.500 0 0 0-1.500 1.500L12 20.500l-1.900-5.100a2.500 2.500 0 0 0-1.500-1.500L3.500 12l5.100-1.900a2.500 2.500 0 0 0 1.500-1.500z"/>',
  rank: '<path d="M5 20v-6M12 20V4M19 20v-11"/>', plug: '<path d="M9 3v5M15 3v5M6 8h12v3a6 6 0 0 1-12 0zM12 17v4"/>',
  folder: '<path d="M3 7.500A2.500 2.500 0 0 1 5.500 5H9l2.500 2.500h7A2.500 2.500 0 0 1 21 10v6.500a2.500 2.500 0 0 1-2.500 2.500h-13A2.500 2.500 0 0 1 3 16.500z"/>', screen: '<rect x="3" y="4" width="18" height="12.500" rx="2.500"/><path d="M9 20.500h6M12 16.500v4"/>',
  file: '<path d="M7 3h6.500L19 8.500V19a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z"/><path d="M13 3.500V9h5.500"/>', search: '<circle cx="11" cy="11" r="6.500"/><path d="m16 16 4.500 4.500"/>', terminal: '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="m7.500 9 3 3-3 3M13 15h4"/>', hand: '<path d="M6 3.500 19 11l-5.500 1.500L11 18z"/>', keys: '<rect x="2.500" y="6" width="19" height="12" rx="2.500"/><path d="M6.500 10h.01M10 10h.01M14 10h.01M17.500 10h.01M8 14h8"/>', eye: '<path d="M2.500 12S6 5.500 12 5.500 21.500 12 21.500 12 18 18.500 12 18.500 2.500 12 2.500 12z"/><circle cx="12" cy="12" r="2.800"/>', undo: '<path d="M8 5 4 9l4 4M4 9h10a5.500 5.500 0 0 1 0 11h-3"/>', pause: '<path d="M9 6v12M15 6v12"/>', bolt: '<path d="M13 3 5 13.500h6L10.500 21 19 10.500h-6.500z"/>', globe: '<circle cx="12" cy="12" r="8.500"/><path d="M3.500 12h17M12 3.500c5 5.500 5 11.500 0 17M12 3.500c-5 5.500-5 11.500 0 17"/>', offline: '<path d="M12 4v10M8 10.500l4 4 4-4"/><path d="M4 16v1.500A2.500 2.500 0 0 0 6.500 20h11a2.500 2.500 0 0 0 2.500-2.500V16"/>',
  pin: '<path d="M9 3.500h6l-1 6 3 3.500H7l3-3.500z"/><path d="M12 13v7.500"/>', dots: '<circle cx="5.500" cy="12" r="1.300" fill="currentColor"/><circle cx="12" cy="12" r="1.300" fill="currentColor"/><circle cx="18.500" cy="12" r="1.300" fill="currentColor"/>', page: '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M3 9h18M6.500 6.500h.01M9 6.500h.01"/>', list: '<path d="M10 6h10M10 12h10M10 18h10M4 6l1 1 2-2M4 12l1 1 2-2M4 18l1 1 2-2"/>', shield: '<path d="M12 3.500 19 6v5.500c0 4.500-3 7.500-7 9-4-1.500-7-4.500-7-9V6z"/><path d="m9 12 2.200 2.200L15 10.500"/>', clip: '<path d="m19.500 11-7.800 7.800a4.600 4.600 0 0 1-6.500-6.500l8-8a3.100 3.100 0 0 1 4.400 4.400l-7.900 7.900a1.500 1.500 0 0 1-2.200-2.200l7.200-7.200"/>', full: '<path d="M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7"/>', chat: '<path d="M4 6.500A2.500 2.500 0 0 1 6.500 4h11A2.500 2.500 0 0 1 20 6.500v7a2.500 2.500 0 0 1-2.500 2.500H11l-4.500 4v-4A2.500 2.500 0 0 1 4 13.500z"/>', team: '<circle cx="9" cy="8.500" r="3"/><path d="M3.500 19a5.500 5.500 0 0 1 11 0"/><circle cx="17" cy="9.500" r="2.300"/><path d="M16.500 14.200a4.500 4.500 0 0 1 4.500 4.300"/>', mark: '<path d="M7 4h10v16l-5-4-5 4z"/>', meter: '<path d="M4 17a8.500 8.500 0 1 1 16 0"/><path d="m12 15 4-5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>', x: '<path d="M6 6l12 12M18 6 6 18"/>', down: '<path d="m6 9 6 6 6-6"/>', right: '<path d="m9 6 6 6-6 6"/>', check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  up: '<path d="M12 19V5M5.5 11.5 12 5l6.5 6.5"/>', stop: '<rect x="7" y="7" width="10" height="10" rx="2" fill="currentColor" stroke="none"/>',
  brush: '<path d="M14.5 6.5 19 2.8a1.6 1.6 0 0 1 2.2 2.2l-3.7 4.5-6 6-3-3z"/><path d="M8 12.8c-2.5 0-4 1.7-4 4 0 1.500-.8 2.400-1.800 2.900 3.300 1.200 8.800.8 8.800-3.700"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.500 11.500a6.500 6.500 0 0 0 13 0M12 18v3"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2.500"/><path d="M16 8V6.500A2.500 2.500 0 0 0 13.500 4h-7A2.500 2.500 0 0 0 4 6.500v7A2.500 2.500 0 0 0 6.500 16H8"/>',
  retry: '<path d="M4 12a8 8 0 0 1 14-5.300L20 9M20 4v5h-5M20 12a8 8 0 0 1-14 5.300L4 15M4 20v-5h5"/>',
  sound: '<path d="M4 9.500v5h3.500L12 18.500v-13L7.500 9.500z"/><path d="M15.500 9a4 4 0 0 1 0 6M18 6.500a8 8 0 0 1 0 11"/>',
  trash: '<path d="M4 7h16M9 7V4.500h6V7M6 7l1 13h10l1-13"/>', save: '<path d="M12 4v11M7 10.500l5 5 5-5M5 20h14"/>',
  code: '<path d="m8 7-5 5 5 5M16 7l5 5-5 5"/>', sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.500v2M12 19.500v2M2.500 12h2M19.500 12h2M5.300 5.300l1.400 1.400M17.300 17.300l1.400 1.400M5.300 18.700l1.400-1.400M17.300 6.700l1.400-1.400"/>',
  moon: '<path d="M20 14.500A8.500 8.500 0 0 1 9.500 4 8.500 8.500 0 1 0 20 14.500z"/>', auto: '<circle cx="12" cy="12" r="8.500"/><path d="M12 3.500v17a8.500 8.500 0 0 0 0-17z" fill="currentColor"/>', gear: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
};
const icon = (name) => { const t = document.createElement('template'); t.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>`; return t.content.firstChild; };
// В мелком знаке искра крупнее, иначе её не видно
const mark = (big) => { const t = document.createElement('template'); t.innerHTML = `<svg viewBox="${big ? '-7.26 -8.21 48.3 48.3' : '-0.9 -7.5 42 42'}" aria-hidden="true"><path pathLength="1" d="M6 27V8h7a5.5 5.5 0 0 1 0 11H6"/><path pathLength="1" d="m12.5 19 6.5 8"/><path class="spark" d="${big ? 'M25.8 1.8c.7 4.2 1.9 5.4 6.1 6.1-4.2.7-5.4 1.9-6.1 6.1-.7-4.2-1.9-5.4-6.1-6.1 4.2-.7 5.4-1.9 6.1-6.1Z' : 'M28-1.7c1.4 4.6 3.6 6.8 8.2 8.2-4.6 1.4-6.8 3.6-8.2 8.2-1.4-4.6-3.6-6.8-8.2-8.2 4.6-1.4 6.8-3.6 8.2-8.2Z'}"/></svg>`; return t.content.firstChild; };
$('mark').append(mark());
$('markBig').append(mark(true));
for (const b of document.querySelectorAll('[data-icon]')) b.prepend(icon(b.dataset.icon));
const iconBtn = (name, text, onclick) => el('button', { type: 'button', className: 'icon', ariaLabel: text, title: text, onclick }, icon(name));
const btn = (text, onclick, cls = '') => el('button', { type: 'button', className: `btn ${cls}`, textContent: text, onclick });

// ---------- знаки и названия ----------
const SIGNS = {
  auto: ['A', '#7a5cff'], kilo: ['K', '#f4c430'], pollinations: ['P', '#ff7aa8'], llm7: ['7', '#8b7bff'], ovh: ['O', '#2f6bff'], google: ['G', '#4c8bf5'], groq: ['Q', '#f2593a'],
  openrouter: ['R', '#6a74f0'], nvidia: ['N', '#7cbb12'], zai: ['Z', '#24a8c9'], cohere: ['C', '#e88a6d'], cloudflare: ['F', '#f58a2c'], openai: ['O', '#1c9e7c'], anthropic: ['A', '#c96f4e'],
  xai: ['X', '#8c8c94'], deepseek: ['D', '#4f6df0'], mistral: ['M', '#fa6b23'], cerebras: ['C', '#e4572e'], huggingface: ['H', '#ffcf40'], custom: ['+', '#8c8c94'], ollama: [tr('П'), '#5fb58a'], lmstudio: ['L', '#7f6bf2'],
  meta: ['M', '#3d7cf5'], moonshot: ['K', '#5a6cf0'], qwen: ['Q', '#8463e8'], step: ['S', '#22b0a5'], inkling: ['I', '#c25fd0'], minimax: ['M', '#ef5b7b'], ibm: ['I', '#4a78e0'],
  agnes: ['A', '#ff6f91'], requesty: ['R', '#3fb6a8'], sealion: ['S', '#e0573d'], vercel: ['V', '#9a9aa2'], bonsai: ['B', '#69a84f'], xiaomi: ['M', '#ff7a1a'],
  local: [tr('П'), '#5fb58a'], horde: ['H', '#d06ad8'],
};
function ava(id, small) {
  const [letter, color] = SIGNS[id] || ['?', '#8c8c94'];
  if (id === 'local' || id === 'ollama') { const n = el('span', { className: `ava pic${small ? ' s' : ''}`, ariaHidden: 'true' }, icon('screen')); n.style.cssText = `background:${color};color:#10231a`; return n; }
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
  const n = el('span', { className: `ava${small ? ' s' : ''}`, textContent: letter, ariaHidden: 'true' });
  n.style.cssText = `background:${color};color:${r * 0.299 + g * 0.587 + b * 0.114 > 150 ? '#1a1a1a' : '#fff'}`;
  return n;
}
const UPPER = /^(gpt|oss|glm|api|vl|lfm|it|qat|ocr|\d+(\.\d+)?[bkm]|[ae]\d+b|gguf|fp\d+)$/i;
function pretty(id) {
  const special = { 'kilo-auto/free': 'Kilo Auto', 'openrouter/free': tr('Случайная бесплатная'), 'openai-fast': tr('GPT быстрая') }[id];
  if (special) return special;
  return id.split('/').pop().replace(/[:-]free$/, '').split(/[-_: ]+/).map((w) => (UPPER.test(w) ? w.toUpperCase() : w.charAt(0).toUpperCase() + w.slice(1))).join(' ');
}
const MAKERS = [[/^(gemini|gemma)/, 'google'], [/^gpt/, 'openai'], [/^kimi/, 'moonshot'], [/^deepseek/, 'deepseek'], [/^glm/, 'zai'], [/^nemotron/, 'nvidia'], [/^qwen/, 'qwen'], [/^command|aya/, 'cohere'], [/^llama/, 'meta'], [/mistral|ministral/, 'mistral'], [/^step/, 'step'], [/^inkling/, 'inkling'], [/^minimax/, 'minimax'], [/^granite/, 'ibm'], [/^bonsai/, 'bonsai'], [/^mimo/, 'xiaomi'], [/^muse/, 'meta'], [/^agnes/, 'agnes'], [/sea-lion/, 'sealion']];
const makerOf = (key) => MAKERS.find(([re]) => re.test(key))?.[1] || '';
const famOf = (key) => families.find((f) => f.key === key);
const famName = (f) => (f.name || pretty(f.key)).replace(/ (Latest|Preview|\d{4})$/i, '').replace(/^gpt-oss-(\d+)b$/i, 'GPT OSS $1B');
function famAva(key, small) {
  const n = ava(makerOf(key), small);
  if (!makerOf(key)) n.textContent = key[0].toUpperCase();
  return n;
}
const viaName = (via) => { const f = families.find((x) => x.sources.some((y) => y.id === via)); return f ? famName(f) : pretty(split(via)[1]); };
const viaAva = (via, small) => { const f = families.find((x) => x.sources.some((y) => y.id === via)) || (via.startsWith('family/') && famOf(via.slice(7))); return f ? famAva(f.key, small) : ava(split(via)[0], small); };
const provName = (id) => providers.find((p) => p.id === id)?.name || id;
const split = (full) => [full.slice(0, full.indexOf('/')), full.slice(full.indexOf('/') + 1)];

// ---------- хранение ----------
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* места нет */ } };
let providers = [];
let families = [];
let offline = { installed: {}, hardware: {}, models: [], catalog: [], pulls: {} };
let pictures = { engines: [], items: [] };
let view = 'chat';
let model = load('model', 'auto');
let engine = load('engine', 'auto');
let task = load('task', 'best');
let compare = load('compare', []);
// ---------- мелочи ----------
const api = async (url, method = 'GET', body) => {
  const res = await fetch(url, { method, headers: body ? { 'content-type': 'application/json' } : {}, body: body && JSON.stringify(body) })
    .catch(() => { throw new Error(tr('Программа закрыта. Запустите start.bat ещё раз.')); });
  const j = await res.json().catch(() => null);
  if (!res.ok) throw new Error(j?.error?.message || tr`Ошибка ${res.status}`);
  return j;
};
let toastTimer;
function toast(text) {
  $('toast').textContent = text;
  $('toast').classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('toast').classList.remove('show'), 2600);
}
const tryDo = (fn) => fn().catch((e) => toast(e.message));
function openBox(cls, ...kids) {
  const b = $('box');
  b.className = `box ${cls}`;
  b.replaceChildren(...kids);
  b.showModal();
}
const closeBox = () => $('box').close();
$('box').addEventListener('click', (e) => { if (e.target === $('box') || $('box').classList.contains('photo')) closeBox(); });
const confirmBox = (title, text, action, run, cls = 'danger') => openBox('', el('h2', { textContent: title }), el('p', { textContent: text }),
  el('div', { className: 'end' }, btn(tr('Отмена'), closeBox), btn(action, () => { closeBox(); tryDo(async () => run()); }, cls)));
const zoom = (src, alt) => openBox('photo', el('img', { src, alt }));
const copyText = async (text, node) => {
  await navigator.clipboard.writeText(text);
  if (!node) return toast(tr('Скопировано'));
  const old = [...node.childNodes];
  node.replaceChildren(node.classList.contains('icon') ? icon('check') : tr('Скопировано'));
  setTimeout(() => node.replaceChildren(...old), 1400);
};
document.addEventListener('click', (e) => {
  const b = e.target.closest('.code .copy');
  if (b) copyText(b.closest('.code').querySelector('code').textContent, b);
});
const seconds = (ms) => (ms < 90_000 ? tr`${(ms / 1000).toLocaleString(LOCALE, { maximumFractionDigits: 1 })} с` : tr`${Math.round(ms / 60_000)} мин`);
const calm = matchMedia('(prefers-reduced-motion: reduce)');
// Плавно перетекает из одного вида в другой: поле ввода съезжает вниз, экраны сменяются
const morph = (fn) => { if (QUICK || !document.startViewTransition || calm.matches || document.hidden) return fn(); document.startViewTransition(fn); };
const enter = (n) => { n.classList.remove('enter'); void n.offsetWidth; n.classList.add('enter'); clearTimeout(n.enterTimer); n.enterTimer = setTimeout(() => n.classList.remove('enter'), 1100); };
// Только что пришедшие слова мягко проявляются. Помним, когда пришёл каждый кусок
function glow(box, n, i) {
  if (calm.matches) return;
  const now = performance.now();
  if (box.at !== i) { box.at = i; box.known = 0; box.marks = []; }
  const len = n.textContent.length;
  if (len > box.known) { box.marks.push({ from: box.known, to: len, t: now }); box.known = len; }
  box.marks = box.marks.filter((m) => now - m.t < 500);
  if (!box.marks.length) return;
  const walker = document.createTreeWalker(n, NodeFilter.SHOW_TEXT);
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  let pos = 0;
  for (const node of nodes) {
    const start = pos;
    const text = node.data;
    pos += text.length;
    const inside = box.marks.filter((m) => m.to > start && m.from < pos);
    if (!inside.length) continue;
    const parts = [text.slice(0, Math.max(0, inside[0].from - start))];
    for (const m of inside) {
      const s = el('span', { className: 'word', textContent: text.slice(Math.max(0, m.from - start), m.to - start) });
      s.style.animationDelay = `${Math.round(m.t - now)}ms`;
      parts.push(s);
    }
    node.replaceWith(...parts.filter(Boolean));
  }
}
// Обновляет ответ по кусочкам: готовые абзацы не трогаем, новые мягко проявляются
function patchMd(box, text) {
  const t = document.createElement('template');
  t.innerHTML = markdown(text);
  const next = [...t.content.children];
  next.forEach((n, i) => {
    const old = box.children[i];
    const src = n.outerHTML;
    if (old && old.dataset.src === src) return;
    n.dataset.src = src;
    if (i === next.length - 1 && !n.matches('.code, .tablebox')) glow(box, n, i);
    if (old) old.replaceWith(n); else { if (n.matches('.code, .tablebox')) n.classList.add('fresh'); box.append(n); }
  });
  while (box.children.length > next.length) box.lastChild.remove();
}
// В свёрнутом окне кадров нет, а ответ и разговор голосом должны идти дальше: подстраховываемся таймером
const throttled = (fn) => { let q = 0; return () => { if (q) return; const run = () => { if (!q) return; clearTimeout(q); q = 0; fn(); }; q = setTimeout(run, 300); requestAnimationFrame(run); }; };

// ---------- запрос к модели ----------
async function ask(useModel, messages, msg, onChange, signal) {
  const started = performance.now();
  const slow = setTimeout(() => { msg.slow = true; onChange(); }, 12_000);
  try {
    const res = await fetch('/v1/chat/completions', { method: 'POST', signal, headers: { 'content-type': 'application/json', 'x-rafferty': 'compare' }, body: JSON.stringify({ model: useModel, messages, stream: true }) });
    if (!res.ok) throw new Error((await res.json().catch(() => null))?.error?.message || tr`Ошибка ${res.status}`);
    msg.via = decodeURIComponent(res.headers.get('x-routed-via') || '');
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let buf = '';
    let raw = '';
    let reasoning = '';
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      const lines = buf.split('\n');
      buf = lines.pop();
      for (const line of lines) {
        if (!line.startsWith('data:')) continue;
        let j;
        try { j = JSON.parse(line.slice(5)); } catch { continue; }
        if (j.error) { msg.error = j.error.message || tr('Ответ оборвался'); continue; }
        const d = j.choices?.[0]?.delta || {};
        if (typeof d.content === 'string') raw += d.content;
        reasoning += d.reasoning || d.reasoning_content || '';
      }
      // Некоторые модели пишут размышления прямо в ответ
      const t = raw.match(/^\s*<(?:think|thought)>([\s\S]*?)(?:<\/(?:think|thought)>([\s\S]*)|$)/);
      msg.content = t ? (t[2] || '').trimStart() : raw;
      msg.reasoning = reasoning + (t ? t[1] : '');
      onChange();
    }
    if (!msg.content && !msg.error) msg.error = tr('Модель не прислала текст. Попробуйте ещё раз или выберите другую.');
  } catch (e) {
    if (signal.aborted) msg.stopped = true;
    else msg.error = e instanceof TypeError ? tr('Программа закрыта. Запустите start.bat ещё раз.') : e.message;
  }
  clearTimeout(slow);
  msg.ms = Math.round(performance.now() - started);
  msg.live = false;
  onChange();
}
// ---------- переписка ----------
function answerBody(m) {
  const box = el('div');
  if (m.kind === 'image') {
    if (m.item) box.append(el('div', { className: 'art' }, el('img', { src: `/images/${m.item.file}`, alt: m.item.prompt, onclick: () => zoom(`/images/${m.item.file}`, m.item.prompt) })));
    else if (m.live) {
      const bar = el('div', { className: 'bar', hidden: m.progress === null || m.progress === undefined }, el('i'));
      bar.firstChild.style.width = `${(m.progress || 0) * 100}%`;
      box.append(el('div', { className: 'art' }, el('div', { className: `canvas ${m.size}` }, el('i', { className: 'blob' }), el('i', { className: 'blob two' }), el('i', { className: 'blob three' }), el('span', { textContent: m.stage || tr('Начинаем') }), bar)));
    }
  }
  if (m.reasoning) box.append(el('details', { className: 'think' }, el('summary', {}, m.live && !m.content ? el('span', { className: 'shine', textContent: tr('Думает') }) : tr('Ход мысли'), icon('right')), el('div', { textContent: m.reasoning })));
  if (m.content) box.append(el('div', { className: 'md', innerHTML: markdown(m.content) }));
  if (m.live && !m.content && m.kind !== 'image') box.append(el('div', { className: 'dot', role: 'img', ariaLabel: tr('Модель отвечает') }), m.slow && !m.reasoning ? el('div', { className: 'wait', textContent: tr('Модель долго молчит. Можно подождать или остановить и выбрать другую.') }) : '');
  if (m.error) box.append(el('div', { className: 'fail' }, m.error));
  if (m.stopped) box.append(el('div', { className: 'wait', textContent: tr('Остановлено') }));
  return box;
}
const setSend = (b, on) => { b.replaceChildren(icon(on ? 'stop' : 'up')); b.ariaLabel = on ? tr('Остановить') : tr('Отправить'); b.title = b.ariaLabel; };
const HELLO = [[5, tr('Доброе утро')], [12, tr('Добрый день')], [18, tr('Добрый вечер')], [23, tr('Не спится?')]];
function greet(name) {
  const h = new Date().getHours();
  const text = name || `${(HELLO.findLast(([from]) => h >= from) || HELLO[3])[1]}${h >= 5 && h < 23 ? tr('. Чем займёмся?') : tr(' Чем займёмся?')}`;
  $('helloText').replaceChildren(...text.split(' ').flatMap((w, i) => { const s = el('span', { textContent: w }); s.style.animationDelay = `${120 + i * 70}ms`; return [s, ' ']; }));
}
const IDEAS = [
  ['search', tr('Найти'), () => put(tr('Найди в интернете '))],
  ['brush', tr('Нарисовать'), () => { chat.draw(true); $('chatInput').focus(); }],
  ['code', tr('Сайт или игра'), () => put(tr('Сделай и покажи '))],
  ['doc', tr('Документ'), () => put(tr('Сделай документ Word: '))],
  ['screen', tr('На компьютере'), () => put(tr('Сделай на моём компьютере: '))],
];
function put(text) { chat.draw(false); $('chatInput').value = text; grow($('chatInput')); $('chatInput').focus(); }
$('ideas').append(...IDEAS.map(([i, text, onclick]) => el('button', { type: 'button', onclick }, icon(i), text)));

// ---------- модели по задачам ----------
const TASKS = {
  best: { title: tr('Для всего'), icon: 'spark', auto: tr('Сильнейшая из свободных'), text: tr('Вопросы, тексты, учёба, анализ. Чем выше в списке, тем умнее.') },
  code: { title: tr('Код'), icon: 'code', auto: tr('Лучшая для программирования'), text: tr('Программы, сайты, поиск ошибок. Порядок по тестам на написание кода.') },
  fast: { title: tr('Быстрые'), icon: 'bolt', auto: tr('Отвечает почти сразу'), text: tr('Перевести, сократить, подсказать. Скорость измерена на ваших запросах.') },
  photo: { title: tr('Фото'), icon: 'image', auto: tr('Лучше всех понимает снимки'), text: tr('Разбирают фотографии, скриншоты и документы.') },
};
// В меню выбора у моделей без тестов своя вкладка, чтобы не листать до них весь рейтинг
const PICK_TABS = { ...TASKS, fresh: { title: tr('Новые'), icon: 'spark' } };
const STRENGTH = [tr('Без оценки'), tr('Лёгкая'), tr('Простая'), tr('Средняя'), tr('Сильная'), tr('Очень сильная')];
const USES = {
  best: [tr('Нет независимых тестов'), tr('Мелочи: перевести, сократить, подсказать'), tr('Простые вопросы и короткие тексты'), tr('Повседневные вопросы, тексты, учёба'), tr('Почти любые задачи, в том числе сложные'), tr('Сложные вопросы, анализ, большие тексты')],
  code: [tr('Нет независимых тестов'), tr('Простые фрагменты'), tr('Простые фрагменты и пояснения'), tr('Небольшие скрипты и правки'), tr('Сайты, скрипты, поиск ошибок'), tr('Целые программы и трудные ошибки')],
};
const speedText = (ms) => (!ms ? '' : ms < 900 ? tr('мгновенно') : ms < 2200 ? tr('быстро') : ms < 7000 ? tr('думает несколько секунд') : tr('отвечает не сразу'));
const ranked = (t) => families.filter((f) => !f.local && ({ best: f.mind, code: f.code, fast: f.ms && f.ms < 1500 && f.mind, photo: f.sees && f.mind })[t])
  .sort((a, b) => (t === 'code' ? b.code - a.code || b.mind - a.mind : t === 'fast' ? a.ms - a.mind * 40 - (b.ms - b.mind * 40) : b.mind - a.mind));
function bars(n, label) {
  const b = el('span', { className: 'bars', title: `${label}: ${STRENGTH[n].toLowerCase()}`, role: 'img', ariaLabel: tr`${label}: ${n} из 5` }, [1, 2, 3, 4, 5].map((i) => el('i', { className: i <= n ? 'on' : '' })));
  [...b.children].forEach((x, i) => { x.style.animationDelay = `${i * 60}ms`; });
  return b;
}
const autoId = (t) => (t === 'best' ? 'auto' : `auto/${t}`);
const isAutoId = (m) => m === 'auto' || m.startsWith('auto/');
function nameOf(m) {
  if (isAutoId(m)) return m === 'auto' ? tr('Авто') : tr`Авто: ${TASKS[m.slice(5)]?.title.toLowerCase() || ''}`;
  if (m.startsWith('family/')) { const f = famOf(m.slice(7)); return f ? famName(f) : pretty(m); }
  return pretty(split(m)[1]);
}
const signOf = (m, small) => (isAutoId(m) ? ava('auto', small) : m.startsWith('family/') ? famAva(m.slice(7), small) : ava(split(m)[0], small));
function tabs(items, active, onpick) {
  const box = el('div', { className: 'seg', role: 'tablist' });
  const slider = el('i', { className: 'slider' });
  box.append(slider, ...Object.entries(items).map(([id, t]) => el('button', { type: 'button', role: 'tab', ariaSelected: String(id === active), onclick: () => onpick(id) }, t.icon && icon(t.icon), t.title)));
  box.dataset.active = active;
  requestAnimationFrame(() => {
    const b = box.querySelector('[aria-selected=true]');
    if (!b) return;
    const from = box.dataset.from ? JSON.parse(box.dataset.from) : null;
    if (from) { slider.style.cssText = `transition:none;left:${from.l}px;width:${from.w}px;top:${from.t}px`; void slider.offsetWidth; }
    slider.style.cssText = `left:${b.offsetLeft}px;width:${b.offsetWidth}px;top:${b.offsetTop}px;opacity:1`;
  });
  return box;
}
// Новый переключатель помнит, где стоял прежний, поэтому подсветка едет, а не прыгает
function swapTabs(host, items, active, onpick) {
  const old = host.querySelector('.seg');
  const next = tabs(items, active, onpick);
  const s = old?.querySelector('.slider');
  if (s) next.dataset.from = JSON.stringify({ l: s.offsetLeft, w: s.offsetWidth, t: s.offsetTop });
  if (old) old.replaceWith(next); else host.prepend(next);
}
const chooseAndChat = (m) => { chat.open(null); setModel(m); toast(tr`Отвечать будет ${nameOf(m)}`); };
function familyRow(f, i, t) {
  const n = t === 'code' ? f.codeLevel : f.level;
  const extra = [f.busy ? tr('сейчас занята') : speedText(f.ms), t !== 'photo' && f.sees && tr('понимает фото'), f.sources.length > 1 && chat.plural(f.sources.length, 'источник', 'источника', 'источников')].filter(Boolean).join(', ');
  const row = el('button', { type: 'button', className: `rank${f.busy ? ' busy' : ''}`, onclick: () => chooseAndChat(`family/${f.key}`) },
    el('span', { className: 'place', textContent: n ? i + 1 : '' }), famAva(f.key),
    el('span', { className: 'what' }, el('b', { textContent: famName(f) }), el('small', { textContent: (USES[t] || USES.best)[n] }), extra && el('small', { className: 'extra', textContent: extra.charAt(0).toUpperCase() + extra.slice(1) })),
    el('span', { className: 'power' }, n ? bars(n, t === 'code' ? tr('Код') : tr('Сила')) : '', el('small', { textContent: STRENGTH[n] })));
  row.style.setProperty('--i', Math.min(i, 12));
  return el('div', { className: 'rankrow' }, row, star(`family/${f.key}`, famName(f)));
}
// Избранное: звёздочка у любой модели, список виден первым в меню выбора
let fav = load('fav', []);
const isFav = (id) => fav.includes(id);
function star(id, name) {
  const label = (x, on) => { x.classList.toggle('on', on); x.ariaPressed = String(on); x.title = x.ariaLabel = on ? tr`Убрать из избранного: ${name}` : tr`В избранное: ${name}`; };
  const b = el('button', { type: 'button', className: 'icon star', onclick: (e) => {
    e.stopPropagation();
    fav = isFav(id) ? fav.filter((x) => x !== id) : [...fav, id];
    save('fav', fav);
    const on = isFav(id);
    // Все звёздочки этой модели на экране меняются сразу, список под рукой не прыгает
    for (const x of document.querySelectorAll('.star')) if (x.dataset.id === id) label(x, on);
    toast(on ? tr`${name} в избранном` : tr`${name} больше не в избранном`);
    if (modelTab === 'fav' && !$('view-models').hidden && !$('picker').open) renderModels();
  } }, icon('star'));
  b.dataset.id = id; label(b, isFav(id));
  return b;
}
const untested = () => families.filter((f) => !f.local && !f.mind).sort((a, b) => (a.busy ? 1 : 0) - (b.busy ? 1 : 0) || famName(a).localeCompare(famName(b)));
let modelTab = 'best';
let showAll = false;
const MODEL_TABS = { fav: { title: tr('Избранное'), icon: 'star', text: tr('Ваши модели. Они же показываются первыми в меню выбора.') }, ...TASKS, draw: { title: tr('Рисование'), icon: 'brush', text: tr('Создают картинки по описанию.') }, offline: { title: tr('Без интернета'), icon: 'offline', text: tr('Скачиваются один раз и работают на вашем компьютере без лимитов.') } };
function renderModels() {
  if (document.activeElement?.id === 'pullName') return;
  const page = $('models');
  if (!page.firstChild) page.append(el('h1', { textContent: tr('Модели') }), el('p', { id: 'modelText' }), el('div', { id: 'modelTabs' }), el('div', { id: 'modelList' }));
  const t = MODEL_TABS[modelTab];
  $('modelText').textContent = t.text;
  if ($('modelTabs').querySelector('.seg')?.dataset.active !== modelTab) swapTabs($('modelTabs'), MODEL_TABS, modelTab, (id) => { modelTab = id; showAll = false; renderModels(); enter($('modelList')); });
  let body;
  if (modelTab === 'draw') body = [el('div', { className: 'list' }, pictures.engines.map(engineRow))];
  else if (modelTab === 'offline') body = offlineSection();
  else if (modelTab === 'fav') {
    const row = (id) => { const f = id.startsWith('family/') && famOf(id.slice(7)); if (f) return familyRow(f, 0, 'best'); return el('div', { className: 'rankrow' }, el('button', { type: 'button', className: 'rank', onclick: () => chooseAndChat(id) }, signOf(id), el('span', { className: 'what' }, el('b', { textContent: nameOf(id) }), el('small', { textContent: id.startsWith('family/') ? tr('Сейчас недоступна') : provName(split(id)[0]) }))), star(id, nameOf(id))); };
    body = [fav.length ? el('div', { className: 'list fav' }, fav.map(row)) : el('div', { className: 'none' }, tr('Нажмите звёздочку у любой модели, и она появится здесь'), el('br'), btn(tr('К списку моделей'), () => { modelTab = 'best'; renderModels(); }))];
  }
  else {
    const list = ranked(modelTab);
    const rest = modelTab === 'best' ? untested() : [];
    const shown = showAll ? list : list.slice(0, 8);
    body = [
      el('button', { type: 'button', className: 'rank auto', onclick: () => chooseAndChat(autoId(modelTab)) }, ava('auto'), el('span', { className: 'what' }, el('b', { textContent: tr('Авто') }), el('small', { textContent: tr`${t.auto}. Если занята, ответит следующая по списку` })), el('span', { className: 'btn main', textContent: tr('Советуем') })),
      list.length ? el('div', { className: 'list' }, shown.map((f, i) => familyRow(f, i, modelTab))) : el('div', { className: 'none' }, modelTab === 'fast' ? tr('Скорость ещё не измерена. Задайте несколько вопросов, и список появится.') : tr('Подключите хотя бы один сервис, и модели появятся здесь.'), el('br'), btn(tr('К подключениям'), () => show('hub'))),
      !showAll && list.length > 8 ? el('div', { className: 'end-row' }, btn(tr`Показать ещё ${list.length - 8}`, () => { showAll = true; renderModels(); })) : '',
      list.length ? el('p', { className: 'src-note' }, tr('Сила по независимым тестам Artificial Analysis и Design Arena, данные '), el('a', { href: 'https://openrouter.ai/rankings', target: '_blank', rel: 'noopener noreferrer', textContent: 'OpenRouter' }), tr('. Где общего балла нет, он рассчитан по смежным тестам.')) : '',
      rest.length ? [el('h2', { textContent: tr('Новые, без тестов') }), el('p', { textContent: tr('Независимых оценок ещё нет, поэтому «Авто» их почти не берёт. Выбрать можно любую.') }), el('div', { className: 'list' }, rest.map((f) => familyRow(f, 0, 'best')))] : '',
    ];
  }
  $('modelList').replaceChildren(...body.flat(2).filter(Boolean));
}

$('tip').onclick = () => { hubTab = 'services'; show('hub'); };

// ---------- выбор модели ----------
let mode = 'one';
function setModel(m, quiet) { model = m; if (!quiet) { save('model', m); chat.modelChanged(m); } renderPicks(); }
function renderPicks() {
  const e = pictures.engines.find((x) => x.id === engine);
  $('pickOne').replaceChildren(...(chat.drawing ? [ava(e ? e.id : 'auto', true), el('span', { textContent: e ? e.name : tr('Авто') })] : [signOf(model, true), el('span', { textContent: nameOf(model) })]), icon('down'));
  $('pickOne').title = tr('Выбрать модель');
  $('chosen').replaceChildren(...compare.map((m) => el('button', { type: 'button', className: 'tag', title: tr('Убрать'), onclick: () => { compare = compare.filter((x) => x !== m); save('compare', compare); renderPicks(); } }, signOf(m, true), nameOf(m), icon('x'))),
    compare.length < 4 ? el('button', { type: 'button', className: 'tag', onclick: (ev) => openPicker('many', ev.currentTarget) }, icon('plus'), tr('Добавить модель')) : '');
}
function openPicker(m, anchor) {
  mode = m === 'one' && chat.drawing ? 'draw' : m;
  $('pickSearch').value = '';
  $('pickSearch').hidden = $('pickTabs').hidden = mode === 'draw';
  $('pickTabs').replaceChildren();
  renderPicker();
  const d = $('picker');
  const r = anchor.getBoundingClientRect();
  const down = innerHeight - r.bottom > r.top;
  const high = mode === 'draw' ? Math.min(540, innerHeight - 24) : Math.min(620, innerHeight - 24);
  // Меню высокое всегда: если с одной стороны не помещается, заходит на поле ввода
  const top = Math.max(12, Math.min(down ? r.bottom + 8 : r.top - 8 - high, innerHeight - high - 12));
  d.style.cssText = `left:${Math.max(12, Math.min(r.left, innerWidth - 472))}px;max-height:${high}px;transform-origin:${down ? 'top' : 'bottom'} left;top:${top}px;bottom:auto`;
  d.showModal();
}
function renderPicker() {
  const q = $('pickSearch').value.trim().toLowerCase();
  const out = [];
  const option = (sign, title, note, on, onclick, right, disabled = false) => el('button', { type: 'button', className: 'opt', onclick, disabled, ariaPressed: String(on) }, sign, el('span', { className: 'what' }, title, note && el('small', { textContent: note })), right, on && icon('check'));
  if (mode === 'draw') {
    const pick = (id) => { engine = id; save('engine', id); renderPicks(); $('picker').close(); };
    out.push(option(ava('auto'), tr('Авто'), tr('Первый, кто сможет нарисовать'), engine === 'auto', () => pick('auto')));
    for (const e of pictures.engines) out.push(option(ava(e.id), e.name, e.ready ? `${e.where}. ${e.note}` : tr`${e.where}. Не подключено`, engine === e.id, () => pick(e.id), '', !e.ready));
    return $('pickList').replaceChildren(...out);
  }
  if (!q) { if ($('pickTabs').querySelector('.seg')?.dataset.active !== task) swapTabs($('pickTabs'), PICK_TABS, task, (id) => { task = id; save('task', id); renderPicker(); $('pickList').scrollTop = 0; enter($('pickList')); }); }
  $('pickTabs').hidden = Boolean(q);
  const isOn = (id) => (mode === 'many' ? compare.includes(id) : model === id);
  const pick = (id) => {
    if (mode === 'one') setModel(id);
    else { compare = compare.includes(id) ? compare.filter((x) => x !== id) : [...compare, id].slice(0, 4); save('compare', compare); renderPicks(); }
    $('picker').close();
  };
  const starred = (id, name, o) => el('div', { className: 'optrow' }, o, star(id, name));
  const row = (f, t) => { const n = t === 'code' ? f.codeLevel : f.level; const id = `family/${f.key}`; return starred(id, famName(f), option(famAva(f.key), famName(f), f.busy ? tr('Сейчас занята') : n ? (USES[t] || USES.best)[n] : [speedText(f.ms), f.sees && tr('понимает фото')].filter(Boolean).join(', ').replace(/^./, (x) => x.toUpperCase()), isOn(id), () => pick(id), n ? bars(n, tr('Сила')) : '')); };
  const any = (id) => { const f = id.startsWith('family/') && famOf(id.slice(7)); return f ? row(f, 'best') : starred(id, nameOf(id), option(signOf(id), nameOf(id), id.startsWith('family/') ? tr('Сейчас недоступна') : provName(split(id)[0]), isOn(id), () => pick(id))); };
  if (q) out.push(...families.filter((f) => `${famName(f)} ${f.key}`.toLowerCase().includes(q)).slice(0, 30).map((f) => row(f, 'best')));
  else {
    const t = task === 'fresh' ? 'best' : task;
    if (mode === 'one') out.push(option(ava('auto'), tr('Авто'), TASKS[t].auto, isOn(autoId(t)), () => pick(autoId(t))));
    if (fav.length) out.push(el('h3', { textContent: tr('Избранное') }), ...fav.map(any));
    const best = task === 'fresh' ? [] : ranked(task).filter((f) => !isFav(`family/${f.key}`)); const fresh = task !== 'fresh' ? [] : untested().filter((f) => !isFav(`family/${f.key}`));
    if (best.length) out.push(el('h3', { textContent: task === 'fast' ? tr('По скорости') : tr('По силе') }), ...best.map((f) => row(f, task)));
    if (fresh.length) out.push(el('h3', { textContent: tr('Без независимых тестов') }), ...fresh.map((f) => row(f, 'best')));
    const local = families.filter((f) => f.local);
    out.push(el('h3', { textContent: tr('Без интернета') }), ...local.map((f) => row(f, 'best')));
    if (!local.length) out.push(el('button', { type: 'button', className: 'opt', onclick: () => { $('picker').close(); hubTab = 'offline'; show('hub'); } }, ava('local'), el('span', { className: 'what' }, tr('Установить модель без лимитов'), el('small', { textContent: tr('Работает на вашем компьютере') }))));
  }
  for (const p of providers.filter((x) => x.kind === 'own' && x.ready && !x.error)) {
    const list = p.models.filter((m) => !q || `${p.name} ${m}`.toLowerCase().includes(q)).slice(0, q ? 20 : 5);
    if (list.length) out.push(el('h3', { textContent: tr`${p.name}, платно` }), ...list.map((m) => starred(`${p.id}/${m}`, pretty(m), option(ava(p.id), pretty(m), '', isOn(`${p.id}/${m}`), () => pick(`${p.id}/${m}`)))));
  }
  if (q && !out.length) out.push(el('p', { textContent: tr('Ничего не нашлось') }));
  if (!q) out.push(el('button', { type: 'button', className: 'opt all', onclick: () => { $('picker').close(); modelTab = task === 'fresh' ? 'best' : task; show('models'); } }, icon('rank'), el('span', { className: 'what', textContent: tr('Все модели и их сила') })));
  $('pickList').replaceChildren(...out.filter(Boolean));
}
$('pickOne').onclick = (e) => openPicker('one', e.currentTarget);
$('pickSearch').oninput = renderPicker;
$('picker').onclick = (e) => { if (e.target === $('picker')) $('picker').close(); };

// ---------- сравнение ----------
let cmpBusy = null;
let results = [];
function paintCol(r) {
  const open = r.node.querySelector('.think')?.open;
  r.node.replaceChildren(el('header', {}, signOf(r.model), el('span', {}, nameOf(r.model), el('small', {}, r.msg.live ? el('span', { className: 'shine', textContent: tr('Отвечает') }) : [r.msg.via && provName(split(r.msg.via)[0]), seconds(r.msg.ms)].filter(Boolean).join(', ')))), answerBody(r.msg));
  if (open) r.node.querySelector('.think').open = true;
}
$('cmpForm').onsubmit = async (e) => {
  e.preventDefault();
  if (cmpBusy) return cmpBusy.abort();
  const text = $('cmpInput').value.trim();
  if (!text) return $('cmpInput').focus();
  if (compare.length < 2) return toast(tr('Добавьте хотя бы две модели'));
  cmpBusy = new AbortController();
  setSend($('cmpSend'), true);
  morph(() => $('view-compare').classList.remove('home'));
  results = compare.map((m) => ({ model: m, msg: { content: '', live: true }, node: el('article', { className: 'col' }) }));
  results.forEach(paintCol);
  $('columns').replaceChildren(...results.map((r) => r.node));
  await Promise.all(results.map((r) => ask(r.model, [{ role: 'user', content: text }], r.msg, throttled(() => paintCol(r)), cmpBusy.signal)));
  cmpBusy = null;
  setSend($('cmpSend'), false);
  refresh();
};

// ---------- картинки ----------
let gallerySig = '';
function renderGallery() {
  const sig = JSON.stringify([pictures.items, pictures.videos]);
  if (sig === gallerySig) return; // иначе фоновое обновление оборвёт просмотр видео
  gallerySig = sig;
  $('gallery').replaceChildren(el('h1', { textContent: tr('Картинки и видео') }), el('p', { textContent: tr('Всё, что вы создали. Файлы лежат на этом компьютере.') }),
    pictures.videos?.length ? el('div', { className: 'shots films' }, pictures.videos.map((x) => el('figure', { className: 'shot' }, chat.film(x),
      el('div', { className: 'over' }, iconBtn('trash', tr('Удалить'), () => confirmBox(tr('Удалить видео?'), tr('Файл удалится с компьютера навсегда.'), tr('Удалить'), async () => { await api(`/api/videos/${x.id}`, 'DELETE'); await refresh(); })))))) : '',
    pictures.items.length ? el('div', { className: 'shots' }, pictures.items.map((x) => el('figure', { className: 'shot' },
      el('img', { src: `/images/${x.file}`, alt: x.prompt, title: x.prompt, loading: 'lazy', onclick: () => zoom(`/images/${x.file}`, x.prompt) }),
      el('div', { className: 'over' }, el('a', { className: 'icon', href: `/images/${x.file}`, download: x.file, ariaLabel: tr('Скачать') }, icon('save')),
        iconBtn('trash', tr('Удалить'), () => confirmBox(tr('Удалить картинку?'), tr('Файл удалится с компьютера навсегда.'), tr('Удалить'), async () => { await api(`/api/images/${x.id}`, 'DELETE'); await refresh(); }))))))
      : pictures.videos?.length ? '' : el('div', { className: 'none' }, tr('Здесь появятся ваши картинки и видео'), el('br'), btn(tr('Нарисовать первую'), () => { chat.open(null); chat.draw(true); })));
}

// ---------- подключения ----------
const RECOMMENDED = ['google', 'groq', 'openrouter'];
function connectBox(p) {
  const note = el('p', { textContent: tr('Ключ сохранится только на этом компьютере.') });
  const field = (name, placeholder, type = 'text') => el('input', { name, placeholder, type, ariaLabel: placeholder, autocomplete: 'off', spellcheck: false });
  const ok = el('button', { type: 'submit', className: 'btn main', textContent: tr('Подключить') });
  const form = el('form', {}, p.needsBase && field('base', tr('Адрес, например http://127.0.0.1:8080/v1')), p.needsAccount && field('account', 'Account ID'), field('key', p.needsBase ? tr('Ключ, если нужен') : tr('Вставьте ключ'), 'password'), note,
    el('div', { className: 'end' }, (p.keyHint || p.base) && btn(tr('Отключить'), () => tryDo(async () => { await api(`/api/keys/${p.id}`, 'DELETE'); closeBox(); toast(tr`${p.name}: ключ удалён`); await refresh(); }), 'danger'), btn(tr('Отмена'), closeBox), ok));
  if (p.needsBase) form.elements.base.value = p.base || '';
  form.onsubmit = async (e) => {
    e.preventDefault();
    ok.disabled = true;
    note.className = '';
    note.textContent = tr('Проверяем…');
    try {
      const r = await api(`/api/keys/${p.id}`, 'PUT', Object.fromEntries(new FormData(form)));
      closeBox();
      toast(r.closed ? tr`${p.name}: ключ сохранён, но сервис не пускает из вашей страны. Откройте вкладку «Доступ»` : r.checked ? tr`${p.name} подключён` : tr`${p.name}: ключ сохранён, проверится при первом вопросе`);
      await refresh();
    } catch (err) { note.className = 'bad'; note.textContent = err.message; ok.disabled = false; }
  };
  openBox('', el('h2', {}, ava(p.id), p.name), el('p', {}, p.keyUrl ? [tr('Создайте ключ на '), el('a', { href: p.keyUrl, target: '_blank', rel: 'noopener noreferrer', textContent: new URL(p.keyUrl).host }), tr(' и вставьте его сюда.')] : p.limit), form);
  form.querySelector('input').focus();
}
function sourceRow(p) {
  const q = p.quota;
  const left = q.limit ? Math.max(0, q.limit - q.used) : null;
  const wait = p.pause ? Math.max(1, Math.ceil((p.pause.until - Date.now()) / 60_000)) : 0;
  let bar = '';
  if (p.ready && left !== null) { bar = el('div', { className: 'left' }, el('i')); bar.firstChild.style.width = `${(left / q.limit) * 100}%`; }
  const mark = wait ? el('span', { className: 'on-mark wait', title: p.pause.reason, textContent: wait < 60 ? tr`Пауза ${wait} мин` : tr`Пауза ${Math.ceil(wait / 60)} ч` }) : el('span', { className: 'on-mark', textContent: tr('Работает') });
  return el('div', { className: 'item' }, ava(p.id), el('div', { className: 'what' }, el('b', { textContent: p.name }),
    el('small', { textContent: p.ready && left !== null ? tr`Осталось ${left} из ${q.limit} ${q.per === 'month' ? tr('в этом месяце') : tr('на сегодня')}` : p.limit }),
    p.trains && el('small', { textContent: tr('Может учиться на ваших сообщениях') }), p.error && !p.closed && el('small', { className: 'bad', textContent: p.error }), p.closed && el('small', { className: 'slow', textContent: tr('Не пускает из вашей страны или сети. «Авто» обходит его стороной') }), p.viaProxy && !p.closed && el('small', { textContent: tr('Открывается через ваш прокси') }), bar),
  p.closed ? btn(tr('Открыть доступ'), () => { hubTab = 'net'; renderHub(); enter($('hubBody')); }) : p.ready && !p.error && mark, !p.noKey && (p.keyHint || p.base ? iconBtn('gear', tr`Настроить ${p.name}`, () => connectBox(p)) : p.keyless ? '' : btn(tr('Подключить'), () => connectBox(p), RECOMMENDED.includes(p.id) ? 'main' : '')));
}
const engineRow = (e) => el('div', { className: 'item' }, ava(e.id), el('div', { className: 'what' }, el('b', { textContent: e.name }), el('small', { textContent: `${e.where}. ${e.note}` })),
  e.ready ? el('span', { className: 'on-mark', textContent: tr('Работает') }) : e.id === 'cloudflare' ? btn(tr('Подключить'), () => connectBox(providers.find((p) => p.id === 'cloudflare'))) : btn(tr('Установить'), () => { hubTab = 'offline'; show('hub'); }));
const gbText = (gb) => tr`${LANG === 'en' ? gb : String(gb).replace('.', ',')} ГБ`;
const FIT = { fast: ['good', tr('Подойдёт, отвечает быстро')], slow: ['good', tr('Подойдёт, отвечает спокойно')], tight: ['slow', tr('Впритык: закройте остальные программы, иначе компьютер будет тормозить')], no: ['bad', tr('Не хватит памяти')] };
const bar = (percent) => { const b = el('div', { className: 'left load' }, el('i')); b.firstChild.style.width = `${percent}%`; return b; };
const pullIt = (c) => { const go = () => tryDo(async () => { await api('/api/offline', 'POST', { model: c.id }); await refresh(); }); if (['tight', 'no'].includes(c.fit)) confirmBox(tr`Скачать ${c.title}?`, tr`Ей нужно около ${gbText(c.gb + 2)} свободной памяти, а у вас всего ${offline.hardware.ram} ГБ на всё. ${c.fit === 'no' ? tr('Скорее всего, она не запустится.') : tr('Она может работать очень медленно.')} Займёт на диске ${gbText(c.gb)}.`, tr('Скачать'), go, 'main'); else go(); };
const dropIt = (id) => tryDo(async () => { await api('/api/offline', 'DELETE', { model: id }); await refresh(); });
function modelState(c) {
  const job = offline.pulls[c.id];
  if (c.has) return [btn(tr('Спросить'), () => chooseAndChat(`ollama/${c.id}`), 'main'), iconBtn('trash', tr`Удалить ${c.title}`, () => confirmBox(tr`Удалить ${c.title}?`, tr('Чтобы вернуть модель, придётся скачать её заново.'), tr('Удалить'), () => dropIt(c.id)))];
  if (job && !job.error) return iconBtn('x', tr('Остановить загрузку'), () => dropIt(c.id));
  return btn(tr('Установить'), () => pullIt(c), c.lead ? 'main' : '');
}
function modelRow(c) {
  const job = offline.pulls[c.id];
  const fit = FIT[c.fit];
  return el('div', { className: `item${c.lead ? ' lead' : ''}` }, famAva(c.id.split(':')[0]), el('div', { className: 'what' }, el('b', {}, c.title, c.lead && el('span', { className: 'badge', textContent: c.lead })), el('small', { textContent: [c.note, c.gb && gbText(c.gb)].filter(Boolean).join(', ') }), !job && fit && el('small', { className: fit[0], textContent: fit[1] }),
    job && !job.error && bar(job.percent), job && !job.error && el('small', { textContent: `${job.stage}, ${job.percent}%` }), job?.error && el('small', { className: 'bad', textContent: job.error })), modelState(c));
}
function offlineSection() {
  const { hardware, models, catalog, packs = [], best, place, pulls } = offline;
  const out = [];
  const lead = catalog.find((c) => c.id === best);
  const gpt = catalog.find((c) => c.id === 'gpt-oss:20b');
  out.push(el('p', { className: 'src-note first', textContent: `${tr('Работают без интернета и лимитов, переписка не покидает компьютер. Нажмите «Установить», остальное программа сделает сама.')}${hardware.ram ? tr` У вас ${hardware.ram} ГБ памяти${hardware.gpu ? tr` и ${hardware.gpu}, ${hardware.vram} ГБ` : ''}.` : ''}` }));
  if (lead) out.push(el('div', { className: 'list' }, modelRow({ ...lead, lead: tr('Советуем вам') }), gpt && modelRow({ ...gpt, lead: tr('От создателей ChatGPT') })));
  if (gpt && !gpt.has && ['tight', 'no'].includes(gpt.fit) && families.some((f) => f.key === 'gpt-oss-120b')) out.push(el('p', { className: 'src-note' }, tr('Старшая сестра этой модели, GPT OSS 120B, у вас уже есть онлайн и отвечает почти мгновенно. '), el('button', { type: 'button', className: 'link', textContent: tr('Спросить её'), onclick: () => chooseAndChat('family/gpt-oss-120b') })));
  const known = catalog.map((c) => c.id);
  const extra = [...models.filter((m) => !known.includes(m.id)).map((m) => ({ ...m, title: pretty(m.id), note: '', has: true })), ...Object.keys(pulls).filter((k) => !known.includes(k) && !models.some((m) => m.id === k)).map((id) => ({ id, title: pretty(id), note: '' }))];
  out.push(el('h2', { textContent: tr('Другие модели') }), el('p', { textContent: tr('От лёгких к тяжёлым: чем ниже, тем умнее и требовательнее.') }), el('div', { className: 'list' }, [...extra, ...catalog.filter((c) => c !== lead && c !== gpt)].map(modelRow)));
  const input = el('input', { placeholder: tr('Другая модель с ollama.com, например gemma4:31b'), ariaLabel: tr('Имя модели'), id: 'pullName' });
  out.push(el('form', { className: 'more', onsubmit: (e) => { e.preventDefault(); if (input.value.trim()) tryDo(async () => { await api('/api/offline', 'POST', { model: input.value.trim() }); input.value = ''; input.blur(); await refresh(); }); } }, input, el('button', { type: 'submit', className: 'btn', textContent: tr('Установить') })));
  const act = (id, action) => tryDo(async () => { await api('/api/packs', 'POST', { id, action }); await refresh(); });
  out.push(el('h2', { textContent: tr('Рисование и диктовка') }), el('p', { textContent: tr('Тоже без интернета. Рисует FLUX.2, он же меняет ваши фото по описанию.') }), el('div', { className: 'list' }, packs.filter((p) => p.id !== 'text' || p.ready).map((p) => el('div', { className: 'item' }, ava('local'), el('div', { className: 'what' }, el('b', { textContent: p.id === 'text' ? tr('Движок для чата') : p.title }), el('small', { textContent: p.id === 'text' ? tr('Нужен всем моделям выше') : `${p.note}, ${gbText(p.gb)}` }),
    !p.ready && (p.working || p.percent > 0) && bar(p.percent), p.working && el('small', { textContent: `${p.stage}, ${p.percent}%` }), p.error && el('small', { className: 'bad', textContent: p.error })),
  p.ready ? [el('span', { className: 'on-mark', textContent: tr('Установлено') }), iconBtn('trash', tr`Удалить: ${p.title}`, () => confirmBox(tr`Удалить «${p.title}»?`, tr('Место на диске освободится. Чтобы вернуть, придётся скачать заново.'), tr('Удалить'), () => act(p.id, 'remove')))]
    : p.working ? btn(tr('Пауза'), () => act(p.id, 'pause'))
      : [p.percent > 0 && iconBtn('trash', tr('Удалить скачанное'), () => act(p.id, 'remove')), btn(p.percent > 0 ? tr`Продолжить с ${p.percent}%` : tr('Установить'), () => act(p.id, 'start'))]))));
  out.push(el('h2', { textContent: tr('Где хранить') }), el('p', { textContent: tr('Модели занимают много места. Можно выбрать другой диск или папку, где они уже скачаны.') }), el('div', { className: 'list' }, el('div', { className: 'item' }, ava('local'), el('div', { className: 'what' }, el('small', { textContent: place })), btn(tr('Изменить'), () => tryDo(async () => { const dir = await chat.pickFolder(); if (!dir) return; await api('/api/offline/place', 'POST', { dir }); toast(tr('Папка выбрана')); await refresh(); })))));
  return out;
}
let hubTab = 'services';
const HUB_TABS = { services: { title: tr('Сервисы'), icon: 'plug' }, offline: { title: tr('Без интернета'), icon: 'offline' }, net: { title: tr('Доступ'), icon: 'globe' }, phone: { title: tr('Телефон'), icon: 'phone' }, memory: { title: tr('Память'), icon: 'mark' }, about: { title: tr('Программа'), icon: 'gear' } };
function renderHub() {
  if (['pullName', 'memoryName'].includes(document.activeElement?.id) && $('hub').firstChild) return;
  const page = $('hub');
  if (!page.firstChild) page.append(el('h1', { textContent: tr('Настройки') }), el('div', { id: 'hubTabs' }), el('div', { id: 'hubBody' }));
  if ($('hubTabs').querySelector('.seg')?.dataset.active !== hubTab) swapTabs($('hubTabs'), HUB_TABS, hubTab, (id) => { hubTab = id; renderHub(); enter($('hubBody')); });
  const rank = (p) => (p.ready ? 0 : RECOMMENDED.includes(p.id) ? 1 : 2);
  const group = (kinds) => el('div', { className: 'list' }, providers.filter((p) => kinds.includes(p.kind) && (p.kind !== 'local' || (p.id === 'lmstudio' && p.ready))).sort((a, b) => rank(a) - rank(b)).map(sourceRow));
  const body = {
    services: () => [el('p', { className: 'src-note first', textContent: tr('Отсюда приходят онлайн-модели. Чем больше бесплатных подключено, тем реже кончаются лимиты. Начните с Gemini, Groq, OpenRouter и Agnes AI.') }), group(['free', 'local']),
      el('h2', { textContent: tr('Платные') }), el('p', { textContent: tr('«Авто» их не использует. Деньги тратятся, только если вы сами выберете такую модель.') }), group(['own']),
      el('h2', { textContent: tr('Перенос ключей') }), el('p', { textContent: tr('Если ключи уже добавлены в другой копии Rafferty AI, выберите её файл data/keys.json.') }), btn(tr('Выбрать файл с ключами'), importKeys)],
    offline: offlineSection,
    memory: () => [el('p', { className: 'src-note first', textContent: tr('Это Rafferty AI помнит во всех новых чатах. Скажите в чате «запомни…» или добавьте здесь.') }), el('div', { id: 'memory' })],
    phone: () => [el('div', { id: 'phoneBox' })],
    net: () => [el('div', { id: 'netBox' })],
    about: () => [el('div', { className: 'list' }, el('div', { className: 'item' }, el('span', { className: 'badge-icon' }, icon('globe')), el('div', { className: 'what' }, el('b', { textContent: tr('Язык') }), el('small', { textContent: LANG === 'en' ? 'Язык программы' : 'Language' })), tabs({ ru: { title: 'Русский' }, en: { title: 'English' } }, LANG, setLang))), window.desktop && el('div', { className: 'list', id: 'about' }), window.desktop && el('h2', { textContent: tr('Работа в фоне') }), window.desktop && el('div', { className: 'list', id: 'appBox' }), el('h2', { textContent: tr('Для других программ') }), el('p', {}, tr('Подходят все, кто умеет работать с OpenAI API. Адрес '), el('b', { textContent: `${location.origin}/v1` }), tr(', модель '), el('b', { textContent: 'auto' }), tr(', ключ любой.'))],
  }[hubTab]();
  if ((hubTab === 'phone' && $('phoneBox')) || (hubTab === 'net' && $('netBox'))) return;
  $('hubBody').replaceChildren(...body.flat().filter(Boolean));
  if (hubTab === 'phone') tryDo(() => plans.phone($('phoneBox')));
  if (hubTab === 'net') tryDo(() => plans.access($('netBox'), refresh));
  if ($('appBox')) tryDo(() => plans.app($('appBox')));
  if (hubTab === 'about') renderAbout();
  if (hubTab === 'memory') renderMemory();
}
const setLang = (l) => l !== LANG && tryDo(async () => { await api('/api/lang', 'POST', { lang: l }); save('reopen', 'about'); location.reload(); });
async function renderMemory() {
  const box = $('memory');
  if (!box) return;
  const list = await api('/api/memory').catch(() => []);
  const input = el('input', { placeholder: tr('Например: отвечай коротко'), ariaLabel: tr('Что запомнить'), maxLength: 300, id: 'memoryName' });
  box.replaceChildren(list.length ? el('div', { className: 'list' }, list.map((m) => el('div', { className: 'item' }, el('div', { className: 'what' }, m.text, m.projectName && el('small', { textContent: tr`Только в проекте «${m.projectName}»` })), iconBtn('trash', tr('Забыть'), () => tryDo(async () => { await api('/api/memory', 'DELETE', { id: m.id }); renderMemory(); }))))) : '',
    el('form', { className: 'more', onsubmit: (e) => { e.preventDefault(); if (input.value.trim()) tryDo(async () => { await api('/api/memory', 'POST', { text: input.value }); renderMemory(); }); } }, input, el('button', { type: 'submit', className: 'btn', textContent: tr('Запомнить') })));
}

// ---------- лимиты ----------
const KINDS = { chat: tr('ответы'), step: tr('шаги работы'), helper: tr('помощники'), team: tr('работа вместе'), compare: tr('сравнение'), api: tr('другие программы') };
async function renderLimits() {
  const u = await api('/api/usage').catch(() => null);
  const page = $('limits');
  if (!u || view !== 'limits') return;
  const { kilo, plural } = chat;
  const asks = (n) => plural(n, 'запрос', 'запроса', 'запросов');
  const sum = (l, f) => l.reduce((a, x) => a + f(x), 0);
  const all = sum(u.models, (m) => m.in + m.out);
  const by = new Map();
  for (const m of u.models) { const [p] = split(m.id); by.set(p, [...(by.get(p) || []), m]); }
  const total = (id) => sum(by.get(id) || [], (m) => m.in + m.out);
  const rows = providers.filter((p) => by.has(p.id) || (p.ready && p.kind === 'free' && !p.error)).sort((a, b) => total(b.id) - total(a.id) || Boolean(b.quota.limit) - Boolean(a.quota.limit));
  const opened = new Set([...page.querySelectorAll('details[open]')].map((d) => d.dataset.id));
  const bar = (part, cls = '') => { const b = el('div', { className: `left ${cls}` }, el('i')); b.firstChild.style.width = `${Math.max(part ? 1.5 : 0, Math.min(100, part * 100))}%`; return b; };
  const top = Math.max(1, ...rows.map((p) => total(p.id)));
  const service = (p) => {
    const q = p.quota; const mine = by.get(p.id) || [];
    const left = q.limit ? Math.max(0, q.limit - q.used) : null;
    const wait = p.pause ? Math.max(1, Math.ceil((p.pause.until - Date.now()) / 60_000)) : 0;
    const head = [ava(p.id), el('div', { className: 'what' }, el('b', { textContent: p.name }),
      el('small', { textContent: left !== null ? tr`Осталось ${left} из ${q.limit} ${q.per === 'month' ? tr('в этом месяце') : tr('на сегодня')}` : p.kind === 'local' ? tr('Без лимитов') : p.limit }), left !== null && bar(left / q.limit, left / q.limit < 0.15 ? 'low' : ''), wait > 0 && el('small', { className: 'slow', textContent: tr`Отдыхает ещё ${plural(wait, 'минуту', 'минуты', 'минут')}` })),
    el('div', { className: 'spent' }, el('b', { textContent: mine.length ? kilo(total(p.id)) : '0' }), el('small', { textContent: mine.length ? tr`токенов, ${asks(sum(mine, (m) => m.n))}` : tr('сегодня не тратили') }), bar(total(p.id) / top, 'ink'))];
    if (!mine.length) return el('div', { className: 'item' }, head);
    return el('details', { className: 'fold', open: opened.has(p.id), 'data-id': p.id }, el('summary', { className: 'item' }, head, icon('right')), el('div', { className: 'models' }, mine.map((m) => el('div', { className: 'mrow' }, el('span', { textContent: viaName(m.id) }), el('small', { textContent: Object.entries(m.kinds).map(([k, n]) => `${KINDS[k] || k} ${n}`).join(', ') }), el('b', { textContent: kilo(m.in + m.out) })))));
  };
  const peak = Math.max(1, ...u.days.map((d) => d.tokens));
  const date = (d) => new Date(`${d}T12:00`).toLocaleDateString(LOCALE, { day: 'numeric', month: 'short' });
  const tip = el('div', { className: 'charttip', role: 'status' });
  const days = el('div', { className: 'days' }, u.days.map((d) => { const c = el('button', { type: 'button', className: 'day', ariaLabel: tr`${date(d.day)}: ${kilo(d.tokens)} токенов, ${asks(d.n)}` }, el('i')); c.firstChild.style.height = `${(d.tokens / peak) * 100}%`; const on = () => { tip.replaceChildren(el('b', { textContent: tr`${kilo(d.tokens)} токенов` }), `${date(d.day)}, ${asks(d.n)}`); tip.style.left = `${Math.min(c.offsetLeft, days.offsetWidth - 170)}px`; tip.classList.add('show'); }; c.onmouseenter = c.onfocus = on; c.onmouseleave = c.onblur = () => tip.classList.remove('show'); return c; }), tip);
  page.replaceChildren(el('h1', { textContent: tr('Лимиты') }), el('p', { textContent: all ? tr`Сегодня ушло ${kilo(all)} токенов за ${asks(sum(u.models, (m) => m.n))}. Токен это примерно три-четыре буквы: считаются и ваш текст, и ответ, и всё, что модель читала по пути.` : tr('Сегодня вы ещё ничего не потратили.') }),
    el('div', { className: 'list' }, rows.map(service)),
    u.chats.length ? el('h2', { textContent: tr('Какие чаты тратят больше') }) : '', u.chats.length ? el('p', { textContent: tr('За сегодня. Работа с файлами и компьютером тратит больше: на каждом шаге модель перечитывает переписку.') }) : '',
    u.chats.length ? el('div', { className: 'list' }, u.chats.map((c) => el('button', { type: 'button', className: 'rank', onclick: () => chat.open(c.id) }, el('span', { className: 'what' }, el('b', { textContent: c.title }), el('small', { textContent: asks(c.n) }), bar(c.t / u.chats[0].t, 'ink')), el('span', { className: 'spent' }, el('b', { textContent: kilo(c.t) }), el('small', { textContent: tr('токенов') }))))) : '',
    el('h2', { textContent: tr('Последние две недели') }), days, el('div', { className: 'axis' }, el('span', { textContent: date(u.days[0].day) }), el('span', { textContent: tr('сегодня') })));
}
function importKeys() {
  const input = el('input', { type: 'file', accept: '.json,application/json' });
  input.onchange = () => tryDo(async () => {
    let data;
    try { data = JSON.parse(await input.files[0].text()); } catch { throw new Error(tr('Это не файл с ключами')); }
    const list = Object.entries(data).filter(([id, k]) => providers.some((p) => p.id === id && !p.noKey) && (k?.key || k?.base));
    if (!list.length) throw new Error(tr('В этом файле нет ключей, которые можно перенести'));
    toast(tr('Проверяем ключи…'));
    const done = await Promise.allSettled(list.map(([id, k]) => api(`/api/keys/${id}`, 'PUT', { key: k.key, account: k.account, base: k.base })));
    const ok = done.filter((d) => d.status === 'fulfilled').length;
    toast(ok === list.length ? tr`Перенесено ключей: ${ok}` : tr`Перенесено ${ok} из ${list.length}. Остальные не подошли`);
    await refresh();
  });
  input.click();
}

// ---------- общее ----------
// Обновления есть только в приложении
let update = null;
const UPDATE = { idle: tr('Проверяем при запуске'), checking: tr('Проверяем…'), latest: tr('У вас последняя версия'), loading: tr('Скачиваем новую версию'), ready: tr('Новая версия готова'), error: '' };
function showUpdate(s) {
  const fresh = s?.status === 'ready' && update?.status !== 'ready';
  update = s;
  const b = $('update');
  b.hidden = !s || !['loading', 'ready'].includes(s.status);
  if (!b.hidden) {
    b.disabled = s.status !== 'ready';
    b.replaceChildren(icon(s.status === 'ready' ? 'retry' : 'offline'), el('span', {}, s.status === 'ready' ? tr('Обновить и перезапустить') : tr`Скачиваем ${s.next}, ${s.percent}%`, s.status === 'ready' && el('small', { textContent: tr`Версия ${s.next}` })));
    if (fresh) enter(b);
  }
  renderAbout();
}
// Описание выпуска приходит на двух языках: сначала русский, после «English:» английский
const whatsNew = () => (update.notes || '').split(/\s*\bEnglish:\s*/)[LANG === 'en' ? 1 : 0]?.trim() || '';
const installUpdate = () => confirmBox(tr`Обновить до ${update.next}?`, `${whatsNew() && tr`Что нового: ${whatsNew()} `}${tr('Программа закроется и через несколько секунд откроется снова. Чаты и ключи сохранятся.')}`, tr('Обновить'), () => window.desktop.updateInstall(), 'main');
$('update').onclick = installUpdate;
function renderAbout() {
  const box = $('about');
  if (!box || !update) return;
  box.replaceChildren(el('div', { className: 'item' }, el('span', { className: 'mark' }, mark()), el('div', { className: 'what' }, el('b', { textContent: `Rafferty AI ${update.version}` }), el('small', { className: update.error ? 'bad' : '', textContent: update.error || (update.status === 'loading' ? `${UPDATE.loading}, ${update.percent}%` : UPDATE[update.status]) })),
    update.status === 'ready' ? btn(tr('Обновить'), installUpdate, 'main') : el('button', { type: 'button', className: 'btn', textContent: tr('Проверить обновления'), disabled: ['checking', 'loading'].includes(update.status), onclick: () => window.desktop.updateCheck() })));
}
if (window.desktop) { window.desktop.onUpdate(showUpdate); window.desktop.updateState().then(showUpdate); }

async function refresh() {
  try { [providers, offline, pictures, families] = await Promise.all([api('/api/state'), api('/api/offline'), api('/api/images'), api('/api/families')]); } catch { return; }
  $('mic').hidden = $('talk').hidden = PHONE || !(offline.installed.voice || providers.some((p) => p.id === 'groq' && p.ready && !p.error));
  renderPicks();
  if (view === 'hub') renderHub();
  renderModels();
  renderGallery();
  $('tip').hidden = providers.some((p) => p.kind === 'free' && p.keyHint);
  if (view === 'limits') renderLimits();
}
const wideScreen = () => matchMedia('(min-width: 761px)').matches;
const panel = (open) => { document.body.classList.toggle('closed', !open); if (wideScreen()) save('panel', open); };
const chat = createChat({
  $, el, icon, iconBtn, btn, api, toast, tryDo, openBox, closeBox, confirmBox, zoom, copyText, load, save, morph, enter, patchMd, markdown, throttled, seconds, setSend, ava, viaAva, viaName, provName, split, greet,
  grow: (t) => grow(t), wide: () => wideScreen(), show: (n) => show(n), view: () => view,
  picks: { model: () => model, setModel, engine: () => engine, render: () => renderPicks() },
  canVideo: () => pictures.canVideo, connectVideo: () => { const p = providers.find((x) => x.id === 'agnes'); if (p) connectBox(p); }, plansChanged: () => tryDo(plans.load), quick: QUICK,
});
const voice = createVoice({ el, icon, iconBtn, btn, toast, toWav: chat.toWav, chat });
const plans = createPlans({ $, el, ava, icon, iconBtn, btn, api, toast, tryDo, openBox, closeBox, confirmBox, menu: chat.menu, chat, enter });
$('talk').onclick = () => { if (view !== 'chat') show('chat'); voice.open(); };
function show(name) {
  const changed = view !== name;
  view = name;
  if (changed && name !== 'chat') enter($(`view-${name}`));
  if (name === 'models' && changed) { showAll = false; $('modelTabs')?.replaceChildren(); renderModels(); }
  if (name === 'hub') { $('hubTabs')?.replaceChildren(); renderHub(); }
  if (name === 'limits') renderLimits();
  if (name === 'plans') plans.show();
  if (name !== 'chat') chat.closePage();
  for (const v of ['chat', 'compare', 'images', 'plans', 'models', 'limits', 'hub']) $(`view-${v}`).hidden = v !== name;
  for (const b of document.querySelectorAll('[data-view]')) b.classList.toggle('on', b.dataset.view === name);
  if (name === 'chat') chat.renderHead(); else { $('title').replaceChildren(); $('chatMenu').hidden = true; }
  chat.renderSide();
  if (!wideScreen()) panel(false);
}
for (const b of document.querySelectorAll('[data-view]')) b.onclick = () => show(b.dataset.view);
$('newChat').onclick = $('newChat2').onclick = () => { chat.closePage(); chat.open(null); };
$('search').onclick = () => chat.search();
$('collapse').onclick = $('shade').onclick = () => panel(false);
$('expand').onclick = () => panel(true);

const THEMES = { auto: ['auto', tr('Тема как в системе')], light: ['sun', tr('Светлая тема')], dark: ['moon', tr('Тёмная тема')] };
function setTheme(t) {
  save('theme', t);
  document.documentElement.dataset.theme = t;
  if (!QUICK) window.desktop?.theme(t);
  $('theme').replaceChildren(icon(THEMES[t][0]), THEMES[t][1]);
}
$('theme').onclick = () => { const k = Object.keys(THEMES); setTheme(k[(k.indexOf(load('theme', 'auto')) + 1) % k.length]); };

const grow = (t) => { t.style.height = 'auto'; t.style.height = `${t.scrollHeight}px`; };
for (const [input, form, isBusy] of [['cmpInput', 'cmpForm', () => cmpBusy]]) {
  $(input).oninput = () => grow($(input));
  $(input).onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); if (!isBusy()) $(form).requestSubmit(); } };
}

if (window.desktop) document.body.classList.add('app');
window.desktop?.onOpenChat((id) => (id === 'plans' ? show('plans') : chat.open(id)));
// Быстрое окно: высота следует за содержимым, скопированный текст предлагаем, но сами не отправляем
if (QUICK) {
  let used = 0; let last = '';
  const fit = () => window.desktop?.quickSize(chat.id ? 620 : document.querySelector('.dock').offsetHeight + 32);
  new ResizeObserver(fit).observe(document.querySelector('.dock'));
  new MutationObserver(fit).observe($('view-chat'), { attributes: true, attributeFilter: ['class'] });
  window.desktop?.onQuick((text) => {
    if (Date.now() - used > 300_000 && chat.id) chat.open(null);
    used = Date.now();
    const t = text.trim();
    $('clipLine').hidden = !t || t === last;
    $('clipLine').replaceChildren(icon('copy'), el('span', { textContent: tr`Спросить о скопированном: ${t.replace(/\s+/g, ' ').slice(0, 120)}` }));
    $('clipLine').onclick = () => { last = t; $('clipLine').hidden = true; chat.quote(t); };
    enter(document.querySelector('main')); $('chatInput').focus(); fit();
  });
  $('quickNew').onclick = () => { chat.open(null); $('chatInput').focus(); };
  $('quickOpen').onclick = () => window.desktop?.quickOpen(chat.id || '');
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && !document.querySelector('dialog[open]')) window.desktop?.quickHide(); });
}
setTheme(load('theme', 'auto'));
if (QUICK) document.body.classList.add('closed'); else panel(wideScreen() && load('panel', true));
setSend($('cmpSend'), false);
greet();
renderPicks();
enter($('view-chat'));
enter($('side'));
chat.start();
refresh();
// После смены языка страница открывается заново: возвращаем человека туда же
if (!QUICK && load('reopen', '')) { save('reopen', ''); hubTab = 'about'; show('hub'); }
setInterval(() => { if (!document.hidden) refresh(); }, 60_000);
setInterval(() => { if (!document.hidden && (Object.values(offline.pulls).some((p) => !p.error) || offline.packs?.some((p) => p.working))) refresh(); }, 2000);
