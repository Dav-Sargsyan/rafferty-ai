// Офлайн-наборы: скачиваются кнопкой, можно поставить на паузу и продолжить.
// Каждый файл сверяется с контрольной суммой, которую опубликовал источник.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { get } from './net.mjs';
import { execFile } from 'node:child_process';
import { tr } from './lang.mjs';

const HF = 'https://huggingface.co';
const GH = 'https://github.com';
export const PACKS = {
  text: { title: 'Чат без интернета', note: 'Движок для текстовых моделей. Саму модель выберете следующим шагом', files: [
    { url: `${GH}/ollama/ollama/releases/download/v0.40.26/ollama-windows-amd64.zip`, to: 'ollama.zip', unzip: 'ollama', mb: 1812, sha: '29af00634c3e9122d0c48bc4973b96b5a1fd62ce359b0a25043c36c522bfc891' },
  ] },
  images: { title: 'Рисование без интернета', note: 'FLUX.2 Klein: рисует по описанию и меняет ваши фото', files: [
    { url: `${GH}/leejet/stable-diffusion.cpp/releases/download/master-1352-400a530/sd-master-400a530-bin-win-vulkan-x64.zip`, to: 'sd.zip', unzip: 'sd', mb: 24, sha: '8deed846e8ca3d3aff009f64bbde37b23719b9484e8fd091382640bfecce694a' },
    { url: `${HF}/Comfy-Org/flux2-klein-4B/resolve/main/split_files/vae/flux2-vae.safetensors`, to: 'models/flux2-vae.safetensors', mb: 336, sha: '868fe7b343cc8f3a19dbcfcafbc3d5f888802be3f89bd81b65b3621a066ce8f3' },
    { url: `${HF}/leejet/FLUX.2-klein-4B-GGUF/resolve/main/flux-2-klein-4b-Q4_0.gguf`, to: 'models/flux2-klein-4b.gguf', mb: 2460, sha: 'd1023499ef3f2f82ff7c50e6778495195c1b6cc34835741778868428111f9ff4' },
    { url: `${HF}/unsloth/Qwen3-4B-GGUF/resolve/main/Qwen3-4B-Q4_K_M.gguf`, to: 'models/qwen3-4b-encoder.gguf', mb: 2497, sha: 'f6f851777709861056efcdad3af01da38b31223a3ba26e61a4f8bf3a2195813a' },
  ] },
  voice: { title: 'Диктовка без интернета', note: 'Whisper Turbo. На слабом процессоре фраза занимает до минуты', files: [
    { url: `${GH}/ggml-org/whisper.cpp/releases/download/b5907/whisper-bin-x64.zip`, to: 'whisper.zip', unzip: 'whisper', mb: 9, sha: 'ecca07b277d943e9b9f4712856a144b857271a6b333104e511e1988e80db582b' },
    { url: `${HF}/ggerganov/whisper.cpp/resolve/main/ggml-large-v3-turbo-q5_0.bin`, to: 'models/whisper-turbo.bin', mb: 574, sha: '394221709cd5ad1f40c46e6031ca61bce88931e6e088c188294c6d5a55ffa7e2' },
  ] },
};

export function createPacks(DIR, packs = PACKS, unzip = unzipWithWindows) {
  const jobs = new Map(); // id -> {ctrl, stage, error}
  const finalPath = (f) => path.join(DIR, f.unzip ? path.join(f.unzip, '.ready') : f.to);
  const partPath = (f) => path.join(DIR, `${f.to}.part`);
  const has = (f) => fs.existsSync(finalPath(f));
  const sizeOf = (file) => { try { return fs.statSync(file).size; } catch { return 0; } };
  const ready = (id) => packs[id].files.every(has);

  async function hash(file, signal) {
    const h = crypto.createHash('sha256');
    for await (const c of fs.createReadStream(file, { highWaterMark: 4 << 20, signal })) h.update(c);
    return h.digest('hex');
  }
  async function fetchFile(f, job) {
    const part = partPath(f);
    fs.mkdirSync(path.dirname(part), { recursive: true });
    for (let attempt = 1; ; attempt++) {
      try {
        job.stage = tr('Скачиваем');
        const have = sizeOf(part);
        const res = await get(f.url, { headers: have ? { range: `bytes=${have}-` } : {}, signal: job.ctrl.signal });
        if (res.status !== 416) {
          if (!res.ok) throw new Error(tr`сайт ответил ошибкой ${res.status}`);
          const out = fs.createWriteStream(part, { flags: res.status === 206 ? 'a' : 'w' });
          let failed;
          out.on('error', (e) => { failed = e; });
          try {
            for await (const c of res.body) {
              if (failed) throw failed;
              if (!out.write(c)) await new Promise((r) => { const go = () => { out.off('drain', go); out.off('error', go); r(); }; out.on('drain', go); out.on('error', go); });
            }
          } finally { await new Promise((r) => { out.once('close', r); out.end(); if (failed) r(); }); }
          if (failed) throw failed;
        }
        job.stage = tr('Проверяем');
        if (await hash(part, job.ctrl.signal) !== f.sha) { fs.rmSync(part); throw new Error(tr('файл скачался с ошибкой')); }
        break;
      } catch (e) {
        if (job.ctrl.signal.aborted) throw e;
        if (e.code === 'ENOSPC') throw new Error(tr('На диске закончилось место'));
        if (attempt === 4) throw new Error(tr`Не удалось скачать: ${e.message}`);
        await new Promise((r) => setTimeout(r, 1500 * attempt));
      }
    }
    if (f.unzip) {
      job.stage = tr('Распаковываем');
      const into = path.join(DIR, f.unzip);
      fs.mkdirSync(into, { recursive: true });
      await unzip(part, into);
      fs.writeFileSync(finalPath(f), '');
      fs.rmSync(part);
    } else fs.renameSync(part, finalPath(f));
  }
  return {
    ready,
    active: () => [...jobs.values()].some((j) => !j.error),
    state: () => Object.entries(packs).map(([id, p]) => {
      const total = p.files.reduce((a, f) => a + f.mb, 0);
      const got = p.files.reduce((a, f) => a + (has(f) ? f.mb : Math.min(f.mb, sizeOf(partPath(f)) / 1e6)), 0);
      const job = jobs.get(id);
      return { id, title: tr(p.title), note: tr(p.note), gb: Math.round(total / 100) / 10, ready: ready(id), percent: Math.floor((got / total) * 100), working: Boolean(job && !job.error), stage: job?.stage || '', error: job?.error || '' };
    }),
    start(id) {
      if (!packs[id]) throw Object.assign(new Error(tr('Такого набора нет')), { http: 404 });
      if (ready(id) || (jobs.has(id) && !jobs.get(id).error)) return null;
      const job = { ctrl: new AbortController(), stage: tr('Скачиваем'), error: '' };
      jobs.set(id, job);
      return (async () => {
        try { for (const f of packs[id].files) if (!has(f)) await fetchFile(f, job); jobs.delete(id); } catch (e) {
          if (job.ctrl.signal.aborted) { if (jobs.get(id) === job) jobs.delete(id); } else job.error = e.message;
        }
      })();
    },
    pause(id) { jobs.get(id)?.ctrl.abort(); jobs.delete(id); },
    remove(id) {
      this.pause(id);
      for (const f of packs[id].files) {
        fs.rmSync(partPath(f), { force: true });
        if (f.unzip) fs.rmSync(path.join(DIR, f.unzip), { recursive: true, force: true }); else fs.rmSync(finalPath(f), { force: true });
      }
    },
  };
}
function unzipWithWindows(zip, into) {
  return new Promise((ok, no) => execFile(path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe'), ['-xf', zip, '-C', into], { windowsHide: true }, (e) => (e ? no(new Error(tr('Не удалось распаковать'))) : ok())));
}
