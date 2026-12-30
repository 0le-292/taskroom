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

export interface SearchableSymbol {
  key: string;
  title: string;
  keywords: string;
}

/** How well a symbol fits, 0 is best. The keywords only count when the name does not fit at all. */
function matchRank({ key, title, keywords }: SearchableSymbol, term: string): number | undefined {
  const names = [key.split(':')[1] ?? '', title, title.replaceAll('-', ' ')].map((name) =>
    name.toLowerCase(),
  );
  if (names.includes(term)) return 0;
  if (names.some((name) => name.startsWith(term))) return 1;
  if (names.some((name) => name.includes(' ' + term))) return 2;
  if (names.some((name) => name.includes(term))) return 3;
  return (' ' + keywords.toLowerCase()).includes(' ' + term) ? 4 : undefined;
}

/** Matches in the name come before those in the keywords, otherwise the order stays. */
export function searchSymbols<T extends SearchableSymbol>(
  entries: readonly T[],
  search: string,
): T[] {
  const term = search.trim().toLowerCase();
  return entries
    .flatMap((entry) => {
      const rank = matchRank(entry, term);
      return rank === undefined ? [] : [{ entry, rank }];
    })
    .sort((a, b) => a.rank - b.rank)
    .map(({ entry }) => entry);
}
