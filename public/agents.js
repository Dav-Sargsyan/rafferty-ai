// Экран агентов: постановка задачи, ход работы, разрешения
export function createAgentView(ui) {
  const { $, el, icon, iconBtn, btn, api, toast, tryDo, confirmBox, markdown, load, save, morph, enter, setSend, pretty, split, zoom, setTitle } = ui;
  const root = $('view-agents');
  const KINDS = {
    code: { icon: 'code', title: 'Писать код', text: 'Создаёт и правит файлы в выбранной папке, запускает и проверяет', hint: 'Например: сделай страницу-визитку с тёмной темой' },
    screen: { icon: 'screen', title: 'Управлять компьютером', text: 'Видит экран, нажимает кнопки, печатает и открывает программы', hint: 'Например: открой Блокнот и напиши список покупок' },
  };
  const STATUS = { working: 'Работает', waiting: 'Ждёт вас', done: 'Готово', stopped: 'Остановлено', failed: 'Не получилось' };
  let kind = load('agentKind', 'code');
  let folder = load('agentFolder', '');
  let list = [];
  let task = null; // открытая задача
  let source = null;
  const nodes = new Map();

  // ---------- каркас ----------
  const scroll = el('div', { className: 'scroll' });
  const thread = el('div', { className: 'thread steps' });
  scroll.append(thread);
  const input = el('textarea', { rows: 1, ariaLabel: 'Задача агенту' });
  const send = el('button', { type: 'submit', className: 'send' });
  const place = el('button', { type: 'button', className: 'toggle', title: 'Папка, в которой агенту можно работать', onclick: () => tryDo(pickFolder) });
  const state = el('span', { className: 'agent-state' });
  const form = el('form', { className: 'composer' }, input, el('div', { className: 'tools' }, place, state, el('span', { className: 'gap' }), send));
  const kinds = el('div', { className: 'kinds' });
  const recent = el('div', { className: 'recent' });
  root.append(scroll, el('div', { className: 'hello' }, el('h1', { textContent: 'Поручите дело агенту' })), el('div', { className: 'dock' }, kinds, form, recent));
  const grow = () => { input.style.height = 'auto'; input.style.height = `${input.scrollHeight}px`; };
  const active = () => Boolean(task && ['working', 'waiting'].includes(task.status));
  input.oninput = grow;
  input.onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); if (!active()) form.requestSubmit(); } };
  const tail = (p) => p.split(/[\\/]/).filter(Boolean).pop() || p;

  function renderHome() {
    root.classList.toggle('home', !task);
    kinds.hidden = Boolean(task);
    recent.hidden = Boolean(task);
    kinds.replaceChildren(...Object.entries(KINDS).map(([id, k]) => el('button', { type: 'button', className: `kind${id === kind ? ' on' : ''}`, ariaPressed: String(id === kind), onclick: () => { kind = id; save('agentKind', id); renderHome(); input.focus(); } }, icon(k.icon), el('b', { textContent: k.title }), el('small', { textContent: k.text }))));
    const k = task?.kind || kind;
    place.hidden = k !== 'code';
    place.disabled = Boolean(task);
    const f = task?.folder || folder;
    place.replaceChildren(icon('folder'), el('span', { textContent: f ? tail(f) : 'Выбрать папку' }));
    place.title = f || 'Папка, в которой агенту можно работать';
    input.placeholder = task ? 'Уточните или дайте следующее задание' : KINDS[k].hint;
    recent.replaceChildren(el('p', { className: 'agent-note', textContent: k === 'code' ? 'Файлы агент правит только в этой папке. Перед правками и командами спросит разрешение. Содержимое файлов уходит в онлайн-модель.' : `Снимки экрана уходят в онлайн-модель, поэтому закройте личное. Перед действиями агент спросит разрешение.${window.desktop ? ' Экстренная остановка: Ctrl+Alt+Q.' : ''}` }),
      ...list.slice(0, 5).map((t) => el('div', { className: 'chat' }, el('button', { type: 'button', className: 'open', title: t.goal, onclick: () => open(t.id) }, icon(KINDS[t.kind].icon), el('span', { textContent: t.goal }), el('small', { textContent: STATUS[t.status] })),
        iconBtn('trash', 'Удалить из списка', () => tryDo(async () => { await api(`/api/agent/${t.id}`, 'DELETE'); await loadList(); })))));
    setSend(send, active());
    setTitle(task ? task.goal : '');
    renderState();
  }
  function renderState() {
    if (!task) return state.replaceChildren();
    state.className = `agent-state ${task.status}`;
    state.replaceChildren(el('span', { className: task.status === 'working' ? 'shine' : '', textContent: STATUS[task.status] }), task.via ? el('small', { textContent: pretty(split(task.via)[1]) }) : '');
  }
  async function pickFolder() {
    if (window.desktop) {
      const f = await window.desktop.pickFolder();
      if (f) { folder = f; save('agentFolder', f); renderHome(); }
      return;
    }
    const box = $('box');
    const field = el('input', { name: 'folder', placeholder: 'C:\\Projects\\my-site', value: folder, ariaLabel: 'Путь к папке', autocomplete: 'off', spellcheck: false });
    const f = el('form', { onsubmit: (e) => { e.preventDefault(); folder = field.value.trim().replace(/^"|"$/g, ''); save('agentFolder', folder); box.close(); renderHome(); } }, field, el('div', { className: 'end' }, btn('Отмена', () => box.close()), el('button', { type: 'submit', className: 'btn main', textContent: 'Выбрать' })));
    box.className = 'box';
    box.replaceChildren(el('h2', { textContent: 'Папка проекта' }), el('p', { textContent: 'Скопируйте путь из адресной строки Проводника. Править файлы агент сможет только в ней.' }), f);
    box.showModal();
    field.focus();
  }

  // ---------- шаги ----------
  const LOOK = {
    list_files: ['folder', () => 'Смотрит файлы'], read_file: ['file', (a) => `Читает ${a.path}`], search: ['search', (a) => `Ищет «${a.text}»`],
    write_file: ['edit', (a, i) => `${i.diff && i.diff.before === null ? 'Создаёт' : 'Переписывает'} ${a.path}`], edit_file: ['edit', (a) => `Правит ${a.path}`],
    run_command: ['terminal', (a) => a.why || 'Запускает команду'], look: ['eye', (a, i) => (i.window ? `Смотрит на экран: ${i.window}` : 'Смотрит на экран')], click: ['hand', (a) => `Нажимает: ${a.what || 'точку на экране'}`],
    type_text: ['keys', (a) => `Печатает «${String(a.text || '').slice(0, 120)}»`], press_keys: ['keys', (a) => `Нажимает ${a.keys}`], scroll: ['hand', (a) => (a.direction === 'up' ? 'Листает вверх' : 'Листает вниз')],
    open: ['globe', (a) => `Открывает ${a.target}`], wait: ['pause', () => 'Ждёт загрузки'], ask_user: ['spark', (a) => a.question],
  };
  const answer = (n, decision, text) => tryDo(() => api(`/api/agent/${task.id}/answer`, 'POST', { n, decision, text }));
  function diffView(d) {
    const box = el('div', { className: 'diff' });
    const lines = (text, cls) => text.split('\n').slice(0, 400).forEach((l) => box.append(el('div', { className: cls, textContent: l || ' ' })));
    if (d.before) lines(d.before, 'was');
    lines(d.after, 'now');
    return box;
  }
  function stepNode(i) {
    if (i.type === 'user') return el('div', { className: 'user' }, el('p', { textContent: i.text }));
    if (i.type === 'text') return el('div', { className: 'md say', innerHTML: markdown(i.text) });
    if (i.type === 'final') return el('div', { className: 'final' }, icon('check'), el('div', { className: 'md', innerHTML: markdown(i.text) }));
    if (i.type === 'error') return el('div', { className: 'fail', textContent: i.text });
    if (i.type === 'note') return el('div', { className: 'wait', textContent: i.text });
    const [ic, title] = LOOK[i.tool] || ['spark', () => i.tool];
    const n = el('div', { className: `step ${i.state}` }, el('div', { className: 'step-top' }, icon(i.state === 'failed' || i.state === 'denied' ? 'x' : ic), el('span', { className: i.state === 'run' ? 'shine' : '', textContent: title(i.args || {}, i) })));
    const waiting = i.state === 'ask' && active();
    if (i.tool === 'run_command') n.append(el('pre', { className: 'cmd', textContent: i.args.command }));
    if (i.diff) n.append(waiting ? diffView(i.diff) : el('details', {}, el('summary', { textContent: 'Что изменилось' }), diffView(i.diff)));
    if (i.output) n.append(el('details', { open: Boolean(i.failed) }, el('summary', { textContent: 'Вывод команды' }), el('pre', { className: 'cmd', textContent: i.output })));
    if (i.image) n.append(el('img', { className: 'screen', src: i.image, alt: 'Снимок экрана', onclick: () => zoom(i.image, 'Снимок экрана') }));
    if (i.answer) n.append(el('small', { textContent: `Вы ответили: ${i.answer}` }));
    if (i.state === 'denied') n.append(el('small', { textContent: 'Вы запретили' }));
    if (i.error) n.append(el('small', { className: 'bad', textContent: i.error }));
    if (waiting && i.tool === 'ask_user') {
      const field = el('input', { placeholder: 'Ваш ответ', ariaLabel: 'Ваш ответ', autocomplete: 'off' });
      n.append(el('form', { className: 'more', onsubmit: (e) => { e.preventDefault(); if (field.value.trim()) answer(i.n, 'yes', field.value.trim()); } }, field, el('button', { type: 'submit', className: 'btn main', textContent: 'Ответить' })));
      setTimeout(() => field.focus(), 60);
    } else if (waiting) {
      n.append(el('div', { className: 'permit' }, btn('Разрешить', () => answer(i.n, 'yes'), 'main'), i.canAll && btn('Разрешить до конца задачи', () => answer(i.n, 'all')), btn('Запретить', () => answer(i.n, 'no'))));
      if (!i.canAll) n.append(el('small', { textContent: 'Такие команды спрашиваем каждый раз: они могут удалить данные или выйти в интернет.' }));
    }
    return n;
  }
  function put(i, fresh) {
    const stick = scroll.scrollHeight - scroll.scrollTop - scroll.clientHeight < 120;
    const n = stepNode(i);
    const old = nodes.get(i.n);
    if (old) {
      const was = [...old.querySelectorAll('details')].map((d) => d.open);
      n.querySelectorAll('details').forEach((d, k) => { d.open ||= Boolean(was[k]); });
      old.replaceWith(n);
    } else { if (fresh) n.classList.add('pop'); thread.append(n); }
    nodes.set(i.n, n);
    if (stick) scroll.scrollTo({ top: scroll.scrollHeight, behavior: fresh ? 'smooth' : 'auto' });
  }
  function renderEnd() {
    if (active() || !task.undo) return;
    thread.append(el('div', { className: 'after' }, btn('Отменить правки в файлах', () => confirmBox('Отменить правки?', `Файлы, которые изменил агент (${task.undo}), станут такими, как до задачи. Ваши правки в них после этого тоже пропадут.`, 'Отменить правки', async () => { await api(`/api/agent/${task.id}/undo`, 'POST', {}); toast('Файлы возвращены'); open(task.id); }))));
  }
  function open(id) {
    source?.close();
    let started = false;
    const same = task?.id === id;
    source = new EventSource(`/api/agent/${id}/events`);
    source.onmessage = (e) => {
      const d = JSON.parse(e.data);
      if (d.task) {
        const draw = () => {
          task = d.task;
          thread.replaceChildren();
          nodes.clear();
          for (const i of task.log) put(i, false);
          renderHome();
          renderEnd();
          scroll.scrollTop = scroll.scrollHeight;
        };
        if (started || same) return draw();
        started = true;
        return morph(draw);
      }
      if (!task) return;
      if (d.via) { task.via = d.via; renderState(); }
      if (d.item) { task.log[d.item.n] = d.item; put(d.item, true); }
      if (d.status) {
        task.status = d.status;
        setSend(send, active());
        renderState();
        for (const i of task.log) if (i.state === 'ask') put(i, false);
        if (!active()) open(id); // берём итог целиком, вместе со списком правок
      }
    };
    source.onerror = () => { if (source.readyState === EventSource.CLOSED) toast('Связь с программой потеряна'); };
  }
  async function loadList() { list = await api('/api/agent'); if (!task) renderHome(); }
  function home() { source?.close(); source = null; task = null; renderHome(); enter(root); tryDo(loadList); }

  form.onsubmit = (e) => {
    e.preventDefault();
    if (active()) return tryDo(() => api(`/api/agent/${task.id}/stop`, 'POST', {}));
    const text = input.value.trim();
    if (!text) return input.focus();
    if (!task && kind === 'code' && !folder) return tryDo(pickFolder);
    tryDo(async () => {
      if (task) await api(`/api/agent/${task.id}/message`, 'POST', { text });
      else open((await api('/api/agent', 'POST', { kind, goal: text, folder })).id);
      input.value = '';
      grow();
    });
  };
  renderHome();
  return { home, opened() { if (!task) { renderHome(); tryDo(loadList); input.focus(); } else setTitle(task.goal); } };
}
