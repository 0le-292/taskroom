import { ClientResponseError, isTokenExpired } from 'pocketbase';

import {
  authSessionReducer,
  initialAuthSession,
  type AuthEvent,
  type AuthSessionState,
  type LoginReason,
} from './authSession';
import { AuthLostError, classifyError, endsSession } from './errors';
import { authStore, pb, refreshThresholdSeconds, usersCollection } from './pb';

/**
 * Anbindung des Auth-Lebenszyklus an das PocketBase-SDK.
 *
 * Zwei Zusicherungen tragen diesen Abschnitt:
 *
 *  1. **Single-Flight.** Es laeuft nie mehr als eine Token-Erneuerung
 *     gleichzeitig, und eine Aktualisierung der Abfragen beginnt erst, wenn die
 *     Erneuerung abgeschlossen ist.
 *  2. **Schranke vor dem Request.** Ein ungueltiges Token wird clientseitig
 *     erkannt, bevor eine Collection-Anfrage gestellt wird. Andernfalls
 *     antwortete PocketBase mit `200` und leerer Menge — die Anwendung wuerde
 *     eine leere Inbox behaupten, die sie nie geprueft hat.
 */

// --- Sitzungszustand ------------------------------------------------------

let session: AuthSessionState = initialAuthSession;
let pendingReason: LoginReason;
let refreshInFlight: Promise<boolean> | null = null;

type Listener = () => void;
const listeners = new Set<Listener>();

export function getAuthSession(): AuthSessionState {
  return session;
}

/** Grund der letzten Weiterleitung zur Anmeldung; wird beim Lesen nicht geleert. */
export function getPendingReason(): LoginReason {
  return pendingReason;
}

export function subscribeAuth(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function emit(): void {
  for (const listener of listeners) {
    listener();
  }
}

/** Wendet ein Ereignis an und meldet, ob zur Anmeldung geleitet werden muss. */
export function dispatchAuth(event: AuthEvent): {
  redirectToLogin: boolean;
  reason: LoginReason;
} {
  const transition = authSessionReducer(session, event);
  session = transition.state;
  pendingReason = transition.reason;
  emit();
  return { redirectToLogin: transition.redirectToLogin, reason: transition.reason };
}

/** Nur fuer Tests: setzt den Modulzustand zurueck. */
export function resetAuthForTests(): void {
  session = initialAuthSession;
  pendingReason = undefined;
  refreshInFlight = null;
}

// --- Ergebnis ohne Token (B-17-01) ----------------------------------------

/**
 * Prueft das Ergebnis einer Anmeldung oder Erneuerung.
 *
 * Ein leeres Token oder eines, das der Auth-Store verworfen hat, wird wie ein
 * Netzfehler behandelt: es entsteht derselbe `ClientResponseError` mit Status
 * `0`, den das SDK bei ausbleibendem Serverkontakt wirft. Damit gilt derselbe
 * Weg wie heute — keine Abmeldung, keine eigene Anzeige, kein neuer Text.
 */
function requireToken(result: { token?: unknown }): void {
  const token = typeof result.token === 'string' ? result.token : '';
  if (!token || authStore.rejected(token)) {
    throw new ClientResponseError({ status: 0, response: {} });
  }
}

// --- Single-Flight-Erneuerung --------------------------------------------

/**
 * Erneuert das Token. Gleichzeitige Aufrufe teilen sich denselben Vorgang.
 *
 * Liefert `true` bei Erfolg. Bei `401` wird abgemeldet und `false` geliefert.
 * Ein Netz- oder Serverfehler laesst die Sitzung bestehen und wirft weiter,
 * damit der Aufrufer einen wiederholbaren Fehlerzustand zeigen kann. Ein
 * Ergebnis ohne Token zaehlt als Netzfehler (B-17-01).
 */
export function refreshOnce(): Promise<boolean> {
  refreshInFlight ??= (async () => {
    try {
      requireToken(await pb.collection(usersCollection).authRefresh());
      dispatchAuth({ type: 'sessionEstablished' });
      return true;
    } catch (error) {
      const kind = classifyError(error);
      if (endsSession(kind)) {
        pb.authStore.clear();
        dispatchAuth({ type: 'tokenLost' });
        return false;
      }
      throw error;
    } finally {
      refreshInFlight = null;
    }
  })();

  return refreshInFlight;
}

// --- Schranke -------------------------------------------------------------

export interface ReadGate {
  ok: boolean;
  reason: LoginReason;
}

/**
 * Laeuft vor jedem geschuetzten Collection-Lesezugriff.
 *
 * 1. Fehlt das Token oder ist es clientseitig ungueltig, wird abgemeldet und
 *    **keine** Anfrage gestellt.
 * 2. Laeuft es in Kuerze ab, wird zuerst erneuert (Single-Flight).
 * 3. Sonst darf gelesen werden.
 */
export async function ensureReadable(): Promise<ReadGate> {
  if (!pb.authStore.token || !pb.authStore.isValid) {
    pb.authStore.clear();

    // Hat der Startablauf bereits entschieden, wird sein Grund uebernommen.
    // Andernfalls ginge die Unterscheidung zwischen UE1 und UE2 verloren:
    // `tokenLost` saehe nur noch einen anonymen Zustand und schwiege auch dann,
    // wenn beim Start ein abgelaufenes Token vorlag.
    if (session.phase === 'anonymous') {
      return { ok: false, reason: pendingReason };
    }

    const { reason } = dispatchAuth({ type: 'tokenLost' });
    return { ok: false, reason };
  }

  if (isTokenExpired(pb.authStore.token, refreshThresholdSeconds)) {
    const ok = await refreshOnce();
    if (!ok) {
      return { ok: false, reason: getPendingReason() };
    }
  }

  return { ok: true, reason: undefined };
}

/**
 * Prueft den Auth-Store unmittelbar vor und nach der Anfrage.
 *
 * Wird er dazwischen ungueltig, wirft die Funktion `AuthLostError`, statt Daten
 * zurueckzugeben. Eine anonyme `200`-Antwort mit leerer Menge kann damit auf
 * keinem Weg als angemeldeter Leerzustand erscheinen.
 */
export async function withAuthGuard<T>(run: () => Promise<T>): Promise<T> {
  if (!pb.authStore.isValid) {
    throw new AuthLostError();
  }

  const result = await run();

  if (!pb.authStore.isValid) {
    throw new AuthLostError();
  }

  return result;
}

/**
 * Fuehrt eine Anfrage nur mit gueltiger Anmeldung aus (`ensureReadable`). Netz- und Serverfehler melden
 * nie ab.
 *
 * Auch eine einzelne 401 noch nicht: PocketBase antwortet so ebenfalls, wenn es die Anmeldung gerade nicht
 * pruefen kann. Erst die Erneuerung entscheidet. Gelingt sie, laeuft die Anfrage noch einmal; der Server hat
 * sie beim ersten Mal abgewiesen, bevor er etwas getan hat.
 */
export async function authenticatedRequest<T>(run: () => Promise<T>): Promise<T> {
  const gate = await ensureReadable();
  if (!gate.ok) {
    throw new AuthLostError();
  }
  try {
    return await withAuthGuard(run);
  } catch (error) {
    if (classifyError(error) !== 'unauthorized') {
      signOutIfLost(error);
      throw error;
    }
    if (!(await refreshOnce())) {
      throw error;
    }
  }
  try {
    return await withAuthGuard(run);
  } catch (error) {
    signOutIfLost(error);
    throw error;
  }
}

function signOutIfLost(error: unknown): void {
  if (endsSession(classifyError(error))) {
    pb.authStore.clear();
  }
}

// --- Anmeldung, Abmeldung, Start -----------------------------------------

export async function login(email: string, password: string): Promise<void> {
  requireToken(await pb.collection(usersCollection).authWithPassword(email, password));
  // UE4 — ab hier gilt die Sitzung als authentifiziert.
  dispatchAuth({ type: 'sessionEstablished' });
}

/**
 * UE7 — ausdrueckliche Abmeldung.
 *
 * Die Absicht wird **vor** dem Leeren vermerkt, damit der dadurch ausgeloeste
 * Store-Wechsel nicht als Ablauf gedeutet wird.
 */
export function logout(): void {
  dispatchAuth({ type: 'logoutRequested' });
  pb.authStore.clear();
}

/**
 * Startablauf.
 *
 * Ein clientseitig gueltiges Token begruendet die Sitzung sofort; die
 * anschliessende Erneuerung darf an einem Netzfehler scheitern, ohne
 * abzumelden — genau das verlangt die Fehlerklassentrennung. Nur eine `401`
 * beendet die Sitzung.
 */
export async function bootstrapAuth(): Promise<void> {
  if (!pb.authStore.token) {
    dispatchAuth({ type: 'bootstrapNoToken' }); // UE1, still
    return;
  }

  if (!pb.authStore.isValid) {
    pb.authStore.clear();
    dispatchAuth({ type: 'bootstrapInvalidToken' }); // UE2, mit Hinweis
    return;
  }

  dispatchAuth({ type: 'sessionEstablished' }); // UE3

  try {
    await refreshOnce();
  } catch {
    // Netz oder Server: die Sitzung bleibt bestehen, die Ansichten zeigen einen
    // wiederholbaren Fehler.
  }
}

/**
 * Meldet Aenderungen des Auth-Stores, auch aus einem anderen Tab.
 *
 * Wird das Token dort geleert oder ungueltig, greift UE6 beziehungsweise der
 * Abschluss von UE7.
 */
export function watchAuthStore(): () => void {
  return pb.authStore.onChange((token) => {
    if (token && pb.authStore.isValid) {
      return;
    }
    if (session.phase === 'authenticated' || session.logoutIntent) {
      dispatchAuth({ type: 'tokenLost' });
    }
  });
}

/**
 * Fokus-Aktualisierung: erst erneuern, dann die Abfragen aktualisieren.
 *
 * `refetchOnWindowFocus` ist im QueryClient ausgeschaltet. Liefe es parallel,
 * startete eine Welle von Collection-Anfragen mit einem Token, dessen
 * Erneuerung noch laeuft.
 */
export async function refreshBeforeRefetch(): Promise<boolean> {
  if (session.phase !== 'authenticated') {
    return false;
  }

  if (!pb.authStore.token || !pb.authStore.isValid) {
    pb.authStore.clear();
    dispatchAuth({ type: 'tokenLost' });
    return false;
  }

  // Erneuert wird nur, wenn das Token in Kuerze ablaeuft — dieselbe Bedingung
  // wie in der Schranke. Sonst erzeugte jeder Fokuswechsel eine Erneuerung,
  // auch bei stundenlanger Restlaufzeit.
  if (!isTokenExpired(pb.authStore.token, refreshThresholdSeconds)) {
    return true;
  }

  try {
    return await refreshOnce();
  } catch {
    return false;
  }
}
