/**
 * Auth-Lebenszyklus als reine Zustandsmaschine.
 *
 * Bewusst ohne SDK- und ohne Router-Bezug, damit die acht Uebergaenge einzeln
 * pruefbar sind (`authSession.test.ts`). Die Anbindung an PocketBase liegt in
 * `auth.ts`.
 *
 * Warum eine Zustandsmaschine und kein einmalig beim Start festgehaltenes
 * Merkmal: Ein Nutzer kann ohne Token starten, sich anmelden und sein Token
 * spaeter **in derselben SPA-Sitzung** verlieren — durch Ablauf, durch eine 401
 * oder durch eine Abmeldung in einem anderen Tab. Ein eingefrorener
 * Bootstrap-Wert stuende dann noch auf "Erstbesuch" und schickte den Nutzer
 * wortlos zur Anmeldung, obwohl seine Sitzung tatsaechlich endete.
 */

export type AuthPhase = 'bootstrapping' | 'anonymous' | 'authenticated';

/** Grund der Weiterleitung zur Anmeldung. Leer bedeutet: stille Weiterleitung. */
export type LoginReason = 'expired' | undefined;

export interface AuthSessionState {
  phase: AuthPhase;
  /**
   * War diese SPA-Sitzung jemals angemeldet? Veraenderlich, nicht am Start
   * eingefroren. Nur dieser Wert unterscheidet einen Ablauf von einem
   * Erstbesuch.
   */
  everAuthenticated: boolean;
  /**
   * Nur waehrend einer ausdruecklich ausgeloesten Abmeldung gesetzt. Tab-lokal:
   * eine Abmeldung in einem anderen Tab ist aus Sicht dieses Tabs ein
   * unerwarteter Tokenverlust und traegt deshalb den Ablaufhinweis.
   */
  logoutIntent: boolean;
}

export type AuthEvent =
  /** UE1 — Start ohne gespeichertes Token. */
  | { type: 'bootstrapNoToken' }
  /** UE2 — Start mit gespeichertem, aber ungueltigem oder abgelaufenem Token. */
  | { type: 'bootstrapInvalidToken' }
  /** UE3, UE4, UE5 — gueltige Sitzung: Start mit gueltigem Token, Anmeldung, Erneuerung. */
  | { type: 'sessionEstablished' }
  /** UE6 — Tokenverlust oder Ablauf waehrend der Sitzung. */
  | { type: 'tokenLost' }
  /** UE7 — ausdrueckliche Abmeldung. */
  | { type: 'logoutRequested' };

export interface AuthTransition {
  state: AuthSessionState;
  /** Soll zur Anmeldung weitergeleitet werden? */
  redirectToLogin: boolean;
  /** Gesetzt ausschliesslich bei UE2 und UE6. */
  reason: LoginReason;
}

export const initialAuthSession: AuthSessionState = {
  phase: 'bootstrapping',
  everAuthenticated: false,
  logoutIntent: false,
};

const anonymous: AuthSessionState = {
  phase: 'anonymous',
  everAuthenticated: false,
  logoutIntent: false,
};

/**
 * Wendet ein Ereignis auf den Sitzungszustand an.
 *
 * | Ereignis              | Uebergang | Weiterleitung | Hinweis      |
 * |-----------------------|-----------|---------------|--------------|
 * | bootstrapNoToken      | UE1       | ja            | keiner       |
 * | bootstrapInvalidToken | UE2       | ja            | abgelaufen   |
 * | sessionEstablished    | UE3/4/5   | nein          | —            |
 * | tokenLost             | UE6/UE7   | ja            | siehe unten  |
 * | logoutRequested       | UE7       | ja            | keiner       |
 */
export function authSessionReducer(state: AuthSessionState, event: AuthEvent): AuthTransition {
  switch (event.type) {
    // UE1 — Erstbesuch. Es ist nichts abgelaufen, also kein Hinweis.
    case 'bootstrapNoToken':
      return { state: anonymous, redirectToLogin: true, reason: undefined };

    // UE2 — es lag ein Token vor, das nicht mehr traegt.
    case 'bootstrapInvalidToken':
      return { state: anonymous, redirectToLogin: true, reason: 'expired' };

    // UE3, UE4, UE5 — ab hier gilt die Sitzung als authentifiziert.
    case 'sessionEstablished':
      return {
        state: { phase: 'authenticated', everAuthenticated: true, logoutIntent: false },
        redirectToLogin: false,
        reason: undefined,
      };

    // UE7 — die Absicht wird vermerkt, damit der unmittelbar folgende
    // Tokenverlust nicht als Ablauf gedeutet wird.
    case 'logoutRequested':
      return {
        state: { phase: 'anonymous', everAuthenticated: false, logoutIntent: true },
        redirectToLogin: true,
        reason: undefined,
      };

    // UE6 beziehungsweise Abschluss von UE7.
    case 'tokenLost': {
      // Eine ausdrueckliche Abmeldung verbraucht ihre Absicht und bleibt still.
      if (state.logoutIntent) {
        return { state: anonymous, redirectToLogin: true, reason: undefined };
      }
      // Zuvor angemeldet und nicht abgemeldet: die Sitzung ist abgelaufen.
      if (state.everAuthenticated) {
        return { state: anonymous, redirectToLogin: true, reason: 'expired' };
      }
      // Nie angemeldet: es gibt nichts, das haette ablaufen koennen.
      return { state: anonymous, redirectToLogin: true, reason: undefined };
    }
  }
}
