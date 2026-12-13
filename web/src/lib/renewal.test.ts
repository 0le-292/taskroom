import { ClientResponseError, RecordService } from 'pocketbase';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { dispatchAuth, getAuthSession, getPendingReason, resetAuthForTests } from './auth';
import { pb } from './pb';
import { renewSession } from './renewal';

/**
 * Die Anmeldung gilt 14 Tage und verlaengert sich beim Start und bei der Rueckkehr in die App
 * (Spec M1, User Story 2). Ersetzt wird nur der Netzaufruf `authRefresh`.
 */

function tokenExpiringIn(seconds: number): string {
  const encode = (value: object): string =>
    btoa(JSON.stringify(value)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const payload = { exp: Math.floor(Date.now() / 1000) + seconds, id: 'user' };
  return `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode(payload)}.signature`;
}

const FOURTEEN_DAYS = 14 * 24 * 3600;

function signedIn(seconds: number): void {
  pb.authStore.save(tokenExpiringIn(seconds), { id: 'user' } as never);
  dispatchAuth({ type: 'sessionEstablished' });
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

describe('renewSession', () => {
  it('erneuert auch dann, wenn die Anmeldung noch lange gilt', async () => {
    signedIn(FOURTEEN_DAYS - 3 * 24 * 3600);
    const fresh = tokenExpiringIn(FOURTEEN_DAYS);
    const spy = vi.spyOn(RecordService.prototype, 'authRefresh').mockImplementation(() => {
      pb.authStore.save(fresh, { id: 'user' } as never);
      return Promise.resolve({ token: fresh, record: { id: 'user' } } as never);
    });

    await expect(renewSession()).resolves.toBe(true);

    expect(spy).toHaveBeenCalledTimes(1);
    expect(pb.authStore.token).toBe(fresh);
  });

  it('meldet bei einem Netzfehler nicht ab', async () => {
    signedIn(3600);
    vi.spyOn(RecordService.prototype, 'authRefresh').mockRejectedValue(
      new ClientResponseError({ status: 0, response: {} }),
    );

    await expect(renewSession()).resolves.toBe(true);

    expect(getAuthSession().phase).toBe('authenticated');
    expect(pb.authStore.isValid).toBe(true);
  });

  it('beendet die Sitzung bei 401 mit dem Hinweis auf den Ablauf', async () => {
    signedIn(3600);
    vi.spyOn(RecordService.prototype, 'authRefresh').mockRejectedValue(
      new ClientResponseError({ status: 401, response: {} }),
    );

    await expect(renewSession()).resolves.toBe(false);

    expect(getAuthSession().phase).toBe('anonymous');
    expect(getPendingReason()).toBe('expired');
  });

  it('tut ohne Anmeldung nichts', async () => {
    const spy = vi.spyOn(RecordService.prototype, 'authRefresh');

    await expect(renewSession()).resolves.toBe(false);

    expect(spy).not.toHaveBeenCalled();
  });
});
