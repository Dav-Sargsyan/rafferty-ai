// Обновления: свежая версия берётся из GitHub Releases, скачивается в фоне и сверяется с контрольной суммой
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export const REPO = 'Dav-Sargsyan/rafferty-ai';
export const ASSET = 'Rafferty-AI-Setup.exe';

// Перевод приходит из программы. Без него, например в проверках, остаётся русский текст
export const plain = (s, ...vals) => (Array.isArray(s) ? String.raw({ raw: s }, ...vals) : s);

export function newer(a, b) {
  const n = (v) => { const m = /^v?(\d+)\.(\d+)\.(\d+)$/.exec(v); return m && m.slice(1).map(Number); };
  const [x, y] = [n(a), n(b)];
  if (!x || !y) return false;
  const i = x.findIndex((v, k) => v !== y[k]);
  return i >= 0 && x[i] > y[i];
}

export function createUpdater({ version, dir, onChange = () => {}, get = fetch, tr = plain }) {
  let state = { version, status: 'idle', next: '', notes: '', percent: 0, error: '' };
  let file = '';
  let running;
  const set = (patch) => { state = { ...state, ...patch }; onChange(state); };

  async function run() {
    if (state.status === 'ready') return state;
    set({ status: 'checking', error: '' });
    try {
      const res = await get(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: { accept: 'application/vnd.github+json', 'user-agent': 'rafferty-ai' }, signal: AbortSignal.timeout(20_000) });
      if (res.status === 404) return set({ status: 'latest' }), state;
      if (!res.ok) throw new Error(tr`GitHub ответил ошибкой ${res.status}`);
      const rel = await res.json();
      const next = String(rel.tag_name).replace(/^v/, '');
      if (!newer(next, version)) return set({ status: 'latest' }), state;
      const asset = rel.assets?.find((a) => a.name === ASSET);
      const sha = /^sha256:([0-9a-f]{64})$/.exec(asset?.digest || '')?.[1];
      if (!asset || !sha || !asset.browser_download_url.startsWith(`https://github.com/${REPO}/releases/download/`)) throw new Error(tr('В выпуске нет подходящего установщика'));

      set({ status: 'loading', next, notes: String(rel.body || '').slice(0, 2000), percent: 0 });
      fs.mkdirSync(dir, { recursive: true });
      for (const f of fs.readdirSync(dir)) if (f !== `${next}.exe`) fs.rmSync(path.join(dir, f), { force: true });
      const target = path.join(dir, `${next}.exe`);
      const hash = async (f) => { const h = crypto.createHash('sha256'); for await (const c of fs.createReadStream(f)) h.update(c); return h.digest('hex'); };
      if (!fs.existsSync(target) || await hash(target) !== sha) {
        const part = `${target}.part`;
        const dl = await get(asset.browser_download_url, { headers: { 'user-agent': 'rafferty-ai' } });
        if (!dl.ok) throw new Error(tr`Не скачалось: ошибка ${dl.status}`);
        const h = crypto.createHash('sha256');
        const out = await fs.promises.open(part, 'w');
        let got = 0;
        try {
          for await (const c of dl.body) {
            h.update(c);
            await out.write(c);
            got += c.length;
            const percent = Math.min(99, Math.floor((got / asset.size) * 100));
            if (percent !== state.percent) set({ percent });
          }
        } finally { await out.close(); }
        if (h.digest('hex') !== sha) { fs.rmSync(part, { force: true }); throw new Error(tr('Файл обновления повреждён, он удалён')); }
        fs.renameSync(part, target);
      }
      file = target;
      set({ status: 'ready', percent: 100 });
    } catch (e) { set({ status: 'error', error: e.name === 'TimeoutError' || e instanceof TypeError ? tr('Нет связи с GitHub') : e.message }); }
    return state;
  }
  return { state: () => state, check: () => (running ??= run().finally(() => { running = null; })), file: () => (state.status === 'ready' ? file : '') };
}
