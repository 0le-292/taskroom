import PocketBase, { getTokenPayload, LocalAuthStore, type AuthRecord } from 'pocketbase';

/**
 * Ist das Token wenigstens der Form nach ein Token — dekodierbare Nutzlast mit
 * `exp`?
 *
 * Bewusst **keine** Ablaufpruefung: ein abgelaufenes, wohlgeformtes Token wird
 * angenommen. Den Ablauf entscheiden die bestehenden Pruefungen ueber
 * `isValid` und `isTokenExpired` (Schranke, Startablauf); sie bleiben
 * unveraendert wirksam (B-17-01, Antwort Supervisor vom 28.11.2026).
 */
export function isWellFormedToken(token: string): boolean {
  if (!token) {
    return false;
  }
  const payload = getTokenPayload(token);
  return typeof payload.exp === 'number';
}

/**
 * Auth-Store, der kein leeres und kein nicht dekodierbares Token uebernimmt
 * (Befund B-17-01).
 *
 * Das SDK setzt bei einem nicht lesbaren Antwortrumpf `data = {}` und speichert
 * bei Status 200 ueber `authResponse` ein leeres Token — die App meldete danach
 * ab. Ein solches `save()` wird hier verworfen: das bestehende Token bleibt
 * stehen, und die Ablehnung wird vermerkt, damit `refreshOnce` und `login` sie
 * wie einen Netzfehler behandeln koennen.
 *
 * Entfernt wird ein Token ausschliesslich ueber `clear()` — Abmeldung und
 * Ablauf laufen unveraendert darueber. Der Abgleich zwischen Tabs (Ereignis
 * `storage`) benutzt im SDK `BaseAuthStore.save` und ist davon unberuehrt.
 */
export function probe(what: string): void {
  let raw: string | null = 'Fehler';
  try {
    raw = localStorage.getItem('pocketbase_auth');
  } catch (error) {
    raw = 'Fehler ' + String(error);
  }
  const state = `Speicher ${raw === null ? 'null' : String(raw.length)} Einträge ${localStorage.length} Zeit ${Date.now()}`;
  navigator.sendBeacon('/api/probe?m=' + encodeURIComponent(what + ' | ' + state));
}

export class GuardedAuthStore extends LocalAuthStore {
  private lastRejected: string | null = null;

  override save(token: string, record?: AuthRecord): void {
    // Das SDK reicht bei fehlendem Token `undefined` durch; der Typ verspricht
    // eine Zeichenkette, die Laufzeit nicht.
    const value = typeof token === 'string' ? token : '';
    if (!isWellFormedToken(value)) {
      this.lastRejected = value;
      return;
    }
    this.lastRejected = null;
    super.save(value, record);
  }

  override clear(): void {
    probe('clear ' + (new Error().stack ?? '').replaceAll('\n', ' < ').slice(0, 600));
    this.lastRejected = null;
    super.clear();
  }

  /** Hat das letzte `save()` genau dieses Token verworfen? */
  rejected(token: string): boolean {
    return this.lastRejected !== null && this.lastRejected === token;
  }
}

/** Der Auth-Store der Anwendung (localStorage, wie die SDK-Vorgabe). */
export const authStore = new GuardedAuthStore();

/**
 * Der einzige PocketBase-Client der Anwendung.
 *
 * Basis-URL ist die eigene Origin: im Betrieb liefert das Go-Binary das SPA aus
 * `pb_public` aus, Frontend und API teilen sich damit die Herkunft
 * (Architektur S6). Im Entwicklungsbetrieb leitet der Vite-Proxy `/api` an den
 * lokalen Server weiter.
 *
 * Der Auth-Store ist `GuardedAuthStore` — der LocalAuthStore des SDK
 * (localStorage, derselbe Schluessel) mit der Sperre aus B-17-01.
 */
export const pb = new PocketBase('/', authStore);

/**
 * Keine automatische Abbruchlogik des SDK (Befund B-15-02, Arbeitsplan J-21).
 *
 * Standardmaessig bricht das SDK eine laufende Anfrage ab, sobald eine zweite
 * mit demselben Schluessel (Methode und Pfad) startet — etwa die Aufgabenabfrage
 * des Kopfs und die einer Ansicht auf demselben Pfad. Die App braucht das
 * nirgends: veraltete Antworten verwirft TanStack Query ueber den Abfrage-
 * schluessel, die Anmeldeerneuerung ist bereits single-flight, Realtime (seit M6,
 * `useBoardUpdates.ts`) stoesst nur neue Abfragen an. Diese eine Stelle gilt fuer alle Lesepfade, auch kuenftige.
 */
pb.autoCancellation(false);

let saving = 0;

/** Ist gerade eine Änderung zum Server unterwegs? Lesen und das Erneuern der Anmeldung zählen nicht. */
export function isSaving(): boolean {
  return saving > 0;
}

pb.afterSend = (response, data) => {
  if (response.status === 401) {
    probe('401 ' + response.url + ' ' + JSON.stringify(data));
  }
  return data as unknown;
};

pb.beforeSend = (url, options) => {
  if (!new Headers(options.headers).get('Authorization') && !url.includes('/auth-with')) {
    probe('ohne Kopfzeile ' + url);
  }
  if (options.method === 'GET' || url.includes('/auth-')) return { url, options };
  const send = options.fetch ?? fetch;
  return {
    url,
    options: {
      ...options,
      fetch: async (target: URL | RequestInfo, config?: RequestInit) => {
        saving += 1;
        try {
          return await send(target, config);
        } finally {
          saving -= 1;
        }
      },
    },
  };
};

/** Die Auth-Collection des einen Nutzers (Architektur S2). */
export const usersCollection = 'users';

/**
 * Restlaufzeit in Sekunden, ab der vorsorglich erneuert wird.
 *
 * Wird als `expirationThreshold` an `isTokenExpired` gegeben: das Token gilt
 * dann bereits als abgelaufen, wenn es in weniger als dieser Spanne ablaufen
 * wuerde. So laeuft keine Collection-Anfrage in ein Token, das waehrend des
 * Fluges verfaellt.
 */
export const refreshThresholdSeconds = 120;
