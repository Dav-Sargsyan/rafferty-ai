// Дела по расписанию, доступ с телефона и настройки самой программы
export function createPlans(ui) {
  const { $, el, icon, iconBtn, btn, api, toast, tryDo, openBox, closeBox, confirmBox, menu, chat, enter } = ui;
  let list = [];
  const DAYS = ['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс'];
  const MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
  const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const toggle = (on, label, run) => { const b = el('button', { type: 'button', className: 'switch', role: 'switch', ariaChecked: String(on), ariaLabel: label, onclick: () => { b.ariaChecked = String(b.ariaChecked !== 'true'); run(b.ariaChecked === 'true', b); } }, el('i')); return b; };
  function near(t) {
    const d = new Date(t); const day = Math.round((new Date(t).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / 864e5);
    const at = d.toLocaleTimeString('ru', { hour: '2-digit', minute: '2-digit' });
    return `${{ '-1': 'вчера', 0: 'сегодня', 1: 'завтра' }[day] || `${d.getDate()} ${MONTHS[d.getMonth()]}`} в ${at}`;
  }

  // ---------- форма ----------
  function timeField(value, change) {
    let [h, m] = value.split(':').map(Number);
    const say = () => change(`${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`);
    const part = (label, get, put, max, step) => {
      const f = el('input', { inputMode: 'numeric', maxLength: 2, ariaLabel: label, value: String(get()).padStart(2, '0'), autocomplete: 'off' });
      const turn = (k) => { put((get() + k + max) % max); f.value = String(get()).padStart(2, '0'); say(); };
      f.onfocus = () => f.select();
      f.oninput = () => { f.value = f.value.replace(/\D/g, ''); const n = Number(f.value); if (f.value && n < max) { put(n); say(); } if (f.value.length === 2 && f.nextElementSibling?.nextElementSibling?.tagName === 'INPUT') f.nextElementSibling.nextElementSibling.focus(); };
      f.onblur = () => { f.value = String(get()).padStart(2, '0'); };
      f.onkeydown = (e) => { if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); turn(e.key === 'ArrowUp' ? step : -step); } };
      f.onwheel = (e) => { e.preventDefault(); turn(e.deltaY < 0 ? step : -step); };
      return f;
    };
    const box = el('div', { className: 'clock' }, part('Часы', () => h, (v) => { h = v; }, 24, 1), el('span', { textContent: ':' }), part('Минуты', () => m, (v) => { m = v; }, 60, 5));
    return { box, set(v) { [h, m] = v.split(':').map(Number); const f = box.querySelectorAll('input'); f[0].value = v.slice(0, 2); f[1].value = v.slice(3); say(); } };
  }
  function calendar(value, change) {
    let month = new Date(`${value}T00:00`); month.setDate(1);
    const box = el('div', { className: 'cal' });
    const paint = () => {
      const today = iso(new Date()); const first = (month.getDay() + 6) % 7; const n = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
      const go = (k) => { month = new Date(month.getFullYear(), month.getMonth() + k, 1); paint(); };
      const name = month.toLocaleDateString('ru', { month: 'long', year: 'numeric' }).replace(' г.', '');
      const back = iconBtn('right', 'Прошлый месяц', () => go(-1)); back.classList.add('back'); back.disabled = iso(month).slice(0, 7) <= today.slice(0, 7);
      box.replaceChildren(el('header', {}, back, el('b', { textContent: name[0].toUpperCase() + name.slice(1) }), iconBtn('right', 'Следующий месяц', () => go(1))),
        el('div', { className: 'grid7' }, DAYS.map((d) => el('small', { textContent: d })), Array.from({ length: first }, () => el('span')), Array.from({ length: n }, (_, i) => {
          const d = iso(new Date(month.getFullYear(), month.getMonth(), i + 1));
          return el('button', { type: 'button', textContent: String(i + 1), disabled: d < today, className: `${d === value ? 'on' : ''}${d === today ? ' now' : ''}`, ariaPressed: String(d === value), onclick: () => { value = d; change(d); paint(); } });
        })));
    };
    paint();
    return box;
  }
  const KINDS = { daily: 'Каждый день', weekly: 'По дням', once: 'Один раз', interval: 'По кругу' };
  const EVERY = [[15, '15 мин'], [30, '30 мин'], [60, '1 час'], [180, '3 часа'], [360, '6 часов'], [720, '12 часов']];
  function form(t, start = {}) {
    const soon = new Date(Date.now() + 36e5);
    const w = { kind: 'daily', at: '09:00', days: [1, 2, 3, 4, 5], date: iso(soon), minutes: 60, ...(t || start).when };
    const area = el('textarea', { value: (t || start).task || '', rows: 3, placeholder: 'Что сделать. Например: найди главные новости про ИИ и расскажи коротко', ariaLabel: 'Что сделать', id: 'planTask' });
    const note = el('p'); const kinds = el('div', { className: 'pills' }); const body = el('div', { className: 'when' });
    const pill = (text, on, run) => el('button', { type: 'button', className: `pill${on ? ' on' : ''}`, ariaPressed: String(on), textContent: text, onclick: run });
    const paint = () => {
      kinds.replaceChildren(...Object.entries(KINDS).map(([k, text]) => pill(text, w.kind === k, () => { w.kind = k; paint(); })));
      const time = timeField(w.at, (v) => { w.at = v; });
      const parts = [];
      if (w.kind === 'interval') parts.push(el('div', { className: 'pills' }, EVERY.map(([m, text]) => pill(text, w.minutes === m, () => { w.minutes = m; paint(); }))));
      if (w.kind === 'weekly') parts.push(el('div', { className: 'week' }, DAYS.map((d, i) => pill(d, w.days.includes(i + 1), () => { w.days = w.days.includes(i + 1) ? w.days.filter((x) => x !== i + 1) : [...w.days, i + 1]; paint(); }))));
      if (w.kind === 'once') parts.push(calendar(w.date, (d) => { w.date = d; }));
      if (w.kind !== 'interval') parts.push(el('div', { className: 'time' }, time.box, el('div', { className: 'pills' }, [['Утром', '09:00'], ['Днём', '14:00'], ['Вечером', '19:00']].map(([text, v]) => pill(text, false, () => time.set(v))))));
      body.replaceChildren(...parts);
    };
    paint();
    openBox('plan-box', el('h2', { textContent: t ? 'Изменить дело' : 'Новое дело' }), el('form', { onsubmit: async (e) => {
      e.preventDefault();
      const task = area.value.trim();
      if (!task) { area.focus(); note.className = 'bad'; note.textContent = 'Напишите, что сделать'; return; }
      const data = { task, when: { kind: w.kind, at: w.at, date: w.date, days: w.days, minutes: w.minutes }, ...(!t && { title: start.title || (task.length > 60 ? `${task.slice(0, 58).replace(/\s+\S*$/, '')}…` : task).replace(/\n/g, ' ') }) };
      try { await api(t ? `/api/schedule/${t.id}` : '/api/schedule', t ? 'PATCH' : 'POST', data); closeBox(); toast(t ? 'Сохранено' : 'Запланировано'); await load(); } catch (x) { note.className = 'bad'; note.textContent = x.message; }
    } }, area, kinds, body, note, el('div', { className: 'end' }, btn('Отмена', closeBox), el('button', { type: 'submit', className: 'btn main', textContent: t ? 'Сохранить' : 'Запланировать' }))));
    area.focus();
  }

  // ---------- страница ----------
  const IDEAS = [
    { icon: 'globe', title: 'Новости утром', text: 'Каждый день в 09:00', task: 'Найди 5 главных новостей за последние сутки и перескажи каждую в двух предложениях. Дай ссылки.', when: { kind: 'daily', at: '09:00' } },
    { icon: 'search', title: 'Следить за ценой', text: 'Каждые 6 часов', task: 'Проверь цену на (название товара и ссылка). Напиши, изменилась ли она, и где сейчас дешевле.', when: { kind: 'interval', minutes: 360 } },
    { icon: 'list', title: 'Итоги недели', text: 'По пятницам в 18:00', task: 'Помоги подвести итоги недели: спроси, что сделано, что нет, и составь план на следующую.', when: { kind: 'weekly', at: '18:00', days: [5] } },
  ];
  function row(t) {
    const run = () => tryDo(async () => { const r = await api(`/api/schedule/${t.id}/run`, 'POST', {}); chat.open(r.chat); });
    return el('div', { className: `item${t.on ? '' : ' off'}` }, el('span', { className: 'badge-icon' }, icon('clock')), el('button', { type: 'button', className: 'what plain', title: t.task, onclick: () => (t.chat ? chat.open(t.chat) : form(t)) }, el('b', { textContent: t.title }), el('small', { textContent: `${t.text[0].toUpperCase()}${t.text.slice(1)}${t.on && t.next && t.when.kind !== 'once' ? `. Дальше ${near(t.next)}` : ''}` }), t.last ? el('small', { textContent: `Выполнено ${near(t.last)}, нажмите, чтобы открыть` }) : '', t.error ? el('small', { className: 'bad', textContent: t.error }) : ''),
      iconBtn('dots', `Действия: ${t.title}`, (e) => menu(e.currentTarget, [{ icon: 'right', text: 'Выполнить сейчас', run }, { icon: 'edit', text: 'Изменить', run: () => form(t) }, { icon: 'trash', text: 'Удалить', danger: true, run: () => confirmBox('Удалить дело?', `«${t.title}» больше не будет выполняться. Прежние ответы останутся в чатах.`, 'Удалить', async () => { await api(`/api/schedule/${t.id}`, 'DELETE'); await load(); }) }])),
      toggle(t.on, `Включено: ${t.title}`, (on) => tryDo(async () => { await api(`/api/schedule/${t.id}`, 'PATCH', { on }); await load(); })));
  }
  function render() {
    const awake = window.desktop ? 'Программа выполнит их сама, даже если окно закрыто и она осталась у часов.' : 'Дела выполняются, пока программа запущена.';
    $('plans').replaceChildren(el('div', { className: 'head-row' }, el('h1', { textContent: 'Расписание' }), list.length ? btn('Новое дело', () => form(), 'main') : ''), el('p', { textContent: `Поручите то, что повторяется. ${awake}` }),
      list.length ? el('div', { className: 'list' }, list.map(row)) : el('div', { className: 'cards three' }, IDEAS.map((i) => el('button', { type: 'button', className: 'kind', onclick: () => form(null, i) }, icon(i.icon), el('b', { textContent: i.title }), el('small', { textContent: i.text })))),
      list.length ? '' : el('div', { className: 'end-row' }, btn('Своё дело', () => form(), 'main')));
  }
  async function load() { list = await api('/api/schedule').catch(() => list); if (!$('view-plans').hidden) render(); }

  // ---------- телефон ----------
  async function phone(box) {
    const { default: qrcode } = await import('/qr.mjs');
    let s = await api('/api/phone');
    const set = (b) => tryDo(async () => { try { s = await api('/api/phone', 'POST', b); } finally { paint(); } });
    const paint = () => {
      const out = [el('div', { className: 'list' }, el('div', { className: 'item' }, el('span', { className: 'badge-icon' }, icon('phone')), el('div', { className: 'what' }, el('b', { textContent: 'Открывать с телефона' }), el('small', { textContent: 'Те же чаты и модели в браузере телефона. Работает дома, в одной сети Wi-Fi с компьютером.' })), toggle(s.on, 'Открывать с телефона', (on) => set({ on }))))];
      if (s.on && s.links[0]) {
        const q = qrcode(0, 'M'); q.addData(s.links[0].url); q.make();
        const n = q.getModuleCount(); let d = '';
        for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += `M${x} ${y}h1v1h-1z`;
        const t = document.createElement('template'); t.innerHTML = `<svg class="qr" viewBox="-3 -3 ${n + 6} ${n + 6}" role="img" aria-label="Код для телефона" shape-rendering="crispEdges"><path d="${d}"/></svg>`;
        out.push(el('div', { className: 'qrbox' }, t.content.firstChild, el('div', {}, el('ol', {}, ['Подключите телефон к тому же Wi-Fi', 'Наведите камеру на код и откройте ссылку', 'Добавьте страницу на главный экран'].map((x) => el('li', { textContent: x }))), el('p', { textContent: 'Если Windows спросит про доступ к сети, разрешите его для частных сетей.' }), el('div', { className: 'permit' }, btn('Скопировать ссылку', (e) => navigator.clipboard.writeText(s.links[0].url).then(() => toast('Скопировано'))), btn('Отключить все телефоны', () => confirmBox('Отключить все телефоны?', 'Старый код перестанет работать, понадобится отсканировать новый.', 'Отключить', () => set({ on: true, reset: true })))))));
        out.push(el('p', { className: 'src-note', textContent: 'Никому не показывайте этот код: по нему открываются ваши чаты. В чужих и общих сетях Wi-Fi лучше выключать. Ключи с телефона не видны и не меняются.' }));
      } else if (s.on) out.push(el('p', { className: 'src-note', textContent: 'Компьютер сейчас не подключён к домашней сети.' }));
      box.replaceChildren(...out);
    };
    paint();
  }

  // ---------- доступ к сервисам ----------
  let checked = null; // последняя проверка живёт, пока открыта программа
  async function access(box, refresh) {
    let s = await api('/api/net'); let typing = false; let looking = false;
    const save = async (b) => { s = await api('/api/net', 'POST', b); typing = false; checked = null; paint(); refresh(); };
    const HOW = { open: ['', 'Открывается'], proxy: ['', 'Через прокси'], closed: ['wait', 'Не пускает'], broken: ['wait', 'Сбой у сервиса'], lost: ['wait', 'Нет связи'] };
    const look = async () => { looking = true; paint(); try { checked = await api('/api/net/check', 'POST', {}); } catch (e) { toast(e.message); } looking = false; paint(); refresh(); };
    function paint() {
      const way = (mode, title, text) => { const on = typing ? mode === 'own' : s.mode === mode; return el('button', { type: 'button', role: 'radio', ariaChecked: String(on), className: 'way', onclick: () => { if (mode === 'own' && !s.own) { typing = true; paint(); box.querySelector('#proxyField').focus(); } else if (on) { if (typing) { typing = false; paint(); } } else tryDo(() => save({ mode })); } }, el('i'), el('span', { className: 'what' }, el('b', { textContent: title }), el('small', { textContent: text }))); };
      const out = [el('p', { className: 'src-note first', textContent: 'Некоторые сервисы не пускают из России и ещё ряда стран, а часть не открывается у провайдера. Без них программа тоже работает: «Авто» берёт тех, кто доступен. Чтобы вернуть остальных, нужен VPN или прокси.' }),
        el('div', { className: 'list', role: 'radiogroup', ariaLabel: 'Как выходить в интернет' },
          way('auto', 'Как в Windows', s.system ? `Сейчас в Windows включён прокси ${s.system}, программа идёт через него` : 'Включите VPN, и программа подхватит его сама'),
          way('own', 'Через свой прокси', s.own ? `${s.own}. Только для сервисов, которые сами не открываются` : 'Только для сервисов, которые сами не открываются'),
          way('off', 'Всегда напрямую', 'Не использовать прокси, даже если он включён в Windows'))];
      if (typing || s.mode === 'own') {
        const field = el('input', { id: 'proxyField', placeholder: 'socks5://127.0.0.1:1080 или http://логин:пароль@адрес:порт', ariaLabel: 'Адрес прокси', autocomplete: 'off', spellcheck: false });
        const ok = el('button', { type: 'submit', className: 'btn main', textContent: s.own ? 'Заменить' : 'Подключить' }); const note = el('p', { className: 'src-note', textContent: 'Адрес хранится на этом компьютере вместе с ключами. Прокси видит, к каким сервисам вы обращаетесь, но не вашу переписку.' });
        out.push(el('form', { className: 'more', onsubmit: async (e) => { e.preventDefault(); if (!field.value.trim()) return field.focus(); ok.disabled = true; note.className = 'src-note'; note.textContent = 'Проверяем прокси…'; try { await save({ mode: 'own', url: field.value.trim() }); toast('Прокси подключён'); look(); } catch (x) { ok.disabled = false; note.className = 'src-note bad'; note.textContent = x.message; } } }, field, ok, s.own && btn('Удалить', () => tryDo(() => save({ mode: 'auto', url: '' })))), note);
      }
      const row = (x) => el('div', { className: 'item' }, ui.ava(x.id), el('div', { className: 'what' }, el('b', { textContent: x.name })), el('span', { className: `on-mark ${HOW[x.how][0]}`, textContent: HOW[x.how][1] }));
      const good = checked?.filter((x) => ['open', 'proxy'].includes(x.how)).length;
      out.push(el('div', { className: 'head-row' }, el('h2', { textContent: 'Кто открывается' }), btn(looking ? 'Проверяем…' : checked ? 'Проверить ещё раз' : 'Проверить', look)), el('p', { textContent: checked ? `Открываются ${good} из ${checked.length}.` : 'Проверка занимает до 15 секунд и не тратит лимиты.' }));
      out.at(-2).querySelector('.btn').disabled = looking;
      if (checked) out.push(el('div', { className: `list${looking ? ' off' : ''}` }, [...checked].sort((a, b) => ['open', 'proxy'].includes(a.how) - ['open', 'proxy'].includes(b.how)).map(row)));
      out.push(el('p', { className: 'src-note', textContent: 'У сервисов есть свои правила о странах. Если страна не поддерживается, сервис может отключить ключ даже при работе через VPN.' }));
      box.replaceChildren(...out);
    }
    paint();
  }

  // ---------- программа ----------
  async function app(box) {
    let s = await window.desktop.settings();
    const line = (name, title, text) => el('div', { className: 'item' }, el('div', { className: 'what' }, el('b', { textContent: title }), el('small', { textContent: text })), toggle(s[name], title, async (on) => { s = await window.desktop.settings({ [name]: on }); if (name === 'hotkey' && on && !s.hotkeyOk) toast('Ctrl+Shift+Пробел занят другой программой'); if (name === 'discord' && on) setTimeout(async () => { const d = (await window.desktop.settings()).discordState; toast(d?.ready ? 'Готово, посмотрите свой профиль в Discord' : d?.error || 'Откройте Discord, и показ включится сам'); }, 2500); }));
    box.replaceChildren(line('tray', 'Оставаться у часов', 'Закрытое окно прячется к часам, дела по расписанию продолжают работать'), line('hotkey', 'Быстрый вопрос', 'Ctrl+Shift+Пробел открывает маленькое окно поверх любой программы'), line('autostart', 'Запускать вместе с Windows', 'Тихо, без окна, чтобы расписание не пропускало дела'), s.discordState ? line('discord', 'Показывать в Discord', 'В профиле видно, чем занята программа и какая модель. Темы и тексты чатов не показываются') : '');
  }
  return { load, render, form, phone, access, app, toggle, show: () => { render(); tryDo(load); } };
}
