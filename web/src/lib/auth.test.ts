import { ClientResponseError, RecordService } from 'pocketbase';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  authenticatedRequest,
  dispatchAuth,
  ensureReadable,
  getAuthSession,
  getPendingReason,
  logout,
  refreshOnce,
  resetAuthForTests,
  withAuthGuard,
} from './auth';
import { AuthLostError } from './errors';
import { pb } from './pb';

/**
 * Single-Flight-Erneuerung und die Schranke vor jedem Lesezugriff.
 *
 * Statische Importe, damit Test und Modul denselben Auth-Store benutzen; der
 * Modulzustand wird ueber `resetAuthForTests` zurueckgesetzt. Ersetzt wird
 * ausschliesslich der Netzaufruf `authRefresh` — und zwar auf dem Prototyp,
 * weil `pb.collection()` bei jedem Aufruf eine neue Instanz liefert.
 */

// Ein JWT mit frei waehlbarem Ablauf. Nur die Nutzlast wird gelesen.
function tokenExpiringIn(seconds: number): string {
  const encode = (value: object): string =>
    btoa(JSON.stringify(value)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const payload = { exp: Math.floor(Date.now() / 1000) + seconds, id: 'nutzer' };
  return `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode(payload)}.signatur`;
}

function signIn(seconds = 3600): void {
  pb.authStore.save(tokenExpiringIn(seconds), { id: 'nutzer' } as never);
}

beforeEach(() => {
  pb.authStore.clear();
  resetAuthForTests();
});

afterEach(() => {
  vi.restoreAllMocks();
  pb.authStore.clear();
  resetAuthForTests();
});

describe('refreshOnce', () => {
  it('buendelt gleichzeitige Aufrufe zu genau einer Erneuerung', async () => {
    signIn();
    const spy = vi
      .spyOn(RecordService.prototype, 'authRefresh')
      .mockResolvedValue({ token: 'neu', record: { id: 'nutzer' } });

    const results = await Promise.all(Array.from({ length: 10 }, () => refreshOnce()));

    expect(spy).toHaveBeenCalledTimes(1);
    expect(results.every((ok) => ok)).toBe(true);
  });

  it('erlaubt nach Abschluss eine neue Erneuerung', async () => {
    signIn();
    const spy = vi
      .spyOn(RecordService.prototype, 'authRefresh')
      .mockResolvedValue({ token: 'neu', record: { id: 'nutzer' } });

    await refreshOnce();
    await refreshOnce();

    expect(spy).toHaveBeenCalledTimes(2);
  });

  it('meldet bei 401 ab', async () => {
    signIn();
    vi.spyOn(RecordService.prototype, 'authRefresh').mockRejectedValue(
      new ClientResponseError({ status: 401, response: {} }),
    );

    await expect(refreshOnce()).resolves.toBe(false);
    expect(pb.authStore.token).toBe('');
  });

  it('meldet bei einem Netzfehler NICHT ab', async () => {
    signIn();
    const token = pb.authStore.token;
    vi.spyOn(RecordService.prototype, 'authRefresh').mockRejectedValue(
      new ClientResponseError({ status: 0, response: {} }),
    );

    await expect(refreshOnce()).rejects.toBeInstanceOf(ClientResponseError);
    expect(pb.authStore.token).toBe(token);
  });

  it('meldet bei 5xx NICHT ab', async () => {
    signIn();
    const token = pb.authStore.token;
    vi.spyOn(RecordService.prototype, 'authRefresh').mockRejectedValue(
      new ClientResponseError({ status: 503, response: {} }),
    );

    await expect(refreshOnce()).rejects.toBeInstanceOf(ClientResponseError);
    expect(pb.authStore.token).toBe(token);
  });
});

describe('ensureReadable', () => {
  it('bricht ohne Token ab und stellt keine Anfrage', async () => {
    const spy = vi.spyOn(RecordService.prototype, 'authRefresh');

    const gate = await ensureReadable();

    expect(gate.ok).toBe(false);
    expect(spy).not.toHaveBeenCalled();
  });

  it('bricht bei abgelaufenem Token ab und stellt keine Anfrage', async () => {
    signIn(-60);
    const spy = vi.spyOn(RecordService.prototype, 'authRefresh');

    const gate = await ensureReadable();

    expect(gate.ok).toBe(false);
    expect(spy).not.toHaveBeenCalled();
    expect(pb.authStore.token).toBe('');
  });

  it('nennt den Ablauf, wenn die Sitzung zuvor angemeldet war', async () => {
    signIn();
    dispatchAuth({ type: 'sessionEstablished' });
    pb.authStore.save(tokenExpiringIn(-60), { id: 'nutzer' } as never);

    const gate = await ensureReadable();

    expect(gate.ok).toBe(false);
    expect(gate.reason).toBe('expired');
  });

  it('erneuert zuerst, wenn das Token in Kuerze ablaeuft', async () => {
    // Restlaufzeit unterhalb der Schwelle von 120 Sekunden.
    signIn(30);
    const spy = vi.spyOn(RecordService.prototype, 'authRefresh').mockImplementation(() => {
      pb.authStore.save(tokenExpiringIn(3600), { id: 'nutzer' } as never);
      return Promise.resolve({ token: 'neu', record: { id: 'nutzer' } } as never);
    });

    const gate = await ensureReadable();

    expect(spy).toHaveBeenCalledTimes(1);
    expect(gate.ok).toBe(true);
  });

  it('laesst ein gueltiges Token ohne Erneuerung durch', async () => {
    signIn();
    const spy = vi.spyOn(RecordService.prototype, 'authRefresh');

    const gate = await ensureReadable();

    expect(gate.ok).toBe(true);
    expect(spy).not.toHaveBeenCalled();
  });
});

describe('withAuthGuard', () => {
  it('wirft, wenn der Store waehrend der Anfrage ungueltig wird', async () => {
    signIn();

    await expect(
      withAuthGuard(() => {
        // Waehrend der Anfrage geht die Anmeldung verloren — etwa durch eine
        // Abmeldung in einem anderen Tab.
        pb.authStore.clear();
        return Promise.resolve(['datensatz']);
      }),
    ).rejects.toBeInstanceOf(AuthLostError);
  });

  it('wirft, wenn der Store schon vorher ungueltig ist, ohne die Anfrage zu stellen', async () => {
    const run = vi.fn().mockResolvedValue([]);

    await expect(withAuthGuard(run)).rejects.toBeInstanceOf(AuthLostError);
    expect(run).not.toHaveBeenCalled();
  });

  it('liefert bei gueltiger Anmeldung das Ergebnis', async () => {
    signIn();

    await expect(withAuthGuard(() => Promise.resolve(['a', 'b']))).resolves.toEqual(['a', 'b']);
  });
});

describe('Abmeldung', () => {
  it('vermerkt die Absicht vor dem Leeren und bleibt still', () => {
    signIn();
    dispatchAuth({ type: 'sessionEstablished' });

    logout();

    expect(pb.authStore.token).toBe('');
    expect(getPendingReason()).toBeUndefined();
    expect(getAuthSession().everAuthenticated).toBe(false);
  });
});

/**
 * Kann PocketBase die Anmeldung einer Anfrage gerade nicht prüfen, etwa weil die Datenbank kurz hakt, antwortet
 * es 401 wie bei einer abgelaufenen. Ob sie wirklich vorbei ist, entscheidet erst die Erneuerung.
 */
describe('authenticatedRequest bei 401', () => {
  const unauthorized = () => new ClientResponseError({ status: 401, response: {} });
  const refresh = () => vi.spyOn(RecordService.prototype, 'authRefresh');

  beforeEach(() => {
    signIn();
    dispatchAuth({ type: 'sessionEstablished' });
  });

  it('gilt die Anmeldung noch, wird die Anfrage einmal wiederholt und niemand abgemeldet', async () => {
    refresh().mockResolvedValue({
      token: tokenExpiringIn(7200),
      record: { id: 'nutzer' },
    });
    const run = vi.fn().mockRejectedValueOnce(unauthorized()).mockResolvedValueOnce('Daten');

    await expect(authenticatedRequest(run)).resolves.toBe('Daten');
    expect(run).toHaveBeenCalledTimes(2);
    expect(pb.authStore.token).not.toBe('');
    expect(getAuthSession().phase).toBe('authenticated');
  });

  it('gilt sie nicht mehr, wird abgemeldet und nichts wiederholt', async () => {
    refresh().mockRejectedValue(unauthorized());
    const run = vi.fn().mockRejectedValue(unauthorized());

    await expect(authenticatedRequest(run)).rejects.toMatchObject({ status: 401 });
    expect(run).toHaveBeenCalledTimes(1);
    expect(pb.authStore.token).toBe('');
    expect(getPendingReason()).toBe('expired');
  });

  it('lässt sich das gerade nicht klären, bleibt die Anmeldung und der Fehler ist wiederholbar', async () => {
    refresh().mockRejectedValue(new ClientResponseError({ status: 0, response: {} }));
    const run = vi.fn().mockRejectedValue(unauthorized());

    await expect(authenticatedRequest(run)).rejects.toMatchObject({ status: 0 });
    expect(pb.authStore.token).not.toBe('');
  });

  it('kommt trotz gültiger Anmeldung wieder 401, endet die Sitzung statt einer Schleife', async () => {
    refresh().mockResolvedValue({
      token: tokenExpiringIn(7200),
      record: { id: 'nutzer' },
    });
    const run = vi.fn().mockRejectedValue(unauthorized());

    await expect(authenticatedRequest(run)).rejects.toMatchObject({ status: 401 });
    expect(run).toHaveBeenCalledTimes(2);
    expect(pb.authStore.token).toBe('');
  });
});
