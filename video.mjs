// Короткие видео через Agnes AI: пока идёт их акция, бесплатно
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { get as viaNet } from './net.mjs';
import { tr } from './lang.mjs';

const BASE = 'https://apihub.agnes-ai.com';
export function createVideos({ dataDir, getKey, translate, readJson, writeJson, get = viaNet }) {
  const dir = path.join(dataDir, 'videos');
  fs.mkdirSync(dir, { recursive: true });
  let saved = readJson('videos.json', []);
  const auth = () => ({ authorization: `Bearer ${getKey('agnes').key}` });
  return {
    ready: () => Boolean(getKey('agnes')?.key),
    list: () => saved,
    file: (n) => (saved.some((x) => x.file === n) ? path.join(dir, n) : null),
    remove(id) { const v = saved.find((x) => x.id === id); if (!v) return false; fs.rmSync(path.join(dir, v.file), { force: true }); saved = saved.filter((x) => x !== v); writeJson('videos.json', saved); return true; },
    async make({ prompt, seconds = 5, shape = 'wide' }, signal, report = () => {}) {
      const began = Date.now();
      const r = await get(`${BASE}/v1/videos`, { method: 'POST', signal, headers: { ...auth(), 'content-type': 'application/json' }, body: JSON.stringify({ model: 'agnes-video-2.5-flash', prompt: await translate(String(prompt)), mode: 'text', size: '720P', seconds: String(Math.min(12, Math.max(4, Math.round(Number(seconds) || 5)))), aspect_ratio: { wide: '16:9', tall: '9:16', square: '1:1' }[shape] || '16:9' }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.video_id) throw new Error(j.error?.message || j.message || tr`Сервис ответил ошибкой ${r.status}`);
      let fails = 0;
      for (;;) {
        await new Promise((ok) => { const t = setTimeout(ok, 2500); signal.addEventListener('abort', () => { clearTimeout(t); ok(); }, { once: true }); });
        if (signal.aborted) throw new Error(tr('Остановлено'));
        if (Date.now() - began > 20 * 60_000) throw new Error(tr('Видео готовится слишком долго, попробуйте позже'));
        const s = await get(`${BASE}/agnesapi?video_id=${encodeURIComponent(j.video_id)}&model_name=agnes-video-2.5-flash`, { headers: auth(), signal }).then((x) => x.json()).catch(() => null);
        if (!s) { if (++fails > 8) throw new Error(tr('Связь с сервисом потеряна')); continue; }
        fails = 0;
        if (s.status === 'failed') throw new Error(s.error?.message || tr('Видео не получилось'));
        report(s.status === 'queued' || s.status === 'pending' ? tr('В очереди') : tr('Снимаем'), Number(s.progress) ? Math.min(0.99, s.progress / 100) : null);
        if (s.status !== 'completed') continue;
        if (!/^https:\/\//.test(s.url || '')) throw new Error(tr('Сервис не отдал видео'));
        report(tr('Сохраняем'), null);
        const v = await get(s.url, { signal });
        const buf = Buffer.from(await v.arrayBuffer());
        if (!v.ok || buf.length > 300e6 || buf.toString('latin1', 4, 8) !== 'ftyp') throw new Error(tr('Пришло не видео'));
        const item = { id: crypto.randomUUID(), prompt: String(prompt), created: Date.now(), ms: Date.now() - began, engine: 'Agnes Video 2.5' };
        item.file = `${item.id}.mp4`;
        fs.writeFileSync(path.join(dir, item.file), buf);
        saved = [item, ...saved]; writeJson('videos.json', saved);
        return item;
      }
    },
  };
}
