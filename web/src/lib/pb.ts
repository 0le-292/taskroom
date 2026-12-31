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

const lines: string[] = [];
const started = Date.now();
/** Merkt sich den Ablauf und schickt ihn, sobald etwas auffällt. */
export function probe(what: string, send = false): void {
  let raw = '?';
  try {
    raw = String(localStorage.getItem('pocketbase_auth')?.length) + '/' + String(localStorage.length);
  } catch (error) {
    raw = String(error);
  }
  lines.push(`${Date.now() - started}ms ${what} [${raw}]`);
  if (!send) return;
  const text = lines.splice(0).join(' ;; ');
  for (let i = 0; i < text.length; i += 1500) {
    navigator.sendBeacon('/api/probe?t=' + started + '&m=' + encodeURIComponent(text.slice(i, i + 1500)));
  }
}
for (const name of ['pagehide', 'pageshow', 'visibilitychange', 'freeze', 'resume', 'storage', 'online', 'offline']) {
  addEventListener(name, (event) => probe('Ereignis ' + name + ' ' + String((event as StorageEvent).key) + ' ' + document.visibilityState), { capture: true });
}
addEventListener('error', (event) => probe('Fehler ' + event.message));
addEventListener('unhandledrejection', (event) => probe('Abgelehnt ' + String(event.reason)));

/** Der Schluessel des SDK im Browserspeicher; auch die iPhone-App und die Tests lesen dort. */
const AUTH_KEY = 'pocketbase_auth';

interface HeldAuth {
  token: string;
  record: AuthRecord;
}

function parseAuth(value: string | null): HeldAuth | null {
  try {
    const auth = JSON.parse(value ?? 'null') as Partial<HeldAuth> | null;
    return auth?.token ? { token: auth.token, record: auth.record ?? null } : null;
  } catch {
    return null;
  }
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
export class GuardedAuthStore extends LocalAuthStore {
  private lastRejected: string | null = null;
  /**
   * Die geltende Anmeldung, auch ausserhalb des Browserspeichers. Das SDK liest sie bei jedem Zugriff von dort,
   * WebKit gibt ihn aber manchmal mitten im Betrieb leer zurueck. Ohne diese Kopie waere das eine Abmeldung.
   */
  private held: HeldAuth | null = null;

  constructor() {
    super(AUTH_KEY);
    const token = super.token;
    if (token) this.held = { token, record: super.record };
    // Vor dem SDK (`capture`): Es liest gleich danach den neuen Stand und meldet ihn weiter.
    window.addEventListener(
      'storage',
      ({ key, newValue }) => {
        if (key === null || key === AUTH_KEY) this.held = parseAuth(newValue);
      },
      { capture: true },
    );
  }

  override get token(): string {
    const stored = super.token;
    return stored === '' ? (this.restore()?.token ?? '') : stored;
  }

  override get record(): AuthRecord {
    return super.record ?? this.restore()?.record ?? null;
  }

  private restore(): HeldAuth | null {
    probe('Zurückschreiben, gemerkt=' + String(this.held?.token.length), true);
    if (this.held) localStorage.setItem(AUTH_KEY, JSON.stringify(this.held));
    probe('danach');
    return this.held;
  }

  override save(token: string, record?: AuthRecord): void {
    // Das SDK reicht bei fehlendem Token `undefined` durch; der Typ verspricht
    // eine Zeichenkette, die Laufzeit nicht.
    const value = typeof token === 'string' ? token : '';
    if (!isWellFormedToken(value)) {
      this.lastRejected = value;
      return;
    }
    this.lastRejected = null;
    this.held = { token: value, record: record ?? null };
    super.save(value, record);
  }

  override clear(): void {
    this.lastRejected = null;
    this.held = null;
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
  const items = (data as { items?: unknown[] }).items?.length;
  const bad = response.status >= 400 || (items === 0 && response.url.includes('/tasks/records') && response.url.includes('status'));
  probe(`Antwort ${response.status} ${items ?? '-'} ${new URL(response.url).pathname.slice(-40)} ${response.status >= 400 ? JSON.stringify(data) : ''}`, bad);
  return data as unknown;
};

pb.beforeSend = (url, options) => {
  probe(`Anfrage ${options.method} ${url.split('?')[0]!.slice(-40)} Kopf=${new Headers(options.headers).get('Authorization')?.length}`);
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
