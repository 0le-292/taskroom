import { ClientResponseError } from 'pocketbase';
import { describe, expect, it } from 'vitest';

import {
  assignPatch,
  backToInboxPatch,
  captureTask,
  newTaskId,
  patchFor,
  snoozePatch,
  todayMarkPatch,
  undoApplies,
  undoMoveApplies,
  undoMovePatch,
  undoPatchFor,
  waitPatch,
  type TaskBackend,
} from './taskActions';
import type { Project, Task } from './tasks';

/**
 * Nachbildung der PocketBase-Schnittstelle fuer die Collection tasks, mit den Antworten, die der
 * echte Server gibt (server/access_test.go): doppelte ID → 400 mit `data.id`, unbekannte ID → 404,
 * kein Netz → Status 0. `loseNextResponse` stellt den Fall nach, dass der Server speichert, die
 * Antwort aber unterwegs verloren geht.
 */
class FakeBackend implements TaskBackend {
  readonly tasks = new Map<string, Task>();
  loseNextResponse = false;
  offline = false;

  private network(): ClientResponseError {
    return new ClientResponseError({ status: 0, response: {} });
  }

  private answer(task: Task): Task {
    if (this.loseNextResponse) {
      this.loseNextResponse = false;
      throw this.network();
    }
    return { ...task };
  }

  create(data: { id: string; owner: string; title: string }): Promise<Task> {
    if (this.offline) {
      return Promise.reject(this.network());
    }
    if (this.tasks.has(data.id)) {
      return Promise.reject(
        new ClientResponseError({
          status: 400,
          response: {
            code: 400,
            message: 'Failed to create record.',
            data: {
              id: {
                code: 'validation_pk_invalid',
                message: 'The record primary key is invalid or already exists.',
              },
            },
          },
        }),
      );
    }
    const task: Task = {
      ...data,
      title: data.title.trim(),
      status: 'open',
      availability: 'available',
      area: '',
      project: '',
      inbox_at: '2026-12-13 10:00:00.000Z',
      snooze_date: '',
      today_mark: '',
      note: '',
      due_date: '',
      repeat: '',
      repeat_day: 0,
      show_in_inbox: 0,
      next_task: '',
      completed_at: '',
      deleted_at: '',
      created: '2026-12-13 10:00:00.000Z',
      updated: '2026-12-13 10:00:00.000Z',
    };
    this.tasks.set(task.id, task);
    return Promise.resolve().then(() => this.answer(task));
  }

  getOne(id: string): Promise<Task> {
    const task = this.tasks.get(id);
    if (this.offline) {
      return Promise.reject(this.network());
    }
    if (task === undefined) {
      return Promise.reject(new ClientResponseError({ status: 404, response: { code: 404 } }));
    }
    return Promise.resolve({ ...task });
  }

  update(id: string, patch: Partial<Task>): Promise<Task> {
    const task = this.tasks.get(id);
    if (this.offline) {
      return Promise.reject(this.network());
    }
    if (task === undefined) {
      return Promise.reject(new ClientResponseError({ status: 404, response: { code: 404 } }));
    }
    const next = { ...task, ...patch };
    this.tasks.set(id, next);
    return Promise.resolve().then(() => this.answer(next));
  }
}

const owner = 'u1';

describe('captureTask: Erfassen mit ID aus der App (ADR 0002)', () => {
  it('legt eine Task an', async () => {
    const backend = new FakeBackend();
    const task = await captureTask(backend, { id: 'id1', owner, title: 'Wocheneinkauf erledigen' });

    expect(task.title).toBe('Wocheneinkauf erledigen');
    expect(backend.tasks.size).toBe(1);
  });

  it('erneutes Senden nach Netzfehler ergibt genau eine Task', async () => {
    const backend = new FakeBackend();
    backend.loseNextResponse = true;

    await expect(captureTask(backend, { id: 'id1', owner, title: 'Milch' })).rejects.toThrow();
    // Der Nutzer schickt den stehengebliebenen Entwurf erneut ab: dieselbe ID.
    const task = await captureTask(backend, { id: 'id1', owner, title: 'Milch' });

    expect(task.id).toBe('id1');
    expect(backend.tasks.size).toBe(1);
  });

  it('ein nach dem Netzfehler geänderter Titel kommt trotzdem an', async () => {
    const backend = new FakeBackend();
    backend.loseNextResponse = true;
    await expect(captureTask(backend, { id: 'id1', owner, title: 'Milch' })).rejects.toThrow();

    const task = await captureTask(backend, { id: 'id1', owner, title: 'Milch und Brot' });

    expect(task.title).toBe('Milch und Brot');
    expect(backend.tasks.get('id1')?.title).toBe('Milch und Brot');
    expect(backend.tasks.size).toBe(1);
  });

  it('ohne Netz scheitert das Erfassen, ohne etwas anzulegen', async () => {
    const backend = new FakeBackend();
    backend.offline = true;

    await expect(captureTask(backend, { id: 'id1', owner, title: 'Milch' })).rejects.toThrow();
    expect(backend.tasks.size).toBe(0);
  });

  it('eine belegte ID, die nicht lesbar ist, bleibt ein Fehler', async () => {
    const backend = new FakeBackend();
    await captureTask(backend, { id: 'id1', owner, title: 'Erste' });
    // Lesen scheitert (z. B. fremde Task): kein Erfolg vortäuschen.
    backend.getOne = () =>
      Promise.reject(new ClientResponseError({ status: 404, response: { code: 404 } }));

    await expect(captureTask(backend, { id: 'id1', owner, title: 'Zweite' })).rejects.toThrow();
  });
});

describe('newTaskId', () => {
  it('erzeugt IDs im Format von PocketBase (15 Zeichen a–z, 0–9), jedes Mal neu', () => {
    const ids = new Set(Array.from({ length: 50 }, () => newTaskId()));
    expect(ids.size).toBe(50);
    for (const id of ids) {
      expect(id).toMatch(/^[a-z0-9]{15}$/);
    }
  });
});

describe('Undo ist eine gezielte Gegenaktion an genau einer Task', () => {
  it('Complete → Reopen, Delete → Restore; nur das eine Feld', () => {
    expect(patchFor('complete')).toEqual({ status: 'done' });
    expect(undoPatchFor('complete')).toEqual({ status: 'open' });
    expect(undoPatchFor('delete')).toEqual({ deleted_at: '' });
  });

  it('A erledigen, B umbenennen, Undo an A → A offen, B behält den neuen Titel', async () => {
    const backend = new FakeBackend();
    await captureTask(backend, { id: 'A', owner, title: 'A' });
    await captureTask(backend, { id: 'B', owner, title: 'B' });

    await backend.update('A', patchFor('complete'));
    await backend.update('B', { title: 'B neu' });
    await backend.update('A', undoPatchFor('complete'));

    expect(backend.tasks.get('A')?.status).toBe('open');
    expect(backend.tasks.get('B')?.title).toBe('B neu');
  });
});

describe('undoApplies: Undo ändert nichts, wenn die Task inzwischen anders geändert wurde', () => {
  const base: Task = {
    id: 'A',
    owner,
    title: 'A',
    status: 'open',
    availability: 'available',
    area: '',
    project: '',
    inbox_at: '2026-12-13 10:00:00.000Z',
    snooze_date: '',
    today_mark: '',
    note: '',
    due_date: '',
    repeat: '',
    repeat_day: 0,
    show_in_inbox: 0,
    next_task: '',
    completed_at: '',
    deleted_at: '',
    created: '2026-12-13 10:00:00.000Z',
    updated: '2026-12-13 10:00:00.000Z',
  };
  const done = { ...base, status: 'done' as const, completed_at: '2026-12-13 11:00:00.000Z' };
  const trashed = { ...base, deleted_at: '2026-12-13 11:00:00.000Z' };

  it('nach Complete nur, solange die Task erledigt und nicht im Trash ist', () => {
    expect(undoApplies(done, 'complete')).toBe(true);
    // Schon wieder geöffnet (Spec-Beispiel).
    expect(undoApplies(base, 'complete')).toBe(false);
    // Inzwischen in den Trash gelegt: Undo holt sie nicht offen in den Trash zurück.
    expect(undoApplies({ ...done, deleted_at: '2026-12-13 12:00:00.000Z' }, 'complete')).toBe(
      false,
    );
  });

  it('nach Delete nur, solange die Task im Trash liegt', () => {
    expect(undoApplies(trashed, 'delete')).toBe(true);
    expect(undoApplies(base, 'delete')).toBe(false);
  });

  it('eine unbekannte Task (z. B. inzwischen entfernt) bekommt kein Undo', () => {
    expect(undoApplies(undefined, 'complete')).toBe(false);
  });
});

// Vorgabe M2 (Issue #7): Änderungen unter Move und am Today mark. Was der Server daraus macht
// (Rückkehrtag, inbox_at, Tag des Sterns, Area aus dem Project), legen die Servertests fest
// (server/m2_availability_test.go, server/m2_projects_test.go).

function m2Task(fields: Partial<Task> = {}): Task {
  return {
    id: 'A',
    owner,
    title: 'Angebot prüfen',
    status: 'open',
    availability: 'available',
    area: 'work',
    project: '',
    inbox_at: '2026-12-10 08:00:00.000Z',
    snooze_date: '',
    today_mark: '',
    note: '',
    due_date: '',
    repeat: '',
    repeat_day: 0,
    show_in_inbox: 0,
    next_task: '',
    completed_at: '',
    deleted_at: '',
    created: '2026-12-10 08:00:00.000Z',
    updated: '2026-12-10 08:00:00.000Z',
    ...fields,
  };
}

describe('Move: Waiting, Snooze und Back to inbox ändern nur die Availability', () => {
  it('Waiting', () => {
    expect(waitPatch()).toEqual({ availability: 'waiting' });
  });

  it('Snooze sendet die Wahl; den Tag rechnet der Server', () => {
    expect(snoozePatch('tomorrow')).toEqual({ availability: 'snoozed', snooze_date: 'tomorrow' });
    expect(snoozePatch('next_week')).toEqual({ availability: 'snoozed', snooze_date: 'next_week' });
    expect(snoozePatch('2026-12-20')).toEqual({
      availability: 'snoozed',
      snooze_date: '2026-12-20',
    });
  });

  it('Back to inbox: nur available, damit der Server die Task oben einsortiert', () => {
    expect(backToInboxPatch()).toEqual({ availability: 'available' });
  });
});

describe('Undo von Waiting und Snooze (Spec M2, User Story 16)', () => {
  it('bringt die Task an ihre alte Stelle zurück, mit dem Stern von vorher', () => {
    const before = m2Task({ today_mark: '2026-12-13' });
    expect(undoMovePatch(before)).toEqual({
      availability: 'available',
      inbox_at: '2026-12-10 08:00:00.000Z',
      today_mark: '2026-12-13',
    });
  });

  it('ohne Stern vorher bleibt sie ohne Stern', () => {
    expect(undoMovePatch(m2Task())).toEqual({
      availability: 'available',
      inbox_at: '2026-12-10 08:00:00.000Z',
      today_mark: '',
    });
  });

  it('greift nur, solange die Task noch wartet bzw. zurückgestellt ist', () => {
    const waiting = m2Task({ availability: 'waiting' });
    const snoozed = m2Task({ availability: 'snoozed', snooze_date: '2026-12-14' });

    expect(undoMoveApplies(waiting, 'waiting')).toBe(true);
    expect(undoMoveApplies(snoozed, 'snoozed')).toBe(true);

    // Inzwischen von Hand zurückgeholt, anders verschoben, erledigt, gelöscht oder weg.
    expect(undoMoveApplies(m2Task(), 'waiting')).toBe(false);
    expect(undoMoveApplies(snoozed, 'waiting')).toBe(false);
    expect(undoMoveApplies(waiting, 'snoozed')).toBe(false);
    expect(
      undoMoveApplies(
        { ...waiting, status: 'done', completed_at: '2026-12-13 11:00:00.000Z' },
        'waiting',
      ),
    ).toBe(false);
    expect(undoMoveApplies({ ...snoozed, deleted_at: '2026-12-13 11:00:00.000Z' }, 'snoozed')).toBe(
      false,
    );
    expect(undoMoveApplies(undefined, 'waiting')).toBe(false);
  });
});

describe('Today mark', () => {
  it('Setzen sendet irgendeinen Wert, den Tag bestimmt der Server; Entfernen leert', () => {
    const on = todayMarkPatch(true);
    expect(Object.keys(on)).toEqual(['today_mark']);
    expect(on.today_mark).not.toBe('');
    expect(todayMarkPatch(false)).toEqual({ today_mark: '' });
  });
});

describe('Move: Area und Project zuordnen (Spec M2, User Stories 3 und 4)', () => {
  const project: Project = {
    id: 'p1',
    owner,
    name: 'Kunde Meier',
    area: 'work',
    color: 'blue',
    symbol: '',
    hide_progress: false,
    created: '2026-12-10 08:00:00.000Z',
    updated: '2026-12-10 08:00:00.000Z',
  };

  it('ein Project: nur das Project, die Area setzt der Server', () => {
    expect(assignPatch({ project })).toEqual({ project: 'p1' });
  });

  it('nur eine Area: das Project wird entfernt', () => {
    expect(assignPatch({ area: 'personal' })).toEqual({ area: 'personal', project: '' });
  });

  it('keine Zuordnung: Area und Project leer', () => {
    expect(assignPatch('none')).toEqual({ area: '', project: '' });
  });
});
