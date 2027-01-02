// Дела по расписанию, доступ с телефона и настройки самой программы
export function createPlans(ui) {
  const { $, el, icon, iconBtn, btn, api, toast, tryDo, openBox, closeBox, confirmBox, menu, chat, enter } = ui;
  let list = [];
  const DAYS = [tr('пн'), tr('вт'), tr('ср'), tr('чт'), tr('пт'), tr('сб'), tr('вс')];
  const MONTHS = [tr('января'), tr('февраля'), tr('марта'), tr('апреля'), tr('мая'), tr('июня'), tr('июля'), tr('августа'), tr('сентября'), tr('октября'), tr('ноября'), tr('декабря')];
  const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const toggle = (on, label, run) => { const b = el('button', { type: 'button', className: 'switch', role: 'switch', ariaChecked: String(on), ariaLabel: label, onclick: () => { b.ariaChecked = String(b.ariaChecked !== 'true'); run(b.ariaChecked === 'true', b); } }, el('i')); return b; };
  function near(t) {
    const d = new Date(t); const day = Math.round((new Date(t).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / 864e5);
    const at = d.toLocaleTimeString(LOCALE, { hour: '2-digit', minute: '2-digit' });
    return tr`${{ '-1': tr('вчера'), 0: tr('сегодня'), 1: tr('завтра') }[day] || `${d.getDate()} ${MONTHS[d.getMonth()]}`} в ${at}`;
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
    const box = el('div', { className: 'clock' }, part(tr('Часы'), () => h, (v) => { h = v; }, 24, 1), el('span', { textContent: ':' }), part(tr('Минуты'), () => m, (v) => { m = v; }, 60, 5));
    return { box, set(v) { [h, m] = v.split(':').map(Number); const f = box.querySelectorAll('input'); f[0].value = v.slice(0, 2); f[1].value = v.slice(3); say(); } };
  }
  function calendar(value, change) {
    let month = new Date(`${value}T00:00`); month.setDate(1);
    const box = el('div', { className: 'cal' });
    const paint = () => {
      const today = iso(new Date()); const first = (month.getDay() + 6) % 7; const n = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
      const go = (k) => { month = new Date(month.getFullYear(), month.getMonth() + k, 1); paint(); };
      const name = month.toLocaleDateString(LOCALE, { month: 'long', year: 'numeric' }).replace(/ г\.$/, '');
      const back = iconBtn('right', tr('Прошлый месяц'), () => go(-1)); back.classList.add('back'); back.disabled = iso(month).slice(0, 7) <= today.slice(0, 7);
      box.replaceChildren(el('header', {}, back, el('b', { textContent: name[0].toUpperCase() + name.slice(1) }), iconBtn('right', tr('Следующий месяц'), () => go(1))),
        el('div', { className: 'grid7' }, DAYS.map((d) => el('small', { textContent: d })), Array.from({ length: first }, () => el('span')), Array.from({ length: n }, (_, i) => {
          const d = iso(new Date(month.getFullYear(), month.getMonth(), i + 1));
          return el('button', { type: 'button', textContent: String(i + 1), disabled: d < today, className: `${d === value ? 'on' : ''}${d === today ? ' now' : ''}`, ariaPressed: String(d === value), onclick: () => { value = d; change(d); paint(); } });
        })));
    };
    paint();
    return box;
  }
  const KINDS = { daily: tr('Каждый день'), weekly: tr('По дням'), once: tr('Один раз'), interval: tr('По кругу') };
  const EVERY = [[15, tr('15 мин')], [30, tr('30 мин')], [60, tr('1 час')], [180, tr('3 часа')], [360, tr('6 часов')], [720, tr('12 часов')]];
  function form(t, start = {}) {
    const soon = new Date(Date.now() + 36e5);
    const w = { kind: 'daily', at: '09:00', days: [1, 2, 3, 4, 5], date: iso(soon), minutes: 60, ...(t || start).when };
    const area = el('textarea', { value: (t || start).task || '', rows: 3, placeholder: tr('Что сделать. Например: найди главные новости про ИИ и расскажи коротко'), ariaLabel: tr('Что сделать'), id: 'planTask' });
    const note = el('p'); const kinds = el('div', { className: 'pills' }); const body = el('div', { className: 'when' });
    const pill = (text, on, run) => el('button', { type: 'button', className: `pill${on ? ' on' : ''}`, ariaPressed: String(on), textContent: text, onclick: run });
    const paint = () => {
      kinds.replaceChildren(...Object.entries(KINDS).map(([k, text]) => pill(text, w.kind === k, () => { w.kind = k; paint(); })));
      const time = timeField(w.at, (v) => { w.at = v; });
      const parts = [];
      if (w.kind === 'interval') parts.push(el('div', { className: 'pills' }, EVERY.map(([m, text]) => pill(text, w.minutes === m, () => { w.minutes = m; paint(); }))));
      if (w.kind === 'weekly') parts.push(el('div', { className: 'week' }, DAYS.map((d, i) => pill(d, w.days.includes(i + 1), () => { w.days = w.days.includes(i + 1) ? w.days.filter((x) => x !== i + 1) : [...w.days, i + 1]; paint(); }))));
      if (w.kind === 'once') parts.push(calendar(w.date, (d) => { w.date = d; }));
      if (w.kind !== 'interval') parts.push(el('div', { className: 'time' }, time.box, el('div', { className: 'pills' }, [[tr('Утром'), '09:00'], [tr('Днём'), '14:00'], [tr('Вечером'), '19:00']].map(([text, v]) => pill(text, false, () => time.set(v))))));
      body.replaceChildren(...parts);
    };
    paint();
    openBox('plan-box', el('h2', { textContent: t ? tr('Изменить дело') : tr('Новое дело') }), el('form', { onsubmit: async (e) => {
      e.preventDefault();
      const task = area.value.trim();
      if (!task) { area.focus(); note.className = 'bad'; note.textContent = tr('Напишите, что сделать'); return; }
      const data = { task, when: { kind: w.kind, at: w.at, date: w.date, days: w.days, minutes: w.minutes }, ...(!t && { title: start.title || (task.length > 60 ? `${task.slice(0, 58).replace(/\s+\S*$/, '')}…` : task).replace(/\n/g, ' ') }) };
      try { await api(t ? `/api/schedule/${t.id}` : '/api/schedule', t ? 'PATCH' : 'POST', data); closeBox(); toast(t ? tr('Сохранено') : tr('Запланировано')); await load(); } catch (x) { note.className = 'bad'; note.textContent = x.message; }
    } }, area, kinds, body, note, el('div', { className: 'end' }, btn(tr('Отмена'), closeBox), el('button', { type: 'submit', className: 'btn main', textContent: t ? tr('Сохранить') : tr('Запланировать') }))));
    area.focus();
  }

  // ---------- страница ----------
  const IDEAS = [
    { icon: 'globe', title: tr('Новости утром'), text: tr('Каждый день в 09:00'), task: tr('Найди 5 главных новостей за последние сутки и перескажи каждую в двух предложениях. Дай ссылки.'), when: { kind: 'daily', at: '09:00' } },
    { icon: 'search', title: tr('Следить за ценой'), text: tr('Каждые 6 часов'), task: tr('Проверь цену на (название товара и ссылка). Напиши, изменилась ли она, и где сейчас дешевле.'), when: { kind: 'interval', minutes: 360 } },
    { icon: 'list', title: tr('Итоги недели'), text: tr('По пятницам в 18:00'), task: tr('Помоги подвести итоги недели: спроси, что сделано, что нет, и составь план на следующую.'), when: { kind: 'weekly', at: '18:00', days: [5] } },
  ];
  function row(t) {
    const run = () => tryDo(async () => { const r = await api(`/api/schedule/${t.id}/run`, 'POST', {}); chat.open(r.chat); });
    return el('div', { className: `item${t.on ? '' : ' off'}` }, el('span', { className: 'badge-icon' }, icon('clock')), el('button', { type: 'button', className: 'what plain', title: t.task, onclick: () => (t.chat ? chat.open(t.chat) : form(t)) }, el('b', { textContent: t.title }), el('small', { textContent: `${t.text[0].toUpperCase()}${t.text.slice(1)}${t.on && t.next && t.when.kind !== 'once' ? tr`. Дальше ${near(t.next)}` : ''}` }), t.last ? el('small', { textContent: tr`Выполнено ${near(t.last)}, нажмите, чтобы открыть` }) : '', t.error ? el('small', { className: 'bad', textContent: t.error }) : ''),
      iconBtn('dots', tr`Действия: ${t.title}`, (e) => menu(e.currentTarget, [{ icon: 'right', text: tr('Выполнить сейчас'), run }, { icon: 'edit', text: tr('Изменить'), run: () => form(t) }, { icon: 'trash', text: tr('Удалить'), danger: true, run: () => confirmBox(tr('Удалить дело?'), tr`«${t.title}» больше не будет выполняться. Прежние ответы останутся в чатах.`, tr('Удалить'), async () => { await api(`/api/schedule/${t.id}`, 'DELETE'); await load(); }) }])),
      toggle(t.on, tr`Включено: ${t.title}`, (on) => tryDo(async () => { await api(`/api/schedule/${t.id}`, 'PATCH', { on }); await load(); })));
  }
  function render() {
    const awake = window.desktop ? tr('Программа выполнит их сама, даже если окно закрыто и она осталась у часов.') : tr('Дела выполняются, пока программа запущена.');
    $('plans').replaceChildren(el('div', { className: 'head-row' }, el('h1', { textContent: tr('Расписание') }), list.length ? btn(tr('Новое дело'), () => form(), 'main') : ''), el('p', { textContent: `${tr('Поручите то, что повторяется.')} ${awake}` }),
      list.length ? el('div', { className: 'list' }, list.map(row)) : el('div', { className: 'cards three' }, IDEAS.map((i) => el('button', { type: 'button', className: 'kind', onclick: () => form(null, i) }, icon(i.icon), el('b', { textContent: i.title }), el('small', { textContent: i.text })))),
      list.length ? '' : el('div', { className: 'end-row' }, btn(tr('Своё дело'), () => form(), 'main')));
  }
  async function load() { list = await api('/api/schedule').catch(() => list); if (!$('view-plans').hidden) render(); }

  // ---------- телефон ----------
  async function phone(box) {
    const { default: qrcode } = await import('/qr.mjs');
    let s = await api('/api/phone');
    const set = (b) => tryDo(async () => { try { s = await api('/api/phone', 'POST', b); } finally { paint(); } });
    const paint = () => {
      const out = [el('div', { className: 'list' }, el('div', { className: 'item' }, el('span', { className: 'badge-icon' }, icon('phone')), el('div', { className: 'what' }, el('b', { textContent: tr('Открывать с телефона') }), el('small', { textContent: tr('Те же чаты и модели в браузере телефона. Работает дома, в одной сети Wi-Fi с компьютером.') })), toggle(s.on, tr('Открывать с телефона'), (on) => set({ on }))))];
      if (s.on && s.links[0]) {
        const q = qrcode(0, 'M'); q.addData(s.links[0].url); q.make();
        const n = q.getModuleCount(); let d = '';
        for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += `M${x} ${y}h1v1h-1z`;
        const t = document.createElement('template'); t.innerHTML = `<svg class="qr" viewBox="-3 -3 ${n + 6} ${n + 6}" role="img" aria-label="${tr('Код для телефона')}" shape-rendering="crispEdges"><path d="${d}"/></svg>`;
        out.push(el('div', { className: 'qrbox' }, t.content.firstChild, el('div', {}, el('ol', {}, [tr('Подключите телефон к тому же Wi-Fi'), tr('Наведите камеру на код и откройте ссылку'), tr('Добавьте страницу на главный экран')].map((x) => el('li', { textContent: x }))), el('p', { textContent: tr('Если Windows спросит про доступ к сети, разрешите его для частных сетей.') }), el('div', { className: 'permit' }, btn(tr('Скопировать ссылку'), (e) => navigator.clipboard.writeText(s.links[0].url).then(() => toast(tr('Скопировано')))), btn(tr('Отключить все телефоны'), () => confirmBox(tr('Отключить все телефоны?'), tr('Старый код перестанет работать, понадобится отсканировать новый.'), tr('Отключить'), () => set({ on: true, reset: true })))))));
        out.push(el('p', { className: 'src-note', textContent: tr('Никому не показывайте этот код: по нему открываются ваши чаты. В чужих и общих сетях Wi-Fi лучше выключать. Ключи с телефона не видны и не меняются.') }));
      } else if (s.on) out.push(el('p', { className: 'src-note', textContent: tr('Компьютер сейчас не подключён к домашней сети.') }));
      box.replaceChildren(...out);
    };
    paint();
  }

  // ---------- доступ к сервисам ----------
  let checked = null; // последняя проверка живёт, пока открыта программа
  async function access(box, refresh) {
    let s = await api('/api/net'); let typing = false; let looking = false;
    const save = async (b) => { s = await api('/api/net', 'POST', b); typing = false; checked = null; paint(); refresh(); };
    const HOW = { open: ['', tr('Открывается')], proxy: ['', tr('Через прокси')], closed: ['wait', tr('Не пускает')], broken: ['wait', tr('Сбой у сервиса')], lost: ['wait', tr('Нет связи')] };
    const look = async () => { looking = true; paint(); try { checked = await api('/api/net/check', 'POST', {}); } catch (e) { toast(e.message); } looking = false; paint(); refresh(); };
    function paint() {
      const way = (mode, title, text) => { const on = typing ? mode === 'own' : s.mode === mode; return el('button', { type: 'button', role: 'radio', ariaChecked: String(on), className: 'way', onclick: () => { if (mode === 'own' && !s.own) { typing = true; paint(); box.querySelector('#proxyField').focus(); } else if (on) { if (typing) { typing = false; paint(); } } else tryDo(() => save({ mode })); } }, el('i'), el('span', { className: 'what' }, el('b', { textContent: title }), el('small', { textContent: text }))); };
      const out = [el('p', { className: 'src-note first', textContent: tr('Некоторые сервисы не пускают из России и ещё ряда стран, а часть не открывается у провайдера. Без них программа тоже работает: «Авто» берёт тех, кто доступен. Чтобы вернуть остальных, нужен VPN или прокси.') }),
        el('div', { className: 'list', role: 'radiogroup', ariaLabel: tr('Как выходить в интернет') },
          way('auto', tr('Как в Windows'), s.system ? tr`Сейчас в Windows включён прокси ${s.system}, программа идёт через него` : tr('Включите VPN, и программа подхватит его сама')),
          way('own', tr('Через свой прокси'), s.own ? tr`${s.own}. Только для сервисов, которые сами не открываются` : tr('Только для сервисов, которые сами не открываются')),
          way('off', tr('Всегда напрямую'), tr('Не использовать прокси, даже если он включён в Windows')))];
      if (typing || s.mode === 'own') {
        const field = el('input', { id: 'proxyField', placeholder: tr('socks5://127.0.0.1:1080 или http://логин:пароль@адрес:порт'), ariaLabel: tr('Адрес прокси'), autocomplete: 'off', spellcheck: false });
        const ok = el('button', { type: 'submit', className: 'btn main', textContent: s.own ? tr('Заменить') : tr('Подключить') }); const note = el('p', { className: 'src-note', textContent: tr('Адрес хранится на этом компьютере вместе с ключами. Прокси видит, к каким сервисам вы обращаетесь, но не вашу переписку.') });
        out.push(el('form', { className: 'more', onsubmit: async (e) => { e.preventDefault(); if (!field.value.trim()) return field.focus(); ok.disabled = true; note.className = 'src-note'; note.textContent = tr('Проверяем прокси…'); try { await save({ mode: 'own', url: field.value.trim() }); toast(tr('Прокси подключён')); look(); } catch (x) { ok.disabled = false; note.className = 'src-note bad'; note.textContent = x.message; } } }, field, ok, s.own && btn(tr('Удалить'), () => tryDo(() => save({ mode: 'auto', url: '' })))), note);
      }
      const row = (x) => el('div', { className: 'item' }, ui.ava(x.id), el('div', { className: 'what' }, el('b', { textContent: x.name })), el('span', { className: `on-mark ${HOW[x.how][0]}`, textContent: HOW[x.how][1] }));
      const good = checked?.filter((x) => ['open', 'proxy'].includes(x.how)).length;
      out.push(el('div', { className: 'head-row' }, el('h2', { textContent: tr('Кто открывается') }), btn(looking ? tr('Проверяем…') : checked ? tr('Проверить ещё раз') : tr('Проверить'), look)), el('p', { textContent: checked ? tr`Открываются ${good} из ${checked.length}.` : tr('Проверка занимает до 15 секунд и не тратит лимиты.') }));
      out.at(-2).querySelector('.btn').disabled = looking;
      if (checked) out.push(el('div', { className: `list${looking ? ' off' : ''}` }, [...checked].sort((a, b) => ['open', 'proxy'].includes(a.how) - ['open', 'proxy'].includes(b.how)).map(row)));
      out.push(el('p', { className: 'src-note', textContent: tr('У сервисов есть свои правила о странах. Если страна не поддерживается, сервис может отключить ключ даже при работе через VPN.') }));
      box.replaceChildren(...out);
    }
    paint();
  }

  // ---------- программа ----------
  async function app(box) {
    let s = await window.desktop.settings();
    const line = (name, title, text) => el('div', { className: 'item' }, el('div', { className: 'what' }, el('b', { textContent: title }), el('small', { textContent: text })), toggle(s[name], title, async (on) => { s = await window.desktop.settings({ [name]: on }); if (name === 'hotkey' && on && !s.hotkeyOk) toast(tr('Ctrl+Shift+Пробел занят другой программой')); if (name === 'discord' && on) setTimeout(async () => { const d = (await window.desktop.settings()).discordState; toast(d?.ready ? tr('Готово, посмотрите свой профиль в Discord') : d?.error || tr('Откройте Discord, и показ включится сам')); }, 2500); }));
    box.replaceChildren(line('tray', tr('Оставаться у часов'), tr('Закрытое окно прячется к часам, дела по расписанию продолжают работать')), line('hotkey', tr('Быстрый вопрос'), tr('Ctrl+Shift+Пробел открывает маленькое окно поверх любой программы')), line('autostart', tr('Запускать вместе с Windows'), tr('Тихо, без окна, чтобы расписание не пропускало дела')), s.discordState ? line('discord', tr('Показывать в Discord'), tr('В профиле видно, чем занята программа и какая модель. Темы и тексты чатов не показываются')) : '');
  }
  return { load, render, form, phone, access, app, toggle, show: () => { render(); tryDo(load); } };
}
