/**
 * WEGWERF-MUSTER. Ein Server im Arbeitsspeicher an der Stelle von `fetch`: Nichts verlässt das Gerät, nach dem
 * Neuladen ist alles wie am Anfang. Er kann nur, was die drei Versuche brauchen.
 */
import { berlinToday } from '@/lib/format';
import type { Card, Column } from '@/lib/boards';
import type { ChecklistItem } from '@/lib/checklist';
import type { Task } from '@/lib/tasks';

import { neueDaten, OWNER, vor, type Daten } from './daten';

export let daten: Daten = neueDaten();
export function zuruecksetzen(): void {
  daten = neueDaten();
}

/** So lange braucht eine Antwort ungefähr im eigenen Netz. */
const ANTWORT_MS = 120;
type Satz = { id: string; updated: string } & Record<string, unknown>;
const json = (body: unknown, status = 200): Response =>
  new Response(status === 204 ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', Date: new Date().toUTCString() },
  });
const fehlt = (): Response => json({ status: 404, message: 'Not found', data: {} }, 404);

export const token = [
  btoa('{"alg":"none"}'),
  btoa(JSON.stringify({ exp: 4_102_444_800, id: OWNER, type: 'auth' })),
  'muster',
].join('.');
export const nutzer = {
  id: OWNER,
  collectionId: 'users',
  collectionName: 'users',
  email: 'muster@example.org',
};

function aendere(task: Task, patch: Partial<Task>): void {
  const jetzt = vor(0);
  const vorher = { ...task };
  Object.assign(task, patch);
  if (patch.status === 'done' && vorher.status !== 'done') task.completed_at = jetzt;
  if (patch.status === 'open') task.completed_at = '';
  if (patch.deleted_at) task.deleted_at = jetzt;
  if (patch.today_mark) task.today_mark = berlinToday(new Date());
  if (patch.project) {
    task.area = daten.projects.find(({ id }) => id === patch.project)?.area ?? task.area;
  }
  if (task.availability !== vorher.availability && task.availability === 'available') {
    task.inbox_at = jetzt;
  }
  if (task.availability !== 'snoozed') task.snooze_date = '';
  else if (task.snooze_date === '' || !/^\d/.test(task.snooze_date)) {
    const tage = task.snooze_date === 'next_week' ? 7 : 1;
    task.snooze_date = berlinToday(new Date(Date.now() + tage * 86_400_000));
  }
  if (patch.due_date && !/^\d/.test(patch.due_date)) {
    const tage = patch.due_date === 'tomorrow' ? 1 : 0;
    task.due_date = berlinToday(new Date(Date.now() + tage * 86_400_000));
  }
  task.updated = jetzt;
}

const nimmtKarten = (column: Column | undefined): boolean =>
  column?.sets === '' || column?.sets === 'in_progress';

function setzeKarte(card: Card, before: string): void {
  const reihe = daten.cards
    .filter(({ board, id }) => board === card.board && id !== card.id)
    .sort((a, b) => a.position - b.position);
  const an = reihe.findIndex(({ id }) => id === before);
  reihe.splice(an < 0 ? reihe.length : an, 0, card);
  reihe.forEach((item, index) => (item.position = index + 1));
}

const kartenVon = (board: string): Card[] =>
  daten.cards.filter((item) => item.board === board).map((item) => ({ ...item }));

function verschiebeKarte(card: Card, input: { column: string; before?: string }): Response {
  const column = daten.columns.find(({ id }) => id === input.column);
  const task = daten.tasks.find(({ id }) => id === card.task);
  if (!column || !task) return fehlt();
  const vorher = { status: task.status, availability: task.availability };
  let undo: unknown = null;
  if (column.sets === 'done') aendere(task, { status: 'done' });
  else if (column.sets === 'waiting') aendere(task, { status: 'open', availability: 'waiting' });
  else {
    aendere(task, { status: 'open', availability: 'available' });
    card.column = column.id;
  }
  if (
    !nimmtKarten(column) &&
    (vorher.status !== task.status || vorher.availability !== task.availability)
  ) {
    undo = vorher;
  }
  if (column.sets !== 'done' && input.before !== undefined) setzeKarte(card, input.before);
  return json({ cards: kartenVon(card.board), task, undo });
}

function eigene(pfad: string, method: string, body: Record<string, unknown>): Response {
  const [art, id, befehl] = pfad.split('/');
  const task = daten.tasks.find((item) => item.id === id);
  if (art === 'project-progress') {
    return json({
      projects: daten.projects.map((project) => {
        const eigene = daten.tasks.filter((t) => t.project === project.id && !t.deleted_at);
        return {
          id: project.id,
          done: eigene.filter(({ status }) => status === 'done').length,
          total: eigene.length,
        };
      }),
    });
  }
  if (art === 'tasks' && task && befehl === 'undo-complete') {
    const applied = task.status === 'done' && task.completed_at === body.completed_at;
    if (applied) aendere(task, { status: 'open' });
    return json({ task, applied });
  }
  if (art === 'tasks' && task && befehl === 'undo-move') {
    aendere(task, { availability: 'available' });
    return json({ task, applied: true });
  }
  if (art === 'checklist-items' && method === 'DELETE') {
    const item = daten.checklist_items.find((entry) => entry.id === id);
    daten.checklist_items = daten.checklist_items.filter((entry) => entry !== item);
    return item ? json(item) : fehlt();
  }
  if (art === 'cards' && id) {
    const card = daten.cards.find((item) => item.id === id);
    if (!card) return fehlt();
    if (befehl === 'move')
      return verschiebeKarte(card, body as { column: string; before?: string });
    const ziel = daten.tasks.find((item) => item.id === card.task);
    if (!ziel) return fehlt();
    aendere(ziel, body.undo as Partial<Task>);
    return json({ task: ziel, applied: true });
  }
  if (art === 'cards') {
    const column = daten.columns.find((item) => item.id === body.column);
    const ziel = daten.tasks.find((item) => item.id === body.task);
    if (!column || !ziel) return fehlt();
    aendere(ziel, { project: daten.boards[0]?.project ?? '' });
    const card: Card = {
      id: String(body.id),
      owner: OWNER,
      board: column.board,
      task: ziel.id,
      column: nimmtKarten(column) ? column.id : (daten.columns.find(nimmtKarten)?.id ?? ''),
      position: 0,
      created: vor(0),
      updated: vor(0),
    };
    daten.cards.push(card);
    setzeKarte(card, typeof body.before === 'string' ? body.before : '');
    return json({ cards: kartenVon(card.board), task: ziel, undo: null });
  }
  if (art?.startsWith('search')) return json({ items: [] });
  return fehlt();
}

function liste(name: keyof Daten, filter: string): Satz[] {
  let saetze = daten[name] as unknown as Satz[];
  const wert = (feld: string): string | undefined =>
    new RegExp(`^${feld} = ["']([^"']*)["']`).exec(filter)?.[1];
  if (name === 'tasks' && filter.startsWith('status = "done"')) {
    saetze = saetze.filter((t) => t.status === 'done' && t.deleted_at === '');
  } else if (wert('task') !== undefined) {
    saetze = saetze.filter((item) => item.task === wert('task'));
  } else if (wert('project') !== undefined) {
    saetze = saetze.filter((item) => item.project === wert('project'));
  }
  if (name === 'checklist_items') {
    saetze = [...saetze].sort((a, b) => Number(a.position) - Number(b.position));
  }
  return saetze;
}

function sammlung(url: URL, method: string, body: Record<string, unknown>): Response {
  const [, , , name = '', , id] = url.pathname.split('/');
  if (name === 'users') return json({ token, record: nutzer });
  if (!(name in daten)) return fehlt();
  const art = name as keyof Daten;
  const saetze = daten[art] as unknown as Satz[];
  if (method === 'GET' && !id) {
    const items = liste(art, url.searchParams.get('filter') ?? '');
    return json({ page: 1, perPage: 1000, totalItems: items.length, totalPages: 1, items });
  }
  if (method === 'POST') {
    const jetzt = vor(0);
    const neu: Satz = { ...body, id: String(body.id), created: jetzt, updated: jetzt };
    if (art === 'tasks') {
      const leer = { ...daten.tasks[0], ...FELDER_LEER, inbox_at: jetzt };
      Object.assign(neu, { ...leer, ...neu });
      if (neu.project) aendere(neu as unknown as Task, { project: neu.project as string });
    }
    if (art === 'checklist_items') {
      const geschwister = daten.checklist_items.filter((item) => item.task === body.task);
      neu.done ??= false;
      neu.position ??= Math.max(0, ...geschwister.map((item: ChecklistItem) => item.position)) + 1;
    }
    saetze.push(neu);
    return json(neu);
  }
  const satz = saetze.find((item) => item.id === id);
  if (!satz) return fehlt();
  if (method === 'DELETE') {
    saetze.splice(saetze.indexOf(satz), 1);
    return json(null, 204);
  }
  if (method === 'PATCH') {
    if (art === 'tasks') aendere(satz as unknown as Task, body);
    else Object.assign(satz, body, { updated: vor(0) });
  }
  return json(satz);
}

const FELDER_LEER = {
  title: '',
  status: 'open',
  availability: 'available',
  area: '',
  project: '',
  note: '',
  due_date: '',
  completed_at: '',
  deleted_at: '',
  today_mark: '',
  snooze_date: '',
  next_task: '',
};

const echtesFetch = window.fetch.bind(window);
window.fetch = async (ziel, optionen) => {
  const text = ziel instanceof Request ? ziel.url : String(ziel);
  // Die Seite kann in einem beliebigen Ordner liegen.
  const url = new URL(
    text.slice(Math.max(0, text.search(/\/(api|symbols)\//))),
    'https://muster.invalid',
  );
  if (url.pathname.startsWith('/symbols/')) return fehlt();
  if (!url.pathname.startsWith('/api/')) return echtesFetch(ziel, optionen);
  await new Promise((fertig) => setTimeout(fertig, ANTWORT_MS));
  const method = optionen?.method ?? 'GET';
  const body =
    typeof optionen?.body === 'string'
      ? (JSON.parse(optionen.body) as Record<string, unknown>)
      : {};
  let antwort: Response;
  if (url.pathname === '/api/health') antwort = json({ code: 200 });
  else if (url.pathname === '/api/realtime') antwort = json(null, 204);
  else if (url.pathname.startsWith('/api/taskroom/')) {
    antwort = eigene(url.pathname.slice('/api/taskroom/'.length), method, body);
  } else antwort = sammlung(url, method, body);
  return antwort;
};

/** Live-Änderungen von anderen Geräten gibt es im Muster nicht, die App erwartet nur die Verbindung. */
class StummeQuelle extends EventTarget {
  onerror = null;
  constructor() {
    super();
    setTimeout(() => this.dispatchEvent(new MessageEvent('PB_CONNECT', { lastEventId: 'muster' })));
  }
  close(): void {
    // Nichts offen.
  }
}
window.EventSource = StummeQuelle as unknown as typeof EventSource;
