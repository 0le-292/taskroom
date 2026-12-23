// Match the database order for IDs and fixed-width timestamps on every device.
export function compare(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Früher angelegt zuerst, bei gleicher Zeit nach `id`. */
export function oldestFirst(
  a: { id: string; created: string },
  b: { id: string; created: string },
): number {
  return compare(a.created, b.created) || compare(a.id, b.id);
}
