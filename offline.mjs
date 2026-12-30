// Офлайн-движки: Ollama (текст), stable-diffusion.cpp (картинки), whisper.cpp (голос).
// Запускаются только когда нужны и закрываются вместе с программой.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createPacks } from './packs.mjs';

const DIR = process.env.OFFLINE_DIR || path.join(path.dirname(fileURLToPath(import.meta.url)), 'offline');
const at = (...p) => path.join(DIR, ...p);
export const packs = createPacks(DIR);
const OLLAMA = 'http://127.0.0.1:11434';
const SD = 'http://127.0.0.1:11436';
const VOICE = 'http://127.0.0.1:11437';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const alive = (url) => fetch(url, { signal: AbortSignal.timeout(1200) }).then((r) => r.status < 500, () => false);

const children = new Map();
function start(name, exe, args, env = {}) {
  const log = fs.openSync(at(`${name}.log`), 'w');
  const child = spawn(exe, args, { cwd: path.dirname(exe), windowsHide: true, stdio: ['ignore', log, log], env: { ...process.env, ...env } });
  fs.closeSync(log);
  child.on('error', () => children.delete(name));
  child.on('exit', () => { if (children.get(name) === child) children.delete(name); });
  children.set(name, child);
}
const stop = (name) => { children.get(name)?.kill(); children.delete(name); };
process.on('exit', () => { for (const c of children.values()) c.kill(); });

async function waitFor(name, url, seconds) {
  for (let i = 0; i < seconds * 2; i++) {
    if (await alive(url)) return;
    if (!children.has(name)) break;
    await sleep(500);
  }
  stop(name);
  throw new Error(`Не удалось запустить ${name}. Подробности в файле offline/${name}.log`);
}

export const installed = () => ({ ollama: packs.ready('text'), images: packs.ready('images'), voice: packs.ready('voice') });
function findExe(dir, name) {
  const hit = fs.readdirSync(at(dir), { recursive: true }).find((f) => path.basename(f) === name);
  if (!hit) throw new Error(`Не найден ${name}. Удалите набор и скачайте заново`);
  return at(dir, hit);
}

// ---------- текст ----------
let ollamaStarting;
export function ensureOllama() {
  return (ollamaStarting ??= (async () => {
    if (await alive(`${OLLAMA}/api/version`)) return;
    if (!installed().ollama) throw new Error('Ollama не установлена');
    start('ollama', at('ollama', 'ollama.exe'), ['serve'], {
      OLLAMA_HOST: '127.0.0.1:11434', OLLAMA_MODELS: at('models', 'ollama'),
      OLLAMA_MAX_LOADED_MODELS: '1', OLLAMA_NUM_PARALLEL: '1', OLLAMA_CONTEXT_LENGTH: '8192',
    });
    await waitFor('ollama', `${OLLAMA}/api/version`, 30);
  })().finally(() => { ollamaStarting = null; }));
}
async function freeMemory() {
  // Картинкам и тексту вместе тесно в памяти, поэтому выгружаем текстовую модель
  try {
    const { models = [] } = await (await fetch(`${OLLAMA}/api/ps`, { signal: AbortSignal.timeout(1500) })).json();
    for (const m of models) await fetch(`${OLLAMA}/api/generate`, { method: 'POST', body: JSON.stringify({ model: m.name, keep_alive: 0 }) });
  } catch { /* Ollama не запущена */ }
}

// [имя, название, ГБ на диске, описание]
const CATALOG = [
  ['qwen3.5:2b', 'Qwen 3.5 2B', 2.7, 'Самая быстрая, понимает картинки'],
  ['qwen3.5:4b', 'Qwen 3.5 4B', 3.3, 'Быстрая, понимает картинки'],
  ['ministral-3:3b', 'Ministral 3 3B', 3.0, 'Компактная от Mistral'],
  ['gemma4:e2b-it-qat', 'Gemma 4 E2B', 4.3, 'Лёгкая от Google'],
  ['ministral-3:8b', 'Ministral 3 8B', 6.0, 'Средняя от Mistral'],
  ['gemma4:e4b-it-qat', 'Gemma 4 E4B', 6.1, 'Средняя от Google, понимает картинки'],
  ['qwen3.5:9b', 'Qwen 3.5 9B', 6.6, 'Умнее, понимает картинки'],
  ['gemma4:12b-it-qat', 'Gemma 4 12B', 7.2, 'Самая умная для 16 ГБ памяти'],
  ['gpt-oss:20b', 'GPT-OSS 20B', 14, 'Открытая модель OpenAI'],
  ['qwen3.8:27b', 'Qwen 3.8 27B', 17, 'Сильная в коде и анализе'],
  ['muse-glimmer-1.5:30b', 'Muse Glimmer 1.5 30B', 19, 'Для кода, от Meta'],
];
let gpu;
const readGpu = () => (gpu ??= new Promise((r) => execFile('nvidia-smi', ['--query-gpu=name,memory.total', '--format=csv,noheader,nounits'], { windowsHide: true, timeout: 4000 }, (e, out) => {
  const [name, mb] = e ? [] : out.trim().split('\n')[0].split(', ');
  r({ name: name || '', vram: Math.round((Number(mb) || 0) / 1024) });
})));

const pulls = new Map(); // имя -> {percent, error, ctrl}
export async function offlineState() {
  const { name, vram } = await readGpu();
  const ram = Math.round(os.totalmem() / 2 ** 30);
  let models = [];
  try {
    models = (await (await fetch(`${OLLAMA}/api/tags`, { signal: AbortSignal.timeout(1500) })).json()).models.map((m) => ({ id: m.name, gb: Math.round(m.size / 1e8) / 10 }));
  } catch { /* не запущена */ }
  const fit = (gb) => (gb <= vram ? 'fast' : gb <= ram - 6 ? 'slow' : 'no');
  return {
    installed: installed(), packs: packs.state(), hardware: { gpu: name, vram, ram }, models,
    pulls: Object.fromEntries([...pulls].map(([k, v]) => [k, { percent: v.percent, error: v.error }])),
    catalog: CATALOG.map(([id, title, gb, note]) => ({ id, title, gb, note, fit: fit(gb), has: models.some((m) => m.id === id) })),
  };
}
export async function changePack(id, action) {
  if (action === 'start') {
    const job = packs.start(id);
    if (job && id === 'text') job.then(() => installed().ollama && ensureOllama()).catch(() => {});
  } else if (action === 'pause') packs.pause(id);
  else if (action === 'remove') {
    const name = { text: 'ollama', images: 'sd', voice: 'whisper' }[id];
    if (!name) return;
    const child = children.get(name);
    if (child) { const gone = new Promise((r) => child.once('exit', r)); stop(name); await Promise.race([gone, sleep(4000)]); }
    packs.remove(id);
  }
}
export async function pullModel(model) {
  if (!/^[\w.-]+(\/[\w.-]+){0,3}(:[\w.-]+)?$/.test(model)) throw Object.assign(new Error('Такого имени модели не бывает. Пример: qwen3.5:9b'), { http: 400 });
  await ensureOllama();
  if (pulls.has(model) && !pulls.get(model).error) return;
  const job = { percent: 0, error: '', ctrl: new AbortController() };
  pulls.set(model, job);
  (async () => {
    try {
      const res = await fetch(`${OLLAMA}/api/pull`, { method: 'POST', body: JSON.stringify({ model }), signal: job.ctrl.signal });
      const dec = new TextDecoder();
      let buf = '';
      for await (const c of res.body) {
        buf += dec.decode(c, { stream: true });
        const lines = buf.split('\n');
        buf = lines.pop();
        for (const l of lines.filter(Boolean)) {
          const j = JSON.parse(l);
          if (j.error) throw new Error(j.error);
          if (j.total) job.percent = Math.max(job.percent, Math.floor(((j.completed || 0) / j.total) * 100));
        }
      }
      if (!res.ok) throw new Error(`Ошибка ${res.status}`);
      pulls.delete(model);
    } catch (e) {
      if (job.ctrl.signal.aborted) pulls.delete(model);
      else job.error = `Не скачалась: ${e.message}`;
    }
  })();
}
export async function removeModel(model) {
  if (pulls.has(model)) { pulls.get(model).ctrl.abort(); pulls.delete(model); return; }
  const r = await fetch(`${OLLAMA}/api/delete`, { method: 'DELETE', body: JSON.stringify({ model }) });
  if (!r.ok) throw Object.assign(new Error('Не удалось удалить модель'), { http: 400 });
}

// ---------- картинки ----------
let sdStarting;
const ensureSd = () => (sdStarting ??= (async () => {
  if (await alive(`${SD}/sdcpp/v1/models/status`)) return;
  start('sd', findExe('sd', 'sd-server.exe'), [
    '--listen-ip', '127.0.0.1', '--listen-port', '11436', '--model-dir', at('models'), '--output-dir', at('sd', 'output'),
    '--diffusion-model', at('models', 'flux2-klein-4b.gguf'), '--vae', at('models', 'flux2-vae.safetensors'), '--llm', at('models', 'qwen3-4b-encoder.gguf'),
    '--cfg-scale', '1.0', '--steps', '4', '--offload-to-cpu', '--diffusion-fa', '--weight-residency-ttl', '180',
  ]);
  await waitFor('sd', `${SD}/sdcpp/v1/models/status`, 60);
})().finally(() => { sdStarting = null; }));

const STAGES = { queued: 'В очереди', waiting: 'В очереди', preparing: 'Загружаем модель', conditioning: 'Читаем описание', sampling: 'Рисуем', vae_encode: 'Смотрим на образец', vae_decode: 'Проявляем', encoding: 'Сохраняем' };
export async function drawLocal({ prompt, width, height, reference }, report, signal) {
  report('Запускаем', null);
  await freeMemory();
  await ensureSd();
  const res = await fetch(`${SD}/sdcpp/v1/img_gen`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, signal,
    body: JSON.stringify({
      prompt, width, height, seed: -1, embed_image_metadata: false, output_format: 'png', ref_images: reference ? [reference] : [],
      sample_params: { sample_steps: 4, guidance: { txt_cfg: 1 } }, vae_tiling_params: { enabled: true },
    }),
  });
  const job = await res.json();
  if (!res.ok) throw new Error(job.error?.message || job.error || `Ошибка ${res.status}`);
  for (;;) {
    if (signal.aborted) {
      await fetch(`${SD}/sdcpp/v1/jobs/${job.id}/cancel`, { method: 'POST' }).catch(() => {});
      throw new Error('Отменено');
    }
    const j = await (await fetch(`${SD}/sdcpp/v1/jobs/${job.id}`)).json();
    if (j.status === 'completed') return Buffer.from(j.result.images[0].b64_json, 'base64');
    if (j.status === 'failed' || j.status === 'cancelled') throw new Error(j.error?.message || 'Не получилось нарисовать');
    const p = j.progress || {};
    report(STAGES[p.stage] || 'Работаем', p.stage === 'sampling' && p.total ? p.completed / p.total : null);
    await sleep(700);
  }
}

// ---------- голос ----------
let voiceStarting;
let voiceIdle;
export async function transcribe(wav) {
  if (!installed().voice) throw Object.assign(new Error('Диктовка без интернета не скачана. Её можно поставить в разделе «Модели»'), { http: 400 });
  clearTimeout(voiceIdle);
  await (voiceStarting ??= (async () => {
    if (await alive(VOICE)) return;
    start('whisper', findExe('whisper', 'whisper-server.exe'), ['-m', at('models', 'whisper-turbo.bin'), '--host', '127.0.0.1', '--port', '11437', '-l', 'auto', '-t', String(Math.max(2, os.cpus().length - 1)), '-nt']);
    await waitFor('whisper', VOICE, 60);
  })().finally(() => { voiceStarting = null; }));
  const form = new FormData();
  form.set('file', new Blob([wav], { type: 'audio/wav' }), 'voice.wav');
  form.set('response_format', 'json');
  try {
    const r = await fetch(`${VOICE}/inference`, { method: 'POST', body: form });
    const j = await r.json();
    if (!r.ok || j.error) throw new Error(j.error || `Ошибка ${r.status}`);
    return j.text.replace(/\s+/g, ' ').trim();
  } finally {
    voiceIdle = setTimeout(() => stop('whisper'), 180_000);
    voiceIdle.unref();
  }
}
