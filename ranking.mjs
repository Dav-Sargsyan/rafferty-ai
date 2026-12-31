// Сила моделей по независимым тестам, которые публикует OpenRouter:
// Artificial Analysis (ум) и Design Arena (код). Где общего балла нет, оцениваем его
// по смежным тестам: насколько они связаны с общим баллом у остальных моделей.

import { get } from './net.mjs';

const CODE_TESTS = ['codecategories', 'website', 'webapps', 'fullstack'];
const PROXIES = ['healthcare_and_medical_index', 'finance_and_accounting_index', 'cyber_index', 'multilingual_index'];

// Одна и та же модель у разных сервисов называется по-разному. Приводим к общему ключу
export function familyKey(id) {
  let k = id.toLowerCase().split('/').pop().replace(/^~/, '').replace(/[:-]free$/, '').replace(/[_:]/g, '-')
    .replace(/^(meta-)?llama-3-3/, 'llama-3.3').replace(/^nemotron3/, 'nemotron-3').replace(/^gemma4/, 'gemma-4');
  for (let i = 0; i < 3; i++) k = k.replace(/-(it|instruct|fp8|fast|preview|qat|latest|\d{4}|\d{2}-\d{4}|\d{4}-\d{2}-\d{2})(?=-|$)/, '');
  if (/^(nemotron|gemini)/.test(k)) k = k.replace(/-\d+b(-a\d+b)?(?=-|$)/, '');
  return k.replace(/-reasoning$/, '');
}

function fit(points) {
  const n = points.length;
  if (n < 20) return null;
  const mx = points.reduce((a, p) => a + p[0], 0) / n;
  const my = points.reduce((a, p) => a + p[1], 0) / n;
  let xy = 0; let xx = 0; let yy = 0;
  for (const [x, y] of points) { xy += (x - mx) * (y - my); xx += (x - mx) ** 2; yy += (y - my) ** 2; }
  if (!xx || !yy) return null;
  const k = xy / xx;
  return { r2: (xy * xy) / (xx * yy), of: (x) => my + k * (x - mx) };
}

export function buildScores(models) {
  const rows = new Map();
  for (const m of models) {
    const key = familyKey(m.id.replace(/:(batch|tee|nitro|floor)$/, ''));
    const row = rows.get(key) || { tests: {} };
    const aa = m.benchmarks?.artificial_analysis || {};
    const put = (name, v) => { if (v) row.tests[name] = Math.max(row.tests[name] || 0, v); };
    put('mind', aa.intelligence_index);
    for (const p of PROXIES) put(p, aa[p]);
    for (const d of m.benchmarks?.design_arena || []) if (CODE_TESTS.includes(d.category)) put(d.category, d.elo);
    row.sees ||= Boolean(m.architecture?.input_modalities?.includes('image'));
    row.tools ||= Boolean(m.supported_parameters?.includes('tools'));
    row.name ||= String(m.name || '').replace(/^[^:]+: /, '').replace(/ \((free|batch|tee)\)$/i, '').trim();
    rows.set(key, row);
  }
  const all = [...rows.values()];
  const fits = [...PROXIES, ...CODE_TESTS].map((name) => [name, fit(all.filter((r) => r.tests.mind && r.tests[name]).map((r) => [r.tests[name], r.tests.mind]))])
    .filter(([, f]) => f && f.r2 >= 0.5);
  const out = [];
  for (const [key, { tests, ...row }] of rows) {
    let mind = tests.mind || 0;
    if (!mind) {
      // Чем теснее связь теста с общим баллом, тем больше его вес
      let sum = 0; let weight = 0;
      for (const [name, f] of fits) if (tests[name]) { sum += Math.max(1, f.of(tests[name])) * f.r2; weight += f.r2; }
      if (weight) mind = sum / weight;
    }
    const elo = CODE_TESTS.map((t) => tests[t]).filter(Boolean);
    out.push([key, { ...row, mind: Math.round(mind * 10) / 10, exact: Boolean(tests.mind), code: elo.length ? Math.round(elo.reduce((a, b) => a + b, 0) / elo.length) : 0 }]);
  }
  return out;
}

let scores = new Map();
let next = 0;
let loading;
export async function loadScores(cache) {
  if (!scores.size) scores = new Map(cache?.get() || []);
  if (Date.now() < next) return scores;
  loading ??= (async () => {
    try {
      const res = await get('https://openrouter.ai/api/v1/models', { signal: AbortSignal.timeout(12_000) });
      const fresh = buildScores((await res.json()).data);
      if (!fresh.length) throw new Error('пусто');
      scores = new Map(fresh);
      cache?.set(fresh);
      next = Date.now() + 12 * 3600_000;
    } catch { next = Date.now() + 300_000; }
  })().finally(() => { loading = null; });
  // Если есть прошлые оценки, не заставляем ждать новые
  if (!scores.size) await loading;
  return scores;
}

// 1-5 делений относительно сильнейшей модели мира
export const level = (value, best, steps) => (value ? 1 + steps.filter((s) => value / best >= s).length : 0);
export function describe(key, scoreMap) {
  const s = scoreMap.get(key);
  const best = [...scoreMap.values()].reduce((a, x) => ({ mind: Math.max(a.mind, x.mind), code: Math.max(a.code, x.code) }), { mind: 1, code: 1 });
  return {
    name: s?.name || '', mind: s?.mind || 0, code: s?.code || 0, sees: s?.sees ?? null, tools: s?.tools ?? null,
    level: level(s?.mind, best.mind, [0.2, 0.36, 0.55, 0.75]), codeLevel: level(s?.code, best.code, [0.68, 0.77, 0.85, 0.91]),
  };
}
