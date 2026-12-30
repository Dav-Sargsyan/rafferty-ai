import { markdown } from './md.js';
import { createAgentView } from './agents.js';

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) k in n ? (n[k] = v) : n.setAttribute(k, v);
  n.append(...kids.flat().filter((k) => k !== null && k !== undefined && k !== false && k !== ''));
  return n;
};
const ICONS = {
  panel: '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M9 4v16"/>',
  edit: '<path d="M12 4H7a3 3 0 0 0-3 3v10a3 3 0 0 0 3 3h10a3 3 0 0 0 3-3v-5"/><path d="M18.4 3.6a1.9 1.9 0 0 1 2.7 2.7L13 14.4 9.5 15l.6-3.5z"/>',
  image: '<rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="8.5" cy="9.5" r="1.5"/><path d="m4 17 4.5-4 3.5 3 3.5-4 5 5"/>',
  columns: '<rect x="3" y="4" width="7.5" height="16" rx="2"/><rect x="13.5" y="4" width="7.5" height="16" rx="2"/>',
  grid: '<rect x="4" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5"/>',
  spark: '<path d="M12 3.500l1.900 5.100a2.500 2.500 0 0 0 1.500 1.500L20.500 12l-5.100 1.900a2.500 2.500 0 0 0-1.500 1.500L12 20.500l-1.900-5.100a2.500 2.500 0 0 0-1.500-1.500L3.500 12l5.100-1.900a2.500 2.500 0 0 0 1.500-1.500z"/>',
  rank: '<path d="M5 20v-6M12 20V4M19 20v-11"/>', plug: '<path d="M9 3v5M15 3v5M6 8h12v3a6 6 0 0 1-12 0zM12 17v4"/>',
  folder: '<path d="M3 7.500A2.500 2.500 0 0 1 5.500 5H9l2.500 2.500h7A2.500 2.500 0 0 1 21 10v6.500a2.500 2.500 0 0 1-2.500 2.500h-13A2.500 2.500 0 0 1 3 16.500z"/>', screen: '<rect x="3" y="4" width="18" height="12.500" rx="2.500"/><path d="M9 20.500h6M12 16.500v4"/>',
  file: '<path d="M7 3h6.500L19 8.500V19a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z"/><path d="M13 3.500V9h5.500"/>', search: '<circle cx="11" cy="11" r="6.500"/><path d="m16 16 4.500 4.500"/>', terminal: '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="m7.500 9 3 3-3 3M13 15h4"/>', hand: '<path d="M6 3.500 19 11l-5.500 1.500L11 18z"/>', keys: '<rect x="2.500" y="6" width="19" height="12" rx="2.500"/><path d="M6.500 10h.01M10 10h.01M14 10h.01M17.500 10h.01M8 14h8"/>', eye: '<path d="M2.500 12S6 5.500 12 5.500 21.500 12 21.500 12 18 18.500 12 18.500 2.500 12 2.500 12z"/><circle cx="12" cy="12" r="2.800"/>', undo: '<path d="M8 5 4 9l4 4M4 9h10a5.500 5.500 0 0 1 0 11h-3"/>', pause: '<path d="M9 6v12M15 6v12"/>', bolt: '<path d="M13 3 5 13.500h6L10.500 21 19 10.500h-6.500z"/>', globe: '<circle cx="12" cy="12" r="8.500"/><path d="M3.500 12h17M12 3.500c5 5.500 5 11.500 0 17M12 3.500c-5 5.500-5 11.500 0 17"/>', offline: '<path d="M12 4v10M8 10.500l4 4 4-4"/><path d="M4 16v1.500A2.500 2.500 0 0 0 6.500 20h11a2.500 2.500 0 0 0 2.500-2.500V16"/>',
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
const mark = () => { const t = document.createElement('template'); t.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path pathLength="1" d="M6.500 20.500V4h6.200a4.900 4.900 0 0 1 0 9.800H6.500"/><path pathLength="1" d="m12.800 13.800 5.200 6.700"/><circle cx="20" cy="5" r="1.900"/></svg>'; return t.content.firstChild; };
$('mark').append(mark());
$('markBig').append(mark());
for (const b of document.querySelectorAll('[data-icon]')) b.prepend(icon(b.dataset.icon));
const iconBtn = (name, text, onclick) => el('button', { type: 'button', className: 'icon', ariaLabel: text, title: text, onclick }, icon(name));
const btn = (text, onclick, cls = '') => el('button', { type: 'button', className: `btn ${cls}`, textContent: text, onclick });

// ---------- знаки и названия ----------
const SIGNS = {
  auto: ['A', '#7a5cff'], kilo: ['K', '#f4c430'], pollinations: ['P', '#ff7aa8'], llm7: ['7', '#8b7bff'], ovh: ['O', '#2f6bff'], google: ['G', '#4c8bf5'], groq: ['Q', '#f2593a'],
  openrouter: ['R', '#6a74f0'], nvidia: ['N', '#7cbb12'], zai: ['Z', '#24a8c9'], cohere: ['C', '#e88a6d'], cloudflare: ['F', '#f58a2c'], openai: ['O', '#1c9e7c'], anthropic: ['A', '#c96f4e'],
  xai: ['X', '#8c8c94'], deepseek: ['D', '#4f6df0'], mistral: ['M', '#fa6b23'], cerebras: ['C', '#e4572e'], huggingface: ['H', '#ffcf40'], custom: ['+', '#8c8c94'], ollama: ['П', '#5fb58a'], lmstudio: ['L', '#7f6bf2'],
  meta: ['M', '#3d7cf5'], moonshot: ['K', '#5a6cf0'], qwen: ['Q', '#8463e8'], step: ['S', '#22b0a5'], inkling: ['I', '#c25fd0'], minimax: ['M', '#ef5b7b'], ibm: ['I', '#4a78e0'],
  local: ['П', '#5fb58a'], horde: ['H', '#d06ad8'],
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
  const special = { 'kilo-auto/free': 'Kilo Auto', 'openrouter/free': 'Случайная бесплатная', 'openai-fast': 'GPT быстрая' }[id];
  if (special) return special;
  return id.split('/').pop().replace(/[:-]free$/, '').split(/[-_: ]+/).map((w) => (UPPER.test(w) ? w.toUpperCase() : w.charAt(0).toUpperCase() + w.slice(1))).join(' ');
}
const MAKERS = [[/^(gemini|gemma)/, 'google'], [/^gpt/, 'openai'], [/^kimi/, 'moonshot'], [/^deepseek/, 'deepseek'], [/^glm/, 'zai'], [/^nemotron/, 'nvidia'], [/^qwen/, 'qwen'], [/^command|aya/, 'cohere'], [/^llama/, 'meta'], [/mistral|ministral/, 'mistral'], [/^step/, 'step'], [/^inkling/, 'inkling'], [/^minimax/, 'minimax'], [/^granite/, 'ibm']];
const makerOf = (key) => MAKERS.find(([re]) => re.test(key))?.[1] || '';
const famOf = (key) => families.find((f) => f.key === key);
const famName = (f) => (f.name || pretty(f.key)).replace(/ (Latest|Preview|\d{4})$/i, '').replace(/^gpt-oss-(\d+)b$/i, 'GPT OSS $1B');
function famAva(key, small) {
  const n = ava(makerOf(key), small);
  if (!makerOf(key)) n.textContent = key[0].toUpperCase();
  return n;
}
const viaName = (via) => { const f = families.find((x) => x.sources.some((y) => y.id === via)); return f ? famName(f) : pretty(split(via)[1]); };
const provName = (id) => providers.find((p) => p.id === id)?.name || id;
const split = (full) => [full.slice(0, full.indexOf('/')), full.slice(full.indexOf('/') + 1)];

// ---------- хранение ----------
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* места нет */ } };
// Чаты лежат в IndexedDB: фотографии в обычное хранилище не помещаются
const db = await new Promise((ok) => {
  const r = indexedDB.open('ai', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('kv');
  r.onsuccess = () => ok(r.result);
  r.onerror = () => ok(null);
});
// Каждый чат отдельной записью, чтобы две открытые вкладки не затирали друг друга
const store = (m = 'readwrite') => db.transaction('kv', m).objectStore('kv');
const dbAll = () => new Promise((ok) => { if (!db) return ok([]); const r = store('readonly').getAll(); r.onsuccess = () => ok(r.result); r.onerror = () => ok([]); });
const saveChat = (c) => { if (db && chats.includes(c)) store().put(JSON.parse(JSON.stringify(c)), c.id); };
const dropChat = (c) => { if (db) store().delete(c.id); };

let providers = [];
let families = [];
let offline = { installed: {}, hardware: {}, models: [], catalog: [], pulls: {} };
let pictures = { engines: [], items: [] };
const kept = await dbAll();
let chats = kept.filter((c) => !Array.isArray(c));
// Чаты из прежней версии хранились одним списком: раскладываем их один раз
const older = kept.find(Array.isArray) || load('chats', []);
if (older.length) {
  chats.push(...older.filter((c) => !chats.some((x) => x.id === c.id)));
  chats.forEach(saveChat);
  if (db) { store().delete('chats'); localStorage.removeItem('chats'); }
}
chats.sort((a, b) => (b.created || 0) - (a.created || 0));
let current = null;
let view = 'chat';
let model = load('model', 'auto');
let engine = load('engine', 'auto');
let task = load('task', 'best');
let size = load('size', 'square');
let compare = load('compare', []);
let drawing = false;
let photo = null;
let busy = null; // {ctrl, chat}
const chatNow = () => chats.find((c) => c.id === current);

// ---------- мелочи ----------
const api = async (url, method = 'GET', body) => {
  const res = await fetch(url, { method, headers: body ? { 'content-type': 'application/json' } : {}, body: body && JSON.stringify(body) })
    .catch(() => { throw new Error('Программа закрыта. Запустите start.bat ещё раз.'); });
  const j = await res.json().catch(() => null);
  if (!res.ok) throw new Error(j?.error?.message || `Ошибка ${res.status}`);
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
  el('div', { className: 'end' }, btn('Отмена', closeBox), btn(action, () => { closeBox(); tryDo(async () => run()); }, cls)));
const zoom = (src, alt) => openBox('photo', el('img', { src, alt }));
const copyText = async (text, node) => {
  await navigator.clipboard.writeText(text);
  if (!node) return toast('Скопировано');
  const old = [...node.childNodes];
  node.replaceChildren(node.classList.contains('icon') ? icon('check') : 'Скопировано');
  setTimeout(() => node.replaceChildren(...old), 1400);
};
document.addEventListener('click', (e) => {
  const b = e.target.closest('.code .copy');
  if (b) copyText(b.closest('.code').querySelector('code').textContent, b);
});
const seconds = (ms) => (ms < 90_000 ? `${(ms / 1000).toLocaleString('ru', { maximumFractionDigits: 1 })} с` : `${Math.round(ms / 60_000)} мин`);
const calm = matchMedia('(prefers-reduced-motion: reduce)');
// Плавно перетекает из одного вида в другой: поле ввода съезжает вниз, экраны сменяются
const morph = (fn) => { if (!document.startViewTransition || calm.matches || document.hidden) return fn(); document.startViewTransition(fn); };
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
const throttled = (fn) => { let q = false; return () => { if (!q) { q = true; requestAnimationFrame(() => { q = false; fn(); }); } }; };

// ---------- запрос к модели ----------
async function ask(useModel, messages, msg, onChange, signal) {
  const started = performance.now();
  const slow = setTimeout(() => { msg.slow = true; onChange(); }, 12_000);
  try {
    const res = await fetch('/v1/chat/completions', { method: 'POST', signal, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model: useModel, messages, stream: true }) });
    if (!res.ok) throw new Error((await res.json().catch(() => null))?.error?.message || `Ошибка ${res.status}`);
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
        if (j.error) { msg.error = j.error.message || 'Ответ оборвался'; continue; }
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
    if (!msg.content && !msg.error) msg.error = 'Модель не прислала текст. Попробуйте ещё раз или выберите другую.';
  } catch (e) {
    if (signal.aborted) msg.stopped = true;
    else msg.error = e instanceof TypeError ? 'Программа закрыта. Запустите start.bat ещё раз.' : e.message;
  }
  clearTimeout(slow);
  msg.ms = Math.round(performance.now() - started);
  msg.live = false;
  onChange();
}
async function followDrawing(msg, onChange, signal) {
  const cancel = () => api(`/api/images/${msg.job}`, 'POST', {}).catch(() => {});
  signal.addEventListener('abort', cancel, { once: true });
  try {
    for (;;) {
      const j = await api(`/api/images/${msg.job}`);
      Object.assign(msg, { stage: j.stage, progress: j.progress });
      if (j.status === 'done') { msg.item = j.item; pictures.items.unshift(j.item); break; }
      if (j.status === 'failed') { msg.error = j.error; break; }
      if (j.status === 'stopped') { msg.stopped = true; break; }
      onChange();
      await new Promise((r) => setTimeout(r, 900));
    }
  } catch (e) { msg.error = e.message; }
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
      box.append(el('div', { className: 'art' }, el('div', { className: `canvas ${m.size}` }, el('i', { className: 'blob' }), el('i', { className: 'blob two' }), el('i', { className: 'blob three' }), el('span', { textContent: m.stage || 'Начинаем' }), bar)));
    }
  }
  if (m.reasoning) box.append(el('details', { className: 'think' }, el('summary', {}, m.live && !m.content ? el('span', { className: 'shine', textContent: 'Думает' }) : 'Ход мысли', icon('right')), el('div', { textContent: m.reasoning })));
  if (m.content) box.append(el('div', { className: 'md', innerHTML: markdown(m.content) }));
  if (m.live && !m.content && m.kind !== 'image') box.append(el('div', { className: 'dot', role: 'img', ariaLabel: 'Модель отвечает' }), m.slow && !m.reasoning ? el('div', { className: 'wait', textContent: 'Модель долго молчит. Можно подождать или остановить и выбрать другую.' }) : '');
  if (m.error) box.append(el('div', { className: 'fail' }, m.error));
  if (m.stopped) box.append(el('div', { className: 'wait', textContent: 'Остановлено' }));
  return box;
}
let speaking = null;
function speak(text, b) {
  speechSynthesis.cancel();
  if (speaking === b) { speaking = null; return; }
  const u = new SpeechSynthesisUtterance(text.replace(/```[\s\S]*?```/g, ' ').replace(/[*_#`|>]/g, ''));
  u.lang = /[а-яё]/i.test(text) ? 'ru-RU' : 'en-US';
  u.onend = () => { if (speaking === b) speaking = null; };
  speaking = b;
  speechSynthesis.speak(u);
}
function answerNode(m, last) {
  const box = el('article', { className: 'bot' }, answerBody(m));
  if (m.live) return box;
  const acts = el('div', { className: 'acts' });
  if (m.item) acts.append(el('a', { className: 'icon', href: `/images/${m.item.file}`, download: m.item.file, ariaLabel: 'Скачать', title: 'Скачать' }, icon('save')));
  if (m.content) acts.append(iconBtn('copy', 'Копировать', (e) => copyText(m.content, e.currentTarget)), iconBtn('sound', 'Прочитать вслух', (e) => speak(m.content, e.currentTarget)));
  if (last && !busy) acts.append(iconBtn('retry', m.kind === 'image' ? 'Нарисовать заново' : 'Ответить заново', retry));
  if (m.item) acts.append(el('span', { className: 'via', textContent: `${m.item.engine}, ${seconds(m.item.ms)}` }));
  else if (m.via) { const [p] = split(m.via); const who = viaName(m.via); acts.append(el('span', { className: 'via', title: `Ответила ${who}, сервис ${provName(p)}` }, ava(p, true), `${who}, ${seconds(m.ms)}`)); }
  if (m.error && last && m.kind !== 'image' && !/^auto/.test(chatNow()?.model)) box.querySelector('.fail')?.append(btn('Спросить другую модель', () => { setModel('auto'); retry(); }));
  if (acts.childNodes.length) box.append(acts);
  return box;
}
const setSend = (b, on) => { b.replaceChildren(icon(on ? 'stop' : 'up')); b.ariaLabel = on ? 'Остановить' : 'Отправить'; b.title = b.ariaLabel; };
function renderThread() {
  const c = chatNow();
  $('view-chat').classList.toggle('home', !c);
  $('markBig').classList.toggle('busy', Boolean(busy));
  $('title').textContent = view === 'chat' && c ? c.title : '';
  setSend($('chatSend'), busy);
  $('thread').replaceChildren(...(c ? c.msgs.map((m, i) => (m.role === 'user'
    ? el('div', { className: 'user' }, m.photo && el('img', { src: m.photo, alt: 'Приложенное фото', onclick: () => zoom(m.photo, 'Приложенное фото') }), m.content && el('p', { textContent: m.content }))
    : answerNode(m, i === c.msgs.length - 1))) : []));
}
function updateLast(m) {
  const box = $('chatScroll');
  const stick = box.scrollHeight - box.scrollTop - box.clientHeight < 90;
  const shown = $('thread').lastElementChild?.querySelector('.md');
  if (m.live && m.content && shown && !m.error) {
    patchMd(shown, m.content);
    if (stick) box.scrollTop = box.scrollHeight;
    return;
  }
  const old = $('thread').lastElementChild;
  const node = answerNode(m, true);
  if (old.querySelector('.think')?.open) node.querySelector('.think').open = true;
  if (shown) node.querySelector('.md')?.classList.add('still');
  if (m.item && old.querySelector('.canvas')) node.querySelector('.art')?.classList.add('reveal');
  old.replaceWith(node);
  if (stick) box.scrollTo({ top: box.scrollHeight, behavior: m.live ? 'auto' : 'smooth' });
}
function renderChats() {
  const day = new Date().setHours(0, 0, 0, 0);
  const groups = [['Сегодня', (c) => c.created >= day], ['Вчера', (c) => c.created < day && c.created >= day - 864e5], ['Раньше', (c) => !(c.created >= day - 864e5)]];
  $('chats').replaceChildren(...groups.flatMap(([name, test]) => {
    const list = chats.filter(test);
    return list.length ? [el('h2', { textContent: name }), ...list.map((c) => el('div', { className: `chat${c.id === current && view === 'chat' ? ' on' : ''}` },
      el('button', { type: 'button', className: 'open', textContent: c.title, title: c.title, onclick: () => openChat(c.id) }),
      iconBtn('trash', `Удалить чат «${c.title}»`, () => confirmBox('Удалить чат?', `«${c.title}» исчезнет навсегда.`, 'Удалить', () => {
        if (busy?.chat === c) busy.ctrl.abort();
        chats = chats.filter((x) => x !== c);
        if (current === c.id) current = null;
        dropChat(c); renderChats(); renderThread();
      }))))] : [];
  }));
}
const HELLO = [[5, 'Доброе утро'], [12, 'Добрый день'], [18, 'Добрый вечер'], [23, 'Не спится?']];
function greet() {
  const h = new Date().getHours();
  const text = `${(HELLO.findLast(([from]) => h >= from) || HELLO[3])[1]}${h >= 5 && h < 23 ? '. Чем займёмся?' : ' Чем займёмся?'}`;
  $('helloText').replaceChildren(...text.split(' ').flatMap((w, i) => { const s = el('span', { textContent: w }); s.style.animationDelay = `${120 + i * 70}ms`; return [s, ' ']; }));
}
function openChat(id) {
  current = id;
  setPhoto(null);
  setDrawing(false);
  if (id) setModel(chatNow().model || 'auto');
  const wasHome = view === 'chat' && $('view-chat').classList.contains('home');
  const draw = () => { show('chat'); renderThread(); $('chatScroll').scrollTop = 1e9; if (!id) { greet(); if (!wasHome) enter($('view-chat')); } };
  if (view === 'chat' && wasHome !== !id) morph(draw); else draw();
  if (matchMedia('(min-width: 761px)').matches) $('chatInput').focus();
}
async function run(c, msg, job) {
  const ctrl = new AbortController();
  busy = { ctrl, chat: c };
  saveChat(c);
  const first = $('view-chat').classList.contains('home') && current === c.id;
  const draw = () => { renderThread(); if (current === c.id) { $('chatScroll').scrollTop = 1e9; for (const n of [...$('thread').children].slice(-2)) n.classList.add('pop'); } };
  if (first) morph(draw); else draw();
  const paint = throttled(() => { if (current === c.id && c.msgs.at(-1) === msg) updateLast(msg); });
  await job(paint, ctrl.signal);
  busy = null;
  saveChat(c);
  if (current === c.id) updateLast(msg);
  setSend($('chatSend'), false);
  refresh();
}
function answer(asImage) {
  const c = chatNow();
  if (asImage) {
    const q = c.msgs.at(-1);
    const msg = { role: 'assistant', kind: 'image', size, live: true };
    c.msgs.push(msg);
    return run(c, msg, async (paint, signal) => {
      try { msg.job = (await api('/api/images', 'POST', { prompt: q.content, engine, size, reference: q.photo })).id; } catch (e) { msg.error = e.message; msg.live = false; return; }
      saveChat(c);
      await followDrawing(msg, paint, signal);
    });
  }
  const history = c.msgs.filter((m) => m.content || m.photo).slice(-30).map((m) => ({
    role: m.role, content: m.photo ? [{ type: 'text', text: m.content || 'Что на фото?' }, { type: 'image_url', image_url: { url: m.photo } }] : m.content,
  }));
  const msg = { role: 'assistant', content: '', live: true };
  c.msgs.push(msg);
  c.model = model;
  return run(c, msg, (paint, signal) => ask(model, history, msg, paint, signal));
}
function retry() {
  const c = chatNow();
  if (busy || !c) return;
  const old = c.msgs.at(-1)?.role === 'assistant' ? c.msgs.pop() : null;
  if (old?.size) setSize(old.size);
  answer(old?.kind === 'image');
}
$('chatForm').onsubmit = (e) => {
  e.preventDefault();
  if (busy) return busy.ctrl.abort();
  const text = $('chatInput').value.trim();
  if (!text && (!photo || drawing)) return $('chatInput').focus();
  let c = chatNow();
  if (!c) {
    c = { id: crypto.randomUUID(), title: (text || 'Фото').replace(/\s+/g, ' ').slice(0, 60), created: Date.now(), model, msgs: [] };
    chats.unshift(c);
    current = c.id;
  }
  c.msgs.push({ role: 'user', content: text, ...(photo && { photo }) });
  $('chatInput').value = '';
  grow($('chatInput'));
  setPhoto(null);
  renderChats();
  answer(drawing);
};

// ---------- поле ввода ----------
const SIZES = { square: 'Квадрат', wide: 'Широкая', tall: 'Высокая' };
function setDrawing(on) {
  drawing = on;
  $('draw').setAttribute('aria-pressed', on);
  $('size').hidden = !on;
  $('chatInput').placeholder = on ? (photo ? 'Что изменить на фото?' : 'Опишите картинку') : 'Спросите что угодно';
  renderPicks();
}
function setSize(s) { size = s; save('size', s); $('size').textContent = SIZES[s]; }
$('draw').onclick = () => { setDrawing(!drawing); $('chatInput').focus(); };
$('size').onclick = () => { const k = Object.keys(SIZES); setSize(k[(k.indexOf(size) + 1) % k.length]); };
function setPhoto(url) {
  photo = url;
  $('attached').hidden = !url;
  $('attached').replaceChildren(...(url ? [el('div', {}, el('img', { src: url, alt: 'Фото к сообщению' }), el('button', { type: 'button', ariaLabel: 'Убрать фото', onclick: () => setPhoto(null) }, icon('x')))] : []));
  setDrawing(drawing);
}
async function readPhoto(file) {
  try {
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, 1024 / Math.max(bmp.width, bmp.height));
    const cv = el('canvas', { width: Math.round(bmp.width * k), height: Math.round(bmp.height * k) });
    const g = cv.getContext('2d');
    g.fillStyle = '#fff';
    g.fillRect(0, 0, cv.width, cv.height);
    g.drawImage(bmp, 0, 0, cv.width, cv.height);
    setPhoto(cv.toDataURL('image/jpeg', 0.88));
    $('chatInput').focus();
  } catch { toast('Этот файл не похож на фото'); }
}
$('attach').onclick = () => $('file').click();
$('file').onchange = () => { if ($('file').files[0]) readPhoto($('file').files[0]); $('file').value = ''; };
$('chatInput').onpaste = (e) => { const f = [...e.clipboardData.files].find((x) => x.type.startsWith('image/')); if (f) { e.preventDefault(); readPhoto(f); } };
$('view-chat').ondragover = (e) => e.preventDefault();
$('view-chat').ondrop = (e) => { e.preventDefault(); const f = [...e.dataTransfer.files].find((x) => x.type.startsWith('image/')); if (f) readPhoto(f); };

let recorder = null;
function toWav(samples) {
  const v = new DataView(new ArrayBuffer(44 + samples.length * 2));
  const text = (at, s) => [...s].forEach((ch, i) => v.setUint8(at + i, ch.charCodeAt(0)));
  text(0, 'RIFF'); v.setUint32(4, 36 + samples.length * 2, true); text(8, 'WAVEfmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 16000, true); v.setUint32(28, 32000, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  text(36, 'data'); v.setUint32(40, samples.length * 2, true);
  samples.forEach((s, i) => v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, s)) * 32767, true));
  return v.buffer;
}
$('mic').onclick = async () => {
  if (recorder) return recorder.stop();
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch { return toast('Разрешите доступ к микрофону в браузере'); }
  const parts = [];
  recorder = new MediaRecorder(stream);
  recorder.ondataavailable = (e) => parts.push(e.data);
  recorder.onstop = async () => {
    recorder = null;
    stream.getTracks().forEach((t) => t.stop());
    $('mic').classList.remove('rec');
    $('mic').disabled = true;
    toast('Распознаём речь…');
    try {
      const ctx = new AudioContext({ sampleRate: 16000 });
      const audio = await ctx.decodeAudioData(await new Blob(parts).arrayBuffer());
      ctx.close();
      const res = await fetch('/api/voice', { method: 'POST', body: toWav(audio.getChannelData(0)) });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error.message);
      if (!j.text) throw new Error('Речь не расслышалась');
      $('chatInput').value = `${$('chatInput').value} ${j.text}`.trim();
      grow($('chatInput'));
      $('chatInput').focus();
    } catch (e) { toast(e.message); }
    $('mic').disabled = false;
  };
  recorder.start();
  $('mic').classList.add('rec');
};

const IDEAS = [
  ['brush', 'Нарисовать картинку', () => { setDrawing(true); $('chatInput').focus(); }],
  ['image', 'Разобрать фото', () => $('file').click()],
  ['code', 'Написать код', () => { setDrawing(false); $('chatInput').value = 'Напиши программу, которая '; $('chatInput').focus(); }],
  ['spark', 'Поручить агенту', () => show('agents')],
];
$('ideas').append(...IDEAS.map(([i, text, onclick]) => el('button', { type: 'button', onclick }, icon(i), text)));

// ---------- модели по задачам ----------
const TASKS = {
  best: { title: 'Для всего', icon: 'spark', auto: 'Сильнейшая из свободных', text: 'Вопросы, тексты, учёба, анализ. Чем выше в списке, тем умнее.' },
  code: { title: 'Код', icon: 'code', auto: 'Лучшая для программирования', text: 'Программы, сайты, поиск ошибок. Порядок по тестам на написание кода.' },
  fast: { title: 'Быстрые', icon: 'bolt', auto: 'Отвечает почти сразу', text: 'Перевести, сократить, подсказать. Скорость измерена на ваших запросах.' },
  photo: { title: 'Фото', icon: 'image', auto: 'Лучше всех понимает снимки', text: 'Разбирают фотографии, скриншоты и документы.' },
};
const STRENGTH = ['Без оценки', 'Лёгкая', 'Простая', 'Средняя', 'Сильная', 'Очень сильная'];
const USES = {
  best: ['Нет независимых тестов', 'Мелочи: перевести, сократить, подсказать', 'Простые вопросы и короткие тексты', 'Повседневные вопросы, тексты, учёба', 'Почти любые задачи, в том числе сложные', 'Сложные вопросы, анализ, большие тексты'],
  code: ['Нет независимых тестов', 'Простые фрагменты', 'Простые фрагменты и пояснения', 'Небольшие скрипты и правки', 'Сайты, скрипты, поиск ошибок', 'Целые программы и трудные ошибки'],
};
const speedText = (ms) => (!ms ? '' : ms < 900 ? 'мгновенно' : ms < 2200 ? 'быстро' : ms < 7000 ? 'думает несколько секунд' : 'отвечает не сразу');
const ranked = (t) => families.filter((f) => !f.local && ({ best: f.mind, code: f.code, fast: f.ms && f.ms < 1500 && f.mind, photo: f.sees && f.mind })[t])
  .sort((a, b) => (t === 'code' ? b.code - a.code || b.mind - a.mind : t === 'fast' ? a.ms - a.mind * 40 - (b.ms - b.mind * 40) : b.mind - a.mind));
function bars(n, label) {
  const b = el('span', { className: 'bars', title: `${label}: ${STRENGTH[n].toLowerCase()}`, role: 'img', ariaLabel: `${label}: ${n} из 5` }, [1, 2, 3, 4, 5].map((i) => el('i', { className: i <= n ? 'on' : '' })));
  [...b.children].forEach((x, i) => { x.style.animationDelay = `${i * 60}ms`; });
  return b;
}
const autoId = (t) => (t === 'best' ? 'auto' : `auto/${t}`);
const isAutoId = (m) => m === 'auto' || m.startsWith('auto/');
function nameOf(m) {
  if (isAutoId(m)) return m === 'auto' ? 'Авто' : `Авто: ${TASKS[m.slice(5)]?.title.toLowerCase() || ''}`;
  if (m.startsWith('family/')) { const f = famOf(m.slice(7)); return f ? famName(f) : pretty(m); }
  return pretty(split(m)[1]);
}
const signOf = (m, small) => (isAutoId(m) ? ava('auto', small) : m.startsWith('family/') ? famAva(m.slice(7), small) : ava(split(m)[0], small));
function tabs(items, active, onpick) {
  const box = el('div', { className: 'seg', role: 'tablist' });
  const slider = el('i', { className: 'slider' });
  box.append(slider, ...Object.entries(items).map(([id, t]) => el('button', { type: 'button', role: 'tab', ariaSelected: String(id === active), onclick: () => onpick(id) }, icon(t.icon), t.title)));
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
const chooseAndChat = (m) => { setModel(m); setDrawing(false); openChat(null); toast(`Отвечать будет ${nameOf(m)}`); };
function familyRow(f, i, t) {
  const n = t === 'code' ? f.codeLevel : f.level;
  const extra = [f.busy ? 'сейчас занята' : speedText(f.ms), t !== 'photo' && f.sees && 'понимает фото', f.sources.length > 1 && `${f.sources.length} источника`.replace(/^([5-9]|\d\d) источника/, '$1 источников')].filter(Boolean).join(', ');
  const row = el('button', { type: 'button', className: `rank${f.busy ? ' busy' : ''}`, onclick: () => chooseAndChat(`family/${f.key}`) },
    el('span', { className: 'place', textContent: n ? i + 1 : '' }), famAva(f.key),
    el('span', { className: 'what' }, el('b', { textContent: famName(f) }), el('small', { textContent: (USES[t] || USES.best)[n] }), extra && el('small', { className: 'extra', textContent: extra.charAt(0).toUpperCase() + extra.slice(1) })),
    el('span', { className: 'power' }, n ? bars(n, t === 'code' ? 'Код' : 'Сила') : '', el('small', { textContent: STRENGTH[n] })));
  row.style.setProperty('--i', Math.min(i, 12));
  return row;
}
let modelTab = 'best';
let showAll = false;
const MODEL_TABS = { ...TASKS, draw: { title: 'Рисование', icon: 'brush', text: 'Создают картинки по описанию.' }, offline: { title: 'Без интернета', icon: 'offline', text: 'Скачиваются один раз и работают на вашем компьютере без лимитов.' } };
function renderModels() {
  if (document.activeElement?.id === 'pullName') return;
  const page = $('models');
  if (!page.firstChild) page.append(el('h1', { textContent: 'Модели' }), el('p', { id: 'modelText' }), el('div', { id: 'modelTabs' }), el('div', { id: 'modelList' }));
  const t = MODEL_TABS[modelTab];
  $('modelText').textContent = t.text;
  if ($('modelTabs').querySelector('.seg')?.dataset.active !== modelTab) swapTabs($('modelTabs'), MODEL_TABS, modelTab, (id) => { modelTab = id; showAll = false; renderModels(); enter($('modelList')); });
  let body;
  if (modelTab === 'draw') body = [el('div', { className: 'list' }, pictures.engines.map(engineRow))];
  else if (modelTab === 'offline') body = offlineSection();
  else {
    const list = ranked(modelTab);
    const rest = modelTab === 'best' ? families.filter((f) => !f.local && !f.mind) : [];
    const shown = showAll ? [...list, ...rest] : list.slice(0, 8);
    body = [
      el('button', { type: 'button', className: 'rank auto', onclick: () => chooseAndChat(autoId(modelTab)) }, ava('auto'), el('span', { className: 'what' }, el('b', { textContent: 'Авто' }), el('small', { textContent: `${t.auto}. Если занята, ответит следующая по списку` })), el('span', { className: 'btn main', textContent: 'Советуем' })),
      list.length ? el('div', { className: 'list' }, shown.map((f, i) => familyRow(f, i, modelTab))) : el('div', { className: 'none' }, modelTab === 'fast' ? 'Скорость ещё не измерена. Задайте несколько вопросов, и список появится.' : 'Подключите хотя бы один сервис, и модели появятся здесь.', el('br'), btn('К подключениям', () => show('hub'))),
      !showAll && list.length + rest.length > 8 ? el('div', { className: 'end-row' }, btn(`Показать ещё ${list.length + rest.length - 8}`, () => { showAll = true; renderModels(); })) : '',
      list.length ? el('p', { className: 'src-note' }, 'Сила по независимым тестам Artificial Analysis и Design Arena, данные ', el('a', { href: 'https://openrouter.ai/rankings', target: '_blank', rel: 'noopener noreferrer', textContent: 'OpenRouter' }), '. Где общего балла нет, он рассчитан по смежным тестам.') : '',
    ];
  }
  $('modelList').replaceChildren(...body.flat().filter(Boolean));
}

$('tip').onclick = () => show('hub');

// ---------- выбор модели ----------
let mode = 'one';
function setModel(m) { model = m; save('model', m); renderPicks(); }
function renderPicks() {
  const e = pictures.engines.find((x) => x.id === engine);
  $('pickOne').replaceChildren(...(drawing ? [ava(e ? e.id : 'auto', true), el('span', { textContent: e ? e.name : 'Авто' })] : [signOf(model, true), el('span', { textContent: nameOf(model) })]), icon('down'));
  $('pickOne').title = 'Выбрать модель';
  $('chosen').replaceChildren(...compare.map((m) => el('button', { type: 'button', className: 'tag', title: 'Убрать', onclick: () => { compare = compare.filter((x) => x !== m); save('compare', compare); renderPicks(); } }, signOf(m, true), nameOf(m), icon('x'))),
    compare.length < 4 ? el('button', { type: 'button', className: 'tag', onclick: (ev) => openPicker('many', ev.currentTarget) }, icon('plus'), 'Добавить модель') : '');
}
function openPicker(m, anchor) {
  mode = m === 'one' && drawing ? 'draw' : m;
  $('pickSearch').value = '';
  $('pickSearch').hidden = $('pickTabs').hidden = mode === 'draw';
  $('pickTabs').replaceChildren();
  renderPicker();
  const d = $('picker');
  const r = anchor.getBoundingClientRect();
  const above = r.top - 20;
  const below = innerHeight - r.bottom - 20;
  const down = below > 380 || below > above;
  d.style.cssText = `left:${Math.max(12, Math.min(r.left, innerWidth - 432))}px;max-height:${Math.min(540, down ? below : above)}px;transform-origin:${down ? 'top' : 'bottom'} left;${down ? `top:${r.bottom + 8}px;bottom:auto` : `bottom:${innerHeight - r.top + 8}px;top:auto`}`;
  d.showModal();
}
function renderPicker() {
  const q = $('pickSearch').value.trim().toLowerCase();
  const out = [];
  const option = (sign, title, note, on, onclick, right, disabled = false) => el('button', { type: 'button', className: 'opt', onclick, disabled, ariaPressed: String(on) }, sign, el('span', { className: 'what' }, title, note && el('small', { textContent: note })), right, on && icon('check'));
  if (mode === 'draw') {
    const pick = (id) => { engine = id; save('engine', id); renderPicks(); $('picker').close(); };
    out.push(option(ava('auto'), 'Авто', 'Первый, кто сможет нарисовать', engine === 'auto', () => pick('auto')));
    for (const e of pictures.engines) out.push(option(ava(e.id), e.name, e.ready ? `${e.where}. ${e.note}` : `${e.where}. Не подключено`, engine === e.id, () => pick(e.id), '', !e.ready));
    return $('pickList').replaceChildren(...out);
  }
  if (!q) { if ($('pickTabs').querySelector('.seg')?.dataset.active !== task) swapTabs($('pickTabs'), TASKS, task, (id) => { task = id; save('task', id); renderPicker(); $('pickList').scrollTop = 0; enter($('pickList')); }); }
  $('pickTabs').hidden = Boolean(q);
  const isOn = (id) => (mode === 'many' ? compare.includes(id) : model === id);
  const pick = (id) => {
    if (mode === 'one') setModel(id);
    else { compare = compare.includes(id) ? compare.filter((x) => x !== id) : [...compare, id].slice(0, 4); save('compare', compare); renderPicks(); }
    $('picker').close();
  };
  const row = (f, t) => { const n = t === 'code' ? f.codeLevel : f.level; return option(famAva(f.key), famName(f), f.busy ? 'Сейчас занята' : (USES[t] || USES.best)[n], isOn(`family/${f.key}`), () => pick(`family/${f.key}`), n ? bars(n, 'Сила') : ''); };
  if (q) out.push(...families.filter((f) => `${famName(f)} ${f.key}`.toLowerCase().includes(q)).slice(0, 30).map((f) => row(f, 'best')));
  else {
    if (mode === 'one') out.push(option(ava('auto'), 'Авто', TASKS[task].auto, isOn(autoId(task)), () => pick(autoId(task))));
    out.push(...ranked(task).slice(0, 7).map((f) => row(f, task)));
    const local = families.filter((f) => f.local);
    if (local.length) out.push(el('h3', { textContent: 'Без интернета' }), ...local.map((f) => row(f, 'best')));
  }
  for (const p of providers.filter((x) => x.kind === 'own' && x.ready && !x.error)) {
    const list = p.models.filter((m) => !q || `${p.name} ${m}`.toLowerCase().includes(q)).slice(0, q ? 20 : 5);
    if (list.length) out.push(el('h3', { textContent: `${p.name}, платно` }), ...list.map((m) => option(ava(p.id), pretty(m), '', isOn(`${p.id}/${m}`), () => pick(`${p.id}/${m}`))));
  }
  if (q && !out.length) out.push(el('p', { textContent: 'Ничего не нашлось' }));
  if (!q) out.push(el('button', { type: 'button', className: 'opt all', onclick: () => { $('picker').close(); modelTab = task; show('models'); } }, icon('rank'), el('span', { className: 'what', textContent: 'Все модели и их сила' })));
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
  r.node.replaceChildren(el('header', {}, signOf(r.model), el('span', {}, nameOf(r.model), el('small', {}, r.msg.live ? el('span', { className: 'shine', textContent: 'Отвечает' }) : [r.msg.via && provName(split(r.msg.via)[0]), seconds(r.msg.ms)].filter(Boolean).join(', ')))), answerBody(r.msg));
  if (open) r.node.querySelector('.think').open = true;
}
$('cmpForm').onsubmit = async (e) => {
  e.preventDefault();
  if (cmpBusy) return cmpBusy.abort();
  const text = $('cmpInput').value.trim();
  if (!text) return $('cmpInput').focus();
  if (compare.length < 2) return toast('Добавьте хотя бы две модели');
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
function renderGallery() {
  $('gallery').replaceChildren(el('h1', { textContent: 'Картинки' }), el('p', { textContent: 'Всё, что вы нарисовали. Файлы лежат на этом компьютере в папке data/images.' }),
    pictures.items.length ? el('div', { className: 'shots' }, pictures.items.map((x) => el('figure', { className: 'shot' },
      el('img', { src: `/images/${x.file}`, alt: x.prompt, title: x.prompt, loading: 'lazy', onclick: () => zoom(`/images/${x.file}`, x.prompt) }),
      el('div', { className: 'over' }, el('a', { className: 'icon', href: `/images/${x.file}`, download: x.file, ariaLabel: 'Скачать' }, icon('save')),
        iconBtn('trash', 'Удалить', () => confirmBox('Удалить картинку?', 'Файл удалится с компьютера навсегда.', 'Удалить', async () => { await api(`/api/images/${x.id}`, 'DELETE'); await refresh(); }))))))
      : el('div', { className: 'none' }, 'Здесь появятся ваши картинки', el('br'), btn('Нарисовать первую', () => { openChat(null); setDrawing(true); })));
}

// ---------- подключения ----------
const RECOMMENDED = ['google', 'groq', 'openrouter'];
function connectBox(p) {
  const note = el('p', { textContent: 'Ключ сохранится только на этом компьютере.' });
  const field = (name, placeholder, type = 'text') => el('input', { name, placeholder, type, ariaLabel: placeholder, autocomplete: 'off', spellcheck: false });
  const ok = el('button', { type: 'submit', className: 'btn main', textContent: 'Подключить' });
  const form = el('form', {}, p.needsBase && field('base', 'Адрес, например http://127.0.0.1:8080/v1'), p.needsAccount && field('account', 'Account ID'), field('key', p.needsBase ? 'Ключ, если нужен' : 'Вставьте ключ', 'password'), note,
    el('div', { className: 'end' }, (p.keyHint || p.base) && btn('Отключить', () => tryDo(async () => { await api(`/api/keys/${p.id}`, 'DELETE'); closeBox(); toast(`${p.name}: ключ удалён`); await refresh(); }), 'danger'), btn('Отмена', closeBox), ok));
  if (p.needsBase) form.elements.base.value = p.base || '';
  form.onsubmit = async (e) => {
    e.preventDefault();
    ok.disabled = true;
    note.className = '';
    note.textContent = 'Проверяем…';
    try {
      const r = await api(`/api/keys/${p.id}`, 'PUT', Object.fromEntries(new FormData(form)));
      closeBox();
      toast(r.checked ? `${p.name} подключён` : `${p.name}: ключ сохранён, проверится при первом вопросе`);
      await refresh();
    } catch (err) { note.className = 'bad'; note.textContent = err.message; ok.disabled = false; }
  };
  openBox('', el('h2', {}, ava(p.id), p.name), el('p', {}, p.keyUrl ? ['Создайте ключ на ', el('a', { href: p.keyUrl, target: '_blank', rel: 'noopener noreferrer', textContent: new URL(p.keyUrl).host }), ' и вставьте его сюда.'] : p.limit), form);
  form.querySelector('input').focus();
}
function sourceRow(p) {
  const q = p.quota;
  const left = q.limit ? Math.max(0, q.limit - q.used) : null;
  const wait = p.pause ? Math.max(1, Math.ceil((p.pause.until - Date.now()) / 60_000)) : 0;
  let bar = '';
  if (p.ready && left !== null) { bar = el('div', { className: 'left' }, el('i')); bar.firstChild.style.width = `${(left / q.limit) * 100}%`; }
  const mark = wait ? el('span', { className: 'on-mark wait', title: p.pause.reason, textContent: wait < 60 ? `Пауза ${wait} мин` : `Пауза ${Math.ceil(wait / 60)} ч` }) : el('span', { className: 'on-mark', textContent: 'Работает' });
  return el('div', { className: 'item' }, ava(p.id), el('div', { className: 'what' }, el('b', { textContent: p.name }),
    el('small', { textContent: p.ready && left !== null ? `Осталось ${left} из ${q.limit} ${q.per === 'month' ? 'в этом месяце' : 'на сегодня'}` : p.limit }),
    p.trains && el('small', { textContent: 'Может учиться на ваших сообщениях' }), p.error && el('small', { className: 'bad', textContent: p.error }), bar),
  p.ready && !p.error && mark, !p.noKey && (p.keyHint || p.base ? iconBtn('gear', `Настроить ${p.name}`, () => connectBox(p)) : p.keyless ? '' : btn('Подключить', () => connectBox(p), RECOMMENDED.includes(p.id) ? 'main' : '')));
}
const engineRow = (e) => el('div', { className: 'item' }, ava(e.id), el('div', { className: 'what' }, el('b', { textContent: e.name }), el('small', { textContent: `${e.where}. ${e.note}` })),
  e.ready ? el('span', { className: 'on-mark', textContent: 'Работает' }) : e.id === 'cloudflare' ? btn('Подключить', () => connectBox(providers.find((p) => p.id === 'cloudflare'))) : btn('Скачать', () => { modelTab = 'offline'; renderModels(); }));
function offlineSection() {
  const { installed, hardware, models, catalog, pulls, packs = [] } = offline;
  const act = (id, action) => tryDo(async () => { await api('/api/packs', 'POST', { id, action }); await refresh(); });
  const progress = (percent) => { const b = el('div', { className: 'left load' }, el('i')); b.firstChild.style.width = `${percent}%`; return b; };
  const out = [el('div', { className: 'list' }, packs.map((p) => el('div', { className: 'item' }, ava('local'), el('div', { className: 'what' }, el('b', { textContent: p.title }), el('small', { textContent: p.note }),
    !p.ready && (p.working || p.percent > 0) && progress(p.percent), p.working && el('small', { textContent: `${p.stage}, ${p.percent}% из ${String(p.gb).replace('.', ',')} ГБ` }), p.error && el('small', { className: 'bad', textContent: p.error })),
  p.ready ? [el('span', { className: 'on-mark', textContent: 'Скачано' }), iconBtn('trash', `Удалить: ${p.title}`, () => confirmBox(`Удалить «${p.title}»?`, 'Место на диске освободится. Чтобы вернуть, придётся скачать заново.', 'Удалить', () => act(p.id, 'remove')))]
    : p.working ? btn('Пауза', () => act(p.id, 'pause'))
      : [p.percent > 0 && iconBtn('trash', 'Удалить скачанное', () => act(p.id, 'remove')), btn(p.percent > 0 ? `Продолжить с ${p.percent}%` : `Скачать, ${String(p.gb).replace('.', ',')} ГБ`, () => act(p.id, 'start'), 'main')])))];
  out.push(el('h2', { textContent: 'Модели для чата' }), el('p', { textContent: `Чем ниже в списке, тем умнее и тяжелее.${hardware.ram ? ` У вас ${hardware.ram} ГБ памяти${hardware.gpu ? ` и ${hardware.gpu}, ${hardware.vram} ГБ` : ''}, поэтому советуем отмеченные зелёным.` : ''}` }));
  const engine = installed.ollama || models.length > 0;
  const pull = (id) => tryDo(async () => { await api('/api/offline', 'POST', { model: id }); await refresh(); });
  const drop = (id) => tryDo(async () => { await api('/api/offline', 'DELETE', { model: id }); await refresh(); });
  const known = catalog.map((c) => c.id);
  const extra = [...models.filter((m) => !known.includes(m.id)).map((m) => ({ ...m, title: pretty(m.id), note: '', has: true })), ...Object.keys(pulls).filter((k) => !known.includes(k) && !models.some((m) => m.id === k)).map((id) => ({ id, title: pretty(id), note: '' }))];
  const FIT = { fast: ['good', 'Подойдёт, отвечает быстро'], slow: ['slow', 'Пойдёт, но отвечает небыстро'], no: ['bad', 'Скорее всего, не хватит памяти'] };
  out.push(el('div', { className: 'list' }, [...extra, ...catalog].map((c) => {
    const job = pulls[c.id];
    const fit = FIT[c.fit];
    return el('div', { className: 'item' }, famAva(c.id.split(':')[0]), el('div', { className: 'what' }, el('b', { textContent: c.title }), el('small', { textContent: [c.note, c.gb && `${String(c.gb).replace('.', ',')} ГБ`].filter(Boolean).join(', ') }), fit && el('small', { className: fit[0], textContent: fit[1] }), job && !job.error && progress(job.percent), job?.error && el('small', { className: 'bad', textContent: job.error })),
      c.has ? [el('span', { className: 'on-mark', textContent: 'Скачана' }), iconBtn('trash', `Удалить ${c.title}`, () => confirmBox(`Удалить ${c.title}?`, 'Чтобы вернуть модель, придётся скачать её заново.', 'Удалить', () => drop(c.id)))]
        : job && !job.error ? [el('span', { className: 'on-mark wait', textContent: `${job.percent}%` }), iconBtn('x', 'Остановить загрузку', () => drop(c.id))]
          : el('button', { type: 'button', className: 'btn', textContent: 'Скачать', disabled: !engine, title: engine ? '' : 'Сначала скачайте «Чат без интернета»', onclick: () => pull(c.id) }));
  })));
  if (!engine) out.push(el('p', { className: 'src-note', textContent: 'Сначала скачайте «Чат без интернета» выше, затем выберите модель.' }));
  else {
    const input = el('input', { placeholder: 'Другая модель с ollama.com, например qwen3.5:9b', ariaLabel: 'Имя модели', id: 'pullName' });
    out.push(el('form', { className: 'more', onsubmit: (e) => { e.preventDefault(); if (input.value.trim()) tryDo(async () => { await api('/api/offline', 'POST', { model: input.value.trim() }); input.value = ''; input.blur(); await refresh(); }); } }, input, el('button', { type: 'submit', className: 'btn', textContent: 'Скачать' })));
  }
  return out;
}
function renderHub() {
  const rank = (p) => (p.ready ? 0 : RECOMMENDED.includes(p.id) ? 1 : 2);
  const group = (kinds) => el('div', { className: 'list' }, providers.filter((p) => kinds.includes(p.kind) && (p.kind !== 'local' || (p.id === 'lmstudio' && p.ready))).sort((a, b) => rank(a) - rank(b)).map(sourceRow));
  $('hub').replaceChildren(...[el('h1', { textContent: 'Подключения' }), el('p', { textContent: 'Сервисы, откуда приходят модели. Чем больше бесплатных подключено, тем реже кончаются лимиты. Начните с Gemini, Groq и OpenRouter.' }),
    group(['free', 'local']),
    el('h2', { textContent: 'Платные' }), el('p', { textContent: '«Авто» их не использует. Деньги тратятся, только если вы сами выберете такую модель.' }), group(['own']),
    el('h2', { textContent: 'Перенос ключей' }), el('p', { textContent: 'Если ключи уже добавлены в другой копии Rafferty AI, выберите её файл data/keys.json.' }), btn('Выбрать файл с ключами', importKeys),
    el('h2', { textContent: 'Для других программ' }), el('p', {}, 'Подходят все, кто умеет работать с OpenAI API. Адрес ', el('b', { textContent: `${location.origin}/v1` }), ', модель ', el('b', { textContent: 'auto' }), ', ключ любой.'), window.desktop && el('h2', { textContent: 'О программе' }), window.desktop && el('div', { className: 'list', id: 'about' })].filter(Boolean));
  renderAbout();
}
function importKeys() {
  const input = el('input', { type: 'file', accept: '.json,application/json' });
  input.onchange = () => tryDo(async () => {
    let data;
    try { data = JSON.parse(await input.files[0].text()); } catch { throw new Error('Это не файл с ключами'); }
    const list = Object.entries(data).filter(([id, k]) => providers.some((p) => p.id === id && !p.noKey) && (k?.key || k?.base));
    if (!list.length) throw new Error('В этом файле нет ключей, которые можно перенести');
    toast('Проверяем ключи…');
    const done = await Promise.allSettled(list.map(([id, k]) => api(`/api/keys/${id}`, 'PUT', { key: k.key, account: k.account, base: k.base })));
    const ok = done.filter((d) => d.status === 'fulfilled').length;
    toast(ok === list.length ? `Перенесено ключей: ${ok}` : `Перенесено ${ok} из ${list.length}. Остальные не подошли`);
    await refresh();
  });
  input.click();
}

// ---------- общее ----------
// Обновления есть только в приложении
let update = null;
const UPDATE = { idle: 'Проверяем при запуске', checking: 'Проверяем…', latest: 'У вас последняя версия', loading: 'Скачиваем новую версию', ready: 'Новая версия готова', error: '' };
function showUpdate(s) {
  const fresh = s?.status === 'ready' && update?.status !== 'ready';
  update = s;
  const b = $('update');
  b.hidden = !s || !['loading', 'ready'].includes(s.status);
  if (!b.hidden) {
    b.disabled = s.status !== 'ready';
    b.replaceChildren(icon(s.status === 'ready' ? 'retry' : 'offline'), el('span', {}, s.status === 'ready' ? 'Обновить и перезапустить' : `Скачиваем ${s.next}, ${s.percent}%`, s.status === 'ready' && el('small', { textContent: `Версия ${s.next}` })));
    if (fresh) enter(b);
  }
  renderAbout();
}
const installUpdate = () => confirmBox(`Обновить до ${update.next}?`, `${update.notes ? `Что нового: ${update.notes.trim()} ` : ''}Программа закроется и через несколько секунд откроется снова. Чаты и ключи сохранятся.`, 'Обновить', () => window.desktop.updateInstall(), 'main');
$('update').onclick = installUpdate;
function renderAbout() {
  const box = $('about');
  if (!box || !update) return;
  box.replaceChildren(el('div', { className: 'item' }, el('span', { className: 'mark' }, mark()), el('div', { className: 'what' }, el('b', { textContent: `Rafferty AI ${update.version}` }), el('small', { className: update.error ? 'bad' : '', textContent: update.error || (update.status === 'loading' ? `${UPDATE.loading}, ${update.percent}%` : UPDATE[update.status]) })),
    update.status === 'ready' ? btn('Обновить', installUpdate, 'main') : el('button', { type: 'button', className: 'btn', textContent: 'Проверить обновления', disabled: ['checking', 'loading'].includes(update.status), onclick: () => window.desktop.updateCheck() })));
}
if (window.desktop) { window.desktop.onUpdate(showUpdate); window.desktop.updateState().then(showUpdate); }

let first = true;
async function refresh() {
  try { [providers, offline, pictures, families] = await Promise.all([api('/api/state'), api('/api/offline'), api('/api/images'), api('/api/families')]); } catch { return; }
  $('mic').hidden = !(offline.installed.voice || providers.some((p) => p.id === 'groq' && p.ready && !p.error));
  renderPicks();
  renderHub();
  renderModels();
  renderGallery();
  $('tip').hidden = providers.some((p) => p.kind === 'free' && p.keyHint);
  if (first) { first = false; if (!busy) renderThread(); }
}
const wideScreen = () => matchMedia('(min-width: 761px)').matches;
const panel = (open) => { document.body.classList.toggle('closed', !open); if (wideScreen()) save('panel', open); };
const agentView = createAgentView({ $, el, icon, iconBtn, btn, api, toast, tryDo, confirmBox, markdown, load, save, morph, enter, setSend, pretty, split, zoom, setTitle: (t) => { if (view === 'agents') $('title').textContent = t; } });
function show(name) {
  const changed = view !== name;
  view = name;
  if (changed && name !== 'chat') enter($(`view-${name}`));
  if (name === 'models' && changed) { showAll = false; $('modelTabs')?.replaceChildren(); renderModels(); }
  for (const v of ['chat', 'compare', 'images', 'models', 'agents', 'hub']) $(`view-${v}`).hidden = v !== name;
  for (const b of document.querySelectorAll('[data-view]')) b.classList.toggle('on', b.dataset.view === name);
  $('title').textContent = name === 'chat' ? chatNow()?.title || '' : '';
  if (name === 'agents') agentView.opened();
  renderChats();
  if (!wideScreen()) panel(false);
}
for (const b of document.querySelectorAll('[data-view]')) b.onclick = () => { if (b.dataset.view === 'agents' && view === 'agents') agentView.home(); show(b.dataset.view); };
$('newChat').onclick = $('newChat2').onclick = () => openChat(null);
$('collapse').onclick = $('shade').onclick = () => panel(false);
$('expand').onclick = () => panel(true);

const THEMES = { auto: ['auto', 'Тема как в системе'], light: ['sun', 'Светлая тема'], dark: ['moon', 'Тёмная тема'] };
function setTheme(t) {
  save('theme', t);
  document.documentElement.dataset.theme = t;
  window.desktop?.theme(t);
  $('theme').replaceChildren(icon(THEMES[t][0]), THEMES[t][1]);
}
$('theme').onclick = () => { const k = Object.keys(THEMES); setTheme(k[(k.indexOf(load('theme', 'auto')) + 1) % k.length]); };

const grow = (t) => { t.style.height = 'auto'; t.style.height = `${t.scrollHeight}px`; };
for (const [input, form, isBusy] of [['chatInput', 'chatForm', () => busy], ['cmpInput', 'cmpForm', () => cmpBusy]]) {
  $(input).oninput = () => grow($(input));
  $(input).onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); if (!isBusy()) $(form).requestSubmit(); } };
}

if (window.desktop) document.body.classList.add('app');
setTheme(load('theme', 'auto'));
panel(wideScreen() && load('panel', true));
setSize(size);
setSend($('cmpSend'), false);
// После перезагрузки страницы: рисунок продолжаем ждать, оборванный текст помечаем
for (const c of chats) {
  for (const m of c.msgs) {
    if (!m.live) continue;
    if (m.job && !busy) run(c, m, (paint, signal) => followDrawing(m, paint, signal));
    else { m.live = false; m.stopped = true; }
  }
}
openChat(null);
greet();
enter($('view-chat'));
enter($('side'));
refresh();
setInterval(() => { if (!document.hidden) refresh(); }, 60_000);
setInterval(() => { if (!document.hidden && (Object.values(offline.pulls).some((p) => !p.error) || offline.packs?.some((p) => p.working))) refresh(); }, 2000);
