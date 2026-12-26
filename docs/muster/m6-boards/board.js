{
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const root = document.documentElement;
const phone = matchMedia('(max-width: 899px)'), calm = matchMedia('(prefers-reduced-motion: reduce)');
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const P = {
  circle: '<circle cx="12" cy="12" r="8"/>', done: '<circle cx="12" cy="12" r="8"/><path d="m8.5 12 2.5 2.5 4.5-5"/>',
  check: '<path d="M20 6 9 17l-5-5"/>', left: '<path d="m15 18-6-6 6-6"/>', right: '<path d="m9 18 6-6-6-6"/>', down: '<path d="m6 9 6 6 6-6"/>', x: '<path d="m18 6-12 12M6 6l12 12"/>',
  plus: '<path d="M12 5v14M5 12h14"/>', more: '<circle cx="6" cy="12" r=".75"/><circle cx="12" cy="12" r=".75"/><circle cx="18" cy="12" r=".75"/>',
  clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>', ban: '<circle cx="12" cy="12" r="10"/><path d="M4.929 4.929 19.07 19.071"/>', list: '<path d="M3 6h.01M3 12h.01M3 18h.01M8 6h13M8 12h13M8 18h13"/>',
  hourglass: '<path d="M5 22h14M5 2h14m-2 20v-4.17a2 2 0 0 0-.59-1.42L12 12l-4.41 4.41A2 2 0 0 0 7 17.83V22M7 2v4.17a2 2 0 0 0 .59 1.42L12 12l4.41-4.41A2 2 0 0 0 17 6.17V2"/>',
  inbox: '<path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/>',
  folder: '<path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.7-.9l-.8-1.2A2 2 0 0 0 7.9 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/>',
  half: '<circle cx="12" cy="12" r="8"/><path d="M12 8a4 4 0 0 1 0 8z" fill="currentColor"/>',
};
const icon = (n, a = '') => `<svg class="icon" ${a} viewBox="0 0 24 24" aria-hidden="true">${P[n]}</svg>`;

// ---- Beispieldaten: Project aus der Spec M5, Termine rund um heute
const day = n => { const d = new Date(); d.setDate(d.getDate() + n); return d; };
const short = n => new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: '2-digit' }).format(day(n));
const sample = () => ({
  tasks: [
    { id: 1, title: 'Grundriss ausmessen', done: true, doneAt: 2 },
    { id: 2, title: 'Regale aussuchen', due: 0, list: [['Traglast vergleichen', true], ['Maße prüfen', true], ['Preis anfragen', false]], note: 'Tiefe höchstens 50 cm, sonst geht die Tür nicht auf.' },
    { id: 3, title: 'Regale aufbauen', due: 4, blockedBy: [2, 4] },
    { id: 4, title: 'Boden streichen', list: [['Fegen', true], ['Grundieren', false], ['Streichen', false]] },
    { id: 5, title: 'Zusage vom Elektriker', avail: 'waiting' },
    { id: 6, title: 'Steckdosen prüfen', blockedBy: [5] },
    { id: 7, title: 'Werkbank aufstellen', blockedBy: [3] },
    { id: 8, title: 'Inventarliste schreiben', due: -1, list: [['Schrauben', true], ['Werkzeug', true]], note: 'Liste noch einmal gegenlesen.' },
    { id: 9, title: 'Lampe über der Werkbank anbringen', avail: 'snoozed', until: 6 },
    { id: 10, title: 'Alte Regale entsorgen' },
    { id: 11, title: 'Farbreste zum Recyclinghof bringen', project: false },
    { id: 12, title: 'Wocheneinkauf erledigen', project: false },
  ].map((t, i) => ({ avail: 'available', done: false, doneAt: 0, list: [], blockedBy: [], project: true, inboxAt: 100 - i, ...t })),
  boards: [
    { id: 'a', name: 'Umbau', cols: [['c1', 'To do', null], ['c2', 'Doing', 'progress'], ['c3', 'Review', null], ['c4', 'Waiting', 'waiting'], ['c5', 'Done', 'done']].map(([id, name, sets]) => ({ id, name, sets })),
      cards: [[3, 'c1'], [6, 'c1'], [7, 'c1'], [9, 'c1'], [2, 'c2'], [4, 'c2'], [8, 'c3'], [5, 'c1'], [1, 'c3']].map(([task, col]) => ({ task, col })) },
    { id: 'b', name: 'Einkauf', cols: [['d1', 'To do', null], ['d2', 'Doing', 'progress'], ['d3', 'Done', 'done']].map(([id, name, sets]) => ({ id, name, sets })),
      cards: [[2, 'd2'], [4, 'd1']].map(([task, col]) => ({ task, col })) },
  ],
});
let db = sample(), view = 'a', selected = null, screen = 'project', stamp = 1000, uid = 1;
let adding = null, addText = '', editing = null, phoneCol = 0;
const task = id => db.tasks.find(t => t.id === +id);
const board = () => db.boards.find(b => b.id === view);

// ---- Regeln der Spec: Die Task ist die Wahrheit, die Karte merkt sich nur ihren Platz (ADR 0004)
const openBlockers = t => t.blockedBy.map(task).filter(b => b && !b.done);
const isBlocked = t => !t.done && t.avail === 'available' && openBlockers(t).length > 0;
const colOf = (b, c) => {
  const t = task(c.task), by = sets => b.cols.find(x => x.sets === sets);
  if (t.done) return by('done').id;
  if (t.avail === 'waiting' && by('waiting')) return by('waiting').id;
  return c.col;
};
const cardsIn = (b, col) => {
  const list = b.cards.filter(c => colOf(b, c) === col.id);
  return col.sets === 'done' ? list.sort((x, y) => task(y.task).doneAt - task(x.task).doneAt) : list;
};
const inProgress = t => !t.done && t.avail === 'available' && (t.list.some(i => i[1])
  || db.boards.some(b => b.cards.some(c => c.task === t.id && b.cols.find(x => x.id === c.col)?.sets === 'progress')));
const placesOf = t => db.boards.flatMap(b => b.cards.filter(c => c.task === t.id).map(c => `${b.name} · ${b.cols.find(x => x.id === colOf(b, c)).name}`));
const setDone = (t, done) => { if (done && !t.done) t.doneAt = ++stamp; if (!done && t.done) t.inboxAt = ++stamp; t.done = done; };
const setAvail = (t, avail) => { if (avail === 'available' && t.avail !== 'available') t.inboxAt = ++stamp; t.avail = avail; };

function place(id, colId, before) {
  const b = board(), col = b.cols.find(c => c.id === colId), card = b.cards.find(c => c.task === id), t = task(id);
  const from = colOf(b, card);
  if (col.sets === 'done') { if (t.done) return; return act(t, 'Task completed', () => setDone(t, true)); }
  if (col.sets === 'waiting' && from !== colId) return act(t, 'Moved to Waiting', () => { setDone(t, false); setAvail(t, 'waiting'); });
  change(() => {
    if (from !== colId) { setDone(t, false); if (t.avail === 'waiting') setAvail(t, 'available'); }
    if (col.sets !== 'waiting') card.col = colId;
    b.cards.splice(b.cards.indexOf(card), 1);
    const at = before == null ? -1 : b.cards.findIndex(c => c.task === before);
    b.cards.splice(at < 0 ? b.cards.length : at, 0, card);
  });
}
// Eine Aktion mit Undo: nimmt genau diese Änderung an dieser Task zurück
function act(t, text, run) {
  const { done, avail, doneAt, inboxAt } = t;
  change(run);
  toast(text, () => change(() => Object.assign(t, { done, avail, doneAt, inboxAt })));
}

// ---- Zeichnen
const ring = t => {
  const L = 2 * Math.PI * 8, n = t.list.length, d = t.list.filter(i => i[1]).length, gap = n > 1 ? 3.2 : 0;
  return n ? `<svg class="progress-ring" viewBox="0 0 24 24" aria-hidden="true">${t.list.map((_, i) => `<circle cx="12" cy="12" r="8" ${i < d ? 'data-done' : ''} stroke-dasharray="${L / n - gap} ${L}" transform="rotate(${360 * (i / n + gap / 2 / L) - 90} 12 12)"/>`).join('')}</svg>` : icon('circle');
};
const count = t => `${t.list.filter(i => i[1]).length}/${t.list.length}`;
const dueText = t => t.due == null || t.done ? null : t.due < 0 ? ['overdue', 'overdue'] : t.due === 0 ? ['today', 'due today'] : ['', `due ${short(t.due)}`];
const pill = (t, always) => {
  const [n, l] = t.done ? ['done', 'Done'] : t.avail === 'waiting' ? ['hourglass', 'Waiting'] : t.avail === 'snoozed' ? ['clock', 'Snoozed'] : isBlocked(t) ? ['ban', 'Blocked'] : inProgress(t) ? ['half', 'In progress'] : ['circle', 'Open'];
  return !always && ['Open', 'In progress'].includes(l) ? '' : `<span class="status-pill">${icon(n)}<span>${l}</span></span>`;
};
const reason = t => { const b = openBlockers(t); return `Blocked by ${b[0].title}`; };
const more = t => openBlockers(t).length > 1 ? `<span>+${openBlockers(t).length - 1}</span>` : '';
const colIcon = c => c.sets === 'progress' ? icon('half') : c.sets === 'waiting' ? icon('hourglass') : c.sets === 'done' ? icon('done') : '';
const colHint = c => ({ progress: 'Sets In progress', waiting: 'Sets Waiting', done: 'Completes the task' })[c.sets] || '';

function cardHtml(b, c, col) {
  const t = task(c.task), due = dueText(t), bits = [];
  if (t.list.length && !t.done) bits.push(`<span>${icon('list')}${count(t)}</span>`);
  if (due) bits.push(`<span data-due="${due[0]}">${due[1]}</span>`);
  if (!t.done && t.avail === 'waiting' && col.sets !== 'waiting') bits.push(`<span>${icon('hourglass')}Waiting</span>`);
  if (!t.done && t.avail === 'snoozed') bits.push(`<span>${icon('clock')}Snoozed until ${short(t.until)}</span>`);
  return `<li class="card" data-card="${t.id}" ${t.id === selected ? 'data-selected' : ''} ${isBlocked(t) ? 'data-blocked' : ''} ${t.done ? 'data-done' : ''}>
    <button type="button" class="card-open" data-do="open" data-id="${t.id}"><span class="card-title">${esc(t.title)}</span>
    ${isBlocked(t) ? `<span class="card-line" style="flex-wrap:nowrap;gap:var(--space-1)">${icon('ban')}<span class="cut" style="display:block">${esc(reason(t))}</span>${more(t)}</span>` : ''}
    ${bits.length ? `<span class="card-line">${bits.join('')}</span>` : ''}</button>
    <button type="button" class="icon-button card-more" data-do="card-menu" data-id="${t.id}" aria-label="Move or remove “${esc(t.title)}”" aria-haspopup="true">${icon('more')}</button></li>`;
}
function addHtml(b, col) {
  if (col.sets === 'done') return '';
  if (adding !== col.id) return `<button type="button" class="add-card" data-do="add" data-id="${col.id}">${icon('plus')}<span>Add task</span></button>`;
  const q = addText.trim().toLowerCase(), on = new Set(b.cards.map(c => c.task));
  const found = db.tasks.filter(t => !t.done && !on.has(t.id) && t.title.toLowerCase().includes(q)).sort((x, y) => y.project - x.project).slice(0, 5);
  return `<div class="add-form"><input class="input" id="add-input" placeholder="New or existing task" aria-label="Add task to ${esc(col.name)}" value="${esc(addText)}" autocomplete="off">
    ${q || found.length ? `<ul class="add-choices">${q ? `<li><button type="button" class="menu-item" data-do="add-new">${icon('plus')}<span>${esc(addText.trim())}</span><small>New</small></button></li>` : ''}
    ${found.map(t => `<li><button type="button" class="menu-item" data-do="add-old" data-id="${t.id}">${icon('circle')}<span>${esc(t.title)}</span>${t.project ? '' : '<small>No project</small>'}</button></li>`).join('')}</ul>` : ''}</div>`;
}
const nameInput = (value, label) => `<input class="input" id="name-input" value="${esc(value)}" aria-label="${label}" maxlength="60" autocomplete="off">`;
function columnHtml(b, col) {
  const cards = cardsIn(b, col);
  return `<section class="column" data-col="${col.id}" aria-label="${esc(col.name)}"><header class="column-head">${editing === col.id ? nameInput(col.name, 'Column name') : `${colIcon(col).replace('<svg', `<svg data-hint`)}<span class="column-name" title="${colHint(col)}">${esc(col.name)}</span><span class="count">${cards.length}</span><button type="button" class="icon-button" data-do="col-menu" data-id="${col.id}" aria-label="Column ${esc(col.name)}" aria-haspopup="true">${icon('more')}</button>`}</header>
    <ul class="cards">${cards.map(c => cardHtml(b, c, col)).join('') || '<li class="column-empty">No tasks</li>'}</ul>${addHtml(b, col)}</section>`;
}
function rowHtml(t, side) {
  const due = dueText(t);
  return `<li class="task-row${t.done ? ' task-row-done' : ''}" data-row="${t.id}" ${t.id === selected ? 'data-selected' : ''}>
    <button type="button" class="task-check" data-do="${t.done ? 'reopen' : 'complete'}" data-id="${t.id}" aria-label="${t.done ? 'Reopen' : 'Complete'} “${esc(t.title)}”">${t.done ? icon('done') : ring(t)}</button>
    <button type="button" class="task-row-link" data-do="open" data-id="${t.id}"><span class="task-row-content"><span class="task-row-title">${esc(t.title)}</span>${t.project && side ? '<span class="task-row-project"><span class="color-dot" style="background:var(--project-green)"></span><span class="task-row-title">Werkstatt einrichten</span></span>' : ''}${isBlocked(t) ? `<span class="task-row-project"><span class="task-row-title">${esc(reason(t))}</span>${more(t)}</span>` : ''}</span>
    <span class="task-row-meta">${t.list.length && !t.done ? `<span class="task-row-date">${count(t)}</span>` : ''}${due ? `<span class="task-row-date" data-due="${due[0]}">${due[1]}</span>` : ''}${side ? '' : pill(t)}</span></button></li>`;
}
const inbox = () => db.tasks.filter(t => !t.done && t.avail === 'available' && !isBlocked(t)).sort((x, y) => y.inboxAt - x.inboxAt);
function drawSide() {
  const list = inbox(), groups = [['Blocked', db.tasks.filter(isBlocked)], ['Waiting', db.tasks.filter(t => !t.done && t.avail === 'waiting')], ['Snoozed', db.tasks.filter(t => !t.done && t.avail === 'snoozed')], ['Done', db.tasks.filter(t => t.done).sort((x, y) => y.doneAt - x.doneAt)]];
  $('.sidebar').innerHTML = `<header class="sidebar-header"><span class="brand" style="cursor:default"><svg class="icon" viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="3"/><path d="M8 8h8M8 12h8M8 16h5"/></svg><span class="brand-name">Taskroom</span></span></header>
    <button type="button" class="button button-primary new-task" data-do="absent">${icon('plus')}<span>New task</span><kbd class="kbd">N</kbd></button>
    <div class="sidebar-navigation"><button type="button" class="section-heading" data-do="absent">${icon('inbox')}<span class="section-heading-label">Inbox</span><span class="count">${list.length}</span></button><button type="button" class="section-heading" data-active data-do="project">${icon('folder')}<span class="section-heading-label">Projects</span><span class="count">1</span></button></div>
    <section class="sidebar-section"><ul class="task-list">${list.map(t => rowHtml(t, true)).join('')}</ul>${list.length ? '' : '<p class="sidebar-quiet inbox-zero">Inbox zero</p>'}</section>
    <div class="sidebar-groups">${groups.filter(g => g[1].length).map(([l, ts]) => `<section class="sidebar-section"><button type="button" class="task-group-toggle" data-do="group" data-id="${l}" aria-expanded="${!!open[l]}"><span class="section-heading-label">${l}</span><span class="count">${ts.length}</span><span class="chevron" ${open[l] ? 'data-open' : ''}>${icon('right')}</span></button>${open[l] ? `<ul class="task-list">${ts.map(t => rowHtml(t, true)).join('')}</ul>` : ''}</section>`).join('')}</div>`;
}
const open = {};
function drawMain() {
  const b = board(), order = t => t.done ? 4 : isBlocked(t) ? 1 : t.avail === 'waiting' ? 2 : t.avail === 'snoozed' ? 3 : 0;
  const steps = db.tasks.filter(t => t.project).sort((x, y) => order(x) - order(y) || x.id - y.id);
  const tabs = `<div class="board-tabs" role="tablist"><button type="button" role="tab" class="board-tab" aria-selected="${view === 'list'}" data-do="view" data-id="list">List</button>
    ${db.boards.map(x => editing === x.id ? nameInput(x.name, 'Board name') : `<button type="button" role="tab" class="board-tab" aria-selected="${x.id === view}" data-do="view" data-id="${x.id}">${esc(x.name)}</button>`).join('')}
    ${b ? `<button type="button" class="icon-button" data-do="board-menu" aria-label="Board ${esc(b.name)}" aria-haspopup="true">${icon('more')}</button>` : ''}
    <button type="button" class="board-tab" data-quiet data-do="new-board">${icon('plus')}<span>New board</span></button></div>`;
  const strip = b ? `<div class="column-strip"><div class="column-names">${b.cols.map((c, i) => `<button type="button" data-do="go-col" data-id="${i}" aria-current="${i === phoneCol}">${colIcon(c)}<span>${esc(c.name)}</span><span class="count">${cardsIn(b, c).length}</span></button>`).join('')}<button type="button" data-do="new-col" aria-label="New column">${icon('plus')}</button></div><button type="button" class="icon-button" data-do="col-menu" data-id="${b.cols[Math.min(phoneCol, b.cols.length - 1)].id}" aria-label="Column ${esc(b.cols[Math.min(phoneCol, b.cols.length - 1)].name)}" aria-haspopup="true">${icon('more')}</button></div>` : '';
  $('.project-main').innerHTML = `<header class="task-topbar"><button type="button" class="icon-button task-back" data-do="home" aria-label="Back">${icon('left')}</button><div class="task-breadcrumb" data-area="side_projects"><span class="color-dot"></span><span>Side projects</span></div></header>
    <div class="project-head"><h1 class="project-title">Werkstatt einrichten</h1>${tabs}</div>${strip}
    ${b ? `<div class="board">${b.cols.map(c => columnHtml(b, c)).join('')}<button type="button" class="add-card column-new" data-do="new-col">${icon('plus')}<span>New column</span></button></div>`
      : `<div class="project-list"><ul class="task-list">${steps.map(t => rowHtml(t)).join('')}</ul></div>`}`;
}
function drawTask() {
  const el = $('.board-task'), t = task(selected);
  el.hidden = !t; if (!t) { el.innerHTML = ''; return; }
  const places = placesOf(t);
  el.innerHTML = `<header class="board-task-top"><span>${t.project ? 'Werkstatt einrichten' : ''}</span><button type="button" class="icon-button" data-do="close" aria-label="Close task">${icon('x', 'data-pc')}${icon('left', 'data-phone')}</button></header>
    <div class="board-task-body"><h2 class="board-task-title">${esc(t.title)}</h2>
    <div class="task-status">${pill(t, true)}</div>
    <div class="task-actions">${t.done ? `<button type="button" class="button button-secondary" data-do="reopen" data-id="${t.id}">Reopen</button>` : `<button type="button" class="button button-primary" data-do="complete" data-id="${t.id}">${icon('check')}<span>Complete</span></button><button type="button" class="button button-quiet" data-do="move-menu" data-id="${t.id}" aria-haspopup="true"><span>Move</span>${icon('down')}</button>`}</div>
    ${t.note ? `<p>${esc(t.note)}</p>` : ''}
    ${t.list.length ? `<section class="task-checklist"><header class="checklist-header"><h2>Checklist</h2><span class="checklist-count">${count(t)}</span></header><ul class="checklist-items">${t.list.map(([x, d], i) => `<li class="checklist-item" ${d ? 'data-done' : ''}><button type="button" role="checkbox" class="task-check" data-do="tick" data-id="${i}" aria-checked="${d}" aria-label="${esc(x)}">${icon(d ? 'done' : 'circle')}</button><span class="checklist-title-container"><button type="button" class="checklist-title" style="cursor:default" tabindex="-1" data-do="tick" data-id="${i}">${esc(x)}</button></span></li>`).join('')}</ul></section>` : ''}
    <dl class="facts">${places.length ? `<div><dt>Board</dt><dd>${places.map(esc).join('<br>')}</dd></div>` : ''}${t.due != null ? `<div><dt>Due date</dt><dd>${t.due === 0 ? 'Today' : new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' }).format(day(t.due))}</dd></div>` : ''}
    ${t.blockedBy.length ? `<div><dt>Blocked by</dt><dd>${t.blockedBy.map(task).map(x => `<button type="button" data-do="open" data-id="${x.id}" ${x.done ? 'data-done' : ''}>${esc(x.title)}</button>`).join('')}</dd></div>` : ''}</dl></div>`;
}
const keep = ['.board', '.project-list', '.board-task-body', '.column-names', '.sidebar'];
function draw(flip) {
  const pos = keep.map(s => [s, $(s)?.scrollLeft, $(s)?.scrollTop]), cols = $$('.column').map(c => [c.dataset.col, $('.cards', c).scrollTop]);
  const old = flip && new Map($$('.card[data-card]:not(.ghost)').map(c => [c.dataset.card, c.getBoundingClientRect()]));
  drawSide(); drawMain(); drawTask();
  $('.shell').dataset.screen = screen;
  for (const [s, l, t] of pos) { const e = $(s); if (e) { e.scrollLeft = l || 0; e.scrollTop = t || 0; } }
  for (const [id, t] of cols) { const e = $(`.column[data-col="${id}"] .cards`); if (e) e.scrollTop = t; }
  const input = $('#name-input') || $('#add-input');
  if (input) { input.focus({ preventScroll: true }); if (input.id === 'name-input') input.select(); }
  if (old && !calm.matches && !phone.matches) for (const c of $$('.card[data-card]')) {
    const a = old.get(c.dataset.card), n = c.getBoundingClientRect();
    if (a && (a.x !== n.x || a.y !== n.y)) c.animate([{ transform: `translate(${a.x - n.x}px,${a.y - n.y}px)` }, { transform: 'none' }], { duration: 180, easing: 'cubic-bezier(.2,.8,.3,1)' });
  }
}
function change(run) { run(); draw(true); }

// ---- Meldung, Menü, Dialog
let toastTimer;
function toast(text, undo) {
  clearTimeout(toastTimer);
  $('#toast').innerHTML = `<div class="toast"><span class="toast-text">${text}</span>${undo ? '<button type="button" class="toast-action">Undo</button>' : ''}</div>`;
  if (undo) $('.toast-action').onclick = () => { $('#toast').innerHTML = ''; undo(); };
  toastTimer = setTimeout(() => { $('#toast').innerHTML = ''; }, undo ? 10000 : 3000);
}
let menuFrom = null;
function closeLayer() { $('#layer').innerHTML = ''; menuFrom?.setAttribute('aria-expanded', 'false'); menuFrom = null; }
function menu(from, items) {
  closeLayer(); menuFrom = from; from.setAttribute('aria-expanded', 'true');
  const list = items.filter(Boolean);
  $('#layer').innerHTML = `${phone.matches ? '<div class="muster-scrim" data-do="dismiss"></div>' : ''}<div class="menu" role="menu">${list.map((x, i) => x === '-' ? '<hr>' : typeof x === 'string' ? `<div class="menu-label">${esc(x)}</div>` : `<button type="button" role="menuitem" class="menu-item" data-item="${i}" ${x.off ? 'disabled' : ''} ${x.danger ? 'data-danger' : ''}>${x.icon || ''}<span>${esc(x.label)}</span>${x.hint ? `<small>${esc(x.hint)}</small>` : ''}${x.on ? icon('check') : ''}</button>`).join('')}</div>`;
  const m = $('#layer .menu'), r = from.getBoundingClientRect();
  if (!phone.matches) {
    m.style.left = Math.max(8, Math.min(r.left, innerWidth - m.offsetWidth - 8)) + 'px';
    m.style.top = (r.bottom + 4 + m.offsetHeight > innerHeight - 8 ? Math.max(8, r.top - 4 - m.offsetHeight) : r.bottom + 4) + 'px';
  }
  m.onclick = e => { const b = e.target.closest('[data-item]'); if (b) { closeLayer(); list[b.dataset.item].run(); } };
  $('.menu-item:not(:disabled)', m)?.focus({ preventScroll: true });
}
function dialog(title, text, label, run) {
  closeLayer();
  $('#layer').innerHTML = `<div class="muster-scrim"><div class="dialog" role="dialog" aria-modal="true" aria-labelledby="dt"><h2 class="dialog-title" id="dt">${esc(title)}</h2><p>${esc(text)}</p><div class="dialog-actions"><button type="button" class="button button-secondary" data-do="dismiss">Cancel</button><button type="button" class="button button-danger" id="yes">${label}</button></div></div></div>`;
  $('#yes').onclick = () => { closeLayer(); run(); };
  $('#layer .button-secondary').focus();
}

// ---- Bedienung
function openTask(id) { selected = id; screen = phone.matches ? 'task' : 'project'; adding = null; draw(); const c = $(`.card[data-card="${id}"]`); if (c && !phone.matches) c.scrollIntoView({ inline: 'nearest', block: 'nearest' }); }
function goCol(i, smooth) { phoneCol = i; const s = $('.board'); if (phone.matches && s) s.scrollTo({ left: i * s.clientWidth, behavior: smooth && !calm.matches ? 'smooth' : 'instant' }); markCol(); }
function markCol() {
  const b = board(); if (!b) return;
  $$('.column-names [data-do="go-col"]').forEach((x, i) => { x.setAttribute('aria-current', i === phoneCol); if (i === phoneCol && phone.matches) { const p = x.parentElement; p.scrollLeft = x.offsetLeft - p.offsetLeft - p.clientWidth / 2 + x.offsetWidth / 2; } });
  const m = $('.column-strip > .icon-button'), c = b.cols[phoneCol]; if (m && c) { m.dataset.id = c.id; m.setAttribute('aria-label', `Column ${c.name}`); }
}
function addTask(id) {
  const b = board(), col = b.cols.find(c => c.id === adding), t = task(id);
  addText = '';
  change(() => { t.project = true; b.cards.push({ task: t.id, col: col.sets === 'waiting' ? b.cols.find(c => !['waiting', 'done'].includes(c.sets)).id : col.id }); if (col.sets === 'waiting') setAvail(t, 'waiting'); });
}
function addNew() {
  const title = addText.trim(); if (!title) return;
  const t = { id: 100 + uid++, title, avail: 'available', done: false, doneAt: 0, list: [], blockedBy: [], project: true, inboxAt: ++stamp };
  db.tasks.push(t); addTask(t.id);
}
function saveName(ok) {
  if (editing === null) return;
  const v = $('#name-input')?.value.trim(), x = db.boards.find(b => b.id === editing) || board()?.cols.find(c => c.id === editing);
  editing = null; if (ok && v && x) x.name = v; draw();
}
const absent = () => toast('Im Muster nicht dabei');
const DO = {
  absent, dismiss: closeLayer,
  home() { screen = 'home'; draw(); }, project() { screen = 'project'; draw(); goCol(phoneCol); },
  group(id) { open[id] = !open[id]; drawSide(); },
  open(id) { openTask(+id); },
  close() { selected = null; screen = 'project'; draw(); goCol(phoneCol); },
  view(id) { view = id; adding = null; phoneCol = 0; if (id !== 'list' && selected && !board().cards.some(c => c.task === selected)) selected = null; draw(); goCol(0); },
  complete(id) { const t = task(id); act(t, 'Task completed', () => setDone(t, true)); },
  reopen(id) { const t = task(id); change(() => setDone(t, false)); },
  tick(i) { const t = task(selected); change(() => { t.list[i][1] = !t.list[i][1]; }); },
  add(id) { adding = id; addText = ''; draw(); $('.add-form')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); },
  'add-new': addNew, 'add-old'(id) { addTask(+id); },
  'go-col'(i) { goCol(+i, true); },
  'move-menu'(id, el) {
    const t = task(id);
    menu(el, [t.avail !== 'available' && { label: 'Back to inbox', run: () => change(() => setAvail(t, 'available')) }, t.avail !== 'waiting' && { label: 'Waiting', icon: icon('hourglass'), run: () => act(t, 'Moved to Waiting', () => setAvail(t, 'waiting')) }, t.avail !== 'snoozed' && { label: 'Snooze until tomorrow', icon: icon('clock'), run: () => act(t, 'Snoozed', () => { t.until = 1; setAvail(t, 'snoozed'); }) }]);
  },
  'card-menu'(id, el) {
    const b = board(), t = task(id), card = b.cards.find(c => c.task === +id), now = colOf(b, card);
    menu(el, ['Move to', ...b.cols.map(c => ({ label: c.name, icon: colIcon(c) || icon('circle', 'style="visibility:hidden"'), on: c.id === now, run: () => c.id !== now && place(+id, c.id) })), '-',
      { label: 'Remove from board', run() { const at = b.cards.indexOf(card); change(() => b.cards.splice(at, 1)); toast('Removed from board', () => change(() => b.cards.splice(at, 0, card))); } }]);
  },
  'col-menu'(id, el) {
    const b = board(), i = b.cols.findIndex(c => c.id === id), c = b.cols[i], plain = b.cols.filter(x => !['waiting', 'done'].includes(x.sets));
    const rename = { label: 'Rename', run() { editing = id; draw(); } };
    if (c.sets === 'done') return menu(el, [rename]);
    const only = plain.length === 1 && plain[0] === c, full = b.cards.some(x => x.col === id) || cardsIn(b, c).length > 0;
    const opt = (sets, label) => {
      const other = b.cols.find(x => x.sets === sets && sets && x !== c), hint = other ? `Set by ${other.name}` : sets === 'waiting' && only ? 'Needs another column' : (sets === 'waiting') !== (c.sets === 'waiting') && full ? 'Only while empty' : '';
      return { label, on: c.sets === sets, off: !!hint && c.sets !== sets, hint: c.sets === sets ? '' : hint, run: () => change(() => { c.sets = sets; }) };
    };
    const step = d => () => { change(() => { b.cols.splice(i, 1); b.cols.splice(i + d, 0, c); }); goCol(i + d); };
    menu(el, [rename, i > 0 && { label: 'Move left', run: step(-1) }, i < b.cols.length - 2 && { label: 'Move right', run: step(1) }, '-', 'Tasks in this column become', opt(null, 'Unchanged'), opt('progress', 'In progress'), opt('waiting', 'Waiting'), '-',
      { label: 'Delete column', danger: true, off: only, hint: only ? 'Needs one column' : '', run() {
        const next = plain.filter(x => x !== c).sort((x, y) => Math.abs(b.cols.indexOf(x) - i) - Math.abs(b.cols.indexOf(y) - i))[0], moved = b.cards.filter(x => x.col === id).length;
        change(() => { b.cards.forEach(x => { if (x.col === id) x.col = next.id; }); b.cols.splice(i, 1); }); goCol(Math.max(0, i - 1));
        if (moved) toast(`Tasks moved to ${esc(next.name)}`);
      } }]);
  },
  'board-menu'(_, el) {
    const b = board();
    menu(el, [{ label: 'Rename board', run() { editing = b.id; draw(); } }, { label: 'Delete board', danger: true, run: () => dialog(`Delete board “${b.name}”?`, 'Its tasks stay in the project.', 'Delete', () => { db.boards.splice(db.boards.indexOf(b), 1); DO.view(db.boards[0]?.id || 'list'); }) }]);
  },
  'new-board'() {
    const id = 'n' + uid++;
    db.boards.push({ id, name: 'New board', cols: [['To do', null], ['Doing', 'progress'], ['Done', 'done']].map(([name, sets], i) => ({ id: id + i, name, sets })), cards: [] });
    editing = id; DO.view(id);
  },
  'new-col'() { const b = board(), id = 'k' + uid++; b.cols.splice(b.cols.length - 1, 0, { id, name: 'New column', sets: null }); editing = id; draw(); goCol(b.cols.length - 2); $(`.column[data-col="${id}"]`)?.scrollIntoView({ inline: 'nearest', block: 'nearest' }); $('#name-input')?.focus({ preventScroll: true }); },
};
let justDragged = false;
document.addEventListener('click', e => {
  if (justDragged) { justDragged = false; e.preventDefault(); return; }
  if (!e.target.closest('#layer') && $('#layer .menu')) { const same = menuFrom?.contains(e.target); closeLayer(); if (same) return; }
  const el = e.target.closest('[data-do]');
  if (adding && !e.target.closest('.add-form') && !el) { adding = null; draw(); }
  if (el) DO[el.dataset.do]?.(el.dataset.id, el);
});
document.addEventListener('input', e => { if (e.target.id === 'add-input') { addText = e.target.value; const p = e.target.selectionStart; draw(); $('#add-input').setSelectionRange(p, p); } });
document.addEventListener('focusout', e => { if (e.target.id === 'name-input' && e.target.isConnected) setTimeout(() => { if (!$('#name-input')?.matches(':focus')) saveName(true); }); });
document.addEventListener('keydown', e => {
  if (e.target.id === 'name-input') { if (e.key === 'Enter') saveName(true); if (e.key === 'Escape') saveName(false); return; }
  if (e.target.id === 'add-input') { if (e.key === 'Enter') addNew(); if (e.key === 'Escape') { adding = null; draw(); } return; }
  if (e.key === 'Escape') { if (drag) endDrag(false); else if ($('#layer').children.length) closeLayer(); else if (selected) DO.close(); }
  const items = $$('#layer .menu-item:not(:disabled)');
  if (items.length && /^Arrow(Up|Down)$/.test(e.key)) { e.preventDefault(); const i = items.indexOf(document.activeElement); items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length].focus(); }
});
document.addEventListener('scroll', e => {
  if (e.target.classList?.contains('board') && phone.matches) { const i = Math.round(e.target.scrollLeft / e.target.clientWidth); if (i !== phoneCol && board()?.cols[i]) { phoneCol = i; markCol(); } }
}, true);

// ---- Ziehen, nur mit der Maus. Am iPhone geht es über das Menü an der Karte
let drag = null;
document.addEventListener('pointerdown', e => {
  justDragged = false;
  const card = e.target.closest('.card');
  if (!card || e.button || e.pointerType === 'touch' || phone.matches || e.target.closest('.card-more')) return;
  drag = { id: +card.dataset.card, card, x: e.clientX, y: e.clientY, on: false };
});
document.addEventListener('pointermove', e => {
  if (!drag) return;
  if (!drag.on) {
    if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 5) return;
    const r = drag.card.getBoundingClientRect(), g = drag.card.cloneNode(true);
    g.classList.add('ghost'); g.style.width = r.width + 'px'; document.body.append(g);
    Object.assign(drag, { on: true, ghost: g, dx: drag.x - r.x, dy: drag.y - r.y });
    drag.card.dataset.lifted = ''; document.body.dataset.dragging = ''; closeLayer();
  }
  e.preventDefault();
  Object.assign(drag, { px: e.clientX, py: e.clientY });
  aim();
});
function aim() {
  const d = drag, s = $('.board'), r = s.getBoundingClientRect();
  d.ghost.style.left = d.px - d.dx + 'px'; d.ghost.style.top = d.py - d.dy + 'px';
  const col = $$('.column').find(c => { const q = c.getBoundingClientRect(); return d.px >= q.left - 6 && d.px <= q.right + 6; });
  if (col) {
    const done = board().cols.find(c => c.id === col.dataset.col).sets === 'done', cards = $$('.card:not([data-lifted])', col);
    const next = done ? cards[0] : cards.find(c => { const q = c.getBoundingClientRect(); return d.py < q.top + q.height / 2; });
    $('.column-empty', col)?.remove();
    if (next) next.before(d.card); else $('.cards', col).append(d.card);
    d.col = col.dataset.col; d.before = next ? +next.dataset.card : null;
  }
  const v = d.px > r.right - 48 ? 10 : d.px < r.left + 48 ? -10 : 0;
  if (v && !d.timer) d.timer = setInterval(() => { if (!drag) return; s.scrollLeft += v; aim(); }, 16);
  if (!v && d.timer) { clearInterval(d.timer); d.timer = 0; }
}
function endDrag(drop) {
  const d = drag; drag = null; if (!d) return;
  if (!d.on) return;
  clearInterval(d.timer); d.ghost.remove(); delete document.body.dataset.dragging;
  justDragged = true; setTimeout(() => { justDragged = false; });
  draw(); // Ausgangslage herstellen, dann die Änderung zeigen
  if (drop && d.col) place(d.id, d.col, d.before);
}
document.addEventListener('pointerup', () => endDrag(true));
document.addEventListener('pointercancel', () => endDrag(false));

// ---- Leiste des Musters
function look(v) { root.dataset.look = v; $$('[data-look-set]').forEach(b => b.setAttribute('aria-pressed', b.dataset.lookSet === v)); }
function device(v) {
  $$('[data-device]').forEach(b => b.setAttribute('aria-pressed', b.dataset.device === v));
  $('.shell').hidden = v === 'phone'; $('.geraet').hidden = v !== 'phone';
  const f = $('.geraet iframe'); if (v === 'phone' && f && !f.src) { f.src = 'phone.html'; }
}
$$('[data-look-set]').forEach(b => { b.onclick = () => look(b.dataset.lookSet); });
$$('[data-device]').forEach(b => { b.onclick = () => device(b.dataset.device); });
$('#reset')?.addEventListener('click', () => { db = sample(); view = 'a'; selected = adding = editing = null; screen = 'project'; phoneCol = 0; $('#toast').innerHTML = ''; closeLayer(); draw(); const f = $('.geraet iframe'); if (f?.src) f.src = 'phone.html'; });
phone.addEventListener('change', () => { screen = selected && phone.matches ? 'task' : 'project'; draw(); goCol(phoneCol); });
look('a'); draw();
}
