// Живой разговор: слушает, понимает, когда человек договорил, отвечает вслух и замолкает, если его перебили
const RATE = 16000;
const FRAME = 1024;
// На тишине распознавание иногда выдумывает титры
const GHOST = /^(продолжение следует|субтитры|редактор субтитров|спасибо за просмотр|thanks? (you )?for watching|you)[.!…\s]*/i;
const clean = (t) => t.replace(/```[\s\S]*?```/g, ' ').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/https?:\/\/\S+/g, ' ').replace(/[*_#`|>~]/g, '').replace(/\s+/g, ' ').trim();
// Законченные предложения и остаток, который ещё пишется
export function sentences(text, done) {
  const out = []; const re = /[^\n]*?(?:[.!?…]+(?=\s|$)|\n)/g; let at = 0; let m;
  while ((m = re.exec(text)) && m[0]) { if (!done && re.lastIndex === text.length && !/\n$/.test(m[0])) break; at = re.lastIndex; const s = clean(m[0]); if (s) out.push(s); }
  if (done && at < text.length) { const s = clean(text.slice(at)); if (s) out.push(s); at = text.length; }
  return { out, at };
}
export function createVoice({ el, icon, iconBtn, btn, toast, toWav, chat }) {
  const STATE = { open: tr('Включаем микрофон'), listen: tr('Говорите'), hear: tr('Слушаю'), read: tr('Разбираю слова'), think: tr('Думаю'), talk: tr('Отвечаю'), ask: tr('Нужен ваш ответ'), mute: tr('Микрофон выключен') };
  let box = null; let ctx; let stream; let node; let state = 'open'; let level = 0; let shown = 0;
  let muted = false; let voices = [];
  const spoken = new Map(); const alive = new Set(); let queue = 0; let turn = 0; let raf; let label; let line; let slot; let muteBtn; let asked = 0;
  const set = (s) => { state = s; if (!box) return; box.dataset.state = s; label.textContent = STATE[s]; };

  // ---------- речь ----------
  const loadVoices = () => { voices = speechSynthesis.getVoices(); };
  function voiceFor(text) {
    const lang = /[а-яё]/i.test(text) ? 'ru' : 'en';
    const mine = voices.filter((v) => v.lang.toLowerCase().startsWith(lang));
    return mine.find((v) => /natural|online|neural/i.test(v.name)) || mine.find((v) => /irina|google/i.test(v.name)) || mine[0];
  }
  function talk(text) {
    const u = new SpeechSynthesisUtterance(text);
    const v = voiceFor(text);
    if (v) { u.voice = v; u.lang = v.lang; } else u.lang = /[а-яё]/i.test(text) ? 'ru-RU' : 'en-US';
    u.rate = 1.08;
    const mine = turn;
    queue++;
    u.onstart = () => { if (mine === turn) { set('talk'); line.textContent = text; } };
    // Держим фразу в памяти и не ждём вечно: иногда Windows теряет её и не сообщает, что договорила
    alive.add(u);
    const timer = setTimeout(() => u.onend(), 7000 + text.length * 130);
    u.onend = u.onerror = () => { clearTimeout(timer); if (!alive.delete(u) || mine !== turn) return; queue--; settle(); };
    speechSynthesis.speak(u);
  }
  function hush() { turn++; queue = 0; speechSynthesis.cancel(); }
  let last = null;
  function settle() { if (!queue && last && state === 'talk' && last.status === 'working') set('think'); if (!queue && last && last.status === 'idle' && ['talk', 'think'].includes(state)) set(muted ? 'mute' : 'listen'); }

  // ---------- что происходит в чате ----------
  function onChat(log, c, askNode) {
    if (!box || !c) return;
    last = c;
    const from = log.findLastIndex((i) => i.type === 'user');
    const ask = log.findLast((i) => i.state === 'ask');
    slot.hidden = !ask;
    if (ask && asked !== ask.n) { asked = ask.n; slot.replaceChildren(askNode(ask)); hush(); set('ask'); talk(ask.tool === 'ask_user' ? ask.args.question : tr('Нужно ваше разрешение')); }
    if (!ask && asked) { asked = 0; slot.replaceChildren(); set('think'); }
    if (from < 0 || log[from].n <= skip) return;
    for (const i of log.slice(from + 1)) {
      if (i.type === 'error' && !spoken.has(i.n)) { spoken.set(i.n, 1); talk(tr('Не получилось ответить. Попробуйте ещё раз.')); }
      // Заминку не прячем за словом «Думаю»: пишем и один раз говорим, чего ждём
      if (i.type === 'note' && i.text !== tr('Остановлено')) { if (state === 'think') line.textContent = i.text; if (!spoken.has(i.n)) { spoken.set(i.n, 1); talk(/интернет|internet/.test(i.text) ? tr('Нет связи с интернетом, пробую снова') : /лимит|limit/.test(i.text) ? tr('Лимиты на паузе, подождите немного') : i.text); } }
      if (i.type !== 'text' || !i.text) continue;
      const at = spoken.get(i.n) || 0;
      const s = sentences(i.text.slice(at), !i.live);
      if (s.at) spoken.set(i.n, at + s.at);
      s.out.forEach(talk);
    }
    settle();
  }
  let skip = -1; // ответы, данные до начала разговора, вслух не читаем

  // ---------- микрофон ----------
  let floor = 0.006; let pre = []; let take = []; let loud = 0; let quiet = 0; let echo = 0; let talkAt = 0;
  function frame(data) {
    const f = new Float32Array(data);
    let sum = 0; for (const x of f) sum += x * x;
    const rms = Math.sqrt(sum / f.length);
    level = level * 0.6 + rms * 0.4;
    if (muted || ['open', 'read', 'ask'].includes(state)) return;
    const busy = state === 'talk' || state === 'think';
    if (state === 'talk') { if (!talkAt) talkAt = performance.now(); echo = Math.max(echo * 0.995, performance.now() - talkAt < 700 ? rms : 0); } else { talkAt = 0; if (!busy) echo = 0; }
    if (!take.length && rms < floor * 2.2) floor = floor * 0.97 + rms * 0.03;
    // Пока программа говорит сама, колонки слышны в микрофон: перебивает только голос заметно громче
    const need = Math.max(0.012, floor * 3.2, state === 'talk' ? Math.max(0.03, echo * 2.2) : 0);
    if (!take.length) {
      pre.push(f); if (pre.length > 8) pre.shift();
      loud = rms > need ? loud + 1 : 0;
      if (loud >= (busy ? 5 : 3)) { if (busy) { hush(); chat.stop(); } take = [...pre]; pre = []; quiet = 0; set('hear'); line.textContent = ''; }
      return;
    }
    take.push(f);
    quiet = rms < Math.max(0.009, floor * 2.4) ? quiet + 1 : 0;
    if (quiet >= 14 || take.length > (RATE / FRAME) * 60) { const all = take; take = []; loud = 0; if (all.length - quiet < 6) return set('listen'); send(all); }
  }
  async function send(frames) {
    set('read');
    const all = new Float32Array(frames.length * FRAME);
    frames.forEach((f, i) => all.set(f, i * FRAME));
    try {
      const res = await fetch('/api/voice', { method: 'POST', body: toWav(all) });
      const j = await res.json();
      if (!box) return;
      if (!res.ok) throw new Error(j.error.message);
      const text = (j.text || '').trim();
      if (!text || !text.replace(GHOST, '').trim()) return set('listen');
      line.textContent = text;
      hush(); set('think');
      await chat.say(text);
    } catch (e) { if (box) { toast(e.message); set(muted ? 'mute' : 'listen'); } }
  }

  // ---------- шар ----------
  function paint(canvas) {
    const g = canvas.getContext('2d');
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const colors = ['#7a5cff', '#ff7aa8', '#4c8bf5'];
    const size = canvas.width;
    const loop = (t) => {
      if (!box) return;
      const goal = state === 'talk' ? 0.35 + 0.3 * Math.abs(Math.sin(t / 170) * Math.sin(t / 410)) : state === 'think' || state === 'read' ? 0.18 : muted ? 0 : Math.min(1, level * 9);
      shown += (goal - shown) * 0.16;
      const s = still ? 0 : t / 1000 * (state === 'think' || state === 'read' ? 2.6 : 1);
      const r = size * (0.27 + shown * 0.09);
      g.clearRect(0, 0, size, size);
      g.save();
      g.beginPath();
      for (let i = 0; i <= 90; i++) {
        const a = (i / 90) * Math.PI * 2;
        const w = 1 + (0.02 + shown * 0.09) * Math.sin(a * 2 + s * 1.7) + (0.015 + shown * 0.06) * Math.sin(a * 3 - s * 2.3);
        g[i ? 'lineTo' : 'moveTo'](size / 2 + Math.cos(a) * r * w, size / 2 + Math.sin(a) * r * w);
      }
      g.closePath(); g.clip();
      g.fillStyle = muted ? '#6b6b75' : '#5a3fe0'; g.fillRect(0, 0, size, size);
      if (!muted) colors.forEach((c, i) => {
        const a = s * (0.7 + i * 0.23) + i * 2.1;
        const x = size / 2 + Math.cos(a) * r * 0.55; const y = size / 2 + Math.sin(a * 1.2) * r * 0.55;
        const p = g.createRadialGradient(x, y, 0, x, y, r * 1.15);
        p.addColorStop(0, c); p.addColorStop(1, `${c}00`);
        g.fillStyle = p; g.fillRect(0, 0, size, size);
      });
      const shine = g.createRadialGradient(size / 2 - r * 0.35, size / 2 - r * 0.45, 0, size / 2 - r * 0.35, size / 2 - r * 0.45, r);
      shine.addColorStop(0, '#ffffff66'); shine.addColorStop(1, '#ffffff00');
      g.fillStyle = shine; g.fillRect(0, 0, size, size);
      g.restore();
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
  }

  async function open() {
    if (box) return;
    const canvas = el('canvas', { width: 640, height: 640, className: 'orb', ariaHidden: 'true' });
    label = el('b', { role: 'status' }); line = el('p', {}); slot = el('div', { className: 'voice-ask', hidden: true });
    muteBtn = iconBtn('mic', tr('Выключить микрофон'), () => { muted = !muted; muteBtn.classList.toggle('off', muted); muteBtn.title = muteBtn.ariaLabel = muted ? tr('Включить микрофон') : tr('Выключить микрофон'); take = []; if (muted) { if (['listen', 'hear'].includes(state)) set('mute'); } else if (state === 'mute') set('listen'); });
    box = el('div', { className: 'voice', role: 'dialog', ariaLabel: tr('Разговор голосом') }, el('button', { type: 'button', className: 'orb-hit', ariaLabel: tr('Перебить'), title: tr('Нажмите, чтобы перебить'), onclick: () => { if (['talk', 'think'].includes(state)) { hush(); chat.stop(); set(muted ? 'mute' : 'listen'); } } }, canvas), label, line, slot, el('div', { className: 'voice-end' }, muteBtn, iconBtn('x', tr('Закончить разговор'), close)));
    document.body.append(box);
    muted = false; asked = 0; last = null; spoken.clear(); skip = chat.lastN(); set('open');
    paint(canvas);
    loadVoices(); speechSynthesis.onvoiceschanged = loadVoices;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    } catch { close(); return toast(tr('Разрешите доступ к микрофону')); }
    if (!box) return stream.getTracks().forEach((t) => t.stop());
    ctx = new AudioContext({ sampleRate: RATE });
    node = ctx.createScriptProcessor(FRAME, 1, 1);
    node.onaudioprocess = (e) => frame(e.inputBuffer.getChannelData(0));
    ctx.createMediaStreamSource(stream).connect(node); node.connect(ctx.destination);
    set('listen');
    chat.watch(onChat);
    if (voices.length && !voiceFor(tr('привет'))) toast(tr('В Windows нет русского голоса. Добавьте его: Параметры, Время и язык, Речь'));
  }
  function close() {
    if (!box) return;
    hush(); chat.watch(null); cancelAnimationFrame(raf);
    stream?.getTracks().forEach((t) => t.stop()); if (node) node.onaudioprocess = null; ctx?.close(); stream = node = ctx = null; take = []; pre = [];
    const b = box; box = null; b.classList.add('out'); setTimeout(() => b.remove(), 220);
  }
  addEventListener('keydown', (e) => { if (box && e.key === 'Escape') close(); });
  return { open, close, get on() { return Boolean(box); } };
}
