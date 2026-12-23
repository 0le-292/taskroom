/**
 * Speicherreihenfolge je Eintrag (Task, Checklist item): Änderungen an demselben Eintrag gehen
 * nacheinander hinaus, damit jede Serverantwort auch die vorigen enthält. Andere Einträge können
 * gleichzeitig gespeichert werden.
 */
export function requestOrder() {
  /** Je Eintrag der zuletzt abgeschickte Auftrag. */
  const lastRequest = new Map<string, Promise<unknown>>();

  /**
   * Schickt `request` ab, sobald der vorige Auftrag dieses Eintrags beantwortet ist, auch wenn er
   * gescheitert ist. Mit `leaving` geht er sofort hinaus: Die Seite wird vielleicht geschlossen.
   */
  async function inOrder<T>(
    id: string,
    request: () => Promise<T>,
    { leaving = false }: { leaving?: boolean } = {},
  ): Promise<T> {
    const previous = lastRequest.get(id);
    let current: Promise<T>;
    if (!previous) current = request();
    else if (leaving) {
      // The next request has to wait for both, whether they succeed or not.
      const sent = request();
      current = Promise.allSettled([sent, previous]).then(() => sent);
    } else current = previous.then(request, request);
    lastRequest.set(id, current);
    try {
      return await current;
    } finally {
      if (lastRequest.get(id) === current) lastRequest.delete(id);
    }
  }

  /** Ist für diesen Eintrag noch ein Auftrag unterwegs, oder wartet einer? */
  function isBusy(id: string): boolean {
    return lastRequest.has(id);
  }

  return { inOrder, isBusy };
}
