import { ClientResponseError } from 'pocketbase';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  bootstrapAuth,
  dispatchAuth,
  getAuthSession,
  login,
  refreshOnce,
  resetAuthForTests,
} from './auth';
import { classifyError } from './errors';
import { pb } from './pb';

/**
 * Befund B-17-01: eine Anmeldung oder Erneuerung mit Status 200, deren Rumpf
 * nicht lesbar ist oder kein Token traegt.
 *
 * Anders als `auth.test.ts` ersetzt dieser Nachweis **nicht** `authRefresh`,
 * sondern das globale `fetch`. Nur so laeuft der echte Weg des SDK —
 * `Client.send` setzt bei nicht lesbarem Rumpf `data = {}`, und
 * `RecordService.authResponse` reicht das fehlende Token an den Auth-Store
 * weiter. Genau dort entstand das leere Token.
 */

const storageKey = 'pocketbase_auth';

function tokenExpiringIn(seconds: number): string {
  const encode = (value: object): string =>
    btoa(JSON.stringify(value)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const payload = { exp: Math.floor(Date.now() / 1000) + seconds, id: 'nutzer' };
  return `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode(payload)}.signatur`;
}

function answer(status: number, body: string): void {
  vi.stubGlobal(
    'fetch',
    vi.fn(() =>
      Promise.resolve(
        new Response(body, { status, headers: { 'Content-Type': 'application/json' } }),
      ),
    ),
  );
}

function signIn(): string {
  const token = tokenExpiringIn(3600);
  pb.authStore.save(token, { id: 'nutzer' } as never);
  dispatchAuth({ type: 'sessionEstablished' });
  return token;
}

beforeEach(() => {
  pb.authStore.clear();
  resetAuthForTests();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  pb.authStore.clear();
  resetAuthForTests();
});

describe('B-17-01 — Erneuerung mit nicht lesbarem Rumpf', () => {
  it.each([
    ['leerer Rumpf', ''],
    ['abgeschnittenes JSON', '{"token":"eyJhbGciOiJIUzI1NiJ9.eyJleHAiOjE'],
  ])('%s: Token unveraendert, keine Abmeldung', async (_name, body) => {
    const token = signIn();
    answer(200, body);

    const error: unknown = await refreshOnce().then(
      () => null,
      (reason: unknown) => reason,
    );

    expect(error).toBeInstanceOf(ClientResponseError);
    expect(classifyError(error)).toBe('network');
    expect(pb.authStore.token).toBe(token);
    expect(pb.authStore.isValid).toBe(true);
    expect(getAuthSession().phase).toBe('authenticated');
  });

  it('Startablauf: die Sitzung bleibt bestehen', async () => {
    const token = tokenExpiringIn(3600);
    pb.authStore.save(token, { id: 'nutzer' } as never);
    answer(200, '');

    await bootstrapAuth();

    expect(pb.authStore.token).toBe(token);
    expect(getAuthSession().phase).toBe('authenticated');
  });

  it('ein gueltiges neues Token wird uebernommen', async () => {
    signIn();
    const neu = tokenExpiringIn(7200);
    answer(200, JSON.stringify({ token: neu, record: { id: 'nutzer' } }));

    await expect(refreshOnce()).resolves.toBe(true);

    expect(pb.authStore.token).toBe(neu);
  });
});

describe('B-17-01 — Anmeldung ohne Token', () => {
  it('speichert kein leeres Token und meldet einen Netzfehler', async () => {
    answer(200, JSON.stringify({ record: { id: 'nutzer' } }));

    const error: unknown = await login('a@example.invalid', 'geheim').then(
      () => null,
      (reason: unknown) => reason,
    );

    expect(classifyError(error)).toBe('network');
    expect(pb.authStore.token).toBe('');
    expect(window.localStorage.getItem(storageKey)).toBeNull();
    expect(getAuthSession().phase).not.toBe('authenticated');
  });
});

describe('B-17-01 — clear() entfernt weiterhin', () => {
  it('leert Token und localStorage', () => {
    signIn();
    expect(window.localStorage.getItem(storageKey)).not.toBeNull();

    pb.authStore.clear();

    expect(pb.authStore.token).toBe('');
    expect(window.localStorage.getItem(storageKey)).toBeNull();
  });
});
