import { describe, expect, it } from 'vitest';

import {
  draftClearIfCurrent,
  draftEdit,
  draftIsCurrent,
  draftSnapshot,
  LEERER_ENTWURF,
} from './draft';

describe('T-LW-34: `draftEdit` zaehlt nur tatsaechliche Aenderungen', () => {
  it('erhoeht die Revision bei jeder echten Aenderung', () => {
    const eins = draftEdit(LEERER_ENTWURF, 'A');
    const zwei = draftEdit(eins, 'AB');

    expect(eins.revision).toBe(1);
    expect(eins.text).toBe('A');
    expect(zwei.revision).toBe(2);
    expect(zwei.text).toBe('AB');
  });

  it('erhoeht sie **nicht** bei gleichem Text', () => {
    // Eine Scheinrevision braechte einen laufenden Erfolg um sein Leeren.
    const eins = draftEdit(LEERER_ENTWURF, 'A');
    const nochmal = draftEdit(eins, 'A');

    expect(nochmal.revision).toBe(1);
    expect(nochmal).toBe(eins);
  });

  it('haelt den Text **roh** — getrimmt wird erst beim Absenden', () => {
    const entwurf = draftEdit(LEERER_ENTWURF, '  Kartons besorgen  ');
    expect(entwurf.text).toBe('  Kartons besorgen  ');
  });
});

describe('T-LW-35: `draftSnapshot` liefert den getrimmten Text', () => {
  it('trimmt und behaelt die aktuelle Revision', () => {
    const entwurf = draftEdit(LEERER_ENTWURF, '  Kartons besorgen  ');
    const gesendet = draftSnapshot(entwurf);

    expect(gesendet.text).toBe('Kartons besorgen');
    expect(gesendet.revision).toBe(entwurf.revision);
    // Der sichtbare Entwurf bleibt unberuehrt.
    expect(entwurf.text).toBe('  Kartons besorgen  ');
  });
});

describe('T-LW-36: `draftIsCurrent` entscheidet ueber die Revision', () => {
  it('ist wahr genau bei Revisionsgleichheit', () => {
    const entwurf = draftEdit(LEERER_ENTWURF, 'A');
    expect(draftIsCurrent(entwurf, draftSnapshot(entwurf))).toBe(true);
  });

  it('ist bei **gleichem Text** und anderer Revision falsch', () => {
    const erste = draftEdit(LEERER_ENTWURF, 'A');
    const gesendet = draftSnapshot(erste);
    // Derselbe Text, aber eine spaetere Entwurfssitzung.
    const spaeter = draftEdit(draftEdit(erste, 'B'), 'A');

    expect(spaeter.text).toBe(gesendet.text);
    expect(draftIsCurrent(spaeter, gesendet)).toBe(false);
  });
});

describe('T-LW-37: `draftClearIfCurrent` leert nur den bestaetigten Entwurf', () => {
  it('leert bei gleicher Revision', () => {
    const entwurf = draftEdit(LEERER_ENTWURF, 'A');
    const geleert = draftClearIfCurrent(entwurf, draftSnapshot(entwurf));

    expect(geleert.text).toBe('');
    expect(geleert.revision).toBe(entwurf.revision + 1);
  });

  it('laesst einen **neueren** Entwurf unveraendert — der Befund F3', () => {
    const erste = draftEdit(LEERER_ENTWURF, 'P11 Erste');
    const gesendet = draftSnapshot(erste);
    // Waehrend Absenden #1 laeuft, tippt der Nutzer weiter.
    const zweite = draftEdit(erste, 'P11 Zweite');

    const danach = draftClearIfCurrent(zweite, gesendet);
    expect(danach).toBe(zweite);
    expect(danach.text).toBe('P11 Zweite');
  });
});

describe('T-LW-38: `A → B → A` ist eine neue Absicht', () => {
  it('die dritte Eingabe traegt eine andere Revision als die erste', () => {
    const a1 = draftEdit(LEERER_ENTWURF, 'A');
    const gesendet = draftSnapshot(a1);
    const b = draftEdit(a1, 'B');
    const a2 = draftEdit(b, 'A');

    expect(a2.revision).toBe(3);
    expect(a2.revision).not.toBe(gesendet.revision);
    expect(draftIsCurrent(a2, gesendet)).toBe(false);
    // Und der aeltere Erfolg leert diesen Entwurf nicht.
    expect(draftClearIfCurrent(a2, gesendet)).toBe(a2);
  });
});

describe('T-LW-39: das Leeren erhoeht die Revision', () => {
  it('ein danach eintreffender aelterer Erfolg leert nicht erneut', () => {
    const erste = draftEdit(LEERER_ENTWURF, 'A');
    const gesendetA = draftSnapshot(erste);
    const geleert = draftClearIfCurrent(erste, gesendetA);

    // Der Nutzer beginnt einen neuen Entwurf …
    const zweite = draftEdit(geleert, 'B');
    // … und der alte Erfolg trifft ein zweites Mal ein (Retry, Wiederaufnahme).
    expect(draftClearIfCurrent(zweite, gesendetA)).toBe(zweite);
    expect(zweite.text).toBe('B');
  });
});
