/** WEGWERF-MUSTER. Erfundene Daten; nichts davon stammt aus dem echten Taskroom. */
import type { BlockedBy } from '@/lib/blockers';
import type { Board, Card, Column } from '@/lib/boards';
import type { ChecklistItem, ProgressUpdate } from '@/lib/checklist';
import { berlinToday, toTimestamp } from '@/lib/format';
import { AREAS, PROJECT_COLORS, type Area, type Project, type Task } from '@/lib/tasks';
import type { Tep } from '@/lib/teps';

export interface Daten {
  tasks: Task[];
  projects: Project[];
  boards: Board[];
  columns: Column[];
  cards: Card[];
  checklist_items: ChecklistItem[];
  progress_updates: ProgressUpdate[];
  blockers: BlockedBy[];
  teps: Tep[];
}

export const OWNER = 'musternutzer001';
const TAG = 86_400_000;
const kennung = (art: string, nummer: number): string =>
  (art + String(nummer).padStart(3, '0')).padEnd(15, 'x');
export const vor = (ms: number): string => toTimestamp(new Date(Date.now() - ms));
const tag = (tage: number): string => berlinToday(new Date(Date.now() + tage * TAG));

export const GROSSE_TASK = kennung('task', 1);
export const BOARD = kennung('brd', 1);
export const BOARD_PROJECT = kennung('proj', 1);

const projekte: [string, Area, string][] = [
  ['Vereinsheim umbauen', 'side_projects', 'lucide:hammer'],
  ['Druckerflotte tauschen', 'work', 'lucide:package'],
  ['Serverraum aufräumen', 'work', 'lucide:server'],
  ['Schulung Passwörter', 'work', 'lucide:shield'],
  ['Inventur', 'work', 'lucide:database'],
  ['WLAN Lagerhalle', 'work', 'lucide:router'],
  ['Urlaub Norwegen', 'personal', 'lucide:plane'],
  ['Wohnung streichen', 'personal', 'lucide:house'],
  ['Geburtstag Mia', 'personal', 'lucide:gift'],
  ['Fahrrad', 'personal', 'lucide:wrench'],
  ['Steuer 2026', 'personal', 'lucide:wallet'],
  ['Fotobuch', 'side_projects', 'lucide:camera'],
  ['Kräuterbeet', 'side_projects', 'lucide:leaf'],
  ['Retro-Konsole', 'side_projects', 'lucide:gamepad-2'],
];

const inbox: [string, number, number?][] = [
  ['Angebot für Fenster vergleichen', 1, 0],
  ['Toner für Etage 2 bestellen', 2, -2],
  ['Altes Patchfeld beschriften', 3],
  ['Fähre Hirtshals buchen', 7, 3],
  ['Farbe für den Flur aussuchen', 8],
  ['Kuchenform zurückgeben', 9],
  ['Bremsbeläge bestellen', 10, 5],
  ['Belege sortieren', 11],
  ['Fotos vom Sommer auswählen', 12],
  ['Termin beim Zahnarzt machen', 0],
  ['Ladekabel fürs Auto suchen', 0],
  ['Basilikum umtopfen', 13],
  ['Controller reinigen', 14],
  ['Access Points zählen', 6],
];

const karten: [string, number, number?][] = [
  ['Estrich ausmessen', 0],
  ['Elektriker anrufen', 0, 1],
  ['Fliesen für das Bad aussuchen', 0],
  ['Alte Theke abbauen und prüfen, ob das Holz noch zu gebrauchen ist', 0],
  ['Müllcontainer bestellen', 0],
  ['Lampen für den Saal', 0],
  ['Farbkarte mitbringen', 0],
  ['Türgriffe zählen', 0],
  ['Vorstand über Kosten informieren', 0, 4],
  ['Sicherungskasten fotografieren', 0],
  ['Helferliste für Samstag', 0],
  ['Regal für die Trikots', 0],
  ['Küche ausräumen', 1, 0],
  ['Wand zur Abstellkammer öffnen', 1],
  ['Wasserleitung prüfen', 1],
  ['Antwort vom Statiker', 2],
  ['Grundriss zeichnen', 3],
  ['Schlüssel nachmachen', 3],
];

const punkte = [
  'Möbel zur Seite räumen',
  'Boden abdecken',
  'Steckdosen abkleben',
  'Löcher spachteln',
  'Spachtel schleifen',
  'Wände abwischen',
  'Kanten vorstreichen',
  'Erste Schicht rollen',
  'Über Nacht trocknen lassen',
  'Zweite Schicht rollen',
  'Klebeband abziehen, solange die Farbe noch feucht ist',
  'Pinsel auswaschen',
  'Möbel zurückstellen',
];

export function neueDaten(): Daten {
  let nummer = 0;
  const anlegen = (title: string, project: string, area: Area | '', due?: number): Task => {
    nummer += 1;
    const wann = vor(nummer * 3_600_000);
    return {
      id: kennung('task', nummer),
      owner: OWNER,
      title,
      status: 'open',
      availability: 'available',
      area,
      project,
      inbox_at: wann,
      snooze_date: '',
      today_mark: '',
      note: '',
      completed_at: '',
      deleted_at: '',
      due_date: due === undefined ? '' : tag(due),
      repeat: '',
      repeat_day: 0,
      show_in_inbox: 0,
      next_task: '',
      created: wann,
      updated: wann,
    };
  };

  const projects: Project[] = projekte.map(([name, area, symbol], index) => ({
    id: kennung('proj', index + 1),
    owner: OWNER,
    name,
    area,
    color: PROJECT_COLORS[(index + 1) % PROJECT_COLORS.length] ?? 'blue',
    symbol,
    hide_progress: false,
    created: vor((100 - index) * TAG),
    updated: vor(TAG),
  }));
  const fuer = (index: number): [string, Area | ''] => {
    const project = projects[index - 1];
    return project ? [project.id, project.area] : ['', ''];
  };

  const gross = anlegen('Flur streichen', ...fuer(8), 2);
  gross.note =
    'Erfundene Beispieldaten. In dieser Task lässt sich die Checklist umsortieren und über „Move“ ein langes Sheet öffnen.';
  const tasks = [
    gross,
    ...inbox.map(([title, project, due]) => anlegen(title, ...fuer(project), due)),
  ];
  const wartend = anlegen('Rückruf vom Hausmeister', ...fuer(3));
  wartend.availability = 'waiting';
  tasks.push(wartend);

  const board: Board = {
    id: BOARD,
    owner: OWNER,
    project: BOARD_PROJECT,
    name: 'Umbau',
    created: vor(20 * TAG),
    updated: vor(20 * TAG),
  };
  const columns: Column[] = (
    [
      ['Ideen', ''],
      ['Doing', 'in_progress'],
      ['Waiting', 'waiting'],
      ['Done', 'done'],
    ] as const
  ).map(([name, sets], index) => ({
    id: kennung('col', index + 1),
    owner: OWNER,
    board: board.id,
    name,
    sets,
    position: index + 1,
    created: board.created,
    updated: board.created,
  }));
  const cards: Card[] = karten.map(([title, spalte, due], index) => {
    const task = anlegen(title, BOARD_PROJECT, 'side_projects', due);
    if (spalte === 2) task.availability = 'waiting';
    if (spalte === 3) {
      task.status = 'done';
      task.completed_at = vor((index + 1) * 3_600_000);
    }
    tasks.push(task);
    return {
      id: kennung('card', index + 1),
      owner: OWNER,
      board: board.id,
      task: task.id,
      column: columns[spalte < 2 ? spalte : 0]?.id ?? '',
      position: index + 1,
      created: task.created,
      updated: task.created,
    };
  });

  const checklist_items = punkte.map((title, index) => ({
    id: kennung('item', index + 1),
    owner: OWNER,
    task: gross.id,
    title,
    done: index < 2,
    position: index + 1,
    created: gross.created,
    updated: gross.created,
  }));

  return {
    tasks,
    projects: projects.filter(({ area }) => AREAS.includes(area)),
    boards: [board],
    columns,
    cards,
    checklist_items,
    progress_updates: [],
    blockers: [],
    teps: [],
  };
}
