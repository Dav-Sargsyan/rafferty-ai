// Режим «Вместе»: несколько сильных моделей решают одну задачу сообща.
// План, одновременная работа, обсуждение. Общий ответ потом собирает главная модель в обычном разговоре:
// только она меняет файлы и нажимает кнопки, поэтому работа остальных ничего не затрёт.
import { judge } from './judge.mjs';

const clip = (s, n) => (s.length > n ? `${s.slice(0, n)}\n(shortened)` : s);
const json = (s) => { try { return JSON.parse(/\{[\s\S]*\}/.exec(s)?.[0]); } catch { return null; } };
// plan, work, talk - сколько всего ждём; grace - сколько ждём последнюю, когда остальные закончили
export const LIMITS = { plan: 20_000, stuck: 25_000, work: 110_000, talk: 70_000, grace: 25_000, steps: 3 };

// Простой вопрос всей командой решать незачем
export const worthIt = (messages) => judge(messages).level > 0;

// Ответ в обсуждении: «TO 2: замечание», потом «REVISED:» и исправленная работа
export function parseTalk(text, me, count) {
  const at = /^[\s*#>]*REVISED\b[\s*]*:?[ \t*]*/im.exec(text);
  const head = at ? text.slice(0, at.index) : text;
  const notes = [];
  for (const m of head.matchAll(/^[\s*#>-]*TO\s*(\d)\b[\s*]*:[\s*]*([\s\S]*?)(?=^[\s*#>-]*TO\s*\d\b|(?![\s\S]))/gim)) {
    const to = Number(m[1]); const said = m[2].trim().slice(0, 700);
    if (to === me || to < 1 || to > count || !said || notes.some((n) => n.to === to)) continue;
    // «OK. Всё посчитано верно» это согласие, а «OK, но сумма другая» уже замечание
    const fine = /^(ok|ок|okay|no issues|all good)(?![a-zа-яё])/i.test(said) && !/(^|[^a-zа-яё])(but|however|except|though|но|однако|кроме|только|хотя)(?![a-zа-яё])/i.test(said);
    notes.push(fine ? { to, ok: true } : { to, text: said });
  }
  const own = at ? text.slice(at.index + at[0].length).trim() : '';
  return { notes, text: own.length > 40 ? own : '' };
}

// Ждём всех, но отставшую не дольше отведённого
async function together(list, run, signal, limit, grace) {
  let left = list.length; let good = 0;
  const late = new Map(list.map((m) => [m, new AbortController()]));
  const cutOff = () => late.forEach((a) => a.abort());
  const all = setTimeout(cutOff, limit); let tail;
  try {
    return await Promise.all(list.map(async (m) => {
      const own = AbortSignal.any([signal, late.get(m).signal]);
      try { const r = await run(m, own); good++; return r; } catch (e) { m.late = late.get(m).signal.aborted; m.why = e.message; return null; } finally { left--; if (left === 1 && good) tail = setTimeout(cutOff, grace); }
    }));
  } finally { clearTimeout(all); clearTimeout(tail); }
}

// crew: [{ lane: [[имя, сила]] } или { model }], первая главная. bench: запасные, по одной записи на создателя. ask: один вопрос модели. use: выполнить поиск или чтение
export async function teamwork({ crew, bench = [], messages, tools, rules, today, ask, use, show, signal, limits = {} }) {
  const lim = { ...LIMITS, ...limits };
  const team = crew.map((x, k) => ({ id: k + 1, via: x.lane?.[0][0] || x.model, title: '', task: '', state: 'wait', doing: '', size: 0, text: '', notes: [] }));
  const seats = [...crew]; const spare = [...bench];
  const out = { stage: 'plan', mode: '', crew: team };
  const push = () => show(out);
  const gone = () => { if (signal.aborted) throw new Error('stopped'); };
  const call = async (m, list, own, withTools) => {
    let sent = 0; let heard = false;
    const hush = new AbortController();
    const timer = spare.length ? setTimeout(() => { if (!heard) hush.abort(); }, lim.stuck) : 0;
    let r;
    try { r = await ask({ ...seats[m.id - 1], prefer: m.real || '', messages: list, tools: withTools, signal: AbortSignal.any([own, hush.signal]), onThink: () => { heard = true; },
      onText: (s) => { heard = true; m.size += s.length; if (m.doing !== 'write' || m.size - sent > 400) { m.doing = 'write'; sent = m.size; push(); } },
      onReset: () => { m.size = 0; sent = 0; }, onWait: () => { m.doing = 'pause'; push(); } });
    } catch (e) {
      if (own.aborted || !spare.length) throw e;
      // Отказала или молчит: место занимает запасная
      const lane = spare.shift(); seats[m.id - 1] = { lane };
      m.via = lane[0][0]; m.real = ''; m.size = 0; m.doing = 'think'; push();
      return call(m, list, own, withTools);
    } finally { clearTimeout(timer); }
    m.via = m.real = r.via;
    return r.message;
  };
  push();

  // ---------- план ----------
  // Делит задачу самая быстрая модель: медленный план задержал бы всех
  const [planned] = await together([{}], async (m, own) => (await ask({ model: 'auto/fast', messages: [
    { role: 'system', content: `You lead a team of ${team.length} strong AI models working on one request of the user. Decide how to work.
"split": the request has parts that can be done separately. Give each member one part with everything it must know. The parts must fit together and cover the whole request.
"same": it is one question or problem. Every member solves all of it alone, each from a different angle: another method, viewpoint or role.
Prefer "split" for building, long writing and research, "same" for reasoning, calculations, choices and judgement.
Titles are two to four words in the language of the user.
Reply only with JSON: {"mode":"split","parts":[{"title":"...","task":"..."}]} with exactly ${team.length} parts.` }, ...messages], tools: [], signal: own })).message, signal, lim.plan, lim.plan);
  gone();
  const plan = json(planned?.content || '') || {};
  const parts = Array.isArray(plan.parts) ? plan.parts.filter((p) => p && p.task) : [];
  out.mode = plan.mode === 'split' && parts.length === team.length ? 'split' : 'same';
  for (const m of team) { const p = parts[m.id - 1]; m.title = String(p?.title || '').slice(0, 60); m.task = clip(String(p?.task || ''), 3000); m.state = 'run'; m.doing = 'think'; m.size = 0; }
  out.stage = 'work'; push();

  // ---------- работа ----------
  const who = (m) => `You are member ${m.id} of a team of ${team.length} AI models working at the same time on one request of the user. ${rules} Today is ${today}. Answer in the language of the user. Write formulas as plain text, without LaTeX.`;
  const mine = (m) => (m.task ? `${out.mode === 'split' ? 'Your part' : 'Solve the whole request. Your angle'}: ${m.task}` : 'Solve the whole request yourself.');
  await together(team, async (m, own) => {
    const list = [{ role: 'system', content: `${who(m)}\n\n${mine(m)}\n\nGive the actual content, code or solution, complete and compact, not advice on how to do it. No introductions. Use tools when facts may have changed or must be exact, several at once. You cannot change files or run programs: the lead will put everything together. Say plainly what you are not sure of.` },
      ...messages, { role: 'user', content: `(${mine(m)})` }];
    const began = Date.now();
    for (let i = 0; i <= lim.steps; i++) {
      const msg = await call(m, list, own, i < lim.steps ? tools : []);
      if (own.aborted) throw new Error('late');
      if (!msg.tool_calls?.length || i === lim.steps) {
        if (!msg.content?.trim()) throw new Error('empty');
        m.text = clip(msg.content.trim(), 14_000); m.state = 'done'; m.doing = ''; m.ms = Date.now() - began; push();
        return true;
      }
      list.push(msg);
      const results = await Promise.all(msg.tool_calls.map(async (x) => {
        try { const a = JSON.parse(x.function.arguments || '{}') || {}; m.doing = x.function.name; m.about = String(a.query || a.url || a.path || a.text || '').slice(0, 120); m.did = (m.did || 0) + 1; push(); return await use(x.function.name, a, own); } catch (e) { return `Error: ${e.message}`; }
      }));
      msg.tool_calls.forEach((x, k) => list.push({ role: 'tool', tool_call_id: x.id, content: String(results[k]) }));
      m.doing = 'think'; m.size = 0; push();
    }
    return false;
  }, signal, lim.work, lim.grace);
  gone();
  for (const m of team) if (m.state !== 'done') { m.state = m.late ? 'late' : 'failed'; m.doing = ''; }
  const done = team.filter((m) => m.state === 'done');
  if (!done.length) { push(); return { out, brief: '' }; }

  // ---------- обсуждение ----------
  const request = { role: 'user', content: '(Above is the request of the user. Below is what the team made.)' };
  const works = (me) => done.map((m) => `## Member ${m.id}${m === me ? ' (this is you)' : ''}${m.title ? `: ${m.title}` : ''}\n${m.text}`).join('\n\n');
  if (done.length > 1) {
    out.stage = 'talk';
    for (const m of done) { m.state = 'talk'; m.doing = 'read'; m.size = 0; }
    push();
    await together(done, async (m, own) => {
      const others = done.filter((x) => x !== m);
      const msg = await call(m, [{ role: 'system', content: who(m) }, ...messages, request, { role: 'user', content: `${works(m)}\n\n---\nCheck the work of the other members against the request: factual mistakes, wrong logic or calculations, gaps, ${out.mode === 'split' ? 'parts that do not fit together' : 'points where you disagree'}. Be concrete and do not nitpick style. Then improve your own work with what you learned. If you are right, keep your position.
Reply exactly in this form, with the words TO and REVISED in English:
${others.map((x) => `TO ${x.id}: one or two short sentences, or OK`).join('\n')}
REVISED:
your complete improved work, or the single word SAME` }], own, []);
      if (own.aborted) throw new Error('late');
      const r = parseTalk(msg.content || '', m.id, team.length);
      m.notes = r.notes.filter((n) => others.some((x) => x.id === n.to));
      if (r.text) m.next = clip(r.text, 14_000);
      m.state = 'done'; m.doing = ''; push();
      return true;
    }, signal, lim.talk, lim.grace * 0.7);
    gone();
    for (const m of done) { m.state = 'done'; m.doing = ''; if (m.next) { m.fixed = m.next !== m.text; m.text = m.next; delete m.next; } }
  }
  out.stage = 'final'; push();
  const said = done.flatMap((m) => m.notes.filter((n) => n.text).map((n) => `Member ${m.id} to member ${n.to}: ${n.text}`)).join('\n');
  // Чужая часть пропала вместе с моделью: главная доделает её сама
  const lost = out.mode === 'split' ? team.filter((m) => !done.includes(m)).map((m) => `- ${m.title}: ${m.task}`).join('\n') : '';
  const brief = `(${done.length > 1 ? `A team of ${done.length} AI models, you among them, has worked on this request.` : 'Another AI model has drafted this work.'}\n\n${works()}\n\n## Remarks they made to each other (some are already taken into account)\n${said || 'none'}${lost ? `\n\n## Parts nobody delivered, do them yourself in full\n${lost}` : ''}\n\n---\nNow finish the work. Give the user one complete result, not a report on who did what: take the best of each, make the parts fit together, fix what the remarks show to be wrong. Check disputed facts and calculations yourself, with tools if needed. If something important stays disputed and cannot be checked, say so plainly in one sentence. If the request needs a file, page or document, make it with tools. Start right with the answer: never mention the team, its members, this message or that anything was checked.)`;
  return { out, brief };
}
