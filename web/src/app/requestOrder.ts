/**
 * Speicherreihenfolge je Eintrag (Task, Checklist item): Änderungen an demselben Eintrag gehen
 * nacheinander hinaus, damit jede Serverantwort auch die vorigen enthält. Andere Einträge können
 * gleichzeitig gespeichert werden.
 */
export function requestOrder(): {
  /**
   * Schickt `request` ab, sobald der vorige Auftrag dieses Eintrags beantwortet ist, auch wenn er
   * gescheitert ist. Mit `leaving` geht er sofort hinaus: Die Seite wird vielleicht geschlossen.
   */
  inOrder: <T>(
    id: string,
    request: () => Promise<T>,
    options?: { leaving?: boolean },
  ) => Promise<T>;
  /** Ist für diesen Eintrag noch ein Auftrag unterwegs oder wartet einer? */
  isBusy: (id: string) => boolean;
} {
  /** Je Eintrag der zuletzt abgeschickte Auftrag. */
  const lastRequest = new Map<string, Promise<unknown>>();

  async function inOrder<T>(
    id: string,
    request: () => Promise<T>,
    { leaving = false }: { leaving?: boolean } = {},
  ): Promise<T> {
    const previous = lastRequest.get(id);
    let current: Promise<T>;
    if (!previous) current = request();
    else if (leaving) {
      // The next request still has to wait for the earlier one, whether it succeeds or not.
      const answered = previous.catch(() => undefined);
      current = Promise.all([request(), answered]).then(([result]) => result);
    } else current = previous.then(request, request);
    lastRequest.set(id, current);
    try {
      return await current;
    } finally {
      if (lastRequest.get(id) === current) lastRequest.delete(id);
    }
  }

  return { inOrder, isBusy: (id) => lastRequest.has(id) };
}
