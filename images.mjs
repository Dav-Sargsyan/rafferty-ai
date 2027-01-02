// Рисование: Cloudflare (быстро, нужен ключ), FLUX.2 на этом компьютере, AI Horde (онлайн без ключа).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { get } from './net.mjs';
import { installed, drawLocal } from './offline.mjs';
import { tr } from './lang.mjs';

const HORDE = 'https://aihorde.net/api/v2';
const HORDE_HEADERS = { 'content-type': 'application/json', apikey: '0000000000', 'client-agent': 'local-ai-chat:1.0:none' };
const SIZES = {
  local: { square: [768, 768], wide: [1024, 576], tall: [576, 1024] },
  horde: { square: [1024, 1024], wide: [1152, 768], tall: [768, 1152] },
};

export function createImages({ dataDir, getKey, translate, readJson, writeJson }) {
  const dir = path.join(dataDir, 'images');
  fs.mkdirSync(dir, { recursive: true });
  let saved = readJson('images.json', []);
  const jobs = new Map();

  const engines = () => [
    { id: 'cloudflare', name: 'FLUX.1 Schnell', where: 'Cloudflare', ready: Boolean(getKey('cloudflare')?.key), note: tr('Несколько секунд, только квадрат'), edit: false },
    { id: 'agnes', name: 'Agnes Image', where: 'Agnes AI', ready: Boolean(getKey('agnes')?.key), note: tr('Бесплатно, любая форма, умеет менять фото'), edit: true },
    { id: 'local', name: 'FLUX.2 Klein', where: tr('Этот компьютер'), ready: installed().images, note: tr('Без лимитов и интернета, умеет менять фото'), edit: true },
    { id: 'horde', name: 'AI Horde', where: tr('Онлайн без ключа'), ready: true, note: tr('Компьютеры добровольцев, часто занято'), edit: false },
  ];

  const draw = {
    local: ({ prompt, size, reference }, report, signal) => {
      const [width, height] = SIZES.local[size];
      return drawLocal({ prompt, width, height, reference }, report, signal);
    },
    async cloudflare({ prompt }, report, signal) {
      report(tr('Рисуем'), null);
      const k = getKey('cloudflare');
      const r = await get(`https://api.cloudflare.com/client/v4/accounts/${k.account}/ai/run/@cf/black-forest-labs/flux-1-schnell`, {
        method: 'POST', signal: AbortSignal.any([signal, AbortSignal.timeout(90_000)]),
        headers: { authorization: `Bearer ${k.key}`, 'content-type': 'application/json' }, body: JSON.stringify({ prompt: await translate(prompt), steps: 6 }),
      });
      const j = await r.json();
      if (!r.ok || !j.result?.image) throw new Error(j.errors?.[0]?.message || tr`Ошибка ${r.status}`);
      return Buffer.from(j.result.image, 'base64');
    },
    async agnes({ prompt, size, reference }, report, signal) {
      report(tr('Рисуем'), null);
      const r = await get('https://apihub.agnes-ai.com/v1/images/generations', {
        method: 'POST', signal: AbortSignal.any([signal, AbortSignal.timeout(120_000)]), headers: { authorization: `Bearer ${getKey('agnes').key}`, 'content-type': 'application/json' },
        body: JSON.stringify({ model: 'agnes-image-2.0-flash', prompt: await translate(prompt), size: { square: '1024x1024', wide: '1024x768', tall: '768x1024' }[size], ...(reference ? { extra_body: { image: [reference], response_format: 'b64_json' } } : { return_base64: true }) }),
      });
      const j = await r.json();
      const g = j.data?.[0];
      if (!r.ok || !g) throw new Error(j.error?.message || tr`Ошибка ${r.status}`);
      if (g.b64_json) return Buffer.from(g.b64_json, 'base64');
      if (!/^https:\/\//.test(g.url || '')) throw new Error(tr('Сервис не отдал картинку'));
      return Buffer.from(await (await get(g.url, { signal })).arrayBuffer());
    },
    async horde({ prompt, size }, report, signal) {
      report(tr('Встаём в очередь'), null);
      const [width, height] = SIZES.horde[size];
      const r = await get(`${HORDE}/generate/async`, {
        method: 'POST', headers: HORDE_HEADERS, signal,
        body: JSON.stringify({
          prompt: await translate(prompt), nsfw: false, censor_nsfw: true, r2: false, shared: false, allow_downgrade: true,
          models: ['Juggernaut XL', 'AlbedoBase XL (SDXL)', 'AlbedoBase XL 3.1', 'Z-Image-Turbo', 'Krea2-Turbo_fp8'],
          params: { width, height, steps: 20, cfg_scale: 5, sampler_name: 'k_euler_a', karras: true, n: 1 },
        }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(/anonymous/i.test(j.message) ? tr('сейчас слишком много желающих, попробуйте позже') : j.message || tr`Ошибка ${r.status}`);
      const cancel = () => get(`${HORDE}/generate/status/${j.id}`, { method: 'DELETE', headers: HORDE_HEADERS }).catch(() => {});
      const deadline = Date.now() + 15 * 60_000;
      for (;;) {
        await new Promise((ok) => setTimeout(ok, 4000));
        if (signal.aborted) { await cancel(); throw new Error(tr('Отменено')); }
        const s = await (await get(`${HORDE}/generate/check/${j.id}`, { headers: HORDE_HEADERS })).json();
        if (s.faulted || s.is_possible === false) throw new Error(tr('Сейчас некому нарисовать, попробуйте позже'));
        if (s.done) break;
        if (Date.now() > deadline) { await cancel(); throw new Error(tr('Очередь слишком длинная')); }
        const wait = s.wait_time > 60 ? tr`около ${Math.ceil(s.wait_time / 60)} мин` : tr('меньше минуты');
        report(s.processing ? tr('Рисуем') : tr`В очереди, ${wait}`, null);
      }
      const done = await (await get(`${HORDE}/generate/status/${j.id}`, { headers: HORDE_HEADERS })).json();
      const g = done.generations?.[0];
      if (!g?.img || g.censored) throw new Error(tr('Сервис не отдал картинку'));
      return Buffer.from(g.img, 'base64');
    },
  };

  const kindOf = (b) => (b[0] === 0x89 ? 'png' : b[0] === 0xff ? 'jpg' : b.toString('latin1', 8, 12) === 'WEBP' ? 'webp' : null);

  function create({ prompt, engine = 'auto', size = 'square', reference }) {
    const bad = (m) => { throw Object.assign(new Error(m), { http: 400 }); };
    prompt = String(prompt || '').trim();
    if (!prompt) bad(tr('Опишите, что нарисовать'));
    if (!SIZES.local[size]) bad(tr('Неизвестный размер'));
    if (reference && !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(reference)) bad(tr('Не удалось прочитать фото'));
    const ready = engines().filter((e) => e.ready);
    let list = engine === 'auto' ? [...ready].sort((a, b) => (size === 'square' ? 0 : (a.id === 'cloudflare') - (b.id === 'cloudflare'))) : ready.filter((e) => e.id === engine);
    if (reference) list = list.filter((e) => e.edit);
    if (!list.length) bad(reference ? tr('Чтобы менять фото, подключите бесплатный Agnes AI или установите рисование без интернета в настройках') : tr('Этот способ рисования не подключён'));

    const id = crypto.randomUUID();
    const ctrl = new AbortController();
    const job = { id, status: 'working', stage: tr('Начинаем'), progress: null, started: Date.now(), ctrl };
    jobs.set(id, job);
    (async () => {
      const errors = [];
      for (const e of list) {
        try {
          job.engine = e.name;
          const buf = await draw[e.id]({ prompt, size, reference }, (stage, progress) => { job.stage = stage; job.progress = progress; }, ctrl.signal);
          const ext = kindOf(buf);
          if (!ext) throw new Error(tr('Пришла не картинка'));
          const file = `${id}.${ext}`;
          fs.writeFileSync(path.join(dir, file), buf);
          const item = { id, file, prompt, engine: e.name, where: e.where, created: Date.now(), ms: Date.now() - job.started };
          saved = [item, ...saved];
          writeJson('images.json', saved);
          return Object.assign(job, { status: 'done', item });
        } catch (err) {
          if (ctrl.signal.aborted) return Object.assign(job, { status: 'stopped' });
          errors.push(`${e.name}: ${err.message}`);
        }
      }
      Object.assign(job, { status: 'failed', error: errors.join('. ') });
    })().finally(() => setTimeout(() => jobs.delete(id), 600_000).unref());
    return { id };
  }

  return {
    engines, create,
    list: () => saved,
    get: (id) => { const j = jobs.get(id); if (!j) return null; const { ctrl, ...rest } = j; return rest; },
    cancel: (id) => jobs.get(id)?.ctrl.abort(),
    remove(id) {
      const item = saved.find((x) => x.id === id);
      if (!item) return false;
      fs.rmSync(path.join(dir, item.file), { force: true });
      saved = saved.filter((x) => x !== item);
      writeJson('images.json', saved);
      return true;
    },
    file: (name) => (saved.some((x) => x.file === name) ? path.join(dir, name) : null),
  };
}
