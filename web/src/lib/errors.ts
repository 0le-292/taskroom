import { ClientResponseError } from 'pocketbase';

/**
 * Fehlerklassen des Lesepfads.
 *
 * Die Trennung ist verbindlich: ausschliesslich `unauthorized` und
 * `authLost` fuehren zur Abmeldung. Ein Netzwerkfehler oder ein Serverfehler
 * meldet **nie** ab — er ergibt einen wiederholbaren Fehlerzustand.
 */
export type ReadErrorKind = 'unauthorized' | 'authLost' | 'network' | 'server' | 'other';

/**
 * Wird geworfen, wenn der Auth-Store waehrend einer laufenden Anfrage ungueltig
 * geworden ist.
 *
 * Notwendig, weil eine anonyme Listenabfrage in PocketBase **nicht** scheitert:
 * eine gesetzte Leseregel wirkt als Filter, nicht als Zugangssperre, und
 * liefert `200` mit leerer Menge (Statusmatrix der Phase-2-Abnahme). Ohne
 * diesen Fehler koennte eine solche Antwort als angemeldeter Leerzustand
 * erscheinen — eine Erfolgsmeldung ueber Daten, die nie geprueft wurden.
 */
export class AuthLostError extends Error {
  constructor() {
    super('Die Anmeldung ist waehrend der Anfrage ungueltig geworden.');
    this.name = 'AuthLostError';
  }
}

/** Ordnet einen Fehler genau einer Klasse zu. */
export function classifyError(error: unknown): ReadErrorKind {
  if (error instanceof AuthLostError) {
    return 'authLost';
  }

  if (error instanceof ClientResponseError) {
    // status 0 deckt sowohl ausbleibenden Serverkontakt als auch Abbruch ab.
    if (error.status === 0 || error.isAbort) {
      return 'network';
    }
    if (error.status === 401) {
      return 'unauthorized';
    }
    if (error.status >= 500) {
      return 'server';
    }
    return 'other';
  }

  return 'other';
}

/** Fuehrt diese Fehlerklasse zur Abmeldung? */
export function endsSession(kind: ReadErrorKind): boolean {
  return kind === 'unauthorized' || kind === 'authLost';
}

/** Darf die Anfrage unveraendert wiederholt werden? */
export function isRetryable(kind: ReadErrorKind): boolean {
  return kind === 'network' || kind === 'server';
}

/** Hat der Server eine Änderung abgewiesen, weil inzwischen etwas anderes gespeichert wurde? */
export function isConflict(error: unknown): boolean {
  return error instanceof ClientResponseError && error.status === 409;
}
