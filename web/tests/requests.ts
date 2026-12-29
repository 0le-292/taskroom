import type { Page, Request } from '@playwright/test';

interface Traffic {
  pending: Set<Request>;
  changed: number;
}

const traffic = new WeakMap<Page, Traffic>();

/** The live connection stays open for as long as the page does. */
const isLiveConnection = (request: Request) =>
  request.method() === 'GET' && request.url().endsWith('/api/realtime');

/** Starts counting the page's requests for `requestsDone`. */
export function trackRequests(page: Page): void {
  if (traffic.has(page)) return;
  const state: Traffic = { pending: new Set(), changed: Date.now() };
  traffic.set(page, state);
  page.on('request', (request) => {
    if (isLiveConnection(request)) return;
    state.pending.add(request);
    state.changed = Date.now();
  });
  for (const event of ['requestfinished', 'requestfailed'] as const) {
    page.on(event as 'requestfinished', (request) => {
      if (state.pending.delete(request)) state.changed = Date.now();
    });
  }
}

/**
 * Waits until the page has loaded its data, before a test opens the next address. WebKit in Playwright
 * crashes ("WebKit encountered an internal error") or hangs in about 1 of 40 cases if `page.goto` cancels
 * several requests that have only just started. Measured in #82, also without the live connection; nobody
 * reloads within those few milliseconds. Goes on after three seconds, because some tests hold answers back.
 */
export async function requestsDone(page: Page): Promise<void> {
  const state = traffic.get(page);
  const quietMs = 100;
  const giveUp = Date.now() + 3_000;
  while (state && Date.now() < giveUp) {
    if (state.pending.size === 0 && Date.now() - state.changed >= quietMs) return;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}

/** `page.goto` for a page in use, see `requestsDone`. */
export async function visit(page: Page, path: string): Promise<void> {
  await requestsDone(page);
  await page.goto(path);
}
