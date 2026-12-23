import { ClientResponseError } from 'pocketbase';

/** So lange wartet eine Änderung auf den Server; danach gilt sie als nicht gespeichert. */
export const REQUEST_TIME_LIMIT_SECONDS = 15;

/**
 * Führt eine Anfrage mit Zeitlimit aus. Bleibt die Antwort aus, scheitert sie wie bei einem
 * Netzfehler; sie kann den Server trotzdem erreicht haben.
 */
export async function withTimeLimit<T>(run: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setInterval> | undefined;
  const expired = new Promise<never>((_, reject) => {
    let seconds = 0;
    // Counting ticks leaves out the time an iPhone suspends the app in the background.
    timer = setInterval(() => {
      seconds++;
      if (seconds < REQUEST_TIME_LIMIT_SECONDS) return;
      controller.abort();
      reject(new ClientResponseError({ status: 0, response: {} }));
    }, 1000);
  });
  try {
    return await Promise.race([run(controller.signal), expired]);
  } finally {
    clearInterval(timer);
  }
}
