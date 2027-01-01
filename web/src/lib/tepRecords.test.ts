import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { pb } from './pb';
import { checkTep, deleteTep, pauseTep, saveTep } from './tepRecords';
import { REQUEST_TIME_LIMIT_SECONDS } from './timeLimit';
import type { Tep } from './teps';

/** Schweigt die Verbindung (etwa Tailscale aus), gilt eine Änderung nach dem Zeitlimit als nicht gespeichert. */

const fields = { title: 'Lesen', days: ['mon' as const] };
const existing = { ...fields, title: 'Alt' } as Tep;

beforeEach(() => {
  vi.useFakeTimers();
  const payload = btoa(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 86_400 }));
  pb.authStore.save(`x.${payload}.x`, null);
  vi.stubGlobal(
    'fetch',
    vi.fn(
      (_url: unknown, init: RequestInit = {}) =>
        new Promise((_, reject) => {
          init.signal?.addEventListener('abort', () =>
            reject(new DOMException('Aborted', 'AbortError')),
          );
        }),
    ),
  );
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it.each([
  ['Abhaken', () => checkTep('A', '2026-12-31', true)],
  ['Pause', () => pauseTep('A', true)],
  ['Löschen', () => deleteTep('A')],
  ['Bearbeiten', () => saveTep('A', fields, existing, fields)],
  ['Anlegen', () => saveTep('A', fields, undefined, fields)],
])('%s scheitert, wenn der Server nicht antwortet', async (_, send) => {
  const outcome = vi.fn();
  send().then(
    () => void outcome('saved'),
    () => void outcome('failed'),
  );
  await vi.advanceTimersByTimeAsync((REQUEST_TIME_LIMIT_SECONDS - 1) * 1000);
  expect(outcome).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1100);
  expect(outcome).toHaveBeenCalledExactlyOnceWith('failed');
  expect(fetch).toHaveBeenCalledOnce();
});
