// Чат: переписка с шагами работы, поле ввода, проекты и список чатов
export function createChat(ui) {
  const { $, el, icon, iconBtn, btn, api, toast, tryDo, openBox, closeBox, confirmBox, zoom, copyText, load, save, morph, enter, patchMd, markdown, throttled, seconds, setSend, ava, viaAva, viaName, provName, split, grow, wide, show, view, greet, picks, quick } = ui;
  let chats = new Map(); let projects = [];
  let id = null; let project = ''; let log = []; let mode = load('mode', 'ask'); let folder = '';
  let photo = null; let files = []; let drawing = false; let size = load('size', 'square');
  let effort = quick ? 'fast' : load('effort', 'normal'); let watcher = null;
  let openProjects = new Set(load('openProjects', []));
  const cur = () => chats.get(id);
  const active = () => ['working', 'waiting'].includes(cur()?.status);
  const proj = (p) => projects.find((x) => x.id === p);
  const tail = (p) => p.split(/[\\/]/).filter(Boolean).pop() || p;
  const kilo = (n) => (n < 1000 ? String(n) : n < 1e6 ? tr`${(n / 1000).toLocaleString(LOCALE, { maximumFractionDigits: n < 10_000 ? 1 : 0 })} тыс.` : tr`${(n / 1e6).toLocaleString(LOCALE, { maximumFractionDigits: 1 })} млн`);
  const plural = (n, a, b, c) => LANG === 'en' ? `${n} ${tr(`${a}|${b}|${c}`).split('|')[n === 1 ? 0 : 1]}` : `${n} ${n % 10 === 1 && n % 100 !== 11 ? a : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? b : c}`;

  // ---------- меню ----------
  function menu(anchor, items) {
    const d = $('menu');
    d.replaceChildren(...items.filter(Boolean).map((i) => (i.head ? el('h3', { textContent: i.head }) : el('button', { type: 'button', className: `opt${i.danger ? ' danger' : ''}`, onclick: () => { d.close(); i.run(); } }, icon(i.icon), el('span', { className: 'what' }, i.text, i.note && el('small', { textContent: i.note })), i.on && icon('check')))));
    d.showModal();
    const r = anchor.getBoundingClientRect();
    const h = d.offsetHeight;
    const up = r.bottom + h + 12 > innerHeight && r.top - h - 8 > 0;
    d.style.cssText = `left:${Math.max(10, Math.min(r.left, innerWidth - d.offsetWidth - 10))}px;top:${up ? r.top - h - 6 : Math.min(r.bottom + 6, innerHeight - h - 10)}px;transform-origin:${up ? 'bottom' : 'top'} left`;
  }
  $('menu').onclick = (e) => { if (e.target === $('menu')) $('menu').close(); };
  async function pickFolder() {
    if (window.desktop) return window.desktop.pickFolder();
    return new Promise((ok) => {
      const field = el('input', { placeholder: 'C:\\Projects\\my-site', ariaLabel: tr('Путь к папке'), autocomplete: 'off', spellcheck: false });
      openBox('', el('h2', { textContent: tr('Папка') }), el('p', { textContent: tr('Скопируйте путь из адресной строки Проводника.') }), el('form', { onsubmit: (e) => { e.preventDefault(); closeBox(); ok(field.value.trim().replace(/^"|"$/g, '')); } }, field, el('div', { className: 'end' }, btn(tr('Отмена'), () => { closeBox(); ok(''); }), el('button', { type: 'submit', className: 'btn main', textContent: tr('Выбрать') }))));
      field.focus();
    });
  }

  // ---------- шаги ----------
  const HOST = (u) => { try { return new URL(u).host.replace(/^www\./, ''); } catch { return u; } };
  const STEP = {
    web_search: ['search', (a) => tr`Ищет «${a.query}»`, tr('поиск в интернете')], read_page: ['globe', (a) => tr`Читает ${HOST(a.url)}`, tr('чтение страниц')],
    list_files: ['folder', () => tr('Смотрит файлы'), tr('просмотр файлов')], read_file: ['file', (a) => tr`Читает ${a.path}`, tr('просмотр файлов')], search_files: ['search', (a) => tr`Ищет в файлах «${a.text}»`, tr('просмотр файлов')],
    write_file: ['edit', (a, i) => `${i.diff?.before === null ? tr('Создаёт') : tr('Переписывает')} ${a.path}`, tr('правка файлов')], edit_file: ['edit', (a) => tr`Правит ${a.path}`, tr('правка файлов')],
    run_command: ['terminal', (a) => a.why || tr('Запускает команду'), tr('команды')], command_output: ['terminal', () => tr('Проверяет команду'), tr('команды')],
    use_computer: ['screen', () => tr('Хочет управлять мышью и клавиатурой'), tr('управление компьютером')], computer: ['screen', (a, i) => a.what || (i.window ? tr`Смотрит на «${i.window}»` : tr('Смотрит на экран')), tr('управление компьютером')],
    use_browser: ['globe', () => tr('Хочет открыть браузер'), tr('работа в браузере')], browser: ['globe', (a, i) => a.what || (i.window ? tr`Смотрит «${i.window}»` : tr('Работает в браузере')), tr('работа в браузере')],
    make_document: ['doc', (a) => tr`Готовит документ «${a.name || ''}»`, tr('документ')], make_video: ['film', () => tr('Снимает видео'), tr('видео')],
    schedule: ['clock', (a, i) => (a.action === 'list' ? tr('Смотрит расписание') : i.plan ? `${i.plan.gone ? tr('Убрать из расписания') : tr('Запланировать')}: ${i.plan.title}` : tr('Планирует дело')), tr('расписание')],
    second_look: ['shield', (a, i) => (i.state === 'run' ? tr('Вторая модель проверяет ответ') : i.state !== 'done' ? tr('Проверка второй моделью не состоялась') : i.problems?.length ? tr('Вторая модель нашла неточности, ответ исправлен') : tr('Вторая модель проверила ответ, ошибок нет')), tr('проверка ответа')],
    draw_image: ['brush', () => tr('Рисует'), tr('рисование')], show_page: ['page', (a) => tr`Готовит страницу «${a.title || ''}»`, tr('страница')], ask_user: ['spark', (a) => a.question, tr('вопрос')],
    team: ['team', () => tr('Собирает команду моделей'), tr('работа вместе')], remember: ['mark', (a) => tr`Запомнить: ${a.text}`, tr('память')], delegate: ['team', (a) => tr`Поручает помощникам: ${(a.tasks || []).length}`, tr('помощники')],
  };
  const titleOf = (i) => (i.risk && i.state === 'ask' ? i.risk : (STEP[i.tool] || ['spark', () => i.tool])[1](i.args || {}, i));
  const answer = (n, decision, text) => tryDo(() => api(`/api/chats/${id}/answer`, 'POST', { n, decision, text }));
  function diffView(d) {
    const box = el('div', { className: 'diff' });
    const lines = (text, cls) => text.split('\n').slice(0, 400).forEach((l) => box.append(el('div', { className: cls, textContent: l || ' ' })));
    if (d.before) lines(d.before, 'was');
    lines(d.after, 'now');
    return box;
  }
  const spin = () => el('span', { className: 'spin', ariaHidden: 'true' });
  function stepRow(i) {
    const n = el('div', { className: `step ${i.state}` }, el('div', { className: 'step-top' }, i.state === 'run' ? spin() : icon(['failed', 'denied'].includes(i.state) ? 'x' : (STEP[i.tool] || ['spark'])[0]), el('span', { textContent: titleOf(i) })));
    if (i.tool === 'run_command') n.append(el('pre', { className: 'cmd', textContent: i.args.command }));
    if (i.output) n.append(el('pre', { className: 'cmd out', textContent: i.output }));
    if (i.job) n.append(btn(tr('Остановить команду'), () => tryDo(() => api(`/api/chats/${id}/kill`, 'POST', { job: i.job }))));
    if (i.diff) n.append(diffView(i.diff));
    if (i.links) n.append(el('div', { className: 'links' }, i.links.map((l) => el('a', { href: l.url, target: '_blank', rel: 'noopener noreferrer', title: l.url }, l.title || HOST(l.url), el('small', { textContent: HOST(l.url) })))));
    if (i.subs) n.append(...i.subs.map((s) => el('div', { className: 'sub' }, s.state === 'run' ? spin() : icon(s.state === 'done' ? 'check' : 'x'), s.title, el('small', { textContent: plural(s.steps, 'шаг', 'шага', 'шагов') }))));
    if (i.problems?.length) n.append(el('ul', { className: 'issues' }, i.problems.map((p) => el('li', { textContent: p }))));
    if (i.tool === 'second_look' && i.via) n.append(el('small', { textContent: tr`Проверяла ${viaName(i.via)}` }));
    if (i.plan && !i.plan.gone) n.append(el('small', { textContent: i.plan.text }));
    if (i.answer) n.append(el('small', { textContent: tr`Вы ответили: ${i.answer}` }));
    if (i.memory) n.append(btn(tr('Забыть'), () => tryDo(async () => { await api('/api/memory', 'DELETE', { id: i.memory }); toast(tr('Забыто')); })));
    if (i.state === 'denied') n.append(el('small', { textContent: tr('Вы не разрешили') }));
    if (i.error) n.append(el('small', { className: 'bad', textContent: i.error }));
    return n;
  }
  // ---------- несколько моделей вместе ----------
  const STAGES = [['plan', tr('План')], ['work', tr('Работа')], ['talk', tr('Обсуждение')], ['final', tr('Итог')]];
  const mateName = (m) => (m.via.startsWith('family/') ? viaName(`x/${m.via.slice(7)}`) : viaName(m.via));
  function mateState(m, live) {
    if (m.state === 'late') return tr('не успела');
    if (m.state === 'failed') return tr('не ответила');
    if (m.state === 'done') return m.fixed ? tr('доработала') : m.ms ? seconds(m.ms) : '';
    if (!live) return '';
    return { think: tr('думает'), read: tr('проверяет остальных'), pause: tr('ждёт лимит'), write: m.size > 400 ? tr`пишет, ${kilo(m.size)} знаков` : tr('пишет'), web_search: tr`ищет «${m.about || ''}»`, read_page: tr`читает ${HOST(m.about || '')}`, list_files: tr('смотрит файлы'), read_file: tr('смотрит файлы'), search_files: tr('смотрит файлы') }[m.doing] || tr('ждёт');
  }
  function teamNode(i, old) {
    const { crew, stage, mode } = i.team; const live = i.state === 'run';
    const last = active() && i.n === log.at(-1)?.n; const at = STAGES.findIndex(([k]) => k === stage);
    const notes = crew.flatMap((m) => m.notes.map((n) => ({ ...n, from: m, whom: crew[n.to - 1] }))); const said = notes.filter((n) => n.text); const fine = notes.filter((n) => n.ok);
    const good = crew.filter((m) => m.state === 'done');
    const title = live ? [tr('Делят задачу'), mode === 'split' ? tr('Каждая делает свою часть') : tr('Каждая решает по-своему'), tr('Спорят и проверяют друг друга')][at] : stage === 'final' && last ? tr('Собирают общий ответ') : i.state === 'stopped' ? tr('Команда остановлена') : good.length === 1 ? tr`Из команды успела только ${mateName(good[0])}` : !good.length ? tr('Команда не собралась') : tr`Решали вместе: ${good.map(mateName).join(', ')}`;
    const mates = crew.map((m, k) => {
      const d = el('details', { className: `mate ${m.state}`, open: Boolean(m.text && old?.querySelectorAll('.mate')[k]?.open) }, el('summary', {}, viaAva(m.via), el('span', { className: 'what' }, el('b', { textContent: mateName(m) }), m.title && el('small', { textContent: m.title })), el('small', { className: `now${live && !['done', 'late', 'failed'].includes(m.state) ? ' shine' : ''}`, textContent: mateState(m, live) }), m.text ? icon('right') : ''));
      const fill = () => { if (d.open && m.text && !d.querySelector('.md')) { const md = el('div', { className: 'md' }); md.innerHTML = markdown(m.text); d.append(md); } };
      d.ontoggle = fill; fill();
      if (!m.text) d.firstChild.onclick = (e) => e.preventDefault();
      return d;
    });
    const box = el('details', { className: `team${live || (last && stage === 'final') ? ' live' : ''}`, open: old?.dataset.stage === stage ? old.open : stage !== 'final' && live }, el('summary', {}, el('span', { className: 'stack' }, crew.map((m) => viaAva(m.via, true))), el('span', { className: live || (last && stage === 'final') ? 'shine' : '', textContent: title }), !live && said.length ? el('small', { textContent: plural(said.length, 'замечание', 'замечания', 'замечаний') }) : '', icon('right')),
      el('div', { className: 'team-in' }, el('ol', { className: 'stages' }, STAGES.map(([k, name], n) => el('li', { className: n < at || (!live && !last && stage === 'final') ? 'ok' : n === at && (live || last) ? 'on' : '' }, name))),
        el('div', { className: 'mates' }, mates),
        notes.length ? el('div', { className: 'words' }, el('b', { textContent: tr('Что сказали друг другу') }), said.map((n) => el('div', { className: 'remark' }, viaAva(n.from.via, true), el('p', {}, el('b', { textContent: `${mateName(n.from)} → ${mateName(n.whom)}` }), n.text))), fine.length ? el('small', { textContent: tr`Без замечаний: ${fine.map((n) => `${mateName(n.from)} → ${mateName(n.whom)}`).join(', ')}` }) : '') : ''));
    box.dataset.stage = stage;
    return i.error ? el('div', { className: 'teambox' }, box, el('small', { className: 'bad', textContent: tr(i.error) })) : box;
  }
  const running = (i) => i.state === 'run';
  function workNode(items, old) {
    const now = items.findLast(running) || (active() && items.at(-1) === log.at(-1) ? items.at(-1) : null);
    const kinds = [...new Set(items.map((i) => (STEP[i.tool] || [])[2]).filter(Boolean))];
    const text = now ? titleOf(now) : items.length === 1 ? titleOf(items[0]) : `${plural(items.length, 'шаг', 'шага', 'шагов')}: ${kinds.join(', ')}`;
    const shot = now && items.findLast((i) => i.shot)?.shot;
    const d = el('details', { className: `work${now ? ' now' : ''}`, open: old?.open || false }, el('summary', {}, now ? spin() : icon(items.length === 1 ? (STEP[items[0].tool] || ['spark'])[0] : 'check'), el('span', { className: now ? 'shine' : '', textContent: text }), icon('right')), el('div', { className: 'steps' }, items.map(stepRow)));
    const box = el('div', { className: 'workbox' }, d);
    if (shot) box.append(el('img', { className: 'screen', src: shot, alt: tr('Что сейчас на экране'), onclick: () => zoom(shot, tr('Снимок экрана')) }));
    return box;
  }
  function askNode(i) {
    const top = el('div', { className: 'step-top' }, icon((STEP[i.tool] || ['spark'])[0]), el('b', { textContent: titleOf(i) }));
    const n = el('div', { className: 'askbox' }, top);
    if (i.tool === 'ask_user') {
      const field = el('input', { placeholder: i.options?.length ? tr('Или напишите своё') : tr('Ваш ответ'), ariaLabel: tr('Ваш ответ'), autocomplete: 'off' });
      if (i.options?.length) n.append(el('div', { className: 'permit' }, i.options.map((o) => btn(o, () => answer(i.n, 'yes', o)))));
      n.append(el('form', { className: 'more', onsubmit: (e) => { e.preventDefault(); if (field.value.trim()) answer(i.n, 'yes', field.value.trim()); } }, field, el('button', { type: 'submit', className: 'btn main', textContent: tr('Ответить') })));
      return n;
    }
    if (i.tool === 'run_command') n.append(el('pre', { className: 'cmd', textContent: i.args.command }));
    if (i.diff) n.append(diffView(i.diff));
    if (['use_computer', 'computer'].includes(i.tool)) n.append(el('p', { textContent: tr`Разрешение действует до конца ответа. Содержимое экрана увидит онлайн-модель, поэтому закройте личное.${window.desktop ? tr(' Остановить сразу: Ctrl+Alt+Q.') : ''}` }));
    if (['use_browser', 'browser'].includes(i.tool)) n.append(el('p', { textContent: i.risk ? tr('Такие кнопки нажимаем только с вашего согласия.') : tr('Откроется отдельное окно браузера. Разрешение действует до конца ответа. Входить на сайты и вводить пароли будете вы сами.') }));
    if (i.plan && !i.plan.gone) n.append(el('p', { className: 'when-line' }, el('b', { textContent: i.plan.text[0].toUpperCase() + i.plan.text.slice(1) }), el('br'), i.plan.task));
    n.append(el('div', { className: 'permit' }, btn(tr('Разрешить'), () => answer(i.n, 'yes'), 'main'), i.canAll && !['use_computer', 'computer', 'use_browser', 'browser'].includes(i.tool) && btn(tr('Разрешать до конца ответа'), () => answer(i.n, 'all')), btn(tr('Нет'), () => answer(i.n, 'no'))));
    if (!i.canAll && !i.risk && !i.plan) n.append(el('small', { textContent: i.tool === 'remember' ? tr('Спрашиваем, потому что перед этим модель читала чужие страницы.') : tr('О таких командах спрашиваем всегда: они могут удалить данные или выйти в интернет.') }));
    return n;
  }
  function artNode(i) {
    const src = i.image && `/images/${i.image.file}`;
    if (i.video) return el('div', { className: 'bot' }, film(i.video), el('div', { className: 'acts' }, el('span', { className: 'via', textContent: `${i.video.engine}, ${seconds(i.video.ms)}` })));
    if (src) return el('div', { className: 'bot' }, el('div', { className: 'art reveal' }, el('img', { src, alt: i.image.prompt, onclick: () => zoom(src, i.image.prompt) })), el('div', { className: 'acts' }, el('a', { className: 'icon', href: src, download: i.image.file, ariaLabel: tr('Скачать'), title: tr('Скачать') }, icon('save')), el('span', { className: 'via', textContent: `${i.image.engine}, ${seconds(i.image.ms)}` })));
    if (i.state !== 'run') return stepRow(i);
    const bar = el('div', { className: 'bar', hidden: i.progress === null || i.progress === undefined }, el('i'));
    bar.firstChild.style.width = `${(i.progress || 0) * 100}%`;
    return el('div', { className: 'art' }, el('div', { className: `canvas ${i.size || i.args?.size || 'square'}` }, el('i', { className: 'blob' }), el('i', { className: 'blob two' }), el('i', { className: 'blob three' }), el('span', { textContent: i.stage || tr('Начинаем') }), bar));
  }
  const pageNode = (i) => el('button', { type: 'button', className: 'pagecard', onclick: () => openPage(i.page) }, icon('page'), el('span', { className: 'what' }, el('b', { textContent: i.page.title }), el('small', { textContent: tr('Страница готова, нажмите, чтобы открыть') })), icon('right'));
  // Свой проигрыватель: кнопка, полоса, время
  function film(v) {
    const video = el('video', { src: `/videos/${v.file}`, preload: 'metadata', playsInline: true, loop: true });
    const fill = el('i'); const time = el('span', { textContent: '0:00' });
    const at = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
    const play = () => { if (video.paused) video.play(); else video.pause(); };
    const track = el('button', { type: 'button', className: 'track', ariaLabel: tr('Перемотать'), onclick: (e) => { const r = track.getBoundingClientRect(); if (e.clientX) video.currentTime = ((e.clientX - r.left) / r.width) * video.duration; }, onkeydown: (e) => { if (e.key === 'ArrowRight') video.currentTime += 1; if (e.key === 'ArrowLeft') video.currentTime -= 1; } }, fill);
    const mute = iconBtn('sound', tr('Звук'), () => { video.muted = !video.muted; mute.replaceChildren(icon(video.muted ? 'mute' : 'sound')); });
    const box = el('div', { className: 'film' }, video, el('button', { type: 'button', className: 'big', ariaLabel: tr('Смотреть'), onclick: play }, icon('play')), el('div', { className: 'line' }, time, track, mute, el('a', { className: 'icon', href: video.src, download: v.file, ariaLabel: tr('Скачать'), title: tr('Скачать') }, icon('save')), iconBtn('full', tr('Во весь экран'), () => (document.fullscreenElement ? document.exitFullscreen() : box.requestFullscreen()))));
    video.onclick = play;
    video.onloadedmetadata = () => { box.classList.toggle('tall', video.videoHeight > video.videoWidth); time.textContent = at(video.duration); };
    video.ontimeupdate = () => { fill.style.width = `${(video.currentTime / video.duration) * 100}%`; time.textContent = at(video.currentTime); };
    video.onplay = () => box.classList.add('play'); video.onpause = () => box.classList.remove('play');
    video.onerror = () => box.replaceChildren(el('p', { textContent: tr('Файл видео не найден') }));
    return box;
  }
  const weigh = (n) => (n < 1e6 ? tr`${Math.max(1, Math.round(n / 1024))} КБ` : tr`${(n / 1048576).toLocaleString(LOCALE, { maximumFractionDigits: 1 })} МБ`);
  const KIND = { docx: ['W', tr('Документ Word')], xlsx: ['X', tr('Таблица Excel')], pptx: ['P', tr('Презентация PowerPoint')], pdf: ['PDF', tr('Документ PDF')] };
  function fileNode(i) {
    const ext = i.file.name.split('.').pop(); const href = `/made/${id}/${i.n}`; const app = window.desktop?.openFile;
    const get = () => el('a', { href, download: i.file.name }).click();
    const open = (folder) => (app ? tryDo(async () => { const e = await app(id, i.n, folder); if (e) throw new Error(e); }) : get());
    return el('div', { className: 'filecard' }, el('span', { className: `sheet ${ext}`, ariaHidden: 'true', textContent: KIND[ext]?.[0] }), el('button', { type: 'button', className: 'what', title: i.file.path, onclick: () => open(false) }, el('b', { textContent: i.file.name }), el('small', { textContent: `${KIND[ext]?.[1]}, ${weigh(i.file.size)}` })), app && iconBtn('folder', tr('Показать в папке'), () => open(true)), btn(app ? tr('Открыть') : tr('Скачать'), () => open(false)));
  }
  let speaking = null;
  function speak(text, b) {
    speechSynthesis.cancel();
    if (speaking === b) { speaking = null; return; }
    const u = new SpeechSynthesisUtterance(text.replace(/```[\s\S]*?```/g, ' ').replace(/[*_#`|>]/g, ''));
    u.lang = /[а-яё]/i.test(text) ? 'ru-RU' : 'en-US';
    u.onend = () => { if (speaking === b) speaking = null; };
    speaking = b;
    speechSynthesis.speak(u);
  }
  function textNode(i, last) {
    const n = el('article', { className: `bot${i.step ? ' aside' : ''}` });
    if (i.think) n.append(el('details', { className: 'think' }, el('summary', {}, i.live && !i.text && log.at(-1)?.type !== 'draft' ? el('span', { className: 'shine', textContent: tr('Думает') }) : tr('Ход мысли'), icon('right')), el('div', { textContent: i.think })));
    const md = el('div', { className: 'md' });
    if (i.live) patchMd(md, i.text); else md.innerHTML = markdown(i.text);
    n.append(md);
    if (!i.live && !i.step) n.append(el('div', { className: 'acts' }, iconBtn('copy', tr('Копировать'), (e) => copyText(i.text, e.currentTarget)), iconBtn('sound', tr('Прочитать вслух'), (e) => speak(i.text, e.currentTarget)), last && !active() && iconBtn('retry', tr('Ответить заново'), () => retry()),
      i.via && el('span', { className: 'via', title: tr`Сервис ${provName(split(i.via)[0])}` }, ava(split(i.via)[0], true), [viaName(i.via), i.ms && seconds(i.ms), i.tokens && tr`${kilo(i.tokens)} токенов`].filter(Boolean).join(', '))));
    if (i.weak && !i.live && !i.step) n.append(el('p', { className: 'simple' }, tr('Сильные модели были недоступны, ответила модель попроще. Важное лучше перепроверить.')));
    return n;
  }
  function userNode(i) {
    const n = el('div', { className: 'user' }, i.photo && el('img', { src: `/attached/${i.photo}`, alt: tr('Приложенное фото'), onclick: () => zoom(`/attached/${i.photo}`, tr('Приложенное фото')) }), i.files && el('div', { className: 'chips' }, i.files.map((f) => el('span', { className: 'tag' }, icon('file'), f))), i.text && el('p', { textContent: i.text }));
    if (i.m !== undefined && !active()) n.append(el('div', { className: 'acts' }, iconBtn('copy', tr('Копировать'), (e) => copyText(i.text, e.currentTarget)), iconBtn('edit', tr('Изменить и отправить заново'), () => {
      const area = el('textarea', { value: i.text, ariaLabel: tr('Сообщение'), rows: 1 });
      n.replaceChildren(el('div', { className: 'rewrite' }, area, el('div', { className: 'end' }, btn(tr('Отмена'), draw), btn(tr('Отправить'), () => { if (area.value.trim()) retry(i.n, area.value.trim()); }, 'main'))));
      grow(area); area.oninput = () => grow(area); area.focus();
    })));
    return n;
  }

  // ---------- переписка ----------
  const kept = new Map(); // ключ куска -> {node, sig}
  function pieces() {
    const out = [];
    const lastText = log.findLast((i) => i.type === 'text' && !i.step); const tail = log.findLast((i) => i.tool !== 'second_look');
    for (const i of log) {
      if (i.type === 'step' && i.state !== 'ask' && !['draw_image', 'make_video', 'show_page', 'team'].includes(i.tool) && !i.file) {
        const p = out.at(-1);
        if (p?.work) p.work.push(i); else out.push({ key: `w${i.n}`, work: [i] });
      } else out.push({ key: `${i.type}${i.n}`, one: i, last: i === lastText && i === tail });
    }
    return out;
  }
  function build(p, old) {
    if (p.work) return workNode(p.work, old?.querySelector('details'));
    const i = p.one;
    if (i.type === 'user') return userNode(i);
    if (i.type === 'text') return textNode(i, p.last);
    if (i.type === 'note') return el('div', { className: 'wait', textContent: tr(i.text) });
    if (i.type === 'draft') return el('div', { className: 'work now' }, el('div', { className: 'step-top' }, spin(), el('span', { className: 'shine', textContent: tr`${{ show_page: tr('Пишет страницу'), make_document: tr('Пишет документ'), write_file: tr('Пишет файл'), edit_file: tr('Готовит правку'), delegate: tr('Готовит задания'), run_command: tr('Готовит команду') }[i.tool] || tr('Готовит следующий шаг')}, ${kilo(i.size)} знаков` })));
    if (i.type === 'error') return el('div', { className: 'fail' }, tr(i.text), i === log.at(-1) && !active() ? el('div', { className: 'permit' }, btn(tr('Повторить'), () => retry()), !/^auto/.test(picks.model()) && btn(tr('Спросить через «Авто»'), () => { picks.setModel('auto'); retry(undefined, undefined, 'auto'); })) : '');
    if (i.team) return teamNode(i, old?.matches('.team') ? old : old?.querySelector('.team'));
    if (i.state === 'ask') return askNode(i);
    if (['draw_image', 'make_video'].includes(i.tool)) return artNode(i);
    if (i.file) return fileNode(i);
    return i.page ? pageNode(i) : workNode([i], old?.querySelector('details'));
  }
  const sigOf = (p) => JSON.stringify([p.work || p.one, p.last, active(), p.one?.live && log.at(-1)?.type === 'draft', p.work?.at(-1) === log.at(-1)], (k, v) => (k === 'shot' ? v.length : v));
  function draw() {
    const box = $('thread');
    const scroll = $('chatScroll');
    const stick = scroll.scrollHeight - scroll.scrollTop - scroll.clientHeight < 130;
    const list = pieces();
    const keys = new Set(list.map((p) => p.key));
    for (const [k, v] of kept) if (!keys.has(k)) { v.node.remove(); kept.delete(k); }
    list.forEach((p, at) => {
      const was = kept.get(p.key);
      const sig = sigOf(p);
      if (was?.sig !== sig) {
        const md = p.one?.live && was?.node.querySelector(':scope > .md');
        if (md && !p.one.think) { patchMd(md, p.one.text); was.sig = sig; } else if (md && was.think === p.one.think.length) { patchMd(md, p.one.text); was.sig = sig; } else {
          const node = build(p, was?.node);
          if (was) { const open = was.node.querySelector(':scope > .think')?.open; if (open) node.querySelector(':scope > .think')?.setAttribute('open', ''); was.node.replaceWith(node); } else if (box.dataset.ready) node.classList.add('pop');
          kept.set(p.key, { node, sig, think: p.one?.think?.length });
        }
      }
      const { node } = kept.get(p.key);
      if (box.children[at] !== node) box.insertBefore(node, box.children[at] || null);
    });
    // Пока модель готовит следующий ход и показать нечего
    const idle = active() && cur().status === 'working' && !log.at(-1)?.live && log.at(-1)?.type !== 'draft' && !(log.at(-1)?.type === 'step' && log.at(-1).state === 'run') && log.at(-1)?.type !== 'step';
    let dot = box.querySelector(':scope > .dot');
    if (idle && !dot) dot = el('div', { className: 'dot', role: 'img', ariaLabel: tr('Модель думает') });
    if (idle) box.append(dot); else dot?.remove();
    box.dataset.ready = '1';
    if (stick) scroll.scrollTop = scroll.scrollHeight;
    renderHead();
    watcher?.(log, cur(), askNode);
  }
  const redraw = throttled(draw);
  function renderHead() {
    const c = cur();
    const home = !id;
    $('view-chat').classList.toggle('home', home);
    if (view() === 'chat') {
      const p = proj(c ? c.project : project);
      $('title').replaceChildren(...[p && el('button', { type: 'button', className: 'crumb', onclick: () => open(null, p.id) }, icon('folder'), p.name), c && el('span', { textContent: c.title }), c?.tokens.n ? el('small', { textContent: tr`${kilo(c.tokens.in + c.tokens.out)} токенов` }) : ''].filter(Boolean));
      $('chatMenu').hidden = !c;
    }
    setSend($('chatSend'), active() && !$('chatInput').value.trim());
    // План
    const plan = c?.plan || [];
    $('plan').hidden = !plan.length || home || (!active() && plan.every((x) => x.done));
    if (plan.length) {
      const done = plan.filter((x) => x.done).length;
      const sig = JSON.stringify([plan, active()]);
      if ($('plan').dataset.sig !== sig) {
        const was = $('plan').querySelector('details')?.open ?? true;
        const next = plan.findIndex((x) => !x.done);
        $('plan').dataset.sig = sig;
        $('plan').replaceChildren(el('details', { open: was && done < plan.length }, el('summary', {}, icon('list'), tr`План: ${done} из ${plan.length}`, icon('right')), el('ol', {}, plan.map((x, k) => el('li', { className: x.done ? 'ok' : k === next && active() ? 'on' : '' }, x.done ? icon('check') : k === next && active() ? spin() : el('i', { className: 'ring' }), el('span', { textContent: x.text }))))));
      }
    }
    renderChips();
  }
  async function open(next, inProject = '') {
    const wasHome = view() === 'chat' && !id;
    const draft = next === null && !id;
    id = next; project = next ? '' : inProject; log = [];
    if (!draft) { setPhoto(null); files = []; folder = ''; setDrawing(false); }
    kept.clear();
    if (id) {
      const c = await api(`/api/chats/${id}`).catch(() => null);
      if (id !== next) return;
      if (!c) return open(null);
      log = c.log; chats.set(id, { ...c, log: undefined });
      mode = c.mode; folder = c.folder; effort = c.effort || 'normal'; picks.setModel(c.model, true);
    } else { mode = load('mode', 'ask'); effort = quick ? 'fast' : load('effort', 'normal'); }
    const paint = () => {
      show('chat');
      $('thread').replaceChildren(); delete $('thread').dataset.ready;
      draw(); renderSide(); renderProjectHome();
      $('chatScroll').scrollTop = 1e9;
      if (!id) { greet(proj(project)?.name); if (!wasHome) enter($('view-chat')); }
    };
    if (view() === 'chat' && wasHome !== !id) morph(paint); else paint();
    if (wide()) $('chatInput').focus();
  }
  const retry = (n, text, model) => tryDo(() => api(`/api/chats/${id}/retry`, 'POST', { n, text, model }));

  // ---------- проект на главном экране ----------
  function renderProjectHome() {
    const p = !id && proj(project);
    $('ideas').hidden = Boolean(p); $('projectHome').hidden = !p;
    if (!p) return;
    const mine = [...chats.values()].filter((c) => c.project === p.id);
    $('projectHome').replaceChildren(
      el('div', { className: 'cards' },
        el('button', { type: 'button', className: 'kind', onclick: () => projectBox(p) }, icon('edit'), el('b', { textContent: tr('Указания') }), el('small', { textContent: p.instructions ? p.instructions.slice(0, 90) : tr('Расскажите, что важно помнить во всех чатах проекта') })),
        el('button', { type: 'button', className: 'kind', onclick: () => projectBox(p) }, icon('folder'), el('b', { textContent: p.folder ? tail(p.folder) : tr('Папка') }), el('small', { textContent: p.folder || tr('Выберите, если работаете с файлами') }))),
      mine.length ? el('div', { className: 'recent' }, mine.slice(0, 12).map(chatRow)) : '');
  }
  function projectBox(p) {
    let dir = p?.folder || '';
    const name = el('input', { value: p?.name || '', placeholder: tr('Название, например «Сайт кафе»'), ariaLabel: tr('Название'), maxLength: 60 });
    const area = el('textarea', { value: p?.instructions || '', rows: 5, placeholder: tr('Что помнить во всех чатах: цель, стиль, правила'), ariaLabel: tr('Указания') });
    const place = el('button', { type: 'button', className: 'btn', onclick: () => tryDo(async () => { const f = await window.desktop.pickFolder(); if (f) { dir = f; paint(); } }) });
    const path = el('input', { value: dir, placeholder: tr('Папка с файлами, если нужна: C:\\Projects\\site'), ariaLabel: tr('Папка'), oninput: () => { dir = path.value.trim().replace(/^"|"$/g, ''); } });
    const drop = btn(tr('Убрать папку'), () => { dir = ''; paint(); });
    const paint = () => { place.textContent = dir ? tr`Папка: ${tail(dir)}` : tr('Выбрать папку с файлами'); drop.hidden = !dir; };
    paint();
    const note = el('p');
    openBox('', el('h2', { textContent: p ? tr('Проект') : tr('Новый проект') }), el('p', { textContent: tr('Общие указания и папка для всех чатов внутри.') }), el('form', { onsubmit: async (e) => {
      e.preventDefault();
      try {
        const r = await api(p ? `/api/projects/${p.id}` : '/api/projects', p ? 'PATCH' : 'POST', { name: name.value, instructions: area.value, folder: dir });
        closeBox(); await list();
        openProjects.add(r.id); save('openProjects', [...openProjects]);
        open(null, r.id);
      } catch (x) { note.className = 'bad'; note.textContent = x.message; }
    } }, name, area, window.desktop ? el('div', { className: 'permit' }, place, drop) : path, note, el('div', { className: 'end' }, p && btn(tr('Удалить проект'), () => confirmBox(tr('Удалить проект?'), tr('Чаты и файлы останутся, исчезнут только папка в списке и указания.'), tr('Удалить'), async () => { await api(`/api/projects/${p.id}`, 'DELETE'); await list(); open(null); }), 'danger'), btn(tr('Отмена'), closeBox), el('button', { type: 'submit', className: 'btn main', textContent: p ? tr('Сохранить') : tr('Создать') }))));
    name.focus();
  }

  // ---------- боковая панель ----------
  const patch = (c, body) => tryDo(async () => { await api(`/api/chats/${c}`, 'PATCH', body); await list(); });
  function chatMenu(anchor, c) {
    menu(anchor, [
      { icon: 'pin', text: c.pinned ? tr('Открепить') : tr('Закрепить'), run: () => patch(c.id, { pinned: !c.pinned }) },
      { icon: 'edit', text: tr('Переименовать'), run: () => {
        const f = el('input', { value: c.title, ariaLabel: tr('Название'), maxLength: 100 });
        openBox('', el('h2', { textContent: tr('Название чата') }), el('form', { onsubmit: (e) => { e.preventDefault(); closeBox(); patch(c.id, { title: f.value }); } }, f, el('div', { className: 'end' }, btn(tr('Отмена'), closeBox), el('button', { type: 'submit', className: 'btn main', textContent: tr('Сохранить') }))));
        f.select();
      } },
      { icon: 'folder', text: tr('В проект'), run: () => menu(anchor, [...projects.map((p) => ({ icon: 'folder', text: p.name, on: c.project === p.id, run: () => patch(c.id, { project: p.id }) })), c.project && { icon: 'x', text: tr('Без проекта'), run: () => patch(c.id, { project: '' }) }, { icon: 'plus', text: tr('Новый проект'), run: () => projectBox() }]) },
      c.undo && !['working', 'waiting'].includes(c.status) && { icon: 'undo', text: tr('Отменить правки в файлах'), note: plural(c.undo, 'файл', 'файла', 'файлов'), run: () => confirmBox(tr('Отменить правки?'), tr('Файлы, которые изменила модель в этом чате, станут прежними. Ваши правки в них после этого тоже пропадут.'), tr('Отменить правки'), async () => { await api(`/api/chats/${c.id}/undo`, 'POST', {}); toast(tr('Файлы возвращены')); }) },
      { icon: 'save', text: tr('Сохранить как файл'), run: () => tryDo(async () => { const f = await api(`/api/chats/${c.id}`); const text = [`# ${f.title}`, ...f.log.map((i) => (i.type === 'user' ? tr`**Вы:** ${i.text}` : i.type === 'text' ? i.text : i.type === 'step' && i.tool !== 'ask_user' ? `_${titleOf(i)}_` : '')).filter(Boolean)].join('\n\n'); const a = el('a', { href: URL.createObjectURL(new Blob([text], { type: 'text/markdown' })), download: `${f.title.replace(/[\\/:*?"<>|]/g, '').slice(0, 60)}.md` }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }) },
      { icon: 'trash', text: tr('Удалить'), danger: true, run: () => confirmBox(tr('Удалить чат?'), tr`«${c.title}» исчезнет навсегда. Файлы на диске останутся.`, tr('Удалить'), async () => { await api(`/api/chats/${c.id}`, 'DELETE'); if (id === c.id) open(null); }) },
    ]);
  }
  const chatRow = (c) => el('div', { className: `chat${c.id === id && view() === 'chat' ? ' on' : ''}` }, el('button', { type: 'button', className: 'open', title: c.title, onclick: () => open(c.id) }, c.status === 'working' ? spin() : c.status === 'waiting' ? el('i', { className: 'need', title: tr('Ждёт вашего ответа') }) : c.from ? icon('clock') : '', el('span', { textContent: c.title })), iconBtn('dots', tr`Действия: ${c.title}`, (e) => chatMenu(e.currentTarget, c)));
  function renderSide() {
    const all = [...chats.values()].sort((a, b) => b.updated - a.updated);
    const day = new Date().setHours(0, 0, 0, 0);
    const out = [el('div', { className: 'side-head' }, el('h2', { textContent: tr('Проекты') }), iconBtn('plus', tr('Новый проект'), () => projectBox()))];
    for (const p of [...projects].sort((a, b) => b.pinned - a.pinned)) {
      const mine = all.filter((c) => c.project === p.id);
      const isOpen = openProjects.has(p.id);
      out.push(el('div', { className: `chat proj${project === p.id && !id && view() === 'chat' ? ' on' : ''}` }, el('button', { type: 'button', className: `icon twist${isOpen ? ' down' : ''}`, ariaLabel: isOpen ? tr('Свернуть') : tr('Развернуть'), ariaExpanded: String(isOpen), onclick: () => { if (isOpen) openProjects.delete(p.id); else openProjects.add(p.id); save('openProjects', [...openProjects]); renderSide(); } }, icon('right')), el('button', { type: 'button', className: 'open', title: p.name, onclick: () => { openProjects.add(p.id); open(null, p.id); } }, icon('folder'), el('span', { textContent: p.name })),
        iconBtn('dots', tr`Действия: ${p.name}`, (e) => menu(e.currentTarget, [{ icon: 'plus', text: tr('Новый чат в проекте'), run: () => open(null, p.id) }, { icon: 'pin', text: p.pinned ? tr('Открепить') : tr('Закрепить'), run: () => tryDo(async () => { await api(`/api/projects/${p.id}`, 'PATCH', { pinned: !p.pinned }); await list(); }) }, { icon: 'gear', text: tr('Настроить'), run: () => projectBox(p) }]))));
      if (isOpen) out.push(el('div', { className: 'inner' }, mine.length ? mine.map(chatRow) : el('small', { textContent: tr('Пока нет чатов') })));
    }
    if (!projects.length) out.push(el('button', { type: 'button', className: 'hint', textContent: tr('Соберите чаты по одной теме вместе'), onclick: () => projectBox() }));
    const free = all.filter((c) => !c.project);
    const groups = [[tr('Закреплённые'), all.filter((c) => c.pinned)], [tr('Сегодня'), free.filter((c) => !c.pinned && c.updated >= day)], [tr('Вчера'), free.filter((c) => !c.pinned && c.updated < day && c.updated >= day - 864e5)], [tr('Раньше'), free.filter((c) => !c.pinned && c.updated < day - 864e5)]];
    for (const [name, l] of groups) if (l.length) out.push(el('h2', { textContent: name }), ...l.map(chatRow));
    const top = $('chats').scrollTop;
    $('chats').replaceChildren(...out);
    $('chats').scrollTop = top;
  }
  const side = throttled(renderSide);
  async function list() { const l = await api('/api/chats'); chats = new Map(l.chats.map((c) => [c.id, c])); projects = l.projects; renderSide(); renderHead(); if (!id) renderProjectHome(); }

  function searchBox() {
    const field = el('input', { type: 'search', placeholder: tr('Искать в чатах'), ariaLabel: tr('Искать в чатах'), autocomplete: 'off' });
    const out = el('div', { className: 'picklist' });
    let timer;
    const paint = (hits) => out.replaceChildren(...(hits.length ? hits.map((h) => el('button', { type: 'button', className: 'opt', onclick: () => { closeBox(); open(h.id); } }, icon('chat'), el('span', { className: 'what' }, h.title, h.text && el('small', { textContent: h.text })))) : [el('p', { textContent: field.value ? tr('Ничего не нашлось') : tr('Начните печатать') })]));
    field.oninput = () => { clearTimeout(timer); timer = setTimeout(() => tryDo(async () => paint(field.value.trim() ? await api('/api/find', 'POST', { text: field.value }) : recent())), 140); };
    const recent = () => [...chats.values()].sort((a, b) => b.updated - a.updated).slice(0, 8).map((c) => ({ id: c.id, title: c.title, text: '' }));
    field.onkeydown = (e) => { if (e.key === 'Enter') out.querySelector('button')?.click(); };
    openBox('find', field, out);
    paint(recent());
    field.focus();
  }

  // ---------- страница рядом с чатом ----------
  function openPage(p) {
    const frame = el('iframe', { title: p.title });
    frame.setAttribute('sandbox', 'allow-scripts allow-modals allow-pointer-lock');
    frame.src = `/preview/${p.id}`;
    $('pane').replaceChildren(el('header', {}, icon('page'), el('b', { textContent: p.title }), iconBtn('retry', tr('Перезагрузить'), () => openPage(p)), iconBtn('save', tr('Сохранить как файл'), () => tryDo(async () => { const b = await (await fetch(`/preview/${p.id}`)).blob(); const a = el('a', { href: URL.createObjectURL(b), download: `${p.title.replace(/[\\/:*?"<>|]/g, '')}.html` }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); })), window.desktop?.savePdf && iconBtn('file', tr('Сохранить в PDF'), () => tryDo(async () => { if (await window.desktop.savePdf(p.id, p.title)) toast(tr('PDF сохранён')); })), iconBtn('full', tr('Во всё окно'), () => $('pane').classList.toggle('full')), iconBtn('x', tr('Закрыть'), closePage)), frame);
    if ($('pane').hidden) { $('pane').hidden = false; enter($('pane')); }
  }
  function closePage() { $('pane').hidden = true; $('pane').classList.remove('full'); $('pane').replaceChildren(); }

  // ---------- поле ввода ----------
  const SIZES = { square: tr('Квадрат'), wide: tr('Широкая'), tall: tr('Высокая') };
  const MODES = { ask: [tr('Спрашивать'), 'shield', tr('Перед правками и командами')], edits: [tr('Править самой'), 'edit', tr('Файлы меняет сразу, о командах спрашивает')], all: [tr('Без вопросов'), 'bolt', tr('Спросит только об опасном')] };
  const EFFORT = { fast: [tr('Быстро'), 'bolt', tr('Ответ почти сразу. Для простых вопросов')], normal: [tr('Обычно'), 'spark', tr('Сильная модель без долгих проверок')], best: [tr('Тщательно'), 'gem', tr('Ответ перепроверит вторая модель. Дольше, но точнее')], team: [tr('Вместе'), 'team', tr('Три сильные модели делят работу, спорят и дают общий ответ. Для сложных задач')] };
  function renderChips() {
    $('effort').hidden = drawing;
    $('effort').replaceChildren(icon(EFFORT[effort][1]), el('span', { textContent: EFFORT[effort][0] }));
    const p = proj(cur()?.project || project);
    const place = folder || p?.folder;
    $('chips').replaceChildren(...[
      photo && el('span', { className: 'shot' }, el('img', { src: photo, alt: tr('Фото к сообщению') }), el('button', { type: 'button', ariaLabel: tr('Убрать фото'), onclick: () => setPhoto(null) }, icon('x'))),
      ...files.map((f) => el('button', { type: 'button', className: 'tag', title: tr('Убрать'), onclick: () => { files = files.filter((x) => x !== f); renderChips(); } }, f.busy ? spin() : icon('file'), f.name, icon('x'))),
    ].filter(Boolean));
    $('chips').hidden = !$('chips').childElementCount;
    $('place').hidden = !place;
    $('place').replaceChildren(icon('folder'), el('span', { textContent: place ? tail(place) : '' }));
    $('place').title = place || '';
    $('mode').hidden = !(place || cur()?.files) || drawing;
    $('mode').replaceChildren(icon(MODES[mode][1]), el('span', { textContent: MODES[mode][0] }));
    $('mode').classList.toggle('hot', mode === 'all');
    $('draw').hidden = $('size').hidden = !drawing;
    $('size').textContent = SIZES[size];
    $('chatInput').placeholder = active() ? tr('Можно дописать, модель учтёт') : drawing ? (photo ? tr('Что изменить на фото?') : tr('Опишите картинку')) : tr('Спросите или поручите дело');
  }
  function setDrawing(on) { drawing = on; renderChips(); picks.render(); }
  function setPhoto(url) { photo = url; renderChips(); }
  async function takeFile(file) {
    if (file.type.startsWith('image/')) {
      const bmp = await createImageBitmap(file).catch(() => null);
      if (!bmp) return toast(tr('Это фото не открылось'));
      const k = Math.min(1, 1280 / Math.max(bmp.width, bmp.height));
      const cv = el('canvas', { width: Math.round(bmp.width * k), height: Math.round(bmp.height * k) });
      const g = cv.getContext('2d');
      g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height); g.drawImage(bmp, 0, 0, cv.width, cv.height);
      return setPhoto(cv.toDataURL('image/jpeg', 0.88));
    }
    if (/\.(pdf|docx|xlsx|pptx|odt)$/i.test(file.name)) {
      if (file.size > 40e6) return toast(tr('Документ больше 40 МБ, такой пока не прочитать'));
      toast(tr`Читаем ${file.name}…`);
      const res = await fetch('/api/doc', { method: 'POST', headers: { 'x-name': encodeURIComponent(file.name) }, body: file }).catch(() => null);
      const j = await res?.json().catch(() => null);
      if (j?.error?.scan) return readScan(file);
      if (!res?.ok) return toast(j?.error?.message || tr('Документ не прочитался'));
      files.push({ name: file.name, text: j.text });
      return renderChips();
    }
    if (file.size > 400_000) return toast(tr('Файл слишком большой. Положите его в папку и выберите её через «плюс»'));
    const text = await file.text();
    if (text.includes('\u0000') || text.includes('\uFFFD\uFFFD')) return toast(tr('Такой файл не прочитать. Подойдут фото, PDF, Word, Excel, PowerPoint и текст'));
    files.push({ name: file.name, text });
    renderChips();
  }
  // Скан: рисуем страницы картинками, а текст с них читает модель, которая видит
  async function readScan(file) {
    try {
      const pdf = await import('/pdf.mjs');
      pdf.GlobalWorkerOptions.workerSrc = '/pdf.worker.mjs';
      const task = pdf.getDocument({ data: await file.arrayBuffer(), isEvalSupported: false });
      const doc = await task.promise; const n = Math.min(doc.numPages, 12); const pages = [];
      for (let i = 1; i <= n; i++) {
        toast(tr`Это скан. Готовим страницу ${i} из ${n}…`);
        const page = await doc.getPage(i); const base = page.getViewport({ scale: 1 }); const viewport = page.getViewport({ scale: Math.min(3, 1500 / Math.max(base.width, base.height)) });
        const canvas = el('canvas', { width: Math.round(viewport.width), height: Math.round(viewport.height) });
        await page.render({ canvas, canvasContext: canvas.getContext('2d'), viewport, background: '#fff' }).promise;
        pages.push(canvas.toDataURL('image/jpeg', 0.8));
      }
      const total = doc.numPages; task.destroy();
      const wait = { name: tr`${file.name}: распознаём текст`, text: '', busy: true };
      files.push(wait); renderChips();
      try {
        const r = await api('/api/ocr', 'POST', { pages });
        files = files.map((f) => (f === wait ? { name: file.name, text: tr`(Распознано со скана)\n${r.text}` } : f));
        toast(total > n ? tr`Прочитаны первые ${n} страниц из ${total}` : tr('Скан прочитан'));
      } catch (e) { files = files.filter((f) => f !== wait); throw e; } finally { renderChips(); }
    } catch (e) { toast(e.message || tr('Скан не прочитался')); }
  }
  const takeAll = async (l) => { for (const f of [...l].slice(0, 8)) await takeFile(f); $('chatInput').focus(); };
  const setFolder = (f) => { folder = f; if (id) patch(id, { folder: f }); renderChips(); };
  const start = (text) => { const t = $('chatInput'); setDrawing(false); t.value = t.value || text; grow(t); t.focus(); };
  $('attach').onclick = (e) => menu(e.currentTarget, [
    { icon: 'clip', text: tr('Фото или файл'), note: tr('PDF, Word, Excel, код. Можно перетащить'), run: () => $('file').click() },
    { icon: 'folder', text: tr('Работать с папкой'), note: tr('Код, документы, команды'), run: () => tryDo(async () => { const f = await pickFolder(); if (f) setFolder(f); }) },
    { icon: 'brush', text: tr('Нарисовать картинку'), run: () => { setDrawing(true); $('chatInput').focus(); } },
    { icon: 'film', text: tr('Снять видео'), note: ui.canVideo() ? tr('До 12 секунд по описанию') : tr('Нужен бесплатный ключ Agnes AI'), run: () => (ui.canVideo() ? start(tr('Сними видео: ')) : ui.connectVideo()) },
    { icon: 'doc', text: tr('Сделать документ'), note: window.desktop ? 'Word, Excel, PowerPoint, PDF' : 'Word, Excel, PowerPoint', run: () => start(tr('Сделай документ: ')) },
    window.desktop && { icon: 'globe', text: tr('Сделать на сайте'), note: tr('Откроет, заполнит, соберёт данные'), run: () => start(tr('Зайди на сайт ')) },
    { icon: 'screen', text: tr('Сделать на компьютере'), note: tr('Откроет программы и нажмёт кнопки'), run: () => start(tr('Сделай на моём компьютере: ')) },
  ]);
  $('place').onclick = (e) => { const p = proj(cur()?.project || project); menu(e.currentTarget, [{ icon: 'folder', text: tr('Выбрать другую'), note: folder || p?.folder, run: () => tryDo(async () => { const f = await pickFolder(); if (f) setFolder(f); }) }, folder && { icon: 'x', text: tr('Убрать папку'), run: () => setFolder('') }]); };
  $('mode').onclick = (e) => menu(e.currentTarget, [{ head: tr('Когда спрашивать разрешение') }, ...Object.entries(MODES).map(([k, [text, ic, note]]) => ({ icon: ic, text, note, on: k === mode, run: () => { mode = k; if (k !== 'all') save('mode', k); if (id) patch(id, { mode: k }); renderChips(); } }))]);
  $('effort').onclick = (e) => menu(e.currentTarget, [{ head: tr('Как отвечать') }, ...Object.entries(EFFORT).map(([k, [text, ic, note]]) => ({ icon: ic, text, note, on: k === effort, run: () => { effort = k; if (!quick) save('effort', k); if (id) patch(id, { effort: k }); renderChips(); } }))]);
  $('draw').onclick = () => setDrawing(false);
  $('size').onclick = () => { const k = Object.keys(SIZES); size = k[(k.indexOf(size) + 1) % k.length]; save('size', size); renderChips(); };
  $('file').onchange = () => { takeAll($('file').files); $('file').value = ''; };
  $('chatInput').onpaste = (e) => { if (e.clipboardData.files.length) { e.preventDefault(); takeAll(e.clipboardData.files); } };
  $('view-chat').ondragover = (e) => { e.preventDefault(); $('view-chat').classList.add('drop'); };
  $('view-chat').ondragleave = (e) => { if (!$('view-chat').contains(e.relatedTarget)) $('view-chat').classList.remove('drop'); };
  $('view-chat').ondrop = (e) => { e.preventDefault(); $('view-chat').classList.remove('drop'); takeAll(e.dataTransfer.files); };
  $('chatInput').oninput = () => { grow($('chatInput')); setSend($('chatSend'), active() && !$('chatInput').value.trim()); };
  $('chatInput').onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); if ($('chatInput').value.trim() || !active()) $('chatForm').requestSubmit(); } };
  let sending = false;
  $('chatForm').onsubmit = (e) => {
    e.preventDefault();
    const text = $('chatInput').value.trim();
    if (active() && !text) return tryDo(() => api(`/api/chats/${id}/stop`, 'POST', {}));
    if (sending || (!text && !photo && !files.length)) return $('chatInput').focus();
    if (files.some((f) => f.busy)) return toast(tr('Подождите, скан ещё распознаётся'));
    if (drawing && !text) return toast(photo ? tr('Напишите, что изменить на фото') : tr('Опишите картинку'));
    sending = true;
    tryDo(async () => {
      try {
        const body = active() ? { chat: id, text } : { chat: id || undefined, project: id ? undefined : project, text, photo: photo || undefined, files, model: picks.model(), mode, effort, voice: false, folder: folder || undefined, ...(drawing && { draw: true, size, engine: picks.engine() }) };
        const r = await api('/api/send', 'POST', body);
        $('chatInput').value = ''; grow($('chatInput')); photo = null; files = [];
        if (r.chat !== id) await open(r.chat); else { $('chatScroll').scrollTop = 1e9; renderChips(); }
      } finally { sending = false; }
    });
  };
  $('chatMenu').onclick = (e) => { if (cur()) chatMenu(e.currentTarget, cur()); };

  // ---------- голос ----------
  let recorder = null;
  function toWav(samples) {
    const v = new DataView(new ArrayBuffer(44 + samples.length * 2));
    const text = (at, s) => [...s].forEach((ch, i) => v.setUint8(at + i, ch.charCodeAt(0)));
    text(0, 'RIFF'); v.setUint32(4, 36 + samples.length * 2, true); text(8, 'WAVEfmt ');
    v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 16000, true); v.setUint32(28, 32000, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
    text(36, 'data'); v.setUint32(40, samples.length * 2, true);
    samples.forEach((s, i) => v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, s)) * 32767, true));
    return v.buffer;
  }
  $('mic').onclick = async () => {
    if (recorder) return recorder.stop();
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch { return toast(tr('Разрешите доступ к микрофону')); }
    const parts = [];
    recorder = new MediaRecorder(stream);
    recorder.ondataavailable = (e) => parts.push(e.data);
    recorder.onstop = async () => {
      recorder = null;
      stream.getTracks().forEach((t) => t.stop());
      $('mic').classList.remove('rec'); $('mic').disabled = true;
      toast(tr('Распознаём речь…'));
      try {
        const ctx = new AudioContext({ sampleRate: 16000 });
        const audio = await ctx.decodeAudioData(await new Blob(parts).arrayBuffer());
        ctx.close();
        const res = await fetch('/api/voice', { method: 'POST', body: toWav(audio.getChannelData(0)) });
        const j = await res.json();
        if (!res.ok) throw new Error(j.error.message);
        if (!j.text) throw new Error(tr('Речь не расслышалась'));
        $('chatInput').value = `${$('chatInput').value} ${j.text}`.trim();
        $('chatInput').oninput(); $('chatInput').focus();
      } catch (e) { toast(e.message); }
      $('mic').disabled = false;
    };
    recorder.start();
    $('mic').classList.add('rec');
  };

  // ---------- связь ----------
  let first = true;
  const shown = new Set();
  const source = new EventSource('/api/events');
  source.onmessage = (m) => {
    const e = JSON.parse(m.data);
    if (e.schedule) return ui.plansChanged();
    if (e.hello) { if (!first) { tryDo(list); if (id) open(id); } first = false; return; }
    if (e.gone) { chats.delete(e.chat); side(); return; }
    if (e.meta) {
      const was = chats.get(e.chat)?.status;
      chats.set(e.chat, e.meta); side();
      if (e.chat === id) redraw();
      else if (e.meta.status === 'waiting' && was !== 'waiting') toast(tr`«${e.meta.title}» ждёт вашего ответа`);
    }
    if (e.chat !== id) return;
    if (e.reload) { open(id); return; }
    if (e.item) {
      const at = log.findIndex((i) => i.n === e.item.n);
      if (at < 0) log.push(e.item); else log[at] = e.item;
      if (e.item.page && !shown.has(e.item.page.id)) { shown.add(e.item.page.id); openPage(e.item.page); }
    }
    if (e.drop !== undefined) log = log.filter((i) => i.n !== e.drop);
    if (e.n !== undefined) { const i = log.find((x) => x.n === e.n); if (i) { if (e.text) i.text += e.text; if (e.think) i.think += e.think; } }
    redraw();
  };
  // Чаты прежней версии лежали в самой странице: один раз переносим их в программу
  async function bring() {
    const db = await new Promise((ok) => { const r = indexedDB.open('ai', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => ok(r.result); r.onerror = () => ok(null); });
    if (!db) return;
    const old = await new Promise((ok) => { const r = db.transaction('kv').objectStore('kv').getAll(); r.onsuccess = () => ok(r.result.flat()); r.onerror = () => ok([]); });
    for (const c of old) await api('/api/import', 'POST', { chats: [c] });
    if (old.length) db.transaction('kv', 'readwrite').objectStore('kv').clear();
  }
  document.addEventListener('keydown', (e) => { if ((e.ctrlKey || e.metaKey) && e.code === 'KeyK') { e.preventDefault(); if (!$('box').open) searchBox(); } });
  return {
    menu, film, toWav, watch: (f) => { watcher = f; }, lastN: () => log.at(-1)?.n ?? -1, stop: () => { if (active()) api(`/api/chats/${id}/stop`, 'POST', {}).catch(() => {}); },
    async say(text) { for (let i = 0; i < 25 && active(); i++) await new Promise((r) => setTimeout(r, 120)); const r = await api('/api/send', 'POST', { chat: id || undefined, project: id ? undefined : project, text, model: picks.model(), mode, effort, voice: true }); if (r.chat !== id) await open(r.chat); },
    quote: (text) => { files = [...files.filter((f) => f.name !== tr('Скопированный текст')), { name: tr('Скопированный текст'), text }]; renderChips(); $('chatInput').focus(); },
    pickFolder, open, search: searchBox, renderSide, renderHead, closePage, kilo, plural, draw: (on) => setDrawing(on), get drawing() { return drawing; }, get id() { return id; },
    modelChanged: (m) => { if (id) patch(id, { model: m }); }, projectBox, start: async () => { await bring().catch(() => {}); await list(); }, files: () => $('file').click(), folder: () => tryDo(async () => { const f = await pickFolder(); if (f) setFolder(f); }),
  };
}
