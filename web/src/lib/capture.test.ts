import { describe, expect, it } from 'vitest';

import {
  captureEdit,
  captureFailed,
  captureStart,
  captureSubmit,
  captureSucceeded,
} from './capture';

describe('Erfassen: genau ein Feld, Enter speichert (Spec M1, User Stories 7–9)', () => {
  it('ein leerer Titel lässt sich nicht speichern', () => {
    const state = captureEdit(captureStart('id1'), '   ');
    expect(captureSubmit(state).submitted).toBeNull();
  });

  it('Speichern sendet den getrimmten Titel mit der vergebenen ID', () => {
    const { state, submitted } = captureSubmit(captureEdit(captureStart('id1'), '  Milch  '));
    expect(submitted).toEqual({ id: 'id1', title: 'Milch', revision: 1 });
    expect(state.phase).toBe('saving');
  });

  it('ein zweites Absenden während des Speicherns sendet nichts', () => {
    const { state } = captureSubmit(captureEdit(captureStart('id1'), 'Milch'));
    expect(captureSubmit(state).submitted).toBeNull();
  });

  it('Erfolg ohne Weitertippen: Feld leer, Erfassen schließt, nächste Task bekommt eine neue ID', () => {
    const sent = captureSubmit(captureEdit(captureStart('id1'), 'Milch'));
    const done = captureSucceeded(sent.state, sent.submitted!, 'id2');

    expect(done.close).toBe(true);
    expect(done.state.draft.text).toBe('');
    expect(done.state.pendingId).toBe('id2');
  });
});

describe('Entwurfsschutz', () => {
  it('Weitertippen während des Speicherns geht nicht verloren', () => {
    const sent = captureSubmit(captureEdit(captureStart('id1'), 'Milch'));
    // Während der Anfrage tippt der Nutzer weiter.
    const typing = captureEdit(sent.state, 'Milch und Brot');
    const done = captureSucceeded(typing, sent.submitted!, 'id2');

    expect(done.close).toBe(false);
    expect(done.state.draft.text).toBe('Milch und Brot');
    // Die gespeicherte Fassung hat ihre ID verbraucht; der neue Text wird eine eigene Task.
    expect(done.state.pendingId).toBe('id2');
    expect(captureSubmit(done.state).submitted).toMatchObject({
      id: 'id2',
      title: 'Milch und Brot',
    });
  });

  it('nach einem Netzfehler bleibt der Titel stehen, erneutes Senden nutzt dieselbe ID', () => {
    const sent = captureSubmit(captureEdit(captureStart('id1'), 'Milch'));
    const failed = captureFailed(sent.state);

    expect(failed.phase).toBe('failed');
    expect(failed.draft.text).toBe('Milch');
    expect(captureSubmit(failed).submitted).toMatchObject({ id: 'id1', title: 'Milch' });
  });

  it('auch ein nach dem Fehler geänderter Titel wird mit derselben ID gesendet', () => {
    const sent = captureSubmit(captureEdit(captureStart('id1'), 'Milch'));
    const edited = captureEdit(captureFailed(sent.state), 'Hafermilch');

    expect(captureSubmit(edited).submitted).toMatchObject({ id: 'id1', title: 'Hafermilch' });
  });
});
