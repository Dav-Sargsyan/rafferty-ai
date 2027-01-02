// Локальный сервер: раздаёт страницу, хранит ключи и пересылает запросы провайдерам.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { PROVIDERS, AUTO, AUTO_VISION } from './providers.mjs';
import { ensureOllama, installed, changePack, moveOffline, closeOffline, offlineState, pullModel, removeModel, transcribe } from './offline.mjs';
import { createImages } from './images.mjs';
import { familyKey, loadScores, describe } from './ranking.mjs';
import { createChats } from './chats.mjs';
import { readDoc } from './docs.mjs';
import { createVideos } from './video.mjs';
import { createPhone } from './phone.mjs';
import { createUsage, guess } from './usage.mjs';
import { get, setupNet, setNet, netState, forgetRoutes, viaProxy, parseProxy, openTunnel, closedHere } from './net.mjs';
import { judge, RULES } from './judge.mjs';
import { tr, lang, setLang, setupLang, pageScript, pageHtml } from './lang.mjs';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const DATA = process.env.DATA_DIR || path.join(ROOT, 'data');
const PORT = Number(process.env.PORT) || 4141;
// Сколько «Авто» ждёт первое слово, прежде чем параллельно спросить следующего
const AUTO_WAIT = Number(process.env.AUTO_WAIT_MS) || 4000;
const byId = new Map(PROVIDERS.map((p) => [p.id, p]));

// ---------- хранение ----------
fs.mkdirSync(DATA, { recursive: true });
setupLang(DATA, ['keys.json', 'usage.json', 'chats'].some((f) => fs.existsSync(path.join(DATA, f))));
const readJson = (name, fallback) => {
  const file = path.join(DATA, name);
  if (!fs.existsSync(file)) return fallback;
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch {
    // Повреждённый файл не затираем, а откладываем в сторону
    fs.renameSync(file, `${file}.broken-${Date.now()}`);
    return fallback;
  }
};
const writeJson = (name, value) => {
  const file = path.join(DATA, name);
  fs.writeFileSync(file + '.tmp', JSON.stringify(value, null, 2), { mode: 0o600 });
  fs.renameSync(file + '.tmp', file);
};
// В приложении ключи шифруются средствами Windows, в браузерной версии лежат обычным текстом
const seal = globalThis.raffertySecrets || { on: (s) => s, off: (s) => s };
const keys = readJson('keys.json', {});
for (const k of Object.values(keys)) if (k.sealed) { try { k.key = seal.off(k.sealed); } catch { k.key = ''; } delete k.sealed; }
const saveKeys = () => writeJson('keys.json', globalThis.raffertySecrets
  ? Object.fromEntries(Object.entries(keys).map(([id, { key, ...rest }]) => [id, key ? { ...rest, sealed: seal.on(key) } : rest])) : keys);
if (globalThis.raffertySecrets && Object.keys(keys).length) saveKeys();
const spend = createUsage({ readJson, writeJson });
const speeds = readJson('speeds.json', {}); // среднее время до первого слова, мс
let usage = readJson('usage.json', {});
// Адрес своего прокси может содержать пароль, поэтому лежит рядом с ключами и шифруется вместе с ними
setupNet({ ...readJson('net.json', {}), url: keys['my-proxy']?.key || '' }, ({ url, ...rest }) => {
  writeJson('net.json', rest);
  if ((keys['my-proxy']?.key || '') === url) return;
  if (url) keys['my-proxy'] = { key: url }; else delete keys['my-proxy'];
  saveKeys();
});

function currentUsage() {
  const day = new Date().toISOString().slice(0, 10);
  const month = day.slice(0, 7);
  if (usage.day !== day) usage = { ...usage, day, d: {} };
  if (usage.month !== month) usage = { ...usage, month, m: {} };
  return usage;
}
function countRequest(pid, model) {
  const u = currentUsage();
  (u.d[pid] ??= {})[model] = (u.d[pid][model] || 0) + 1;
  u.m[pid] = (u.m[pid] || 0) + 1;
  writeJson('usage.json', u);
}

// ---------- провайдеры ----------
const isReady = (p) => {
  const k = keys[p.id];
  if (p.needsBase) return Boolean(k?.base);
  if (p.needsAccount) return Boolean(k?.key && k?.account);
  return Boolean(p.keyless || k?.key);
};
const fill = (p, url) => url.replace('{account}', keys[p.id]?.account || '');
const baseOf = (p) => (p.needsBase ? keys[p.id].base : fill(p, p.base || ''));
const chatUrl = (p) => p.chatUrl || `${baseOf(p)}/chat/completions`;
const modelsUrl = (p) => (p.modelsUrl ? fill(p, p.modelsUrl) : `${baseOf(p)}/models`);
const authHeaders = (p) => {
  const key = keys[p.id]?.key;
  return key ? { authorization: `Bearer ${key}`, ...(p.headers?.(key) || {}) } : {};
};

const modelCache = new Map(); // id -> {at, list, error, promise}
async function getModels(p) {
  if (!isReady(p)) return { list: [] };
  if (p.models) return { list: p.models };
  const hit = modelCache.get(p.id);
  if (hit?.promise) return hit.list ? hit : hit.promise;
  if (hit && Date.now() - hit.at < (p.kind === 'local' ? 5000 : hit.error ? 60_000 : 3_600_000)) return hit;
  const old = hit && p.kind !== 'local';
  const promise = (async () => {
    let entry;
    try {
      const res = await get(modelsUrl(p), { headers: authHeaders(p), signal: AbortSignal.timeout(p.kind === 'local' ? 1500 : 12_000) });
      if (!res.ok) throw new UpstreamError(res.status, await res.text());
      const json = await res.json();
      const raw = Array.isArray(json) ? json : json.data || json.result || json.models || [];
      const list = raw.map((m) => (p.mapModel ? p.mapModel(m) : m)).filter((m) => m.id && (!p.filter || p.filter(m))).map((m) => m.id);
      entry = { at: Date.now(), list: [...new Set(list)].sort() };
    } catch (e) {
      // При сбое оставляем прошлый список, чтобы модели не пропадали
      const closed = isClosed(p, e);
      if (closed) shut(p, e);
      entry = { at: Date.now(), list: closed ? [] : hit?.list || [], error: explain(e), status: e.status, closed };
    }
    if (modelCache.get(p.id)?.promise === promise) modelCache.set(p.id, entry);
    return entry;
  })();
  modelCache.set(p.id, { ...hit, promise });
  // Прошлый список годится, пока новый в пути: недоступный сервис не должен задерживать ответ
  return old ? hit : promise;
}
const soon = (promise, ms = 5000) => { let t; return Promise.race([promise, new Promise((ok) => { t = setTimeout(ok, ms, { list: [] }); })]).finally(() => clearTimeout(t)); };

// ---------- ошибки и паузы ----------
class UpstreamError extends Error {
  constructor(status, body = '', retryAfter = 0) {
    let detail = String(body);
    try {
      const j = JSON.parse(detail);
      const e = Array.isArray(j) ? j[0]?.error : j.error;
      detail = e?.message || (typeof e === 'string' ? e : '') || j.message || j.detail || j.errors?.[0]?.message || detail;
      retryAfter ||= Number(e?.retry_after) || 0;
    } catch { /* не JSON */ }
    super(String(detail).slice(0, 400));
    this.status = status;
    this.retryAfter = retryAfter;
  }
}
// Сборники отдают модели разных хозяев: закрыта может быть одна, а не весь сервис
const MIXED = new Set(['openrouter', 'kilo', 'requesty', 'llm7', 'vercel', 'huggingface', 'custom']);
const isClosed = (p, e) => closedHere(p.base || p.chatUrl || '', e.status, e.message);
const shut = (p, e) => { if (!MIXED.has(p.id)) pauses.set(p.id, { until: Date.now() + 30 * 60_000, reason: explain(e), closed: true }); };
function explain(e) {
  if (e.status && closedHere('', e.status, e.message)) return tr('Не пускает из вашей страны или сети');
  if (e.name === 'TimeoutError' || e.name === 'AbortError') return tr('Сервис не ответил вовремя');
  if (!e.status) return tr('Нет соединения с сервисом');
  const text = {
    400: tr('Сервис не принял запрос'), 401: tr('Ключ не подошёл'), 402: tr('На счёте нет средств'), 403: tr('Доступ запрещён'),
    404: tr('Модель не найдена'), 429: tr('Лимит исчерпан'),
  }[e.status] || (e.status >= 500 ? tr('Сбой на стороне сервиса') : tr`Ошибка ${e.status}`);
  return e.message ? `${text}: ${e.message}` : text;
}

const badKeys = new Set(Object.keys(keys).filter((id) => keys[id].bad)); // ключ отклонён сервисом: не используем, пока его не заменят
const pauses = new Map(readJson('pauses.json', []).filter(([, p]) => p.until > Date.now()));
// Долгие паузы переживают перезапуск: закрытую для вас модель незачем пробовать каждый раз
const keepPauses = () => writeJson('pauses.json', [...pauses].filter(([, p]) => !p.closed && p.until - Date.now() > 600_000)); // 'provider' или 'provider/model' -> {until, reason}
const pauseOf = (pid, model) => {
  if (badKeys.has(pid)) return { until: Infinity, reason: tr('Ключ не подошёл') };
  for (const k of [pid, `${pid}/${model}`]) {
    const c = pauses.get(k);
    if (c && c.until > Date.now()) return c;
    pauses.delete(k);
  }
  return null;
};
const trace = process.env.TRACE ? (...a) => console.log(new Date().toISOString().slice(17, 23), ...a) : () => {};
const silent = new Map(); // сколько раз подряд модель промолчала
function tooSlow(pid, model) {
  const id = `${pid}/${model}`;
  const n = Math.min((silent.get(id) || 0) + 1, 4);
  silent.set(id, n);
  pauses.set(id, { until: Date.now() + [5, 20, 60, 240][n - 1] * 60_000, reason: tr('Долго молчит') });
}
const learn = (id, ms) => { speeds[id] = Math.round(speeds[id] ? speeds[id] * 0.6 + ms * 0.4 : ms); writeJson('speeds.json', speeds); };
function noteSpeed(pid, model, ms) {
  const id = `${pid}/${model}`;
  silent.delete(id);
  learn(id, ms);
}
// Сервисы держат в списках и закрытые модели. Узнали о такой: три дня не показываем
const dead = readJson('dead.json', {});
const isDead = (id) => dead[id] > Date.now();
const bury = (id) => { dead[id] = Date.now() + 3 * 864e5; writeJson('dead.json', dead); };
function pauseAfter(p, model, e) {
  const one = `${p.id}/${model}`;
  if (isClosed(p, e)) { if (MIXED.has(p.id)) pauses.set(one, { until: Date.now() + 6 * 3600_000, reason: explain(e), closed: true }); else shut(p, e); return; }
  if ([403, 404].includes(e.status) && p.kind === 'free') bury(one);
  if (e.status === 401 && keys[p.id]?.key && !badKeys.has(p.id)) {
    badKeys.add(p.id);
    keys[p.id].bad = true;
    saveKeys();
  }
  const rule = {
    401: [p.id, 600], 402: [one, 3600], 403: [one, 86_400], 404: [one, 3600],
    // «Provider returned error» значит, что перегружена одна модель, а не исчерпан ваш лимит
    429: [p.scope === 'model' ? one : p.id, Math.min(Math.max(e.retryAfter || (/provider returned/i.test(e.message) ? 25 : 60), 5), 86_400)],
  }[e.status] || (e.status === 400 ? null : !e.status && e.name !== 'AbortError' && p.kind !== 'local' ? [p.id, 90] : [one, 60]); // не достучались до сервиса: остальные его модели тоже не ответят
  if (rule) { pauses.set(rule[0], { until: Date.now() + rule[1] * 1000, reason: explain(e) }); if (rule[1] > 600) keepPauses(); }
}

const liveQuota = new Map(); // OpenRouter сам сообщает точный остаток
async function refreshOpenRouter() {
  const p = byId.get('openrouter');
  if (!keys.openrouter?.key) return;
  const hit = liveQuota.get('openrouter');
  if (hit && Date.now() - hit.at < 30_000) return;
  try {
    const res = await get(p.verifyUrl, { headers: authHeaders(p), signal: AbortSignal.timeout(6000) });
    const f = res.ok && (await res.json()).data?.free_model_daily_requests;
    if (f?.limit) liveQuota.set('openrouter', { at: Date.now(), used: f.used, limit: f.limit });
  } catch { /* останется собственный счётчик */ }
}
function quotaOf(p, modelCount) {
  const u = currentUsage();
  const today = Object.values(u.d[p.id] || {}).reduce((a, b) => a + b, 0);
  const live = liveQuota.get(p.id);
  if (live && new Date(live.at).toISOString().slice(0, 10) === u.day) return { used: live.used, limit: live.limit, per: 'day', today };
  if (!p.quota) return { today };
  const used = p.quota.per === 'month' ? u.m[p.id] || 0 : today;
  return { used, limit: p.quota.n * (p.quota.scope === 'model' ? Math.max(modelCount, 1) : 1), per: p.quota.per, today };
}
function isSpent(p, model) {
  if (!p.quota) return false;
  if (p.quota.scope === 'model') return (currentUsage().d[p.id]?.[model] || 0) >= p.quota.n;
  const q = quotaOf(p, 1);
  return q.used >= q.limit;
}

// ---------- отправка запроса ----------
const hasOutput = (d) => Boolean(d && (d.content || d.reasoning || d.reasoning_content || d.tool_calls?.length));

// Gemini требует подпись у вызовов инструментов, остальным она мешает.
// Когда задачу посреди работы подхватывает другая модель, подписи подставляем или убираем.
const fitMessages = (p, messages) => (messages.some((m) => m.tool_calls) ? messages.map((m) => (m.tool_calls ? {
  ...m, tool_calls: m.tool_calls.map(({ extra_content: x, ...c }) => (p.id === 'google' ? { ...c, extra_content: x || { google: { thought_signature: 'skip_thought_signature_validator' } } } : c)),
} : m)) : messages);

// Эти сервисы в конце ответа сообщают точный расход токенов
const COUNTS = new Set(['google', 'groq', 'openrouter', 'kilo', 'nvidia', 'cloudflare', 'openai', 'deepseek', 'xai', 'ollama']);

// Возвращает ответ, только когда сервис реально начал отвечать.
// Пока текста нет, запрос можно без потерь передать следующему.
async function callUpstream(p, model, body, firstTokenMs, clientSignal) {
  const ctrl = new AbortController();
  const stop = () => ctrl.abort();
  clientSignal.addEventListener('abort', stop, { once: true });
  const timer = setTimeout(stop, firstTokenMs);
  try {
    const res = await (p.kind === 'local' ? fetch : get)(chatUrl(p), {
      method: 'POST', signal: ctrl.signal,
      headers: { 'content-type': 'application/json', ...authHeaders(p) },
      // Локальные модели на домашнем железе рассуждают слишком долго, просим отвечать сразу
      body: JSON.stringify({ ...(body.stream && COUNTS.has(p.id) && { stream_options: { include_usage: true } }), ...(p.id === 'ollama' && { reasoning_effort: /gpt-oss/.test(model) ? 'low' : 'none' }), ...body, model, messages: fitMessages(p, body.messages) }),
    });
    if (!res.ok) throw new UpstreamError(res.status, await res.text(), Number(res.headers.get('retry-after')) || 0);

    if (!body.stream || !/event-stream/.test(res.headers.get('content-type') || '')) {
      const text = await res.text();
      let json;
      try { json = JSON.parse(text); } catch { throw new UpstreamError(502, tr('Непонятный ответ')); }
      if (json.error) throw new UpstreamError(Number(json.error.code) || 502, text);
      const msg = json.choices?.[0]?.message;
      if (!hasOutput(msg)) throw new UpstreamError(502, tr('Пустой ответ'));
      if (!body.stream) return { json: text };
      const chunk = { ...json, object: 'chat.completion.chunk', choices: [{ index: 0, delta: msg, finish_reason: 'stop' }] };
      return { head: [Buffer.from(`data: ${JSON.stringify(chunk)}\n\ndata: [DONE]\n\n`)] };
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    const head = [];
    let pending = '';
    for (;;) {
      const { done, value } = await reader.read();
      if (done) throw new UpstreamError(502, tr('Пустой ответ'));
      head.push(Buffer.from(value));
      pending += decoder.decode(value, { stream: true });
      const lines = pending.split('\n');
      pending = lines.pop();
      for (const line of lines) {
        if (!line.startsWith('data:')) continue;
        let j;
        try { j = JSON.parse(line.slice(5)); } catch { continue; }
        if (j.error) { stop(); throw new UpstreamError(Number(j.error.code) || 502, JSON.stringify(j)); }
        if (hasOutput(j.choices?.[0]?.delta)) return { head, reader };
      }
    }
  } finally { clearTimeout(timer); }
}

async function autoCandidates(order) {
  const lists = new Map();
  await Promise.all([...new Set(order.map(([id]) => id))].map(async (id) => lists.set(id, (await soon(getModels(byId.get(id)))).list)));
  const seen = new Set();
  const out = [];
  for (const [id, re] of order) {
    const model = lists.get(id).find((m) => re.test(m) && !seen.has(`${id}/${m}`));
    if (!model) continue;
    seen.add(`${id}/${model}`);
    out.push([byId.get(id), model]);
  }
  return out;
}

// Спрашивает по очереди. Отказ - сразу следующий, молчание - следующий параллельно.
// Среди равных побеждает тот, кто первым начал отвечать. Если первой успела модель заметно слабее,
// её ответ придерживаем: у сильной есть ещё hold мс. Первые cut в очереди сильные, остальные подключаются, когда те не справились
function race(queue, body, firstTokenMs, gone, wait = AUTO_WAIT, { cut = queue.length, hold = 0, extra = 0, onHold = () => {}, impatient = false } = {}) {
  return new Promise((resolve) => {
    const live = new Map();
    const started = [];
    const skipped = [];
    let i = 0;
    let done = false;
    let last;
    let timer;
    const evicted = new Set();
    // Если не достучались ни до кого, виноваты не модели, а связь: паузы за это снимаем
    const lost = new Map(); let reached = false;
    const offline = () => { if (reached) return 0; for (const [one, pid] of lost) { pauses.delete(one); if (!pauses.get(pid)?.closed) pauses.delete(pid); } return new Set(lost.values()).size; }; // сколько сервисов не ответило
    // Молчание короче десяти секунд ещё не приговор: просто запоминаем темп
    const lag = (p, model, since) => { const ms = Date.now() - since; if (ms >= Math.max(wait, hold, Math.min(10_000, wait * 2.4))) tooSlow(p.id, model); learn(`${body.tools ? 'step:' : ''}${p.id}/${model}`, ms >= 10_000 ? 30_000 : ms + 2500); };
    const start = Date.now();
    let held = null; let holdTimer;
    const stronger = (power) => [...live.values()].filter((x) => x[3] > power * 1.15);
    const drop = (e) => { e.ctrl.abort(); countRequest(e.p.id, e.model); skipped.push(e.p.id); };
    const win = ({ ctrl, out, p, model, took, power }) => {
      done = true;
      trace('победил', `${p.id}/${model}`, took);
      if (p.kind !== 'local') reached = true;
      if ([...lost.values()].includes(p.id)) pauses.delete(p.id); // сервис жив, оборвался только один запрос
      offline(); // ответила модель на компьютере, а до сети не достучались
      clearTimeout(timer); clearTimeout(holdTimer);
      if (body.stream) noteSpeed(p.id, model, took);
      for (const [c, [lp, lm, since]] of live) {
        c.abort();
        countRequest(lp.id, lm);
        skipped.push(lp.id);
        lag(lp, lm, since);
      }
      resolve({ out, p, model, skipped, took, weak: queue.findIndex((q) => q[0] === p && q[1] === model) >= cut, power });
    };
    // Чем больше разница в силе, тем дольше есть смысл подождать
    const settle = () => {
      clearTimeout(holdTimer);
      if (done || !held) return;
      const left = Math.max(0, ...stronger(held.power).map((x) => { const gap = Math.min(1, (1 - held.power / x[3]) / 0.4); return Math.min(x[2] + hold * gap, held.at + extra * gap) - Date.now(); }));
      if (left < 5) return win(held);
      if (left > 2500) onHold();
      holdTimer = setTimeout(settle, left);
    };
    const next = () => {
      clearTimeout(timer);
      if (done) return;
      if (held) return settle();
      while (i < queue.length && queue.length > 1 && pauseOf(queue[i][0].id, queue[i][1])) i++;
      const later = (ms) => { timer = setTimeout(next, ms); };
      if (live.size && i < queue.length && i >= cut && Date.now() - start < hold) return later(hold - (Date.now() - start));
      if (live.size >= 3 && i < queue.length) {
        // Трое молчат: самый старый уступает место, очередь не стоит
        const [old, [p, model, since]] = live.entries().next().value;
        if (Date.now() - since < hold / 2) return later(hold / 2 - (Date.now() - since));
        evicted.add(old); live.delete(old); old.abort();
        countRequest(p.id, model); skipped.push(p.id); lag(p, model, since);
      }
      if (i >= queue.length) {
        if (!live.size) { done = true; resolve({ skipped, last, net: offline() }); }
        return;
      }
      const [p, model, power = 0] = queue[i++];
      const ctrl = new AbortController();
      started.push(ctrl);
      const began = Date.now();
      live.set(ctrl, [p, model, began, power]);
      trace('старт', `${p.id}/${model}`, body.tools ? 'с инструментами' : '');
      callUpstream(p, model, body, p.kind === 'local' ? 240_000 : firstTokenMs, ctrl.signal).then((out) => {
        if (done || evicted.has(ctrl)) return;
        live.delete(ctrl);
        const mine = { ctrl, out, p, model, power, at: Date.now(), took: Date.now() - began };
        trace('начал отвечать', `${p.id}/${model}`, mine.took);
        if (held && held.power >= power) drop(mine); else { if (held) { mine.at = held.at; drop(held); } held = mine; }
        settle();
      }, (e) => {
        if (evicted.has(ctrl)) return;
        live.delete(ctrl);
        if (done) return;
        trace('отказ', `${p.id}/${model}`, Date.now() - began, e.status || e.name, e.message.slice(0, 140));
        pauseAfter(p, model, e);
        if (e.status) reached = true; else if (p.kind !== 'local' && e.name !== 'AbortError') lost.set(`${p.id}/${model}`, p.id);
        if (e.name === 'AbortError') learn(`${body.tools ? 'step:' : ''}${p.id}/${model}`, 30_000);
        skipped.push(p.id);
        last = [p, e];
        next();
      });
      timer = setTimeout(next, wait);
    };
    gone.addEventListener('abort', () => {
      // Из команды убрали за молчание: запоминаем, чтобы в следующий раз не звать её первой
      if (impatient && !done) for (const [p, model, since] of live.values()) if (Date.now() - since > 10_000) lag(p, model, since);
      done = true;
      clearTimeout(timer); clearTimeout(holdTimer);
      for (const c of started) c.abort();
      offline();
      resolve({ skipped });
    }, { once: true });
    next();
  });
}

// ---------- модели по задачам ----------
const scoreCache = { get: () => readJson('scores.json', null), set: (v) => writeJson('scores.json', v) };
const WEAK_SOURCES = ['ovh', 'llm7'];
async function families() {
  const scoreMap = await loadScores(scoreCache);
  const map = new Map();
  await Promise.all(PROVIDERS.filter((p) => p.kind !== 'own' && !badKeys.has(p.id)).map(async (p) => {
    for (const model of (await soon(getModels(p))).list) {
      const key = familyKey(model);
      if (/^(free|openai|toolcall|gemini-flash|gemini-flash-lite|glm|flint|gemini-omni.*)$/.test(key)) continue; // это не модели, а переадресации
      const f = map.get(key) || map.set(key, { key, ...describe(key, scoreMap), local: true, sources: [] }).get(key);
      const id = `${p.id}/${model}`;
      if (isDead(id)) continue;
      f.local &&= p.kind === 'local';
      f.sources.push({ id, provider: p.id, ms: speeds[id] || 0, paused: Boolean(pauseOf(p.id, model)) || isSpent(p, model) });
    }
  }));
  for (const f of map.values()) {
    if (!f.sources.length) { map.delete(f.key); continue; }
    f.sources.sort((a, b) => a.paused - b.paused || WEAK_SOURCES.includes(a.provider) - WEAK_SOURCES.includes(b.provider) || (a.ms || 1500) - (b.ms || 1500));
    const known = f.sources.filter((s) => s.ms && !s.paused);
    const steps = f.sources.map((s) => speeds[`step:${s.id}`]).filter(Boolean);
    f.stepMs = steps.length ? Math.min(...steps) : 0;
    f.ms = known.length ? Math.min(...known.map((s) => s.ms)) : 0;
    f.busy = f.sources.every((s) => s.paused);
  }
  return [...map.values()].sort((a, b) => b.mind - a.mind || a.key.localeCompare(b.key));
}
// Насколько модели можно доверить ход: проверенная и быстрая 1, неизвестная 0.75, молчащая почти 0
const calm = (ms, power = 1) => (!ms ? 0.75 : ms > 15_000 ? 0.05 : 1 / (1 + Math.max(0, ms - 1500) / 14_000)) ** power;
const TASKS = {
  best: (f) => (f.mind ? f.mind * calm(f.ms) : 0),
  code: (f) => (f.code ? (f.code - 1000 + f.mind) * calm(f.ms) : 0),
  fast: (f) => (f.ms && f.ms < 1500 && f.mind ? 3000 - f.ms + f.mind * 40 : 0),
  photo: (f) => (f.sees && f.mind ? f.mind * calm(f.ms) : 0),
  // Агент делает десятки шагов, поэтому секунда на шаг для него важнее лишнего балла
  agent: (f) => (f.code ? (f.code - 1000 + f.mind * 6) * calm(f.stepMs || f.ms, 1.6) : 0),
  // На экране важнее всего темп: каждый ход виден человеку
  screen: (f) => (f.sees && f.mind > 8 ? (f.mind + 25) * calm(f.stepMs || f.ms, 2.6) : 0),
};
// Сила для задачи без поправки на скорость: по ней решаем, кто заметно слабее
const POWER = {
  best: (f) => f.mind, fast: (f) => f.mind, photo: (f) => (f.sees ? f.mind : 0),
  code: (f) => (f.code ? f.code - 1000 + f.mind : 0), agent: (f) => (f.code ? f.code - 1000 + f.mind * 6 : 0),
  screen: (f) => (f.sees && f.mind ? f.mind + 25 : 0),
};
const toQueue = (sources) => sources.map((s) => [byId.get(s.provider), s.id.slice(s.provider.length + 1)]);
// Сначала сильнейшие для этой задачи, затем проверенный запасной список
async function queueFor(task, { count = 6, tools = false, sees = false, floor = 0.2, level = 2 } = {}) {
  const all = await families();
  const fits = (f) => (!tools || f.tools !== false) && (!sees || f.sees);
  // На пустяк отвечает умная из шустрых. Непроверенным без нужды не доверяем: они часто молчат
  const pace = (f) => (!['best', 'photo'].includes(task) || level === 2 ? 1 : level ? (f.ms ? 1 : 0.67) : f.ms ? 1 / (1 + f.ms / 1500) : 0.25);
  const value = (f) => TASKS[task](f) * pace(f);
  const list = all.filter((f) => !f.local && fits(f) && TASKS[task](f) > 0).sort((a, b) => value(b) - value(a)).slice(0, count);
  const main = toQueue(list.flatMap((f) => f.sources.filter((s) => !WEAK_SOURCES.includes(s.provider)).slice(0, 2)));
  const known = new Map(all.flatMap((f) => f.sources.map((s) => [s.id, f])));
  const spare = (await autoCandidates(sees || ['photo', 'screen'].includes(task) ? AUTO_VISION : AUTO)).filter(([p, m]) => { const f = known.get(`${p.id}/${m}`); return !f || fits(f); });
  // Мерка: лучшая из тех, что реально доступны сегодня. Закрытые и исчерпанные до завтра не считаем
  const usable = (f) => f.sources.some((s) => { const [p, m] = toQueue([s])[0]; const rest = pauseOf(p.id, m); return !isSpent(p, m) && !rest?.closed && !(rest?.until - Date.now() > 3600_000); });
  const top = Math.max(0, ...all.filter((f) => !f.local && fits(f) && TASKS[task](f) > 0 && usable(f)).map(POWER[task]));
  const seen = new Set();
  const line = [...main, ...spare].filter(([p, m]) => { const id = `${p.id}/${m}`; return !seen.has(id) && seen.add(id); })
    .map(([p, m]) => { const f = known.get(`${p.id}/${m}`); const power = Math.max(0, (f && POWER[task](f)) || 0); return [p, m, power, !top || power >= top * floor]; });
  // Слабые идут в конец, и среди них первыми те, кто посильнее
  return [...line.filter((q) => q[3]), ...line.filter((q) => !q[3]).sort((a, b) => b[2] - a[2])];
}
const isFree = ([p, m]) => !pauseOf(p.id, m) && !isSpent(p, m);
const seesImage = (messages) => messages.some((m) => Array.isArray(m.content) && m.content.some((c) => c.type === 'image_url'));

// Кто может ответить на этот запрос, по порядку. Занятые и исчерпанные тоже в списке: вызывающий решает, ждать ли их
async function pick(wanted, { image = false, need = '', tools = false, level = 1, code = false } = {}) {
  if (wanted.startsWith('family/')) {
    const f = (await families()).find((x) => x.key === wanted.slice(7));
    if (!f) throw Object.assign(new Error(tr('Эта модель больше не доступна. Выберите другую')), { http: 400 });
    return toQueue(f.sources);
  }
  if (wanted === 'auto' || wanted.startsWith('auto/')) {
    const task = need || (image ? 'photo' : wanted.slice(5) || (code && level === 2 ? 'code' : 'best'));
    if (!TASKS[task]) throw Object.assign(new Error(tr`Неизвестная задача: ${task}`), { http: 400 });
    return queueFor(task, { count: tools ? 14 : 8, tools, sees: image, level, floor: task === 'screen' ? 0.2 : Math.max(RULES[level].floor, task === 'fast' ? 0.4 : 0) });
  }
  const at = wanted.indexOf('/');
  const p = byId.get(wanted.slice(0, at));
  const model = wanted.slice(at + 1);
  if (at < 1 || !p) throw Object.assign(new Error(tr`Неизвестная модель: ${wanted}`), { http: 400 });
  if (!isReady(p)) throw Object.assign(new Error(tr`Для ${p.name} не добавлен ключ`), { http: 401 });
  // Не даём бесплатному источнику уйти на платную модель
  if (p.kind === 'free' && !(await getModels(p)).list.includes(model)) throw Object.assign(new Error(tr`Модели ${model} нет среди бесплатных у ${p.name}`), { http: 400 });
  return [[p, model]];
}

// Собирает потоковый ответ: текст, размышления, вызовы инструментов
async function readAnswer(out, onText = () => {}, onThink = () => {}, onTool = () => {}) {
  if (out.json) { const j = JSON.parse(out.json); const m = j.choices[0].message; onText(m.content || ''); return { message: m, usage: j.usage }; }
  const dec = new TextDecoder();
  const calls = [];
  let buf = ''; let raw = ''; let usage; let shown = 0; let mused = 0; let error = '';
  const say = () => {
    // Некоторые модели пишут размышления прямо в ответ
    const t = raw.match(/^\s*<(?:think|thought)>([\s\S]*?)(?:<\/(?:think|thought)>([\s\S]*)|$)/);
    if (!t && /^\s*<\w{0,7}$/.test(raw)) return;
    const text = t ? (t[2] || '').trimStart() : raw;
    if (t && t[1].length > mused) { onThink(t[1].slice(mused)); mused = t[1].length; }
    if (text.length > shown) { onText(text.slice(shown)); shown = text.length; }
    return text;
  };
  const take = (chunk) => {
    buf += dec.decode(chunk, { stream: true });
    const lines = buf.split('\n');
    buf = lines.pop();
    for (const line of lines) {
      if (!line.startsWith('data:')) continue;
      let j;
      try { j = JSON.parse(line.slice(5)); } catch { continue; }
      if (j.error) { error = j.error.message || tr('Ответ оборвался'); continue; }
      if (j.usage) usage = j.usage;
      const d = j.choices?.[0]?.delta;
      if (!d) continue;
      if (d.reasoning || d.reasoning_content) onThink(d.reasoning || d.reasoning_content);
      if (typeof d.content === 'string' && d.content) { raw += d.content; say(); }
      if (d.tool_calls?.length) onTool(calls.at(-1)?.function.name || d.tool_calls[0].function?.name || '', calls.reduce((a, c) => a + c.function.arguments.length, 0));
      for (const c of d.tool_calls || []) {
        // Обычно куски одного вызова связаны номером, но некоторые сервисы присылают вызов целиком и без номера
        const old = c.index !== undefined ? calls.find((x) => x.index === c.index && (!c.id || !x.id || x.id === c.id)) : c.id ? calls.find((x) => x.id === c.id) : c.function?.name ? null : calls.at(-1);
        if (old) { if (c.function?.arguments) old.function.arguments += c.function.arguments; if (c.function?.name && !old.function.name) old.function.name = c.function.name; if (c.extra_content) old.extra_content = c.extra_content; } else calls.push({ index: c.index, id: c.id || `call_${calls.length}_${Date.now()}`, type: 'function', function: { name: c.function?.name || '', arguments: c.function?.arguments || '' }, ...(c.extra_content && { extra_content: c.extra_content }) });
      }
    }
  };
  for (const b of out.head) take(b);
  while (out.reader) {
    let timer;
    // Начала и замолчала: не ждём вечно, работу подхватит другая
    const quiet = new Promise((_, no) => { timer = setTimeout(() => no(new UpstreamError(504, tr('Модель замолчала посреди ответа'))), 25_000); });
    try { const { done, value } = await Promise.race([out.reader.read(), quiet]); if (done) break; take(value); } catch (e) { out.reader.cancel().catch(() => {}); throw e; } finally { clearTimeout(timer); }
  }
  if (buf) take(Buffer.from('\n'));
  if (error && !raw && !calls.length) throw new UpstreamError(502, error);
  const text = say() ?? raw;
  return { message: { role: 'assistant', content: text, ...(calls.length && { tool_calls: calls.map(({ index, ...c }) => c) }) }, usage };
}

// Один ход разговора. Если все заняты ненадолго, ждём и пробуем снова, а не сдаёмся
// Многие маленькие и новые модели не умеют вызывать инструменты. Выбрали такую сами: просто разговариваем
const noTools = new Set();
const plainTalk = (messages) => messages.filter((m) => m.content || m.role !== 'assistant').map((m, i) => {
  if (m.role === 'tool') return { role: 'user', content: `(Result of an earlier step)\n${m.content}` };
  const { tool_calls, ...rest } = m;
  return i === 0 && m.role === 'system' ? { ...rest, content: `${m.content}\n\nIn this chat you have no tools at all. Never mention or imitate tool calls, answer with plain text from your own knowledge.` } : rest;
});
async function think({ messages, retry, small, onNote = () => {}, tools = [], model = 'auto', need = '', prefer = '', avoid = '', other = '', lane = null, deep = false, chat: chatId = '', kind = 'chat', signal, onText, onThink, onTool, onReset = () => {}, onWait = () => {} }) {
  const id = ([p, m]) => `${p.id}/${m}`;
  let last; let nets = 0;
  const own = !/^auto/.test(model);
  const bare = () => { tools = []; messages = plainTalk(messages); const r = retry; const s = small; retry = r && (() => plainTalk(r())); small = s && (() => plainTalk(s())); };
  if (own && noTools.has(model)) bare();
  const asked = judge(messages);
  // Работа с файлами всегда серьёзна. Когда просили «Быстро», ждём на ступень меньше
  const level = deep || need === 'agent' ? 2 : Math.max(0, asked.level - (model === 'auto/fast' ? 1 : 0));
  let patient = !own && level === 2;
  for (let attempt = 0; attempt < 5; attempt++) {
    let net = 0;
    const all = lane ? lane.map(([x, power]) => [byId.get(x.slice(0, x.indexOf('/'))), x.slice(x.indexOf('/') + 1), power]).filter(([p]) => p) : await pick(model, { image: seesImage(messages), need, tools: tools.length > 0, level, code: asked.code });
    let queue = all.filter(isFree);
    // Человек сам выбрал модель: один раз пробуем, даже если она недавно ошиблась
    if (own && !attempt && !queue.length) queue = all.filter(([p, m]) => !isSpent(p, m)).sort((x, y) => pauseOf(x[0].id, x[1]).until - pauseOf(y[0].id, y[1]).until).slice(0, 1);
    // Удачную модель держим до конца работы: она уже в курсе дела
    const best = Math.max(0, ...queue.map((q) => q[2] || 0));
    // Но если она подменяла сильную, а та освободилась, возвращаемся к сильной
    const dear = [].concat(prefer).find((x) => queue.some((q) => id(q) === x));
    if (dear && !(queue.find((q) => id(q) === dear)[2] < best * 0.75)) queue = [...queue.filter((q) => id(q) === dear), ...queue.filter((q) => id(q) !== dear)];
    // Проверять должна другая модель, иначе она повторит свою же ошибку
    if (avoid) { const same = familyKey(avoid); queue = [...queue.filter((q) => familyKey(q[1]) !== same), ...queue.filter((q) => familyKey(q[1]) === same)]; }
    // Просили ответить заново: начинаем с другой, но только из сильных
    if (other) { const same = familyKey(other); const good = queue.filter((q) => q[3] !== false); queue = [...good.filter((q) => familyKey(q[1]) !== same), ...good.filter((q) => familyKey(q[1]) === same), ...queue.filter((q) => q[3] === false)]; }
    const cut = avoid ? queue.length : queue.filter((q) => q[3] !== false).length;
    // Сложная задача, а сильные отдыхают последние секунды: лучше подождать, чем отдать её слабой
    if (patient && queue.length && !cut) {
      const free = Math.min(...all.filter((q) => q[3] !== false && !isSpent(q[0], q[1])).map(([p, m]) => pauseOf(p.id, m)?.until ?? 0));
      const s = Math.ceil((free - Date.now()) / 1000);
      patient = false;
      if (s <= 20) {
        onWait(Math.max(1, s));
        await new Promise((ok) => { const t = setTimeout(ok, Math.max(1, s) * 1000); signal.addEventListener('abort', () => { clearTimeout(t); ok(); }, { once: true }); });
        if (signal.aborted) throw new Error(tr('Остановлено'));
        attempt--;
        continue;
      }
    }
    if (queue.length) {
      const began = Date.now();
      if (queue[0][0].kind === 'local') {
        // У моделей на компьютере память короче, а первый запуск долгий: предупреждаем
        if (small) { messages = small(); small = null; }
        const loaded = await fetch('http://127.0.0.1:11434/api/ps', { signal: AbortSignal.timeout(1500) }).then((r) => r.json()).then((j) => j.models?.some((m) => m.name === queue[0][1])).catch(() => true);
        if (!loaded) onNote(tr('Загружаем модель в память. В первый раз это занимает до двух минут, дальше быстро'));
      }
      const { out, p, model: name, last: failed, net: down, weak } = await race(queue, { messages, stream: true, ...(tools.length && { tools, tool_choice: 'auto' }) }, 60_000, signal, need === 'screen' ? 3500 : lane ? AUTO_WAIT * 2 : AUTO_WAIT, { impatient: Boolean(lane), cut, hold: own || need === 'screen' ? 0 : AUTO_WAIT * RULES[level].hold, extra: AUTO_WAIT * RULES[level].extra, onHold: () => onNote(tr('Быстрый ответ уже есть, но он от модели попроще. Ещё немного ждём сильную')) });
      if (signal.aborted) throw new Error(tr('Остановлено'));
      if (out) {
        let got;
        try { got = await readAnswer(out, onText, onThink, onTool); } catch (e) { if (signal.aborted) throw new Error(tr('Остановлено')); trace('обрыв', id([p, name]), e.message); if (attempt < 4) { onReset(); last = [p, e]; tooSlow(p.id, name); continue; } throw new Error(tr('Связь оборвалась посреди ответа')); }
        const ms = Date.now() - began;
        trace('ответ готов', id([p, name]), ms, 'символов', got.message.content.length, 'вызовов', got.message.tool_calls?.length || 0, JSON.stringify(got.usage || {}).slice(0, 160));
        countRequest(p.id, name);
        pauses.delete(id([p, name]));
        if (p.id === 'openrouter') { const l = liveQuota.get('openrouter'); if (l) l.at = 0; }
        const tokens = spend.add({ provider: p.id, model: name, kind, chat: chatId, usage: got.usage, input: [messages, tools], output: got.message });
        // Длинный ответ не делает модель медленной: судим по темпу
        if (tools.length) learn(`step:${id([p, name])}`, ms / Math.max(1, tokens.out / 350));
        return { message: got.message, via: id([p, name]), ms, tokens, weak: Boolean(weak && level) };
      }
      last = failed; net = down || 0;
      if (own && last && isClosed(...last)) break;
      if (own && tools.length && [400, 404, 422, 500].includes(last?.[1]?.status) && /tool|function.?call/i.test(last[1].message)) { noTools.add(model); for (const [p, m] of all) pauses.delete(id([p, m])); bare(); continue; }
      if (retry && [400, 413].includes(last?.[1]?.status)) { messages = retry(); retry = null; continue; }
    }
    // У каждой в команде свой короткий список: не вышло, значит, обойдутся без неё
    if (lane && (net || !all.some(isFree))) break;
    if (net || !all.length) {
      if (++nets > 45) throw new Error(tr('Нет связи с интернетом. Проверьте подключение и нажмите «Повторить».'));
      onWait(2, all.length ? net : 2);
      await new Promise((ok) => { const t = setTimeout(ok, 2000); signal.addEventListener('abort', () => { clearTimeout(t); ok(); }, { once: true }); });
      if (signal.aborted) throw new Error(tr('Остановлено'));
      attempt--;
      continue;
    }
    // Выбранная вручную модель закрыта или запрос ей не подходит: ждать нечего
    if (own && [400, 401, 402, 403, 404, 422].includes(last?.[1]?.status)) break;
    const soon = Math.min(...all.map(([p, m]) => (isSpent(p, m) ? Infinity : pauseOf(p.id, m)?.until ?? Date.now() + 5000)));
    const seconds = Math.ceil((soon - Date.now()) / 1000);
    if (attempt === 4 || !(seconds <= 90)) break;
    onWait(Math.max(2, seconds));
    await new Promise((ok) => { const t = setTimeout(ok, Math.max(2, seconds) * 1000); signal.addEventListener('abort', () => { clearTimeout(t); ok(); }, { once: true }); });
    if (signal.aborted) throw new Error(tr('Остановлено'));
  }
  if (own && last && isClosed(...last)) throw new Error(tr`${last[0].name} не пускает из вашей страны или сети. Включите VPN или укажите прокси: «Настройки», вкладка «Доступ». Либо переключитесь на «Авто»: ответит модель, которая открывается.`);
  throw new Error(`${own ? tr('Выбранная модель сейчас не отвечает. Переключитесь на «Авто» или подождите.') : tr('Все подключённые модели сейчас заняты. Подождите пару минут или добавьте ещё один бесплатный ключ в «Настройках».')}${last ? tr` Последней отказала ${last[0].name}: ${explain(last[1])}` : ''}`);
}

// Команда для режима «Вместе»: сильные модели разных создателей, по возможности на разных сервисах.
const MAKER = { gemma: 'gemini', codestral: 'mistral', ministral: 'mistral', magistral: 'mistral', devstral: 'mistral', aya: 'command', muse: 'llama', qwq: 'qwen' };
const makerOf = (key) => { const w = /^[a-z]+/.exec(key)?.[0] || key; return MAKER[w] || w; };
async function crew({ image = false, messages = [], lead = 'auto', size = 3 }) {
  const asked = judge(messages);
  const own = /^auto/.test(lead) ? '' : familyKey(lead.replace(/^family\//, ''));
  const need = size - (own ? 1 : 0);
  const mine = own && makerOf(own);
  // У каждого создателя одно место: нужны разные взгляды, а не близнецы. Внутри места его модели по силе
  const line = (await queueFor(image ? 'photo' : asked.code ? 'code' : 'best', { count: 20, tools: true, sees: image, floor: RULES[1].floor })).filter((q) => q[3] !== false && q[2] > 0 && q[0].kind !== 'local' && isFree(q));
  const makers = new Map();
  for (const [p, m, power] of line) { const who = makerOf(familyKey(m)); if (who !== mine) makers.set(who, [...(makers.get(who) || []), [`${p.id}/${m}`, power]]); }
  const top = Math.max(0, ...line.map((q) => q[2]));
  const groups = [...makers.values()]; const members = []; const places = new Set();
  const place = (g) => g[0][0].split('/')[0]; const strong = (g) => g[0][1] >= top * RULES[2].floor;
  // Сначала сильнейшие и с разных сервисов, чтобы трое разом не упёрлись в один минутный лимит
  for (const fits of [(g) => strong(g) && !places.has(place(g)), strong, () => true]) for (const g of groups) if (members.length < need && !members.includes(g) && fits(g)) { places.add(place(g)); members.push(g); }
  // Остальные ждут на скамейке: заменят того, кто откажет или замолчит
  return { members: [...(own ? [{ model: lead }] : []), ...members.sort((x, y) => y[0][1] - x[0][1]).map((lane) => ({ lane: lane.slice(0, 4) }))], bench: groups.filter((g) => !members.includes(g)).map((g) => g.slice(0, 3)) };
}

async function chat(req, res) {
  const body = await readBody(req);
  if (!Array.isArray(body.messages) || !body.messages.length) return sendError(res, 400, tr('Нет сообщений'));
  const wanted = String(body.model || 'auto');
  const isAuto = /^(auto$|auto\/|family\/)/.test(wanted);
  const { level, code } = judge(body.messages);
  const all = await pick(wanted, { image: seesImage(body.messages), tools: Boolean(body.tools?.length), level, code });
  const queue = !isAuto || (wanted.startsWith('family/') && !all.some(isFree)) ? all.slice(0, 1) : all.filter(isFree);
  if (!queue.length) return sendError(res, 429, tr('Все бесплатные источники сейчас на паузе. Подождите минуту или добавьте ещё один ключ.'));

  const gone = new AbortController();
  res.on('close', () => gone.abort());
  const { out, p: winner, model, skipped, last } = await race(queue, body, isAuto ? 45_000 : 120_000, gone.signal, AUTO_WAIT, { cut: queue.filter((q) => q[3] !== false).length, hold: wanted.startsWith('auto') ? AUTO_WAIT * RULES[level].hold : 0, extra: AUTO_WAIT * RULES[level].extra });
  if (gone.signal.aborted) return;
  if (out) {
    countRequest(winner.id, model);
    pauses.delete(`${winner.id}/${model}`);
    if (winner.id === 'openrouter') { const l = liveQuota.get('openrouter'); if (l) l.at = 0; }
    const headers = { 'x-routed-via': encodeURIComponent(`${winner.id}/${model}`), 'x-skipped': skipped.join(','), 'cache-control': 'no-store' };
    const kind = String(req.headers['x-rafferty'] || 'api').slice(0, 12);
    if (out.json) { const j = JSON.parse(out.json); spend.add({ provider: winner.id, model, kind, usage: j.usage, input: body.messages, output: j.choices?.[0]?.message }); res.writeHead(200, { ...headers, 'content-type': 'application/json; charset=utf-8' }); return res.end(out.json); }
    let seenText = '';
    const note = (b) => { if (seenText.length < 3_000_000) seenText += Buffer.from(b).toString('utf8'); };
    res.writeHead(200, { ...headers, 'content-type': 'text/event-stream; charset=utf-8' });
    for (const b of out.head) { note(b); res.write(b); }
    try {
      while (out.reader) {
        const { done, value } = await out.reader.read();
        if (done) break;
        note(value);
        res.write(value);
      }
    } catch {
      if (!gone.signal.aborted) res.write(`data: ${JSON.stringify({ error: { message: tr('Связь оборвалась, ответ неполный') } })}\n\n`);
    }
    const lines = seenText.split('\n').filter((l) => l.startsWith('data: {')).map((l) => { try { return JSON.parse(l.slice(6)); } catch { return {}; } });
    spend.add({ provider: winner.id, model, kind, usage: lines.findLast((j) => j.usage)?.usage, input: body.messages, output: lines.map((j) => j.choices?.[0]?.delta?.content || '').join('') });
    return res.end();
  }
  const [p, e] = last;
  sendError(res, e.status >= 400 && e.status < 500 ? e.status : 502, isAuto
    ? tr`Ни один бесплатный источник не ответил (попыток: ${skipped.length}). Последний: ${p.name}. ${explain(e)}`
    : `${p.name}. ${explain(e)}`);
}

// ---------- картинки ----------
// Онлайн-рисовалки плохо понимают русский, поэтому описание сначала переводим
async function translate(text) {
  if (!/[а-яё]/i.test(text)) return text;
  const queue = (await autoCandidates(AUTO)).filter(([p, m]) => !pauseOf(p.id, m) && !isSpent(p, m));
  if (!queue.length) return text;
  const messages = [{ role: 'user', content: `Translate this image description into English. Reply with the translation only.\n\n${text}` }];
  const { out, p, model } = await race(queue, { messages, stream: false }, 30_000, new AbortController().signal);
  if (!out) return text;
  countRequest(p.id, model);
  return String(JSON.parse(out.json).choices[0].message.content || text).trim();
}
const images = createImages({ dataDir: DATA, getKey: (id) => keys[id], translate, readJson, writeJson });

// ---------- голос ----------
// Groq распознаёт речь за секунду. Без ключа или интернета работает Whisper на компьютере
async function hear(wav) {
  if (keys.groq?.key && !badKeys.has('groq')) {
    try {
      const form = new FormData();
      form.set('file', new Blob([wav], { type: 'audio/wav' }), 'voice.wav');
      form.set('model', 'whisper-large-v3-turbo');
      const r = await get('https://api.groq.com/openai/v1/audio/transcriptions', { method: 'POST', headers: authHeaders(byId.get('groq')), body: form, signal: AbortSignal.timeout(20_000) });
      if (r.ok) return (await r.json()).text.trim();
    } catch { /* пробуем на компьютере */ }
  }
  return transcribe(wav);
}

// ---------- API страницы ----------
async function state() {
  await refreshOpenRouter();
  return Promise.all(PROVIDERS.map(async (p) => {
    const ready = isReady(p);
    const m = await getModels(p);
    const pause = badKeys.has(p.id) ? null : pauseOf(p.id, '');
    return {
      id: p.id, name: tr(p.name), kind: p.kind, keyless: Boolean(p.keyless), noKey: Boolean(p.noKey),
      needsAccount: Boolean(p.needsAccount), needsBase: Boolean(p.needsBase),
      ready: ready && !(p.kind === 'local' && m.error), keyUrl: p.keyUrl, limit: tr(p.limit), trains: Boolean(p.trains),
      keyHint: keys[p.id]?.key ? keys[p.id].key.slice(-4) : '', base: p.needsBase ? keys[p.id]?.base || '' : undefined,
      models: m.list, error: badKeys.has(p.id) ? tr('Ключ не подошёл. Замените его.') : ready && p.kind !== 'local' ? m.error || '' : '',
      closed: Boolean(m.closed || pause?.closed), viaProxy: Boolean(p.base && !p.needsBase && viaProxy(p.base)), quota: quotaOf(p, m.list.length), pause: pause ? { until: pause.until, reason: tr(pause.reason) } : null,
    };
  }));
}

const videos = createVideos({ dataDir: DATA, getKey: (id) => keys[id], translate, readJson, writeJson });
const chats = createChats({ dataDir: DATA, readJson, writeJson, think, crew, images, videos, ...(process.env.WORK_ROOT && { workRoot: process.env.WORK_ROOT }) });
export { chats };
const finish = () => { spend.flush(); closeOffline(); };
export { finish };

async function saveKey(req, res, id) {
  const p = byId.get(id);
  if (!p || p.noKey) return sendError(res, 404, tr('Такого источника нет'));
  const forget = () => {
    badKeys.delete(id);
    modelCache.delete(id);
    liveQuota.delete(id);
    for (const k of pauses.keys()) if (k === id || k.startsWith(id + '/')) pauses.delete(k);
  };
  if (req.method === 'DELETE') {
    delete keys[id];
    saveKeys();
    forget();
    return send(res, 200, { ok: true });
  }
  const b = await readBody(req);
  const key = String(b.key || '').trim();
  const next = {};
  if (key || !p.needsBase) {
    if (!/^[\x21-\x7e]{6,600}$/.test(key)) return sendError(res, 400, tr('Это не похоже на ключ: проверьте, что скопировали его целиком и без пробелов'));
    next.key = key;
  }
  if (p.needsAccount) {
    next.account = String(b.account || '').trim();
    if (!/^[a-f0-9]{32}$/i.test(next.account)) return sendError(res, 400, tr('Account ID состоит из 32 символов: цифр и букв a–f'));
  }
  if (p.needsBase) {
    try {
      const u = new URL(String(b.base || '').trim());
      if (!/^https?:$/.test(u.protocol)) throw 0;
      next.base = u.href.replace(/\/+$/, '');
    } catch { return sendError(res, 400, tr('Укажите адрес целиком, например http://127.0.0.1:8080/v1')); }
  }

  const before = keys[id];
  keys[id] = next;
  forget();
  // Проверяем ключ до сохранения. Неверный не сохраняем, прежний возвращаем.
  let bad = '';
  let checked = false;
  let closed = false;
  const look = async (r) => { closed = !r.ok && isClosed(p, new UpstreamError(r.status, await r.text())); if (!closed && (r.status === 401 || r.status === 403)) bad = tr('Ключ не подошёл. Скопируйте его ещё раз целиком.'); checked = r.ok; };
  try {
    if (p.verifyUrl) {
      await look(await get(p.verifyUrl, { headers: authHeaders(p), signal: AbortSignal.timeout(12_000) }));
    } else if (p.verifyModel) {
      await look(await get(chatUrl(p), { method: 'POST', signal: AbortSignal.timeout(15_000), headers: { 'content-type': 'application/json', ...authHeaders(p) }, body: JSON.stringify({ model: p.verifyModel, max_tokens: 1, messages: [{ role: 'user', content: 'hi' }] }) }));
    } else {
      const m = await getModels(p);
      closed = Boolean(m.closed);
      if (closed) { /* ключ тут ни при чём */ } else if (m.status === 401 || m.status === 403 || (m.status === 400 && id === 'google')) bad = tr('Ключ не подошёл. Скопируйте его ещё раз целиком.');
      checked = !m.error && !p.publicModels && !p.models && !p.keyless;
    }
  } catch { /* нет связи: сохраним, проверится при первом запросе */ }
  if (bad) {
    if (before) keys[id] = before; else delete keys[id];
    forget();
    if (before?.bad) badKeys.add(id);
    return sendError(res, 400, bad);
  }
  saveKeys();
  send(res, 200, { ok: true, checked, closed });
}

// ---------- доступ к сервисам ----------
const freshen = () => { modelCache.clear(); for (const [k, v] of pauses) if (v.closed) pauses.delete(k); };
async function saveNet(b) {
  const mode = ['auto', 'own', 'off'].includes(b.mode) ? b.mode : 'auto';
  const next = { mode };
  if (typeof b.url === 'string' && b.url.trim()) {
    const px = parseProxy(b.url);
    if (!px) throw Object.assign(new Error(tr('Не похоже на адрес прокси. Пример: socks5://127.0.0.1:1080 или http://логин:пароль@адрес:порт')), { http: 400 });
    // Не сохраняем то, что не работает
    try { (await openTunnel(px, 'openrouter.ai', 443, 9000)).destroy(); } catch (e) { throw Object.assign(new Error(e.message), { http: 400 }); }
    next.url = px.id.replace(/^socks:/, 'socks5:');
  } else if (b.url === '') next.url = '';
  if (mode === 'own' && !next.url && !keys['my-proxy']?.key) throw Object.assign(new Error(tr('Сначала укажите адрес прокси')), { http: 400 });
  setNet(next); freshen();
}
// Кто открывается, а кто нет. Лимиты не тратим: просим только список моделей
async function probeAll() {
  forgetRoutes(); freshen();
  return Promise.all(PROVIDERS.filter((p) => p.kind === 'free').map(async (p) => {
    const url = p.needsAccount && !isReady(p) ? 'https://api.cloudflare.com/client/v4/user/tokens/verify' : modelsUrl(p);
    const began = Date.now(); let how;
    try {
      const r = await get(url, { headers: authHeaders(p), signal: AbortSignal.timeout(15_000) });
      const text = r.ok ? '' : await r.text(); r.body?.cancel().catch(() => {});
      how = closedHere(url, r.status, new UpstreamError(r.status, text).message) || closedHere(url, r.status, text) ? 'closed' : r.status >= 500 ? 'broken' : viaProxy(url) ? 'proxy' : 'open';
    } catch { how = 'lost'; }
    return { id: p.id, name: p.name, how, ms: Date.now() - began, ready: isReady(p) };
  }));
}

// ---------- HTTP ----------
const send = (res, code, obj) => {
  if (res.headersSent) return res.end();
  res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(obj));
};
const sendError = (res, code, message) => send(res, code, { error: { message, code } });

async function readRaw(req, limit = 20_000_000) {
  const parts = [];
  let size = 0;
  for await (const c of req) {
    size += c.length;
    if (size > limit) throw Object.assign(new Error(tr('Слишком большой запрос')), { http: 413 });
    parts.push(c);
  }
  return Buffer.concat(parts);
}
// С телефона нельзя снять все вопросы разом: каждую команду человек подтверждает
const phoneBody = async (req) => { const b = await readBody(req); if (b.mode === 'all') b.mode = 'ask'; return b; };
async function readBody(req) {
  const raw = await readRaw(req);
  try {
    const j = JSON.parse(raw.toString('utf8'));
    if (j && typeof j === 'object') return j;
  } catch { /* ниже */ }
  throw Object.assign(new Error(tr('Ожидался JSON')), { http: 400 });
}

const FILES = {
  '/': ['index.html', 'text/html'], '/app.js': ['app.js', 'text/javascript'],
  '/md.js': ['md.js', 'text/javascript'], '/chat.js': ['chat.js', 'text/javascript'], '/voice.js': ['voice.js', 'text/javascript'], '/plans.js': ['plans.js', 'text/javascript'], '/screens.css': ['screens.css', 'text/css'], '/pdf.mjs': ['../vendor/pdfjs/pdf.min.mjs', 'text/javascript'], '/pdf.worker.mjs': ['../vendor/pdfjs/pdf.worker.min.mjs', 'text/javascript'], '/qr.mjs': ['../vendor/qr/qrcode.mjs', 'text/javascript'], '/style.css': ['style.css', 'text/css'], '/motion.css': ['motion.css', 'text/css'], '/icon.svg': ['icon.svg', 'image/svg+xml'],
};

// Страницы из интернета не должны тратить ваши лимиты и менять ключи,
// поэтому принимаем запросы только с этого же адреса.
function isForeign(req) {
  if (req.phone) return false; // адрес, ключ и источник уже проверил phone.mjs
  const okHosts = [`localhost:${server.address().port}`, `127.0.0.1:${server.address().port}`];
  if (!okHosts.includes(req.headers.host)) return true;
  const { origin } = req.headers;
  if (origin && !okHosts.some((h) => origin === `http://${h}`)) return true;
  return req.headers['sec-fetch-site'] === 'cross-site' && req.headers['sec-fetch-mode'] !== 'navigate';
}

const handler = async (req, res) => {
  try {
    if (isForeign(req)) return sendError(res, 403, tr('Запрос с чужого адреса отклонён'));
    const { pathname } = new URL(req.url, 'http://localhost');
    if (req.method === 'GET' && FILES[pathname]) {
      const [file, type] = FILES[pathname];
      res.writeHead(200, {
        'content-type': `${type}; charset=utf-8`, 'cache-control': 'no-cache', 'x-content-type-options': 'nosniff',
        'content-security-policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; worker-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
      });
      const body = fs.readFileSync(path.join(ROOT, 'public', file));
      return res.end(pathname === '/' ? pageHtml(body.toString()) : body);
    }
    if (pathname === '/lang.js' && req.method === 'GET') { res.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' }); return res.end(pageScript()); }
    if (pathname === '/api/lang' && req.method === 'POST') { setLang((await readBody(req)).lang); chats.events.emit('lang', lang()); return send(res, 200, { lang: lang() }); }
    if (req.method === 'GET' && pathname === '/api/state') return send(res, 200, await state());
    if (pathname === '/api/net') {
      if (req.phone && req.method !== 'GET') return sendError(res, 403, tr('Прокси меняется только на компьютере'));
      if (req.method === 'POST') await saveNet(await readBody(req));
      return send(res, 200, await netState());
    }
    if (pathname === '/api/net/check' && req.method === 'POST') return send(res, 200, await probeAll());
    if (pathname === '/api/phone') return send(res, 200, req.method === 'POST' ? await phone.set(await readBody(req)) : phone.state());
    if (pathname === '/api/offline' && req.method === 'GET') return send(res, 200, await offlineState());
    if (pathname === '/api/offline' && (req.method === 'POST' || req.method === 'DELETE')) {
      const model = String((await readBody(req)).model || '').trim();
      await (req.method === 'POST' ? pullModel(model) : removeModel(model));
      modelCache.delete('ollama');
      return send(res, 200, { ok: true });
    }
    if (pathname === '/api/offline/place' && req.method === 'POST') { await moveOffline((await readBody(req)).dir); modelCache.delete('ollama'); return send(res, 200, { ok: true }); }
    if (pathname === '/api/doc' && req.method === 'POST') {
      const name = decodeURIComponent(String(req.headers['x-name'] || ''));
      try { return send(res, 200, { text: await readDoc(name, await readRaw(req, 40_000_000)) }); } catch (e) { return send(res, e.http || 400, { error: { message: e.message, scan: Boolean(e.scan) } }); }
    }
    if (pathname === '/api/packs' && req.method === 'POST') {
      const b = await readBody(req);
      await changePack(String(b.id), b.action);
      return send(res, 200, { ok: true });
    }
    if (pathname === '/api/families' && req.method === 'GET') return send(res, 200, await families());
    if (req.method === 'GET' && pathname === '/api/usage') {
      const u = spend.report();
      return send(res, 200, { ...u, chats: u.chats.map((c) => ({ ...c, title: chats.title(c.id) || tr('Удалённый чат') })) });
    }
    if (pathname.startsWith('/preview/') && req.method === 'GET') {
      // Страницы от модели живут отдельно: своих данных программы не видят и в сеть ничего не отправляют
      const page = chats.pageFile(pathname.slice(9));
      if (!page) return sendError(res, 404, tr('Страница не найдена'));
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'content-security-policy': "sandbox allow-scripts allow-modals allow-pointer-lock; default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' https://cdn.jsdelivr.net https://cdnjs.cloudflare.com https://unpkg.com; style-src 'unsafe-inline' https://fonts.googleapis.com https://cdn.jsdelivr.net https://cdnjs.cloudflare.com https://unpkg.com; font-src data: https://fonts.gstatic.com https://cdn.jsdelivr.net; img-src data: blob:; media-src data: blob:; form-action 'none'; base-uri 'none'" });
      return res.end(fs.readFileSync(page));
    }
    const photo = req.method === 'GET' && pathname.startsWith('/attached/') && chats.photoFile(pathname.slice(10));
    if (photo) { res.writeHead(200, { 'content-type': 'image/jpeg', 'cache-control': 'private, max-age=31536000, immutable', 'x-content-type-options': 'nosniff' }); return res.end(fs.readFileSync(photo)); }
    if (await chats.handle(req, res, pathname, { send, readBody: req.phone ? phoneBody : readBody })) return;
    if (pathname === '/api/voice' && req.method === 'POST') return send(res, 200, { text: await hear(await readRaw(req)) });
    if (pathname === '/api/ocr' && req.method === 'POST') {
      // Сканы: страницу-картинку переписывает в текст модель, которая видит
      const { pages = [] } = await readBody(req);
      const list = pages.slice(0, 12).filter((x) => /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(x));
      if (!list.length) return sendError(res, 400, tr('Нет страниц для распознавания'));
      const text = []; const abort = AbortSignal.timeout(240_000);
      const work = async (k) => { for (let i = k; i < list.length; i += 2) text[i] = (await think({ kind: 'scan', signal: abort, messages: [{ role: 'user', content: [{ type: 'text', text: `Transcribe all text on this scanned page exactly, in its original language. Keep headings, lists and tables as Markdown. Write [${tr('неразборчиво')}] where you cannot read. Output only the text.` }, { type: 'image_url', image_url: { url: list[i] } }] }] })).message.content; };
      await Promise.all([work(0), work(1)]);
      return send(res, 200, { text: text.map((t, i) => tr`[Страница ${i + 1} из ${list.length}]\n${t}`).join('\n\n') });
    }
    const made = /^\/made\/([0-9a-f-]{36})\/(\d+)$/.exec(pathname);
    if (made && req.method === 'GET') {
      const f = chats.madeFile(made[1], made[2]);
      if (!f || !fs.existsSync(f.path)) return sendError(res, 404, tr('Файл перенесён или удалён'));
      res.writeHead(200, { 'content-type': 'application/octet-stream', 'content-disposition': `attachment; filename*=UTF-8''${encodeURIComponent(f.name)}`, 'x-content-type-options': 'nosniff' });
      return res.end(fs.readFileSync(f.path));
    }
    const clip = req.method === 'GET' && pathname.startsWith('/videos/') && videos.file(pathname.slice(8));
    if (clip) {
      const { size } = fs.statSync(clip); const m = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || '');
      const from = m ? Number(m[1]) : 0; const to = m && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
      if (from > to) { res.writeHead(416, { 'content-range': `bytes */${size}` }); return res.end(); }
      res.writeHead(m ? 206 : 200, { 'content-type': 'video/mp4', 'accept-ranges': 'bytes', 'content-length': to - from + 1, ...(m && { 'content-range': `bytes ${from}-${to}/${size}` }), 'x-content-type-options': 'nosniff' });
      return fs.createReadStream(clip, { start: from, end: to }).pipe(res);
    }
    if (pathname.startsWith('/api/videos/') && req.method === 'DELETE') return videos.remove(pathname.slice(12)) ? send(res, 200, { ok: true }) : sendError(res, 404, tr('Видео не найдено'));
    if (pathname === '/api/images') {
      if (req.method === 'GET') return send(res, 200, { engines: images.engines(), items: images.list(), videos: videos.list(), canVideo: videos.ready() });
      if (req.method === 'POST') return send(res, 202, images.create(await readBody(req)));
    }
    const im = pathname.match(/^\/api\/images\/([0-9a-f-]{36})$/);
    if (im && req.method === 'GET') { const j = images.get(im[1]); return j ? send(res, 200, j) : sendError(res, 404, tr('Рисунок не найден')); }
    if (im && req.method === 'POST') { images.cancel(im[1]); return send(res, 200, { ok: true }); }
    if (im && req.method === 'DELETE') return images.remove(im[1]) ? send(res, 200, { ok: true }) : sendError(res, 404, tr('Рисунок не найден'));
    const file = req.method === 'GET' && pathname.startsWith('/images/') && images.file(pathname.slice(8));
    if (file) {
      res.writeHead(200, { 'content-type': `image/${path.extname(file).slice(1).replace('jpg', 'jpeg')}`, 'cache-control': 'private, max-age=31536000, immutable', 'x-content-type-options': 'nosniff' });
      return res.end(fs.readFileSync(file));
    }
    const m = pathname.match(/^\/api\/keys\/([a-z0-9]+)$/);
    if (m && (req.method === 'PUT' || req.method === 'DELETE')) return await saveKey(req, res, m[1]);
    if (req.method === 'POST' && pathname === '/v1/chat/completions') return await chat(req, res);
    if (req.method === 'GET' && pathname === '/v1/models') {
      const all = await Promise.all(PROVIDERS.map(async (p) => (await getModels(p)).list.map((id) => ({ id: `${p.id}/${id}`, object: 'model', owned_by: p.id }))));
      return send(res, 200, { object: 'list', data: [{ id: 'auto', object: 'model', owned_by: 'local' }, ...all.flat()] });
    }
    sendError(res, 404, tr('Нет такой страницы'));
  } catch (e) {
    if (!e.http) console.error(e);
    sendError(res, e.http || 500, e.message || tr('Внутренняя ошибка, подробности в окне сервера'));
  }
};
export const server = http.createServer(handler);
export const phone = createPhone({ readJson, writeJson, handler });

// Короткая проверка, кто из сильных сейчас отвечает: по одному крошечному запросу, не чаще раза в шесть часов
async function scout() {
  const seen = readJson('scout.json', {});
  const list = [];
  const all = (await families()).filter((f) => !f.local && f.mind);
  for (const t of ['best', 'agent', 'screen']) for (const f of all.filter((x) => TASKS[t](x) > 0).sort((a, b) => TASKS[t](b) - TASKS[t](a)).slice(0, 7)) for (const x of f.sources.filter((y) => !WEAK_SOURCES.includes(y.provider)).slice(0, 2)) if (!list.includes(x)) list.push(x);
  await Promise.all(list.filter((x) => Date.now() - (seen[x.id] || 0) > 6 * 3600_000 && !x.paused).slice(0, 14).map(async (x) => {
    const p = byId.get(x.provider);
    const model = x.id.slice(p.id.length + 1);
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 9000);
    const began = Date.now();
    seen[x.id] = began;
    countRequest(p.id, model);
    try { await callUpstream(p, model, { stream: true, messages: [{ role: 'user', content: 'Reply with one word: ok' }] }, 9000, ctrl.signal); noteSpeed(p.id, model, Date.now() - began); } catch (e) { trace('проверка', x.id, e.status || e.name); if (e.status) pauseAfter(p, model, e); else { tooSlow(p.id, model); learn(x.id, 30_000); } } finally { clearTimeout(timer); ctrl.abort(); }
    trace('проверка', x.id, Date.now() - began);
  }));
  writeJson('scout.json', seen);
}

// Модели без тестов раз в неделю тихо спрашиваем по одной, чтобы в списке остались только живые
async function sift() {
  const seen = readJson('sift.json', {});
  const list = (await families()).filter((f) => !f.local && !f.mind).flatMap((f) => f.sources).filter((x) => !(Date.now() - seen[x.id] < 7 * 864e5));
  const turn = {}; // чередуем сервисы, чтобы ни одному не досталось подряд
  for (const x of list) x.turn = turn[x.provider] = (turn[x.provider] || 0) + 1;
  for (const x of list.sort((a, b) => a.turn - b.turn)) {
    const p = byId.get(x.provider); const model = x.id.slice(p.id.length + 1);
    if (pauseOf(p.id, model) || isSpent(p, model)) continue;
    const ctrl = new AbortController(); const began = Date.now();
    countRequest(p.id, model);
    try { await callUpstream(p, model, { stream: true, messages: [{ role: 'user', content: 'Reply with one word: ok' }] }, 12_000, ctrl.signal); noteSpeed(p.id, model, Date.now() - began); seen[x.id] = began; } catch (e) {
      if (!e.status) { if (e.name !== 'AbortError') return; } else { if ([400, 403, 404, 410, 422].includes(e.status)) bury(x.id); if (e.status !== 429) seen[x.id] = began; pauseAfter(p, model, e); }
      trace('отсев', x.id, e.status || e.name);
    }
    ctrl.abort();
    writeJson('sift.json', seen);
    await new Promise((ok) => { setTimeout(ok, 1500).unref(); });
  }
}

export function warmUp() {
  setTimeout(() => sift().catch(() => {}), 20_000).unref();
  setTimeout(() => scout().catch(() => {}), 1200);
  setTimeout(() => chats.start(), 5000);
  phone.start();
  if (installed().ollama) ensureOllama().catch((e) => console.log(e.message));
  state().catch(() => {});
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const url = `http://localhost:${PORT}`;
  const open = () => process.argv.includes('--open') && spawn('cmd', ['/c', 'start', '', url], { stdio: 'ignore' });
  // Закрываем движки вместе с программой
  for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGBREAK']) process.on(s, () => { chats.stopAll(); finish(); process.exit(0); });
  server.on('error', (e) => {
    if (e.code !== 'EADDRINUSE') throw e;
    console.log(tr`Порт ${PORT} занят. Скорее всего, программа уже запущена: ${url}`);
    open();
  });
  server.listen(PORT, '127.0.0.1', () => {
    console.log(tr`Готово: ${url}\nЧтобы остановить, закройте это окно.`);
    warmUp();
    open();
  });
}
