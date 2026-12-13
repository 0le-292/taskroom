// Entwurfsschutz offen bleibender Eingabefelder, uebernommen aus Life OS (b9da192,
// web/src/lib/localWrite.ts). Nur die reinen Funktionen; Warteschlange und Riegel von Life OS
// gehoeren nicht zu Taskroom (ADR 0002).

// --- Der Entwurfsstand offen bleibender Formulare (Plan v1.6 §2) ---------
//
// **Fall E** ist der einzige Riegelfall, dessen Formular nach dem Erfolg
// stehen bleibt. Genau dort kann der Nutzer waehrend eines laufenden
// Schreibvorgangs weitertippen — das Feld wird nie gesperrt (ui-spec 12.3).
// Damit gibt es zwei Entwuerfe zugleich: den **abgesendeten** und den
// **sichtbaren**. Sie zu verwechseln ist der Befund F3: der Abschluss des
// aelteren Vorgangs loeschte den neueren, noch nicht abgesendeten Text.
//
// **Unterschieden wird ueber die Revision, nie ueber den Text.** Derselbe
// Titel darf spaeter erneut verwendet werden, und `A → B → A` ist nach einem
// bereits abgesendeten ersten Entwurf eine **neue** Absicht. Ein Textvergleich
// haelte beides fuer dasselbe. Die Revision ist eine rein lokale Zahl: sie
// verlaesst den Client nie, steht in keinem Payload und in keinem
// Local-Write-Schluessel.

/** Der sichtbare Entwurf eines offen bleibenden Formulars. */
export interface DraftState {
  /** Monoton, rein lokal, nie gesendet, nie Teil eines Schluessels nach aussen. */
  readonly revision: number;
  /**
   * Der **rohe** Feldinhalt, genau wie er im Eingabefeld steht.
   *
   * Nicht getrimmt: ein getrimmter Zustand veraenderte die Eingabe unter den
   * Haenden des Nutzers.
   */
  readonly text: string;
}

/** Der unveraenderliche Schnappschuss eines Absendevorgangs. */
export interface SubmittedDraft {
  readonly revision: number;
  /** Die **kanonische** Fassung — getrimmt, genau der gesendete Wert. */
  readonly text: string;
}

/** Der Anfangszustand — modulweit konstant, damit er keine Renderrunde kostet. */
export const LEERER_ENTWURF: DraftState = { revision: 0, text: '' };

/**
 * Eine **Nutzereingabe**. Erhoeht die Revision nur bei tatsaechlicher Aenderung.
 *
 * Ein Eingabeereignis ohne Wertaenderung — etwa das Setzen desselben Wertes —
 * darf keine Scheinrevision erzeugen, die einen laufenden Erfolg um sein
 * Leeren braechte.
 */
export function draftEdit(state: DraftState, text: string): DraftState {
  if (text === state.text) {
    return state;
  }
  return { revision: state.revision + 1, text };
}

/**
 * Der Schnappschuss zum Absenden — getrimmt, mit der aktuellen Revision.
 *
 * **Genau einmal gebildet.** Pruefung und Payload benutzen diesen einen Wert;
 * ein zweites Trimmen an anderer Stelle koennte abweichen.
 */
export function draftSnapshot(state: DraftState): SubmittedDraft {
  return { revision: state.revision, text: state.text.trim() };
}

/**
 * Traegt der sichtbare Entwurf noch genau diese Revision?
 *
 * **Kein Textvergleich.** Gleicher Text bei verschiedener Revision ist
 * ausdruecklich **nicht** derselbe Entwurf.
 */
export function draftIsCurrent(state: DraftState, submitted: SubmittedDraft): boolean {
  return state.revision === submitted.revision;
}

/**
 * Leert **nur**, wenn der sichtbare Entwurf noch der bestaetigte ist; sonst
 * unveraendert zurueck. Das Leeren erhoeht die Revision.
 *
 * Die Rueckgabe ist bei Nichtzutreffen **identisch** zum Eingabewert; der
 * Aufrufer erkennt daran, ob tatsaechlich geleert wurde — ohne einen zweiten,
 * moeglicherweise abweichenden Vergleich.
 */
export function draftClearIfCurrent(state: DraftState, submitted: SubmittedDraft): DraftState {
  if (!draftIsCurrent(state, submitted)) {
    return state;
  }
  return { revision: state.revision + 1, text: '' };
}
