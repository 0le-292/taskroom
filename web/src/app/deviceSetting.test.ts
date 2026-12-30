import { afterEach, expect, it, vi } from 'vitest';

import { deviceSetting } from './deviceSetting';

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

it('keeps the active choice when storage is readable but full, until saving works again', () => {
  const show = vi.fn();
  const setting = deviceSetting('appearance', ['light', 'dark', 'system'], 'light', show);
  setting.choose('system');
  vi.spyOn(Storage.prototype, 'setItem').mockImplementationOnce(() => {
    throw new DOMException('full', 'QuotaExceededError');
  });

  setting.choose('dark');
  expect(show).toHaveBeenLastCalledWith('dark');
  expect(localStorage.getItem('taskroom.appearance')).toBe('system');
  expect(setting.read()).toBe('dark');
  setting.apply();
  expect(show).toHaveBeenLastCalledWith('dark');

  setting.choose('light');
  expect(setting.read()).toBe('light');
  expect(localStorage.getItem('taskroom.appearance')).toBe('light');
});
