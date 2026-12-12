import { describe, expect, it } from 'vitest';

import { authSessionReducer, initialAuthSession, type AuthSessionState } from './authSession';

/**
 * Die acht Uebergaenge des Auth-Lebenszyklus, jeder einzeln.
 *
 * Der wichtigste Fall ist UE1 → UE4 → UE6: ohne Token starten, anmelden, Token
 * in derselben Sitzung verlieren. Genau daran scheitert ein beim Start
 * eingefrorenes Merkmal.
 */

const authenticated: AuthSessionState = {
  phase: 'authenticated',
  everAuthenticated: true,
  logoutIntent: false,
};

describe('authSessionReducer', () => {
  it('UE1 — Erstbesuch ohne Token leitet still weiter', () => {
    const result = authSessionReducer(initialAuthSession, { type: 'bootstrapNoToken' });

    expect(result.redirectToLogin).toBe(true);
    expect(result.reason).toBeUndefined();
    expect(result.state.phase).toBe('anonymous');
    expect(result.state.everAuthenticated).toBe(false);
  });

  it('UE2 — ungueltiges gespeichertes Token nennt den Ablauf', () => {
    const result = authSessionReducer(initialAuthSession, { type: 'bootstrapInvalidToken' });

    expect(result.redirectToLogin).toBe(true);
    expect(result.reason).toBe('expired');
    expect(result.state.phase).toBe('anonymous');
  });

  it('UE3, UE4, UE5 — eine gueltige Sitzung setzt everAuthenticated', () => {
    const result = authSessionReducer(initialAuthSession, { type: 'sessionEstablished' });

    expect(result.redirectToLogin).toBe(false);
    expect(result.reason).toBeUndefined();
    expect(result.state.phase).toBe('authenticated');
    expect(result.state.everAuthenticated).toBe(true);
    expect(result.state.logoutIntent).toBe(false);
  });

  it('UE6 — Tokenverlust einer angemeldeten Sitzung nennt den Ablauf', () => {
    const result = authSessionReducer(authenticated, { type: 'tokenLost' });

    expect(result.redirectToLogin).toBe(true);
    expect(result.reason).toBe('expired');
    expect(result.state.everAuthenticated).toBe(false);
  });

  it('UE7 — die ausdrueckliche Abmeldung bleibt still', () => {
    const requested = authSessionReducer(authenticated, { type: 'logoutRequested' });

    expect(requested.redirectToLogin).toBe(true);
    expect(requested.reason).toBeUndefined();
    expect(requested.state.logoutIntent).toBe(true);

    // Der dadurch ausgeloeste Store-Wechsel darf nicht als Ablauf gelten.
    const cleared = authSessionReducer(requested.state, { type: 'tokenLost' });

    expect(cleared.reason).toBeUndefined();
    expect(cleared.state.logoutIntent).toBe(false);
    expect(cleared.state.everAuthenticated).toBe(false);
  });

  it('UE1 → UE4 → UE6 — ohne Token gestartet, angemeldet, Token verloren: Ablauf', () => {
    // Genau der Fall, an dem ein eingefrorenes Bootstrap-Merkmal scheitert.
    const first = authSessionReducer(initialAuthSession, { type: 'bootstrapNoToken' });
    expect(first.reason).toBeUndefined();

    const loggedIn = authSessionReducer(first.state, { type: 'sessionEstablished' });
    expect(loggedIn.state.everAuthenticated).toBe(true);

    const lost = authSessionReducer(loggedIn.state, { type: 'tokenLost' });
    expect(lost.redirectToLogin).toBe(true);
    expect(lost.reason).toBe('expired');
  });

  it('UE1 → UE7 — nie angemeldet, dann abgemeldet: kein Ablauf', () => {
    const first = authSessionReducer(initialAuthSession, { type: 'bootstrapNoToken' });
    const out = authSessionReducer(first.state, { type: 'logoutRequested' });

    expect(out.reason).toBeUndefined();
  });

  it('Tokenverlust ohne je angemeldet gewesen zu sein bleibt still', () => {
    const anonymous = authSessionReducer(initialAuthSession, { type: 'bootstrapNoToken' }).state;
    const lost = authSessionReducer(anonymous, { type: 'tokenLost' });

    expect(lost.redirectToLogin).toBe(true);
    expect(lost.reason).toBeUndefined();
  });

  it('eine erneute Anmeldung nach Ablauf stellt die Sitzung wieder her', () => {
    const expired = authSessionReducer(authenticated, { type: 'tokenLost' });
    expect(expired.reason).toBe('expired');

    // UE8 — die erneute Anmeldung setzt den Zustand zurueck; der Grund lebt
    // ausschliesslich im Suchparameter und faellt mit der Weiterleitung fort.
    const again = authSessionReducer(expired.state, { type: 'sessionEstablished' });
    expect(again.reason).toBeUndefined();
    expect(again.state.phase).toBe('authenticated');
    expect(again.state.everAuthenticated).toBe(true);
  });
});
