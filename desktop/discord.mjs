// Показывает Rafferty AI в профиле Discord. Только чем программа занята, без тем, вопросов и имён файлов
import net from 'node:net';
import crypto from 'node:crypto';
import { plain } from './updater.mjs';

// Номер приложения с discord.com/developers. Это не секрет: он виден всем, у кого включён показ
export const APP_ID = '901796619027095572';
const PAGE = 'https://github.com/Dav-Sargsyan/rafferty-ai';
const IMAGES = 'https://raw.githubusercontent.com/Dav-Sargsyan/rafferty-ai/main/docs';
// Номер в адресе меняем вместе с картинками: Discord надолго запоминает прежние
const gif = (name) => `${IMAGES}/discord/${name}.gif?v=3`;
const SCENE = { 'Ищет в интернете': 'search', 'Работает на сайтах': 'search', 'Рисует картинку': 'draw', 'Снимает видео': 'video', 'Готовит документ': 'doc', 'Планирует дела': 'doc', 'Делает страницу': 'code', 'Работает с файлами': 'code', 'Пишет код': 'code', 'Управляет компьютером': 'screen', 'Разговаривает голосом': 'voice' };
const GAP = 5000; // Discord не любит частых обновлений

const DOING = {
  web_search: 'Ищет в интернете', read_page: 'Ищет в интернете', draw_image: 'Рисует картинку', make_video: 'Снимает видео', make_document: 'Готовит документ', show_page: 'Делает страницу',
  use_files: 'Работает с файлами', list_files: 'Работает с файлами', read_file: 'Работает с файлами', search_files: 'Работает с файлами', write_file: 'Пишет код', edit_file: 'Пишет код', run_command: 'Пишет код', command_output: 'Пишет код',
  use_browser: 'Работает на сайтах', browser: 'Работает на сайтах', use_computer: 'Управляет компьютером', computer: 'Управляет компьютером', second_look: 'Перепроверяет ответ', team: 'Решает задачу командой', delegate: 'Поручает дело помощникам', schedule: 'Планирует дела',
};
const pretty = (via) => String(via || '').split('/').pop().replace(/[:-]free$/i, '').split(/[-_: ]+/).map((w) => (/^(gpt|oss|glm|vl|\d+b|a\d+b)$/i.test(w) ? w.toUpperCase() : w.charAt(0).toUpperCase() + w.slice(1))).join(' ').slice(0, 60);

// Из событий чата складывает одну короткую строку
export function createStory(began = Date.now(), tr = plain) {
  const chats = new Map();
  return {
    take(e) {
      if (!e.chat) return;
      if (e.gone) { chats.delete(e.chat); return; }
      const c = chats.get(e.chat) || {};
      if (e.meta) { if (e.meta.status !== c.status && e.meta.status === 'working') c.tool = ''; c.status = e.meta.status; c.voice = Boolean(e.meta.voice); }
      if (e.item?.type === 'step') c.tool = e.item.tool;
      if (e.item?.via) c.via = e.item.via;
      c.at = Date.now();
      chats.set(e.chat, c);
    },
    activity() {
      const busy = [...chats.values()].filter((c) => c.status === 'working' || c.status === 'waiting').sort((a, b) => b.at - a.at)[0];
      const via = pretty([...chats.values()].filter((c) => c.via).sort((a, b) => b.at - a.at)[0]?.via);
      const details = !busy ? 'Все ИИ в одном окне' : busy.voice ? 'Разговаривает голосом' : DOING[busy.tool] || 'Думает над ответом';
      return { idle: !busy, show: {
        type: 0, details: tr(details), ...(via && { state: tr`Модель ${via}` }), timestamps: { start: Math.floor(began / 1000) },
        assets: busy ? { large_image: gif(SCENE[details] || 'think'), large_text: tr(details), small_image: `${IMAGES}/discord.png?v=3`, small_text: 'Rafferty AI' } : { large_image: gif('idle'), large_text: 'Rafferty AI' }, buttons: [{ label: tr('Скачать Rafferty AI'), url: PAGE }], instance: false,
      } };
    },
  };
}

const pack = (op, data) => { const body = Buffer.from(JSON.stringify(data)); const head = Buffer.alloc(8); head.writeInt32LE(op, 0); head.writeInt32LE(body.length, 4); return Buffer.concat([head, body]); };

export function createDiscord({ id = APP_ID, pid = process.pid, pipe = (n) => `\\\\?\\pipe\\discord-ipc-${n}`, gap = GAP, retry = 20_000, tr = plain } = {}) {
  let on = false; let socket = null; let ready = false; let want = null; let sent = ''; let last = 0; let timer; let again; let error = '';
  const push = () => {
    clearTimeout(timer);
    if (!ready || !socket) return;
    const text = JSON.stringify(want);
    if (text === sent) return;
    const wait = last + gap - Date.now();
    if (wait > 0) { timer = setTimeout(push, wait); timer.unref?.(); return; }
    last = Date.now(); sent = text;
    socket.write(pack(1, { cmd: 'SET_ACTIVITY', args: { pid, activity: want }, nonce: crypto.randomUUID() }));
  };
  const lost = () => { socket = null; ready = false; sent = ''; clearTimeout(timer); clearTimeout(again); if (on) { again = setTimeout(() => connect(0), retry); again.unref?.(); } };
  // Discord открывает канал с номером от 0 до 9, смотря сколько его копий запущено
  function connect(n) {
    if (!on || socket || !id) return;
    if (n > 9) return lost();
    const s = net.connect(pipe(n)); let buf = Buffer.alloc(0); let live = false;
    s.on('connect', () => { live = true; socket = s; s.write(pack(0, { v: 1, client_id: id })); });
    s.on('data', (d) => {
      buf = Buffer.concat([buf, d]);
      while (buf.length >= 8) {
        const size = buf.readInt32LE(4);
        if (size < 0 || size > 1e6) return s.destroy();
        if (buf.length < 8 + size) return;
        const op = buf.readInt32LE(0); let m = {};
        try { m = JSON.parse(buf.subarray(8, 8 + size)); } catch { /* пропустим */ }
        buf = buf.subarray(8 + size);
        if (op === 3) s.write(pack(4, m));
        else if (op === 2) { error = m.message || tr('Discord закрыл связь'); s.end(); } else if (m.evt === 'READY') { ready = true; error = ''; push(); } else if (m.evt === 'ERROR') error = m.data?.message || tr('Discord не принял показ');
      }
    });
    s.on('error', () => {});
    s.on('close', () => { if (live) { if (socket === s) lost(); } else connect(n + 1); });
  }
  return {
    available: Boolean(id),
    set(activity) { want = activity; push(); },
    turn(next) {
      if (next === on) return;
      on = next;
      if (on) return connect(0);
      clearTimeout(timer); clearTimeout(again);
      const s = socket; socket = null; ready = false; sent = '';
      // Закрыли канал, и Discord сам убирает показ
      s?.end();
    },
    state: () => ({ on, ready, error }),
  };
}
