/**
 * Symbol eines Project (GLOSSARY.md; Spec M8, Datenmodell). Gespeichert ist nur der Name: `lucide:<name>`,
 * `logo:<name>` oder leer. Die Form prüft der Server (server/m8_projects_test.go), ob es das Symbol gibt, nur die App.
 */

/** Steht für jedes Project ohne Symbol und für jedes, dessen Symbol fehlt. Diese Zeichnung ist immer da. */
export const DEFAULT_SYMBOL = 'lucide:folder';

/** Die geladenen Zeichnungen, Schlüssel ist der gespeicherte Name. */
export type SymbolDrawings = ReadonlyMap<string, unknown>;

/**
 * Der Name des Symbols, das zu zeichnen ist: das gespeicherte, wenn seine Zeichnung geladen ist, sonst der Ordner.
 * `drawings` ist `undefined`, solange nichts geladen ist oder das Laden scheiterte.
 */
export function shownSymbol(symbol: string, drawings: SymbolDrawings | undefined): string {
  return drawings?.has(symbol) ? symbol : DEFAULT_SYMBOL;
}
