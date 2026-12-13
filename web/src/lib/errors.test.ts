import { ClientResponseError } from 'pocketbase';
import { describe, expect, it } from 'vitest';

import { AuthLostError, classifyError, endsSession, isRetryable } from './errors';

function responseError(status: number): ClientResponseError {
  return new ClientResponseError({ status, response: {} });
}

describe('classifyError', () => {
  it('erkennt 401 als Ende der Sitzung', () => {
    expect(classifyError(responseError(401))).toBe('unauthorized');
  });

  it('erkennt ausbleibenden Serverkontakt als Netzfehler', () => {
    expect(classifyError(responseError(0))).toBe('network');
  });

  it('erkennt 5xx als Serverfehler', () => {
    expect(classifyError(responseError(500))).toBe('server');
    expect(classifyError(responseError(503))).toBe('server');
  });

  it('ordnet uebrige 4xx keiner Sonderbehandlung zu', () => {
    expect(classifyError(responseError(403))).toBe('other');
    expect(classifyError(responseError(404))).toBe('other');
  });

  it('erkennt den Verlust der Anmeldung waehrend der Anfrage', () => {
    expect(classifyError(new AuthLostError())).toBe('authLost');
  });

  it('behandelt Fremdfehler als sonstige', () => {
    expect(classifyError(new Error('irgendwas'))).toBe('other');
    expect(classifyError('kaputt')).toBe('other');
  });
});

describe('Folgen der Fehlerklassen', () => {
  it('nur 401 und Anmeldeverlust beenden die Sitzung', () => {
    expect(endsSession('unauthorized')).toBe(true);
    expect(endsSession('authLost')).toBe(true);

    // Netz und Server melden ausdruecklich NICHT ab.
    expect(endsSession('network')).toBe(false);
    expect(endsSession('server')).toBe(false);
    expect(endsSession('other')).toBe(false);
  });

  it('nur Netz und Server sind wiederholbar', () => {
    expect(isRetryable('network')).toBe(true);
    expect(isRetryable('server')).toBe(true);

    expect(isRetryable('unauthorized')).toBe(false);
    expect(isRetryable('authLost')).toBe(false);
    expect(isRetryable('other')).toBe(false);
  });
});
