// Кто и сколько тратит: запросы и токены по моделям, дням и чатам
export const guess = (x) => Math.ceil((typeof x === 'string' ? x : JSON.stringify(x || '').replace(/data:image[^"]+/g, 'x'.repeat(3000))).length / 3.3);
export function createUsage({ readJson, writeJson }) {
  const data = readJson('spend.json', { days: {} });
  const day = (t = Date.now()) => new Date(t - new Date().getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
  let timer;
  const save = () => { timer ??= setTimeout(() => { timer = null; writeJson('spend.json', data); }, 1500); timer.unref?.(); };
  return {
    // usage сервиса точнее, без него считаем по длине текста
    add({ provider, model, kind = 'chat', chat = '', usage, input, output }) {
      const inn = Number(usage?.prompt_tokens) || guess(input);
      const out = Number(usage?.completion_tokens) || guess(output);
      const d = (data.days[day()] ??= { models: {}, chats: {} });
      const m = (d.models[`${provider}/${model}`] ??= { n: 0, in: 0, out: 0, kinds: {} });
      m.n += 1; m.in += inn; m.out += out;
      m.kinds[kind] = (m.kinds[kind] || 0) + 1;
      if (chat) { const c = (d.chats[chat] ??= { n: 0, t: 0 }); c.n += 1; c.t += inn + out; }
      for (const k of Object.keys(data.days).sort().slice(0, -60)) delete data.days[k];
      save();
      return { in: inn, out, exact: Boolean(usage?.prompt_tokens) };
    },
    report() {
      const today = data.days[day()] || { models: {}, chats: {} };
      const days = Array.from({ length: 14 }, (_, i) => { const k = day(Date.now() - (13 - i) * 864e5); const m = Object.values(data.days[k]?.models || {}); return { day: k, n: m.reduce((a, x) => a + x.n, 0), tokens: m.reduce((a, x) => a + x.in + x.out, 0) }; });
      return { models: Object.entries(today.models).map(([id, m]) => ({ id, ...m })).sort((a, b) => b.in + b.out - a.in - a.out), chats: Object.entries(today.chats).map(([id, c]) => ({ id, ...c })).sort((a, b) => b.t - a.t).slice(0, 8), days };
    },
    flush() { clearTimeout(timer); timer = null; writeJson('spend.json', data); },
  };
}
