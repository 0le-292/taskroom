{
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const root = document.documentElement;
const calm = matchMedia('(prefers-reduced-motion: reduce)'), phone = matchMedia('(max-width: 899px)');
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const P = {
  circle: '<circle cx="12" cy="12" r="8"/>', done: '<circle cx="12" cy="12" r="8"/><path d="m8.5 12 2.5 2.5 4.5-5" pathLength="1"/>',
  star: '<path d="M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.68a.53.53 0 0 0 .4.29l5.166.75a.53.53 0 0 1 .294.904l-3.738 3.644a.53.53 0 0 0-.153.469l.883 5.145a.53.53 0 0 1-.77.559l-4.62-2.43a.53.53 0 0 0-.494 0l-4.62 2.43a.53.53 0 0 1-.77-.559l.883-5.145a.53.53 0 0 0-.153-.469L3.355 8.92a.53.53 0 0 1 .294-.904l5.166-.75a.53.53 0 0 0 .4-.29z"/>',
  check: '<path d="M20 6 9 17l-5-5"/>', left: '<path d="m15 18-6-6 6-6"/>', right: '<path d="m9 18 6-6-6-6"/>', down: '<path d="m6 9 6 6 6-6"/>', x: '<path d="m18 6-12 12M6 6l12 12"/>',
  clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>', undo: '<path d="M9 14 4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>', list: '<path d="M3 6h.01M3 12h.01M3 18h.01M8 6h13M8 12h13M8 18h13"/>',
  hourglass: '<path d="M5 22h14M5 2h14m-2 20v-4.17a2 2 0 0 0-.59-1.42L12 12l-4.41 4.41A2 2 0 0 0 7 17.83V22M7 2v4.17a2 2 0 0 0 .59 1.42L12 12l4.41-4.41A2 2 0 0 0 17 6.17V2"/>',
};
const icon = n => `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${P[n]}</svg>`;
const AREAS = { work: 'Work', personal: 'Personal', side_projects: 'Side projects' };

// ---- Stufen
const LEVELS = [
  ['Heute', 'So reagiert Taskroom jetzt (Beispieldaten).'],
  ['A Dezent', 'Leuchtet beim Antippen auf, blendet weich ein und aus.'],
  ['B Deutlich', 'Knöpfe geben nach, der Haken zeichnet sich, Blätter gleiten.'],
  ['C Kräftig', 'Alles federt nach. Absichtlich auffällig.'],
];
let fx = 2;
try { const s = localStorage.getItem('muster64'); if (s && LEVELS[s]) fx = +s; } catch {}
function setLevel(n) {
  fx = n; root.dataset.fx = n;
  try { localStorage.setItem('muster64', n); } catch {}
  $$('.muster-wahl button').forEach((b, i) => b.setAttribute('aria-pressed', i === n));
  $('#erklaerung').textContent = calm.matches && n ? 'Dein Gerät hat „Bewegung reduzieren“ an: Du siehst nur das Aufleuchten.' : LEVELS[n][1];
}
$('.muster-wahl').innerHTML = LEVELS.map(([l], i) => `<button type="button" data-level="${i}">${l}</button>`).join('');

// Spielt nur, wenn die Stufe es will. Gibt immer ein Promise zurück.
const SPRING = 'cubic-bezier(.3,1.7,.5,1)', OUT = 'cubic-bezier(.2,.8,.3,1)';
function play(el, byLevel, opt = {}) {
  const spec = byLevel[fx];
  if (!el || !spec || calm.matches || document.hidden) return Promise.resolve();
  const [frames, duration, easing = OUT] = spec;
  return el.animate(frames, { duration, easing, fill: 'backwards', ...opt }).finished.catch(() => {});
}
function burst(el, big) {
  if (fx !== 3 || calm.matches || !el) return;
  const r = el.getBoundingClientRect(), b = document.createElement('span');
  b.className = 'burst'; b.style.left = r.x + r.width / 2 + 'px'; b.style.top = r.y + r.height / 2 + 'px';
  document.body.append(b);
  b.animate([{ transform: 'scale(.6)', opacity: 1 }, { transform: `scale(${big ? 4 : 3})`, opacity: 0 }], { duration: 420, easing: 'ease-out' }).finished.finally(() => b.remove());
}

// ---- Beispieldaten
const sample = () => [
  { id: 1, title: 'Umzug planen', area: 'personal', due: '28.12.', note: 'Schlüsselübergabe um 10 Uhr. Kartons nach Zimmern beschriften.', list: [['Transporter reservieren', true], ['Kartons packen', false], ['Strom ummelden', false]] },
  { id: 2, title: 'Angebot prüfen', area: 'work' },
  { id: 3, title: 'Wocheneinkauf erledigen', area: 'personal' },
  { id: 4, title: 'Paket abholen', due: 'today', star: true },
  { id: 5, title: 'Backup vom Thin Client testen', area: 'side_projects', list: [['Sicherung einspielen', false], ['Stichprobe öffnen', false]] },
  { id: 6, title: 'Rechnung ablegen', area: 'work' },
  { id: 7, title: 'Rückmeldung vom Vermieter', area: 'personal', state: 'waiting' },
].map(t => ({ state: 'inbox', star: false, list: [], ...t }));
let tasks = sample(), filter = 'all', selected = null, nextId = 100;
const open = { waiting: false, snoozed: false, done: false };
const get = id => tasks.find(t => t.id === +id);
const inFilter = t => filter === 'all' || t.area === filter;
const inbox = () => tasks.filter(t => t.state === 'inbox' && inFilter(t));

// ---- Zeichnen
function ring({ list }) {
  const L = 2 * Math.PI * 8, n = list.length, d = list.filter(i => i[1]).length, gap = n > 1 ? 3.2 : 0;
  return `<svg class="progress-ring" viewBox="0 0 24 24" aria-hidden="true">${list.map((_, i) => `<circle cx="12" cy="12" r="8" ${i < d ? 'data-done' : ''} stroke-dasharray="${L / n - gap} ${L}" transform="rotate(${360 * (i / n + gap / 2 / L) - 90} 12 12)"/>`).join('')}</svg>`;
}
const count = t => `${t.list.filter(i => i[1]).length}/${t.list.length}`;
const checkIcon = t => t.list.length ? ring(t) : icon('circle');
const due = t => t.due ? `<span class="task-row-date" ${t.due === 'today' ? 'data-due="today"' : ''}>due ${t.due}</span>` : '';
const meta = t => (t.list.length ? `<span class="task-row-date">${count(t)}</span>` : '') + due(t) + (t.state === 'snoozed' ? `<span class="task-row-date">until ${t.until}</span>` : '');
const starBtn = (t, small) => `<button type="button" class="today-mark ${small ? 'icon-button' : 'button button-quiet'}" data-do="star" data-id="${t.id}" data-star="${t.id}" aria-pressed="${t.star}" ${small ? `aria-label="Today: ${esc(t.title)}"` : ''}>${icon('star')}${small ? '' : '<span>Today</span>'}</button>`;
function row(t) {
  const done = t.state === 'done';
  return `<li class="task-row${done ? ' task-row-done' : ''}" data-row="${t.id}" ${t.id === selected && !done ? 'data-selected' : ''}>
    ${done ? `<span class="task-check">${icon('done')}</span>` : `<button type="button" class="task-check" data-do="complete" data-id="${t.id}" aria-label="Complete “${esc(t.title)}”">${checkIcon(t)}</button>`}
    ${done ? '<span class="task-row-link">' : `<button type="button" class="task-row-link" data-do="open" data-id="${t.id}">`}<span class="task-row-content"><span class="task-row-title">${esc(t.title)}</span></span>${done ? '' : `<span class="task-row-meta">${meta(t)}</span>`}${done ? '</span>' : '</button>'}
    ${done || t.state !== 'inbox' ? `<button type="button" class="icon-button" data-do="back" data-id="${t.id}" aria-label="Back to inbox">${icon('undo')}</button>` : starBtn(t, true)}</li>`;
}
function drawCounts() {
  $('#inbox-count').textContent = inbox().length;
  $('#zero').hidden = inbox().length > 0 || $('#inbox').children.length > 0;
}
function drawInbox() { $('#inbox').innerHTML = inbox().map(row).join(''); drawCounts(); }
function drawGroups() {
  const g = [['waiting', 'Waiting'], ['snoozed', 'Snoozed'], ['done', 'Done']].map(([k, l]) => [k, l, tasks.filter(t => t.state === k && inFilter(t))]).filter(x => x[2].length);
  $('#groups').hidden = !g.length;
  $('#groups').innerHTML = g.map(([k, l, ts]) => `<section class="sidebar-section"><button type="button" class="task-group-toggle" data-do="group" data-id="${k}" aria-expanded="${open[k]}"><span class="section-heading-label">${l}</span><span class="count">${ts.length}</span><span class="chevron" ${open[k] ? 'data-open' : ''}>${icon('right')}</span></button>${open[k] ? `<ul class="task-list">${ts.map(row).join('')}</ul>` : ''}</section>`).join('');
}
function drawFilter() {
  $('.area-filter').innerHTML = [['all', 'All'], ...Object.entries(AREAS)].map(([k, l]) => `<button type="button" data-do="filter" data-id="${k}" data-area="${k}" aria-pressed="${k === filter}">${k === 'all' ? '' : '<span class="color-dot"></span>'}${l}</button>`).join('');
}
const pill = t => t.state === 'waiting' ? icon('hourglass') + '<span>Waiting</span>' : t.state === 'snoozed' ? icon('clock') + '<span>Snoozed</span>' : t.list.some(i => i[1]) ? ring(t) + '<span>In progress</span>' : icon('circle') + '<span>Open</span>';
const status = t => `<div class="task-status"><span class="status-pill" data-pill>${pill(t)}</span>${t.state === 'inbox' ? starBtn(t) : ''}</div>`;
const completeBtn = t => `<button type="button" class="button button-primary" data-do="complete" data-id="${t.id}">${icon('check')}<span>Complete</span></button>`;
const moveBtn = t => `<div class="menu-root move-menu"><button type="button" class="button button-quiet move-trigger" data-do="move" data-id="${t.id}" aria-haspopup="true"><span>Move</span>${icon('down')}</button></div>`;
const bar = t => t.list.length ? `<section class="checklist-progress"><div class="menu-item" style="cursor:default;background:none">${icon('list')}<span class="section-heading-label">Checklist</span><span class="count" data-count>${count(t)}</span><span class="checklist-progress-track"><span data-bar style="width:${t.list.filter(i => i[1]).length / t.list.length * 100}%"></span></span></div></section>` : '';
const info = t => (t.area ? `<div class="inspector-assignment" data-area="${t.area}"><span class="color-dot"></span><span>${AREAS[t.area]}</span></div>` : '') + (t.due ? `<div class="context-line"><span>Due date</span><span>${t.due === 'today' ? 'Today' : t.due + '2026'}</span></div>` : '') + bar(t);
const item = (t, [text, d], i) => `<li class="checklist-item" ${d ? 'data-done' : ''} data-item="${i}"><button type="button" role="checkbox" class="task-check" data-do="tick" data-id="${t.id}" data-i="${i}" aria-checked="${d}" aria-label="${esc(text)}">${icon(d ? 'done' : 'circle')}</button><span class="checklist-title-container"><button type="button" class="checklist-title" data-do="tick" data-id="${t.id}" data-i="${i}" tabindex="-1"><span>${esc(text)}</span></button></span></li>`;
function drawDetail() {
  const t = get(selected), el = $('#detail');
  if (!t) { el.innerHTML = ''; return; }
  el.innerHTML = `<header class="task-topbar"><button type="button" class="icon-button task-back" data-do="home" aria-label="Back">${icon('left')}</button><div class="task-breadcrumb" ${t.area ? `data-area="${t.area}"` : ''}>${t.area ? `<span class="color-dot"></span><span>${AREAS[t.area]}</span>` : ''}</div></header>
    <div class="task-body"><h1 class="task-title-heading"><span class="task-title">${esc(t.title)}</span></h1><div class="task-content">${t.note ? `<p style="color:var(--ink-secondary)">${esc(t.note)}</p>` : ''}
    ${t.list.length ? `<section class="task-checklist"><header class="checklist-header"><h2>Checklist</h2><span class="checklist-count" data-count>${count(t)}</span></header><ul class="checklist-items">${t.list.map((x, i) => item(t, x, i)).join('')}</ul></section>` : ''}</div></div>
    <aside class="inspector"><header class="inspector-header"><h2 class="inspector-title">Context</h2></header>${status(t)}<div class="task-actions">${completeBtn(t)}${moveBtn(t)}</div>${info(t)}</aside>
    <div class="action-bar">${status(t)}<div class="task-actions" data-with-move>${moveBtn(t)}${completeBtn(t)}<button type="button" class="button button-quiet" data-do="context" data-id="${t.id}">Context</button></div></div>`;
}
function markSelected() { $$('[data-row]').forEach(r => r.toggleAttribute('data-selected', +r.dataset.row === selected)); }
function show(id, dir = 1) {
  selected = id; $('.shell').dataset.screen = id === null ? 'list' : 'detail';
  markSelected(); drawDetail();
  const small = phone.matches, el = small ? (id === null ? $('.sidebar') : $('#detail')) : $('.task-body');
  const x = d => [{ transform: `translateX(${dir * d}px)`, opacity: 0 }, { transform: 'none', opacity: 1 }];
  play(el, [0, [[{ opacity: 0 }, { opacity: 1 }], 130], [x(small ? 28 : 8), 200], [x(small ? innerWidth * .6 : 28), 340, 'cubic-bezier(.2,1.1,.3,1)']]);
}

// ---- Meldung
let toastTimer;
async function hideToast() {
  clearTimeout(toastTimer);
  const el = $('#toast .toast:not([data-out])'); if (!el) return;
  el.dataset.out = 1;
  await play(el, [0, [[{}, { opacity: 0 }], 120], [[{}, { opacity: 0, transform: 'translateY(8px)' }], 160], [[{}, { opacity: 0, transform: 'translateY(40px) scale(.9)' }], 220]], { fill: 'both' });
  el.remove();
}
function toast(text, undo) {
  clearTimeout(toastTimer);
  $('#toast').innerHTML = `<div class="toast"><span class="toast-text">${text}</span><button type="button" class="toast-action">Undo</button></div>`;
  const el = $('#toast .toast');
  $('.toast-action', el).onclick = () => { hideToast(); undo(); };
  play(el, [0, [[{ opacity: 0 }, { opacity: 1 }], 140], [[{ opacity: 0, transform: 'translateY(16px)' }, { opacity: 1, transform: 'none' }], 220], [[{ opacity: 0, transform: 'translateY(70px) scale(.85)' }, { opacity: 1, transform: 'none' }], 460, SPRING]]);
  toastTimer = setTimeout(hideToast, 10000);
}

// ---- Zeile verlässt die Inbox, Zeile kommt dazu
async function leave(id, ticked) {
  const r = $(`#inbox [data-row="${id}"]`); if (!r) return drawCounts();
  $$('button', r).forEach(b => { b.disabled = true; });
  if (ticked && fx > 1 && !calm.matches) {
    const c = $('.task-check', r);
    c.innerHTML = icon('done'); c.classList.add('just-done'); r.classList.add('task-row-done');
    const p = $('path', c);
    p.style.strokeDasharray = 1;
    play(p, [0, 0, [[{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], 200], [[{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], 260]]);
    play($('.icon', c), [0, 0, [[{ transform: 'scale(.7)' }, { transform: 'scale(1.15)' }, { transform: 'none' }], 240], [[{ transform: 'scale(.4)' }, { transform: 'scale(1.7)' }, { transform: 'none' }], 420]]);
    burst(c, true);
    await new Promise(f => setTimeout(f, fx === 2 ? 320 : 460));
  }
  const h = r.offsetHeight + 'px'; r.style.overflow = 'hidden'; r.style.minHeight = 0;
  await play(r, [0,
    [[{ height: h, opacity: 1 }, { height: h, opacity: 0, offset: .55 }, { height: 0, opacity: 0 }], 200],
    [[{ height: h, opacity: 1 }, { height: h, opacity: 0, offset: .4 }, { height: 0, opacity: 0 }], 240],
    [[{ height: h, opacity: 1, transform: 'none' }, { height: h, opacity: 0, transform: 'translateX(60%)', offset: .55 }, { height: 0, opacity: 0, transform: 'translateX(60%)' }], 380]], { fill: 'both' });
  r.remove(); drawCounts();
}
function enter(id) {
  drawInbox();
  const r = $(`#inbox [data-row="${id}"]`); if (!r) return;
  const h = r.offsetHeight + 'px'; r.style.minHeight = 0;
  play(r, [0,
    [[{ opacity: 0 }, { opacity: 1 }], 180],
    [[{ height: 0, opacity: 0, background: '#282828' }, { height: h, opacity: 1, background: '#282828', offset: .4 }, { height: h, background: 'transparent' }], 520],
    [[{ height: 0, opacity: 0, transform: 'scale(.8)', background: '#132946' }, { height: h, opacity: 1, transform: 'scale(1.04)', background: '#132946', offset: .4 }, { height: h, transform: 'none', background: 'transparent' }], 760]]).then(() => { r.style.minHeight = ''; });
}
function bump(sel) { $$(sel).forEach(e => play(e, [0, 0, 0, [[{ transform: 'none' }, { transform: 'scale(1.6)' }, { transform: 'none' }], 300]])); }
function moveOut(t, change, text, ticked) {
  const before = { ...t }, wasOpen = selected === t.id, list = inbox(), i = list.indexOf(t);
  Object.assign(t, change);
  if (before.state === 'inbox') leave(t.id, ticked); 
  drawGroups(); $('#inbox-count').textContent = inbox().length; bump('#inbox-count');
  if (wasOpen) show(phone.matches ? null : (list[i + 1] ?? list[i - 1])?.id ?? null, phone.matches ? -1 : 1);
  toast(text, () => { Object.assign(t, { state: before.state, star: before.star, until: before.until }); drawGroups(); before.state === 'inbox' ? enter(t.id) : drawInbox(); if (!phone.matches && wasOpen) show(t.id); });
}

// ---- Menü am PC, Blatt am iPhone
let closeLayer = null;
const layerIn = [0, [[{ opacity: 0 }, { opacity: 1 }], 120], [[{ opacity: 0, transform: 'translateY(-6px) scale(.97)' }, { opacity: 1, transform: 'none' }], 160], [[{ opacity: 0, transform: 'translateY(-14px) scale(.8)' }, { opacity: 1, transform: 'none' }], 380, SPRING]];
function sheet(title, html, from, cls = 'move-sheet-scrim') {
  const s = document.createElement('div'); s.className = `dialog-scrim ${cls}`;
  s.innerHTML = `<div class="dialog" role="dialog" aria-modal="true" aria-label="${title}"><h2 class="dialog-title">${title}</h2>${cls ? `<button type="button" class="icon-button move-close" data-do="close" aria-label="Close">${icon('x')}</button>` : ''}${html}</div>`;
  document.body.append(s);
  const d = $('.dialog', s), up = cls && phone.matches;
  play(s, [0, [[{ opacity: 0 }, { opacity: 1 }], 140], [[{ background: 'transparent' }, {}], 200], [[{ background: 'transparent' }, {}], 260]]);
  play(d, up ? [0, 0, [[{ transform: 'translateY(100%)' }, { transform: 'none' }], 260], [[{ transform: 'translateY(100%)' }, { transform: 'translateY(0)', offset: .55 }, { transform: 'translateY(10px)', offset: .75 }, { transform: 'none' }], 520, 'ease-out']] : layerIn);
  s.addEventListener('pointerdown', e => { if (e.target === s) { e.preventDefault(); closeLayer?.(); } });
  closeLayer = async () => {
    closeLayer = null; s.style.pointerEvents = 'none'; from?.focus({ preventScroll: true });
    play(d, up ? [0, 0, [[{}, { transform: 'translateY(100%)' }], 180, 'ease-in'], [[{}, { transform: 'translateY(100%)' }], 240, 'ease-in']] : [0, 0, 0, 0], { fill: 'both' });
    await play(s, [0, [[{}, { opacity: 0 }], 120], [[{}, up ? { background: 'transparent' } : { opacity: 0 }], up ? 180 : 120], [[{}, up ? { background: 'transparent' } : { opacity: 0 }], up ? 240 : 160]], { fill: 'both' });
    s.remove();
  };
  return s;
}
function choices(t) {
  const a = (k, l) => `<button type="button" class="menu-item move-assignment" data-do="area" data-id="${t.id}" data-to="${k}" ${(t.area ?? '') === k ? 'aria-current="true"' : ''}>${k ? '<span class="color-dot"></span>' : ''}<span>${l}</span>${(t.area ?? '') === k ? icon('check') : ''}</button>`;
  return `<div class="move-choices-panel"><div role="group">${a('', 'No area')}${Object.entries(AREAS).map(([k, l]) => `<div data-area="${k}">${a(k, l)}</div>`).join('')}</div>${t.state === 'inbox' ? `<div class="move-section"><button type="button" class="menu-item" data-do="waiting" data-id="${t.id}">${icon('hourglass')}Waiting</button></div><div class="move-snooze move-section"><p class="move-area-title">${icon('clock')}Snooze</p><div class="move-choices"><button type="button" class="button button-quiet" data-do="snooze" data-id="${t.id}" data-to="25.12.2026">Tomorrow</button><button type="button" class="button button-quiet" data-do="snooze" data-id="${t.id}" data-to="28.12.2026">Next week</button></div></div>` : ''}</div>`;
}

// ---- Aktionen
const act = {
  home() { if (phone.matches && selected !== null) show(null, -1); },
  open(t) { if (selected !== t.id || phone.matches) show(t.id); },
  complete(t) { moveOut(t, { state: 'done', star: false }, 'Completed', true); },
  waiting(t) { closeLayer?.(); moveOut(t, { state: 'waiting', star: false }, 'Moved to Waiting'); },
  snooze(t, b) { closeLayer?.(); moveOut(t, { state: 'snoozed', star: false, until: b.dataset.to }, 'Snoozed'); },
  back(t) { t.state = 'inbox'; tasks = [t, ...tasks.filter(x => x !== t)]; drawGroups(); enter(t.id); if (selected === t.id) drawDetail(); },
  star(t, b) {
    t.star = !t.star;
    $$(`[data-star="${t.id}"]`).forEach(s => s.setAttribute('aria-pressed', t.star));
    if (!t.star) return;
    const s = $('.icon', b);
    play(s, [0, 0, [[{ transform: 'scale(.8)' }, { transform: 'scale(1.3)' }, { transform: 'none' }], 260], [[{ transform: 'scale(.3) rotate(-70deg)' }, { transform: 'scale(1.9) rotate(12deg)' }, { transform: 'none' }], 480]]);
    burst(s);
  },
  tick(t, b) {
    const x = t.list[b.dataset.i], li = b.closest('li'); x[1] = !x[1];
    li.toggleAttribute('data-done', x[1]);
    const c = $('.task-check', li); c.innerHTML = icon(x[1] ? 'done' : 'circle'); c.setAttribute('aria-checked', x[1]);
    $$('[data-count]').forEach(e => { e.textContent = count(t); }); bump('.checklist-count');
    $$('[data-bar]').forEach(e => { e.style.width = t.list.filter(i => i[1]).length / t.list.length * 100 + '%'; });
    $$('[data-pill]').forEach(e => { e.innerHTML = pill(t); });
    const r = $(`[data-row="${t.id}"]`); if (r) { $('.task-check', r).innerHTML = checkIcon(t); $('.task-row-meta', r).innerHTML = meta(t); }
    const title = $('.checklist-title', li);
    play(title, [0, [[{ opacity: .4 }, { opacity: 1 }], 160], [[{ opacity: .4 }, { opacity: 1 }], 220], [[{ transform: 'translateX(8px)', opacity: .3 }, { transform: 'none', opacity: 1 }], 380, SPRING]]);
    if (!x[1]) return;
    const p = $('path', c); p.style.strokeDasharray = 1;
    play(p, [0, 0, [[{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], 200], [[{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], 260]]);
    play($('.icon', c), [0, [[{ opacity: .3 }, { opacity: 1 }], 140], [[{ transform: 'scale(.7)' }, { transform: 'scale(1.2)' }, { transform: 'none' }], 240], [[{ transform: 'scale(.4)' }, { transform: 'scale(1.8)' }, { transform: 'none' }], 420]]);
    burst(c);
  },
  filter(_, b) { filter = b.dataset.id; $$('.area-filter button').forEach(x => x.setAttribute('aria-pressed', x === b)); drawInbox(); drawGroups(); play($('#inbox'), [0, [[{ opacity: 0 }, { opacity: 1 }], 120], [[{ opacity: 0, transform: 'translateY(4px)' }, { opacity: 1, transform: 'none' }], 180], [[{ opacity: 0, transform: 'translateY(24px)' }, { opacity: 1, transform: 'none' }], 360, SPRING]]); },
  group(_, b) {
    const k = b.dataset.id; open[k] = !open[k]; drawGroups();
    const n = $(`.task-group-toggle[data-id="${k}"]`), u = n.nextElementSibling; n.focus({ preventScroll: true });
    if (u) { const h = u.offsetHeight + 'px'; play(u, [0, [[{ opacity: 0 }, { opacity: 1 }], 140], [[{ height: 0, opacity: 0, overflow: 'hidden' }, { height: h, opacity: 1, overflow: 'hidden' }], 200], [[{ height: 0, opacity: 0, overflow: 'hidden' }, { height: h, opacity: 1, overflow: 'hidden' }], 340, 'cubic-bezier(.3,1.4,.5,1)']]); }
  },
  move(t, b) {
    if (phone.matches) return sheet('Move', choices(t), b);
    const box = b.parentElement;
    if (closeLayer) return closeLayer();
    const m = document.createElement('div'); m.className = 'menu'; m.dataset.align = 'end'; m.innerHTML = choices(t); m.style.transformOrigin = 'top right'; box.append(m);
    play(m, layerIn);
    const away = e => { if (!box.contains(e.target)) closeLayer?.(); };
    document.addEventListener('pointerdown', away);
    closeLayer = async () => { closeLayer = null; document.removeEventListener('pointerdown', away); m.style.pointerEvents = 'none'; await play(m, [0, [[{}, { opacity: 0 }], 100], [[{}, { opacity: 0, transform: 'translateY(-4px)' }], 110], [[{}, { opacity: 0, transform: 'scale(.85)' }], 160]], { fill: 'both' }); m.remove(); };
  },
  area(t, b) { closeLayer?.(); t.area = b.dataset.to || undefined; drawInbox(); drawGroups(); setTimeout(drawDetail, phone.matches ? 0 : fx * 60); },
  context(t, b) { sheet('Context', info(t) || '<p class="move-note">No details</p>', b); },
  close() { closeLayer?.(); },
  capture(_, b) {
    if (closeLayer) return;
    const s = sheet('New task', '<form class="capture-form"><input class="input capture-input" id="neu" aria-label="Title" placeholder="What needs doing?" maxlength="500" enterkeyhint="done" autocomplete="off"></form>', b, '');
    const f = $('input', s); f.focus();
    $('form', s).onsubmit = e => { e.preventDefault(); const title = f.value.trim(); if (!title) return; closeLayer?.(); const t = { id: nextId++, title, state: 'inbox', star: false, list: [] }; tasks.unshift(t); if (filter !== 'all') { filter = 'all'; drawFilter(); } enter(t.id); };
  },
};
document.addEventListener('click', e => {
  const l = e.target.closest('[data-level]'); if (l) { hideToast(); return setLevel(+l.dataset.level); }
  const b = e.target.closest('[data-do]'); if (!b || b.disabled) return;
  act[b.dataset.do](get(b.dataset.id), b);
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') closeLayer?.();
  if (e.key.toLowerCase() === 'n' && !e.ctrlKey && !e.metaKey && !e.altKey && !e.target.closest?.('input')) { e.preventDefault(); act.capture(null, document.activeElement); }
});

// ---- Drücken: bei Berührung erst nach 40 ms, damit Scrollen nichts aufblitzen lässt; kurze Tipps bleiben 110 ms sichtbar
let press = null;
const PRESS = '.button,.icon-button,.menu-item[data-do],.task-check[data-do],.area-filter button,.section-heading,.capture-fab,.toast-action,.task-group-toggle,.task-row-link[data-do]';
function release(fast) {
  if (!press) return; const { el, timer, at } = press; press = null; clearTimeout(timer);
  if (fast) return el.classList.remove('pressed');
  el.classList.add('pressed');
  setTimeout(() => el.classList.remove('pressed'), Math.max(0, 110 - (at ? performance.now() - at : 0)));
}
document.addEventListener('pointerdown', e => {
  release(true);
  const hit = e.target.closest(PRESS); if (!hit || hit.disabled || e.button) return;
  const el = hit.closest('.task-row-link') ? hit.closest('.task-row') : hit;
  const p = press = { el, at: 0 }, on = () => { p.at = performance.now(); el.classList.add('pressed'); };
  if (e.pointerType === 'mouse') on(); else p.timer = setTimeout(on, 40);
});
document.addEventListener('pointerup', () => release());
document.addEventListener('pointercancel', () => release(true));

function start() { closeLayer?.(); clearTimeout(toastTimer); $('#toast').innerHTML = ''; tasks = sample(); filter = 'all'; Object.keys(open).forEach(k => { open[k] = false; }); selected = phone.matches ? null : 1; $('.shell').dataset.screen = selected === null ? 'list' : 'detail'; drawFilter(); drawInbox(); drawGroups(); drawDetail(); }
$('#reset').onclick = start;
phone.addEventListener('change', start); calm.addEventListener('change', () => setLevel(fx));
setLevel(fx); start();
}
