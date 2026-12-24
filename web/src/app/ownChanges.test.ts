import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { asOwnChange, ownChange } from './ownChanges';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

it('kennt eine eigene Änderung ab dem Klick, bis sie angezeigt ist', async () => {
  let finish = (): void => undefined;
  const saved = asOwnChange('a', 'complete', () => new Promise<void>((done) => (finish = done)));
  expect(ownChange('a')).toBe('complete');
  expect(ownChange('b')).toBeUndefined();

  // Also a slow answer still belongs to the click.
  await vi.advanceTimersByTimeAsync(60_000);
  expect(ownChange('a')).toBe('complete');

  finish();
  await saved;
  expect(ownChange('a')).toBe('complete');
  await vi.runAllTimersAsync();
  expect(ownChange('a')).toBeUndefined();
});

it('vergisst auch eine gescheiterte Änderung', async () => {
  await expect(
    asOwnChange('a', 'other', () => Promise.reject(new Error('offline'))),
  ).rejects.toThrow('offline');
  await vi.runAllTimersAsync();
  expect(ownChange('a')).toBeUndefined();
});

it('lässt Undo gelten, auch wenn das Abhaken davor erst jetzt vergessen würde', async () => {
  await asOwnChange('a', 'complete', () => Promise.resolve());
  let finish = (): void => undefined;
  void asOwnChange('a', 'other', () => new Promise<void>((done) => (finish = done)));
  await vi.runAllTimersAsync();
  expect(ownChange('a')).toBe('other');
  finish();
  await vi.runAllTimersAsync();
  expect(ownChange('a')).toBeUndefined();
});
