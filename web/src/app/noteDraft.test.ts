import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { pb } from '@/lib/pb';
import { worksetQueryKey, type Task } from '@/lib/tasks';
import { REQUEST_TIME_LIMIT_SECONDS } from '@/lib/timeLimit';

import {
  changeNote,
  keepOwnNote,
  noteDraftKey,
  saveNote,
  saveNoteFirst,
  showNote,
  takeOtherNote,
} from './noteDraft';
import { queryClient } from './queryClient';
import { completeOpenTask, renameTask } from './taskCommands';
import { showToast } from './toast';

/**
 * Eine Note geht nie ohne Hinweis verloren (Spec M3, User Story 3 mit Nachtrag vom 23.12.2026;
 * Issue #44). Nachgebildet ist nur das Netz: ein Server mit einer Task und derselben Prüfung von
 * `note_bases` wie in server/task_content.go (Test dort: note_test.go).
 */

vi.mock('./toast', () => ({ showToast: vi.fn(), changeToast: vi.fn() }));

type Outcome = 'answer' | 'requestLost' | 'answerLost' | 'silence';

interface Sent {
  note?: string;
  title?: string;
  status?: string;
  keepalive: boolean;
}

let server: Task;
let sent: Sent[];
/** Was mit den nächsten Änderungen geschieht; danach antwortet der Server wieder. */
let outcomes: Outcome[];
/** Hält Antworten zurück, bis der Test sie freigibt. */
let hold: Promise<void> | undefined;

const fetchFromServer = async (_url: unknown, init: RequestInit = {}): Promise<Response> => {
  if (init.method !== 'PATCH') return Response.json(server);

  const { note_bases, ...patch } = JSON.parse(init.body as string) as Partial<Task> & {
    note_bases?: string[];
  };
  sent.push({ ...patch, keepalive: init.keepalive === true });
  const outcome = outcomes.shift() ?? 'answer';
  if (outcome === 'requestLost') throw new TypeError('Failed to fetch');
  if (outcome === 'silence') {
    return new Promise((_, reject) => {
      init.signal?.addEventListener('abort', () =>
        reject(new DOMException('Aborted', 'AbortError')),
      );
    });
  }
  const outdated =
    note_bases !== undefined && !note_bases.includes(server.note) && server.note !== patch.note;
  if (!outdated) server = { ...server, ...patch };
  const answer = outdated
    ? Response.json({ status: 409, message: 'The note was changed elsewhere.' }, { status: 409 })
    : Response.json(server);
  await hold;
  if (outcome === 'answerLost') throw new TypeError('Failed to fetch');
  return answer;
};

const draft = () =>
  queryClient.getQueryData<{ text: string; phase: string; failed: boolean } | null>(
    noteDraftKey('A'),
  );
const shownTask = () => queryClient.getQueryData<Task[]>(worksetQueryKey)?.[0];
const sentNotes = () => sent.map(({ note }) => note);
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

function type(text: string): void {
  changeNote('A', text, draft()?.text ?? shownTask()?.note ?? '');
}

let hideNote: () => void;

beforeEach(() => {
  const payload = btoa(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 86_400 }));
  pb.authStore.save(`x.${payload}.x`, null);
  server = { id: 'A', title: 'Umzug planen', status: 'open', deleted_at: '', note: 'Alt' } as Task;
  sent = [];
  outcomes = [];
  hold = undefined;
  vi.stubGlobal('fetch', vi.fn(fetchFromServer));
  vi.mocked(showToast).mockClear();
  queryClient.clear();
  queryClient.setQueryData<Task[]>(worksetQueryKey, [server]);
  hideNote = showNote('A');
});

afterEach(() => {
  hideNote();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('Complete bei einer noch nicht gespeicherten Note', () => {
  // Eine wiederkehrende Task gibt die Note beim Abhaken an die nächste weiter (Spec M9, Story 21).
  const complete = () => {
    saveNoteFirst('A');
    return completeOpenTask('A', () => undefined);
  };
  const order = () => sent.map(({ note, status }) => status ?? note);

  it('sendet erst den ganzen Text, auch hinter einem laufenden Speichern', async () => {
    let release: () => void = () => undefined;
    hold = new Promise((resolve) => (release = resolve));
    type('IBAN alt');
    const first = saveNote('A');
    await settle();
    type('IBAN alt und neu');
    const completed = complete();
    release();
    await Promise.all([first, completed]);
    expect(order()).toEqual(['IBAN alt', 'IBAN alt und neu', 'done']);
    expect(server).toMatchObject({ note: 'IBAN alt und neu', status: 'done' });
    expect(draft()).toBeNull();
  });

  it('wartet nicht auf die Tipppause und versucht einen gescheiterten Text noch einmal', async () => {
    type('Gerade getippt');
    await complete();
    expect(order()).toEqual(['Gerade getippt', 'done']);

    sent = [];
    outcomes = ['requestLost'];
    type('Ohne Netz');
    await saveNote('A');
    await complete();
    expect(order()).toEqual(['Ohne Netz', 'Ohne Netz', 'done']);
  });

  it('sendet ohne ungespeicherten Text nur Complete', async () => {
    await complete();
    expect(order()).toEqual(['done']);
  });
});

describe('Die Note wurde inzwischen woanders geändert', () => {
  beforeEach(async () => {
    server = { ...server, note: 'Alt. Vom iPhone ergänzt.' };
    type('Alt. Am PC weiter.');
    await saveNote('A');
  });

  it('überschreibt nichts, behält den eigenen Text und zeigt die andere Fassung', () => {
    expect(server.note).toBe('Alt. Vom iPhone ergänzt.');
    expect(draft()).toMatchObject({ text: 'Alt. Am PC weiter.', phase: 'conflict' });
    expect(shownTask()?.note).toBe('Alt. Vom iPhone ergänzt.');
  });

  it('speichert auch beim Weitertippen und Verlassen nichts, bis eine Fassung gewählt ist', async () => {
    type('Alt. Am PC weiter und weiter.');
    await saveNote('A', { retry: true });
    await saveNote('A', { retry: true, leaving: true });
    expect(server.note).toBe('Alt. Vom iPhone ergänzt.');
    expect(sent).toHaveLength(1);
    expect(draft()).toMatchObject({ text: 'Alt. Am PC weiter und weiter.', phase: 'conflict' });
  });

  it('speichert den eigenen Text, wenn er gewählt wird', async () => {
    await keepOwnNote('A', 'Alt. Vom iPhone ergänzt.');
    expect(server.note).toBe('Alt. Am PC weiter.');
    expect(draft()).toBeNull();
  });

  it('fragt erneut, wenn sich die andere Fassung vor der Wahl noch einmal geändert hat', async () => {
    server = { ...server, note: 'Noch neuer vom iPhone' };
    await keepOwnNote('A', 'Alt. Vom iPhone ergänzt.');
    expect(server.note).toBe('Noch neuer vom iPhone');
    expect(draft()?.phase).toBe('conflict');
    expect(shownTask()?.note).toBe('Noch neuer vom iPhone');
  });

  it('verwirft den eigenen Text nur, wenn die andere Fassung gewählt wird', () => {
    takeOtherNote('A');
    expect(draft()).toBeNull();
    expect(shownTask()?.note).toBe('Alt. Vom iPhone ergänzt.');
    expect(sent).toHaveLength(1);
  });
});

it('meldet einen Konflikt auch, wenn die Task schon verlassen ist', async () => {
  server = { ...server, note: 'Vom iPhone' };
  type('Am PC');
  hideNote();
  await saveNote('A');
  expect(showToast).toHaveBeenCalledWith({ kind: 'notSaved' });
  expect(draft()?.phase).toBe('conflict');
});

it('ein alter, nicht gespeicherter Text überschreibt später keinen neueren', async () => {
  outcomes = ['requestLost'];
  type('Alt, unterwegs getippt');
  await saveNote('A');
  expect(draft()).toMatchObject({ phase: 'failed', failed: true });

  server = { ...server, note: 'Neuer Text vom PC' };
  await saveNote('A', { retry: true });
  expect(server.note).toBe('Neuer Text vom PC');
  expect(draft()).toMatchObject({ text: 'Alt, unterwegs getippt', phase: 'conflict' });
});

describe('Der eigene Text ist kein Konflikt', () => {
  it('wenn die Antwort verloren ging und danach weitergetippt wurde', async () => {
    outcomes = ['answerLost'];
    type('Eins');
    await saveNote('A');
    expect(server.note).toBe('Eins');
    expect(draft()?.failed).toBe(true);

    type('Eins zwei');
    await saveNote('A');
    expect(server.note).toBe('Eins zwei');
    expect(draft()).toBeNull();
  });

  it('wenn während des Speicherns weitergetippt wurde', async () => {
    let release = (): void => undefined;
    hold = new Promise((resolve) => (release = resolve));
    type('Eins');
    const first = saveNote('A');
    await settle();
    type('Eins zwei');
    await saveNote('A');
    expect(sentNotes()).toEqual(['Eins']);

    release();
    await first;
    expect(sentNotes()).toEqual(['Eins', 'Eins zwei']);
    expect(server.note).toBe('Eins zwei');
    expect(draft()).toBeNull();
  });
});

describe('Speichern beim Tippen', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  it('nach einer kurzen Pause', async () => {
    type('Neu');
    await vi.advanceTimersByTimeAsync(300);
    expect(sent).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(200);
    expect(server.note).toBe('Neu');
  });

  it('bei langem Tippen ohne Pause zwischendurch', async () => {
    let text = '';
    for (let i = 0; i < 25; i++) {
      type((text += 'x'));
      await vi.advanceTimersByTimeAsync(200);
    }
    expect(sent.length).toBeGreaterThanOrEqual(1);
    expect(server.note.length).toBeGreaterThanOrEqual(10);
    await vi.advanceTimersByTimeAsync(500);
    expect(server.note).toBe(text);
  });
});

describe('Die Seite wird verlassen', () => {
  it('schickt den Text sofort und so, dass er das Schließen überlebt', async () => {
    type('Schnell noch das');
    void saveNote('A', { leaving: true });
    await Promise.resolve().then(settle);
    expect(sent).toEqual([{ note: 'Schnell noch das', keepalive: true }]);
  });

  it('wartet dabei nicht auf eine noch laufende Speicherung', async () => {
    let release = (): void => undefined;
    hold = new Promise((resolve) => (release = resolve));
    type('Eins');
    const first = saveNote('A');
    await settle();
    type('Eins zwei');
    const last = saveNote('A', { leaving: true });
    await settle();
    expect(server.note).toBe('Eins zwei');

    release();
    await Promise.all([first, last]);
    expect(draft()).toBeNull();
    expect(shownTask()?.note).toBe('Eins zwei');
  });

  it('auch eine sehr lange Note, die der Browser nicht über das Schließen hinaus sendet', async () => {
    const long = '🌍'.repeat(18_000);
    type(long);
    await saveNote('A', { leaving: true });
    expect(server.note).toBe(long);
    expect(sent[0]?.keepalive).toBe(false);
  });
});

// Nach dem Schließen kann die App auf eine Abweisung nicht mehr reagieren: Der eine letzte Versuch
// muss sitzen, egal welcher eigene Text vorher angekommen ist.
describe('Die Seite wird nach einem unbestätigten Versuch geschlossen', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(async () => {
    await vi.advanceTimersByTimeAsync(REQUEST_TIME_LIMIT_SECONDS * 1000);
  });

  async function closePage(text: string): Promise<void> {
    outcomes = ['answer', 'requestLost', 'requestLost'];
    type(text);
    void saveNote('A', { leaving: true });
    await vi.advanceTimersByTimeAsync(0);
  }

  it('speichert, wenn der frühere Versuch noch hängt und nicht angekommen ist', async () => {
    outcomes = ['silence'];
    type('Eins');
    void saveNote('A');
    await vi.advanceTimersByTimeAsync(0);
    await closePage('Eins zwei');
    expect(server.note).toBe('Eins zwei');
  });

  it('speichert, wenn der frühere Versuch ankam und nur die Antwort verloren ging', async () => {
    outcomes = ['answerLost'];
    type('Eins');
    await saveNote('A');
    expect(draft()?.failed).toBe(true);
    await closePage('Eins zwei');
    expect(server.note).toBe('Eins zwei');
  });

  it('überschreibt auch dann nichts von einem anderen Gerät', async () => {
    outcomes = ['silence'];
    type('Eins');
    void saveNote('A');
    await vi.advanceTimersByTimeAsync(0);
    server = { ...server, note: 'Vom iPhone' };
    await closePage('Eins zwei');
    expect(server.note).toBe('Vom iPhone');
  });
});

describe('Der Server antwortet nicht', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  it('gilt nach dem Zeitlimit als nicht gespeichert, danach geht Speichern wieder', async () => {
    outcomes = ['silence'];
    type('Neu');
    const attempt = saveNote('A');
    await vi.advanceTimersByTimeAsync((REQUEST_TIME_LIMIT_SECONDS - 1) * 1000);
    expect(draft()?.failed).toBe(false);
    await vi.advanceTimersByTimeAsync(1000);
    await attempt;
    expect(draft()).toMatchObject({ text: 'Neu', phase: 'failed', failed: true });

    await saveNote('A', { retry: true });
    expect(server.note).toBe('Neu');
    expect(draft()).toBeNull();
  });

  it('hält andere Änderungen derselben Task nicht auf Dauer auf', async () => {
    outcomes = ['silence'];
    type('Neu');
    void saveNote('A');
    const renamed = renameTask('A', 'Umzug nach Hamburg');
    await vi.advanceTimersByTimeAsync(REQUEST_TIME_LIMIT_SECONDS * 1000);
    expect(await renamed).toBe(true);
    expect(server.title).toBe('Umzug nach Hamburg');
  });
});
